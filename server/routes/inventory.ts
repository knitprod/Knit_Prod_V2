import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import * as XLSX from 'xlsx';
import {
  GREY_FABRIC_EXPORT_HEADERS,
  GREY_YARN_SUMMARY_EXPORT_HEADERS,
  GREY_YARN_TEMPLATE_HEADERS,
  buildGreyFabricGroups,
  buildGreyYarnGroups,
  buildInventoryCrossIndex,
  cleanText,
  computeGreyFabricFaceted,
  computeGreyYarnFaceted,
  hasNumericValue,
  parseStockNumber,
  roundIntKg,
  type CrossSourcePmcRow,
  type CrossSourceRunningRow,
  type FabricDateFilterMode,
  type FabricSortField,
  type FabricStockStatusFilter,
  type GreyFabricFilterState,
  type GreyFabricOrderGroup,
  type GreyFabricPayload,
  type GreyYarnFilterState,
  type GreyYarnOrderGroup,
  type GreyYarnPayload,
  type InventoryCrossIndex,
  type SortDir,
  type YarnSortField,
  type YarnStockStatusFilter,
} from '../../shared/inventoryEngine.ts';
import type { SessionUser } from '../../shared/types.ts';
import { expandBuyerScope, expandUnitScope, hasTabAccess, requireAuth } from '../authMiddleware.ts';
import { createEtag, sanitizeCsvFilterValue } from '../security.ts';
import { supabaseManager, writeAuditLog } from '../supabaseManager.ts';

export const inventoryRouter = Router();

interface CacheEntry<T> {
  version: string;
  syncedAt: string;
  expiresAt: number;
  data: T;
}

const CACHE_TTL_MS = 60 * 1000;
const crossCache = new Map<string, CacheEntry<InventoryCrossIndex>>();
const fabricCache = new Map<
  string,
  CacheEntry<{ groups: GreyFabricOrderGroup[]; customColumns: string[]; hasOwnerUnit: boolean }>
>();
const yarnCache = new Map<string, CacheEntry<GreyYarnOrderGroup[]>>();

