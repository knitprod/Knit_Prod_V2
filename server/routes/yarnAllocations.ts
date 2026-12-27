import { Router, type NextFunction, type Request, type Response } from 'express';
import * as XLSX from 'xlsx';
import {
  YARN_ALLOC_EXPORT_HEADERS,
  YARN_ALLOC_SUMMARY_EXPORT_HEADERS,
  buildTeamLeaderIndex,
  buildYarnAllocMergeKey,
  buildYarnAllocationGroups,
  cleanText,
  computeLineBalance,
  computeYarnAllocationFaceted,
  parseAllocNumber,
  roundQty,
  type TeamLeaderCrossIndex,
  type TeamLeaderSourceRow,
  type YarnAllocSortDir,
  type YarnAllocSortField,
  type YarnAllocationFilters,
  type YarnAllocationOrderGroup,
  type YarnAllocationPayload,
} from '../../shared/yarnAllocationEngine.ts';
import type { SessionUser } from '../../shared/types.ts';
import { expandBuyerScope, hasTabAccess, requireAuth } from '../authMiddleware.ts';
import { createTableAutoIdInserter } from '../autoIdInserter.ts';
import { createEtag, sanitizeCsvFilterValue } from '../security.ts';
import { supabaseManager, writeAuditLog } from '../supabaseManager.ts';

export const yarnAllocationsRouter = Router();

interface CacheEntry<T> {
  version: string;
  syncedAt: string;
  expiresAt: number;
  data: T;
}

const CACHE_TTL_MS = 60 * 1000;
const tlCache = new Map<string, CacheEntry<TeamLeaderCrossIndex>>();
const allocCache = new Map<string, CacheEntry<YarnAllocationOrderGroup[]>>();

const CANDIDATE_DB_COLS = [
  'id',
  'actual_requisition_date',
  'actual_yarn_requisition_date',
  'buyer',
  'buyer_name',
  'order_number',
  'order_no',
  'fabrics_type',
  'fab_type',
  'fabric_shade',
  'color',
  'colour',
  'fabric_gsm',
  'gsm',
  'yarn_required',
  'lot_ref',
  'allocated_yarn',
  'lot_no',
  'lot_number',
  'spinners_name',
  'spinner',
  'allocation_status',
  'yarn_stock_status',
  'yarn_delivery_status',
  'proposed_allocation_date',
  'allocation_date_range',
  'allocation_start_date_to_end_date',
  'allocation_no',
  'yarn_rq_qty',
  'allocated_qty',
  'balance',
  'remarks',
  'custom_fields',
  'updated_at',
] as const;

