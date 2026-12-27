import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Router } from 'express';
import { z } from 'zod';
import {
  REQUIRED_TABLES,
  TRACKED_TABLES,
  buildMaster12TableSetupSql,
  buildSingleTableSetupSql,
  classifyReachability,
  classifySchemaError,
  computeTableDelta,
  formatRoutingLabel,
  type DbStatusOverviewPayload,
  type MigrationTableProgress,
  type MigrationV2Job,
  type ServerSlot,
  type ServerSlotOverview,
  type TableStatusRow,
  type TrackedTableName,
} from '../../shared/dbStatusEngine.ts';
import { requireAdmin, requireAuth } from '../authMiddleware.ts';
import { failoverLimiter } from '../security.ts';
import { supabaseManager, writeAuditLog } from '../supabaseManager.ts';

export const dbStatusRouter = Router();

// Strictly authenticated Admin / Super Admin only
dbStatusRouter.use(requireAuth, requireAdmin);

const CACHE_TTL_MS = 45 * 1000;
const TRACKED_TABLE_SET = new Set<string>(TRACKED_TABLES.map((t) => t.name));

interface SlotRuntimeMeta {
  lastCheckedAt: string | null;
  lastMigratedAt: string | null;
  lastError: string | null;
  lastLatencyMs: number | null;
  lastReachable: boolean;
  egressBaselineMb: number;
  egressSessionBytes: number;
  egressCalibratedAt: string | null;
}

const slotMeta: Record<ServerSlot, SlotRuntimeMeta> = {
  server1: {
    lastCheckedAt: null,
    lastMigratedAt: null,
    lastError: null,
    lastLatencyMs: null,
    lastReachable: false,
    egressBaselineMb: 0,
    egressSessionBytes: 0,
    egressCalibratedAt: null,
  },
  server2: {
    lastCheckedAt: null,
    lastMigratedAt: null,
    lastError: null,
    lastLatencyMs: null,
    lastReachable: false,
    egressBaselineMb: 0,
    egressSessionBytes: 0,
    egressCalibratedAt: null,
  },
};

const tableLastSyncedAt: Partial<Record<TrackedTableName, string>> = {};

interface MatrixCacheEntry {
  key: string;
  expiresAt: number;
  payload: DbStatusOverviewPayload;
}

let matrixCache: MatrixCacheEntry | null = null;
let activeMigrationV2: MigrationV2Job | null = null;

function recordEgressEstimate(slot: ServerSlot, approxBytes: number): void {
  if (approxBytes > 0) {
    slotMeta[slot].egressSessionBytes += approxBytes;
  }
}

function invalidateMatrixCache(): void {
  matrixCache = null;
}

function buildSlotOverview(slot: ServerSlot): ServerSlotOverview {
  const base = supabaseManager.getSlotMeta(slot);
  const meta = slotMeta[slot];
  const sessionEstimatedMb = Math.round((meta.egressSessionBytes / (1024 * 1024)) * 1000) / 1000;
  const totalDisplayedMb = Math.round((meta.egressBaselineMb + sessionEstimatedMb) * 100) / 100;

  return {
    slot,
    label: slot === 'server1' ? 'Server 1' : 'Server 2',
    configured: base.configured,
    isActive: base.isActive,
    isPaused: base.paused,
    hostMasked: base.hostMasked,
    reachability: classifyReachability(base.configured, meta.lastReachable, meta.lastLatencyMs),
    latencyMs: meta.lastLatencyMs,
    lastCheckedAt: meta.lastCheckedAt,
    lastMigratedAt: meta.lastMigratedAt,
    lastError: meta.lastError,
    egress: {
      baselineMb: meta.egressBaselineMb,
      sessionEstimatedMb,
      totalDisplayedMb,
      calibratedAt: meta.egressCalibratedAt,
    },
  };
}

/**
 * Zero-egress metadata-only HEAD count query. Never downloads rows.
 */
