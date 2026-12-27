/**
 * Epyllion Knitex Ltd. — Canonical Inventory Calculation Engine (V2)
 *
 * Shared types, exact calculations, O(1) cross-module lookup indexing,
 * status resolution, relational cascading filters, sorting, and Excel import/export
 * schemas for both Grey Fabric Stock and Grey Yarn Stock.
 */

export type InventorySubTab = 'fabric' | 'yarn';

export type FabricStockStatusFilter =
  | 'all'
  | 'active_stock'
  | 'high_stock'
  | 'zero_stock'
  | 'deficit';

export type FabricDateFilterMode = 'all' | 'specific' | 'month' | 'range';

export type FabricSortField =
  | 'orderNo'
  | 'status'
  | 'completionDate'
  | 'buyer'
  | 'received'
  | 'issued'
  | 'stock';

export type YarnStockStatusFilter =
  | 'all'
  | 'active_stock'
  | 'excess_issued'
  | 'pending_balance'
  | 'zero_stock';

export type YarnSortField =
  | 'orderNo'
  | 'status'
  | 'completionDate'
  | 'buyer'
  | 'required'
  | 'received'
  | 'issued'
  | 'stock'
  | 'balance';

export type SortDir = 'asc' | 'desc';

// ============================================================================
// EXACT EXCEL SCHEMAS
// ============================================================================

export const GREY_FABRIC_IMPORT_HEADERS = [
  'Code',
  'Order No.',
  'Buyer Name',
  'Fabrics Type',
  'Colour',
  'Fab Style',
  'Status',
  'Completion Date',
  'Net Received',
  'Net Issued',
  'Total Stock',
  'Double Count',
] as const;

export const GREY_FABRIC_EXPORT_HEADERS = [
  'Order Number',
  'Status',
  'Completion Date',
  'Buyer Name',
  'Colour',
  'Fabric Type',
  'Fabric Style',
  'Total Received (Kg)',
  'Total Issued (Kg)',
  'Total Stock (Kg)',
  'Order Net Received (Kg)',
  'Order Net Issued (Kg)',
  'Order Grey Stock (Kg)',
  'Issued %',
] as const;

export const GREY_YARN_TEMPLATE_HEADERS = [
  'Completion Date',
  'Buyer',
  'Status',
  'Allocated Order WA',
  'Physical Count',
  'Physical Lot',
  'Spinner',
  'Booking QTY',
  'Yarn Required',
  'Net Received',
  'Total Issued',
  'Excess Issued',
  'Total Stock QTY',
  'Issue Balance',
] as const;

export const GREY_YARN_SUMMARY_EXPORT_HEADERS = [
  'Allocated Order WA',
  'Status',
  'Completion Date',
  'Buyer',
  'Booking QTY',
  'Yarn Required',
  'Net Received',
  'Total Issued',
  'Excess Issued',
  'Total Stock QTY',
  'Issue Balance',
] as const;

// ============================================================================
// TYPES
// ============================================================================

export interface GreyFabricItem {
  id: string;
  orderNo: string;
  buyerName: string;
  ownerUnit: string;
  fabType: string;
  colour: string;
  fabStyle: string;
  status: string;
  completionDate: string; // DD-MMM-YYYY or ''
  completionIso: string; // YYYY-MM-DD or ''
  completionTs: number;
  netReceivedQty: number;
  netIssuedQty: number;
  stockQty: number;
  matchedGreyQty: number;
  code: string;
  doubleCount: string;
  customFields: Record<string, string>;
}

export interface GreyFabricOrderGroup {
  id: string;
  orderNo: string;
  status: string;
  statusSource: 'pmc' | 'knitting' | 'series' | 'file';
  completionDate: string; // DD-MMM-YYYY or ''
  completionIso: string; // YYYY-MM-DD or ''
  completionTs: number;
  buyerName: string;
  ownerUnits: string[];
  totalNetReceived: number;
  totalNetIssued: number;
  totalGreyStock: number;
  greyRequired: number; // Group rollup equals totalGreyStock per spec
  matchedOrderGreyQty: number; // Cross-module reference Grey QTY
  issuedPct: number;
  itemCount: number;
  colors: string[];
  fabTypes: string[];
  items: GreyFabricItem[];
}

export interface GreyFabricFilterState {
  search: string;
  orderNo: string;
  stockStatus: FabricStockStatusFilter;
  status: string;
  ownerUnit: string;
  buyer: string;
  fabType: string;
  color: string;
  dateMode: FabricDateFilterMode;
  dateSpecific: string; // YYYY-MM-DD
  dateMonth: string; // YYYY-MM
  dateFrom: string; // YYYY-MM-DD
  dateTo: string; // YYYY-MM-DD
  sortField: FabricSortField;
  sortDir: SortDir;
}

export interface GreyFabricKpis {
  totalOrders: number;
  totalItems: number;
  totalNetReceived: number;
  totalNetIssued: number;
  totalGreyStock: number;
  issuedPct: number;
  activeStockOrders: number;
  highStockOrders: number;
  zeroStockOrders: number;
  deficitOrders: number;
}

export interface GreyFabricFacets {
  statuses: string[];
  ownerUnits: string[];
  buyers: string[];
  fabTypes: string[];
  colors: string[];
  months: Array<{ value: string; label: string }>;
}

export interface GreyFabricPayload {
  generatedAt: string;
  lastSyncedAt: string;
  totalOrdersAll: number;
  totalItemsAll: number;
  totalFilteredOrders: number;
  totalFilteredItems: number;
  page: number;
  pageSize: number; // 0 means 'All'
  kpisOverall: GreyFabricKpis;
  kpisFiltered: GreyFabricKpis;
  facets: GreyFabricFacets;
  customColumns: string[];
  hasOwnerUnit: boolean;
  permissions: {
    canUploadExcel: boolean;
    canMutate: boolean;
    isAdmin: boolean;
  };
  orders: GreyFabricOrderGroup[];
}

export interface GreyYarnItem {
  id: string;
  orderNo: string;
  buyerName: string;
  status: string;
  completionDate: string; // DD-MMM-YYYY or ''
  completionIso: string;
  completionTs: number;
  physicalYarnCount: string;
  physicalYarnLot: string;
  spinner: string;
  bookingQty: number;
  yarnRequired: number;
  totalReceived: number;
  totalIssued: number;
  excessIssued: number;
  totalStockQty: number;
  issuedBalance: number;
}

export interface GreyYarnOrderGroup {
  id: string;
  orderNo: string;
  status: string;
  statusSource: 'pmc' | 'knitting' | 'default';
  completionDate: string;
  completionIso: string;
  completionTs: number;
  buyerName: string;
  totalBookingQty: number;
  totalYarnRequired: number;
  totalNetReceived: number;
  totalNetIssued: number;
  totalExcessIssued: number;
  totalStockQty: number;
  totalIssuedBalance: number;
  itemCount: number;
  spinners: string[];
  yarnCounts: string[];
  items: GreyYarnItem[];
}

export interface GreyYarnFilterState {
  search: string;
  orderNo: string;
  stockStatus: YarnStockStatusFilter;
  status: string;
  buyer: string;
  spinner: string;
  yarnCount: string;
  sortField: YarnSortField;
  sortDir: SortDir;
}

export interface GreyYarnKpis {
  totalOrders: number;
  totalItems: number;
  totalBookingQty: number;
  totalYarnRequired: number;
  totalNetReceived: number;
  totalNetIssued: number;
  totalExcessIssued: number;
  totalStockQty: number;
  totalIssuedBalance: number;
  activeStockOrders: number;
  excessIssuedOrders: number;
  pendingBalanceOrders: number;
  zeroStockOrders: number;
}

export interface GreyYarnFacets {
  statuses: string[];
  buyers: string[];
  spinners: string[];
  yarnCounts: string[];
}

export interface GreyYarnPayload {
  generatedAt: string;
  lastSyncedAt: string;
  totalOrdersAll: number;
  totalItemsAll: number;
  totalFilteredOrders: number;
  totalFilteredItems: number;
  page: number;
  pageSize: number; // 0 means 'All'
  kpisOverall: GreyYarnKpis;
  kpisFiltered: GreyYarnKpis;
  facets: GreyYarnFacets;
  permissions: {
    canUploadExcel: boolean;
    canMutate: boolean;
    isAdmin: boolean;
  };
  orders: GreyYarnOrderGroup[];
}

