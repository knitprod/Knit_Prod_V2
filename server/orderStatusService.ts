import type {
  OrderStatusCondition,
  OrderStatusItem,
  OrderStatusPayload,
  OrderStatusRecord,
  SessionUser,
} from '../shared/types.ts';
import { expandBuyerScope } from './authMiddleware.ts';
import { supabaseManager } from './supabaseManager.ts';

export type OrderStatusTable = 'knitting_orders' | 'textile_close_pmc';

export interface OrderStatusQuery {
  condition?: 'all' | OrderStatusCondition;
  search?: string;
  buyer?: string;
  leader?: string;
  otd?: string;
  fabType?: string;
  color?: string;
  gaugeDia?: string;
  fgsm?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  pageSize?: number;
}

interface CacheEntry {
  version: string;
  expiresAt: number;
  records: OrderStatusRecord[];
}

const CACHE_TTL_MS = 60 * 1000;
const orderCache = new Map<string, CacheEntry>();

function n(v: unknown): number {
  const num = Number(v ?? 0);
  return Number.isFinite(num) ? num : 0;
}

function s(v: unknown): string {
  return String(v ?? '').trim();
}

function classifyCondition(
  reqQty: number,
  greyQty: number,
  production: number,
  knitBalance: number,
  explicitStatus?: string
): OrderStatusCondition {
  const st = (explicitStatus ?? '').trim().toUpperCase();
  if (st === 'COMPLETE' || st === 'COMPLETED' || st === 'CLOSED') return 'complete';
  if (st === 'PENDING') return 'pending';
  if (st === 'RUNNING') return 'running';

  // Exact rules from Knitting Status reference:
  // Complete: Balance < 3 Kg
  // Pending: Grey = Balance (or no production yet)
  // Running: Grey > Balance
  if (knitBalance < 3) return 'complete';
  if (greyQty > 0 && Math.abs(greyQty - knitBalance) < 0.5) return 'pending';
  if (production <= 0 && (greyQty > 0 || reqQty > 0)) return 'pending';
  return 'running';
}

function mapKnittingRow(row: Record<string, unknown>): OrderStatusRecord {
  const rawItems = Array.isArray(row.items)
    ? (row.items as Array<Record<string, unknown>>)
    : [];

  const items: OrderStatusItem[] = rawItems.map((it, idx) => ({
    id: s(it.id) || `${s(row.id)}-${idx}`,
    color: s(it.color) || '—',
    mcType: s(it.mcType) || '—',
    fabType: s(it.fabType || it.fabrication) || '—',
    fgsm: s(it.fgsm) || '—',
    fWidth: s(it.fWidth) || '—',
    yarnCount: s(it.yarnCount) || '—',
    gaugeDia: s(it.gaugeDia) || '—',
    pmcKnitStartDate: s(it.pmcKnitStartDate),
    actualKnitStartDate: s(it.actualKnitStartDate || it.knitStartDate),
    pmcKnitEndDate: s(it.pmcKnitEndDate),
    actualKnitEndDate: s(it.actualKnitEndDate || it.knitEndDate),
    reqQty: n(it.reqQty),
    greyQty: n(it.greyQty),
    production: n(it.production),
    hold: n(it.hold),
    reject: n(it.reject),
    itmQty: n(it.itmQty),
    knitBalance: n(it.knitBalance),
    avgProdPerDay: n(it.avgProdPerDay),
    otdStatus: s(it.otdStatus || it.knitEndOtd || it.knitStartOtd),
    closedDate: '',
    remarks: s(it.remarks),
    status: '',
  }));

  const reqQty = n(row.req_qty);
  const greyQty = n(row.grey_qty);
  const production = n(row.production);
  const knitBalance = n(row.knit_balance);

  const firstItem = items[0];
  const pmcStartDate =
    items.find((i) => i.pmcKnitStartDate)?.pmcKnitStartDate || '';
  const pmcEndDate =
    items.find((i) => i.pmcKnitEndDate)?.pmcKnitEndDate || '';
  const actualStartDate =
    firstItem?.actualKnitStartDate || s(row.knit_start_date);
  const actualEndDate =
    firstItem?.actualKnitEndDate || s(row.knit_end_date);

  return {
    id: s(row.id) || s(row.order_no),
    orderNo: s(row.order_no) || '—',
    condition: classifyCondition(reqQty, greyQty, production, knitBalance),
    buyerName: s(row.buyer_name) || 'Unassigned',
    teamLeader: s(row.team_leader) || 'Unassigned',
    pmcStartDate,
    actualStartDate,
    pmcEndDate,
    actualEndDate,
    reqQty,
    greyQty,
    production,
    knitBalance,
    closedDate: '',
    remarks: s(row.remarks),
    itemCount: items.length,
    otdStatuses: Array.from(new Set(items.map((i) => i.otdStatus).filter(Boolean))),
    fabTypes: Array.from(new Set(items.map((i) => i.fabType).filter((v) => v && v !== '—'))),
    colors: Array.from(new Set(items.map((i) => i.color).filter((v) => v && v !== '—'))),
    gaugeDias: Array.from(new Set(items.map((i) => i.gaugeDia).filter((v) => v && v !== '—'))),
    fgsms: Array.from(new Set(items.map((i) => i.fgsm).filter((v) => v && v !== '—'))),
    items,
  };
}

