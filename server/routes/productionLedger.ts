import { Router } from 'express';
import * as XLSX from 'xlsx';
import {
  DEFAULT_IN_HOUSE_UNITS,
  buildUnitSpecMap,
  normalizeCanonicalUnit,
  type CanonicalUnitMasterRow,
} from '../../shared/dashboardCalcEngine.ts';
import {
  LEDGER_DATA_COLUMNS,
  LEDGER_DB_SELECT_COLUMNS,
  buildLedgerSummary,
  computeLedgerRecord,
  isSubContactFloor,
  mapDbRowToLedgerRecord,
  mapLedgerRecordToDbPayload,
  parseExcelDate,
  toDisplayFloorName,
  validateLedgerRecord,
  type ProductionLedgerRecord,
  type ProductionLedgerSummary,
} from '../../shared/productionLedgerSchema.ts';
import type { SessionUser } from '../../shared/types.ts';
import { hasTabAccess, requireAdmin, requireAuth } from '../authMiddleware.ts';
import { createTableAutoIdInserter } from '../autoIdInserter.ts';
import { createEtag, sanitizeCsvFilterValue } from '../security.ts';
import { supabaseManager, writeAuditLog } from '../supabaseManager.ts';

export const productionLedgerRouter = Router();

const MAX_SCAN_ROWS = 10_000;
const DB_PAGE_BATCH = 1000;

function getAllowedUnitsCanonSet(user: SessionUser): Set<string> | null {
  if (user.role === 'admin') return null;
  if (
    !user.assignedUnits ||
    user.assignedUnits.length === 0 ||
    user.assignedUnits.some((u) => ['*', 'all', 'all units'].includes(u.trim().toLowerCase()))
  ) {
    return null;
  }
  const set = new Set<string>();
  for (const raw of user.assignedUnits) {
    const canon = normalizeCanonicalUnit(raw);
    if (canon && canon !== 'UNASSIGNED' && canon !== 'all' && canon !== 'In-House') {
      set.add(canon);
    }
  }
  return set.size > 0 ? set : null;
}

function getPermissions(user: SessionUser) {
  const isAdmin = user.role === 'admin';
  const canWrite = isAdmin || user.role === 'manager' || user.role === 'operator';
  return {
    canCreate: canWrite,
    canEdit: canWrite,
    canDelete: isAdmin || user.role === 'manager' || user.role === 'operator',
    canImportExcel: isAdmin,
    isAdmin,
  };
}

function isIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function sanitizeExcelText(val: string): string {
  if (!val) return '';
  if (/^[=+\-@\t\r]/.test(val)) return `'${val}`;
  return val;
}

async function fetchFactoryUnitMaster(): Promise<CanonicalUnitMasterRow[]> {
  const client = supabaseManager.getClient();
  if (!client) return [];
  try {
    const { data, error } = await client
      .from('factory_units')
      .select(
        'unit_name, production_capacity, total_machine, avg_prod_per_machine, target_efficiency, display_order'
      );
    if (error || !data) return [];
    return data as unknown as CanonicalUnitMasterRow[];
  } catch {
    return [];
  }
}

function isDuplicateConstraintError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '23505') return true;
  return /duplicate key|unique constraint/i.test(err.message ?? '');
}

async function findExistingDuplicate(
  dateStr: string,
  canonFloor: string,
  excludeId?: string
): Promise<{ id: string; floor: string } | null> {
  const client = supabaseManager.getClient();
  if (!client) return null;
  const { data, error } = await client
    .from('production_ledger')
    .select('id, floor, unit')
    .eq('date', dateStr)
    .limit(50);

  if (error || !data) return null;
  for (const row of data as Array<Record<string, unknown>>) {
    const rowId = String(row.id ?? '');
    if (excludeId && rowId === excludeId) continue;
    const rawFloor = String(row.floor ?? row.unit ?? '').trim();
    const isSub = isSubContactFloor(rawFloor) || isSubContactFloor(String(row.unit ?? ''));
    const rowCanon = isSub ? 'SUB-CONTACT' : normalizeCanonicalUnit(rawFloor);
    if (rowCanon === canonFloor) {
      return { id: rowId, floor: toDisplayFloorName(rowCanon) };
    }
  }
  return null;
}

