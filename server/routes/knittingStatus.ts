import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import * as XLSX from 'xlsx';
import {
  PMC_EXPORT_HEADERS,
  RUNNING_DETAILS_EXPORT_HEADERS,
  RUNNING_SUMMARY_EXPORT_HEADERS,
  aggregateRunningOrder,
  buildOrderPlanIndex,
  buildPmcImportPlan,
  buildRunningOrdersImportPlan,
  classifyPmcStatusCategory,
  cleanStr,
  computePmcFaceted,
  computeRunningOrdersFaceted,
  groupPmcRecords,
  isPlaceholderOrderNo,
  normalizeKnittingItem,
  normalizeOrderNo,
  normalizeOrderNoKey,
  safeNum,
  type KnittingCondition,
  type KnittingStatusItem,
  type KnittingStatusOrder,
  type OrderPlanLookupRow,
  type OtdState,
  type PmcOrderGroup,
  type PmcStatusCategory,
  type RunningOrdersPayload,
  type TextileClosePmcRecord,
} from '../../shared/knittingStatusEngine.ts';
import type { SessionUser } from '../../shared/types.ts';
import { expandBuyerScope, hasTabAccess, requireAuth } from '../authMiddleware.ts';
import { createEtag, sanitizeCsvFilterValue } from '../security.ts';
import { supabaseManager, writeAuditLog } from '../supabaseManager.ts';

export const knittingStatusRouter = Router();

interface CacheSlot<T> {
  version: string;
  syncedAt: string;
  expiresAt: number;
  data: T;
  diagnostics?: RunningOrdersPayload['diagnostics'];
}

const CACHE_TTL_MS = 60 * 1000;
const COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const runningCache = new Map<string, CacheSlot<KnittingStatusOrder[]>>();
const pmcCache = new Map<string, CacheSlot<PmcOrderGroup[]>>();

