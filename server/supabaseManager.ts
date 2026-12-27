import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ERP_TABLES, type ErpTableName } from '../shared/constants.ts';
import type { MigrationJob, ServerHealthSnapshot } from '../shared/types.ts';
import { maskHost, serverEnv } from './env.ts';
import { validateSafeSupabaseUrl } from './security.ts';

type ServerSlot = 'server1' | 'server2';

interface SlotState {
  url: string;
  key: string;
  configured: boolean;
  paused: boolean;
  client: SupabaseClient | null;
}

const EXCLUDED_PROJECTION_COLS = new Set([
  'raw_data',
  'password',
  'password_hash',
  'pass',
  'pwd',
  'salt',
  'secret',
  'token',
  'session_token',
]);

class SupabaseManager {
  private activeSlot: ServerSlot = 'server1';
  private slots: Record<ServerSlot, SlotState>;
  private tableVersions: Record<string, string> = {};
  private migrationJob: MigrationJob | null = null;
  private columnCache = new Map<string, { cols: string[]; expiresAt: number }>();

  constructor() {
    this.slots = {
      server1: this.initSlot(serverEnv.server1.url, serverEnv.server1.serviceRoleKey, false),
      server2: this.initSlot(serverEnv.server2.url, serverEnv.server2.serviceRoleKey, true),
    };

    const bootStamp = new Date().toISOString();
    for (const table of ERP_TABLES) {
      this.tableVersions[table] = `${bootStamp}:0`;
    }
  }

  private initSlot(url: string, key: string, defaultPaused: boolean): SlotState {
    const valid = Boolean(url && key && validateSafeSupabaseUrl(url));
    return {
      url,
      key,
      configured: valid,
      paused: defaultPaused,
      client: valid
        ? createClient(url, key, {
            auth: {
              persistSession: false,
              autoRefreshToken: false,
              detectSessionInUrl: false,
            },
          })
        : null,
    };
  }

  isConfigured(): boolean {
    return this.slots.server1.configured || this.slots.server2.configured;
  }

  getActiveSlot(): ServerSlot {
    return this.activeSlot;
  }

  isAllPaused(): boolean {
    return this.slots.server1.paused && this.slots.server2.paused;
  }

  getSlotMeta(slot: ServerSlot): {
    slot: ServerSlot;
    configured: boolean;
    paused: boolean;
    isActive: boolean;
    hostMasked: string | null;
  } {
    const state = this.slots[slot];
    return {
      slot,
      configured: state.configured,
      paused: state.paused,
      isActive: this.activeSlot === slot && !state.paused && state.configured,
      hostMasked: maskHost(state.url),
    };
  }

  updateSlotCredentials(slot: ServerSlot, url: string, serviceRoleKey: string): void {
    const cleanUrl = url.trim().replace(/\/+$/, '');
    const cleanKey = serviceRoleKey.trim();
    if (!cleanUrl || !cleanKey) {
      throw new Error('Both Supabase URL and service role key are required.');
    }
    if (!validateSafeSupabaseUrl(cleanUrl)) {
      throw new Error('Invalid or unsafe database URL. Must be a public HTTPS Supabase endpoint.');
    }
    const prevPaused = this.slots[slot].paused;
    this.slots[slot] = this.initSlot(cleanUrl, cleanKey, prevPaused);
    this.columnCache.clear();
  }

  clearColumnCache(): void {
    this.columnCache.clear();
  }

  getClient(slot?: ServerSlot): SupabaseClient | null {
    const target = slot ?? this.activeSlot;
    const state = this.slots[target];
    if (!state.configured || !state.client) return null;
    if (!slot && state.paused) return null;
    return state.client;
  }

  requireClient(): SupabaseClient {
    const client = this.getClient();
    if (!client) {
      throw new Error('Active Supabase server is not configured or is currently paused.');
    }
    return client;
  }

  bumpTableVersion(table: ErpTableName | string): void {
    const prev = this.tableVersions[table] || '1970-01-01T00:00:00.000Z:0';
    const seq = Number(prev.split(':').pop() || 0) + 1;
    this.tableVersions[table] = `${new Date().toISOString()}:${seq}`;
  }

  getVersions(): Record<string, string> {
    return { ...this.tableVersions };
  }