interface FilteredFetchResult {
  allRecords: ProductionLedgerRecord[];
  unitOptions: string[];
  yearOptions: string[];
  existingCols: string[];
  unitMasterRows: CanonicalUnitMasterRow[];
}

async function fetchFilteredLedgerRecords(
  user: SessionUser,
  filters: {
    unit: string;
    year: string;
    dateFrom: string;
    dateTo: string;
  }
): Promise<FilteredFetchResult> {
  const client = supabaseManager.getClient();
  const unitMasterRows = await fetchFactoryUnitMaster();
  if (!client) {
    return {
      allRecords: [],
      unitOptions: [],
      yearOptions: [],
      existingCols: [],
      unitMasterRows,
    };
  }

  const existingCols = await supabaseManager.discoverExistingColumns(
    'production_ledger',
    LEDGER_DB_SELECT_COLUMNS
  );
  const existingSet = new Set(existingCols);
  const allowedCanon = getAllowedUnitsCanonSet(user);

  const requestedUnitCanon =
    filters.unit && filters.unit !== 'all' ? normalizeCanonicalUnit(filters.unit) : 'all';

  // Fetch metadata options + filtered rows cleanly in batches
  const rawRows: Record<string, unknown>[] = [];
  let offset = 0;

  while (rawRows.length < MAX_SCAN_ROWS) {
    let query = client
      .from('production_ledger')
      .select(existingCols.join(', '))
      .order('date', { ascending: false });

    if (existingSet.has('id')) {
      query = query.order('id', { ascending: false });
    }
    if (filters.dateFrom && existingSet.has('date')) {
      query = query.gte('date', filters.dateFrom);
    }
    if (filters.dateTo && existingSet.has('date')) {
      query = query.lte('date', filters.dateTo);
    }
    if (filters.year && filters.year !== 'all') {
      if (/^\d{4}$/.test(filters.year)) {
        if (!filters.dateFrom && existingSet.has('date')) {
          query = query.gte('date', `${filters.year}-01-01`);
        }
        if (!filters.dateTo && existingSet.has('date')) {
          query = query.lte('date', `${filters.year}-12-31`);
        }
      } else if (existingSet.has('year')) {
        query = query.eq('year', filters.year);
      }
    }

    const { data, error } = await query.range(offset, offset + DB_PAGE_BATCH - 1);
    if (error) {
      throw new Error(`Unable to read production ledger: ${error.message}`);
    }
    const batch = (data ?? []) as unknown as Record<string, unknown>[];
    if (batch.length === 0) break;
    rawRows.push(...batch);
    if (batch.length < DB_PAGE_BATCH) break;
    offset += batch.length;
  }

  const unitOptSet = new Set<string>();
  const yearOptSet = new Set<string>();
  const allRecords: ProductionLedgerRecord[] = [];

  for (const row of rawRows) {
    const rec = mapDbRowToLedgerRecord(row, unitMasterRows);
    const recCanon = isSubContactFloor(rec.floor)
      ? 'SUB-CONTACT'
      : normalizeCanonicalUnit(rec.floor);

    // Enforce RBAC floor scope strictly server-side
    if (allowedCanon && !allowedCanon.has(recCanon)) {
      continue;
    }

    if (rec.floor) unitOptSet.add(rec.floor);
    if (rec.year) yearOptSet.add(rec.year);

    // Apply year filter (defensive check when date column differs)
    if (filters.year && filters.year !== 'all' && rec.year !== filters.year) {
      continue;
    }

    // Apply unit/floor filter with ESL-EXT-1 -> ESL-EXT-2 canonicalization
    if (requestedUnitCanon !== 'all') {
      if (requestedUnitCanon === 'In-House') {
        if (isSubContactFloor(rec.floor) || isSubContactFloor(rec.unit)) continue;
      } else if (requestedUnitCanon === 'SUB-CONTACT') {
        if (!isSubContactFloor(rec.floor) && !isSubContactFloor(rec.unit)) continue;
      } else if (recCanon !== requestedUnitCanon) {
        continue;
      }
    }

    allRecords.push(rec);
  }

  // Ensure standard canonical units appear in unitOptions (strictly RBAC-scoped)
  for (const def of DEFAULT_IN_HOUSE_UNITS) {
    const disp = toDisplayFloorName(def.code);
    if (!allowedCanon || allowedCanon.has(def.code)) {
      unitOptSet.add(disp);
    }
  }
  if (!allowedCanon || allowedCanon.has('SUB-CONTACT')) {
    unitOptSet.add('Sub-Contact');
  }

  // Also ensure recent year list isn't empty if filtered to a single year
  const currentYear = String(new Date().getFullYear());
  if (!yearOptSet.size) yearOptSet.add(currentYear);

  const unitOrder = [
    'EKL',
    'EFL',
    'EFL-2',
    'Auto Stripe',
    'EFL-Extension',
    'ESL-Extension',
    'ESL-EXT-2',
    'Sub-Contact',
  ];
  const unitOptions = Array.from(unitOptSet).sort((a, b) => {
    const ia = unitOrder.indexOf(a);
    const ib = unitOrder.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });

  const yearOptions = Array.from(yearOptSet).sort((a, b) => b.localeCompare(a));

  return {
    allRecords,
    unitOptions,
    yearOptions,
    existingCols,
    unitMasterRows,
  };
}