function sanitizeExcelText(val: unknown): string {
  const s = String(val ?? '');
  if (!s) return '';
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`;
  return s;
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

async function createAutoIdInserter(
  client: NonNullable<ReturnType<typeof supabaseManager.getClient>>,
  table: 'grey_stock_summary' | 'grey_yarn_stock'
) {
  const spec = await supabaseManager.inspectIdColumn(table);
  let nextIntId = Math.max(1, spec.maxIntId + 1);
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

  return { insertBatch };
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
    if (!data) return true;
    const perm = String((data as Record<string, unknown>).permission ?? '').trim().toLowerCase();
    if (perm === 'read only' || perm === 'readonly' || perm === 'view only' || perm === 'view' || perm === 'none') {
      return false;
    }
    return true;
  } catch {
    return true;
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

async function fetchAllTableRows(
  client: NonNullable<ReturnType<typeof supabaseManager.getClient>>,
  table: 'grey_stock_summary' | 'grey_yarn_stock' | 'knitting_orders' | 'textile_close_pmc',
  selectCols: string[],
  opts?: {
    unitScope?: string[] | null;
    unitCol?: string;
    buyerScope?: string[] | null;
    buyerCol?: string;
    maxRows?: number;
  }
): Promise<Array<Record<string, unknown>>> {
  const hasId = selectCols.includes('id');
  const rows: Array<Record<string, unknown>> = [];
  const seenIds = new Set<string>();
  const PAGE = 1000;
  const maxRows = opts?.maxRows ?? 50_000;
  let offset = 0;
  let exactCount: number | null = null;

  while (offset < maxRows) {
    let q = client
      .from(table)
      .select(selectCols.join(', '), offset === 0 ? { count: 'exact' } : undefined)
      .range(offset, offset + PAGE - 1);
    if (hasId) q = q.order('id', { ascending: true });
    if (opts?.unitScope && opts.unitCol && selectCols.includes(opts.unitCol)) {
      q = q.in(opts.unitCol, opts.unitScope);
    }
    if (opts?.buyerScope && opts.buyerCol && selectCols.includes(opts.buyerCol)) {
      q = q.in(opts.buyerCol, opts.buyerScope);
    }
    const { data, error, count } = await q;
    if (error) throw new Error(`${table} query failed: ${error.message}`);
    if (offset === 0 && typeof count === 'number') exactCount = count;
    const chunk = (data ?? []) as unknown as Array<Record<string, unknown>>;
    if (chunk.length === 0) break;

    for (const r of chunk) {
      const rid = hasId && r.id !== undefined && r.id !== null ? String(r.id) : '';
      if (rid) {
        if (seenIds.has(rid)) continue;
        seenIds.add(rid);
      }
      rows.push(r);
    }

    offset += chunk.length;
    if (exactCount !== null && offset >= exactCount) break;
    if (exactCount === null && chunk.length < PAGE) break;
  }

  return rows;
}

async function getCrossIndex(forceRefresh = false): Promise<InventoryCrossIndex> {
  const versions = supabaseManager.getVersions();
  const version = `${versions.knitting_orders}|${versions.textile_close_pmc}`;
  const cacheKey = `${supabaseManager.getActiveSlot()}:cross`;

  if (!forceRefresh) {
    const hit = crossCache.get(cacheKey);
    if (hit && hit.version === version && hit.expiresAt > Date.now()) return hit.data;
  }

  const client = supabaseManager.getClient();
  if (!client) return buildInventoryCrossIndex([], []);

  const [runCols, pmcCols] = await Promise.all([
    supabaseManager.discoverExistingColumns('knitting_orders', [
      'id',
      'order_no',
      'buyer_name',
      'knit_start_date',
      'knit_end_date',
      'grey_qty',
      'req_qty',
      'production',
      'knit_balance',
      'items',
    ]),
    supabaseManager.discoverExistingColumns('textile_close_pmc', [
      'id',
      'order_no',
      'buyer_name',
      'closed_date',
      'status',
      'color',
      'fab_type',
      'grey_qty',
      'req_qty',
    ]),
  ]);

  const [runRows, pmcRows] = await Promise.all([
    fetchAllTableRows(client, 'knitting_orders', runCols).catch(() => []),
    fetchAllTableRows(client, 'textile_close_pmc', pmcCols).catch(() => []),
  ]);

  const index = buildInventoryCrossIndex(
    runRows as CrossSourceRunningRow[],
    pmcRows as CrossSourcePmcRow[]
  );
  crossCache.set(cacheKey, {
    version,
    syncedAt: new Date().toISOString(),
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: index,
  });
  return index;
}

async function getCachedGreyFabric(user: SessionUser, forceRefresh = false) {
  const isAdmin = user.role === 'admin';
  const unitScope = isAdmin ? null : expandUnitScope(user.assignedUnits);
  const buyerScope = isAdmin ? null : expandBuyerScope(user.assignedBuyers);
  const scopeKey = `${unitScope ? unitScope.join('|') : 'ALL'}::${buyerScope ? buyerScope.join('|') : 'ALL'}`;
  const versions = supabaseManager.getVersions();
  const version = `${versions.grey_stock_summary}|${versions.knitting_orders}|${versions.textile_close_pmc}`;
  const cacheKey = `${supabaseManager.getActiveSlot()}:fabric:${scopeKey}`;

  if (!forceRefresh) {
    const hit = fabricCache.get(cacheKey);
    if (hit && hit.version === version && hit.expiresAt > Date.now()) {
      return { ...hit.data, syncedAt: hit.syncedAt };
    }
  }

  const client = supabaseManager.getClient();
  const syncedAt = new Date().toISOString();
  if (!client) {
    return { groups: [], customColumns: [], hasOwnerUnit: false, syncedAt };
  }

  const [crossIndex, safeCols] = await Promise.all([
    getCrossIndex(forceRefresh),
    supabaseManager.discoverExistingColumns('grey_stock_summary', [
      'id',
      'code',
      'order_no',
      'buyer_name',
      'owner_unit',
      'fab_type',
      'colour',
      'color',
      'fab_style',
      'status',
      'completion_date',
      'net_received_qty',
      'net_issued_qty',
      'stock_qty',
      'matched_grey_qty',
      'double_count',
      'custom_fields',
    ]),
  ]);

  const rawRows = await fetchAllTableRows(client, 'grey_stock_summary', safeCols, {
    unitScope,
    unitCol: 'owner_unit',
    buyerScope,
    buyerCol: 'buyer_name',
  });

  const built = buildGreyFabricGroups(rawRows, crossIndex);
  fabricCache.set(cacheKey, {
    version,
    syncedAt,
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: built,
  });
  return { ...built, syncedAt };
}

async function getCachedGreyYarn(user: SessionUser, forceRefresh = false) {
  const isAdmin = user.role === 'admin';
  const buyerScope = isAdmin ? null : expandBuyerScope(user.assignedBuyers);
  const scopeKey = buyerScope ? buyerScope.join('|') : 'ALL';
  const versions = supabaseManager.getVersions();
  const version = `${versions.grey_yarn_stock}|${versions.knitting_orders}|${versions.textile_close_pmc}`;
  const cacheKey = `${supabaseManager.getActiveSlot()}:yarn:${scopeKey}`;

  if (!forceRefresh) {
    const hit = yarnCache.get(cacheKey);
    if (hit && hit.version === version && hit.expiresAt > Date.now()) {
      return { groups: hit.data, syncedAt: hit.syncedAt };
    }
  }

  const client = supabaseManager.getClient();
  const syncedAt = new Date().toISOString();
  if (!client) return { groups: [], syncedAt };

  const [crossIndex, safeCols] = await Promise.all([
    getCrossIndex(forceRefresh),
    supabaseManager.discoverExistingColumns('grey_yarn_stock', [
      'id',
      'completion_date',
      'buyer_name',
      'status',
      'order_no',
      'physical_yarn_count',
      'physical_yarn_lot',
      'spinner',
      'booking_qty',
      'yarn_required',
      'total_received',
      'total_issued',
      'excess_issued',
      'total_stock_qty',
      'issued_balance',
    ]),
  ]);

  const rawRows = await fetchAllTableRows(client, 'grey_yarn_stock', safeCols, {
    buyerScope,
    buyerCol: 'buyer_name',
  });

  const groups = buildGreyYarnGroups(rawRows, crossIndex);
  yarnCache.set(cacheKey, {
    version,
    syncedAt,
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: groups,
  });
  return { groups, syncedAt };
}

function parseFabricFilters(query: Request['query']): GreyFabricFilterState {
  const rawStock = String(query.stockStatus ?? 'all');
  const stockStatus: FabricStockStatusFilter =
    rawStock === 'active_stock' ||
    rawStock === 'high_stock' ||
    rawStock === 'zero_stock' ||
    rawStock === 'deficit'
      ? rawStock
      : 'all';

  const rawDateMode = String(query.dateMode ?? 'all');
  const dateMode: FabricDateFilterMode =
    rawDateMode === 'specific' || rawDateMode === 'month' || rawDateMode === 'range'
      ? rawDateMode
      : 'all';

  const rawSort = String(query.sortField ?? 'stock');
  const sortField: FabricSortField =
    rawSort === 'orderNo' ||
    rawSort === 'status' ||
    rawSort === 'completionDate' ||
    rawSort === 'buyer' ||
    rawSort === 'received' ||
    rawSort === 'issued' ||
    rawSort === 'stock'
      ? rawSort
      : 'stock';

  const sortDir: SortDir = query.sortDir === 'asc' ? 'asc' : 'desc';

  return {
    search: typeof query.search === 'string' ? sanitizeCsvFilterValue(query.search) : '',
    orderNo: typeof query.orderNo === 'string' ? sanitizeCsvFilterValue(query.orderNo) : '',
    stockStatus,
    status: typeof query.status === 'string' ? query.status.trim() : '',
    ownerUnit: typeof query.ownerUnit === 'string' ? query.ownerUnit.trim() : '',
    buyer: typeof query.buyer === 'string' ? query.buyer.trim() : '',
    fabType: typeof query.fabType === 'string' ? query.fabType.trim() : '',
    color: typeof query.color === 'string' ? query.color.trim() : '',
    dateMode,
    dateSpecific: typeof query.dateSpecific === 'string' ? query.dateSpecific.trim() : '',
    dateMonth: typeof query.dateMonth === 'string' ? query.dateMonth.trim() : '',
    dateFrom: typeof query.dateFrom === 'string' ? query.dateFrom.trim() : '',
    dateTo: typeof query.dateTo === 'string' ? query.dateTo.trim() : '',
    sortField,
    sortDir,
  };
}

function parseYarnFilters(query: Request['query']): GreyYarnFilterState {
  const rawStock = String(query.stockStatus ?? 'all');
  const stockStatus: YarnStockStatusFilter =
    rawStock === 'active_stock' ||
    rawStock === 'excess_issued' ||
    rawStock === 'pending_balance' ||
    rawStock === 'zero_stock'
      ? rawStock
      : 'all';

  const rawSort = String(query.sortField ?? 'stock');
  const sortField: YarnSortField =
    rawSort === 'orderNo' ||
    rawSort === 'status' ||
    rawSort === 'completionDate' ||
    rawSort === 'buyer' ||
    rawSort === 'required' ||
    rawSort === 'received' ||
    rawSort === 'issued' ||
    rawSort === 'stock' ||
    rawSort === 'balance'
      ? rawSort
      : 'stock';

  const sortDir: SortDir = query.sortDir === 'asc' ? 'asc' : 'desc';

  return {
    search: typeof query.search === 'string' ? sanitizeCsvFilterValue(query.search) : '',
    orderNo: typeof query.orderNo === 'string' ? sanitizeCsvFilterValue(query.orderNo) : '',
    stockStatus,
    status: typeof query.status === 'string' ? query.status.trim() : '',
    buyer: typeof query.buyer === 'string' ? query.buyer.trim() : '',
    spinner: typeof query.spinner === 'string' ? query.spinner.trim() : '',
    yarnCount: typeof query.yarnCount === 'string' ? query.yarnCount.trim() : '',
    sortField,
    sortDir,
  };
}

// ============================================================================
// VIEW A — GREY FABRIC STOCK ROUTES
// ============================================================================

inventoryRouter.get('/inventory/grey-fabric', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'grey_stock_summary')) {
    res.status(403).json({ error: 'You do not have permission to view Grey Fabric Stock.' });
    return;
  }

  try {
    const force = req.query.forceRefresh === '1';
    const filters = parseFabricFilters(req.query);
    const rawPageSize = Number(req.query.pageSize ?? 50);
    const pageSize = rawPageSize === 0 ? 0 : Math.min(250, Math.max(10, Math.floor(rawPageSize || 50)));
    const page = Math.max(1, Math.floor(Number(req.query.page ?? 1) || 1));

    const { groups: allOrders, customColumns, hasOwnerUnit, syncedAt } = await getCachedGreyFabric(
      user,
      force
    );
    const result = computeGreyFabricFaceted(allOrders, filters);
    const canUploadExcel = await checkAdminWritePermission(user);

    const sliced =
      pageSize === 0
        ? result.filteredOrders
        : result.filteredOrders.slice((page - 1) * pageSize, page * pageSize);

    const payload: GreyFabricPayload = {
      generatedAt: new Date().toISOString(),
      lastSyncedAt: syncedAt,
      totalOrdersAll: result.kpisOverall.totalOrders,
      totalItemsAll: result.kpisOverall.totalItems,
      totalFilteredOrders: result.kpisFiltered.totalOrders,
      totalFilteredItems: result.kpisFiltered.totalItems,
      page: pageSize === 0 ? 1 : page,
      pageSize,
      kpisOverall: result.kpisOverall,
      kpisFiltered: result.kpisFiltered,
      facets: result.facets,
      customColumns,
      hasOwnerUnit,
      permissions: {
        canUploadExcel,
        canMutate: user.role !== 'viewer',
        isAdmin: user.role === 'admin',
      },
      orders: sliced,
    };

    if (!force) {
      const v = supabaseManager.getVersions();
      const etag = createEtag({
        v: `${v.grey_stock_summary}|${v.knitting_orders}|${v.textile_close_pmc}`,
        u: user.uid,
        f: filters,
        p: payload.page,
        ps: pageSize,
        t: payload.totalFilteredOrders,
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
      error: err instanceof Error ? err.message : 'Unable to load Grey Fabric Stock.',
    });
  }
});

inventoryRouter.get('/inventory/grey-fabric/export', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'grey_stock_summary')) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  try {
    const scope = req.query.scope === 'all' ? 'all' : 'filtered';
    const filters = parseFabricFilters(req.query);
    const { groups: allOrders } = await getCachedGreyFabric(user, false);
    const orders =
      scope === 'all'
        ? computeGreyFabricFaceted(allOrders, {
            ...parseFabricFilters({}),
            sortField: filters.sortField,
            sortDir: filters.sortDir,
          }).filteredOrders
        : computeGreyFabricFaceted(allOrders, filters).filteredOrders;

    const exportRows: Array<Record<string, string | number>> = [];
    for (const o of orders) {
      for (const it of o.items) {
        exportRows.push({
          'Order Number': sanitizeExcelText(o.orderNo),
          Status: sanitizeExcelText(o.status),
          'Completion Date': o.completionDate || '',
          'Buyer Name': sanitizeExcelText(o.buyerName),
          Colour: sanitizeExcelText(it.colour),
          'Fabric Type': sanitizeExcelText(it.fabType),
          'Fabric Style': sanitizeExcelText(it.fabStyle),
          'Total Received (Kg)': roundIntKg(it.netReceivedQty),
          'Total Issued (Kg)': roundIntKg(it.netIssuedQty),
          'Total Stock (Kg)': roundIntKg(it.stockQty),
          'Order Net Received (Kg)': roundIntKg(o.totalNetReceived),
          'Order Net Issued (Kg)': roundIntKg(o.totalNetIssued),
          'Order Grey Stock (Kg)': roundIntKg(o.totalGreyStock),
          'Issued %': `${o.issuedPct}%`,
        });
      }
    }

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(exportRows, {
      header: [...GREY_FABRIC_EXPORT_HEADERS],
    });
    ws['!cols'] = [
      { wch: 18 },
      { wch: 15 },
      { wch: 14 },
      { wch: 22 },
      { wch: 18 },
      { wch: 22 },
      { wch: 18 },
      { wch: 16 },
      { wch: 15 },
      { wch: 15 },
      { wch: 18 },
      { wch: 17 },
      { wch: 17 },
      { wch: 10 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, 'Grey Fabric Stock');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="grey-fabric-stock-${scope}-${stamp}.xlsx"`
    );
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed.' });
  }
});