function sanitizeExcelText(val: unknown): string {
  const s = String(val ?? '');
  if (!s) return '';
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`;
  return s;
}

function isDuplicateError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '23505') return true;
  return /duplicate key|unique constraint/i.test(err.message ?? '');
}

function isMissingIdError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '23502' && /["']?id["']?/i.test(err.message ?? '')) return true;
  return /null value in column ["']?id["']?/i.test(err.message ?? '');
}

function isInvalidIntIdError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === '22P02' && /int|bigint|smallint/i.test(err.message ?? '')) return true;
  return /invalid input syntax for type (bigint|integer|smallint)/i.test(err.message ?? '');
}

type AutoIdKind = 'none' | 'uuid' | 'int';

/**
 * Inserts rows into a Supabase table, automatically supplying a valid `id`
 * (`uuid` or sequential integer) whenever the table's `id` column is NOT NULL
 * without a Postgres default value. Works for both empty and populated tables.
 */
async function createAutoIdInserter(
  client: NonNullable<ReturnType<typeof supabaseManager.getClient>>,
  table: 'knitting_orders' | 'textile_close_pmc'
) {
  const spec = await supabaseManager.inspectIdColumn(table);
  let nextIntId = Math.max(1, spec.maxIntId + 1);
  // Safe upfront UUID generation for uuid/text columns that have no DB default.
  // For integer columns, try omitting id first so GENERATED ALWAYS AS IDENTITY still works.
  let mode: AutoIdKind =
    spec.exists && !spec.hasDefault && (spec.kind === 'uuid' || spec.kind === 'text')
      ? 'uuid'
      : 'none';

  const attachIds = (rows: Array<Record<string, unknown>>, kind: AutoIdKind) => {
    if (kind === 'none') return rows.map((r) => ({ ...r }));
    if (kind === 'uuid') return rows.map((r) => ({ ...r, id: r.id ?? crypto.randomUUID() }));
    const start = nextIntId;
    nextIntId += rows.length;
    return rows.map((r, idx) => ({ ...r, id: r.id ?? start + idx }));
  };

  async function insertBatch(
    rows: Array<Record<string, unknown>>
  ): Promise<{ error: { code?: string; message: string } | null }> {
    const firstTry = await client.from(table).insert(attachIds(rows, mode));
    if (!firstTry.error) return { error: null };

    if (isMissingIdError(firstTry.error)) {
      const retryKind: AutoIdKind = spec.kind === 'int' ? 'int' : 'uuid';
      mode = retryKind;
      const secondTry = await client.from(table).insert(attachIds(rows, retryKind));
      if (!secondTry.error) return { error: null };

      if (retryKind === 'uuid' && isInvalidIntIdError(secondTry.error)) {
        mode = 'int';
        const thirdTry = await client.from(table).insert(attachIds(rows, 'int'));
        return { error: thirdTry.error };
      }
      return { error: secondTry.error };
    }

    return { error: firstTry.error };
  }

  async function insertSingle(
    row: Record<string, unknown>,
    selectCols: string
  ): Promise<{ data: Record<string, unknown> | null; error: { code?: string; message: string } | null }> {
    const firstPayload = attachIds([row], mode)[0];
    const firstTry = await client.from(table).insert(firstPayload).select(selectCols).single();
    if (!firstTry.error) {
      return { data: firstTry.data as unknown as Record<string, unknown>, error: null };
    }

    if (isMissingIdError(firstTry.error)) {
      const retryKind: AutoIdKind = spec.kind === 'int' ? 'int' : 'uuid';
      mode = retryKind;
      const secondPayload = attachIds([row], retryKind)[0];
      const secondTry = await client.from(table).insert(secondPayload).select(selectCols).single();
      if (!secondTry.error) {
        return { data: secondTry.data as unknown as Record<string, unknown>, error: null };
      }

      if (retryKind === 'uuid' && isInvalidIntIdError(secondTry.error)) {
        mode = 'int';
        const thirdPayload = attachIds([row], 'int')[0];
        const thirdTry = await client.from(table).insert(thirdPayload).select(selectCols).single();
        return {
          data: (thirdTry.data as unknown as Record<string, unknown>) ?? null,
          error: thirdTry.error,
        };
      }
      return { data: null, error: secondTry.error };
    }

    return { data: null, error: firstTry.error };
  }

  return { insertBatch, insertSingle };
}

async function checkAdminWritePermission(user: SessionUser): Promise<boolean> {
  if (user.role !== 'admin') return false;
  const client = supabaseManager.getClient();
  if (!client) return false;
  try {
    const { data } = await client
      .from('users')
      .select('user_type, permission')
      .eq('id', user.id)
      .maybeSingle();
    if (!data) return false;
    const row = data as Record<string, unknown>;
    const perm = String(row.permission ?? '').trim().toLowerCase();
    if (perm === 'read only' || perm === 'readonly' || perm === 'view only' || perm === 'view' || perm === 'none') {
      return false;
    }
    return true;
  } catch {
    return true; // Admin already verified via requireAuth
  }
}

async function requireAdminWrite(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = req.sessionUser;
  if (!user || user.role !== 'admin') {
    res.status(403).json({ error: 'Only Admin / Super Admin with Write permission can upload Excel.' });
    return;
  }
  const allowed = await checkAdminWritePermission(user);
  if (!allowed) {
    res.status(403).json({ error: 'Your administrator account does not have Write permission.' });
    return;
  }
  next();
}

async function fetchOrderPlansIndex(buyerScope: string[] | null) {
  const client = supabaseManager.getClient();
  if (!client) return buildOrderPlanIndex([]);
  try {
    const cols = await supabaseManager.discoverExistingColumns('order_plans', [
      'id',
      'ewo',
      'buyer',
      'color',
      'knit_start',
      'knit_end',
      'knit_start_otd',
      'knit_end_otd',
    ]);
    const hasId = cols.includes('id');
    const selectCols = hasId ? cols : cols;
    const rows: OrderPlanLookupRow[] = [];
    const PAGE = 1000;
    let offset = 0;
    let exactCount: number | null = null;
    while (offset < 25_000) {
      let q = client
        .from('order_plans')
        .select(selectCols.join(', '), offset === 0 ? { count: 'exact' } : undefined)
        .range(offset, offset + PAGE - 1);
      if (hasId) q = q.order('id', { ascending: true });
      if (buyerScope && cols.includes('buyer')) q = q.in('buyer', buyerScope);
      const { data, error, count } = await q;
      if (error || !data) break;
      if (offset === 0 && typeof count === 'number') exactCount = count;
      const chunk = data as unknown as OrderPlanLookupRow[];
      if (chunk.length === 0) break;
      rows.push(...chunk);
      offset += chunk.length;
      if (exactCount !== null && offset >= exactCount) break;
      if (exactCount === null && chunk.length < PAGE) break;
    }
    return buildOrderPlanIndex(rows);
  } catch {
    return buildOrderPlanIndex([]);
  }
}

async function getCachedRunningOrders(
  user: SessionUser,
  forceRefresh = false
): Promise<{
  orders: KnittingStatusOrder[];
  syncedAt: string;
  diagnostics: NonNullable<RunningOrdersPayload['diagnostics']>;
}> {
  const buyerScope = user.role === 'admin' ? null : expandBuyerScope(user.assignedBuyers);
  const scopeKey = buyerScope ? [...buyerScope].sort().join('|') : 'ALL';
  const version = `${supabaseManager.getVersions().knitting_orders}|${supabaseManager.getVersions().order_plans}`;
  const cacheKey = `${supabaseManager.getActiveSlot()}:running:${scopeKey}`;

  if (!forceRefresh) {
    const hit = runningCache.get(cacheKey);
    if (hit && hit.version === version && hit.expiresAt > Date.now() && hit.diagnostics) {
      return { orders: hit.data, syncedAt: hit.syncedAt, diagnostics: hit.diagnostics };
    }
  }

  const client = supabaseManager.getClient();
  const syncedAt = new Date().toISOString();
  if (!client) {
    return {
      orders: [],
      syncedAt,
      diagnostics: {
        exactDbRowCount: 0,
        fetchedRowCount: 0,
        uniqueOrderCount: 0,
        mergedDuplicateRowCount: 0,
        placeholderOrderNoCount: 0,
        buyerScopeActive: Boolean(buyerScope),
        duplicateSamples: [],
      },
    };
  }

  const [planIndex, safeCols] = await Promise.all([
    fetchOrderPlansIndex(buyerScope),
    supabaseManager.discoverExistingColumns('knitting_orders', [
      'id',
      'order_no',
      'buyer_name',
      'team_leader',
      'knit_start_date',
      'knit_end_date',
      'req_qty',
      'grey_qty',
      'production',
      'knit_balance',
      'items',
      'remarks',
    ]),
  ]);

  const hasId = safeCols.includes('id');
  const rawRows: Array<Record<string, unknown>> = [];
  const seenRowIds = new Set<string>();
  const PAGE = 1000;
  let offset = 0;
  let exactDbRowCount: number | null = null;

  // Deterministic pagination by primary key `id` + `offset += chunk.length` + exact DB count
  // so Postgres ties on `order_no` or lower PostgREST max_rows can NEVER skip rows.
  while (offset < 50_000) {
    let q = client
      .from('knitting_orders')
      .select(safeCols.join(', '), offset === 0 ? { count: 'exact' } : undefined)
      .range(offset, offset + PAGE - 1);
    if (hasId) {
      q = q.order('id', { ascending: true });
    } else if (safeCols.includes('order_no')) {
      q = q.order('order_no', { ascending: false });
    }
    if (buyerScope && safeCols.includes('buyer_name')) {
      q = q.in('buyer_name', buyerScope);
    }
    const { data, error, count } = await q;
    if (error) throw new Error(`knitting_orders query failed: ${error.message}`);
    if (offset === 0 && typeof count === 'number') exactDbRowCount = count;
    const chunk = (data ?? []) as unknown as Array<Record<string, unknown>>;
    if (chunk.length === 0) break;

    for (const r of chunk) {
      const rid = hasId && r.id !== undefined && r.id !== null ? String(r.id) : '';
      if (rid) {
        if (seenRowIds.has(rid)) continue;
        seenRowIds.add(rid);
      }
      rawRows.push(r);
    }

    offset += chunk.length;
    if (exactDbRowCount !== null && offset >= exactDbRowCount) break;
    if (exactDbRowCount === null && chunk.length < PAGE) break;
  }

  // Defensively merge any legacy colliding order_no rows into ONE unique parent Order No.
  // Never collapse empty or placeholder order_no strings (like '-', 'N/A', '—') together.
  const merged = new Map<
    string,
    {
      id: string;
      orderNo: string;
      buyerName: string;
      teamLeader: string;
      remarks: string[];
      fallbackStartDate: unknown;
      fallbackEndDate: unknown;
      fallbackReqQty: number;
      fallbackGreyQty: number;
      fallbackProduction: number;
      fallbackKnitBalance: number;
      items: KnittingStatusItem[];
      sourceRowCount: number;
    }
  >();

  let placeholderOrderNoCount = 0;

  for (let rowIdx = 0; rowIdx < rawRows.length; rowIdx++) {
    const row = rawRows[rowIdx];
    const rawOrderNo = normalizeOrderNo(row.order_no);
    const isPlaceholder = isPlaceholderOrderNo(rawOrderNo);
    if (isPlaceholder) placeholderOrderNoCount++;

    const rowId = cleanStr(row.id) || `row-${rowIdx + 1}`;
    const orderNo = !isPlaceholder ? rawOrderNo : rawOrderNo || rowId;
    const orderKey = !isPlaceholder
      ? normalizeOrderNoKey(rawOrderNo)
      : `__placeholder__::${rowId}`;

    const rawItems = Array.isArray(row.items) ? (row.items as Array<Record<string, unknown>>) : [];
    const normItems = rawItems.map((it, idx) =>
      normalizeKnittingItem(it, `${rowId}-${idx}`, orderNo, planIndex)
    );

    const existing = merged.get(orderKey);
    if (!existing) {
      merged.set(orderKey, {
        id: rowId,
        orderNo,
        buyerName: cleanStr(row.buyer_name) || 'Unassigned',
        teamLeader: cleanStr(row.team_leader) || 'Unassigned',
        remarks: row.remarks ? [cleanStr(row.remarks)] : [],
        fallbackStartDate: row.knit_start_date,
        fallbackEndDate: row.knit_end_date,
        fallbackReqQty: safeNum(row.req_qty),
        fallbackGreyQty: safeNum(row.grey_qty),
        fallbackProduction: safeNum(row.production),
        fallbackKnitBalance: safeNum(row.knit_balance),
        items: normItems,
        sourceRowCount: 1,
      });
    } else {
      existing.sourceRowCount++;
      if (normItems.length > 0) {
        existing.items.push(...normItems);
      } else if (
        safeNum(row.req_qty) > 0 ||
        safeNum(row.grey_qty) > 0 ||
        safeNum(row.production) > 0
      ) {
        existing.items.push(
          normalizeKnittingItem(
            {
              color: '—',
              mcType: '—',
              fabType: '—',
              reqQty: safeNum(row.req_qty),
              greyQty: safeNum(row.grey_qty),
              production: safeNum(row.production),
              knitBalance: safeNum(row.knit_balance),
              actualKnitStartDate: row.knit_start_date,
              actualKnitEndDate: row.knit_end_date,
              remarks: row.remarks,
            },
            `${rowId}-summary`,
            orderNo,
            planIndex
          )
        );
      }
      existing.fallbackReqQty += safeNum(row.req_qty);
      existing.fallbackGreyQty += safeNum(row.grey_qty);
      existing.fallbackProduction += safeNum(row.production);
      existing.fallbackKnitBalance += safeNum(row.knit_balance);
      if (row.remarks) existing.remarks.push(cleanStr(row.remarks));
    }
  }

  const duplicateSamples = Array.from(merged.values())
    .filter((m) => m.sourceRowCount > 1)
    .sort((a, b) => b.sourceRowCount - a.sourceRowCount)
    .slice(0, 30)
    .map((m) => ({ orderNo: m.orderNo, count: m.sourceRowCount }));

  const orders = Array.from(merged.values())
    .map((m) =>
      aggregateRunningOrder({
        id: m.id,
        orderNo: m.orderNo,
        buyerName: m.buyerName,
        teamLeader: m.teamLeader,
        remarks: Array.from(new Set(m.remarks.filter(Boolean))).join(' · '),
        fallbackStartDate: m.fallbackStartDate,
        fallbackEndDate: m.fallbackEndDate,
        fallbackReqQty: m.fallbackReqQty,
        fallbackGreyQty: m.fallbackGreyQty,
        fallbackProduction: m.fallbackProduction,
        fallbackKnitBalance: m.fallbackKnitBalance,
        items: m.items,
      })
    )
    .sort((a, b) => COLLATOR.compare(b.orderNo, a.orderNo));

  const diagnostics: NonNullable<RunningOrdersPayload['diagnostics']> = {
    exactDbRowCount: exactDbRowCount ?? rawRows.length,
    fetchedRowCount: rawRows.length,
    uniqueOrderCount: orders.length,
    mergedDuplicateRowCount: Math.max(0, rawRows.length - orders.length),
    placeholderOrderNoCount,
    buyerScopeActive: Boolean(buyerScope),
    duplicateSamples,
  };

  runningCache.set(cacheKey, {
    version,
    syncedAt,
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: orders,
    diagnostics,
  });
  return { orders, syncedAt, diagnostics };
}

async function getCachedPmcGroups(
  user: SessionUser,
  forceRefresh = false
): Promise<{ groups: PmcOrderGroup[]; syncedAt: string }> {
  const buyerScope = user.role === 'admin' ? null : expandBuyerScope(user.assignedBuyers);
  const scopeKey = buyerScope ? [...buyerScope].sort().join('|') : 'ALL';
  const version = supabaseManager.getVersions().textile_close_pmc;
  const cacheKey = `${supabaseManager.getActiveSlot()}:pmc:${scopeKey}`;

  if (!forceRefresh) {
    const hit = pmcCache.get(cacheKey);
    if (hit && hit.version === version && hit.expiresAt > Date.now()) {
      return { groups: hit.data, syncedAt: hit.syncedAt };
    }
  }

  const client = supabaseManager.getClient();
  const syncedAt = new Date().toISOString();
  if (!client) return { groups: [], syncedAt };

  const safeCols = await supabaseManager.discoverExistingColumns('textile_close_pmc', [
    'id',
    'status',
    'order_no',
    'buyer_name',
    'team_leader',
    'fgsm',
    'f_width',
    'color',
    'fab_type',
    'req_qty',
    'grey_qty',
    'production',
    'knit_bal',
    'closed_date',
    'remarks',
  ]);

  const hasId = safeCols.includes('id');
  const rawRows: Array<Record<string, unknown>> = [];
  const seenRowIds = new Set<string>();
  const PAGE = 1000;
  let offset = 0;
  let exactCount: number | null = null;
  while (offset < 50_000) {
    let q = client
      .from('textile_close_pmc')
      .select(safeCols.join(', '), offset === 0 ? { count: 'exact' } : undefined)
      .range(offset, offset + PAGE - 1);
    if (hasId) {
      q = q.order('id', { ascending: true });
    } else if (safeCols.includes('order_no')) {
      q = q.order('order_no', { ascending: false });
    }
    if (buyerScope && safeCols.includes('buyer_name')) {
      q = q.in('buyer_name', buyerScope);
    }
    const { data, error, count } = await q;
    if (error) throw new Error(`textile_close_pmc query failed: ${error.message}`);
    if (offset === 0 && typeof count === 'number') exactCount = count;
    const chunk = (data ?? []) as unknown as Array<Record<string, unknown>>;
    if (chunk.length === 0) break;
    for (const r of chunk) {
      const rid = hasId && r.id !== undefined && r.id !== null ? String(r.id) : '';
      if (rid) {
        if (seenRowIds.has(rid)) continue;
        seenRowIds.add(rid);
      }
      rawRows.push(r);
    }
    offset += chunk.length;
    if (exactCount !== null && offset >= exactCount) break;
    if (exactCount === null && chunk.length < PAGE) break;
  }

  const records: TextileClosePmcRecord[] = rawRows.map((r, idx) => {
    const status = cleanStr(r.status) || 'Complete';
    const greyQty = safeNum(r.grey_qty);
    const production = safeNum(r.production);
    const rawBal = r.knit_bal;
    const knitBal =
      rawBal !== undefined && rawBal !== null && rawBal !== ''
        ? safeNum(rawBal)
        : Math.max(0, greyQty - production);
    return {
      id: cleanStr(r.id) || `pmc-${idx}`,
      status,
      statusCategory: classifyPmcStatusCategory(status),
      orderNo: normalizeOrderNo(r.order_no) || 'Unknown',
      buyerName: cleanStr(r.buyer_name) || 'Unassigned',
      teamLeader: cleanStr(r.team_leader) || 'Unassigned',
      fgsm: cleanStr(r.fgsm) || '—',
      fWidth: cleanStr(r.f_width) || '—',
      color: cleanStr(r.color) || '—',
      fabType: cleanStr(r.fab_type) || '—',
      reqQty: safeNum(r.req_qty),
      greyQty,
      production,
      knitBal,
      closedDate: cleanStr(r.closed_date),
      remarks: cleanStr(r.remarks),
    };
  });

  const groups = groupPmcRecords(records);
  pmcCache.set(cacheKey, {
    version,
    syncedAt,
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: groups,
  });
  return { groups, syncedAt };
}

function parseRunningFilters(query: Request['query']) {
  const rawCond = String(query.condition ?? 'all');
  const condition: 'all' | KnittingCondition =
    rawCond === 'Running' || rawCond === 'Complete' || rawCond === 'Pending' ? rawCond : 'all';
  const rawOtd = String(query.otd ?? 'all');
  const otd: 'all' | OtdState =
    rawOtd === 'Passed' || rawOtd === 'Failed' || rawOtd === 'Pending' ? rawOtd : 'all';
  return {
    search: typeof query.search === 'string' ? sanitizeCsvFilterValue(query.search) : '',
    condition,
    buyer: typeof query.buyer === 'string' ? query.buyer.trim() : '',
    leader: typeof query.leader === 'string' ? query.leader.trim() : '',
    fabType: typeof query.fabType === 'string' ? query.fabType.trim() : '',
    color: typeof query.color === 'string' ? query.color.trim() : '',
    gaugeDia: typeof query.gaugeDia === 'string' ? query.gaugeDia.trim() : '',
    fgsm: typeof query.fgsm === 'string' ? query.fgsm.trim() : '',
    otd,
    pmcStartDate: typeof query.pmcStartDate === 'string' ? query.pmcStartDate.trim() : '',
    pmcStartFrom: typeof query.pmcStartFrom === 'string' ? query.pmcStartFrom.trim() : '',
    pmcStartTo: typeof query.pmcStartTo === 'string' ? query.pmcStartTo.trim() : '',
    pmcEndDate: typeof query.pmcEndDate === 'string' ? query.pmcEndDate.trim() : '',
    pmcEndFrom: typeof query.pmcEndFrom === 'string' ? query.pmcEndFrom.trim() : '',
    pmcEndTo: typeof query.pmcEndTo === 'string' ? query.pmcEndTo.trim() : '',
  };
}

function parsePmcFilters(query: Request['query']) {
  const rawCat = String(query.statusCategory ?? 'all');
  const statusCategory: 'all' | PmcStatusCategory =
    rawCat === 'complete' || rawCat === 'cancel' || rawCat === 'running' ? rawCat : 'all';
  return {
    search: typeof query.search === 'string' ? sanitizeCsvFilterValue(query.search) : '',
    buyer: typeof query.buyer === 'string' ? query.buyer.trim() : '',
    leader: typeof query.leader === 'string' ? query.leader.trim() : '',
    statusCategory,
    statusExact: typeof query.statusExact === 'string' ? query.statusExact.trim() : '',
  };
}

// ===========================================================================
// VIEW A — RUNNING ORDERS ROUTES
// ===========================================================================
knittingStatusRouter.get('/knitting-status/running-orders', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'knitting_orders')) {
    res.status(403).json({ error: 'You do not have permission to view Running Orders.' });
    return;
  }

  try {
    const force = req.query.forceRefresh === '1';
    const filters = parseRunningFilters(req.query);
    const page = Math.max(1, Math.floor(Number(req.query.page ?? 1) || 1));
    const pageSize = Math.min(100, Math.max(10, Math.floor(Number(req.query.pageSize ?? 25) || 25)));

    const { orders: allOrders, syncedAt, diagnostics } = await getCachedRunningOrders(user, force);
    const result = computeRunningOrdersFaceted(allOrders, filters);
    const canUploadExcel = await checkAdminWritePermission(user);

    const start = (page - 1) * pageSize;
    const payload: RunningOrdersPayload = {
      generatedAt: new Date().toISOString(),
      lastSyncedAt: syncedAt,
      totalOrdersAll: allOrders.length,
      totalFiltered: result.filteredOrders.length,
      page,
      pageSize,
      kpis: result.kpis,
      facets: result.facets,
      permissions: {
        canUploadExcel,
        canMutate: user.role !== 'viewer',
        isAdmin: user.role === 'admin',
      },
      diagnostics,
      orders: result.filteredOrders.slice(start, start + pageSize),
    };

    if (!force) {
      const etag = createEtag({
        v: supabaseManager.getVersions().knitting_orders,
        u: user.uid,
        f: filters,
        p: page,
        ps: pageSize,
        t: payload.totalFiltered,
        db: diagnostics.exactDbRowCount,
      });
      res.setHeader('ETag', etag);
      if (req.get('If-None-Match') === etag) {
        res.status(304).end();
        return;
      }
    }

    res.json(payload);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to load Running Orders.',
    });
  }
});

knittingStatusRouter.get('/knitting-status/running-orders/export', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'knitting_orders')) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  try {
    const filters = parseRunningFilters(req.query);
    const { orders: allOrders } = await getCachedRunningOrders(user, false);
    const { filteredOrders } = computeRunningOrdersFaceted(allOrders, filters);

    // Sheet 1 — Order Summary (16 exact columns)
    const summaryRows = filteredOrders.map((o) => ({
      'Order No.': sanitizeExcelText(o.orderNo),
      Condition: o.condition,
      'Buyer Name': sanitizeExcelText(o.buyerName),
      'Team Leader': sanitizeExcelText(o.teamLeader),
      'PMC Knit Start': o.pmcKnitStartDate || '',
      'Actual Knit Start': o.actualKnitStartDate || '',
      'Start OTD': o.startOtd,
      'PMC Knit End': o.pmcKnitEndDate || '',
      'Actual Knit End': o.actualKnitEndDate || '',
      'End OTD': o.endOtd,
      'OTD Status': o.otdStatus,
      'Req. Qty (Kg)': Math.round(o.reqQty * 100) / 100,
      'Grey Qty (Kg)': Math.round(o.greyQty * 100) / 100,
      'Production (Kg)': Math.round(o.production * 100) / 100,
      'Knit Balance (Kg)': Math.round(o.knitBalance * 100) / 100,
      'Items Count': o.itemCount,
    }));

    // Sheet 2 — Fabric Details (Layer 2) (27 exact columns)
    const detailRows: Array<Record<string, string | number>> = [];
    for (const o of filteredOrders) {
      for (const it of o.items) {
        detailRows.push({
          'Order No.': sanitizeExcelText(o.orderNo),
          'Order Condition': o.condition,
          'Buyer Name': sanitizeExcelText(o.buyerName),
          'Team Leader': sanitizeExcelText(o.teamLeader),
          Color: sanitizeExcelText(it.color),
          'M/C Type': sanitizeExcelText(it.mcType),
          'Fab. Type': sanitizeExcelText(it.fabType),
          FGSM: sanitizeExcelText(it.fgsm),
          'F. Width': sanitizeExcelText(it.fWidth),
          'Yarn Count': sanitizeExcelText(it.yarnCount),
          'Gauge & Dia': sanitizeExcelText(it.gaugeDia),
          'PMC Knit Start': it.pmcKnitStartDate || '',
          'Actual Knit Start': it.actualKnitStartDate || '',
          'Start OTD': it.startOtd,
          'PMC Knit End': it.pmcKnitEndDate || '',
          'Actual Knit End': it.actualKnitEndDate || '',
          'End OTD': it.endOtd,
          'OTD Status': it.otdStatus,
          'Req. Qty': Math.round(it.reqQty * 100) / 100,
          'Grey Qty': Math.round(it.greyQty * 100) / 100,
          Production: Math.round(it.production * 100) / 100,
          Hold: Math.round(it.hold * 100) / 100,
          Reject: Math.round(it.reject * 100) / 100,
          'ITM QTY': Math.round(it.itmQty * 100) / 100,
          'Knit Balance': Math.round(it.knitBalance * 100) / 100,
          'Production Unit': sanitizeExcelText(it.productionUnit),
          'Avg. Prod/Day': Math.round(it.avgProdPerDay * 100) / 100,
        });
      }
    }

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(summaryRows, {
      header: [...RUNNING_SUMMARY_EXPORT_HEADERS],
    });
    const ws2 = XLSX.utils.json_to_sheet(detailRows, {
      header: [...RUNNING_DETAILS_EXPORT_HEADERS],
    });
    XLSX.utils.book_append_sheet(wb, ws1, 'Order Summary');
    XLSX.utils.book_append_sheet(wb, ws2, 'Fabric Details (Layer 2)');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="knitting-running-orders-${stamp}.xlsx"`
    );
    res.send(buf);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Export failed.',
    });
  }
});