// ============================================================================
// CORE PARSING & FORMATTING HELPERS
// ============================================================================

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_MAP: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function cleanText(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export function isPlaceholderText(v: unknown): boolean {
  const s = cleanText(v).toLowerCase();
  if (!s) return true;
  return (
    s === '-' ||
    s === '--' ||
    s === '—' ||
    s === 'n/a' ||
    s === 'na' ||
    s === 'nil' ||
    s === 'none' ||
    s === 'null' ||
    s === 'undefined' ||
    s === 'unknown' ||
    s === 'unassigned' ||
    s === '0'
  );
}

/**
 * Safe numeric parser: strips commas, spaces, "kg"/"kgs", handles parenthetical negatives (123) -> -123.
 */
export function parseStockNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw === null || raw === undefined) return 0;
  let s = String(raw).replace(/\u00a0/g, ' ').trim();
  if (!s || s === '-' || s === '—' || s.toLowerCase() === 'n/a' || s.toLowerCase() === 'nil') {
    return 0;
  }
  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/\bkgs?\b/gi, '').replace(/,/g, '').replace(/\s+/g, '').trim();
  if (!s) return 0;
  const parsed = Number(s);
  if (!Number.isFinite(parsed)) return 0;
  return negative ? -Math.abs(parsed) : parsed;
}

export function hasNumericValue(raw: unknown): boolean {
  if (typeof raw === 'number') return Number.isFinite(raw);
  if (raw === null || raw === undefined) return false;
  const s = String(raw).replace(/\u00a0/g, ' ').trim();
  if (!s || s === '-' || s === '—' || s.toLowerCase() === 'n/a' || s.toLowerCase() === 'nil') {
    return false;
  }
  const stripped = s
    .replace(/^\((.*)\)$/, '-$1')
    .replace(/\bkgs?\b/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '');
  return stripped !== '' && Number.isFinite(Number(stripped));
}

export function roundIntKg(n: number): number {
  return Number.isFinite(n) ? Math.round(n) : 0;
}

export function formatIntKg(n: number): string {
  return roundIntKg(n).toLocaleString('en-US');
}

/**
 * Exact Yarn number formatting: commas with 0 decimals for integers and up to 2 decimals if fractional.
 */