function sanitizeExcelText(val: unknown): string {
  const s = String(val ?? '');
  if (!s) return '';
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`;
  return s;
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
    if (
      perm === 'read only' ||
      perm === 'readonly' ||
      perm === 'view only' ||
      perm === 'view' ||
      perm === 'none'
    ) {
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
    res.status(403).json({
      error: 'Only Admin / Super Admin with Write permission can upload Excel.',
    });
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
  table: 'yarn_allocations' | 'knitting_orders' | 'textile_close_pmc',
  selectCols: string[],
  opts?: {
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

async function getTeamLeaderIndex(forceRefresh = false): Promise<TeamLeaderCrossIndex> {
  const versions = supabaseManager.getVersions();
  const version = `${versions.knitting_orders}|${versions.textile_close_pmc}`;
  const cacheKey = `${supabaseManager.getActiveSlot()}:tl`;

  if (!forceRefresh) {
    const hit = tlCache.get(cacheKey);
    if (hit && hit.version === version && hit.expiresAt > Date.now()) return hit.data;
  }

  const client = supabaseManager.getClient();
  if (!client) return buildTeamLeaderIndex([], []);

  const [runCols, pmcCols] = await Promise.all([
    supabaseManager.discoverExistingColumns('knitting_orders', [
      'id',
      'order_no',
      'buyer_name',
      'team_leader',
    ]),
    supabaseManager.discoverExistingColumns('textile_close_pmc', [
      'id',
      'order_no',
      'buyer_name',
      'team_leader',
    ]),
  ]);

  const [runRows, pmcRows] = await Promise.all([
    fetchAllTableRows(client, 'knitting_orders', runCols).catch(() => []),
    fetchAllTableRows(client, 'textile_close_pmc', pmcCols).catch(() => []),
  ]);

  const index = buildTeamLeaderIndex(
    runRows as TeamLeaderSourceRow[],
    pmcRows as TeamLeaderSourceRow[]
  );
  tlCache.set(cacheKey, {
    version,
    syncedAt: new Date().toISOString(),
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: index,
  });
  return index;
}

async function getCachedYarnAllocations(user: SessionUser, forceRefresh = false) {
  const isAdmin = user.role === 'admin';
  const buyerScope = isAdmin ? null : expandBuyerScope(user.assignedBuyers);
  const scopeKey = buyerScope ? [...buyerScope].sort().join('|') : 'ALL';
  const versions = supabaseManager.getVersions();
  const version = `${versions.yarn_allocations}|${versions.knitting_orders}|${versions.textile_close_pmc}`;
  const cacheKey = `${supabaseManager.getActiveSlot()}:yarn_alloc:${scopeKey}`;

  if (!forceRefresh) {
    const hit = allocCache.get(cacheKey);
    if (hit && hit.version === version && hit.expiresAt > Date.now()) {
      return { groups: hit.data, syncedAt: hit.syncedAt };
    }
  }

  const client = supabaseManager.getClient();
  const syncedAt = new Date().toISOString();
  if (!client) return { groups: [], syncedAt };

  const [tlIndex, safeCols] = await Promise.all([
    getTeamLeaderIndex(forceRefresh),
    supabaseManager.discoverExistingColumns('yarn_allocations', [...CANDIDATE_DB_COLS]),
  ]);

  const buyerCol = safeCols.includes('buyer')
    ? 'buyer'
    : safeCols.includes('buyer_name')
    ? 'buyer_name'
    : undefined;

  const rawRows = await fetchAllTableRows(client, 'yarn_allocations', safeCols, {
    buyerScope,
    buyerCol,
  });

  const groups = buildYarnAllocationGroups(rawRows, tlIndex);
  allocCache.set(cacheKey, {
    version,
    syncedAt,
    expiresAt: Date.now() + CACHE_TTL_MS,
    data: groups,
  });
  return { groups, syncedAt };
}

function parseFilters(query: Request['query']): YarnAllocationFilters {
  const rawSort = String(query.sortField ?? 'orderNumber');
  const sortField: YarnAllocSortField =
    rawSort === 'orderNumber' ||
    rawSort === 'buyerName' ||
    rawSort === 'teamLeaderName' ||
    rawSort === 'actualRequisitionDate' ||
    rawSort === 'yarnRqQty' ||
    rawSort === 'allocatedQty' ||
    rawSort === 'balance'
      ? rawSort
      : 'orderNumber';

  const sortDir: YarnAllocSortDir = query.sortDir === 'asc' ? 'asc' : 'desc';

  return {
    search: typeof query.search === 'string' ? sanitizeCsvFilterValue(query.search) : '',
    orderNumber: typeof query.orderNumber === 'string' ? query.orderNumber.trim() : '',
    buyer: typeof query.buyer === 'string' ? query.buyer.trim() : '',
    fabricsType: typeof query.fabricsType === 'string' ? query.fabricsType.trim() : '',
    spinnersName: typeof query.spinnersName === 'string' ? query.spinnersName.trim() : '',
    allocationStatus:
      typeof query.allocationStatus === 'string' ? query.allocationStatus.trim() : '',
    sortField,
    sortDir,
  };
}

// ============================================================================
// GET /api/yarn-allocations
// ============================================================================
yarnAllocationsRouter.get('/yarn-allocations', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'yarn_allocations')) {
    res.status(403).json({ error: 'You do not have permission to view Yarn Allocation.' });
    return;
  }

  try {
    const force = req.query.forceRefresh === '1';
    const filters = parseFilters(req.query);
    const rawPageSize = Number(req.query.pageSize ?? 50);
    const pageSize =
      rawPageSize === 0 ? 0 : Math.min(250, Math.max(10, Math.floor(rawPageSize || 50)));
    const page = Math.max(1, Math.floor(Number(req.query.page ?? 1) || 1));

    const { groups: allOrders, syncedAt } = await getCachedYarnAllocations(user, force);
    const result = computeYarnAllocationFaceted(allOrders, filters);
    const canUploadExcel = await checkAdminWritePermission(user);

    const sliced =
      pageSize === 0
        ? result.filteredOrders
        : result.filteredOrders.slice((page - 1) * pageSize, page * pageSize);

    const payload: YarnAllocationPayload = {
      generatedAt: new Date().toISOString(),
      lastSyncedAt: syncedAt,
      totalOrdersAll: result.kpisOverall.totalOrders,
      totalLinesAll: result.kpisOverall.totalLines,
      totalFilteredOrders: result.kpisFiltered.totalOrders,
      totalFilteredLines: result.kpisFiltered.totalLines,
      page: pageSize === 0 ? 1 : page,
      pageSize,
      kpisOverall: result.kpisOverall,
      kpisFiltered: result.kpisFiltered,
      facets: result.facets,
      matchedLayer2OrderNumbers: result.matchedLayer2OrderNumbers,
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
        v: `${v.yarn_allocations}|${v.knitting_orders}|${v.textile_close_pmc}`,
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
      error: err instanceof Error ? err.message : 'Unable to load Yarn Allocation.',
    });
  }
});

// ============================================================================
// GET /api/yarn-allocations/export
// ============================================================================
yarnAllocationsRouter.get('/yarn-allocations/export', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'yarn_allocations')) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  try {
    const scope = req.query.scope === 'all' ? 'all' : 'filtered';
    const filters = parseFilters(req.query);
    const { groups: allOrders } = await getCachedYarnAllocations(user, false);
    const computed =
      scope === 'all'
        ? computeYarnAllocationFaceted(allOrders, {
            ...parseFilters({}),
            sortField: filters.sortField,
            sortDir: filters.sortDir,
          })
        : computeYarnAllocationFaceted(allOrders, filters);

    // Sheet 1 — Exact 21-column schema ('-' when Balance === 0)
    const detailRows: Array<Record<string, string | number>> = [];
    for (const o of computed.filteredOrders) {
      for (const it of o.items) {
        detailRows.push({
          'Actual Yarn Requisition date': it.actualRequisitionDate === '—' ? '' : it.actualRequisitionDate,
          Buyer: sanitizeExcelText(it.buyerName === '—' ? o.buyerName : it.buyerName),
          'Order Number': sanitizeExcelText(it.orderNumber),
          'Fabrics Type': sanitizeExcelText(it.fabricsType === '—' ? '' : it.fabricsType),
          'Fabric Shade': sanitizeExcelText(it.fabricShade === '—' ? '' : it.fabricShade),
          'Fabric GSM': sanitizeExcelText(it.fabricGsm === '—' ? '' : it.fabricGsm),
          'Yarn Required': sanitizeExcelText(it.yarnRequired === '—' ? '' : it.yarnRequired),
          'Lot Ref': sanitizeExcelText(it.lotRef === '—' ? '' : it.lotRef),
          'Allocated Yarn': sanitizeExcelText(it.allocatedYarn === '—' ? '' : it.allocatedYarn),
          'Lot #': sanitizeExcelText(it.lotNo === '—' ? '' : it.lotNo),
          "Spinner's Name": sanitizeExcelText(it.spinnersName === '—' ? '' : it.spinnersName),
          'Allocation Status': sanitizeExcelText(it.allocationStatus === '—' ? '' : it.allocationStatus),
          'Yarn Stock Status': sanitizeExcelText(it.yarnStockStatus === '—' ? '' : it.yarnStockStatus),
          'Yarn Delivery Status': sanitizeExcelText(it.yarnDeliveryStatus === '—' ? '' : it.yarnDeliveryStatus),
          'Proposed Allocation Date': it.proposedAllocationDate === '—' ? '' : it.proposedAllocationDate,
          'Allocation Sart Date to End Date': sanitizeExcelText(it.allocationDateRange === '—' ? '' : it.allocationDateRange),
          'Allocation No': sanitizeExcelText(it.allocationNo === '—' ? '' : it.allocationNo),
          'Yarn Rq Qty': roundQty(it.yarnRqQty),
          'Allocated Qty': roundQty(it.allocatedQty),
          Balance: it.balance === 0 ? '-' : roundQty(it.balance),
          Remarks: sanitizeExcelText(it.remarks),
        });
      }
    }

    // Sheet 2 — 1st Layer Order Summary (including Team Leader Name)
    const summaryRows: Array<Record<string, string | number>> = computed.filteredOrders.map((o) => ({
      'Order Number': sanitizeExcelText(o.orderNumber),
      'Buyer Name': sanitizeExcelText(o.buyerName),
      'Team Leader Name': sanitizeExcelText(o.teamLeaderName),
      'Actual Yarn Requisition Date': o.actualRequisitionDate === '—' ? '' : o.actualRequisitionDate,
      'Line Items': o.lineCount,
      'Yarn Required QTY': roundQty(o.totalYarnRqQty),
      'Allocation QTY': roundQty(o.totalAllocatedQty),
      Balance: o.totalBalance === 0 ? '-' : roundQty(o.totalBalance),
      'Allocation %': `${o.allocationPct}%`,
    }));

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.json_to_sheet(detailRows, {
      header: [...YARN_ALLOC_EXPORT_HEADERS],
    });
    ws1['!cols'] = YARN_ALLOC_EXPORT_HEADERS.map((h) => ({ wch: Math.max(14, h.length + 3) }));
    const ws2 = XLSX.utils.json_to_sheet(summaryRows, {
      header: [...YARN_ALLOC_SUMMARY_EXPORT_HEADERS],
    });
    ws2['!cols'] = YARN_ALLOC_SUMMARY_EXPORT_HEADERS.map((h) => ({ wch: Math.max(14, h.length + 4) }));

    XLSX.utils.book_append_sheet(wb, ws1, 'Yarn Allocation');
    XLSX.utils.book_append_sheet(wb, ws2, 'Order Summary');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="yarn-allocation-${scope}-${stamp}.xlsx"`
    );
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed.' });
  }
});