knittingStatusRouter.post('/knitting-status/running-orders', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'knitting_orders') || user.role === 'viewer') {
    res.status(403).json({ error: 'Write permission denied.' });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const orderNo = normalizeOrderNo(req.body?.orderNo);
  const buyerName = cleanStr(req.body?.buyerName);
  const teamLeader = cleanStr(req.body?.teamLeader);
  const remarks = cleanStr(req.body?.remarks);
  if (!orderNo) {
    res.status(400).json({ error: 'Order No. is required.' });
    return;
  }
  if (!buyerName) {
    res.status(400).json({ error: 'Buyer Name is required.' });
    return;
  }

  // Strict case-insensitive unique Order No. check
  const { data: existing } = await client
    .from('knitting_orders')
    .select('id, order_no')
    .ilike('order_no', orderNo)
    .limit(5);
  const clash = (existing ?? []).find(
    (r) => normalizeOrderNoKey((r as Record<string, unknown>).order_no) === normalizeOrderNoKey(orderNo)
  );
  if (clash) {
    res.status(409).json({
      error: `Duplicate Order No. blocked: "${orderNo}" already exists in Running Orders.`,
      code: 'DUPLICATE_ORDER_NO',
    });
    return;
  }

  const safeCols = new Set(
    await supabaseManager.discoverExistingColumns('knitting_orders', [
      'order_no',
      'buyer_name',
      'team_leader',
      'req_qty',
      'grey_qty',
      'production',
      'knit_balance',
      'items',
      'remarks',
      'updated_at',
    ])
  );
  const payload: Record<string, unknown> = {
    order_no: orderNo,
    buyer_name: buyerName,
    team_leader: teamLeader || 'Unassigned',
    req_qty: safeNum(req.body?.reqQty),
    grey_qty: safeNum(req.body?.greyQty),
    production: safeNum(req.body?.production),
    knit_balance:
      req.body?.knitBalance !== undefined
        ? safeNum(req.body.knitBalance)
        : Math.max(0, safeNum(req.body?.greyQty) - safeNum(req.body?.production)),
    items: Array.isArray(req.body?.items) ? req.body.items : [],
    remarks: remarks || null,
    updated_at: new Date().toISOString(),
  };
  const filtered: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (safeCols.has(k)) filtered[k] = v;
  }

  const inserter = await createAutoIdInserter(client, 'knitting_orders');
  const { data, error } = await inserter.insertSingle(filtered, 'id, order_no');
  if (error) {
    if (isDuplicateError(error)) {
      res.status(409).json({
        error: `Duplicate Order No. blocked: "${orderNo}" already exists.`,
        code: 'DUPLICATE_ORDER_NO',
      });
      return;
    }
    res.status(500).json({ error: error.message || 'Failed to create order.' });
    return;
  }

  supabaseManager.bumpTableVersion('knitting_orders');
  runningCache.clear();
  await writeAuditLog({
    actorUid: user.uid,
    action: 'knitting_orders.create',
    entity: 'knitting_orders',
    entityId: String((data as Record<string, unknown>)?.id ?? ''),
    details: { orderNo, buyerName },
  });
  res.status(201).json({ id: (data as Record<string, unknown>)?.id, orderNo });
});