export function formatYarnNumber(val: number): string {
  const n = Number.isFinite(val) ? val : 0;
  if (Math.abs(n % 1) > 0.001) {
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return Math.round(n).toLocaleString('en-US');
}

function makeDateResult(year: number, monthIdx: number, day: number): {
  display: string;
  iso: string;
  ts: number;
} {
  if (
    !Number.isInteger(year) ||
    year < 1990 ||
    year > 2100 ||
    monthIdx < 0 ||
    monthIdx > 11 ||
    day < 1 ||
    day > 31
  ) {
    return { display: '', iso: '', ts: 0 };
  }
  const dt = new Date(Date.UTC(year, monthIdx, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== monthIdx || dt.getUTCDate() !== day) {
    return { display: '', iso: '', ts: 0 };
  }
  const dd = String(day).padStart(2, '0');
  const mm = String(monthIdx + 1).padStart(2, '0');
  return {
    display: `${dd}-${MONTHS[monthIdx]}-${year}`,
    iso: `${year}-${mm}-${dd}`,
    ts: dt.getTime(),
  };
}

export function parseInventoryDate(raw: unknown): {
  display: string;
  iso: string;
  ts: number;
} {
  if (raw === null || raw === undefined || raw === '') return { display: '', iso: '', ts: 0 };

  // Excel serial number (e.g. 45900)
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    const excelEpoch = Date.UTC(1899, 11, 30);
    const dt = new Date(excelEpoch + Math.round(raw) * 86_400_000);
    return makeDateResult(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return makeDateResult(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate());
  }

  const s = cleanText(raw);
  if (!s || isPlaceholderText(s)) return { display: '', iso: '', ts: 0 };

  // Numeric string Excel serial
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const num = Number(s);
    if (num > 20000 && num < 80000) {
      const excelEpoch = Date.UTC(1899, 11, 30);
      const dt = new Date(excelEpoch + Math.round(num) * 86_400_000);
      return makeDateResult(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
    }
  }

  // ISO YYYY-MM-DD (optionally with time)
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return makeDateResult(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }

  // DD-MMM-YYYY or DD MMM YY
  const alphaMatch = s.match(/^(\d{1,2})[\s\-\/]+([A-Za-z]{3,9})[\s\-\/]+(\d{2,4})/);
  if (alphaMatch) {
    const mon = MONTH_MAP[alphaMatch[2].toLowerCase().slice(0, 4)] ?? MONTH_MAP[alphaMatch[2].toLowerCase().slice(0, 3)];
    if (mon !== undefined) {
      let yr = Number(alphaMatch[3]);
      if (yr < 100) yr += 2000;
      return makeDateResult(yr, mon, Number(alphaMatch[1]));
    }
  }

  // DD/MM/YYYY or MM/DD/YYYY (prefer DD/MM/YYYY unless middle > 12)
  const slashMatch = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/);
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    let yr = Number(slashMatch[3]);
    if (yr < 100) yr += 2000;
    if (p1 > 12 && p2 <= 12) return makeDateResult(yr, p2 - 1, p1);
    if (p2 > 12 && p1 <= 12) return makeDateResult(yr, p1 - 1, p2);
    return makeDateResult(yr, p2 - 1, p1);
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return makeDateResult(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return { display: '', iso: '', ts: 0 };
}

export function formatMonthLabel(ym: string): string {
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  const idx = Number(m[2]) - 1;
  return `${MONTHS[idx] ?? m[2]} ${m[1]}`;
}

// ============================================================================
// NORMALIZED ORDER KEYS & O(1) CROSS-MODULE LOOKUP INDEX
// ============================================================================

/**
 * Generates normalized O(1) lookup keys:
 * 1. raw lowercase trimmed
 * 2. leading-zero stripped
 * 3. alphanumeric-only
 * 4. base order before suffix (-add-1, /1, etc.)
 * 5. leading 5–8 digit sequence
 */
export function normalizeOrderLookupKeys(orderNo: unknown): string[] {
  const raw = cleanText(orderNo).toLowerCase();
  if (!raw || raw === '-' || raw === '—' || raw === 'n/a' || raw === 'unknown') return [];

  const keys = new Set<string>();
  keys.add(raw);

  const noLeadingZeros = raw.replace(/^0+/, '');
  if (noLeadingZeros) keys.add(noLeadingZeros);

  const alnum = raw.replace(/[^a-z0-9]/g, '');
  if (alnum) keys.add(alnum);
  const alnumNoZero = alnum.replace(/^0+/, '');
  if (alnumNoZero) keys.add(alnumNoZero);

  // Strip common suffixes like -add-1, -rev-1, /1, /a, _1
  const base = raw
    .replace(/([-\s/_]+(?:add|rev|sub|ext|part|lot|r)[-\s/_]*\d*)$/i, '')
    .replace(/[\/\-]\d{1,2}$/i, '')
    .trim();
  if (base && base !== raw) {
    keys.add(base);
    const baseNoZero = base.replace(/^0+/, '');
    if (baseNoZero) keys.add(baseNoZero);
    const baseAlnum = base.replace(/[^a-z0-9]/g, '');
    if (baseAlnum) keys.add(baseAlnum);
  }

  // Leading 5–8 digit sequence
  const leadDigits = raw.match(/^\D*(\d{5,8})\b/) ?? raw.match(/(\d{5,8})/);
  if (leadDigits) {
    keys.add(leadDigits[1]);
    keys.add(leadDigits[1].replace(/^0+/, ''));
  }

  return Array.from(keys).filter(Boolean);
}

export function extractOrderSeries(orderNo: string): number | null {
  const cleaned = cleanText(orderNo).replace(/^0+/, '');
  const match = cleaned.match(/(\d{2,})/);
  if (!match) return null;
  const twoDigits = Number(match[1].slice(0, 2));
  return Number.isFinite(twoDigits) ? twoDigits : null;
}

export function normalizeSpecToken(val: unknown): string {
  return cleanText(val).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export interface CrossModuleOrderRef {
  status: string;
  buyerName: string;
  completionDate: string; // DD-MMM-YYYY or ''
  greyQtyTotal: number;
}

export interface InventoryCrossIndex {
  pmcByKey: Map<string, CrossModuleOrderRef>;
  knittingByKey: Map<string, CrossModuleOrderRef>;
  greyByOrderColorFab: Map<string, number>;
  greyByOrderColor: Map<string, number>;
  greyByOrder: Map<string, number>;
}

export interface CrossSourceRunningRow {
  order_no?: unknown;
  buyer_name?: unknown;
  knit_end_date?: unknown;
  knit_start_date?: unknown;
  grey_qty?: unknown;
  req_qty?: unknown;
  production?: unknown;
  knit_balance?: unknown;
  items?: unknown;
}

export interface CrossSourcePmcRow {
  order_no?: unknown;
  buyer_name?: unknown;
  closed_date?: unknown;
  status?: unknown;
  color?: unknown;
  fab_type?: unknown;
  grey_qty?: unknown;
  req_qty?: unknown;
}

function inferRunningCondition(row: CrossSourceRunningRow): string {
  const items = Array.isArray(row.items) ? (row.items as Array<Record<string, unknown>>) : [];
  if (items.length > 0) {
    let anyRunning = false;
    let allComplete = true;
    for (const it of items) {
      const cond = cleanText(it.condition).toLowerCase();
      if (cond === 'running') {
        anyRunning = true;
        allComplete = false;
      } else if (cond !== 'complete' && cond !== 'completed' && cond !== 'closed') {
        allComplete = false;
      }
    }
    if (allComplete && items.length > 0) return 'Complete';
    if (anyRunning) return 'Running';
  }
  const grey = parseStockNumber(row.grey_qty) || parseStockNumber(row.req_qty);
  const prod = parseStockNumber(row.production);
  const bal = row.knit_balance !== undefined && row.knit_balance !== null && row.knit_balance !== ''
    ? parseStockNumber(row.knit_balance)
    : Math.max(0, grey - prod);
  if (grey > 0 && bal <= 0 && prod >= grey * 0.98) return 'Complete';
  if (prod > 0) return 'Running';
  return 'Pending';
}

export function buildInventoryCrossIndex(
  runningRows: CrossSourceRunningRow[],
  pmcRows: CrossSourcePmcRow[]
): InventoryCrossIndex {
  const pmcByKey = new Map<string, CrossModuleOrderRef>();
  const knittingByKey = new Map<string, CrossModuleOrderRef>();
  const greyByOrderColorFab = new Map<string, number>();
  const greyByOrderColor = new Map<string, number>();
  const greyByOrder = new Map<string, number>();

  const addQty = (map: Map<string, number>, key: string, qty: number) => {
    if (!key || qty <= 0) return;
    map.set(key, (map.get(key) ?? 0) + qty);
  };

  // Index Running Orders (Knitting Status) first — higher priority for Buyer & Grey QTY
  for (const row of runningRows) {
    const orderNo = cleanText(row.order_no);
    const keys = normalizeOrderLookupKeys(orderNo);
    if (keys.length === 0) continue;

    const buyer = isPlaceholderText(row.buyer_name) ? '' : cleanText(row.buyer_name);
    const endDate = parseInventoryDate(row.knit_end_date);
    const startDate = parseInventoryDate(row.knit_start_date);
    const compDate = endDate.display || startDate.display || '';
    const condition = inferRunningCondition(row);

    const items = Array.isArray(row.items) ? (row.items as Array<Record<string, unknown>>) : [];
    let orderGrey = 0;

    if (items.length > 0) {
      for (const it of items) {
        const itGrey = parseStockNumber(it.greyQty ?? it.grey_qty) || parseStockNumber(it.reqQty ?? it.req_qty);
        if (itGrey <= 0) continue;
        orderGrey += itGrey;
        const c = normalizeSpecToken(it.color ?? it.colour);
        const f = normalizeSpecToken(it.fabType ?? it.fab_type);
        for (const k of keys) {
          if (c && f) addQty(greyByOrderColorFab, `${k}|${c}|${f}`, itGrey);
          if (c) addQty(greyByOrderColor, `${k}|${c}`, itGrey);
        }
      }
    } else {
      orderGrey = parseStockNumber(row.grey_qty) || parseStockNumber(row.req_qty);
    }

    for (const k of keys) {
      if (orderGrey > 0) addQty(greyByOrder, k, orderGrey);
      const prev = knittingByKey.get(k);
      if (!prev) {
        knittingByKey.set(k, {
          status: condition,
          buyerName: buyer,
          completionDate: compDate,
          greyQtyTotal: orderGrey,
        });
      } else {
        if (!prev.buyerName && buyer) prev.buyerName = buyer;
        if (!prev.completionDate && compDate) prev.completionDate = compDate;
        prev.greyQtyTotal += orderGrey;
        if (condition === 'Running') prev.status = 'Running';
      }
    }
  }

  // Index Textile Close By PMC (fallback for Buyer & Grey QTY, top priority for Status)
  for (const row of pmcRows) {
    const orderNo = cleanText(row.order_no);
    const keys = normalizeOrderLookupKeys(orderNo);
    if (keys.length === 0) continue;

    const buyer = isPlaceholderText(row.buyer_name) ? '' : cleanText(row.buyer_name);
    const compDate = parseInventoryDate(row.closed_date).display;
    const rowGrey = parseStockNumber(row.grey_qty) || parseStockNumber(row.req_qty);
    const c = normalizeSpecToken(row.color);
    const f = normalizeSpecToken(row.fab_type);

    for (const k of keys) {
      // Only add PMC grey qty lookup if Knitting Status did not already supply this order
      if (!knittingByKey.has(k) && rowGrey > 0) {
        addQty(greyByOrder, k, rowGrey);
        if (c && f) addQty(greyByOrderColorFab, `${k}|${c}|${f}`, rowGrey);
        if (c) addQty(greyByOrderColor, `${k}|${c}`, rowGrey);
      }

      const prev = pmcByKey.get(k);
      if (!prev) {
        pmcByKey.set(k, {
          status: 'Textile Close',
          buyerName: buyer,
          completionDate: compDate,
          greyQtyTotal: rowGrey,
        });
      } else {
        if (!prev.buyerName && buyer) prev.buyerName = buyer;
        if (!prev.completionDate && compDate) prev.completionDate = compDate;
        prev.greyQtyTotal += rowGrey;
      }
    }
  }

  return { pmcByKey, knittingByKey, greyByOrderColorFab, greyByOrderColor, greyByOrder };
}

function lookupCrossRef(
  orderNo: string,
  map: Map<string, CrossModuleOrderRef>
): CrossModuleOrderRef | undefined {
  for (const k of normalizeOrderLookupKeys(orderNo)) {
    const hit = map.get(k);
    if (hit) return hit;
  }
  return undefined;
}

function lookupGreyQty(
  index: InventoryCrossIndex,
  orderNo: string,
  colour?: string,
  fabType?: string
): number {
  const keys = normalizeOrderLookupKeys(orderNo);
  const c = normalizeSpecToken(colour);
  const f = normalizeSpecToken(fabType);

  if (c && f) {
    for (const k of keys) {
      const hit = index.greyByOrderColorFab.get(`${k}|${c}|${f}`);
      if (hit && hit > 0) return hit;
    }
  }
  if (c) {
    for (const k of keys) {
      const hit = index.greyByOrderColor.get(`${k}|${c}`);
      if (hit && hit > 0) return hit;
    }
  }
  for (const k of keys) {
    const hit = index.greyByOrder.get(k);
    if (hit && hit > 0) return hit;
  }
  return 0;
}

// ============================================================================
// VIEW A — GREY FABRIC STOCK ENGINE
// ============================================================================

export function buildGreyFabricGroups(
  rawRows: Array<Record<string, unknown>>,
  crossIndex: InventoryCrossIndex
): { groups: GreyFabricOrderGroup[]; customColumns: string[]; hasOwnerUnit: boolean } {
  const byOrderKey = new Map<string, { orderNo: string; items: GreyFabricItem[] }>();
  const customColSet = new Set<string>();
  let hasOwnerUnit = false;

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const orderNo = cleanText(r.order_no ?? r.orderNo);
    if (!orderNo) continue;

    const netReceived = roundIntKg(parseStockNumber(r.net_received_qty ?? r.netReceivedQty));
    const netIssued = roundIntKg(parseStockNumber(r.net_issued_qty ?? r.netIssuedQty));
    const rawStock = r.stock_qty ?? r.stockQty;
    const stockQty = hasNumericValue(rawStock)
      ? roundIntKg(parseStockNumber(rawStock))
      : Math.max(0, netReceived - netIssued);

    const parsedDate = parseInventoryDate(r.completion_date ?? r.completionDate);
    const ownerUnit = cleanText(r.owner_unit ?? r.ownerUnit);
    if (ownerUnit && !isPlaceholderText(ownerUnit)) hasOwnerUnit = true;

    const colour = cleanText(r.colour ?? r.color) || '—';
    const fabType = cleanText(r.fab_type ?? r.fabType) || '—';
    const fabStyle = cleanText(r.fab_style ?? r.fabStyle) || '—';
    const buyerName = cleanText(r.buyer_name ?? r.buyerName);
    const status = cleanText(r.status);

    const customFields: Record<string, string> = {};
    const rawCustom = r.custom_fields ?? r.customFields;
    if (rawCustom && typeof rawCustom === 'object' && !Array.isArray(rawCustom)) {
      for (const [k, v] of Object.entries(rawCustom as Record<string, unknown>)) {
        const key = cleanText(k);
        if (!key) continue;
        customColSet.add(key);
        customFields[key] = cleanText(v);
      }
    }

    const uploadedMatchedGrey = parseStockNumber(r.matched_grey_qty ?? r.matchedGreyQty);
    const crossGrey = lookupGreyQty(crossIndex, orderNo, colour, fabType);

    const item: GreyFabricItem = {
      id: cleanText(r.id) || `gf-${i + 1}`,
      orderNo,
      buyerName,
      ownerUnit,
      fabType,
      colour,
      fabStyle,
      status,
      completionDate: parsedDate.display,
      completionIso: parsedDate.iso,
      completionTs: parsedDate.ts,
      netReceivedQty: netReceived,
      netIssuedQty: netIssued,
      stockQty,
      matchedGreyQty: roundIntKg(crossGrey > 0 ? crossGrey : uploadedMatchedGrey),
      code: cleanText(r.code),
      doubleCount: cleanText(r.double_count ?? r.doubleCount),
      customFields,
    };

    const groupKey = orderNo.toLowerCase();
    const bucket = byOrderKey.get(groupKey);
    if (!bucket) {
      byOrderKey.set(groupKey, { orderNo, items: [item] });
    } else {
      bucket.items.push(item);
    }
  }

  const groups: GreyFabricOrderGroup[] = [];

  for (const [, bucket] of byOrderKey) {
    const items = bucket.items;
    const orderNo = bucket.orderNo;

    // Backfill placeholder status, buyerName, completionDate from siblings in same order group
    const firstValidBuyer = items.find((it) => !isPlaceholderText(it.buyerName))?.buyerName ?? '';
    const firstValidStatus = items.find((it) => !isPlaceholderText(it.status))?.status ?? '';

    // Pick dominant completionDate (most frequent valid DD-MMM-YYYY; ties broken by latest ts)
    const dateFreq = new Map<string, { display: string; iso: string; ts: number; count: number }>();
    for (const it of items) {
      if (!it.completionDate) continue;
      const prev = dateFreq.get(it.completionDate);
      if (!prev) {
        dateFreq.set(it.completionDate, {
          display: it.completionDate,
          iso: it.completionIso,
          ts: it.completionTs,
          count: 1,
        });
      } else {
        prev.count++;
      }
    }
    const dominantDate = Array.from(dateFreq.values()).sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.ts - a.ts;
    })[0];

    // Cross-module enrichment
    const pmcRef = lookupCrossRef(orderNo, crossIndex.pmcByKey);
    const knitRef = lookupCrossRef(orderNo, crossIndex.knittingByKey);

    let resolvedStatus = 'Running';
    let statusSource: GreyFabricOrderGroup['statusSource'] = 'file';
    if (pmcRef) {
      resolvedStatus = 'Textile Close';
      statusSource = 'pmc';
    } else if (knitRef?.status) {
      resolvedStatus = knitRef.status;
      statusSource = 'knitting';
    } else {
      const series = extractOrderSeries(orderNo);
      if (series === null || series < 27) {
        resolvedStatus = 'Unknown';
        statusSource = 'series';
      } else {
        resolvedStatus = firstValidStatus || 'Running';
        statusSource = firstValidStatus ? 'file' : 'series';
      }
    }

    const resolvedBuyer =
      (firstValidBuyer && !isPlaceholderText(firstValidBuyer) ? firstValidBuyer : '') ||
      knitRef?.buyerName ||
      pmcRef?.buyerName ||
      'Unassigned';

    const resolvedCompDate = dominantDate?.display || knitRef?.completionDate || pmcRef?.completionDate || '';
    const resolvedCompParsed = parseInventoryDate(resolvedCompDate);

    let totalNetReceived = 0;
    let totalNetIssued = 0;
    let totalGreyStock = 0;
    const unitSet = new Set<string>();
    const colorSet = new Set<string>();
    const fabTypeSet = new Set<string>();

    for (const it of items) {
      if (isPlaceholderText(it.buyerName)) it.buyerName = resolvedBuyer;
      if (isPlaceholderText(it.status)) it.status = resolvedStatus;
      if (!it.completionDate && resolvedCompParsed.display) {
        it.completionDate = resolvedCompParsed.display;
        it.completionIso = resolvedCompParsed.iso;
        it.completionTs = resolvedCompParsed.ts;
      }
      totalNetReceived += it.netReceivedQty;
      totalNetIssued += it.netIssuedQty;
      totalGreyStock += it.stockQty;
      if (it.ownerUnit && !isPlaceholderText(it.ownerUnit)) unitSet.add(it.ownerUnit);
      if (it.colour && it.colour !== '—') colorSet.add(it.colour);
      if (it.fabType && it.fabType !== '—') fabTypeSet.add(it.fabType);
    }

    totalNetReceived = roundIntKg(totalNetReceived);
    totalNetIssued = roundIntKg(totalNetIssued);
    totalGreyStock = roundIntKg(totalGreyStock);
    const issuedPct =
      totalNetReceived > 0 ? Math.round((totalNetIssued / totalNetReceived) * 100) : 0;
    const matchedOrderGreyQty = roundIntKg(lookupGreyQty(crossIndex, orderNo));

    groups.push({
      id: items[0].id || orderNo,
      orderNo,
      status: resolvedStatus,
      statusSource,
      completionDate: resolvedCompParsed.display,
      completionIso: resolvedCompParsed.iso,
      completionTs: resolvedCompParsed.ts,
      buyerName: resolvedBuyer,
      ownerUnits: Array.from(unitSet).sort(COLLATOR.compare),
      totalNetReceived,
      totalNetIssued,
      totalGreyStock,
      greyRequired: totalGreyStock, // Preserved exact rollup spec
      matchedOrderGreyQty,
      issuedPct,
      itemCount: items.length,
      colors: Array.from(colorSet).sort(COLLATOR.compare),
      fabTypes: Array.from(fabTypeSet).sort(COLLATOR.compare),
      items,
    });
  }

  return {
    groups,
    customColumns: Array.from(customColSet),
    hasOwnerUnit,
  };
}