const ISO_TS_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;

function mapYarnAllocImportRows(
  rawRows: Array<Record<string, unknown>>,
  safeCols: Set<string>,
  hasCustomFields: boolean,
  updatedAtIso: string
): Array<{ key: string; orderNumber: string; payload: Record<string, unknown> }> {
  const mappedRows: Array<{ key: string; orderNumber: string; payload: Record<string, unknown> }> = [];
  for (const r of rawRows) {
    const orderNumber = cleanText(r.order_number ?? r.order_no);
    if (!orderNumber) continue;

    const fabricsType = cleanText(r.fabrics_type);
    const fabricShade = cleanText(r.fabric_shade ?? r.color);
    const fabricGsm = cleanText(r.fabric_gsm);
    const yarnRequired = cleanText(r.yarn_required);
    const lotRef = cleanText(r.lot_ref);
    const allocatedYarn = cleanText(r.allocated_yarn);
    const lotNo = cleanText(r.lot_no);
    const spinnersName = cleanText(r.spinners_name);
    const allocationStatus = cleanText(r.allocation_status);
    const yarnStockStatus = cleanText(r.yarn_stock_status);
    const yarnDeliveryStatus = cleanText(r.yarn_delivery_status);
    const proposedAllocationDate = cleanText(r.proposed_allocation_date);
    const allocationDateRange = cleanText(r.allocation_date_range);
    const allocationNo = cleanText(r.allocation_no);
    const remarks = cleanText(r.remarks);
    const reqDate = cleanText(r.actual_requisition_date) || null;
    const buyer = cleanText(r.buyer) || null;

    const rqQty = roundQty(parseAllocNumber(r.yarn_rq_qty));
    const alcQty = roundQty(parseAllocNumber(r.allocated_qty));
    const bal = computeLineBalance(rqQty, alcQty, r.balance);

    const full: Record<string, unknown> = {
      actual_requisition_date: reqDate,
      actual_yarn_requisition_date: reqDate,
      buyer,
      buyer_name: buyer,
      order_number: orderNumber,
      order_no: orderNumber,
      fabrics_type: fabricsType || null,
      fab_type: fabricsType || null,
      fabric_shade: fabricShade || null,
      color: fabricShade || null,
      colour: fabricShade || null,
      fabric_gsm: fabricGsm || null,
      gsm: fabricGsm || null,
      yarn_required: yarnRequired || null,
      lot_ref: lotRef || null,
      allocated_yarn: allocatedYarn || null,
      lot_no: lotNo || null,
      lot_number: lotNo || null,
      spinners_name: spinnersName || null,
      spinner: spinnersName || null,
      allocation_status: allocationStatus || null,
      yarn_stock_status: yarnStockStatus || null,
      yarn_delivery_status: yarnDeliveryStatus || null,
      proposed_allocation_date: proposedAllocationDate || null,
      allocation_date_range: allocationDateRange || null,
      allocation_start_date_to_end_date: allocationDateRange || null,
      allocation_no: allocationNo || null,
      yarn_rq_qty: rqQty,
      allocated_qty: alcQty,
      balance: bal,
      remarks: remarks || null,
      updated_at: updatedAtIso,
    };

    const payload: Record<string, unknown> = {};
    const overflow: Record<string, string> = {};
    for (const [k, v] of Object.entries(full)) {
      if (safeCols.has(k)) payload[k] = v;
    }

    // Preserve optional detail attributes inside custom_fields if column exists and dedicated column doesn't
    if (hasCustomFields) {
      if (!safeCols.has('fabric_shade') && !safeCols.has('color') && fabricShade) overflow.fabric_shade = fabricShade;
      if (!safeCols.has('yarn_required') && yarnRequired) overflow.yarn_required = yarnRequired;
      if (!safeCols.has('lot_ref') && lotRef) overflow.lot_ref = lotRef;
      if (!safeCols.has('allocated_yarn') && allocatedYarn) overflow.allocated_yarn = allocatedYarn;
      if (!safeCols.has('yarn_delivery_status') && yarnDeliveryStatus) overflow.yarn_delivery_status = yarnDeliveryStatus;
      if (!safeCols.has('proposed_allocation_date') && proposedAllocationDate) overflow.proposed_allocation_date = proposedAllocationDate;
      if (!safeCols.has('allocation_date_range') && !safeCols.has('allocation_start_date_to_end_date') && allocationDateRange) overflow.allocation_date_range = allocationDateRange;
      if (!safeCols.has('allocation_no') && allocationNo) overflow.allocation_no = allocationNo;
      if (!safeCols.has('remarks') && remarks) overflow.remarks = remarks;
      if (Object.keys(overflow).length > 0) payload.custom_fields = overflow;
    }

    const key = buildYarnAllocMergeKey({
      orderNumber,
      fabricsType,
      fabricShade,
      fabricGsm,
      allocatedYarn,
      lotNo,
      spinnersName,
    });

    mappedRows.push({ key, orderNumber, payload });
  }
  return mappedRows;
}

