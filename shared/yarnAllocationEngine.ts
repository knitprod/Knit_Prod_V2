// ============================================================================
// Yarn Allocation V2 — Canonical Pure Calculation, Grouping & Excel Engine
// Zero DB secrets, zero browser globals — safe for both Node.js & React.
// ============================================================================

export type YarnAllocSortField =
  | 'orderNumber'
  | 'buyerName'
  | 'teamLeaderName'
  | 'actualRequisitionDate'
  | 'yarnRqQty'
  | 'allocatedQty'
  | 'balance';

export type YarnAllocSortDir = 'asc' | 'desc';

export interface YarnAllocationLine {
  id: string;
  actualRequisitionDate: string; // Formatted DD-MMM-YY or DD-MMM-YYYY
  actualRequisitionIso: string; // YYYY-MM-DD for sorting/comparison
  buyerName: string;
  orderNumber: string;
  fabricShade: string; // Displayed as "Color" in Layer 2
  fabricsType: string;
  fabricGsm: string;
  yarnRequired: string;
  lotRef: string;
  allocatedYarn: string;
  lotNo: string;
  spinnersName: string;
  allocationStatus: string;
  yarnStockStatus: string;
  yarnDeliveryStatus: string;
  proposedAllocationDate: string;
  allocationDateRange: string;
  allocationNo: string;
  yarnRqQty: number;
  allocatedQty: number;
  balance: number;
  remarks: string;
}

export interface YarnAllocationOrderGroup {
  orderNumber: string;
  buyerName: string;
  teamLeaderName: string;
  actualRequisitionDate: string;
  actualRequisitionIso: string;
  totalYarnRqQty: number;
  totalAllocatedQty: number;
  totalBalance: number;
  allocationPct: number;
  lineCount: number;
  items: YarnAllocationLine[];
}

export interface YarnAllocationFilters {
  search: string;
  orderNumber: string;
  buyer: string;
  fabricsType: string;
  spinnersName: string;
  allocationStatus: string;
  sortField: YarnAllocSortField;
  sortDir: YarnAllocSortDir;
}

export interface YarnAllocationKpis {
  totalOrders: number;
  totalLines: number;
  totalYarnRqQty: number;
  totalAllocatedQty: number;
  totalBalance: number;
  allocationPct: number;
}

export interface YarnAllocationFacets {
  orderNumbers: string[];
  buyers: string[];
  fabricsTypes: string[];
  spinners: string[];
  allocationStatuses: string[];
}

export interface YarnAllocationPayload {
  generatedAt: string;
  lastSyncedAt: string;
  totalOrdersAll: number;
  totalLinesAll: number;
  totalFilteredOrders: number;
  totalFilteredLines: number;
  page: number;
  pageSize: number; // 0 = All
  kpisOverall: YarnAllocationKpis;
  kpisFiltered: YarnAllocationKpis;
  facets: YarnAllocationFacets;
  matchedLayer2OrderNumbers: string[];
  permissions: {
    canUploadExcel: boolean;
    canMutate: boolean;
    isAdmin: boolean;
  };
  orders: YarnAllocationOrderGroup[];
}

export interface TeamLeaderCrossIndex {
  byOrderNo: Map<string, string>;
  byBuyerPrimary: Map<string, string>;
}

export interface TeamLeaderSourceRow {
  order_no?: unknown;
  buyer_name?: unknown;
  team_leader?: unknown;
}

export interface ParsedYarnAllocImportRow {
  actual_requisition_date: string;
  buyer: string;
  order_number: string;
  fabrics_type: string;
  fabric_shade: string;
  fabric_gsm: string;
  yarn_required: string;
  lot_ref: string;
  allocated_yarn: string;
  lot_no: string;
  spinners_name: string;
  allocation_status: string;
  yarn_stock_status: string;
  yarn_delivery_status: string;
  proposed_allocation_date: string;
  allocation_date_range: string;
  allocation_no: string;
  yarn_rq_qty: number;
  allocated_qty: number;
  balance: number;
  remarks: string;
}

export interface ParsedYarnAllocMatrixResult {
  headerRowIdx: number;
  detectedHeaders: string[];
  rawRowCount: number;
  mergedDuplicateCount: number;
  skippedRows: number;
  orderCount: number;
  rows: ParsedYarnAllocImportRow[];
}

// Exact 21-column Excel export schema (preserving exact 'Allocation Sart Date to End Date' alias)
export const YARN_ALLOC_EXPORT_HEADERS = [
  'Actual Yarn Requisition date',
  'Buyer',
  'Order Number',
  'Fabrics Type',
  'Fabric Shade',
  'Fabric GSM',
  'Yarn Required',
  'Lot Ref',
  'Allocated Yarn',
  'Lot #',
  "Spinner's Name",
  'Allocation Status',
  'Yarn Stock Status',
  'Yarn Delivery Status',
  'Proposed Allocation Date',
  'Allocation Sart Date to End Date',
  'Allocation No',
  'Yarn Rq Qty',
  'Allocated Qty',
  'Balance',
  'Remarks',
] as const;