export function computeGreyFabricKpis(orders: GreyFabricOrderGroup[]): GreyFabricKpis {
  let totalItems = 0;
  let totalNetReceived = 0;
  let totalNetIssued = 0;
  let totalGreyStock = 0;
  let activeStockOrders = 0;
  let highStockOrders = 0;
  let zeroStockOrders = 0;
  let deficitOrders = 0;

  for (const o of orders) {
    totalItems += o.itemCount;
    totalNetReceived += o.totalNetReceived;
    totalNetIssued += o.totalNetIssued;
    totalGreyStock += o.totalGreyStock;
    if (o.totalGreyStock > 0) activeStockOrders++;
    if (o.totalGreyStock >= 1000) highStockOrders++;
    if (o.totalGreyStock === 0) zeroStockOrders++;
    if (o.totalGreyStock < 0) deficitOrders++;
  }

  totalNetReceived = roundIntKg(totalNetReceived);
  totalNetIssued = roundIntKg(totalNetIssued);
  totalGreyStock = roundIntKg(totalGreyStock);
  const issuedPct =
    totalNetReceived > 0 ? Math.round((totalNetIssued / totalNetReceived) * 100) : 0;

  return {
    totalOrders: orders.length,
    totalItems,
    totalNetReceived,
    totalNetIssued,
    totalGreyStock,
    issuedPct,
    activeStockOrders,
    highStockOrders,
    zeroStockOrders,
    deficitOrders,
  };
}

function matchesFabricDate(o: GreyFabricOrderGroup, f: GreyFabricFilterState): boolean {
  if (f.dateMode === 'all') return true;
  if (!o.completionIso) return false;
  if (f.dateMode === 'specific') {
    return !f.dateSpecific || o.completionIso === f.dateSpecific;
  }
  if (f.dateMode === 'month') {
    return !f.dateMonth || o.completionIso.slice(0, 7) === f.dateMonth;
  }
  if (f.dateMode === 'range') {
    if (f.dateFrom && o.completionIso < f.dateFrom) return false;
    if (f.dateTo && o.completionIso > f.dateTo) return false;
    return true;
  }
  return true;
}

function matchesFabricStockStatus(
  o: GreyFabricOrderGroup,
  st: FabricStockStatusFilter
): boolean {
  if (st === 'all') return true;
  if (st === 'active_stock') return o.totalGreyStock > 0;
  if (st === 'high_stock') return o.totalGreyStock >= 1000;
  if (st === 'zero_stock') return o.totalGreyStock === 0;
  if (st === 'deficit') return o.totalGreyStock < 0;
  return true;
}

function matchesFabricGlobalSearch(o: GreyFabricOrderGroup, q: string): boolean {
  if (!q) return true;
  if (
    o.orderNo.toLowerCase().includes(q) ||
    o.status.toLowerCase().includes(q) ||
    o.buyerName.toLowerCase().includes(q) ||
    o.completionDate.toLowerCase().includes(q) ||
    String(o.totalNetReceived).includes(q) ||
    String(o.totalNetIssued).includes(q) ||
    String(o.totalGreyStock).includes(q) ||
    o.ownerUnits.some((u) => u.toLowerCase().includes(q))
  ) {
    return true;
  }
  return o.items.some(
    (it) =>
      it.colour.toLowerCase().includes(q) ||
      it.fabType.toLowerCase().includes(q) ||
      it.fabStyle.toLowerCase().includes(q) ||
      it.ownerUnit.toLowerCase().includes(q) ||
      String(it.netReceivedQty).includes(q) ||
      String(it.netIssuedQty).includes(q) ||
      String(it.stockQty).includes(q) ||
      Object.values(it.customFields).some((v) => v.toLowerCase().includes(q))
  );
}