function emptySummary(): ProductionLedgerSummary {
  return buildLedgerSummary([], []);
}

// ---------------------------------------------------------------------------
// GET /api/production-ledger
// ---------------------------------------------------------------------------
productionLedgerRouter.get('/production-ledger', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'production_ledger')) {
    res.status(403).json({ error: 'You do not have permission to view Production Ledger.' });
    return;
  }

  const rawUnit = typeof req.query.unit === 'string' ? sanitizeCsvFilterValue(req.query.unit) : 'all';
  const rawYear = typeof req.query.year === 'string' ? sanitizeCsvFilterValue(req.query.year) : 'all';
  const dateFrom = isIsoDate(req.query.dateFrom) ? req.query.dateFrom.trim() : '';
  const dateTo = isIsoDate(req.query.dateTo) ? req.query.dateTo.trim() : '';

  const page = Math.max(1, Math.floor(Number(req.query.page ?? 1) || 1));
  const pageSize = Math.min(1000, Math.max(20, Math.floor(Number(req.query.pageSize ?? 200) || 200)));

  if (!supabaseManager.getClient()) {
    res.json({
      rows: [],
      total: 0,
      page,
      pageSize,
      summary: emptySummary(),
      unitOptions: [],
      yearOptions: [],
      factoryUnits: Array.from(DEFAULT_IN_HOUSE_UNITS),
      permissions: getPermissions(user),
    });
    return;
  }

  try {
    const result = await fetchFilteredLedgerRecords(user, {
      unit: rawUnit || 'all',
      year: rawYear || 'all',
      dateFrom,
      dateTo,
    });

    const total = result.allRecords.length;
    const startIdx = (page - 1) * pageSize;
    const pageRows = result.allRecords.slice(startIdx, startIdx + pageSize);
    const summary = buildLedgerSummary(result.allRecords, result.unitMasterRows);
    const specMap = buildUnitSpecMap(result.unitMasterRows);

    const etag = createEtag({
      v: supabaseManager.getVersions().production_ledger,
      u: user.uid,
      unit: rawUnit,
      year: rawYear,
      dateFrom,
      dateTo,
      page,
      pageSize,
      total,
    });
    res.setHeader('ETag', etag);
    if (req.get('If-None-Match') === etag) {
      res.status(304).end();
      return;
    }

    res.json({
      rows: pageRows,
      total,
      page,
      pageSize,
      summary,
      unitOptions: result.unitOptions,
      yearOptions: result.yearOptions,
      factoryUnits: Array.from(specMap.values()),
      permissions: getPermissions(user),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load production ledger.',
    });
  }
});