async function headCountTable(
  client: SupabaseClient,
  slot: ServerSlot,
  table: TrackedTableName
): Promise<{
  ok: boolean;
  count: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  schemaStatus: 'Ready' | 'Missing Table' | 'Error';
}> {
  try {
    // HEAD count with minimal column selection
    const res = await client.from(table).select('id', { head: true, count: 'exact' });
    recordEgressEstimate(slot, 350);

    if (res.error) {
      // Fallback if table has no 'id' column (e.g., key-value legacy tables)
      if (/column .*id.* does not exist/i.test(res.error.message ?? '')) {
        const retry = await client.from(table).select('*', { head: true, count: 'exact' });
        recordEgressEstimate(slot, 350);
        if (retry.error) {
          const classified = classifySchemaError(retry.error);
          return {
            ok: false,
            count: null,
            errorCode: classified.errorCode,
            errorMessage: classified.errorMessage,
            schemaStatus: classified.status,
          };
        }
        return {
          ok: true,
          count: retry.count ?? 0,
          errorCode: null,
          errorMessage: null,
          schemaStatus: 'Ready',
        };
      }

      const classified = classifySchemaError(res.error);
      return {
        ok: false,
        count: null,
        errorCode: classified.errorCode,
        errorMessage: classified.errorMessage,
        schemaStatus: classified.status,
      };
    }

    return {
      ok: true,
      count: res.count ?? 0,
      errorCode: null,
      errorMessage: null,
      schemaStatus: 'Ready',
    };
  } catch (err) {
    return {
      ok: false,
      count: null,
      errorCode: 'NET_ERR',
      errorMessage: err instanceof Error ? err.message.slice(0, 140) : 'Connection error.',
      schemaStatus: 'Error',
    };
  }
}

async function probeSlotAndRecord(slot: ServerSlot): Promise<void> {
  const health = await supabaseManager.checkSlotHealth(slot);
  slotMeta[slot].lastCheckedAt = new Date().toISOString();
  slotMeta[slot].lastLatencyMs = health.latencyMs;
  slotMeta[slot].lastReachable = health.reachable;
  slotMeta[slot].lastError = !health.configured
    ? 'Not configured in server environment.'
    : health.reachable
    ? null
    : 'DNS or reachability check failed.';
  recordEgressEstimate(slot, 400);
}

async function buildTableRowStatus(
  tableSpec: (typeof TRACKED_TABLES)[number],
  activeSlot: ServerSlot,
  standbySlot: ServerSlot,
  checkStandby: boolean
): Promise<TableStatusRow> {
  const activeClient = supabaseManager.getClient(activeSlot);
  const standbyMeta = supabaseManager.getSlotMeta(standbySlot);
  const standbyClient = supabaseManager.getClient(standbySlot);

  let activeRows: number | null = null;
  let schemaStatus: 'Ready' | 'Missing Table' | 'Error' = activeClient ? 'Ready' : 'Error';
  let errorCode: string | null = activeClient ? null : 'UNCONFIGURED';
  let errorMessage: string | null = activeClient ? null : 'Active server not configured.';

  if (activeClient) {
    const res = await headCountTable(activeClient, activeSlot, tableSpec.name);
    activeRows = res.count;
    schemaStatus = res.schemaStatus;
    errorCode = res.errorCode;
    errorMessage = res.errorMessage;
  }

  let standbyRows: number | null = null;
  let standbyState: TableStatusRow['standbyState'] = 'unconfigured';

  if (!standbyMeta.configured || !standbyClient) {
    standbyState = 'unconfigured';
  } else if (!checkStandby && standbyMeta.paused) {
    standbyState = 'paused';
  } else {
    const res = await headCountTable(standbyClient, standbySlot, tableSpec.name);
    if (res.ok) {
      standbyRows = res.count;
      standbyState = 'checked';
    } else if (res.schemaStatus === 'Missing Table') {
      standbyState = 'missing';
    } else {
      standbyState = 'error';
    }
  }

  const { delta, hasDelta } = computeTableDelta(activeRows, standbyRows);
  const fallbackStamp = tableLastSyncedAt[tableSpec.name] ?? slotMeta[activeSlot].lastCheckedAt;

  return {
    order: tableSpec.order,
    name: tableSpec.name,
    label: tableSpec.label,
    required: tableSpec.required,
    schemaStatus,
    errorCode,
    errorMessage,
    activeRows,
    standbyRows,
    standbyState,
    delta,
    hasDelta,
    lastSyncedAt: fallbackStamp,
  };
}

// ============================================================================
// STATUS & CONTROL ENDPOINTS
// ============================================================================