export function computeGreyFabricFaceted(
  allOrders: GreyFabricOrderGroup[],
  filters: GreyFabricFilterState
): {
  filteredOrders: GreyFabricOrderGroup[];
  kpisOverall: GreyFabricKpis;
  kpisFiltered: GreyFabricKpis;
  facets: GreyFabricFacets;
} {
  const q = filters.search.trim().toLowerCase();
  const orderQ = filters.orderNo.trim().toLowerCase();

  const matches = (
    o: GreyFabricOrderGroup,
    exclude?: 'status' | 'ownerUnit' | 'buyer' | 'fabType' | 'color'
  ): boolean => {
    if (orderQ && !o.orderNo.toLowerCase().includes(orderQ)) return false;
    if (q && !matchesFabricGlobalSearch(o, q)) return false;
    if (!matchesFabricStockStatus(o, filters.stockStatus)) return false;
    if (!matchesFabricDate(o, filters)) return false;
    if (exclude !== 'status' && filters.status && o.status !== filters.status) return false;
    if (
      exclude !== 'ownerUnit' &&
      filters.ownerUnit &&
      !o.ownerUnits.includes(filters.ownerUnit)
    ) {
      return false;
    }
    if (exclude !== 'buyer' && filters.buyer && o.buyerName !== filters.buyer) return false;
    if (exclude !== 'fabType' && filters.fabType && !o.fabTypes.includes(filters.fabType)) {
      return false;
    }
    if (exclude !== 'color' && filters.color && !o.colors.includes(filters.color)) return false;
    return true;
  };

  const statusSet = new Set<string>();
  const unitSet = new Set<string>();
  const buyerSet = new Set<string>();
  const fabTypeSet = new Set<string>();
  const colorSet = new Set<string>();
  const monthSet = new Set<string>();
  const filtered: GreyFabricOrderGroup[] = [];

  for (const o of allOrders) {
    if (o.completionIso) monthSet.add(o.completionIso.slice(0, 7));
    if (matches(o, 'status') && o.status) statusSet.add(o.status);
    if (matches(o, 'ownerUnit')) o.ownerUnits.forEach((u) => unitSet.add(u));
    if (matches(o, 'buyer') && o.buyerName) buyerSet.add(o.buyerName);
    if (matches(o, 'fabType')) o.fabTypes.forEach((ft) => fabTypeSet.add(ft));
    if (matches(o, 'color')) o.colors.forEach((c) => colorSet.add(c));
    if (matches(o)) filtered.push(o);
  }

  const dir = filters.sortDir === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    switch (filters.sortField) {
      case 'orderNo':
        return COLLATOR.compare(a.orderNo, b.orderNo) * dir;
      case 'status':
        return COLLATOR.compare(a.status, b.status) * dir;
      case 'completionDate':
        return (a.completionTs - b.completionTs) * dir;
      case 'buyer':
        return COLLATOR.compare(a.buyerName, b.buyerName) * dir;
      case 'received':
        return (a.totalNetReceived - b.totalNetReceived) * dir;
      case 'issued':
        return (a.totalNetIssued - b.totalNetIssued) * dir;
      case 'stock':
      default:
        return (a.totalGreyStock - b.totalGreyStock) * dir;
    }
  });

  const months = Array.from(monthSet)
    .sort((a, b) => b.localeCompare(a))
    .map((m) => ({ value: m, label: formatMonthLabel(m) }));

  return {
    filteredOrders: filtered,
    kpisOverall: computeGreyFabricKpis(allOrders),
    kpisFiltered: computeGreyFabricKpis(filtered),
    facets: {
      statuses: Array.from(statusSet).sort(COLLATOR.compare),
      ownerUnits: Array.from(unitSet).sort(COLLATOR.compare),
      buyers: Array.from(buyerSet).sort(COLLATOR.compare),
      fabTypes: Array.from(fabTypeSet).sort(COLLATOR.compare),
      colors: Array.from(colorSet).sort(COLLATOR.compare),
      months,
    },
  };
}

// ============================================================================
// VIEW B — GREY YARN STOCK ENGINE
// ============================================================================

export function buildGreyYarnGroups(
  rawRows: Array<Record<string, unknown>>,
  crossIndex: InventoryCrossIndex
): GreyYarnOrderGroup[] {
  const byOrderKey = new Map<string, { orderNo: string; items: GreyYarnItem[] }>();

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const orderNo = cleanText(r.order_no ?? r.orderNo);
    if (!orderNo) continue;

    const bookingQty = parseStockNumber(r.booking_qty ?? r.bookingQty);
    const totalReceived = parseStockNumber(r.total_received ?? r.totalReceived);
    const totalIssued = parseStockNumber(r.total_issued ?? r.totalIssued);

    const rawYarnReq = r.yarn_required ?? r.yarnRequired;
    const yarnRequired = hasNumericValue(rawYarnReq)
      ? parseStockNumber(rawYarnReq)
      : bookingQty || 0;

    const rawExcess = r.excess_issued ?? r.excessIssued;
    const excessIssued =
      yarnRequired > 0
        ? hasNumericValue(rawExcess) && parseStockNumber(rawExcess) > 0
          ? parseStockNumber(rawExcess)
          : totalIssued > yarnRequired
          ? totalIssued - yarnRequired
          : 0
        : 0;

    const rawStock = r.total_stock_qty ?? r.totalStockQty;
    const totalStockQty = hasNumericValue(rawStock)
      ? parseStockNumber(rawStock)
      : Math.max(0, totalReceived - totalIssued);

    const rawBal = r.issued_balance ?? r.issuedBalance;
    const issuedBalance =
      yarnRequired > 0
        ? hasNumericValue(rawBal)
          ? Math.max(0, parseStockNumber(rawBal))
          : Math.max(0, yarnRequired - totalIssued)
        : 0;

    const parsedDate = parseInventoryDate(r.completion_date ?? r.completionDate);

    const item: GreyYarnItem = {
      id: cleanText(r.id) || `gy-${i + 1}`,
      orderNo,
      buyerName: cleanText(r.buyer_name ?? r.buyerName),
      status: cleanText(r.status),
      completionDate: parsedDate.display,
      completionIso: parsedDate.iso,
      completionTs: parsedDate.ts,
      physicalYarnCount: cleanText(r.physical_yarn_count ?? r.physicalYarnCount) || '—',
      physicalYarnLot: cleanText(r.physical_yarn_lot ?? r.physicalYarnLot) || '—',
      spinner: cleanText(r.spinner) || '—',
      bookingQty,
      yarnRequired,
      totalReceived,
      totalIssued,
      excessIssued,
      totalStockQty,
      issuedBalance,
    };

    const key = orderNo.toLowerCase();
    const bucket = byOrderKey.get(key);
    if (!bucket) {
      byOrderKey.set(key, { orderNo, items: [item] });
    } else {
      bucket.items.push(item);
    }
  }

  const groups: GreyYarnOrderGroup[] = [];

  for (const [, bucket] of byOrderKey) {
    const items = bucket.items;
    const orderNo = bucket.orderNo;

    const firstValidBuyer = items.find((it) => !isPlaceholderText(it.buyerName))?.buyerName ?? '';
    const firstValidStatus = items.find((it) => !isPlaceholderText(it.status))?.status ?? '';
    const firstValidDate = items.find((it) => it.completionDate)?.completionDate ?? '';

    const pmcRef = lookupCrossRef(orderNo, crossIndex.pmcByKey);
    const knitRef = lookupCrossRef(orderNo, crossIndex.knittingByKey);

    let resolvedStatus = firstValidStatus || 'Running';
    let statusSource: GreyYarnOrderGroup['statusSource'] = 'default';
    if (pmcRef) {
      resolvedStatus = 'Textile Close';
      statusSource = 'pmc';
    } else if (knitRef?.status) {
      if (!firstValidStatus || firstValidStatus.toLowerCase() === 'running') {
        resolvedStatus = knitRef.status;
        statusSource = 'knitting';
      }
    }

    const resolvedBuyer =
      (firstValidBuyer && !isPlaceholderText(firstValidBuyer) ? firstValidBuyer : '') ||
      knitRef?.buyerName ||
      pmcRef?.buyerName ||
      'Unknown Buyer';

    const resolvedDateRaw = firstValidDate || knitRef?.completionDate || pmcRef?.completionDate || '';
    const resolvedDate = parseInventoryDate(resolvedDateRaw);

    let totalBookingQty = 0;
    let totalYarnRequired = 0;
    let totalNetReceived = 0;
    let totalNetIssued = 0;
    let totalStockQty = 0;
    const spinnerSet = new Set<string>();
    const countSet = new Set<string>();

    for (const it of items) {
      if (isPlaceholderText(it.buyerName)) it.buyerName = resolvedBuyer;
      if (isPlaceholderText(it.status)) it.status = resolvedStatus;
      if (!it.completionDate && resolvedDate.display) {
        it.completionDate = resolvedDate.display;
        it.completionIso = resolvedDate.iso;
        it.completionTs = resolvedDate.ts;
      }
      totalBookingQty += it.bookingQty;
      totalYarnRequired += it.yarnRequired;
      totalNetReceived += it.totalReceived;
      totalNetIssued += it.totalIssued;
      totalStockQty += it.totalStockQty;
      if (it.spinner && it.spinner !== '—') spinnerSet.add(it.spinner);
      if (it.physicalYarnCount && it.physicalYarnCount !== '—') countSet.add(it.physicalYarnCount);
    }

    // Order-level Excess Issued & Issue Balance must compare Order Totals
    // so split booking rows (Req > 0, Issued = 0) and lot rows (Req = 0, Issued > 0)
    // never create phantom excess or negative balance.
    const totalExcessIssued =
      totalYarnRequired > 0 && totalNetIssued > totalYarnRequired
        ? totalNetIssued - totalYarnRequired
        : 0;
    const totalIssuedBalance =
      totalYarnRequired > 0
        ? Math.max(0, totalYarnRequired - totalNetIssued)
        : 0;
    if (totalStockQty === 0 && totalNetReceived > totalNetIssued) {
      totalStockQty = totalNetReceived - totalNetIssued;
    }

    // If order overall is NOT in excess, clear misleading lot-level excess flags
    if (totalExcessIssued === 0) {
      for (const it of items) {
        it.excessIssued = 0;
      }
    }

    groups.push({
      id: items[0].id || orderNo,
      orderNo,
      status: resolvedStatus,
      statusSource,
      completionDate: resolvedDate.display,
      completionIso: resolvedDate.iso,
      completionTs: resolvedDate.ts,
      buyerName: resolvedBuyer,
      totalBookingQty,
      totalYarnRequired,
      totalNetReceived,
      totalNetIssued,
      totalExcessIssued,
      totalStockQty,
      totalIssuedBalance,
      itemCount: items.length,
      spinners: Array.from(spinnerSet).sort(COLLATOR.compare),
      yarnCounts: Array.from(countSet).sort(COLLATOR.compare),
      items,
    });
  }

  return groups;
}