async function fetchAllKnittingOrders(buyerScope: string[] | null): Promise<OrderStatusRecord[]> {
  const client = supabaseManager.getClient();
  if (!client) return [];

  const rows: Array<Record<string, unknown>> = [];
  const PAGE = 1000;
  for (let offset = 0; offset < 5000; offset += PAGE) {
    let q = client
      .from('knitting_orders')
      .select(
        'id, order_no, buyer_name, team_leader, knit_start_date, knit_end_date, req_qty, grey_qty, production, knit_balance, items, remarks'
      )
      .order('order_no', { ascending: false })
      .range(offset, offset + PAGE - 1);
    if (buyerScope) q = q.in('buyer_name', buyerScope);
    const { data, error } = await q;
    if (error) throw new Error(`knitting_orders query failed: ${error.message}`);
    const chunk = (data ?? []) as unknown as Array<Record<string, unknown>>;
    rows.push(...chunk);
    if (chunk.length < PAGE) break;
  }

  return rows.map(mapKnittingRow);
}

async function fetchAllPmcOrders(buyerScope: string[] | null): Promise<OrderStatusRecord[]> {
  const client = supabaseManager.getClient();
  if (!client) return [];

  const rawRows: Array<Record<string, unknown>> = [];
  const PAGE = 1000;
  for (let offset = 0; offset < 20000; offset += PAGE) {
    let q = client
      .from('textile_close_pmc')
      .select(
        'id, status, order_no, buyer_name, team_leader, fgsm, f_width, color, fab_type, req_qty, grey_qty, production, knit_bal, closed_date, remarks'
      )
      .order('order_no', { ascending: false })
      .range(offset, offset + PAGE - 1);
    if (buyerScope) q = q.in('buyer_name', buyerScope);
    const { data, error } = await q;
    if (error) throw new Error(`textile_close_pmc query failed: ${error.message}`);
    const chunk = (data ?? []) as unknown as Array<Record<string, unknown>>;
    rawRows.push(...chunk);
    if (chunk.length < PAGE) break;
  }

  // Group flat PMC color rows by order_no into accordion records
  const map = new Map<
    string,
    {
      orderNo: string;
      buyerName: string;
      teamLeader: string;
      closedDate: string;
      remarks: string;
      statuses: string[];
      reqQty: number;
      greyQty: number;
      production: number;
      knitBalance: number;
      items: OrderStatusItem[];
    }
  >();

  for (const r of rawRows) {
    const orderNo = s(r.order_no) || 'Unknown';
    const cur = map.get(orderNo) ?? {
      orderNo,
      buyerName: s(r.buyer_name) || 'Unassigned',
      teamLeader: s(r.team_leader) || 'Unassigned',
      closedDate: s(r.closed_date),
      remarks: s(r.remarks),
      statuses: [],
      reqQty: 0,
      greyQty: 0,
      production: 0,
      knitBalance: 0,
      items: [],
    };
    const statusStr = s(r.status);
    if (statusStr) cur.statuses.push(statusStr);
    if (!cur.closedDate && r.closed_date) cur.closedDate = s(r.closed_date);
    const req = n(r.req_qty);
    const grey = n(r.grey_qty);
    const prod = n(r.production);
    const bal = n(r.knit_bal);

    cur.reqQty += req;
    cur.greyQty += grey;
    cur.production += prod;
    cur.knitBalance += bal;
    cur.items.push({
      id: s(r.id) || `${orderNo}-${cur.items.length}`,
      color: s(r.color) || '—',
      mcType: '—',
      fabType: s(r.fab_type) || '—',
      fgsm: s(r.fgsm) || '—',
      fWidth: s(r.f_width) || '—',
      yarnCount: '—',
      gaugeDia: '—',
      pmcKnitStartDate: '',
      actualKnitStartDate: '',
      pmcKnitEndDate: '',
      actualKnitEndDate: s(r.closed_date),
      reqQty: req,
      greyQty: grey,
      production: prod,
      hold: 0,
      reject: 0,
      itmQty: 0,
      knitBalance: bal,
      avgProdPerDay: 0,
      otdStatus: statusStr || 'CLOSED',
      closedDate: s(r.closed_date),
      remarks: s(r.remarks),
      status: statusStr,
    });
    map.set(orderNo, cur);
  }

  return Array.from(map.values()).map((g) => {
    const primaryStatus = g.statuses.every((st) => st.toUpperCase() === 'COMPLETE')
      ? 'COMPLETE'
      : g.statuses[0] ?? '';
    return {
      id: g.orderNo,
      orderNo: g.orderNo,
      condition: classifyCondition(g.reqQty, g.greyQty, g.production, g.knitBalance, primaryStatus),
      buyerName: g.buyerName,
      teamLeader: g.teamLeader,
      pmcStartDate: '',
      actualStartDate: '',
      pmcEndDate: '',
      actualEndDate: g.closedDate,
      reqQty: g.reqQty,
      greyQty: g.greyQty,
      production: g.production,
      knitBalance: g.knitBalance,
      closedDate: g.closedDate,
      remarks: g.remarks,
      itemCount: g.items.length,
      otdStatuses: Array.from(new Set(g.items.map((i) => i.otdStatus).filter(Boolean))),
      fabTypes: Array.from(new Set(g.items.map((i) => i.fabType).filter((v) => v && v !== '—'))),
      colors: Array.from(new Set(g.items.map((i) => i.color).filter((v) => v && v !== '—'))),
      gaugeDias: [],
      fgsms: Array.from(new Set(g.items.map((i) => i.fgsm).filter((v) => v && v !== '—'))),
      items: g.items,
    };
  });
}