dbStatusRouter.get('/admin/db-status/overview', async (req, res) => {
  const force = req.query.force === '1' || req.query.force === 'true';
  const checkStandby = req.query.checkStandby === '1' || req.query.checkStandby === 'true';
  const cacheKey = `${supabaseManager.getActiveSlot()}:${checkStandby ? 'standby' : 'active'}`;

  if (!force && matrixCache && matrixCache.key === cacheKey && matrixCache.expiresAt > Date.now()) {
    res.json({
      ...matrixCache.payload,
      cacheHit: true,
    });
    return;
  }

  const s1Base = supabaseManager.getSlotMeta('server1');
  const s2Base = supabaseManager.getSlotMeta('server2');
  const activeSlot: ServerSlot = supabaseManager.getActiveSlot();
  const standbySlot: ServerSlot = activeSlot === 'server1' ? 'server2' : 'server1';

  // Probe active server always; probe standby on force or explicit checkStandby (saves egress when paused)
  const probeTasks: Promise<void>[] = [probeSlotAndRecord(activeSlot)];
  if (checkStandby || force || !supabaseManager.getSlotMeta(standbySlot).paused || !slotMeta[standbySlot].lastCheckedAt) {
    probeTasks.push(probeSlotAndRecord(standbySlot));
  }
  await Promise.all(probeTasks);

  const tables = await Promise.all(
    TRACKED_TABLES.map((spec) => buildTableRowStatus(spec, activeSlot, standbySlot, checkStandby))
  );

  const nowIso = new Date().toISOString();
  const coreTablesReady = tables.filter((t) => t.required && t.schemaStatus === 'Ready').length;
  const totalActiveRows = tables.reduce((s, t) => s + (t.activeRows ?? 0), 0);
  const deltaTableCount = tables.filter((t) => t.hasDelta).length;
  const missingTableCount = tables.filter((t) => t.schemaStatus === 'Missing Table').length;

  const s1Overview = buildSlotOverview('server1');
  const s2Overview = buildSlotOverview('server2');

  const payload: DbStatusOverviewPayload = {
    routingLabel: formatRoutingLabel(s1Base.isActive, s2Base.isActive),
    activeSlot: s1Base.isActive ? 'server1' : s2Base.isActive ? 'server2' : null,
    allPaused: supabaseManager.isAllPaused(),
    server1: s1Overview,
    server2: s2Overview,
    standbyChecked: checkStandby,
    cacheHit: false,
    cacheTtlSeconds: CACHE_TTL_MS / 1000,
    summary: {
      coreTablesReady,
      coreTablesTotal: REQUIRED_TABLES.length,
      totalActiveRows,
      deltaTableCount,
      missingTableCount,
      lastCheckedAt: nowIso,
    },
    tables,
  };

  matrixCache = {
    key: cacheKey,
    expiresAt: Date.now() + CACHE_TTL_MS,
    payload,
  };

  res.json(payload);
});

dbStatusRouter.post('/admin/db-status/test', failoverLimiter, async (req, res) => {
  const parsed = z.object({ slot: z.enum(['server1', 'server2']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid server slot.' });
    return;
  }
  await probeSlotAndRecord(parsed.data.slot);
  invalidateMatrixCache();
  await writeAuditLog({
    actorUid: req.sessionUser!.uid,
    action: 'db_status.test_connection',
    entity: parsed.data.slot,
  });
  res.json({ server: buildSlotOverview(parsed.data.slot) });
});

dbStatusRouter.post('/admin/db-status/switch', failoverLimiter, async (req, res) => {
  const parsed = z
    .object({
      target: z.enum(['server1', 'server2']),
      mode: z.enum(['activate', 'pause']),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid routing switch payload.' });
    return;
  }
  try {
    await supabaseManager.setSlotMode(parsed.data.target, parsed.data.mode);
    await Promise.all([probeSlotAndRecord('server1'), probeSlotAndRecord('server2')]);
    invalidateMatrixCache();
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: `db_status.${parsed.data.mode}`,
      entity: parsed.data.target,
    });
    const s1 = buildSlotOverview('server1');
    const s2 = buildSlotOverview('server2');
    res.json({
      ok: true,
      routingLabel: formatRoutingLabel(s1.isActive, s2.isActive),
      server1: s1,
      server2: s2,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to switch server routing.',
    });
  }
});

// Write-only credential update (NEVER echoes keys back)
dbStatusRouter.post('/admin/db-status/credentials', failoverLimiter, async (req, res) => {
  const parsed = z
    .object({
      slot: z.enum(['server1', 'server2']),
      url: z.string().trim().min(10, 'Enter a valid HTTPS Supabase project URL.').max(300),
      serviceRoleKey: z.string().trim().min(20, 'Enter a valid service role key.').max(2000),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
    return;
  }
  try {
    supabaseManager.updateSlotCredentials(
      parsed.data.slot,
      parsed.data.url,
      parsed.data.serviceRoleKey
    );
    await probeSlotAndRecord(parsed.data.slot);
    invalidateMatrixCache();
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: 'db_status.credentials_updated',
      entity: parsed.data.slot,
    });
    res.json({ ok: true, server: buildSlotOverview(parsed.data.slot) });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to update server credentials.',
    });
  }
});