knittingStatusRouter.patch('/knitting-status/running-orders/:id', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'knitting_orders') || user.role === 'viewer') {
    res.status(403).json({ error: 'Update permission denied.' });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const id = cleanStr(req.params.id);
  const orderNo = normalizeOrderNo(req.body?.orderNo);
  if (!orderNo) {
    res.status(400).json({ error: 'Order No. is required.' });
    return;
  }

  const { data: existing } = await client
    .from('knitting_orders')
    .select('id, order_no')
    .ilike('order_no', orderNo)
    .limit(10);
  const clash = (existing ?? []).find((r) => {
    const rec = r as Record<string, unknown>;
    return (
      String(rec.id) !== id &&
      normalizeOrderNoKey(rec.order_no) === normalizeOrderNoKey(orderNo)
    );
  });
  if (clash) {
    res.status(409).json({
      error: `Duplicate Order No. blocked: another order already uses "${orderNo}".`,
      code: 'DUPLICATE_ORDER_NO',
    });
    return;
  }

  const patch: Record<string, unknown> = {
    order_no: orderNo,
    buyer_name: cleanStr(req.body?.buyerName) || 'Unassigned',
    team_leader: cleanStr(req.body?.teamLeader) || 'Unassigned',
    remarks: cleanStr(req.body?.remarks) || null,
    updated_at: new Date().toISOString(),
  };

  const { error } = await client.from('knitting_orders').update(patch).eq('id', id);
  if (error) {
    if (isDuplicateError(error)) {
      res.status(409).json({
        error: `Duplicate Order No. blocked: "${orderNo}" already exists.`,
        code: 'DUPLICATE_ORDER_NO',
      });
      return;
    }
    res.status(500).json({ error: error.message || 'Failed to update order.' });
    return;
  }

  supabaseManager.bumpTableVersion('knitting_orders');
  runningCache.clear();
  await writeAuditLog({
    actorUid: user.uid,
    action: 'knitting_orders.update',
    entity: 'knitting_orders',
    entityId: id,
    details: { orderNo },
  });
  res.json({ ok: true, orderNo });
});