inventoryRouter.post(
  '/inventory/grey-fabric/import',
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
    if (rawRows.length > 50_000) {
      res.status(400).json({ error: 'Maximum 50,000 rows per import.' });
      return;
    }

    const safeCols = new Set(
      await supabaseManager.discoverExistingColumns('grey_stock_summary', [
        'code',
        'order_no',
        'buyer_name',
        'owner_unit',
        'fab_type',
        'colour',
        'color',
        'fab_style',
        'status',
        'completion_date',
        'net_received_qty',
        'net_issued_qty',
        'stock_qty',
        'double_count',
        'custom_fields',
        'updated_at',
      ])
    );

    if (!safeCols.has('order_no')) {
      res.status(500).json({ error: 'Table schema check failed: order_no column not found.' });
      return;
    }

    const hasIdCol = (
      await supabaseManager.discoverExistingColumns('grey_stock_summary', ['id'])
    ).includes('id');

    const mappedRows: Array<Record<string, unknown>> = [];
    for (const r of rawRows) {
      const orderNo = cleanText(r.order_no);
      if (!orderNo) continue;
      const netRcv = roundIntKg(parseStockNumber(r.net_received_qty));
      const netIss = roundIntKg(parseStockNumber(r.net_issued_qty));
      const stockQty = hasNumericValue(r.stock_qty)
        ? roundIntKg(parseStockNumber(r.stock_qty))
        : Math.max(0, netRcv - netIss);
      const full: Record<string, unknown> = {
        code: cleanText(r.code) || null,
        order_no: orderNo,
        buyer_name: cleanText(r.buyer_name) || null,
        owner_unit: cleanText(r.owner_unit) || null,
        fab_type: cleanText(r.fab_type) || '—',
        colour: cleanText(r.colour) || '—',
        color: cleanText(r.colour) || '—',
        fab_style: cleanText(r.fab_style) || '—',
        status: cleanText(r.status) || null,
        completion_date: cleanText(r.completion_date) || null,
        net_received_qty: netRcv,
        net_issued_qty: netIss,
        stock_qty: stockQty,
        double_count: cleanText(r.double_count) || null,
        custom_fields:
          r.custom_fields && typeof r.custom_fields === 'object' && !Array.isArray(r.custom_fields)
            ? r.custom_fields
            : undefined,
        updated_at: new Date().toISOString(),
      };
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(full)) {
        if (v !== undefined && safeCols.has(k)) out[k] = v;
      }
      mappedRows.push(out);
    }

    if (mappedRows.length === 0) {
      res.status(400).json({ error: 'No valid Grey Fabric Stock rows found to import.' });
      return;
    }

    try {
      let inserted = 0;
      let updated = 0;
      const inserter = await createAutoIdInserter(client, 'grey_stock_summary');
      const oldIds: string[] = [];

      const fabricMergeKey = (r: Record<string, unknown>) =>
        [
          cleanText(r.order_no).toLowerCase(),
          cleanText(r.colour ?? r.color).toLowerCase(),
          cleanText(r.fab_type).toLowerCase(),
          cleanText(r.fab_style).toLowerCase(),
        ].join('|');

      if (mode === 'replace' && hasIdCol) {
        // Collect existing IDs first so replace mode only deletes them AFTER new rows insert cleanly
        const existing = await fetchAllTableRows(client, 'grey_stock_summary', ['id']);
        for (const row of existing) {
          if (row.id !== undefined && row.id !== null) oldIds.push(String(row.id));
        }

        const CHUNK = 200;
        for (let i = 0; i < mappedRows.length; i += CHUNK) {
          const chunk = mappedRows.slice(i, i + CHUNK);
          const { error } = await inserter.insertBatch(chunk);
          if (error) {
            throw new Error(
              `Grey Fabric insert failed at batch ${Math.floor(i / CHUNK) + 1} (inserted ${inserted}/${mappedRows.length}): ${error.message}`
            );
          }
          inserted += chunk.length;
        }

        if (oldIds.length > 0) {
          const DEL_CHUNK = 100;
          for (let i = 0; i < oldIds.length; i += DEL_CHUNK) {
            const delSlice = oldIds.slice(i, i + DEL_CHUNK);
            const { error: delErr } = await client
              .from('grey_stock_summary')
              .delete()
              .in('id', delSlice);
            if (delErr) {
              throw new Error(`Inserted new rows, but failed clearing old rows: ${delErr.message}`);
            }
          }
        }
      } else if (mode === 'merge' && hasIdCol) {
        // Queue-backed upsert: preserves legitimate repeated fabric spec lines while updating existing matches
        const keyCols = ['id', 'order_no', 'fab_type', 'fab_style'];
        if (safeCols.has('colour')) keyCols.push('colour');
        else if (safeCols.has('color')) keyCols.push('color');

        const existing = await fetchAllTableRows(client, 'grey_stock_summary', keyCols);
        const existingQueues = new Map<string, string[]>();
        for (const row of existing) {
          if (row.id === undefined || row.id === null) continue;
          const k = fabricMergeKey(row);
          if (!k) continue;
          const list = existingQueues.get(k);
          if (list) list.push(String(row.id));
          else existingQueues.set(k, [String(row.id)]);
        }

        const toUpdate: Array<{ id: string; payload: Record<string, unknown> }> = [];
        const toInsert: Array<Record<string, unknown>> = [];
        for (const row of mappedRows) {
          const k = fabricMergeKey(row);
          const queue = existingQueues.get(k);
          const matchId = queue && queue.length > 0 ? queue.shift() : undefined;
          if (matchId) {
            toUpdate.push({ id: matchId, payload: row });
          } else {
            toInsert.push(row);
          }
        }

        const UPD_BATCH = 10;
        for (let i = 0; i < toUpdate.length; i += UPD_BATCH) {
          const batch = toUpdate.slice(i, i + UPD_BATCH);
          const results = await Promise.all(
            batch.map((u) => client.from('grey_stock_summary').update(u.payload).eq('id', u.id))
          );
          for (const r of results) {
            if (r.error) {
              throw new Error(`Grey Fabric merge update failed: ${r.error.message}`);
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
              `Grey Fabric merge insert failed at batch ${Math.floor(i / CHUNK) + 1} (inserted ${inserted}/${toInsert.length}): ${error.message}`
            );
          }
          inserted += chunk.length;
        }
      } else {
        const CHUNK = 200;
        for (let i = 0; i < mappedRows.length; i += CHUNK) {
          const chunk = mappedRows.slice(i, i + CHUNK);
          const { error } = await inserter.insertBatch(chunk);
          if (error) {
            throw new Error(
              `Grey Fabric insert failed at batch ${Math.floor(i / CHUNK) + 1} (inserted ${inserted}/${mappedRows.length}): ${error.message}`
            );
          }
          inserted += chunk.length;
        }
      }

      supabaseManager.bumpTableVersion('grey_stock_summary');
      fabricCache.clear();
      await writeAuditLog({
        actorUid: user.uid,
        action: `grey_stock_summary.import_${mode}`,
        entity: 'grey_stock_summary',
        details: { inserted, updated, mode, replacedCount: oldIds.length },
      });

      res.json({ inserted, updated, replaced: oldIds.length, mode });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Grey Fabric Stock import failed.',
      });
    }
  }
);