dbStatusRouter.post('/admin/db-status/egress', async (req, res) => {
  const parsed = z
    .object({
      slot: z.enum(['server1', 'server2']),
      action: z.enum(['calibrate', 'reset']),
      baselineMb: z.coerce.number().min(0).max(1_000_000).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid egress calibration request.' });
    return;
  }
  const meta = slotMeta[parsed.data.slot];
  if (parsed.data.action === 'reset') {
    meta.egressBaselineMb = 0;
    meta.egressSessionBytes = 0;
    meta.egressCalibratedAt = new Date().toISOString();
  } else {
    meta.egressBaselineMb = Math.max(0, Math.round((parsed.data.baselineMb ?? 0) * 100) / 100);
    meta.egressSessionBytes = 0;
    meta.egressCalibratedAt = new Date().toISOString();
  }
  invalidateMatrixCache();
  res.json({ ok: true, server: buildSlotOverview(parsed.data.slot) });
});

dbStatusRouter.post('/admin/db-status/table/refresh', async (req, res) => {
  const parsed = z
    .object({
      table: z.string().trim(),
      checkStandby: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success || !TRACKED_TABLE_SET.has(parsed.data.table)) {
    res.status(400).json({ error: 'Invalid tracked table name.' });
    return;
  }
  const spec = TRACKED_TABLES.find((t) => t.name === parsed.data.table)!;
  const activeSlot = supabaseManager.getActiveSlot();
  const standbySlot: ServerSlot = activeSlot === 'server1' ? 'server2' : 'server1';
  const row = await buildTableRowStatus(spec, activeSlot, standbySlot, Boolean(parsed.data.checkStandby));
  invalidateMatrixCache();
  res.json({ table: row });
});

dbStatusRouter.post('/admin/db-status/table/pull-cache', async (req, res) => {
  const parsed = z.object({ table: z.string().trim() }).safeParse(req.body);
  if (!parsed.success || !TRACKED_TABLE_SET.has(parsed.data.table)) {
    res.status(400).json({ error: 'Invalid tracked table name.' });
    return;
  }
  const tableName = parsed.data.table as TrackedTableName;
  supabaseManager.clearColumnCache();
  supabaseManager.bumpTableVersion(tableName);
  tableLastSyncedAt[tableName] = new Date().toISOString();
  invalidateMatrixCache();
  await writeAuditLog({
    actorUid: req.sessionUser!.uid,
    action: 'db_status.pull_cache',
    entity: tableName,
  });
  res.json({ ok: true, table: tableName, syncedAt: tableLastSyncedAt[tableName] });
});

dbStatusRouter.get('/admin/db-status/setup-sql', (req, res) => {
  const requested = typeof req.query.table === 'string' ? req.query.table.trim() : '';
  if (requested) {
    if (!TRACKED_TABLE_SET.has(requested)) {
      res.status(400).json({ error: 'Unknown table name.' });
      return;
    }
    const tableName = requested as TrackedTableName;
    res.json({
      scope: tableName,
      sql: buildSingleTableSetupSql(tableName),
    });
    return;
  }
  res.json({
    scope: 'master_12_tables',
    sql: buildMaster12TableSetupSql(),
  });
});

// ============================================================================
// 4-PHASE TRANSFER & REPLACE MIGRATION ENGINE
// preflight -> clear -> copy (adaptive chunking + retry) -> finalize
// NEVER auto-switches Active/Paused server states on success or failure.
// ============================================================================

async function withAdaptiveRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 350 * Math.pow(2, i)));
    }
  }
  throw lastErr;
}

async function clearTargetTableCleanly(
  dstClient: SupabaseClient,
  table: TrackedTableName
): Promise<void> {
  // Safe PostgREST truncate-equivalent delete (handles uuid, int, or text id)
  const delRes = await dstClient
    .from(table)
    .delete()
    .not('id', 'is', null);

  if (!delRes.error) return;

  // Fallback for tables lacking an `id` column
  if (/column .*id.* does not exist/i.test(delRes.error.message ?? '')) {
    const { data: keys } = await dstClient.from(table).select('*').limit(1);
    if (!keys || keys.length === 0) return;
    const firstCol = Object.keys(keys[0] as Record<string, unknown>)[0];
    if (firstCol) {
      const retry = await dstClient.from(table).delete().not(firstCol, 'is', null);
      if (retry.error) throw new Error(`Clear failed: ${retry.error.message}`);
    }
    return;
  }

  throw new Error(`Clear failed: ${delRes.error.message}`);
}