knittingStatusRouter.post(
  '/knitting-status/running-orders/import',
  requireAuth,
  requireAdminWrite,
  async (req, res) => {
    const user = req.sessionUser!;
    const client = supabaseManager.getClient();
    if (!client) {
      res.status(503).json({ error: 'Database is not connected.' });
      return;
    }

    const rawRows = Array.isArray(req.body?.rows)
      ? (req.body.rows as Array<Record<string, unknown>>)
      : null;
    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    if (!rawRows || rawRows.length === 0) {
      res.status(400).json({ error: 'No rows provided for import.' });
      return;
    }
    if (rawRows.length > 20_000) {
      res.status(400).json({ error: 'Maximum 20,000 rows per import.' });
      return;
    }

    const planIndex = await fetchOrderPlansIndex(null);
    const plan = buildRunningOrdersImportPlan(rawRows, planIndex);
    if (plan.orders.length === 0) {
      res.status(400).json({
        error: 'No valid orders found after duplicate/validation checks.',
        conflicts: plan.conflicts.slice(0, 50),
      });
      return;
    }

    const safeCols = new Set(
      await supabaseManager.discoverExistingColumns('knitting_orders', [
        'order_no',
        'buyer_name',
        'team_leader',
        'knit_start_date',
        'knit_end_date',
        'req_qty',
        'grey_qty',
        'production',
        'knit_balance',
        'items',
        'remarks',
        'updated_at',
      ])
    );

    if (!safeCols.has('order_no')) {
      res.status(500).json({ error: 'Table schema check failed: order_no column not found.' });
      return;
    }

    const hasIdCol = (
      await supabaseManager.discoverExistingColumns('knitting_orders', ['id'])
    ).includes('id');

    const toDbRow = (o: KnittingStatusOrder) => {
      const full: Record<string, unknown> = {
        order_no: o.orderNo,
        buyer_name: o.buyerName,
        team_leader: o.teamLeader,
        knit_start_date: o.actualKnitStartIso || o.pmcKnitStartIso || null,
        knit_end_date: o.actualKnitEndIso || o.pmcKnitEndIso || null,
        req_qty: o.reqQty,
        grey_qty: o.greyQty,
        production: o.production,
        knit_balance: o.knitBalance,
        items: o.items,
        remarks: o.remarks || null,
        updated_at: new Date().toISOString(),
      };
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(full)) {
        if (safeCols.has(k)) out[k] = v;
      }
      return out;
    };

    try {
      let inserted = 0;
      let updated = 0;
      let failed = 0;
      let firstError = '';
      const inserter = await createAutoIdInserter(client, 'knitting_orders');

      // Paginate ALL existing (id, order_no) rows beyond PostgREST's 1,000-row cap
      const existingMap = new Map<string, string>();
      const allExistingIds: string[] = [];
      let offset = 0;
      const PAGE = 1000;
      while (offset < 50_000) {
        let q = client
          .from('knitting_orders')
          .select(hasIdCol ? 'id, order_no' : 'order_no')
          .range(offset, offset + PAGE - 1);
        if (hasIdCol) q = q.order('id', { ascending: true });
        const { data: chunk, error: fetchErr } = await q;
        if (fetchErr) throw new Error(`Failed reading existing orders: ${fetchErr.message}`);
        const rows = (chunk ?? []) as unknown as Array<Record<string, unknown>>;
        if (rows.length === 0) break;
        for (const r of rows) {
          const rid = r.id !== undefined && r.id !== null ? String(r.id) : '';
          if (rid) allExistingIds.push(rid);
          const k = normalizeOrderNoKey(r.order_no);
          if (k && rid && !existingMap.has(k)) existingMap.set(k, rid);
        }
        offset += rows.length;
        if (rows.length < PAGE) break;
      }

      const toUpdate: Array<{ id: string; payload: Record<string, unknown> }> = [];
      const toInsert: Array<Record<string, unknown>> = [];
      const retainedIds = new Set<string>();
      for (const o of plan.orders) {
        const exId = existingMap.get(normalizeOrderNoKey(o.orderNo));
        const payload = toDbRow(o);
        if (exId) {
          retainedIds.add(exId);
          toUpdate.push({ id: exId, payload });
        } else {
          toInsert.push(payload);
        }
      }

      // Concurrent batches of 10 for fast updates without gateway timeout
      const UPD_BATCH = 10;
      for (let i = 0; i < toUpdate.length; i += UPD_BATCH) {
        const batch = toUpdate.slice(i, i + UPD_BATCH);
        const results = await Promise.all(
          batch.map((u) => client.from('knitting_orders').update(u.payload).eq('id', u.id))
        );
        for (const r of results) {
          if (r.error) {
            failed++;
            if (!firstError) firstError = r.error.message;
          } else {
            updated++;
          }
        }
      }

      const INS_CHUNK = 50;
      for (let i = 0; i < toInsert.length; i += INS_CHUNK) {
        const chunk = toInsert.slice(i, i + INS_CHUNK);
        const { error } = await inserter.insertBatch(chunk);
        if (error) {
          if (mode === 'replace') {
            throw new Error(
              `Insert failed at batch ${Math.floor(i / INS_CHUNK) + 1} (inserted ${inserted}/${toInsert.length}): ${error.message}`
            );
          }
          failed += chunk.length;
          if (!firstError) firstError = error.message;
        } else {
          inserted += chunk.length;
        }
      }

      // In replace mode, only delete obsolete rows AFTER every update and insert succeeded
      if (mode === 'replace' && failed === 0 && hasIdCol) {
        const staleIds = allExistingIds.filter((id) => !retainedIds.has(id));
        const DEL_CHUNK = 100;
        for (let i = 0; i < staleIds.length; i += DEL_CHUNK) {
          const delBatch = staleIds.slice(i, i + DEL_CHUNK);
          const { error: delErr } = await client.from('knitting_orders').delete().in('id', delBatch);
          if (delErr) {
            throw new Error(`Failed removing obsolete orders: ${delErr.message}`);
          }
        }
      }

      if (inserted === 0 && updated === 0 && failed > 0) {
        throw new Error(`All ${failed} order writes failed. First DB error: ${firstError}`);
      }

      supabaseManager.bumpTableVersion('knitting_orders');
      runningCache.clear();
      await writeAuditLog({
        actorUid: user.uid,
        action: `knitting_orders.import_${mode}`,
        entity: 'knitting_orders',
        details: {
          inserted,
          updated,
          failed,
          firstError: firstError || undefined,
          uniqueOrders: plan.uniqueOrderCount,
          totalItems: plan.totalItemCount,
          conflictCount: plan.conflicts.length,
        },
      });

      res.json({
        inserted,
        updated,
        failed,
        firstError: firstError || undefined,
        uniqueOrders: plan.uniqueOrderCount,
        totalItems: plan.totalItemCount,
        conflicts: plan.conflicts.slice(0, 50),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Running Orders import failed.',
      });
    }
  }
);