// ============================================================================
// VIEW B — GREY YARN STOCK ROUTES
// ============================================================================

inventoryRouter.get('/inventory/grey-yarn', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'grey_yarn_stock')) {
    res.status(403).json({ error: 'You do not have permission to view Grey Yarn Stock.' });
    return;
  }

  try {
    const force = req.query.forceRefresh === '1';
    const filters = parseYarnFilters(req.query);
    const rawPageSize = Number(req.query.pageSize ?? 50);
    const pageSize = rawPageSize === 0 ? 0 : Math.min(250, Math.max(10, Math.floor(rawPageSize || 50)));
    const page = Math.max(1, Math.floor(Number(req.query.page ?? 1) || 1));

    const { groups: allOrders, syncedAt } = await getCachedGreyYarn(user, force);
    const result = computeGreyYarnFaceted(allOrders, filters);
    const canUploadExcel = await checkAdminWritePermission(user);

    const sliced =
      pageSize === 0
        ? result.filteredOrders
        : result.filteredOrders.slice((page - 1) * pageSize, page * pageSize);

    const payload: GreyYarnPayload = {
      generatedAt: new Date().toISOString(),
      lastSyncedAt: syncedAt,
      totalOrdersAll: result.kpisOverall.totalOrders,
      totalItemsAll: result.kpisOverall.totalItems,
      totalFilteredOrders: result.kpisFiltered.totalOrders,
      totalFilteredItems: result.kpisFiltered.totalItems,
      page: pageSize === 0 ? 1 : page,
      pageSize,
      kpisOverall: result.kpisOverall,
      kpisFiltered: result.kpisFiltered,
      facets: result.facets,
      permissions: {
        canUploadExcel,
        canMutate: user.role !== 'viewer',
        isAdmin: user.role === 'admin',
      },
      orders: sliced,
    };

    if (!force) {
      const v = supabaseManager.getVersions();
      const etag = createEtag({
        v: `${v.grey_yarn_stock}|${v.knitting_orders}|${v.textile_close_pmc}`,
        u: user.uid,
        f: filters,
        p: payload.page,
        ps: pageSize,
        t: payload.totalFilteredOrders,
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
      error: err instanceof Error ? err.message : 'Unable to load Grey Yarn Stock.',
    });
  }
});