export const YARN_ALLOC_SUMMARY_EXPORT_HEADERS = [
  'Order Number',
  'Buyer Name',
  'Team Leader Name',
  'Actual Yarn Requisition Date',
  'Line Items',
  'Yarn Required QTY',
  'Allocation QTY',
  'Balance',
  'Allocation %',
] as const;

const COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_MAP: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

export function cleanText(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).replace(/\s+/g, ' ').trim();
}

export function normKey(v: unknown): string {
  return cleanText(v).toLowerCase();
}

export function parseAllocNumber(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v === null || v === undefined) return 0;
  const raw = String(v).trim();
  if (!raw || raw === '-' || raw === '—' || raw.toLowerCase() === 'n/a') return 0;
  // Handle accounting negatives like (463)
  const isParenNeg = /^\(.*\)$/.test(raw);
  const cleaned = raw.replace(/[,$\s()]/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  return isParenNeg ? -Math.abs(n) : n;
}

export function roundQty(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function computeLineBalance(rqQty: number, alcQty: number, rawBalance: unknown): number {
  const bal = parseAllocNumber(rawBalance);
  if (bal === 0 && (rqQty > 0 || alcQty > 0)) {
    return roundQty(rqQty - alcQty);
  }
  return roundQty(bal);
}

/**
 * BST-safe date parsing returning { iso: 'YYYY-MM-DD', display: 'DD-MMM-YYYY' }
 */
export function parseFlexDate(raw: unknown): { iso: string; display: string } | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25000 && raw < 80000) {
    // Excel serial date (epoch 1899-12-30 UTC)
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    const dt = new Date(utcMs);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const d = dt.getUTCDate();
    if (y >= 2000 && y <= 2100) {
      return {
        iso: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        display: `${String(d).padStart(2, '0')}-${MONTH_ABBR[m]}-${y}`,
      };
    }
    return null;
  }

  const s = cleanText(raw);
  if (!s || s === '-' || s === '—' || s.toLowerCase() === 'n/a') return null;

  // ISO YYYY-MM-DD
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    if (y >= 2000 && y <= 2100 && mo >= 0 && mo <= 11 && d >= 1 && d <= 31) {
      return {
        iso: `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        display: `${String(d).padStart(2, '0')}-${MONTH_ABBR[mo]}-${y}`,
      };
    }
  }

  // DD-MMM-YY or DD-MMM-YYYY (also space/slash separators)
  m = s.match(/^(\d{1,2})[\-\/\s]([A-Za-z]+)[\-\/\s](\d{2,4})/);
  if (m) {
    const d = Number(m[1]);
    const mo = MONTH_MAP[m[2].toLowerCase()];
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    if (mo !== undefined && y >= 2000 && y <= 2100 && d >= 1 && d <= 31) {
      return {
        iso: `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        display: `${String(d).padStart(2, '0')}-${MONTH_ABBR[mo]}-${y}`,
      };
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  m = s.match(/^(\d{1,2})[\-\/](\d{1,2})[\-\/](\d{2,4})/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    const d = a;
    const mo = b - 1;
    if (y >= 2000 && y <= 2100 && mo >= 0 && mo <= 11 && d >= 1 && d <= 31) {
      return {
        iso: `${y}-${String(mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        display: `${String(d).padStart(2, '0')}-${MONTH_ABBR[mo]}-${y}`,
      };
    }
  }

  return null;
}

export function extractDatesFromRangeText(raw: unknown): Array<{ iso: string; display: string }> {
  const s = cleanText(raw);
  if (!s) return [];
  const matches = s.match(/\d{1,2}[\-\/\s][A-Za-z]{3,9}[\-\/\s]\d{2,4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\-\/]\d{1,2}[\-\/]\d{2,4}/g);
  if (!matches) {
    const single = parseFlexDate(raw);
    return single ? [single] : [];
  }
  const out: Array<{ iso: string; display: string }> = [];
  for (const tok of matches) {
    const parsed = parseFlexDate(tok);
    if (parsed) out.push(parsed);
  }
  return out;
}

export function formatReqDate(raw: unknown): { iso: string; display: string } {
  const parsed = parseFlexDate(raw);
  if (parsed) return parsed;
  const txt = cleanText(raw);
  return { iso: '', display: txt || '—' };
}

export function buildYarnAllocMergeKey(parts: {
  orderNumber: string;
  fabricsType: string;
  fabricShade: string;
  fabricGsm: string;
  allocatedYarn: string;
  lotNo: string;
  spinnersName: string;
}): string {
  return [
    normKey(parts.orderNumber),
    normKey(parts.fabricsType),
    normKey(parts.fabricShade),
    normKey(parts.fabricGsm),
    normKey(parts.allocatedYarn),
    normKey(parts.lotNo),
    normKey(parts.spinnersName),
  ].join('|');
}

/**
 * Builds O(1) Team Leader lookup maps from Knitting Status rows.
 * Exact Order No. match takes priority; otherwise buyer's most frequent Team Leader.
 */
export function buildTeamLeaderIndex(
  runningRows: TeamLeaderSourceRow[],
  pmcRows: TeamLeaderSourceRow[] = []
): TeamLeaderCrossIndex {
  const byOrderNo = new Map<string, string>();
  const buyerLeaderCounts = new Map<string, Map<string, number>>();

  const ingest = (rows: TeamLeaderSourceRow[]) => {
    for (const r of rows) {
      const tl = cleanText(r.team_leader);
      if (!tl || tl === '—' || tl.toLowerCase() === 'unassigned') continue;

      const ordKey = normKey(r.order_no);
      if (ordKey && !byOrderNo.has(ordKey)) {
        byOrderNo.set(ordKey, tl);
      }

      const buyerKey = normKey(r.buyer_name);
      if (buyerKey) {
        let freq = buyerLeaderCounts.get(buyerKey);
        if (!freq) {
          freq = new Map<string, number>();
          buyerLeaderCounts.set(buyerKey, freq);
        }
        freq.set(tl, (freq.get(tl) ?? 0) + 1);
      }
    }
  };

  ingest(runningRows);
  ingest(pmcRows);

  const byBuyerPrimary = new Map<string, string>();
  for (const [buyerKey, freq] of buyerLeaderCounts.entries()) {
    let bestLeader = '';
    let bestCount = -1;
    for (const [leader, count] of freq.entries()) {
      if (count > bestCount || (count === bestCount && COLLATOR.compare(leader, bestLeader) < 0)) {
        bestCount = count;
        bestLeader = leader;
      }
    }
    if (bestLeader) byBuyerPrimary.set(buyerKey, bestLeader);
  }

  return { byOrderNo, byBuyerPrimary };
}

export function resolveTeamLeader(
  index: TeamLeaderCrossIndex,
  orderNumber: string,
  buyerName: string
): string {
  const ordKey = normKey(orderNumber);
  if (ordKey) {
    const exact = index.byOrderNo.get(ordKey);
    if (exact) return exact;
  }
  const buyerKey = normKey(buyerName);
  if (buyerKey) {
    const primary = index.byBuyerPrimary.get(buyerKey);
    if (primary) return primary;
  }
  return '—';
}

export function mapDbRowToYarnAllocLine(row: Record<string, unknown>, idx: number): YarnAllocationLine {
  const reqRaw =
    row.actual_requisition_date ??
    row.actual_yarn_requisition_date ??
    row.requisition_date ??
    '';
  const req = formatReqDate(reqRaw);

  const rqQty = roundQty(parseAllocNumber(row.yarn_rq_qty ?? row.rq_qty));
  const alcQty = roundQty(parseAllocNumber(row.allocated_qty ?? row.alc_qty));
  const bal = computeLineBalance(rqQty, alcQty, row.balance);

  const cf =
    row.custom_fields && typeof row.custom_fields === 'object' && !Array.isArray(row.custom_fields)
      ? (row.custom_fields as Record<string, unknown>)
      : {};

  const pick = (...vals: unknown[]): string => {
    for (const v of vals) {
      const t = cleanText(v);
      if (t) return t;
    }
    return '';
  };

  return {
    id: cleanText(row.id) || `ya-${idx}`,
    actualRequisitionDate: req.display,
    actualRequisitionIso: req.iso,
    buyerName: pick(row.buyer, row.buyer_name) || '—',
    orderNumber: pick(row.order_number, row.order_no) || '—',
    fabricShade: pick(row.fabric_shade, row.color, row.colour, cf.fabric_shade) || '—',
    fabricsType: pick(row.fabrics_type, row.fab_type, row.fabric_type) || '—',
    fabricGsm: pick(row.fabric_gsm, row.gsm, cf.fabric_gsm) || '—',
    yarnRequired: pick(row.yarn_required, cf.yarn_required) || '—',
    lotRef: pick(row.lot_ref, cf.lot_ref) || '—',
    allocatedYarn: pick(row.allocated_yarn, cf.allocated_yarn) || '—',
    lotNo: pick(row.lot_no, row.lot_number, cf.lot_no) || '—',
    spinnersName: pick(row.spinners_name, row.spinner, cf.spinners_name) || '—',
    allocationStatus: pick(row.allocation_status, cf.allocation_status) || '—',
    yarnStockStatus: pick(row.yarn_stock_status, cf.yarn_stock_status) || '—',
    yarnDeliveryStatus: pick(row.yarn_delivery_status, cf.yarn_delivery_status) || '—',
    proposedAllocationDate:
      formatReqDate(row.proposed_allocation_date ?? cf.proposed_allocation_date).display || '—',
    allocationDateRange:
      pick(
        row.allocation_date_range,
        row.allocation_start_date_to_end_date,
        cf.allocation_date_range
      ) || '—',
    allocationNo: pick(row.allocation_no, cf.allocation_no) || '—',
    yarnRqQty: rqQty,
    allocatedQty: alcQty,
    balance: bal,
    remarks: pick(row.remarks, cf.remarks) || '',
  };
}

export function buildYarnAllocationGroups(
  rawRows: Array<Record<string, unknown>>,
  teamLeaderIndex: TeamLeaderCrossIndex
): YarnAllocationOrderGroup[] {
  const map = new Map<
    string,
    {
      orderNumber: string;
      buyerCounts: Map<string, number>;
      earliestIso: string;
      earliestDisplay: string;
      fallbackDisplay: string;
      totalYarnRqQty: number;
      totalAllocatedQty: number;
      totalBalance: number;
      items: YarnAllocationLine[];
    }
  >();

  for (let i = 0; i < rawRows.length; i++) {
    const line = mapDbRowToYarnAllocLine(rawRows[i], i);
    const key = normKey(line.orderNumber) || `__blank__${i}`;
    let group = map.get(key);
    if (!group) {
      group = {
        orderNumber: line.orderNumber,
        buyerCounts: new Map<string, number>(),
        earliestIso: '',
        earliestDisplay: '',
        fallbackDisplay: '',
        totalYarnRqQty: 0,
        totalAllocatedQty: 0,
        totalBalance: 0,
        items: [],
      };
      map.set(key, group);
    }

    if (line.buyerName && line.buyerName !== '—') {
      group.buyerCounts.set(line.buyerName, (group.buyerCounts.get(line.buyerName) ?? 0) + 1);
    }
    if (line.actualRequisitionIso) {
      if (!group.earliestIso || line.actualRequisitionIso < group.earliestIso) {
        group.earliestIso = line.actualRequisitionIso;
        group.earliestDisplay = line.actualRequisitionDate;
      }
    } else if (!group.fallbackDisplay && line.actualRequisitionDate && line.actualRequisitionDate !== '—') {
      group.fallbackDisplay = line.actualRequisitionDate;
    }

    group.totalYarnRqQty += line.yarnRqQty;
    group.totalAllocatedQty += line.allocatedQty;
    group.totalBalance += line.balance;
    group.items.push(line);
  }

  const groups: YarnAllocationOrderGroup[] = [];
  for (const g of map.values()) {
    let primaryBuyer = '—';
    let bestCount = -1;
    for (const [b, cnt] of g.buyerCounts.entries()) {
      if (cnt > bestCount) {
        bestCount = cnt;
        primaryBuyer = b;
      }
    }

    const totalRq = roundQty(g.totalYarnRqQty);
    const totalAlc = roundQty(g.totalAllocatedQty);
    const totalBal = roundQty(g.totalBalance);
    const pct = totalRq > 0 ? Math.round((totalAlc / totalRq) * 1000) / 10 : totalAlc > 0 ? 100 : 0;

    groups.push({
      orderNumber: g.orderNumber,
      buyerName: primaryBuyer,
      teamLeaderName: resolveTeamLeader(teamLeaderIndex, g.orderNumber, primaryBuyer),
      actualRequisitionDate: g.earliestDisplay || g.fallbackDisplay || '—',
      actualRequisitionIso: g.earliestIso,
      totalYarnRqQty: totalRq,
      totalAllocatedQty: totalAlc,
      totalBalance: totalBal,
      allocationPct: pct,
      lineCount: g.items.length,
      items: g.items,
    });
  }

  return groups.sort((a, b) => COLLATOR.compare(b.orderNumber, a.orderNumber));
}

function summarizeKpis(groups: YarnAllocationOrderGroup[]): YarnAllocationKpis {
  let totalLines = 0;
  let totalRq = 0;
  let totalAlc = 0;
  let totalBal = 0;
  for (const g of groups) {
    totalLines += g.lineCount;
    totalRq += g.totalYarnRqQty;
    totalAlc += g.totalAllocatedQty;
    totalBal += g.totalBalance;
  }
  const rRq = roundQty(totalRq);
  const rAlc = roundQty(totalAlc);
  const rBal = roundQty(totalBal);
  const pct = rRq > 0 ? Math.round((rAlc / rRq) * 1000) / 10 : rAlc > 0 ? 100 : 0;
  return {
    totalOrders: groups.length,
    totalLines,
    totalYarnRqQty: rRq,
    totalAllocatedQty: rAlc,
    totalBalance: rBal,
    allocationPct: pct,
  };
}

function lineMatchesSearch(line: YarnAllocationLine, q: string): boolean {
  return (
    line.orderNumber.toLowerCase().includes(q) ||
    line.buyerName.toLowerCase().includes(q) ||
    line.fabricShade.toLowerCase().includes(q) ||
    line.fabricsType.toLowerCase().includes(q) ||
    line.yarnRequired.toLowerCase().includes(q) ||
    line.allocatedYarn.toLowerCase().includes(q) ||
    line.lotNo.toLowerCase().includes(q) ||
    line.spinnersName.toLowerCase().includes(q) ||
    line.allocationNo.toLowerCase().includes(q) ||
    line.remarks.toLowerCase().includes(q)
  );
}

function lineMatchesLayer2Only(line: YarnAllocationLine, q: string): boolean {
  return (
    line.fabricShade.toLowerCase().includes(q) ||
    line.fabricsType.toLowerCase().includes(q) ||
    line.yarnRequired.toLowerCase().includes(q) ||
    line.allocatedYarn.toLowerCase().includes(q) ||
    line.lotNo.toLowerCase().includes(q) ||
    line.spinnersName.toLowerCase().includes(q) ||
    line.allocationNo.toLowerCase().includes(q) ||
    line.remarks.toLowerCase().includes(q)
  );
}

export function computeYarnAllocationFaceted(
  allOrders: YarnAllocationOrderGroup[],
  filters: YarnAllocationFilters
): {
  kpisOverall: YarnAllocationKpis;
  kpisFiltered: YarnAllocationKpis;
  facets: YarnAllocationFacets;
  filteredOrders: YarnAllocationOrderGroup[];
  matchedLayer2OrderNumbers: string[];
} {
  const kpisOverall = summarizeKpis(allOrders);

  const q = filters.search.trim().toLowerCase();
  const orderFilter = normKey(filters.orderNumber);
  const buyerFilter = normKey(filters.buyer);
  const fabFilter = normKey(filters.fabricsType);
  const spinnerFilter = normKey(filters.spinnersName);
  const statusFilter = normKey(filters.allocationStatus);

  // Build RBAC-scoped cascading facets
  const orderSet = new Set<string>();
  const buyerSet = new Set<string>();
  const fabSet = new Set<string>();
  const spinnerSet = new Set<string>();
  const statusSet = new Set<string>();

  for (const g of allOrders) {
    if (g.orderNumber && g.orderNumber !== '—') orderSet.add(g.orderNumber);
    if (g.buyerName && g.buyerName !== '—') buyerSet.add(g.buyerName);

    const matchOrder = !orderFilter || normKey(g.orderNumber) === orderFilter;
    const matchBuyer = !buyerFilter || normKey(g.buyerName) === buyerFilter;
    if (matchOrder && matchBuyer) {
      for (const it of g.items) {
        if (it.fabricsType && it.fabricsType !== '—') fabSet.add(it.fabricsType);
        if (it.spinnersName && it.spinnersName !== '—') spinnerSet.add(it.spinnersName);
        if (it.allocationStatus && it.allocationStatus !== '—') statusSet.add(it.allocationStatus);
      }
    }
  }

  const filteredOrders: YarnAllocationOrderGroup[] = [];
  const matchedLayer2OrderNumbers: string[] = [];

  for (const g of allOrders) {
    if (orderFilter && normKey(g.orderNumber) !== orderFilter) continue;
    if (buyerFilter && normKey(g.buyerName) !== buyerFilter) continue;

    const parentMatchesSearch =
      !q ||
      g.orderNumber.toLowerCase().includes(q) ||
      g.buyerName.toLowerCase().includes(q) ||
      g.teamLeaderName.toLowerCase().includes(q);

    // Filter child lines by Fabrics Type, Spinner's Name, Allocation Status, and search when needed
    const matchingItems = g.items.filter((it) => {
      if (fabFilter && normKey(it.fabricsType) !== fabFilter) return false;
      if (spinnerFilter && normKey(it.spinnersName) !== spinnerFilter) return false;
      if (statusFilter && normKey(it.allocationStatus) !== statusFilter) return false;
      if (q && !parentMatchesSearch && !lineMatchesSearch(it, q)) return false;
      return true;
    });

    if (matchingItems.length === 0) continue;

    if (q && matchingItems.some((it) => lineMatchesLayer2Only(it, q))) {
      matchedLayer2OrderNumbers.push(g.orderNumber);
    }

    // Recompute parent rollup strictly across visible child lines when child filters are active
    const childFilterActive = Boolean(
      fabFilter || spinnerFilter || statusFilter || (q && !parentMatchesSearch)
    );
    if (!childFilterActive) {
      filteredOrders.push(g);
    } else {
      let totalRq = 0;
      let totalAlc = 0;
      let totalBal = 0;
      let earliestIso = '';
      let earliestDisplay = '';
      let fallbackDisplay = '';
      for (const it of matchingItems) {
        totalRq += it.yarnRqQty;
        totalAlc += it.allocatedQty;
        totalBal += it.balance;
        if (it.actualRequisitionIso) {
          if (!earliestIso || it.actualRequisitionIso < earliestIso) {
            earliestIso = it.actualRequisitionIso;
            earliestDisplay = it.actualRequisitionDate;
          }
        } else if (!fallbackDisplay && it.actualRequisitionDate && it.actualRequisitionDate !== '—') {
          fallbackDisplay = it.actualRequisitionDate;
        }
      }
      const rRq = roundQty(totalRq);
      const rAlc = roundQty(totalAlc);
      const rBal = roundQty(totalBal);
      const pct = rRq > 0 ? Math.round((rAlc / rRq) * 1000) / 10 : rAlc > 0 ? 100 : 0;

      filteredOrders.push({
        ...g,
        actualRequisitionDate: earliestDisplay || fallbackDisplay || g.actualRequisitionDate,
        actualRequisitionIso: earliestIso || g.actualRequisitionIso,
        totalYarnRqQty: rRq,
        totalAllocatedQty: rAlc,
        totalBalance: rBal,
        allocationPct: pct,
        lineCount: matchingItems.length,
        items: matchingItems,
      });
    }
  }

  const dir = filters.sortDir === 'asc' ? 1 : -1;
  filteredOrders.sort((a, b) => {
    switch (filters.sortField) {
      case 'orderNumber':
        return COLLATOR.compare(a.orderNumber, b.orderNumber) * dir;
      case 'buyerName':
        return COLLATOR.compare(a.buyerName, b.buyerName) * dir;
      case 'teamLeaderName':
        return COLLATOR.compare(a.teamLeaderName, b.teamLeaderName) * dir;
      case 'actualRequisitionDate':
        return (a.actualRequisitionIso || '').localeCompare(b.actualRequisitionIso || '') * dir;
      case 'yarnRqQty':
        return (a.totalYarnRqQty - b.totalYarnRqQty) * dir;
      case 'allocatedQty':
        return (a.totalAllocatedQty - b.totalAllocatedQty) * dir;
      case 'balance':
        return (a.totalBalance - b.totalBalance) * dir;
      default:
        return COLLATOR.compare(b.orderNumber, a.orderNumber);
    }
  });

  return {
    kpisOverall,
    kpisFiltered: summarizeKpis(filteredOrders),
    facets: {
      orderNumbers: Array.from(orderSet).sort((a, b) => COLLATOR.compare(a, b)),
      buyers: Array.from(buyerSet).sort((a, b) => COLLATOR.compare(a, b)),
      fabricsTypes: Array.from(fabSet).sort((a, b) => COLLATOR.compare(a, b)),
      spinners: Array.from(spinnerSet).sort((a, b) => COLLATOR.compare(a, b)),
      allocationStatuses: Array.from(statusSet).sort((a, b) => COLLATOR.compare(a, b)),
    },
    filteredOrders,
    matchedLayer2OrderNumbers,
  };
}

// ============================================================================
// Excel Matrix Parser (Top-25 header detection, carry-forward, grouping)
// ============================================================================

function normHeader(h: unknown): string {
  return cleanText(h)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const HEADER_ALIASES: Record<keyof ParsedYarnAllocImportRow, string[]> = {
  actual_requisition_date: ['actualyarnrequisitiondate', 'actualrequisitiondate', 'requisitiondate', 'reqdate'],
  buyer: ['buyer', 'buyername', 'customer'],
  order_number: [
    'ordernumber',
    'orderno',
    'fabricbookingno',
    'fabricbookingnumber',
    'bookingno',
    'bookingnumber',
    'order',
    'ewo',
    'allocatedorderwa',
  ],
  fabrics_type: ['fabricstype', 'fabrictype', 'fabtype', 'fabrication'],
  fabric_shade: ['fabricshade', 'color', 'colour', 'shade'],
  fabric_gsm: ['fabricgsm', 'fgsm', 'gsm'],
  yarn_required: ['yarnrequired', 'yarndescription', 'requiredyarn', 'yarnreq', 'yarncategory'],
  lot_ref: ['lotref', 'lotreference', 'reflot'],
  allocated_yarn: ['allocatedyarn', 'yarnallocated', 'allocatedyarncount', 'yarncountphysical', 'physicalyarncount'],
  lot_no: ['lot', 'lotno', 'lotnumber', 'physicallot'],
  spinners_name: ['spinnersname', 'spinnername', 'spinner', 'spinners'],
  allocation_status: ['allocationstatus', 'allocstatus', 'status'],
  yarn_stock_status: ['yarnstockstatus', 'stockstatus'],
  yarn_delivery_status: ['yarndeliverystatus', 'deliverystatus'],
  proposed_allocation_date: ['proposedallocationdate', 'proposeddate'],
  allocation_date_range: [
    'allocationsartdatetoenddate', // exact legacy typo alias!
    'allocationstartdatetoenddate',
    'allocationdaterange',
    'starttoenddate',
    'allocationperiod',
    'allocationdate',
  ],
  allocation_no: ['allocationno', 'allocationnumber', 'allocno'],
  yarn_rq_qty: ['yarnrqqty', 'yarnrequiredqty', 'rqqty', 'reqqty', 'requiredqty'],
  allocated_qty: ['allocatedqty', 'allocationqty', 'alcqty', 'allocqty'],
  balance: ['balance', 'bal', 'yarnbalance'],
  remarks: ['remarks', 'remark', 'note', 'notes', 'comment'],
};

export function parseYarnAllocationMatrix(matrix: unknown[][]): ParsedYarnAllocMatrixResult {
  let headerRowIdx = -1;
  let bestScore = 0;

  const allAliasSet = new Set<string>();
  for (const list of Object.values(HEADER_ALIASES)) {
    for (const a of list) allAliasSet.add(a);
  }

  for (let r = 0; r < Math.min(25, matrix.length); r++) {
    const cells = matrix[r] ?? [];
    let score = 0;
    for (const c of cells) {
      const n = normHeader(c);
      if (n && allAliasSet.has(n)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      headerRowIdx = r;
    }
  }

  if (headerRowIdx < 0 || bestScore < 2) {
    return {
      headerRowIdx: -1,
      detectedHeaders: [],
      rawRowCount: 0,
      mergedDuplicateCount: 0,
      skippedRows: matrix.length,
      orderCount: 0,
      rows: [],
    };
  }

  const headerCells = (matrix[headerRowIdx] ?? []).map((h) => cleanText(h));
  const normHeaders = headerCells.map((h) => normHeader(h));
  const detectedHeaders = headerCells.filter(Boolean);

  // Map each canonical field to its column index
  const colIdx = {} as Record<keyof ParsedYarnAllocImportRow, number>;
  (Object.keys(HEADER_ALIASES) as Array<keyof ParsedYarnAllocImportRow>).forEach((field) => {
    const aliases = HEADER_ALIASES[field];
    let found = -1;
    for (const alias of aliases) {
      const idx = normHeaders.findIndex((h) => h === alias);
      if (idx >= 0) {
        found = idx;
        break;
      }
    }
    colIdx[field] = found;
  });

  // Check for separate Allocation Start / End Date columns (fallback to SCD Tentative Inhouse dates if no allocation date column exists)
  const allocStartCol = normHeaders.findIndex((h) => h === 'allocationstartdate' || h === 'startdate');
  const allocEndCol = normHeaders.findIndex((h) => h === 'allocationenddate' || h === 'enddate');
  const scdStartCol = normHeaders.findIndex((h) => h === 'scdtentativeyarninhousestartdate');
  const scdEndCol = normHeaders.findIndex((h) => h === 'scdtentativeyarninhouseenddate');
  const startDateCol =
    allocStartCol >= 0 ? allocStartCol : colIdx.allocation_date_range < 0 ? scdStartCol : -1;
  const endDateCol =
    allocEndCol >= 0 ? allocEndCol : colIdx.allocation_date_range < 0 ? scdEndCol : -1;

  const getCell = (cells: unknown[], field: keyof ParsedYarnAllocImportRow): unknown => {
    const idx = colIdx[field];
    return idx >= 0 ? cells[idx] : '';
  };

  interface GroupedAcc {
    row: ParsedYarnAllocImportRow;
    minDateIso: string;
    minDateDisplay: string;
    maxDateIso: string;
    maxDateDisplay: string;
    fallbackRange: string;
  }

  const grouped = new Map<string, GroupedAcc>();
  const orderSet = new Set<string>();
  let lastSeenOrderNumber = '';
  let lastSeenBuyer = '';
  let rawRowCount = 0;
  let mergedDuplicateCount = 0;
  let skippedRows = 0;

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const cells = matrix[r] ?? [];
    if (!cells.some((c) => cleanText(c) !== '')) {
      skippedRows++;
      continue;
    }

    const rawOrd = cleanText(getCell(cells, 'order_number'));
    const rawBuyer = cleanText(getCell(cells, 'buyer'));
    const joined = cells.map((c) => cleanText(c)).join(' ').toLowerCase();
    const reqText = cleanText(getCell(cells, 'actual_requisition_date'));
    const firstText = cleanText(cells.find((c) => cleanText(c) !== ''));
    const isTotalLabel = (s: string) => /^(grand\s*total|sub\s*-?\s*total|total)$/i.test(s) || /^(grand\s*total|sub\s*-?\s*total|total)\s*[:\-]/i.test(s);
    if (
      isTotalLabel(rawOrd) ||
      isTotalLabel(rawBuyer) ||
      isTotalLabel(reqText) ||
      (!rawOrd && isTotalLabel(firstText)) ||
      (!rawOrd && /\bgrand\s+total\b/i.test(joined))
    ) {
      skippedRows++;
      continue;
    }

    const orderNumber = rawOrd || lastSeenOrderNumber;
    if (!orderNumber) {
      skippedRows++;
      continue;
    }
    if (rawOrd) lastSeenOrderNumber = rawOrd;
    const buyer = rawBuyer || (rawOrd ? '' : lastSeenBuyer);
    if (rawBuyer) lastSeenBuyer = rawBuyer;

    rawRowCount++;

    const reqParsed = formatReqDate(getCell(cells, 'actual_requisition_date'));
    const fabricsType = cleanText(getCell(cells, 'fabrics_type'));
    const fabricShade = cleanText(getCell(cells, 'fabric_shade'));
    const fabricGsm = cleanText(getCell(cells, 'fabric_gsm'));
    const yarnRequired = cleanText(getCell(cells, 'yarn_required'));
    const lotRef = cleanText(getCell(cells, 'lot_ref'));
    const allocatedYarn = cleanText(getCell(cells, 'allocated_yarn'));
    const lotNo = cleanText(getCell(cells, 'lot_no'));
    const spinnersName = cleanText(getCell(cells, 'spinners_name'));
    const allocationStatus = cleanText(getCell(cells, 'allocation_status'));
    const yarnStockStatus = cleanText(getCell(cells, 'yarn_stock_status'));
    const yarnDeliveryStatus = cleanText(getCell(cells, 'yarn_delivery_status'));
    const propParsed = formatReqDate(getCell(cells, 'proposed_allocation_date'));
    const rangeText = cleanText(getCell(cells, 'allocation_date_range'));
    const allocationNo = cleanText(getCell(cells, 'allocation_no'));
    const remarks = cleanText(getCell(cells, 'remarks'));

    const rqQty = roundQty(parseAllocNumber(getCell(cells, 'yarn_rq_qty')));
    const alcQty = roundQty(parseAllocNumber(getCell(cells, 'allocated_qty')));
    const bal = computeLineBalance(rqQty, alcQty, getCell(cells, 'balance'));

    // Collect any allocation dates for min -> max range calculation
    const foundDates = extractDatesFromRangeText(rangeText);
    if (startDateCol >= 0) {
      const sd = parseFlexDate(cells[startDateCol]);
      if (sd) foundDates.push(sd);
    }
    if (endDateCol >= 0) {
      const ed = parseFlexDate(cells[endDateCol]);
      if (ed) foundDates.push(ed);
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

    const existing = grouped.get(key);
    if (!existing) {
      let minIso = '';
      let minDisp = '';
      let maxIso = '';
      let maxDisp = '';
      for (const d of foundDates) {
        if (!minIso || d.iso < minIso) {
          minIso = d.iso;
          minDisp = d.display;
        }
        if (!maxIso || d.iso > maxIso) {
          maxIso = d.iso;
          maxDisp = d.display;
        }
      }

      grouped.set(key, {
        row: {
          actual_requisition_date: reqParsed.iso || reqParsed.display === '—' ? reqParsed.iso : reqParsed.display,
          buyer,
          order_number: orderNumber,
          fabrics_type: fabricsType,
          fabric_shade: fabricShade,
          fabric_gsm: fabricGsm,
          yarn_required: yarnRequired,
          lot_ref: lotRef,
          allocated_yarn: allocatedYarn,
          lot_no: lotNo,
          spinners_name: spinnersName,
          allocation_status: allocationStatus,
          yarn_stock_status: yarnStockStatus,
          yarn_delivery_status: yarnDeliveryStatus,
          proposed_allocation_date: propParsed.iso || (propParsed.display === '—' ? '' : propParsed.display),
          allocation_date_range: rangeText || '-',
          allocation_no: allocationNo,
          yarn_rq_qty: rqQty,
          allocated_qty: alcQty,
          balance: bal,
          remarks,
        },
        minDateIso: minIso,
        minDateDisplay: minDisp,
        maxDateIso: maxIso,
        maxDateDisplay: maxDisp,
        fallbackRange: rangeText,
      });
      orderSet.add(normKey(orderNumber));
    } else {
      mergedDuplicateCount++;
      existing.row.yarn_rq_qty = roundQty(existing.row.yarn_rq_qty + rqQty);
      existing.row.allocated_qty = roundQty(existing.row.allocated_qty + alcQty);
      existing.row.balance = roundQty(existing.row.balance + bal);

      if (!existing.row.buyer && buyer) existing.row.buyer = buyer;
      if (!existing.row.yarn_required && yarnRequired) existing.row.yarn_required = yarnRequired;
      if (!existing.row.lot_ref && lotRef) existing.row.lot_ref = lotRef;
      if (!existing.row.allocation_status && allocationStatus) existing.row.allocation_status = allocationStatus;
      if (!existing.row.yarn_stock_status && yarnStockStatus) existing.row.yarn_stock_status = yarnStockStatus;
      if (!existing.row.yarn_delivery_status && yarnDeliveryStatus) existing.row.yarn_delivery_status = yarnDeliveryStatus;
      if (!existing.row.proposed_allocation_date && propParsed.iso) existing.row.proposed_allocation_date = propParsed.iso;
      if (!existing.row.allocation_no && allocationNo) existing.row.allocation_no = allocationNo;
      if (remarks && !existing.row.remarks.includes(remarks)) {
        existing.row.remarks = existing.row.remarks ? `${existing.row.remarks}; ${remarks}` : remarks;
      }

      // Keep earliest requisition date
      const existingReq = parseFlexDate(existing.row.actual_requisition_date);
      if (reqParsed.iso && (!existingReq || reqParsed.iso < existingReq.iso)) {
        existing.row.actual_requisition_date = reqParsed.iso;
      }

      // Expand min -> max allocation date range
      for (const d of foundDates) {
        if (!existing.minDateIso || d.iso < existing.minDateIso) {
          existing.minDateIso = d.iso;
          existing.minDateDisplay = d.display;
        }
        if (!existing.maxDateIso || d.iso > existing.maxDateIso) {
          existing.maxDateIso = d.iso;
          existing.maxDateDisplay = d.display;
        }
      }
      if (!existing.fallbackRange && rangeText) existing.fallbackRange = rangeText;
    }
  }

  const rows: ParsedYarnAllocImportRow[] = [];
  for (const acc of grouped.values()) {
    if (acc.minDateDisplay && acc.maxDateDisplay) {
      acc.row.allocation_date_range =
        acc.minDateIso === acc.maxDateIso
          ? acc.minDateDisplay
          : `${acc.minDateDisplay} to ${acc.maxDateDisplay}`;
    } else {
      acc.row.allocation_date_range = acc.fallbackRange || '-';
    }
    rows.push(acc.row);
  }

  return {
    headerRowIdx,
    detectedHeaders,
    rawRowCount,
    mergedDuplicateCount,
    skippedRows,
    orderCount: orderSet.size,
    rows,
  };
}