// ---------------------------------------------------------------------------
// GET /api/production-ledger/export
// ---------------------------------------------------------------------------
productionLedgerRouter.get('/production-ledger/export', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'production_ledger')) {
    res.status(403).json({ error: 'You do not have permission to export Production Ledger.' });
    return;
  }

  const rawUnit = typeof req.query.unit === 'string' ? sanitizeCsvFilterValue(req.query.unit) : 'all';
  const rawYear = typeof req.query.year === 'string' ? sanitizeCsvFilterValue(req.query.year) : 'all';
  const dateFrom = isIsoDate(req.query.dateFrom) ? req.query.dateFrom.trim() : '';
  const dateTo = isIsoDate(req.query.dateTo) ? req.query.dateTo.trim() : '';

  try {
    const result = await fetchFilteredLedgerRecords(user, {
      unit: rawUnit || 'all',
      year: rawYear || 'all',
      dateFrom,
      dateTo,
    });

    const sheetRows = result.allRecords.map((rec) => {
      const obj: Record<string, string | number> = {};
      for (const col of LEDGER_DATA_COLUMNS) {
        const val = rec[col.id as keyof ProductionLedgerRecord];
        if (col.kind === 'number' || col.kind === 'percent' || col.kind === 'ratio') {
          obj[col.label] = typeof val === 'number' && Number.isFinite(val) ? val : 0;
        } else {
          obj[col.label] = sanitizeExcelText(String(val ?? ''));
        }
      }
      return obj;
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(sheetRows, {
      header: LEDGER_DATA_COLUMNS.map((c) => c.label),
    });
    ws['!cols'] = LEDGER_DATA_COLUMNS.map((c) => ({ wpx: c.defaultWidth }));
    XLSX.utils.book_append_sheet(wb, ws, 'Production Ledger');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="production-ledger-${stamp}.xlsx"`
    );
    res.send(buf);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to export production ledger.',
    });
  }
});

// ---------------------------------------------------------------------------
// POST /api/production-ledger
// ---------------------------------------------------------------------------
productionLedgerRouter.post('/production-ledger', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'production_ledger') || user.role === 'viewer') {
    res.status(403).json({ error: 'Write permission denied for Production Ledger.' });
    return;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const rawBody = (req.body ?? {}) as Partial<ProductionLedgerRecord>;
  const allowedCanon = getAllowedUnitsCanonSet(user);
  const validationErrors = validateLedgerRecord(rawBody, { allowedUnitsCanon: allowedCanon });
  if (validationErrors.length > 0) {
    res.status(400).json({ error: validationErrors[0], errors: validationErrors });
    return;
  }

  const unitMasterRows = await fetchFactoryUnitMaster();
  const computed = computeLedgerRecord(rawBody, unitMasterRows);
  const canonFloor = isSubContactFloor(computed.floor)
    ? 'SUB-CONTACT'
    : normalizeCanonicalUnit(computed.floor);

  const duplicate = await findExistingDuplicate(computed.date, canonFloor);
  if (duplicate) {
    res.status(409).json({
      error: `Duplicate entry blocked: a record for ${duplicate.floor} on ${computed.date} already exists.`,
      code: 'DUPLICATE_ENTRY',
    });
    return;
  }

  const existingCols = await supabaseManager.discoverExistingColumns(
    'production_ledger',
    LEDGER_DB_SELECT_COLUMNS
  );
  const existingSet = new Set(existingCols);
  const payload = mapLedgerRecordToDbPayload(computed, existingSet);

  const { data, error } = await client
    .from('production_ledger')
    .insert(payload)
    .select(existingCols.join(', '))
    .single();

  if (error) {
    if (isDuplicateConstraintError(error)) {
      res.status(409).json({
        error: `Duplicate entry blocked: a record for ${computed.floor} on ${computed.date} already exists.`,
        code: 'DUPLICATE_ENTRY',
      });
      return;
    }
    res.status(500).json({ error: error.message || 'Failed to create production record.' });
    return;
  }

  const saved = mapDbRowToLedgerRecord(data as unknown as Record<string, unknown>, unitMasterRows);
  supabaseManager.bumpTableVersion('production_ledger');
  await writeAuditLog({
    actorUid: user.uid,
    action: 'production_ledger.create',
    entity: 'production_ledger',
    entityId: saved.id,
    details: { date: saved.date, floor: saved.floor, totalProduction: saved.totalProduction },
  });

  res.status(201).json({ record: saved });
});

// ---------------------------------------------------------------------------
// PATCH /api/production-ledger/:id
// ---------------------------------------------------------------------------
productionLedgerRouter.patch('/production-ledger/:id', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'production_ledger') || user.role === 'viewer') {
    res.status(403).json({ error: 'Update permission denied for Production Ledger.' });
    return;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const recordId = String(req.params.id ?? '').trim();
  if (!recordId) {
    res.status(400).json({ error: 'Record ID is required.' });
    return;
  }

  const { data: existingRow, error: fetchErr } = await client
    .from('production_ledger')
    .select('id, date, floor, unit')
    .eq('id', recordId)
    .maybeSingle();

  if (fetchErr || !existingRow) {
    res.status(404).json({ error: 'Production record not found.' });
    return;
  }

  const allowedCanon = getAllowedUnitsCanonSet(user);
  const existingFloorRaw = String(
    (existingRow as Record<string, unknown>).floor ??
      (existingRow as Record<string, unknown>).unit ??
      ''
  ).trim();
  const existingCanon = isSubContactFloor(existingFloorRaw)
    ? 'SUB-CONTACT'
    : normalizeCanonicalUnit(existingFloorRaw);

  if (allowedCanon && !allowedCanon.has(existingCanon)) {
    res.status(403).json({
      error: `You are not authorized to edit records for ${toDisplayFloorName(existingCanon)}.`,
    });
    return;
  }

  const rawBody = (req.body ?? {}) as Partial<ProductionLedgerRecord>;
  const validationErrors = validateLedgerRecord(rawBody, { allowedUnitsCanon: allowedCanon });
  if (validationErrors.length > 0) {
    res.status(400).json({ error: validationErrors[0], errors: validationErrors });
    return;
  }

  const unitMasterRows = await fetchFactoryUnitMaster();
  const computed = computeLedgerRecord({ ...rawBody, id: recordId }, unitMasterRows);
  const newCanon = isSubContactFloor(computed.floor)
    ? 'SUB-CONTACT'
    : normalizeCanonicalUnit(computed.floor);

  const duplicate = await findExistingDuplicate(computed.date, newCanon, recordId);
  if (duplicate) {
    res.status(409).json({
      error: `Duplicate entry blocked: another record for ${duplicate.floor} on ${computed.date} already exists.`,
      code: 'DUPLICATE_ENTRY',
    });
    return;
  }

  const existingCols = await supabaseManager.discoverExistingColumns(
    'production_ledger',
    LEDGER_DB_SELECT_COLUMNS
  );
  const existingSet = new Set(existingCols);
  const payload = mapLedgerRecordToDbPayload(computed, existingSet);

  const { data, error } = await client
    .from('production_ledger')
    .update(payload)
    .eq('id', recordId)
    .select(existingCols.join(', '))
    .maybeSingle();

  if (error) {
    if (isDuplicateConstraintError(error)) {
      res.status(409).json({
        error: `Duplicate entry blocked: another record for ${computed.floor} on ${computed.date} already exists.`,
        code: 'DUPLICATE_ENTRY',
      });
      return;
    }
    res.status(500).json({ error: error.message || 'Failed to update production record.' });
    return;
  }
  if (!data) {
    res.status(404).json({ error: 'Production record not found.' });
    return;
  }

  const saved = mapDbRowToLedgerRecord(data as unknown as Record<string, unknown>, unitMasterRows);
  supabaseManager.bumpTableVersion('production_ledger');
  await writeAuditLog({
    actorUid: user.uid,
    action: 'production_ledger.update',
    entity: 'production_ledger',
    entityId: saved.id,
    details: { date: saved.date, floor: saved.floor, totalProduction: saved.totalProduction },
  });

  res.json({ record: saved });
});

// ---------------------------------------------------------------------------
// DELETE /api/production-ledger/:id
// ---------------------------------------------------------------------------
productionLedgerRouter.delete('/production-ledger/:id', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'production_ledger') || user.role === 'viewer') {
    res.status(403).json({ error: 'Delete permission denied for Production Ledger.' });
    return;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const recordId = String(req.params.id ?? '').trim();
  const { data: existingRow } = await client
    .from('production_ledger')
    .select('id, date, floor, unit')
    .eq('id', recordId)
    .maybeSingle();

  if (!existingRow) {
    res.status(404).json({ error: 'Production record not found.' });
    return;
  }

  const allowedCanon = getAllowedUnitsCanonSet(user);
  const existingFloorRaw = String(
    (existingRow as Record<string, unknown>).floor ??
      (existingRow as Record<string, unknown>).unit ??
      ''
  ).trim();
  const existingCanon = isSubContactFloor(existingFloorRaw)
    ? 'SUB-CONTACT'
    : normalizeCanonicalUnit(existingFloorRaw);

  if (allowedCanon && !allowedCanon.has(existingCanon)) {
    res.status(403).json({
      error: `You are not authorized to delete records for ${toDisplayFloorName(existingCanon)}.`,
    });
    return;
  }

  const { error } = await client.from('production_ledger').delete().eq('id', recordId);
  if (error) {
    res.status(500).json({ error: error.message || 'Failed to delete production record.' });
    return;
  }

  supabaseManager.bumpTableVersion('production_ledger');
  await writeAuditLog({
    actorUid: user.uid,
    action: 'production_ledger.delete',
    entity: 'production_ledger',
    entityId: recordId,
    details: {
      date: (existingRow as Record<string, unknown>).date,
      floor: toDisplayFloorName(existingCanon),
    },
  });

  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// POST /api/production-ledger/import (Admin-Only)
// ---------------------------------------------------------------------------
productionLedgerRouter.post('/production-ledger/import', requireAuth, requireAdmin, async (req, res) => {
  const user = req.sessionUser!;
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const rawList = Array.isArray(req.body?.rows)
    ? (req.body.rows as Array<Record<string, unknown>>)
    : null;
  const mode: 'merge' | 'replace' = req.body?.mode === 'replace' ? 'replace' : 'merge';
  if (!rawList || rawList.length === 0) {
    res.status(400).json({ error: 'No rows provided for import.' });
    return;
  }
  if (rawList.length > 10_000) {
    res.status(400).json({ error: 'Please submit at most 10,000 rows per import.' });
    return;
  }

  const unitMasterRows = await fetchFactoryUnitMaster();
  const existingCols = await supabaseManager.discoverExistingColumns(
    'production_ledger',
    LEDGER_DB_SELECT_COLUMNS
  );
  const existingSet = new Set(existingCols);
  const hasIdCol = (
    await supabaseManager.discoverExistingColumns('production_ledger', ['id'])
  ).includes('id');

  const errors: Array<{ rowIndex: number; message: string }> = [];
  const candidates: Array<{
    rowIndex: number;
    canonFloor: string;
    record: ProductionLedgerRecord;
    payload: Record<string, unknown>;
  }> = [];

  let eslNormalizedCount = 0;
  let skippedDuplicates = 0;
  const seenInBatch = new Set<string>();

  for (let i = 0; i < rawList.length; i++) {
    const raw = rawList[i] ?? {};
    const dateIso = parseExcelDate(raw.date);
    const rawFloorStr = String(raw.floor ?? raw.unit ?? '').trim();
    if (/esl[\s\-_]*ext[\s\-_]*1|esl[\s\-_]*extension[\s\-_]*1/i.test(rawFloorStr)) {
      eslNormalizedCount += 1;
    }

    const input: Partial<ProductionLedgerRecord> = {
      ...(raw as Partial<ProductionLedgerRecord>),
      date: dateIso,
      floor: rawFloorStr,
    };

    const validationErrs = validateLedgerRecord(input, { allowedUnitsCanon: null });
    if (validationErrs.length > 0) {
      errors.push({ rowIndex: i + 1, message: validationErrs[0] });
      continue;
    }

    const computed = computeLedgerRecord(input, unitMasterRows);
    const canonFloor = isSubContactFloor(computed.floor)
      ? 'SUB-CONTACT'
      : normalizeCanonicalUnit(computed.floor);
    const key = `${computed.date}|${canonFloor}`;

    if (seenInBatch.has(key)) {
      skippedDuplicates += 1;
      continue;
    }
    seenInBatch.add(key);

    candidates.push({
      rowIndex: i + 1,
      canonFloor,
      record: computed,
      payload: mapLedgerRecordToDbPayload(computed, existingSet),
    });
  }

  if (candidates.length === 0) {
    res.status(400).json({
      error: errors[0]?.message || 'No valid production ledger rows found to import.',
    });
    return;
  }

  try {
    const inserter = await createTableAutoIdInserter(client, 'production_ledger');
    let inserted = 0;
    let updated = 0;
    let replaced = 0;

    // Fetch existing rows (paginated beyond PostgREST 1,000-row cap)
    const existingByKey = new Map<string, string>();
    const allExistingIds: string[] = [];
    if (hasIdCol) {
      let offset = 0;
      const PAGE = 1000;
      while (offset < 50_000) {
        const { data: chunk, error: fetchErr } = await client
          .from('production_ledger')
          .select('id, date, floor, unit')
          .order('id', { ascending: true })
          .range(offset, offset + PAGE - 1);
        if (fetchErr) throw new Error(`Failed reading existing ledger rows: ${fetchErr.message}`);
        const rows = (chunk ?? []) as unknown as Array<Record<string, unknown>>;
        if (rows.length === 0) break;
        for (const row of rows) {
          const rid = row.id !== undefined && row.id !== null ? String(row.id) : '';
          if (rid) allExistingIds.push(rid);
          const d = String(row.date ?? '').slice(0, 10);
          const rf = String(row.floor ?? row.unit ?? '').trim();
          const isSub = isSubContactFloor(rf) || isSubContactFloor(String(row.unit ?? ''));
          const cf = isSub ? 'SUB-CONTACT' : normalizeCanonicalUnit(rf);
          if (d && cf && rid && !existingByKey.has(`${d}|${cf}`)) {
            existingByKey.set(`${d}|${cf}`, rid);
          }
        }
        offset += rows.length;
        if (rows.length < PAGE) break;
      }
    }

    if (mode === 'replace') {
      const toUpdate: Array<{ id: string; rowIndex: number; payload: Record<string, unknown> }> = [];
      const toInsert: Array<{ rowIndex: number; payload: Record<string, unknown> }> = [];
      const retainedIds = new Set<string>();

      for (const item of candidates) {
        const key = `${item.record.date}|${item.canonFloor}`;
        const existingId = hasIdCol ? existingByKey.get(key) : undefined;
        if (existingId) {
          retainedIds.add(existingId);
          toUpdate.push({ id: existingId, rowIndex: item.rowIndex, payload: item.payload });
        } else {
          toInsert.push({ rowIndex: item.rowIndex, payload: item.payload });
        }
      }

      const UPD_BATCH = 10;
      for (let i = 0; i < toUpdate.length; i += UPD_BATCH) {
        const batch = toUpdate.slice(i, i + UPD_BATCH);
        const results = await Promise.all(
          batch.map((u) => client.from('production_ledger').update(u.payload).eq('id', u.id))
        );
        results.forEach((resItem, idx) => {
          if (resItem.error) {
            throw new Error(
              `Production ledger replace update failed at row ${batch[idx].rowIndex}: ${resItem.error.message}`
            );
          }
          updated += 1;
        });
      }

      const CHUNK = 100;
      for (let i = 0; i < toInsert.length; i += CHUNK) {
        const slice = toInsert.slice(i, i + CHUNK);
        const { error } = await inserter.insertBatch(slice.map((s) => s.payload));
        if (error) {
          throw new Error(
            `Production ledger insert failed at batch ${Math.floor(i / CHUNK) + 1} (inserted ${inserted}/${toInsert.length}): ${error.message}`
          );
        }
        inserted += slice.length;
      }

      if (hasIdCol && allExistingIds.length > 0) {
        const staleIds = allExistingIds.filter((id) => !retainedIds.has(id));
        const DEL_CHUNK = 100;
        for (let i = 0; i < staleIds.length; i += DEL_CHUNK) {
          const delBatch = staleIds.slice(i, i + DEL_CHUNK);
          const { error: delErr } = await client
            .from('production_ledger')
            .delete()
            .in('id', delBatch);
          if (delErr) {
            throw new Error(`Updated/inserted new rows, but failed clearing old rows: ${delErr.message}`);
          }
        }
        replaced = staleIds.length;
      }
    } else {
      // Real Merge Data: update matched (date, floor) rows and insert new rows
      const toUpdate: Array<{ id: string; rowIndex: number; payload: Record<string, unknown> }> = [];
      const toInsert: Array<{ rowIndex: number; payload: Record<string, unknown> }> = [];

      for (const item of candidates) {
        const key = `${item.record.date}|${item.canonFloor}`;
        const existingId = existingByKey.get(key);
        if (existingId) {
          toUpdate.push({ id: existingId, rowIndex: item.rowIndex, payload: item.payload });
        } else {
          toInsert.push({ rowIndex: item.rowIndex, payload: item.payload });
        }
      }

      const UPD_BATCH = 10;
      for (let i = 0; i < toUpdate.length; i += UPD_BATCH) {
        const batch = toUpdate.slice(i, i + UPD_BATCH);
        const results = await Promise.all(
          batch.map((u) => client.from('production_ledger').update(u.payload).eq('id', u.id))
        );
        results.forEach((resItem, idx) => {
          if (resItem.error) {
            errors.push({
              rowIndex: batch[idx].rowIndex,
              message: resItem.error.message || 'Update failed.',
            });
          } else {
            updated += 1;
          }
        });
      }

      const CHUNK = 100;
      for (let i = 0; i < toInsert.length; i += CHUNK) {
        const slice = toInsert.slice(i, i + CHUNK);
        const { error } = await inserter.insertBatch(slice.map((s) => s.payload));
        if (!error) {
          inserted += slice.length;
        } else {
          for (const item of slice) {
            const { error: singleErr } = await inserter.insertBatch([item.payload]);
            if (!singleErr) {
              inserted += 1;
            } else if (isDuplicateConstraintError(singleErr)) {
              skippedDuplicates += 1;
            } else {
              errors.push({
                rowIndex: item.rowIndex,
                message: singleErr.message || 'Insert failed.',
              });
            }
          }
        }
      }
    }

    if (inserted > 0 || updated > 0) {
      supabaseManager.bumpTableVersion('production_ledger');
      await writeAuditLog({
        actorUid: user.uid,
        action: `production_ledger.import_${mode}`,
        entity: 'production_ledger',
        details: {
          mode,
          inserted,
          updated,
          replaced,
          skippedDuplicates,
          eslNormalizedCount,
          errorCount: errors.length,
        },
      });
    }

    res.json({
      mode,
      inserted,
      updated,
      replaced,
      skippedDuplicates,
      eslNormalizedCount,
      errors: errors.slice(0, 50),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Production Ledger import failed.',
    });
  }
});