async function getCachedOrders(
  table: OrderStatusTable,
  user: SessionUser
): Promise<OrderStatusRecord[]> {
  const buyerScope = user.role === 'admin' ? null : expandBuyerScope(user.assignedBuyers);
  const scopeKey = buyerScope ? [...buyerScope].sort().join('|') : 'ALL';
  const version = supabaseManager.getVersions()[table] || '0';
  const cacheKey = `${supabaseManager.getActiveSlot()}:${table}:${scopeKey}`;

  const hit = orderCache.get(cacheKey);
  if (hit && hit.version === version && hit.expiresAt > Date.now()) {
    return hit.records;
  }

  const records =
    table === 'knitting_orders'
      ? await fetchAllKnittingOrders(buyerScope)
      : await fetchAllPmcOrders(buyerScope);

  orderCache.set(cacheKey, {
    version,
    expiresAt: Date.now() + CACHE_TTL_MS,
    records,
  });
  return records;
}

export async function buildOrderStatusPayload(
  table: OrderStatusTable,
  user: SessionUser,
  query: OrderStatusQuery
): Promise<OrderStatusPayload> {
  const all = await getCachedOrders(table, user);

  // Build global filter option sets + KPI summary over user's full scoped orders
  const buyersSet = new Set<string>();
  const leadersSet = new Set<string>();
  const otdSet = new Set<string>();
  const fabSet = new Set<string>();
  const colorSet = new Set<string>();
  const gaugeSet = new Set<string>();
  const fgsmSet = new Set<string>();
  const startSet = new Set<string>();
  const endSet = new Set<string>();

  let runningCount = 0;
  let pendingCount = 0;
  let completeCount = 0;
  let totalReqQty = 0;
  let totalGreyQty = 0;
  let totalProduction = 0;
  let totalBalance = 0;

  for (const r of all) {
    if (r.condition === 'running') runningCount++;
    else if (r.condition === 'pending') pendingCount++;
    else completeCount++;

    totalReqQty += r.reqQty;
    totalGreyQty += r.greyQty;
    totalProduction += r.production;
    totalBalance += r.knitBalance;

    if (r.buyerName) buyersSet.add(r.buyerName);
    if (r.teamLeader) leadersSet.add(r.teamLeader);
    for (const v of r.otdStatuses) otdSet.add(v);
    for (const v of r.fabTypes) fabSet.add(v);
    for (const v of r.colors) colorSet.add(v);
    for (const v of r.gaugeDias) gaugeSet.add(v);
    for (const v of r.fgsms) fgsmSet.add(v);
    if (r.pmcStartDate || r.actualStartDate) startSet.add(r.pmcStartDate || r.actualStartDate);
    if (r.pmcEndDate || r.actualEndDate) endSet.add(r.pmcEndDate || r.actualEndDate);
  }

  // Apply multi-facet filters
  const cond = query.condition && query.condition !== 'all' ? query.condition : null;
  const search = (query.search ?? '').trim().toLowerCase();
  const buyer = (query.buyer ?? '').trim();
  const leader = (query.leader ?? '').trim();
  const otd = (query.otd ?? '').trim();
  const fabType = (query.fabType ?? '').trim();
  const color = (query.color ?? '').trim();
  const gaugeDia = (query.gaugeDia ?? '').trim();
  const fgsm = (query.fgsm ?? '').trim();
  const startDate = (query.startDate ?? '').trim();
  const endDate = (query.endDate ?? '').trim();

  const filtered = all.filter((r) => {
    if (cond && r.condition !== cond) return false;
    if (buyer && r.buyerName !== buyer) return false;
    if (leader && r.teamLeader !== leader) return false;
    if (otd && !r.otdStatuses.includes(otd)) return false;
    if (fabType && !r.fabTypes.includes(fabType)) return false;
    if (color && !r.colors.includes(color)) return false;
    if (gaugeDia && !r.gaugeDias.includes(gaugeDia)) return false;
    if (fgsm && !r.fgsms.includes(fgsm)) return false;
    if (startDate && r.pmcStartDate !== startDate && r.actualStartDate !== startDate) return false;
    if (endDate && r.pmcEndDate !== endDate && r.actualEndDate !== endDate) return false;
    if (search) {
      const hay = [
        r.orderNo,
        r.buyerName,
        r.teamLeader,
        ...r.colors,
        ...r.fabTypes,
        ...r.gaugeDias,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const pageSize = Math.min(100, Math.max(10, Math.round(n(query.pageSize) || 30)));
  const page = Math.max(1, Math.round(n(query.page) || 1));
  const offset = (page - 1) * pageSize;

  const sortAlpha = (set: Set<string>) => Array.from(set).sort((a, b) => a.localeCompare(b));

  return {
    sourceTable: table,
    generatedAt: new Date().toISOString(),
    summary: {
      totalOrders: all.length,
      runningCount,
      pendingCount,
      completeCount,
      totalReqQty,
      totalGreyQty,
      totalProduction,
      totalBalance,
    },
    filterOptions: {
      buyers: sortAlpha(buyersSet),
      leaders: sortAlpha(leadersSet),
      otdStatuses: sortAlpha(otdSet),
      fabTypes: sortAlpha(fabSet),
      colors: sortAlpha(colorSet),
      gaugeDias: sortAlpha(gaugeSet),
      fgsms: sortAlpha(fgsmSet),
      startDates: sortAlpha(startSet),
      endDates: sortAlpha(endSet),
    },
    page,
    pageSize,
    totalFiltered: filtered.length,
    orders: filtered.slice(offset, offset + pageSize),
  };
}