export function computeGreyYarnKpis(orders: GreyYarnOrderGroup[]): GreyYarnKpis {
  let totalItems = 0;
  let totalBookingQty = 0;
  let totalYarnRequired = 0;
  let totalNetReceived = 0;
  let totalNetIssued = 0;
  let totalExcessIssued = 0;
  let totalStockQty = 0;
  let totalIssuedBalance = 0;
  let activeStockOrders = 0;
  let excessIssuedOrders = 0;
  let pendingBalanceOrders = 0;
  let zeroStockOrders = 0;

  for (const o of orders) {
    totalItems += o.itemCount;
    totalBookingQty += o.totalBookingQty;
    totalYarnRequired += o.totalYarnRequired;
    totalNetReceived += o.totalNetReceived;
    totalNetIssued += o.totalNetIssued;
    totalExcessIssued += o.totalExcessIssued;
    totalStockQty += o.totalStockQty;
    totalIssuedBalance += o.totalIssuedBalance;
    if (o.totalStockQty > 0) activeStockOrders++;
    else zeroStockOrders++;
    if (o.totalExcessIssued > 0) excessIssuedOrders++;
    if (o.totalIssuedBalance > 0) pendingBalanceOrders++;
  }

  return {
    totalOrders: orders.length,
    totalItems,
    totalBookingQty,
    totalYarnRequired,
    totalNetReceived,
    totalNetIssued,
    totalExcessIssued,
    totalStockQty,
    totalIssuedBalance,
    activeStockOrders,
    excessIssuedOrders,
    pendingBalanceOrders,
    zeroStockOrders,
  };
}

function matchesYarnStockStatus(o: GreyYarnOrderGroup, st: YarnStockStatusFilter): boolean {
  if (st === 'all') return true;
  if (st === 'active_stock') return o.totalStockQty > 0;
  if (st === 'excess_issued') return o.totalExcessIssued > 0;
  if (st === 'pending_balance') return o.totalIssuedBalance > 0;
  if (st === 'zero_stock') return o.totalStockQty <= 0;
  return true;
}

function matchesYarnGlobalSearch(o: GreyYarnOrderGroup, q: string): boolean {
  if (!q) return true;
  if (
    o.orderNo.toLowerCase().includes(q) ||
    o.status.toLowerCase().includes(q) ||
    o.buyerName.toLowerCase().includes(q) ||
    o.completionDate.toLowerCase().includes(q) ||
    String(o.totalStockQty).includes(q) ||
    String(o.totalNetReceived).includes(q) ||
    String(o.totalNetIssued).includes(q)
  ) {
    return true;
  }
  return o.items.some(
    (it) =>
      it.physicalYarnCount.toLowerCase().includes(q) ||
      it.physicalYarnLot.toLowerCase().includes(q) ||
      it.spinner.toLowerCase().includes(q)
  );
}

export function computeGreyYarnFaceted(
  allOrders: GreyYarnOrderGroup[],
  filters: GreyYarnFilterState
): {
  filteredOrders: GreyYarnOrderGroup[];
  kpisOverall: GreyYarnKpis;
  kpisFiltered: GreyYarnKpis;
  facets: GreyYarnFacets;
} {
  const q = filters.search.trim().toLowerCase();
  const orderQ = filters.orderNo.trim().toLowerCase();

  const matches = (
    o: GreyYarnOrderGroup,
    exclude?: 'status' | 'buyer' | 'spinner' | 'yarnCount'
  ): boolean => {
    if (orderQ && !o.orderNo.toLowerCase().includes(orderQ)) return false;
    if (q && !matchesYarnGlobalSearch(o, q)) return false;
    if (!matchesYarnStockStatus(o, filters.stockStatus)) return false;
    if (exclude !== 'status' && filters.status && o.status !== filters.status) return false;
    if (exclude !== 'buyer' && filters.buyer && o.buyerName !== filters.buyer) return false;
    if (exclude !== 'spinner' && filters.spinner && !o.spinners.includes(filters.spinner)) {
      return false;
    }
    if (
      exclude !== 'yarnCount' &&
      filters.yarnCount &&
      !o.yarnCounts.includes(filters.yarnCount)
    ) {
      return false;
    }
    return true;
  };

  const statusSet = new Set<string>();
  const buyerSet = new Set<string>();
  const spinnerSet = new Set<string>();
  const countSet = new Set<string>();
  const filtered: GreyYarnOrderGroup[] = [];

  for (const o of allOrders) {
    if (matches(o, 'status') && o.status) statusSet.add(o.status);
    if (matches(o, 'buyer') && o.buyerName) buyerSet.add(o.buyerName);
    if (matches(o, 'spinner')) o.spinners.forEach((s) => spinnerSet.add(s));
    if (matches(o, 'yarnCount')) o.yarnCounts.forEach((c) => countSet.add(c));
    if (matches(o)) filtered.push(o);
  }

  const dir = filters.sortDir === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    switch (filters.sortField) {
      case 'orderNo':
        return COLLATOR.compare(a.orderNo, b.orderNo) * dir;
      case 'status':
        return COLLATOR.compare(a.status, b.status) * dir;
      case 'completionDate':
        return (a.completionTs - b.completionTs) * dir;
      case 'buyer':
        return COLLATOR.compare(a.buyerName, b.buyerName) * dir;
      case 'required':
        return (a.totalYarnRequired - b.totalYarnRequired) * dir;
      case 'received':
        return (a.totalNetReceived - b.totalNetReceived) * dir;
      case 'issued':
        return (a.totalNetIssued - b.totalNetIssued) * dir;
      case 'balance':
        return (a.totalIssuedBalance - b.totalIssuedBalance) * dir;
      case 'stock':
      default:
        return (a.totalStockQty - b.totalStockQty) * dir;
    }
  });

  return {
    filteredOrders: filtered,
    kpisOverall: computeGreyYarnKpis(allOrders),
    kpisFiltered: computeGreyYarnKpis(filtered),
    facets: {
      statuses: Array.from(statusSet).sort(COLLATOR.compare),
      buyers: Array.from(buyerSet).sort(COLLATOR.compare),
      spinners: Array.from(spinnerSet).sort(COLLATOR.compare),
      yarnCounts: Array.from(countSet).sort(COLLATOR.compare),
    },
  };
}

// ============================================================================
// EXCEL IMPORT HEADER DETECTION & ROW PARSING (CLIENT & SERVER SAFE)
// ============================================================================