  /**
   * Discovers the real column names of an existing Supabase table once (10 min cache)
   * and strips heavy blobs (raw_data) and sensitive credential columns.
   */
  async resolveSafeColumns(table: ErpTableName, preferred: readonly string[]): Promise<string[]> {
    const cacheKey = `${this.activeSlot}:${table}`;
    const cached = this.columnCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.cols;
    }

    const client = this.getClient();
    if (!client) return [...preferred];

    try {
      const { data, error } = await client.from(table).select('*').limit(1);
      if (error) return [...preferred];
      if (!data || data.length === 0) return [...preferred];

      const realCols = Object.keys(data[0] as Record<string, unknown>).filter(
        (col) => !EXCLUDED_PROJECTION_COLS.has(col.toLowerCase())
      );
      if (realCols.length === 0) return [...preferred];

      // Preserve preferred order first, then append any extra real columns from existing schema
      const realSet = new Set(realCols);
      const ordered = preferred.filter((c) => realSet.has(c));
      const extras = realCols.filter((c) => !ordered.includes(c));
      const finalCols = [...ordered, ...extras].slice(0, 28);

      this.columnCache.set(cacheKey, {
        cols: finalCols,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      return finalCols;
    } catch {
      return [...preferred];
    }
  }

  /**
   * Discovers all non-excluded columns present on an existing table and returns
   * the intersection with `wanted`. Cached per slot+table for 10 minutes.
   */
  async discoverExistingColumns(table: ErpTableName, wanted: readonly string[]): Promise<string[]> {
    const cacheKey = `${this.activeSlot}:${table}:__all__`;
    const cached = this.columnCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      const realSet = new Set(cached.cols);
      const matched = wanted.filter((c) => realSet.has(c));
      return matched.length > 0 ? matched : [...wanted];
    }

    const client = this.getClient();
    if (!client) return [...wanted];

    try {
      const { data, error } = await client.from(table).select('*').limit(1);
      if (error || !data || data.length === 0) return [...wanted];

      const realCols = Object.keys(data[0] as Record<string, unknown>).filter(
        (col) => !EXCLUDED_PROJECTION_COLS.has(col.toLowerCase())
      );
      if (realCols.length === 0) return [...wanted];

      this.columnCache.set(cacheKey, {
        cols: realCols,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      const realSet = new Set(realCols);
      const matched = wanted.filter((c) => realSet.has(c));
      return matched.length > 0 ? matched : [...wanted];
    } catch {
      return [...wanted];
    }
  }

  /**
   * Inspects a table's `id` column type (`uuid` | `text` | `int` | `unknown`),
   * whether Postgres reports a default, and current max integer id when numeric.
   * Uses PostgREST OpenAPI schema first so it works even when the table is empty.
   */
  async inspectIdColumn(table: ErpTableName): Promise<{
    exists: boolean;
    kind: 'uuid' | 'text' | 'int' | 'unknown';
    hasDefault: boolean;
    maxIntId: number;
  }> {
    const state = this.slots[this.activeSlot];
    const result: {
      exists: boolean;
      kind: 'uuid' | 'text' | 'int' | 'unknown';
      hasDefault: boolean;
      maxIntId: number;
    } = { exists: true, kind: 'unknown', hasDefault: false, maxIntId: 0 };

    if (!state.configured || !state.client) return result;

    // 1. Try PostgREST OpenAPI schema (works even when the table has 0 rows)
    try {
      const baseUrl = state.url.replace(/\/+$/, '');
      const resp = await fetch(`${baseUrl}/rest/v1/`, {
        method: 'GET',
        headers: {
          apikey: state.key,
          Authorization: `Bearer ${state.key}`,
          Accept: 'application/openapi+json, application/json',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (resp.ok) {
        const spec = (await resp.json()) as {
          definitions?: Record<
            string,
            {
              properties?: Record<
                string,
                { type?: string; format?: string; default?: unknown; description?: string }
              >;
            }
          >;
        };
        const tableDef = spec.definitions?.[table];
        if (tableDef?.properties) {
          const idProp = tableDef.properties.id;
          if (!idProp) {
            return { exists: false, kind: 'unknown', hasDefault: false, maxIntId: 0 };
          }
          const fmt = String(idProp.format ?? '').toLowerCase();
          const typ = String(idProp.type ?? '').toLowerCase();
          const hasDefault =
            idProp.default !== undefined && idProp.default !== null && idProp.default !== '';
          if (fmt === 'uuid') {
            result.kind = 'uuid';
          } else if (typ === 'integer' || fmt.includes('int') || fmt === 'bigint' || fmt === 'serial') {
            result.kind = 'int';
          } else if (typ === 'string' || fmt === 'text' || fmt.includes('char')) {
            result.kind = 'text';
          }
          result.hasDefault = hasDefault;
        }
      }
    } catch {
      // OpenAPI disabled or unreachable — fall back to sample row check below
    }

    // 2. Check existing rows for max integer id (or to infer kind if OpenAPI was unavailable)
    try {
      const { data, error } = await state.client
        .from(table)
        .select('id')
        .order('id', { ascending: false })
        .limit(1);
      if (!error && data && data.length > 0) {
        const sample = (data[0] as Record<string, unknown>).id;
        if (result.kind === 'unknown' && sample !== null && sample !== undefined) {
          if (typeof sample === 'number' && Number.isInteger(sample)) {
            result.kind = 'int';
          } else {
            const s = String(sample);
            if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) {
              result.kind = 'uuid';
            } else if (/^\d+$/.test(s)) {
              result.kind = 'int';
            } else {
              result.kind = 'text';
            }
          }
        }
        if (result.kind === 'int' && sample !== null && sample !== undefined) {
          const parsed = Number(sample);
          if (Number.isFinite(parsed) && parsed > 0) {
            result.maxIntId = Math.floor(parsed);
          }
        }
      }
    } catch {
      // ignore fallback probe failure
    }

    return result;
  }

  async checkSlotHealth(slot: ServerSlot): Promise<{
    configured: boolean;
    reachable: boolean;
    status: 'active' | 'paused' | 'unconfigured' | 'unreachable';
    latencyMs: number | null;
    hostMasked: string | null;
  }> {
    const state = this.slots[slot];
    const hostMasked = maskHost(state.url);
    if (!state.configured || !state.client) {
      return {
        configured: false,
        reachable: false,
        status: 'unconfigured',
        latencyMs: null,
        hostMasked,
      };
    }

    const start = Date.now();
    try {
      const host = new URL(state.url).hostname;
      await dns.lookup(host);
      const { error } = await state.client
        .from('users')
        .select('id', { head: true, count: 'estimated' });
      const latencyMs = Date.now() - start;
      if (error && !/permission denied/i.test(error.message)) {
        return {
          configured: true,
          reachable: false,
          status: 'unreachable',
          latencyMs,
          hostMasked,
        };
      }
      const status =
        this.activeSlot === slot && !state.paused ? 'active' : 'paused';
      return {
        configured: true,
        reachable: true,
        status,
        latencyMs,
        hostMasked,
      };
    } catch {
      return {
        configured: true,
        reachable: false,
        status: 'unreachable',
        latencyMs: Date.now() - start,
        hostMasked,
      };
    }
  }

  async getHealthSnapshot(): Promise<ServerHealthSnapshot> {
    const [s1, s2] = await Promise.all([
      this.checkSlotHealth('server1'),
      this.checkSlotHealth('server2'),
    ]);
    const activeHealth = this.activeSlot === 'server1' ? s1 : s2;
    return {
      configured: this.isConfigured(),
      dbConnected: activeHealth.reachable && activeHealth.status === 'active',
      activeServer: this.activeSlot,
      server1: s1,
      server2: s2,
      message: !this.isConfigured()
        ? 'Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server Secrets to connect your existing database.'
        : undefined,
    };
  }

  /**
   * Manual-only switching — never auto-switches behind an operator's back.
   */
  async setSlotMode(target: ServerSlot, mode: 'activate' | 'pause'): Promise<ServerHealthSnapshot> {
    const state = this.slots[target];
    if (!state.configured) {
      throw new Error(`${target === 'server1' ? 'Server 1' : 'Server 2'} is not configured.`);
    }

    if (mode === 'pause') {
      state.paused = true;
      return this.getHealthSnapshot();
    }

    const health = await this.checkSlotHealth(target);
    if (!health.reachable) {
      throw new Error(`${target === 'server1' ? 'Server 1' : 'Server 2'} failed reachability check.`);
    }

    const other: ServerSlot = target === 'server1' ? 'server2' : 'server1';
    this.slots[target].paused = false;
    this.slots[other].paused = true;
    this.activeSlot = target;
    this.columnCache.clear();
    return this.getHealthSnapshot();
  }

  getMigrationStatus(): MigrationJob | null {
    return this.migrationJob;
  }

  startTransferAndReplace(source: ServerSlot, target: ServerSlot): MigrationJob {
    if (source === target) {
      throw new Error('Source and target servers must be different.');
    }
    if (!this.slots[source].configured || !this.slots[target].configured) {
      throw new Error('Both Server 1 and Server 2 must be configured before migration.');
    }
    if (
      this.migrationJob &&
      ['checking', 'transferring', 'verifying'].includes(this.migrationJob.status)
    ) {
      throw new Error('A migration job is already running.');
    }

    const job: MigrationJob = {
      jobId: crypto.randomUUID(),
      source,
      target,
      status: 'checking',
      currentTable: null,
      tablesDone: 0,
      tablesTotal: ERP_TABLES.length,
      rowsTransferred: 0,
      verification: [],
      startedAt: new Date().toISOString(),
    };
    this.migrationJob = job;

    void this.runMigration(source, target, job);
    return job;
  }

  private async withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
    let lastError: unknown;
    for (let i = 0; i < attempts; i++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, i)));
      }
    }
    throw lastError;
  }

  private async runMigration(
    source: ServerSlot,
    target: ServerSlot,
    job: MigrationJob
  ): Promise<void> {
    const srcClient = this.getClient(source);
    const dstClient = this.getClient(target);
    if (!srcClient || !dstClient) {
      job.status = 'failed';
      job.error = 'Missing Supabase client credentials for transfer.';
      job.finishedAt = new Date().toISOString();
      return;
    }

    try {
      const [srcHealth, dstHealth] = await Promise.all([
        this.checkSlotHealth(source),
        this.checkSlotHealth(target),
      ]);
      if (!srcHealth.reachable || !dstHealth.reachable) {
        throw new Error('Source or target server failed DNS/reachability check.');
      }

      job.status = 'transferring';
      const CHUNK_SIZE = 250;

      for (const table of ERP_TABLES) {
        job.currentTable = table;
        let offset = 0;
        let tableTransferred = 0;

        while (true) {
          const rows = await this.withRetry(async () => {
            const { data, error } = await srcClient
              .from(table)
              .select('*')
              .range(offset, offset + CHUNK_SIZE - 1);
            if (error) throw new Error(`${table} read error: ${error.message}`);
            return (data ?? []) as Record<string, unknown>[];
          });

          if (rows.length === 0) break;

          await this.withRetry(async () => {
            const { error } = await dstClient.from(table).upsert(rows, { onConflict: 'id' });
            if (error) throw new Error(`${table} write error: ${error.message}`);
          });

          tableTransferred += rows.length;
          job.rowsTransferred += rows.length;
          offset += rows.length;
          if (rows.length < CHUNK_SIZE) break;
        }

        const [srcCountRes, dstCountRes] = await Promise.all([
          srcClient.from(table).select('id', { head: true, count: 'exact' }),
          dstClient.from(table).select('id', { head: true, count: 'exact' }),
        ]);

        const sourceCount = srcCountRes.count ?? tableTransferred;
        const targetCount = dstCountRes.count ?? tableTransferred;
        job.verification.push({
          table,
          sourceCount,
          targetCount,
          matched: sourceCount === targetCount,
        });
        job.tablesDone += 1;
      }

      job.status = 'verifying';
      const mismatches = job.verification.filter((v) => !v.matched);
      if (mismatches.length > 0) {
        job.status = 'failed';
        job.error = `Row count mismatch detected in: ${mismatches.map((m) => m.table).join(', ')}`;
      } else {
        job.status = 'completed';
      }
      job.currentTable = null;
      job.finishedAt = new Date().toISOString();
    } catch (err) {
      job.status = 'failed';
      job.error = err instanceof Error ? err.message : 'Unexpected migration failure.';
      job.finishedAt = new Date().toISOString();
    }
  }
}

export const supabaseManager = new SupabaseManager();

export async function writeAuditLog(entry: {
  actorUid: string;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const client = supabaseManager.getClient();
  if (!client) return;
  try {
    await client.from('activity_logs').insert({
      actor_uid: entry.actorUid,
      action: entry.action,
      entity: entry.entity,
      entity_id: entry.entityId ?? null,
      details: entry.details ? JSON.stringify(entry.details) : null,
      created_at: new Date().toISOString(),
    });
    supabaseManager.bumpTableVersion('activity_logs');
  } catch {
    // Non-blocking audit logging; never breaks core ERP requests
  }
}