// ===========================================================================
// VIEW B — TEXTILE CLOSE BY PMC ROUTES
// ===========================================================================
knittingStatusRouter.get('/knitting-status/pmc', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'textile_close_pmc')) {
    res.status(403).json({ error: 'You do not have permission to view Textile Close By PMC.' });
    return;
  }

  try {
    const force = req.query.forceRefresh === '1';
    const filters = parsePmcFilters(req.query);
    const page = Math.max(1, Math.floor(Number(req.query.page ?? 1) || 1));
    const pageSize = Math.min(100, Math.max(10, Math.floor(Number(req.query.pageSize ?? 25) || 25)));

    const { groups: allGroups, syncedAt } = await getCachedPmcGroups(user, force);
    const totalRecordsAll = allGroups.reduce((s, g) => s + g.itemCount, 0);
    const result = computePmcFaceted(allGroups, filters);
    const canUploadExcel = await checkAdminWritePermission(user);

    const start = (page - 1) * pageSize;
    const payload = {
      generatedAt: new Date().toISOString(),
      lastSyncedAt: syncedAt,
      totalGroupsAll: allGroups.length,
      totalRecordsAll,
      totalFilteredGroups: result.filteredGroups.length,
      totalFilteredRecords: result.totalFilteredRecords,
      page,
      pageSize,
      kpis: result.kpis,
      facets: result.facets,
      permissions: {
        canUploadExcel,
        canMutate: user.role !== 'viewer',
        isAdmin: user.role === 'admin',
      },
      groups: result.filteredGroups.slice(start, start + pageSize),
    };

    if (!force) {
      const etag = createEtag({
        v: supabaseManager.getVersions().textile_close_pmc,
        u: user.uid,
        f: filters,
        p: page,
        ps: pageSize,
        t: payload.totalFilteredGroups,
      });
      res.setHeader('ETag', etag);
      if (req.get('If-None-Match') === etag) {
        res.status(304).end();
        return;
      }
    }

    res.json(payload);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Unable to load Textile Close By PMC.',
    });
  }
});