async function runYarnAllocMerge(
  client: NonNullable<ReturnType<typeof supabaseManager.getClient>>,
  inserter: Awaited<ReturnType<typeof createTableAutoIdInserter>>,
  mappedRows: Array<{ key: string; orderNumber: string; payload: Record<string, unknown> }>,
  safeCols: Set<string>,
  filterByOrderNumbers: boolean
): Promise<{ inserted: number; updated: number }> {
  const keyCols = ['id'].concat(
    Array.from(safeCols).filter((c) =>
      [
        'order_number',
        'order_no',
        'fabrics_type',
        'fab_type',
        'fabric_shade',
        'color',
        'colour',
        'fabric_gsm',
        'gsm',
        'allocated_yarn',
        'lot_no',
        'lot_number',
        'spinners_name',
        'spinner',
        'custom_fields',
      ].includes(c)
    )
  );

  let existing: Array<Record<string, unknown>> = [];
  if (filterByOrderNumbers) {
    const orderCol = safeCols.has('order_number') ? 'order_number' : 'order_no';
    const orderNos = Array.from(new Set(mappedRows.map((m) => m.orderNumber).filter(Boolean)));
    const SLICE = 100;
    for (let i = 0; i < orderNos.length; i += SLICE) {
      const slice = orderNos.slice(i, i + SLICE);
      const { data, error } = await client
        .from('yarn_allocations')
        .select(keyCols.join(', '))
        .in(orderCol, slice);
      if (error) throw new Error(`Yarn Allocation merge lookup failed: ${error.message}`);
      if (data) existing.push(...(data as unknown as Array<Record<string, unknown>>));
    }
  } else {
    existing = await fetchAllTableRows(client, 'yarn_allocations', keyCols);
  }

  const existingQueues = new Map<string, string[]>();
  for (const row of existing) {
    if (row.id === undefined || row.id === null) continue;
    const cf =
      row.custom_fields && typeof row.custom_fields === 'object' && !Array.isArray(row.custom_fields)
        ? (row.custom_fields as Record<string, unknown>)
        : {};
    const k = buildYarnAllocMergeKey({
      orderNumber: cleanText(row.order_number ?? row.order_no),
      fabricsType: cleanText(row.fabrics_type ?? row.fab_type),
      fabricShade: cleanText(row.fabric_shade ?? row.color ?? row.colour ?? cf.fabric_shade),
      fabricGsm: cleanText(row.fabric_gsm ?? row.gsm),
      allocatedYarn: cleanText(row.allocated_yarn ?? cf.allocated_yarn),
      lotNo: cleanText(row.lot_no ?? row.lot_number),
      spinnersName: cleanText(row.spinners_name ?? row.spinner),
    });
    if (!k) continue;
    const list = existingQueues.get(k);
    if (list) list.push(String(row.id));
    else existingQueues.set(k, [String(row.id)]);
  }

  const toUpdate: Array<{ id: string; payload: Record<string, unknown> }> = [];
  const toInsert: Array<Record<string, unknown>> = [];
  for (const item of mappedRows) {
    const queue = existingQueues.get(item.key);
    const matchId = queue && queue.length > 0 ? queue.shift() : undefined;
    if (matchId) toUpdate.push({ id: matchId, payload: item.payload });
    else toInsert.push(item.payload);
  }

  let updated = 0;
  let inserted = 0;
  const UPD_BATCH = 10;
  for (let i = 0; i < toUpdate.length; i += UPD_BATCH) {
    const batch = toUpdate.slice(i, i + UPD_BATCH);
    const results = await Promise.all(
      batch.map((u) => client.from('yarn_allocations').update(u.payload).eq('id', u.id))
    );
    for (const r of results) {
      if (r.error) throw new Error(`Yarn Allocation merge update failed: ${r.error.message}`);
      updated++;
    }
  }

  const CHUNK = 200;
  for (let i = 0; i < toInsert.length; i += CHUNK) {
    const chunk = toInsert.slice(i, i + CHUNK);
    const { error } = await inserter.insertBatch(chunk);
    if (error) {
      throw new Error(
        `Yarn Allocation merge insert failed at batch ${Math.floor(i / CHUNK) + 1}: ${error.message}`
      );
    }
    inserted += chunk.length;
  }

  return { inserted, updated };
}