async function runMigrationV2Job(job: MigrationV2Job): Promise<void> {
  const srcClient = supabaseManager.getClient(job.source);
  const dstClient = supabaseManager.getClient(job.target);

  if (!srcClient || !dstClient) {
    job.phase = 'failed';
    job.error = 'Both source and target servers must be configured before migration.';
    job.finishedAt = new Date().toISOString();
    return;
  }

  try {
    // ── PHASE 1: PREFLIGHT ────────────────────────────────────────────────
    job.phase = 'preflight';
    await Promise.all([probeSlotAndRecord(job.source), probeSlotAndRecord(job.target)]);
    if (!slotMeta[job.source].lastReachable || !slotMeta[job.target].lastReachable) {
      throw new Error('Source or target server failed DNS/reachability preflight check.');
    }

    for (const item of job.tables) {
      job.currentTable = item.name;
      const [srcProbe, dstProbe] = await Promise.all([
        headCountTable(srcClient, job.source, item.name),
        headCountTable(dstClient, job.target, item.name),
      ]);

      if (!srcProbe.ok || !dstProbe.ok) {
        if (!item.required && (srcProbe.schemaStatus === 'Missing Table' || dstProbe.schemaStatus === 'Missing Table')) {
          item.state = 'Skipped (Optional)';
          continue;
        }
        const side = !srcProbe.ok ? job.source : job.target;
        const detail = !srcProbe.ok ? srcProbe.errorMessage : dstProbe.errorMessage;
        item.state = 'Error';
        item.error = `${side} preflight failed: ${detail ?? 'Schema unavailable'}`;
        job.failingTable = item.name;
        throw new Error(`Preflight failed on ${item.name} (${side}): ${detail ?? 'Missing table or schema error'}`);
      }

      item.sourceRows = srcProbe.count ?? 0;
    }

    // ── PHASE 2 & 3: CLEAR & ADAPTIVE COPY ────────────────────────────────
    for (const item of job.tables) {
      if (item.state === 'Skipped (Optional)') continue;

      // Clear target table cleanly
      job.phase = 'clear';
      job.currentTable = item.name;
      item.state = 'Clearing Target';
      await withAdaptiveRetry(() => clearTargetTableCleanly(dstClient, item.name), 2);

      // Copy rows with adaptive chunk sizing (250 -> 125 -> 60 -> 25 on timeout/error)
      job.phase = 'copy';
      item.state = 'Copying';
      let offset = 0;
      let chunkSize = 250;
      item.chunkSizeUsed = chunkSize;

      while (true) {
        let rows: Array<Record<string, unknown>> = [];
        let batchDone = false;

        while (!batchDone) {
          try {
            const readRes = await srcClient
              .from(item.name)
              .select('*')
              .range(offset, offset + chunkSize - 1);
            if (readRes.error) throw new Error(`Read error: ${readRes.error.message}`);
            rows = (readRes.data ?? []) as Array<Record<string, unknown>>;
            recordEgressEstimate(job.source, JSON.stringify(rows).length);
            batchDone = true;
          } catch (err) {
            if (chunkSize > 25) {
              chunkSize = Math.max(25, Math.floor(chunkSize / 2));
              item.chunkSizeUsed = chunkSize;
              await new Promise((r) => setTimeout(r, 300));
            } else {
              item.state = 'Error';
              item.error = err instanceof Error ? err.message : 'Read timeout.';
              job.failingTable = item.name;
              throw new Error(`Copy failed reading ${item.name}: ${item.error}`);
            }
          }
        }

        if (rows.length === 0) break;

        // Write chunk with retry & splitting fallback
        let written = 0;
        let writeChunk = chunkSize;
        while (written < rows.length) {
          const slice = rows.slice(written, written + writeChunk);
          try {
            await withAdaptiveRetry(async () => {
              const { error } = await dstClient.from(item.name).insert(slice);
              if (error) throw new Error(`Insert error: ${error.message}`);
            }, 2);
            written += slice.length;
            item.copiedRows += slice.length;
            job.rowsCopiedTotal += slice.length;
            recordEgressEstimate(job.target, 350);
          } catch (err) {
            if (writeChunk > 25) {
              writeChunk = Math.max(25, Math.floor(writeChunk / 2));
              item.chunkSizeUsed = writeChunk;
              await new Promise((r) => setTimeout(r, 300));
            } else {
              item.state = 'Error';
              item.error = err instanceof Error ? err.message : 'Write failed.';
              job.failingTable = item.name;
              throw new Error(`Copy failed writing ${item.name}: ${item.error}`);
            }
          }
        }

        offset += rows.length;
        if (rows.length < chunkSize) break;
      }

      // ── PHASE 4 (Per-Table Verify inside Finalize Check) ────────────────
      const verify = await headCountTable(dstClient, job.target, item.name);
      item.verifiedTargetRows = verify.count;
      if (!verify.ok || (item.sourceRows !== null && verify.count !== item.sourceRows)) {
        item.state = 'Error';
        item.error = `Row count mismatch (source ${item.sourceRows ?? '?'}, target ${verify.count ?? '?'}).`;
        job.failingTable = item.name;
        throw new Error(`Verification mismatch on ${item.name}: source=${item.sourceRows}, target=${verify.count}`);
      }

      item.state = 'Complete';
      tableLastSyncedAt[item.name] = new Date().toISOString();
    }

    // ── PHASE 4: FINALIZE ─────────────────────────────────────────────────
    job.phase = 'finalize';
    job.currentTable = null;
    const finishedAt = new Date().toISOString();
    slotMeta[job.target].lastMigratedAt = finishedAt;
    job.phase = 'completed';
    job.finishedAt = finishedAt;
    invalidateMatrixCache();
  } catch (err) {
    job.phase = 'failed';
    job.error = err instanceof Error ? err.message : 'Unexpected migration failure.';
    job.finishedAt = new Date().toISOString();
    invalidateMatrixCache();
    // Safe Failure Guarantee: NEVER auto-switch Active / Paused states!
  }
}