knittingStatusRouter.get('/knitting-status/pmc/export', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'textile_close_pmc')) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  try {
    const filters = parsePmcFilters(req.query);
    const { groups: allGroups } = await getCachedPmcGroups(user, false);
    const { filteredGroups } = computePmcFaceted(allGroups, filters);

    // Exact 12-column export order
    const exportRows: Array<Record<string, string | number>> = [];
    for (const g of filteredGroups) {
      for (const it of g.items) {
        exportRows.push({
          Status: sanitizeExcelText(it.status),
          'Order No.': sanitizeExcelText(it.orderNo),
          'Buyer Name': sanitizeExcelText(it.buyerName),
          'Team Leader': sanitizeExcelText(it.teamLeader),
          FGSM: sanitizeExcelText(it.fgsm),
          'F. Width': sanitizeExcelText(it.fWidth),
          Color: sanitizeExcelText(it.color),
          'Fab. Type': sanitizeExcelText(it.fabType),
          'Req QTY': Math.round(it.reqQty * 100) / 100,
          'Grey QTY': Math.round(it.greyQty * 100) / 100,
          Production: Math.round(it.production * 100) / 100,
          'Knit Bal': Math.round(it.knitBal * 100) / 100,
        });
      }
    }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(exportRows, {
      header: [...PMC_EXPORT_HEADERS],
    });
    XLSX.utils.book_append_sheet(wb, ws, 'Textile Close By PMC');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="textile-close-pmc-${stamp}.xlsx"`
    );
    res.send(buf);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Export failed.',
    });
  }
});

knittingStatusRouter.post('/knitting-status/pmc', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'textile_close_pmc') || user.role === 'viewer') {
    res.status(403).json({ error: 'Write permission denied.' });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const orderNo = normalizeOrderNo(req.body?.orderNo);
  const buyerName = cleanStr(req.body?.buyerName);
  const status = cleanStr(req.body?.status) || 'Complete';
  if (!orderNo) {
    res.status(400).json({ error: 'Order No. is required.' });
    return;
  }
  if (!buyerName) {
    res.status(400).json({ error: 'Buyer Name is required.' });
    return;
  }

  const color = cleanStr(req.body?.color) || '—';
  const fabType = cleanStr(req.body?.fabType) || '—';
  const fgsm = cleanStr(req.body?.fgsm) || '—';
  const fWidth = cleanStr(req.body?.fWidth) || '—';

  // Duplicate conflict check on (order_no, color, fab_type, fgsm, f_width)
  const { data: existing } = await client
    .from('textile_close_pmc')
    .select('id, order_no, color, fab_type, fgsm, f_width')
    .ilike('order_no', orderNo)
    .limit(50);

  const dup = (existing ?? []).find((r) => {
    const rec = r as Record<string, unknown>;
    return (
      normalizeOrderNoKey(rec.order_no) === normalizeOrderNoKey(orderNo) &&
      cleanStr(rec.color).toLowerCase() === color.toLowerCase() &&
      cleanStr(rec.fab_type).toLowerCase() === fabType.toLowerCase() &&
      cleanStr(rec.fgsm).toLowerCase() === fgsm.toLowerCase() &&
      cleanStr(rec.f_width).toLowerCase() === fWidth.toLowerCase()
    );
  });
  if (dup) {
    res.status(409).json({
      error: `Duplicate PMC record blocked for ${orderNo} (${color} / ${fabType} / ${fgsm}).`,
      code: 'DUPLICATE_PMC_LINE',
    });
    return;
  }

  const greyQty = safeNum(req.body?.greyQty);
  const production = safeNum(req.body?.production);
  const knitBal =
    req.body?.knitBal !== undefined ? safeNum(req.body.knitBal) : Math.max(0, greyQty - production);

  const inserter = await createAutoIdInserter(client, 'textile_close_pmc');
  const { data, error } = await inserter.insertSingle(
    {
      status,
      order_no: orderNo,
      buyer_name: buyerName,
      team_leader: cleanStr(req.body?.teamLeader) || 'Unassigned',
      fgsm: fgsm === '—' ? null : fgsm,
      f_width: fWidth === '—' ? null : fWidth,
      color: color === '—' ? null : color,
      fab_type: fabType === '—' ? null : fabType,
      req_qty: safeNum(req.body?.reqQty),
      grey_qty: greyQty,
      production,
      knit_bal: knitBal,
      closed_date: cleanStr(req.body?.closedDate) || null,
      remarks: cleanStr(req.body?.remarks) || null,
      updated_at: new Date().toISOString(),
    },
    'id'
  );

  if (error) {
    res.status(isDuplicateError(error) ? 409 : 500).json({
      error: error.message || 'Failed to save PMC record.',
    });
    return;
  }

  supabaseManager.bumpTableVersion('textile_close_pmc');
  pmcCache.clear();
  await writeAuditLog({
    actorUid: user.uid,
    action: 'textile_close_pmc.create',
    entity: 'textile_close_pmc',
    entityId: String((data as Record<string, unknown>)?.id ?? ''),
    details: { orderNo, status },
  });
  res.status(201).json({ id: (data as Record<string, unknown>)?.id, orderNo });
});

knittingStatusRouter.post(
  '/knitting-status/pmc/import',
  requireAuth,
  requireAdminWrite,
  async (req, res) => {
    const user = req.sessionUser!;
    const client = supabaseManager.getClient();
    if (!client) {
      res.status(503).json({ error: 'Database is not connected.' });
      return;
    }

    const rawRows = Array.isArray(req.body?.rows)
      ? (req.body.rows as Array<Record<string, unknown>>)
      : null;
    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    if (!rawRows || rawRows.length === 0) {
      res.status(400).json({ error: 'No rows provided for import.' });
      return;
    }
    if (rawRows.length > 25_000) {
      res.status(400).json({ error: 'Maximum 25,000 rows per import.' });
      return;
    }

    const plan = buildPmcImportPlan(rawRows);
    if (plan.records.length === 0) {
      res.status(400).json({
        error: 'No valid PMC records found after duplicate validation.',
        conflicts: plan.conflicts.slice(0, 50),
      });
      return;
    }

    const safeCols = new Set(
      await supabaseManager.discoverExistingColumns('textile_close_pmc', [
        'status',
        'order_no',
        'buyer_name',
        'team_leader',
        'fgsm',
        'f_width',
        'color',
        'fab_type',
        'req_qty',
        'grey_qty',
        'production',
        'knit_bal',
        'closed_date',
        'remarks',
        'updated_at',
      ])
    );

    if (!safeCols.has('order_no')) {
      res.status(500).json({ error: 'Table schema check failed: order_no column not found.' });
      return;
    }
    const hasIdCol = (
      await supabaseManager.discoverExistingColumns('textile_close_pmc', ['id'])
    ).includes('id');

    const toDbRow = (r: (typeof plan.records)[number]) => {
      const full: Record<string, unknown> = {
        status: r.status,
        order_no: r.orderNo,
        buyer_name: r.buyerName,
        team_leader: r.teamLeader,
        fgsm: r.fgsm === '—' ? null : r.fgsm,
        f_width: r.fWidth === '—' ? null : r.fWidth,
        color: r.color === '—' ? null : r.color,
        fab_type: r.fabType === '—' ? null : r.fabType,
        req_qty: r.reqQty,
        grey_qty: r.greyQty,
        production: r.production,
        knit_bal: r.knitBal,
        closed_date: r.closedDate || null,
        remarks: r.remarks || null,
        updated_at: new Date().toISOString(),
      };
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(full)) {
        if (safeCols.has(k)) out[k] = v;
      }
      return out;
    };

    try {
      let inserted = 0;
      let updated = 0;
      let replaced = 0;
      const inserter = await createAutoIdInserter(client, 'textile_close_pmc');

      // Paginate ALL existing PMC rows beyond PostgREST's 1,000-row cap
      const existingMap = new Map<string, string>();
      const allExistingIds: string[] = [];
      if (hasIdCol) {
        let offset = 0;
        const PAGE = 1000;
        while (offset < 50_000) {
          const { data: chunk, error: fetchErr } = await client
            .from('textile_close_pmc')
            .select('id, order_no, color, fab_type, fgsm, f_width')
            .order('id', { ascending: true })
            .range(offset, offset + PAGE - 1);
          if (fetchErr) throw new Error(`Failed reading existing PMC rows: ${fetchErr.message}`);
          const rows = (chunk ?? []) as unknown as Array<Record<string, unknown>>;
          if (rows.length === 0) break;
          for (const r of rows) {
            const rid = r.id !== undefined && r.id !== null ? String(r.id) : '';
            if (rid) allExistingIds.push(rid);
            const k = [
              normalizeOrderNoKey(r.order_no),
              cleanStr(r.color).toLowerCase(),
              cleanStr(r.fab_type).toLowerCase(),
              cleanStr(r.fgsm).toLowerCase(),
              cleanStr(r.f_width).toLowerCase(),
            ].join('|');
            if (rid && !existingMap.has(k)) existingMap.set(k, rid);
          }
          offset += rows.length;
          if (rows.length < PAGE) break;
        }
      }

      if (mode === 'replace') {
        const CHUNK = 200;
        for (let i = 0; i < plan.records.length; i += CHUNK) {
          const chunk = plan.records.slice(i, i + CHUNK).map(toDbRow);
          const { error } = await inserter.insertBatch(chunk);
          if (error) {
            throw new Error(
              `PMC insert failed at batch ${Math.floor(i / CHUNK) + 1} (inserted ${inserted}/${plan.records.length}): ${error.message}`
            );
          }
          inserted += chunk.length;
        }

        if (hasIdCol && allExistingIds.length > 0) {
          const DEL_CHUNK = 100;
          for (let i = 0; i < allExistingIds.length; i += DEL_CHUNK) {
            const delBatch = allExistingIds.slice(i, i + DEL_CHUNK);
            const { error: delErr } = await client
              .from('textile_close_pmc')
              .delete()
              .in('id', delBatch);
            if (delErr) {
              throw new Error(`Inserted new PMC rows, but failed clearing old rows: ${delErr.message}`);
            }
          }
          replaced = allExistingIds.length;
        }
      } else {
        // Real Merge Data: update matching existing lines & insert new ones
        const toUpdate: Array<{ id: string; payload: Record<string, unknown> }> = [];
        const toInsert: Record<string, unknown>[] = [];
        for (const r of plan.records) {
          const key = [
            normalizeOrderNoKey(r.orderNo),
            r.color === '—' ? '' : r.color.toLowerCase(),
            r.fabType === '—' ? '' : r.fabType.toLowerCase(),
            r.fgsm === '—' ? '' : r.fgsm.toLowerCase(),
            r.fWidth === '—' ? '' : r.fWidth.toLowerCase(),
          ].join('|');
          const exId = existingMap.get(key);
          const payload = toDbRow(r);
          if (exId) {
            toUpdate.push({ id: exId, payload });
          } else {
            toInsert.push(payload);
          }
        }

        const UPD_BATCH = 10;
        for (let i = 0; i < toUpdate.length; i += UPD_BATCH) {
          const batch = toUpdate.slice(i, i + UPD_BATCH);
          const results = await Promise.all(
            batch.map((u) => client.from('textile_close_pmc').update(u.payload).eq('id', u.id))
          );
          for (const resItem of results) {
            if (resItem.error) {
              throw new Error(`PMC merge update failed: ${resItem.error.message}`);
            }
            updated++;
          }
        }

        const CHUNK = 200;
        for (let i = 0; i < toInsert.length; i += CHUNK) {
          const chunk = toInsert.slice(i, i + CHUNK);
          const { error } = await inserter.insertBatch(chunk);
          if (error) {
            throw new Error(
              `PMC merge insert failed at batch ${Math.floor(i / CHUNK) + 1} (inserted ${inserted}/${toInsert.length}): ${error.message}`
            );
          }
          inserted += chunk.length;
        }
      }

      supabaseManager.bumpTableVersion('textile_close_pmc');
      pmcCache.clear();
      await writeAuditLog({
        actorUid: user.uid,
        action: `textile_close_pmc.import_${mode}`,
        entity: 'textile_close_pmc',
        details: {
          inserted,
          updated,
          replaced,
          uniqueOrders: plan.uniqueOrderCount,
          conflictCount: plan.conflicts.length,
        },
      });

      res.json({
        inserted,
        updated,
        replaced,
        skippedDuplicates: 0,
        uniqueOrders: plan.uniqueOrderCount,
        conflicts: plan.conflicts.slice(0, 50),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'PMC import failed.',
      });
    }
  }
);