export function isSummaryOrTotalRow(values: unknown[]): boolean {
  for (const val of values) {
    const s = cleanText(val).toLowerCase();
    if (!s) continue;
    if (
      /^(grand\s*total|sub\s*total|subtotal|report\s*total|total|page\s*total)\b/.test(s) ||
      s === 'sum'
    ) {
      return true;
    }
  }
  return false;
}

const FABRIC_HEADER_SYNONYMS: Record<string, string[]> = {
  code: ['code', 'sl', 'sl no', 'item code'],
  orderNo: ['order no', 'order no.', 'order number', 'ewo', 'order', 'allocated order', 'allocated order wa'],
  buyerName: ['buyer name', 'buyer', 'customer'],
  fabType: ['fabrics type', 'fabric type', 'fab type', 'fabrics', 'fabrication'],
  colour: ['colour', 'color', 'shade'],
  fabStyle: ['fab style', 'fabric style', 'style', 'style no'],
  status: ['status', 'order status', 'condition'],
  completionDate: ['completion date', 'complete date', 'comp date', 'date', 'closed date'],
  netReceived: ['net received', 'total received', 'received qty', 'rcv qty', 'received', 'net rcv'],
  netIssued: ['net issued', 'total issued', 'issued qty', 'issue qty', 'issued', 'net issue'],
  totalStock: ['total stock', 'stock qty', 'grey stock', 'stock', 'balance', 'closing stock'],
  doubleCount: ['double count', 'double', 'dc'],
  ownerUnit: ['owner unit', 'unit', 'floor', 'factory unit'],
};

const YARN_HEADER_SYNONYMS: Record<string, string[]> = {
  completionDate: ['completion date', 'complete date', 'comp date', 'date'],
  buyerName: ['buyer', 'buyer name', 'customer'],
  status: ['status', 'order status'],
  orderNo: ['allocated order wa', 'allocated order', 'order no', 'order no.', 'order number', 'ewo', 'order'],
  physicalYarnCount: ['physical count', 'physical yarn count', 'yarn count', 'count'],
  physicalYarnLot: ['physical lot', 'physical yarn lot', 'yarn lot', 'lot no', 'lot'],
  spinner: ['spinner', 'spinner name', 'spinners name', 'mill'],
  bookingQty: ['booking qty', 'booking', 'book qty'],
  yarnRequired: ['yarn required', 'required qty', 'req qty', 'yarn req'],
  totalReceived: ['net received', 'total received', 'received qty', 'rcv qty', 'received'],
  totalIssued: ['total issued', 'net issued', 'issued qty', 'issue qty', 'issued'],
  excessIssued: ['excess issued', 'excess issue', 'excess'],
  totalStockQty: ['total stock qty', 'stock qty', 'total stock', 'stock'],
  issuedBalance: ['issue balance', 'issued balance', 'balance', 'bal'],
};

function normHeader(h: unknown): string {
  return cleanText(h).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function matchColumnKey(
  rawHeader: unknown,
  synonyms: Record<string, string[]>
): string | null {
  const h = normHeader(rawHeader);
  if (!h) return null;
  // Exact pass first
  for (const [key, list] of Object.entries(synonyms)) {
    if (list.some((syn) => normHeader(syn) === h)) return key;
  }
  // Substring pass for longer headers
  for (const [key, list] of Object.entries(synonyms)) {
    if (list.some((syn) => h.length >= 4 && (h.includes(normHeader(syn)) || normHeader(syn).includes(h)))) {
      return key;
    }
  }
  return null;
}

export interface ScoredSheetHeader {
  headerRowIdx: number;
  score: number;
  headers: string[];
  columnMap: Record<number, string>;
}

export function scoreSheetHeaderRow(
  matrix: unknown[][],
  synonyms: Record<string, string[]>,
  maxScanRows: number,
  requiredKeys: string[]
): ScoredSheetHeader | null {
  const scanLimit = Math.min(matrix.length, maxScanRows);
  let best: ScoredSheetHeader | null = null;

  for (let r = 0; r < scanLimit; r++) {
    const row = matrix[r];
    if (!Array.isArray(row) || row.length === 0) continue;
    const columnMap: Record<number, string> = {};
    const matchedKeys = new Set<string>();
    const headers: string[] = [];

    for (let c = 0; c < row.length; c++) {
      const text = cleanText(row[c]);
      headers.push(text);
      if (!text) continue;
      const key = matchColumnKey(text, synonyms);
      if (key && !matchedKeys.has(key)) {
        matchedKeys.add(key);
        columnMap[c] = key;
      }
    }

    const hasRequired = requiredKeys.every((k) => matchedKeys.has(k));
    const score = matchedKeys.size + (hasRequired ? 10 : 0);
    if (matchedKeys.size >= 3 && (!best || score > best.score)) {
      best = { headerRowIdx: r, score, headers, columnMap };
    }
  }
  return best;
}

export interface ParsedFabricImportRow {
  code: string;
  order_no: string;
  buyer_name: string;
  owner_unit: string | null;
  fab_type: string;
  colour: string;
  fab_style: string;
  status: string | null;
  completion_date: string | null;
  net_received_qty: number;
  net_issued_qty: number;
  stock_qty: number;
  double_count: string | null;
  custom_fields: Record<string, string>;
}

export interface ParsedYarnImportRow {
  completion_date: string | null;
  buyer_name: string;
  status: string | null;
  order_no: string;
  physical_yarn_count: string;
  physical_yarn_lot: string;
  spinner: string;
  booking_qty: number;
  yarn_required: number;
  total_received: number;
  total_issued: number;
  excess_issued: number;
  total_stock_qty: number;
  issued_balance: number;
  _hasYarnReq: boolean;
  _hasExcess: boolean;
  _hasStock: boolean;
  _hasBalance: boolean;
}

export function parseGreyFabricMatrix(
  matrix: unknown[][],
  merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = []
): {
  headerRowIdx: number;
  detectedHeaders: string[];
  customColumns: string[];
  rows: ParsedFabricImportRow[];
  skippedRows: number;
  orderCount: number;
} {
  // Clone rows and propagate merged cell values
  const grid = matrix.map((r) => (Array.isArray(r) ? [...r] : []));
  for (const m of merges) {
    const val = grid[m.s.r]?.[m.s.c];
    if (val === undefined || val === null || val === '') continue;
    for (let r = m.s.r; r <= m.e.r; r++) {
      if (!grid[r]) continue;
      for (let c = m.s.c; c <= m.e.c; c++) {
        if (grid[r][c] === undefined || grid[r][c] === null || grid[r][c] === '') {
          grid[r][c] = val;
        }
      }
    }
  }

  const scored = scoreSheetHeaderRow(grid, FABRIC_HEADER_SYNONYMS, 30, ['orderNo']);
  if (!scored) {
    return {
      headerRowIdx: -1,
      detectedHeaders: grid[0]?.map((v) => cleanText(v)).filter(Boolean) ?? [],
      customColumns: [],
      rows: [],
      skippedRows: 0,
      orderCount: 0,
    };
  }

  const customColIndices: Array<{ idx: number; label: string }> = [];
  for (let c = 0; c < scored.headers.length; c++) {
    const h = scored.headers[c];
    if (h && !scored.columnMap[c]) {
      customColIndices.push({ idx: c, label: h });
    }
  }

  const keyToIdx: Record<string, number> = {};
  for (const [idxStr, key] of Object.entries(scored.columnMap)) {
    keyToIdx[key] = Number(idxStr);
  }

  const rows: ParsedFabricImportRow[] = [];
  const orderSet = new Set<string>();
  let skippedRows = 0;

  let prevOrder = '';
  let prevBuyer = '';
  let prevStatus = '';
  let prevDateIso = '';

  for (let r = scored.headerRowIdx + 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row) || row.every((v) => cleanText(v) === '')) continue;
    if (isSummaryOrTotalRow(row)) {
      skippedRows++;
      continue;
    }

    const rawOrder = keyToIdx.orderNo !== undefined ? cleanText(row[keyToIdx.orderNo]) : '';
    const rawBuyer = keyToIdx.buyerName !== undefined ? cleanText(row[keyToIdx.buyerName]) : '';
    const rawStatus = keyToIdx.status !== undefined ? cleanText(row[keyToIdx.status]) : '';
    const rawDate =
      keyToIdx.completionDate !== undefined ? parseInventoryDate(row[keyToIdx.completionDate]).iso : '';
    const rawColour = keyToIdx.colour !== undefined ? cleanText(row[keyToIdx.colour]) : '';
    const rawFabType = keyToIdx.fabType !== undefined ? cleanText(row[keyToIdx.fabType]) : '';
    const rawFabStyle = keyToIdx.fabStyle !== undefined ? cleanText(row[keyToIdx.fabStyle]) : '';
    const rawUnit = keyToIdx.ownerUnit !== undefined ? cleanText(row[keyToIdx.ownerUnit]) : '';
    const rawCode = keyToIdx.code !== undefined ? cleanText(row[keyToIdx.code]) : '';
    const rawDouble = keyToIdx.doubleCount !== undefined ? cleanText(row[keyToIdx.doubleCount]) : '';

    const netReceived =
      keyToIdx.netReceived !== undefined ? roundIntKg(parseStockNumber(row[keyToIdx.netReceived])) : 0;
    const netIssued =
      keyToIdx.netIssued !== undefined ? roundIntKg(parseStockNumber(row[keyToIdx.netIssued])) : 0;
    const hasStock =
      keyToIdx.totalStock !== undefined && hasNumericValue(row[keyToIdx.totalStock]);
    const stockQty = hasStock
      ? roundIntKg(parseStockNumber(row[keyToIdx.totalStock]))
      : Math.max(0, netReceived - netIssued);

    let orderNo = rawOrder;
    if (!orderNo && prevOrder && (rawColour || rawFabType || netReceived !== 0 || netIssued !== 0)) {
      orderNo = prevOrder;
    }
    if (!orderNo || isPlaceholderText(orderNo)) {
      skippedRows++;
      continue;
    }

    const sameOrderAsPrev = orderNo.toLowerCase() === prevOrder.toLowerCase();
    const buyerName = rawBuyer || (sameOrderAsPrev ? prevBuyer : '');
    const status = rawStatus || (sameOrderAsPrev ? prevStatus : '');
    const dateIso = rawDate || (sameOrderAsPrev ? prevDateIso : '');

    prevOrder = orderNo;
    if (buyerName) prevBuyer = buyerName;
    if (status) prevStatus = status;
    if (dateIso) prevDateIso = dateIso;

    const customFields: Record<string, string> = {};
    for (const cc of customColIndices) {
      const v = cleanText(row[cc.idx]);
      if (v) customFields[cc.label] = v;
    }

    orderSet.add(orderNo.toLowerCase());
    rows.push({
      code: rawCode,
      order_no: orderNo,
      buyer_name: buyerName,
      owner_unit: rawUnit || null,
      fab_type: rawFabType || '—',
      colour: rawColour || '—',
      fab_style: rawFabStyle || '—',
      status: status || null,
      completion_date: dateIso || null,
      net_received_qty: netReceived,
      net_issued_qty: netIssued,
      stock_qty: stockQty,
      double_count: rawDouble || null,
      custom_fields: customFields,
    });
  }

  return {
    headerRowIdx: scored.headerRowIdx,
    detectedHeaders: scored.headers.filter(Boolean),
    customColumns: customColIndices.map((c) => c.label),
    rows,
    skippedRows,
    orderCount: orderSet.size,
  };
}