// ============================================================================
// POST /api/yarn-allocations/import (Admin-only, Stateless Chunked + Legacy)
// ============================================================================
yarnAllocationsRouter.post(
  '/yarn-allocations/import',
  requireAuth,
  requireAdminWrite,
  async (req, res) => {
    const user = req.sessionUser!;
    const client = supabaseManager.getClient();
    if (!client) {
      res.status(503).json({ error: 'Database is not connected.' });
      return;
    }

    const mode: 'replace' | 'merge' = req.body?.mode === 'replace' ? 'replace' : 'merge';
    const chunkMode = req.body?.chunkMode === true;

    const safeCols = new Set(
      await supabaseManager.discoverExistingColumns('yarn_allocations', [...CANDIDATE_DB_COLS])
    );

    const hasOrderCol = safeCols.has('order_number') || safeCols.has('order_no');
    if (!hasOrderCol) {
      res.status(500).json({ error: 'Table schema check failed: order_number column not found.' });
      return;
    }
    const hasIdCol = safeCols.has('id');
    const hasUpdatedAt = safeCols.has('updated_at');
    const hasCustomFields = safeCols.has('custom_fields');

    // ------------------------------------------------------------------------
    // Stateless Chunked Protocol (Vercel 4.5 MB & Lambda Timeout Safe)
    // ------------------------------------------------------------------------
    if (chunkMode) {
      const action = String(req.body?.action ?? '');
      try {
        if (action === 'init') {
          const { count: existingCount, error: cntErr } = await client
            .from('yarn_allocations')
            .select(hasIdCol ? 'id' : '*', { count: 'exact', head: true });
          if (cntErr) throw new Error(`Count check failed: ${cntErr.message}`);

          let markerMs = Date.now() + 2000;
          if (hasUpdatedAt) {
            const { data: latestRow } = await client
              .from('yarn_allocations')
              .select('updated_at')
              .not('updated_at', 'is', null)
              .order('updated_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            const rawLatest = (latestRow as Record<string, unknown> | null)?.updated_at;
            const latestMs = rawLatest ? Date.parse(String(rawLatest)) : NaN;
            if (Number.isFinite(latestMs) && latestMs + 2000 > markerMs) {
              markerMs = latestMs + 2000;
            }
          }
          const batchMarkerIso = new Date(markerMs).toISOString();

          let oldIds: string[] | undefined;
          if (mode === 'replace' && !hasUpdatedAt && hasIdCol) {
            const existing = await fetchAllTableRows(client, 'yarn_allocations', ['id']);
            oldIds = existing
              .map((row) => (row.id !== undefined && row.id !== null ? String(row.id) : ''))
              .filter(Boolean);
          }

          res.json({
            ok: true,
            action: 'init',
            batchMarkerIso,
            hasUpdatedAt,
            hasIdCol,
            chunkSize: 500,
            existingCount: existingCount ?? 0,
            ...(oldIds ? { oldIds } : {}),
          });
          return;
        }

        if (action === 'chunk') {
          const rawRows = Array.isArray(req.body?.rows)
            ? (req.body.rows as Array<Record<string, unknown>>)
            : null;
          if (!rawRows || rawRows.length === 0) {
            res.status(400).json({ error: 'Chunk contains no rows.' });
            return;
          }
          if (rawRows.length > 1000) {
            res.status(400).json({ error: 'Chunk size exceeds maximum (1,000 rows).' });
            return;
          }

          const rawMarker = typeof req.body?.batchMarkerIso === 'string' ? req.body.batchMarkerIso.trim() : '';
          if (mode === 'replace' && hasUpdatedAt && !ISO_TS_RE.test(rawMarker)) {
            res.status(400).json({ error: 'Invalid batch marker timestamp.' });
            return;
          }
          const updatedAtIso = mode === 'replace' && hasUpdatedAt ? rawMarker : new Date().toISOString();

          const mappedRows = mapYarnAllocImportRows(rawRows, safeCols, hasCustomFields, updatedAtIso);
          if (mappedRows.length === 0) {
            res.json({ ok: true, action: 'chunk', inserted: 0, updated: 0 });
            return;
          }

          const inserter = await createTableAutoIdInserter(client, 'yarn_allocations');

          if (mode === 'replace') {
            let inserted = 0;
            const CHUNK = 200;
            for (let i = 0; i < mappedRows.length; i += CHUNK) {
              const slice = mappedRows.slice(i, i + CHUNK).map((m) => m.payload);
              const { error } = await inserter.insertBatch(slice);
              if (error) {
                throw new Error(`Yarn Allocation chunk insert failed: ${error.message}`);
              }
              inserted += slice.length;
            }
            res.json({ ok: true, action: 'chunk', inserted, updated: 0 });
            return;
          }

          if (hasIdCol) {
            const { inserted, updated } = await runYarnAllocMerge(client, inserter, mappedRows, safeCols, true);
            res.json({ ok: true, action: 'chunk', inserted, updated });
            return;
          }

          let inserted = 0;
          const CHUNK = 200;
          for (let i = 0; i < mappedRows.length; i += CHUNK) {
            const slice = mappedRows.slice(i, i + CHUNK).map((m) => m.payload);
            const { error } = await inserter.insertBatch(slice);
            if (error) throw new Error(`Yarn Allocation insert failed: ${error.message}`);
            inserted += slice.length;
          }
          res.json({ ok: true, action: 'chunk', inserted, updated: 0 });
          return;
        }

        if (action === 'finalize_replace') {
          const expectedInserted = Math.max(0, Number(req.body?.expectedInserted) || 0);
          const totalReplacedSoFar = Math.max(0, Number(req.body?.totalReplacedSoFar) || 0);
          const rawMarker = typeof req.body?.batchMarkerIso === 'string' ? req.body.batchMarkerIso.trim() : '';

          if (hasUpdatedAt && hasIdCol) {
            if (!ISO_TS_RE.test(rawMarker)) {
              res.status(400).json({ error: 'Invalid batch marker timestamp for finalize.' });
              return;
            }

            // Safety gate: never delete old rows unless the newly inserted rows are verified in DB
            if (expectedInserted > 0) {
              const { count: newCount, error: verifyErr } = await client
                .from('yarn_allocations')
                .select('id', { count: 'exact', head: true })
                .gte('updated_at', rawMarker);
              if (verifyErr) {
                throw new Error(`Verification count failed: ${verifyErr.message}`);
              }
              if ((newCount ?? 0) < expectedInserted) {
                res.status(409).json({
                  error: `Replacement aborted safely: verified ${newCount ?? 0} of ${expectedInserted} uploaded rows. Previous records were kept untouched.`,
                });
                return;
              }
            }

            const oldFilter = `updated_at.lt.${rawMarker},updated_at.is.null`;
            const { data: oldBatch, error: fetchOldErr } = await client
              .from('yarn_allocations')
              .select('id')
              .or(oldFilter)
              .limit(500);
            if (fetchOldErr) {
              throw new Error(`Failed loading old rows to remove: ${fetchOldErr.message}`);
            }

            const idsToDelete = ((oldBatch ?? []) as Array<{ id?: unknown }>)
              .map((r) => (r.id !== undefined && r.id !== null ? String(r.id) : ''))
              .filter(Boolean);

            let deleted = 0;
            const DEL_CHUNK = 100;
            for (let i = 0; i < idsToDelete.length; i += DEL_CHUNK) {
              const delSlice = idsToDelete.slice(i, i + DEL_CHUNK);
              const { error: delErr } = await client
                .from('yarn_allocations')
                .delete()
                .in('id', delSlice);
              if (delErr) {
                throw new Error(`Inserted new rows, but failed clearing old rows: ${delErr.message}`);
              }
              deleted += delSlice.length;
            }

            const { count: remainingRaw, error: remErr } = await client
              .from('yarn_allocations')
              .select('id', { count: 'exact', head: true })
              .or(oldFilter);
            if (remErr) {
              throw new Error(`Failed checking remaining old rows: ${remErr.message}`);
            }
            const remaining = remainingRaw ?? 0;
            const done = remaining === 0 || idsToDelete.length === 0;

            if (done) {
              supabaseManager.bumpTableVersion('yarn_allocations');
              allocCache.clear();
              await writeAuditLog({
                actorUid: user.uid,
                action: 'yarn_allocations.import_replace',
                entity: 'yarn_allocations',
                details: {
                  mode: 'replace',
                  inserted: expectedInserted,
                  updated: 0,
                  replaced: totalReplacedSoFar + deleted,
                },
              });
            }

            res.json({ ok: true, action: 'finalize_replace', deleted, remaining, done });
            return;
          }

          // Fallback when table has no updated_at column: delete provided oldIdsSlice
          const oldIdsSlice = Array.isArray(req.body?.oldIdsSlice)
            ? (req.body.oldIdsSlice as unknown[]).map((id) => String(id)).filter(Boolean)
            : [];
          const isLastSlice = req.body?.isLastSlice !== false;
          let deleted = 0;
          if (hasIdCol && oldIdsSlice.length > 0) {
            const DEL_CHUNK = 100;
            for (let i = 0; i < oldIdsSlice.length; i += DEL_CHUNK) {
              const delSlice = oldIdsSlice.slice(i, i + DEL_CHUNK);
              const { error: delErr } = await client
                .from('yarn_allocations')
                .delete()
                .in('id', delSlice);
              if (delErr) {
                throw new Error(`Inserted new rows, but failed clearing old rows: ${delErr.message}`);
              }
              deleted += delSlice.length;
            }
          }

          if (isLastSlice) {
            supabaseManager.bumpTableVersion('yarn_allocations');
            allocCache.clear();
            await writeAuditLog({
              actorUid: user.uid,
              action: 'yarn_allocations.import_replace',
              entity: 'yarn_allocations',
              details: {
                mode: 'replace',
                inserted: expectedInserted,
                updated: 0,
                replaced: totalReplacedSoFar + deleted,
              },
            });
          }

          res.json({
            ok: true,
            action: 'finalize_replace',
            deleted,
            remaining: isLastSlice ? 0 : Math.max(0, Number(req.body?.remainingAfterSlice) || 0),
            done: isLastSlice,
          });
          return;
        }

        if (action === 'finalize_merge') {
          const totalInserted = Math.max(0, Number(req.body?.totalInserted) || 0);
          const totalUpdated = Math.max(0, Number(req.body?.totalUpdated) || 0);
          supabaseManager.bumpTableVersion('yarn_allocations');
          allocCache.clear();
          await writeAuditLog({
            actorUid: user.uid,
            action: 'yarn_allocations.import_merge',
            entity: 'yarn_allocations',
            details: { mode: 'merge', inserted: totalInserted, updated: totalUpdated, replaced: 0 },
          });
          res.json({ ok: true, action: 'finalize_merge', done: true });
          return;
        }

        res.status(400).json({ error: `Unsupported chunkMode action: ${action}` });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Yarn Allocation chunked import failed.',
        });
      }
      return;
    }

    // ------------------------------------------------------------------------
    // Legacy Single-Shot Import (Backwards Compatibility)
    // ------------------------------------------------------------------------
    const rawRows = Array.isArray(req.body?.rows)
      ? (req.body.rows as Array<Record<string, unknown>>)
      : null;

    if (!rawRows || rawRows.length === 0) {
      res.status(400).json({ error: 'No rows provided for import.' });
      return;
    }
    if (rawRows.length > 50_000) {
      res.status(400).json({ error: 'Maximum 50,000 rows per import.' });
      return;
    }

    const mappedRows = mapYarnAllocImportRows(
      rawRows,
      safeCols,
      hasCustomFields,
      new Date().toISOString()
    );

    if (mappedRows.length === 0) {
      res.status(400).json({ error: 'No valid Yarn Allocation rows found to import.' });
      return;
    }

    try {
      let inserted = 0;
      let updated = 0;
      let replaced = 0;
      const inserter = await createTableAutoIdInserter(client, 'yarn_allocations');

      if (mode === 'replace') {
        const oldIds: string[] = [];
        if (hasIdCol) {
          const existing = await fetchAllTableRows(client, 'yarn_allocations', ['id']);
          for (const row of existing) {
            if (row.id !== undefined && row.id !== null) oldIds.push(String(row.id));
          }
        }

        const CHUNK = 200;
        for (let i = 0; i < mappedRows.length; i += CHUNK) {
          const chunk = mappedRows.slice(i, i + CHUNK).map((m) => m.payload);
          const { error } = await inserter.insertBatch(chunk);
          if (error) {
            throw new Error(
              `Yarn Allocation insert failed at batch ${Math.floor(i / CHUNK) + 1} (inserted ${inserted}/${mappedRows.length}): ${error.message}`
            );
          }
          inserted += chunk.length;
        }

        if (hasIdCol && oldIds.length > 0) {
          const DEL_CHUNK = 100;
          for (let i = 0; i < oldIds.length; i += DEL_CHUNK) {
            const delSlice = oldIds.slice(i, i + DEL_CHUNK);
            const { error: delErr } = await client
              .from('yarn_allocations')
              .delete()
              .in('id', delSlice);
            if (delErr) {
              throw new Error(`Inserted new rows, but failed clearing old rows: ${delErr.message}`);
            }
          }
          replaced = oldIds.length;
        }
      } else if (hasIdCol) {
        const merged = await runYarnAllocMerge(client, inserter, mappedRows, safeCols, false);
        inserted = merged.inserted;
        updated = merged.updated;
      } else {
        const CHUNK = 200;
        for (let i = 0; i < mappedRows.length; i += CHUNK) {
          const chunk = mappedRows.slice(i, i + CHUNK).map((m) => m.payload);
          const { error } = await inserter.insertBatch(chunk);
          if (error) throw new Error(`Yarn Allocation insert failed: ${error.message}`);
          inserted += chunk.length;
        }
      }

      supabaseManager.bumpTableVersion('yarn_allocations');
      allocCache.clear();
      await writeAuditLog({
        actorUid: user.uid,
        action: `yarn_allocations.import_${mode}`,
        entity: 'yarn_allocations',
        details: { mode, inserted, updated, replaced },
      });

      res.json({ mode, inserted, updated, replaced });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Yarn Allocation import failed.',
      });
    }
  }
);