dbStatusRouter.get('/admin/db-status/migration', (_req, res) => {
  res.json({ job: activeMigrationV2 });
});

dbStatusRouter.post('/admin/db-status/migrate', failoverLimiter, async (req, res) => {
  const parsed = z
    .object({
      source: z.enum(['server1', 'server2']),
      target: z.enum(['server1', 'server2']),
      table: z.string().trim().optional(),
      confirmReplace: z.literal(true),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: 'Confirm Transfer & Replace before starting migration.' });
    return;
  }
  if (parsed.data.source === parsed.data.target) {
    res.status(400).json({ error: 'Source and target servers must be different.' });
    return;
  }
  if (
    activeMigrationV2 &&
    ['preflight', 'clear', 'copy', 'finalize'].includes(activeMigrationV2.phase)
  ) {
    res.status(409).json({ error: 'A migration job is already running.' });
    return;
  }

  let targetSpecs = [...TRACKED_TABLES];
  let onlyTable: TrackedTableName | null = null;
  if (parsed.data.table) {
    if (!TRACKED_TABLE_SET.has(parsed.data.table)) {
      res.status(400).json({ error: 'Invalid table selected for migration.' });
      return;
    }
    onlyTable = parsed.data.table as TrackedTableName;
    targetSpecs = TRACKED_TABLES.filter((t) => t.name === onlyTable);
  }

  const tables: MigrationTableProgress[] = targetSpecs.map((spec) => ({
    order: spec.order,
    name: spec.name,
    label: spec.label,
    required: spec.required,
    state: 'Waiting',
    sourceRows: null,
    copiedRows: 0,
    verifiedTargetRows: null,
    chunkSizeUsed: null,
    error: null,
  }));

  const job: MigrationV2Job = {
    jobId: crypto.randomUUID(),
    source: parsed.data.source,
    target: parsed.data.target,
    onlyTable,
    phase: 'preflight',
    currentTable: null,
    rowsCopiedTotal: 0,
    tables,
    error: null,
    failingTable: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
  };
  activeMigrationV2 = job;

  await writeAuditLog({
    actorUid: req.sessionUser!.uid,
    action: onlyTable ? 'db_status.migrate_table' : 'db_status.migrate_full',
    entity: `${parsed.data.source}->${parsed.data.target}`,
    entityId: onlyTable ?? job.jobId,
  });

  void runMigrationV2Job(job);
  res.status(202).json({ job });
});