inventoryRouter.get('/inventory/grey-yarn/template', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'grey_yarn_stock')) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  const sampleRow = [
    {
      'Completion Date': '25-Dec-2026',
      Buyer: 'Example Buyer',
      Status: 'Running',
      'Allocated Order WA': 'EKL-27001',
      'Physical Count': '30/1 Combed',
      'Physical Lot': 'LOT-A102',
      Spinner: 'Example Spinning Mills',
      'Booking QTY': 1200,
      'Yarn Required': 1200,
      'Net Received': 1000,
      'Total Issued': 850,
      'Excess Issued': 0,
      'Total Stock QTY': 150,
      'Issue Balance': 350,
    },
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sampleRow, { header: [...GREY_YARN_TEMPLATE_HEADERS] });
  ws['!cols'] = GREY_YARN_TEMPLATE_HEADERS.map((h) => ({ wch: Math.max(14, h.length + 4) }));
  XLSX.utils.book_append_sheet(wb, ws, 'Grey Yarn Stock');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="grey-yarn-stock-upload-template.xlsx"'
  );
  res.send(buf);
});

inventoryRouter.get('/inventory/grey-yarn/export', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'grey_yarn_stock')) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  try {
    const scope = req.query.scope === 'all' ? 'all' : 'filtered';
    const filters = parseYarnFilters(req.query);
    const { groups: allOrders } = await getCachedGreyYarn(user, false);
    const computed =
      scope === 'all'
        ? computeGreyYarnFaceted(allOrders, {
            ...parseYarnFilters({}),
            sortField: filters.sortField,
            sortDir: filters.sortDir,
          })
        : computeGreyYarnFaceted(allOrders, filters);

    const k = computed.kpisFiltered;
    const round2 = (n: number) => Math.round(n * 100) / 100;

    // Sheet 1 — Grey Yarn Stock (14 exact columns + GRAND TOTAL)
    const detailRows: Array<Record<string, string | number>> = [];
    for (const o of computed.filteredOrders) {
      for (const it of o.items) {
        detailRows.push({
          'Completion Date': it.completionDate || o.completionDate || '',
          Buyer: sanitizeExcelText(it.buyerName || o.buyerName),
          Status: sanitizeExcelText(it.status || o.status),
          'Allocated Order WA': sanitizeExcelText(o.orderNo),
          'Physical Count': sanitizeExcelText(it.physicalYarnCount),
          'Physical Lot': sanitizeExcelText(it.physicalYarnLot),
          Spinner: sanitizeExcelText(it.spinner),
          'Booking QTY': round2(it.bookingQty),
          'Yarn Required': round2(it.yarnRequired),
          'Net Received': round2(it.totalReceived),
          'Total Issued': round2(it.totalIssued),
          'Excess Issued': round2(it.excessIssued),
          'Total Stock QTY': round2(it.totalStockQty),
          'Issue Balance': round2(it.issuedBalance),
        });
      }
    }
    detailRows.push({
      'Completion Date': '',
      Buyer: '',
      Status: '',
      'Allocated Order WA': 'GRAND TOTAL',
      'Physical Count': '',
      'Physical Lot': '',
      Spinner: '',
      'Booking QTY': round2(k.totalBookingQty),
      'Yarn Required': round2(k.totalYarnRequired),
      'Net Received': round2(k.totalNetReceived),
      'Total Issued': round2(k.totalNetIssued),
      'Excess Issued': round2(k.totalExcessIssued),
      'Total Stock QTY': round2(k.totalStockQty),
      'Issue Balance': round2(k.totalIssuedBalance),
    });

    // Sheet 2 — Order Summary (1st Layer) (11 exact columns + GRAND TOTAL)
    const summaryRows: Array<Record<string, string | number>> = computed.filteredOrders.map((o) => ({
      'Allocated Order WA': sanitizeExcelText(o.orderNo),
      Status: sanitizeExcelText(o.status),
      'Completion Date': o.completionDate || '',
      Buyer: sanitizeExcelText(o.buyerName),
      'Booking QTY': round2(o.totalBookingQty),
      'Yarn Required': round2(o.totalYarnRequired),
      'Net Received': round2(o.totalNetReceived),
      'Total Issued': round2(o.totalNetIssued),
      'Excess Issued': round2(o.totalExcessIssued),
      'Total Stock QTY': round2(o.totalStockQty),
      'Issue Balance': round2(o.totalIssuedBalance),
    }));
    summaryRows.push({
      'Allocated Order WA': 'GRAND TOTAL',
      Status: '',
      'Completion Date': '',
      Buyer: '',
      'Booking QTY': round2(k.totalBookingQty),
      'Yarn Required': round2(k.totalYarnRequired),
      'Net Received': round2(k.totalNetReceived),
      'Total Issued': round2(k.totalNetIssued),
      'Excess Issued': round2(k.totalExcessIssued),
      'Total Stock QTY': round2(k.totalStockQty),
      'Issue Balance': round2(k.totalIssuedBalance),
    });

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(detailRows, {
      header: [...GREY_YARN_TEMPLATE_HEADERS],
    });
    ws1['!cols'] = GREY_YARN_TEMPLATE_HEADERS.map((h) => ({ wch: Math.max(14, h.length + 4) }));
    const ws2 = XLSX.utils.json_to_sheet(summaryRows, {
      header: [...GREY_YARN_SUMMARY_EXPORT_HEADERS],
    });
    ws2['!cols'] = GREY_YARN_SUMMARY_EXPORT_HEADERS.map((h) => ({
      wch: Math.max(14, h.length + 4),
    }));

    XLSX.utils.book_append_sheet(wb, ws1, 'Grey Yarn Stock');
    XLSX.utils.book_append_sheet(wb, ws2, 'Order Summary (1st Layer)');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="grey-yarn-stock-${scope}-${stamp}.xlsx"`
    );
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed.' });
  }
});

inventoryRouter.post(
  '/inventory/grey-yarn/import',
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
    if (rawRows.length > 50_000) {
      res.status(400).json({ error: 'Maximum 50,000 rows per import.' });
      return;
    }

    const safeCols = new Set(
      await supabaseManager.discoverExistingColumns('grey_yarn_stock', [
        'completion_date',
        'buyer_name',
        'status',
        'order_no',
        'physical_yarn_count',
        'physical_yarn_lot',
        'spinner',
        'booking_qty',
        'yarn_required',
        'total_received',
        'total_issued',
        'excess_issued',
        'total_stock_qty',
        'issued_balance',
        'updated_at',
      ])
    );

    if (!safeCols.has('order_no')) {
      res.status(500).json({ error: 'Table schema check failed: order_no column not found.' });
      return;
    }

    const hasIdCol = (
      await supabaseManager.discoverExistingColumns('grey_yarn_stock', ['id'])
    ).includes('id');

    const mappedRows: Array<Record<string, unknown>> = [];
    for (const r of rawRows) {
      const orderNo = cleanText(r.order_no);
      if (!orderNo) continue;

      const bookingQty = parseStockNumber(r.booking_qty);
      const totalReceived = parseStockNumber(r.total_received);
      const totalIssued = parseStockNumber(r.total_issued);
      const yarnRequired = hasNumericValue(r.yarn_required)
        ? parseStockNumber(r.yarn_required)
        : bookingQty || 0;
      const excessIssued = hasNumericValue(r.excess_issued)
        ? parseStockNumber(r.excess_issued)
        : totalIssued > yarnRequired && yarnRequired > 0
        ? totalIssued - yarnRequired
        : 0;
      const totalStockQty = hasNumericValue(r.total_stock_qty)
        ? parseStockNumber(r.total_stock_qty)
        : Math.max(0, totalReceived - totalIssued);
      const issuedBalance = hasNumericValue(r.issued_balance)
        ? parseStockNumber(r.issued_balance)
        : Math.max(0, yarnRequired - totalIssued);

      const full: Record<string, unknown> = {
        completion_date: cleanText(r.completion_date) || null,
        buyer_name: cleanText(r.buyer_name) || null,
        status: cleanText(r.status) || null,
        order_no: orderNo,
        physical_yarn_count: cleanText(r.physical_yarn_count) || '—',
        physical_yarn_lot: cleanText(r.physical_yarn_lot) || '—',
        spinner: cleanText(r.spinner) || '—',
        booking_qty: bookingQty,
        yarn_required: yarnRequired,
        total_received: totalReceived,
        total_issued: totalIssued,
        excess_issued: excessIssued,
        total_stock_qty: totalStockQty,
        issued_balance: issuedBalance,
        updated_at: new Date().toISOString(),
      };
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(full)) {
        if (safeCols.has(k)) out[k] = v;
      }
      mappedRows.push(out);
    }

    if (mappedRows.length === 0) {
      res.status(400).json({ error: 'No valid Grey Yarn Stock rows found to import.' });
      return;
    }

    try {
      let inserted = 0;
      let updated = 0;
      const inserter = await createAutoIdInserter(client, 'grey_yarn_stock');
      const oldIds: string[] = [];

      const yarnMergeKey = (r: Record<string, unknown>) =>
        [
          cleanText(r.order_no).toLowerCase(),
          cleanText(r.physical_yarn_count).toLowerCase(),
          cleanText(r.physical_yarn_lot).toLowerCase(),
          cleanText(r.spinner).toLowerCase(),
        ].join('|');

      if (mode === 'replace' && hasIdCol) {
        const existing = await fetchAllTableRows(client, 'grey_yarn_stock', ['id']);
        for (const row of existing) {
          if (row.id !== undefined && row.id !== null) oldIds.push(String(row.id));
        }

        const CHUNK = 200;
        for (let i = 0; i < mappedRows.length; i += CHUNK) {
          const chunk = mappedRows.slice(i, i + CHUNK);
          const { error } = await inserter.insertBatch(chunk);
          if (error) {
            throw new Error(
              `Grey Yarn insert failed at batch ${Math.floor(i / CHUNK) + 1} (inserted ${inserted}/${mappedRows.length}): ${error.message}`
            );
          }
          inserted += chunk.length;
        }

        if (oldIds.length > 0) {
          const DEL_CHUNK = 100;
          for (let i = 0; i < oldIds.length; i += DEL_CHUNK) {
            const delSlice = oldIds.slice(i, i + DEL_CHUNK);
            const { error: delErr } = await client
              .from('grey_yarn_stock')
              .delete()
              .in('id', delSlice);
            if (delErr) {
              throw new Error(`Inserted new rows, but failed clearing old rows: ${delErr.message}`);
            }
          }
        }
      } else if (mode === 'merge' && hasIdCol) {
        const keyCols = ['id', 'order_no'];
        if (safeCols.has('physical_yarn_count')) keyCols.push('physical_yarn_count');
        if (safeCols.has('physical_yarn_lot')) keyCols.push('physical_yarn_lot');
        if (safeCols.has('spinner')) keyCols.push('spinner');

        const existing = await fetchAllTableRows(client, 'grey_yarn_stock', keyCols);
        const existingQueues = new Map<string, string[]>();
        for (const row of existing) {
          if (row.id === undefined || row.id === null) continue;
          const k = yarnMergeKey(row);
          if (!k) continue;
          const list = existingQueues.get(k);
          if (list) list.push(String(row.id));
          else existingQueues.set(k, [String(row.id)]);
        }

        const toUpdate: Array<{ id: string; payload: Record<string, unknown> }> = [];
        const toInsert: Array<Record<string, unknown>> = [];
        for (const row of mappedRows) {
          const k = yarnMergeKey(row);
          const queue = existingQueues.get(k);
          const matchId = queue && queue.length > 0 ? queue.shift() : undefined;
          if (matchId) {
            toUpdate.push({ id: matchId, payload: row });
          } else {
            toInsert.push(row);
          }
        }

        const UPD_BATCH = 10;
        for (let i = 0; i < toUpdate.length; i += UPD_BATCH) {
          const batch = toUpdate.slice(i, i + UPD_BATCH);
          const results = await Promise.all(
            batch.map((u) => client.from('grey_yarn_stock').update(u.payload).eq('id', u.id))
          );
          for (const r of results) {
            if (r.error) {
              throw new Error(`Grey Yarn merge update failed: ${r.error.message}`);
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
              `Grey Yarn merge insert failed at batch ${Math.floor(i / CHUNK) + 1} (inserted ${inserted}/${toInsert.length}): ${error.message}`
            );
          }
          inserted += chunk.length;
        }
      } else {
        const CHUNK = 200;
        for (let i = 0; i < mappedRows.length; i += CHUNK) {
          const chunk = mappedRows.slice(i, i + CHUNK);
          const { error } = await inserter.insertBatch(chunk);
          if (error) {
            throw new Error(
              `Grey Yarn insert failed at batch ${Math.floor(i / CHUNK) + 1} (inserted ${inserted}/${mappedRows.length}): ${error.message}`
            );
          }
          inserted += chunk.length;
        }
      }

      supabaseManager.bumpTableVersion('grey_yarn_stock');
      yarnCache.clear();
      await writeAuditLog({
        actorUid: user.uid,
        action: `grey_yarn_stock.import_${mode}`,
        entity: 'grey_yarn_stock',
        details: { inserted, updated, mode, replacedCount: oldIds.length },
      });

      res.json({ inserted, updated, replaced: oldIds.length, mode });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Grey Yarn Stock import failed.',
      });
    }
  }
);