export function parseGreyYarnMatrix(
  matrix: unknown[][],
  merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = []
): {
  headerRowIdx: number;
  detectedHeaders: string[];
  rows: ParsedYarnImportRow[];
  skippedRows: number;
  orderCount: number;
} {
  const grid = matrix.map((r) => (Array.isArray(r) ? [...r] : []));
  for (const m of merges) {
    const val = grid[m.s.r]?.[m.s.c];
    if (val === undefined || val === null || val === '') continue;
    for (let r = m.s.r; r <= m.e.r; r++) {
      if (!grid[r]) continue;
      for (let c = m.s.c; c <= m.e.c; c++) {
        if (grid[r][c] === undefined || grid[r][c] === null || grid[r][c] === '') {
          grid[r][c] = val;
        }
      }
    }
  }

  const scored = scoreSheetHeaderRow(grid, YARN_HEADER_SYNONYMS, 40, ['orderNo']);
  if (!scored) {
    return {
      headerRowIdx: -1,
      detectedHeaders: grid[0]?.map((v) => cleanText(v)).filter(Boolean) ?? [],
      rows: [],
      skippedRows: 0,
      orderCount: 0,
    };
  }

  const keyToIdx: Record<string, number> = {};
  for (const [idxStr, key] of Object.entries(scored.columnMap)) {
    keyToIdx[key] = Number(idxStr);
  }

  const rows: ParsedYarnImportRow[] = [];
  const orderSet = new Set<string>();
  let skippedRows = 0;

  let prevOrder = '';
  let prevBuyer = '';
  let prevStatus = '';
  let prevDateIso = '';

  for (let r = scored.headerRowIdx + 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row) || row.every((v) => cleanText(v) === '')) {
      skippedRows++;
      continue;
    }
    if (isSummaryOrTotalRow(row)) {
      skippedRows++;
      continue;
    }

    const rawOrder = keyToIdx.orderNo !== undefined ? cleanText(row[keyToIdx.orderNo]) : '';
    const rawBuyer = keyToIdx.buyerName !== undefined ? cleanText(row[keyToIdx.buyerName]) : '';
    const rawStatus = keyToIdx.status !== undefined ? cleanText(row[keyToIdx.status]) : '';
    const rawDate =
      keyToIdx.completionDate !== undefined ? parseInventoryDate(row[keyToIdx.completionDate]).iso : '';
    const rawCount =
      keyToIdx.physicalYarnCount !== undefined ? cleanText(row[keyToIdx.physicalYarnCount]) : '';
    const rawLot =
      keyToIdx.physicalYarnLot !== undefined ? cleanText(row[keyToIdx.physicalYarnLot]) : '';
    const rawSpinner = keyToIdx.spinner !== undefined ? cleanText(row[keyToIdx.spinner]) : '';

    const bookingQty =
      keyToIdx.bookingQty !== undefined ? parseStockNumber(row[keyToIdx.bookingQty]) : 0;
    const totalReceived =
      keyToIdx.totalReceived !== undefined ? parseStockNumber(row[keyToIdx.totalReceived]) : 0;
    const totalIssued =
      keyToIdx.totalIssued !== undefined ? parseStockNumber(row[keyToIdx.totalIssued]) : 0;

    const hasYarnReq =
      keyToIdx.yarnRequired !== undefined && hasNumericValue(row[keyToIdx.yarnRequired]);
    const yarnRequired = hasYarnReq
      ? parseStockNumber(row[keyToIdx.yarnRequired])
      : bookingQty || 0;

    const hasExcess =
      keyToIdx.excessIssued !== undefined && hasNumericValue(row[keyToIdx.excessIssued]);
    const excessIssued =
      yarnRequired > 0
        ? hasExcess
          ? Math.max(0, parseStockNumber(row[keyToIdx.excessIssued]))
          : totalIssued > yarnRequired
          ? totalIssued - yarnRequired
          : 0
        : 0;

    const hasStock =
      keyToIdx.totalStockQty !== undefined && hasNumericValue(row[keyToIdx.totalStockQty]);
    const totalStockQty = hasStock
      ? parseStockNumber(row[keyToIdx.totalStockQty])
      : Math.max(0, totalReceived - totalIssued);

    const hasBalance =
      keyToIdx.issuedBalance !== undefined && hasNumericValue(row[keyToIdx.issuedBalance]);
    const issuedBalance =
      yarnRequired > 0
        ? hasBalance
          ? Math.max(0, parseStockNumber(row[keyToIdx.issuedBalance]))
          : Math.max(0, yarnRequired - totalIssued)
        : 0;

    const hasDetailSignal =
      rawCount || rawLot || rawSpinner || bookingQty !== 0 || totalReceived !== 0 || totalIssued !== 0 || totalStockQty !== 0;

    let orderNo = rawOrder;
    if (!orderNo && prevOrder && hasDetailSignal) {
      orderNo = prevOrder;
    }
    if (!orderNo || isPlaceholderText(orderNo)) {
      skippedRows++;
      continue;
    }

    const sameOrderAsPrev = orderNo.toLowerCase() === prevOrder.toLowerCase();
    const buyerName = rawBuyer || (sameOrderAsPrev ? prevBuyer : '');
    const status = rawStatus || (sameOrderAsPrev ? prevStatus : '');
    const dateIso = rawDate || (sameOrderAsPrev ? prevDateIso : '');

    prevOrder = orderNo;
    if (buyerName) prevBuyer = buyerName;
    if (status) prevStatus = status;
    if (dateIso) prevDateIso = dateIso;

    orderSet.add(orderNo.toLowerCase());
    rows.push({
      completion_date: dateIso || null,
      buyer_name: buyerName,
      status: status || null,
      order_no: orderNo,
      physical_yarn_count: rawCount || '—',
      physical_yarn_lot: rawLot || '—',
      spinner: rawSpinner || '—',
      booking_qty: bookingQty,
      yarn_required: yarnRequired,
      total_received: totalReceived,
      total_issued: totalIssued,
      excess_issued: excessIssued,
      total_stock_qty: totalStockQty,
      issued_balance: issuedBalance,
      _hasYarnReq: hasYarnReq,
      _hasExcess: hasExcess,
      _hasStock: hasStock,
      _hasBalance: hasBalance,
    });
  }

  return {
    headerRowIdx: scored.headerRowIdx,
    detectedHeaders: scored.headers.filter(Boolean),
    rows,
    skippedRows,
    orderCount: orderSet.size,
  };
}
