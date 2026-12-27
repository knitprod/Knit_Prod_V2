/**
 * Epyllion Knitex Ltd. — Canonical Knitting Status Engine (V2)
 *
 * Shared types, exact calculations, BST/LMT date normalization, OTD enrichment,
 * strict unique Order No. grouping/conflict detection, and relational faceted filtering
 * for both Running Orders and Textile Close By PMC.
 */

export type KnittingCondition = 'Complete' | 'Running' | 'Pending';
export type OtdState = 'Passed' | 'Failed' | 'Pending';
export type PmcStatusCategory = 'complete' | 'cancel' | 'running';

export interface KnittingStatusItem {
  id: string;
  color: string;
  mcType: string;
  fabType: string;
  fgsm: string;
  fWidth: string;
  yarnCount: string;
  gaugeDia: string;
  pmcKnitStartDate: string; // DD-MMM-YYYY or ''
  pmcKnitStartIso: string;  // YYYY-MM-DD or ''
  actualKnitStartDate: string;
  actualKnitStartIso: string;
  startOtd: OtdState;
  pmcKnitEndDate: string;
  pmcKnitEndIso: string;
  actualKnitEndDate: string;
  actualKnitEndIso: string;
  endOtd: OtdState;
  otdStatus: OtdState;
  reqQty: number;
  greyQty: number;
  production: number;
  hold: number;
  reject: number;
  itmQty: number;
  knitBalance: number;
  productionUnit: string;
  avgProdPerDay: number;
  remarks: string;
  condition: KnittingCondition;
}

export interface KnittingStatusOrder {
  id: string;
  orderNo: string;
  condition: KnittingCondition;
  buyerName: string;
  teamLeader: string;
  pmcKnitStartDate: string;
  pmcKnitStartIso: string;
  actualKnitStartDate: string;
  actualKnitStartIso: string;
  startOtd: OtdState;
  pmcKnitEndDate: string;
  pmcKnitEndIso: string;
  actualKnitEndDate: string;
  actualKnitEndIso: string;
  endOtd: OtdState;
  otdStatus: OtdState;
  reqQty: number;
  greyQty: number;
  production: number;
  knitBalance: number;
  itemCount: number;
  remarks: string;
  closedDate?: string;
  source?: 'running' | 'pmc';
  otdStatuses: OtdState[];
  fabTypes: string[];
  colors: string[];
  gaugeDias: string[];
  fgsms: string[];
  items: KnittingStatusItem[];
}

export interface OrderPlanLookupRow {
  ewo?: string | null;
  buyer?: string | null;
  color?: string | null;
  knit_start?: string | null;
  knit_end?: string | null;
  knit_start_otd?: string | null;
  knit_end_otd?: string | null;
}

export interface TextileClosePmcRecord {
  id: string;
  status: string;
  statusCategory: PmcStatusCategory;
  orderNo: string;
  buyerName: string;
  teamLeader: string;
  fgsm: string;
  fWidth: string;
  color: string;
  fabType: string;
  reqQty: number;
  greyQty: number;
  production: number;
  knitBal: number;
  closedDate: string;
  remarks: string;
}

export interface PmcOrderGroup {
  id: string;
  orderNo: string;
  primaryStatus: string;
  statusCategory: PmcStatusCategory;
  buyerName: string;
  teamLeader: string;
  totalReqQty: number;
  totalGreyQty: number;
  totalProduction: number;
  totalKnitBal: number;
  completionPct: number;
  closedDate: string;
  remarks: string;
  itemCount: number;
  colors: string[];
  fabTypes: string[];
  fgsms: string[];
  statuses: string[];
  items: TextileClosePmcRecord[];
}

export interface FacetOption {
  value: string;
  count: number;
}

export interface RunningOrdersFilterState {
  search?: string;
  condition?: 'all' | KnittingCondition;
  buyer?: string;
  leader?: string;
  fabType?: string;
  color?: string;
  gaugeDia?: string;
  fgsm?: string;
  otd?: 'all' | OtdState;
  pmcStartDate?: string;
  pmcStartFrom?: string;
  pmcStartTo?: string;
  pmcEndDate?: string;
  pmcEndFrom?: string;
  pmcEndTo?: string;
}

export interface RunningOrdersPayload {
  generatedAt: string;
  lastSyncedAt: string;
  totalOrdersAll: number;
  totalFiltered: number;
  page: number;
  pageSize: number;
  kpis: {
    totalOrders: number;
    runningOrders: number;
    completeOrders: number;
    pendingOrders: number;
    requiredQty: number;
    greyQty: number;
    productionQty: number;
    knittingBalance: number;
  };
  facets: {
    buyers: FacetOption[];
    leaders: FacetOption[];
    fabTypes: FacetOption[];
    colors: FacetOption[];
    gaugeDias: FacetOption[];
    fgsms: FacetOption[];
    otdStatuses: FacetOption[];
    pmcStartDates: FacetOption[];
    pmcEndDates: FacetOption[];
  };
  permissions: {
    canUploadExcel: boolean;
    canMutate: boolean;
    isAdmin: boolean;
  };
  diagnostics?: {
    exactDbRowCount: number;
    fetchedRowCount: number;
    uniqueOrderCount: number;
    mergedDuplicateRowCount: number;
    placeholderOrderNoCount: number;
    buyerScopeActive: boolean;
    duplicateSamples: Array<{ orderNo: string; count: number }>;
  };
  orders: KnittingStatusOrder[];
}

export interface PmcFilterState {
  search?: string;
  buyer?: string;
  leader?: string;
  statusCategory?: 'all' | PmcStatusCategory;
  statusExact?: string;
}

export interface PmcPayload {
  generatedAt: string;
  lastSyncedAt: string;
  totalGroupsAll: number;
  totalRecordsAll: number;
  totalFilteredGroups: number;
  totalFilteredRecords: number;
  page: number;
  pageSize: number;
  kpis: {
    completeOrders: number;
    cancelOrders: number;
    runningOrders: number;
    greyQty: number;
    productionQty: number;
  };
  facets: {
    buyers: FacetOption[];
    leaders: FacetOption[];
    statuses: FacetOption[];
  };
  permissions: {
    canUploadExcel: boolean;
    canMutate: boolean;
    isAdmin: boolean;
  };
  groups: PmcOrderGroup[];
}

// ---------------------------------------------------------------------------
// Export Column Specifications (Exact Spec)
// ---------------------------------------------------------------------------
export const RUNNING_SUMMARY_EXPORT_HEADERS = [
  'Order No.',
  'Condition',
  'Buyer Name',
  'Team Leader',
  'PMC Knit Start',
  'Actual Knit Start',
  'Start OTD',
  'PMC Knit End',
  'Actual Knit End',
  'End OTD',
  'OTD Status',
  'Req. Qty (Kg)',
  'Grey Qty (Kg)',
  'Production (Kg)',
  'Knit Balance (Kg)',
  'Items Count',
] as const;

export const RUNNING_DETAILS_EXPORT_HEADERS = [
  'Order No.',
  'Order Condition',
  'Buyer Name',
  'Team Leader',
  'Color',
  'M/C Type',
  'Fab. Type',
  'FGSM',
  'F. Width',
  'Yarn Count',
  'Gauge & Dia',
  'PMC Knit Start',
  'Actual Knit Start',
  'Start OTD',
  'PMC Knit End',
  'Actual Knit End',
  'End OTD',
  'OTD Status',
  'Req. Qty',
  'Grey Qty',
  'Production',
  'Hold',
  'Reject',
  'ITM QTY',
  'Knit Balance',
  'Production Unit',
  'Avg. Prod/Day',
] as const;

export const PMC_EXPORT_HEADERS = [
  'Status',
  'Order No.',
  'Buyer Name',
  'Team Leader',
  'FGSM',
  'F. Width',
  'Color',
  'Fab. Type',
  'Req QTY',
  'Grey QTY',
  'Production',
  'Knit Bal',
] as const;

// ---------------------------------------------------------------------------
// Helpers & Normalization
// ---------------------------------------------------------------------------
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LOOKUP: Record<string, number> = {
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

export function safeNum(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'string' ? Number(v.replace(/,/g, '').trim()) : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function cleanStr(v: unknown): string {
  return String(v ?? '').trim();
}

export function normalizeOrderNo(raw: unknown): string {
  return String(raw ?? '').trim().replace(/\s+/g, ' ');
}

export function normalizeOrderNoKey(raw: unknown): string {
  return normalizeOrderNo(raw).toLowerCase();
}

const PLACEHOLDER_ORDER_KEYS = new Set([
  '',
  '-',
  '—',
  '–',
  '--',
  'n/a',
  'na',
  'nil',
  'none',
  'null',
  'undefined',
  'tba',
  'tbd',
  'pending',
  'unknown',
]);

export function isPlaceholderOrderNo(raw: unknown): boolean {
  return PLACEHOLDER_ORDER_KEYS.has(normalizeOrderNoKey(raw));
}

/**
 * Extracts normalized numeric Order No. / EWO key for matching OrderPlan rows
 * (e.g. "EWO-0045123" -> "45123", "45123" -> "45123").
 */
export function extractNumericOrderKey(raw: unknown): string {
  const s = normalizeOrderNo(raw);
  const digits = s.match(/\d{3,}/g);
  if (digits && digits.length > 0) {
    // Prefer longest digit run and strip leading zeros
    const longest = digits.sort((a, b) => b.length - a.length)[0];
    return longest.replace(/^0+/, '') || '0';
  }
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function normalizeColorKey(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9 ]/g, '');
}

/**
 * Normalizes Excel serials, JS Date objects (with BST UTC+6 / SheetJS LMT midnight
 * offset correction), DD-MMM-YYYY, DD/MM/YYYY, and YYYY-MM-DD into { iso, display }.
 */
export function normalizeKnittingDate(raw: unknown): { iso: string; display: string } {
  if (raw === null || raw === undefined || raw === '' || raw === '—' || raw === '-') {
    return { iso: '', display: '' };
  }

  let year = 0;
  let month = 0; // 0-indexed
  let day = 0;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    // SheetJS LMT / BST (UTC+6) midnight correction: add 6 hours before reading UTC parts
    const adjusted = new Date(raw.getTime() + 6 * 3600 * 1000);
    year = adjusted.getUTCFullYear();
    month = adjusted.getUTCMonth();
    day = adjusted.getUTCDate();
  } else if (typeof raw === 'number' && Number.isFinite(raw) && raw > 15000 && raw < 90000) {
    // Excel 1900 epoch serial number (with 1900 leap year offset)
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(raw) * 86_400_000;
    const dt = new Date(utcMs);
    year = dt.getUTCFullYear();
    month = dt.getUTCMonth();
    day = dt.getUTCDate();
  } else {
    const s = String(raw).trim();
    if (!s) return { iso: '', display: '' };

    // ISO YYYY-MM-DD or ISO timestamp
    const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{2}):(\d{2}))?/);
    if (isoMatch) {
      const hour = isoMatch[4] ? Number(isoMatch[4]) : 12;
      // Handle UTC timestamps produced from BST midnight (e.g. T18:00:00Z -> next day)
      if (isoMatch[4] && s.endsWith('Z') && hour >= 16) {
        const dt = new Date(Date.parse(s) + 6 * 3600 * 1000);
        year = dt.getUTCFullYear();
        month = dt.getUTCMonth();
        day = dt.getUTCDate();
      } else {
        year = Number(isoMatch[1]);
        month = Number(isoMatch[2]) - 1;
        day = Number(isoMatch[3]);
      }
    } else {
      // DD-MMM-YYYY or DD MMM YYYY or DD-MMM-YY
      const dMmmMatch = s.match(/^(\d{1,2})[\s\-\/]([A-Za-z]{3,9})[\s\-\/](\d{2,4})$/);
      if (dMmmMatch) {
        day = Number(dMmmMatch[1]);
        const m = MONTH_LOOKUP[dMmmMatch[2].toLowerCase()];
        if (m === undefined) return { iso: '', display: s };
        month = m;
        const yrRaw = Number(dMmmMatch[3]);
        year = yrRaw < 100 ? 2000 + yrRaw : yrRaw;
      } else {
        // DD/MM/YYYY or MM/DD/YYYY
        const slashMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (slashMatch) {
          const n1 = Number(slashMatch[1]);
          const n2 = Number(slashMatch[2]);
          year = Number(slashMatch[3]);
          if (n1 > 12) {
            day = n1;
            month = n2 - 1;
          } else if (n2 > 12) {
            month = n1 - 1;
            day = n2;
          } else {
            day = n1;
            month = n2 - 1;
          }
        } else {
          // Pure numeric Excel serial stored as string
          if (/^\d{5}(?:\.\d+)?$/.test(s)) {
            return normalizeKnittingDate(Number(s));
          }
          const parsed = Date.parse(s);
          if (Number.isFinite(parsed)) {
            const dt = new Date(parsed + 6 * 3600 * 1000);
            year = dt.getUTCFullYear();
            month = dt.getUTCMonth();
            day = dt.getUTCDate();
          } else {
            return { iso: '', display: s };
          }
        }
      }
    }
  }

  if (year < 1990 || year > 2100 || month < 0 || month > 11 || day < 1 || day > 31) {
    return { iso: '', display: '' };
  }

  const iso = `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const display = `${String(day).padStart(2, '0')}-${MONTH_SHORT[month]}-${year}`;
  return { iso, display };
}

export function formatDateDDMMMYYYY(raw: unknown): string {
  return normalizeKnittingDate(raw).display;
}

export function getTodayBstIso(): string {
  const nowBst = new Date(Date.now() + 6 * 3600 * 1000);
  return nowBst.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Exact Condition & OTD Rules
// ---------------------------------------------------------------------------
export function calculateKnittingCondition(
  greyQty: number,
  knitBalance: number
): KnittingCondition {
  if (knitBalance < 3) return 'Complete';
  if (greyQty > knitBalance) return 'Running';
  return 'Pending';
}

function normalizeExplicitOtd(raw: unknown): OtdState | null {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return null;
  if (s === 'passed' || s === 'pass' || s === 'on time' || s === 'ontime' || s === 'ok') return 'Passed';
  if (s === 'failed' || s === 'fail' || s === 'delayed' || s === 'late' || s === 'overdue') return 'Failed';
  if (s === 'pending') return 'Pending';
  return null;
}

export function computeStartOtd(params: {
  explicit?: unknown;
  actualStartIso: string;
  pmcStartIso: string;
  hasStarted: boolean;
  todayIso?: string;
}): OtdState {
  const exp = normalizeExplicitOtd(params.explicit);
  if (exp && exp !== 'Pending') return exp;

  const today = params.todayIso ?? getTodayBstIso();
  if (params.actualStartIso && params.pmcStartIso) {
    return params.actualStartIso <= params.pmcStartIso ? 'Passed' : 'Failed';
  }
  if (!params.hasStarted && params.pmcStartIso && today > params.pmcStartIso) {
    return 'Failed';
  }
  return 'Pending';
}

export function computeEndOtd(params: {
  explicit?: unknown;
  actualEndIso: string;
  pmcEndIso: string;
  isComplete: boolean;
  todayIso?: string;
}): OtdState {
  const exp = normalizeExplicitOtd(params.explicit);
  if (exp && exp !== 'Pending') return exp;

  const today = params.todayIso ?? getTodayBstIso();
  if (params.isComplete && params.actualEndIso && params.pmcEndIso) {
    return params.actualEndIso <= params.pmcEndIso ? 'Passed' : 'Failed';
  }
  if (!params.isComplete && params.pmcEndIso && today > params.pmcEndIso) {
    return 'Failed';
  }
  return 'Pending';
}

export function computeOverallOtd(startOtd: OtdState, endOtd: OtdState): OtdState {
  if (startOtd === 'Failed' || endOtd === 'Failed') return 'Failed';
  if (endOtd === 'Passed') return 'Passed';
  return 'Pending';
}

// ---------------------------------------------------------------------------
// Layer 2 Item Sorting: 1) Color -> 2) M/C Type -> 3) Fab. Type
// ---------------------------------------------------------------------------
const COLLATOR = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function sortKnittingItems<T extends Pick<KnittingStatusItem, 'color' | 'mcType' | 'fabType'>>(
  items: T[]
): T[] {
  return [...items].sort((a, b) => {
    const c = COLLATOR.compare(a.color || '', b.color || '');
    if (c !== 0) return c;
    const m = COLLATOR.compare(a.mcType || '', b.mcType || '');
    if (m !== 0) return m;
    return COLLATOR.compare(a.fabType || '', b.fabType || '');
  });
}

// ---------------------------------------------------------------------------
// OrderPlan Enrichment Map
// ---------------------------------------------------------------------------
export interface OrderPlanEnrichmentIndex {
  byOrderAndColor: Map<string, OrderPlanLookupRow>;
  byOrderFallback: Map<string, OrderPlanLookupRow>;
}

export function buildOrderPlanIndex(rows: OrderPlanLookupRow[]): OrderPlanEnrichmentIndex {
  const byOrderAndColor = new Map<string, OrderPlanLookupRow>();
  const byOrderFallback = new Map<string, OrderPlanLookupRow>();

  for (const r of rows) {
    const oKey = extractNumericOrderKey(r.ewo);
    if (!oKey) continue;
    if (!byOrderFallback.has(oKey)) {
      byOrderFallback.set(oKey, r);
    }
    const cKey = normalizeColorKey(r.color);
    if (cKey) {
      byOrderAndColor.set(`${oKey}::${cKey}`, r);
    }
  }
  return { byOrderAndColor, byOrderFallback };
}

function minDatePair(dates: Array<{ iso: string; display: string }>): { iso: string; display: string } {
  let best: { iso: string; display: string } | null = null;
  for (const d of dates) {
    if (!d.iso) continue;
    if (!best || d.iso < best.iso) best = d;
  }
  return best ?? { iso: '', display: '' };
}

function maxDatePair(dates: Array<{ iso: string; display: string }>): { iso: string; display: string } {
  let best: { iso: string; display: string } | null = null;
  for (const d of dates) {
    if (!d.iso) continue;
    if (!best || d.iso > best.iso) best = d;
  }
  return best ?? { iso: '', display: '' };
}

export function normalizeKnittingItem(
  raw: Record<string, unknown>,
  fallbackId: string,
  orderNo: string,
  planIndex?: OrderPlanEnrichmentIndex,
  todayIso?: string
): KnittingStatusItem {
  const color = cleanStr(raw.color) || '—';
  const mcType = cleanStr(raw.mcType ?? raw.mc_type) || '—';
  const fabType = cleanStr(raw.fabType ?? raw.fab_type ?? raw.fabrication) || '—';
  const fgsm = cleanStr(raw.fgsm) || '—';
  const fWidth = cleanStr(raw.fWidth ?? raw.f_width) || '—';
  const yarnCount = cleanStr(raw.yarnCount ?? raw.yarn_count ?? raw.actualCount ?? raw.actual_count) || '—';
  const gaugeDia = cleanStr(raw.gaugeDia ?? raw.gauge_dia) || '—';

  const reqQty = safeNum(raw.reqQty ?? raw.req_qty);
  const greyQty = safeNum(raw.greyQty ?? raw.grey_qty);
  const production = safeNum(raw.production);
  const hold = safeNum(raw.hold);
  const reject = safeNum(raw.reject);
  const itmQty = safeNum(raw.itmQty ?? raw.itm_qty);
  const rawBal = raw.knitBalance ?? raw.knit_balance;
  const knitBalance =
    rawBal !== undefined && rawBal !== null && rawBal !== ''
      ? safeNum(rawBal)
      : Math.max(0, greyQty - production);
  const avgProdPerDay = safeNum(raw.avgProdPerDay ?? raw.avg_prod_per_day);
  const productionUnit = cleanStr(raw.productionUnit ?? raw.production_unit);

  // Plan lookup by normalized numeric Order No./EWO + color
  const oKey = extractNumericOrderKey(orderNo);
  const cKey = normalizeColorKey(color === '—' ? '' : color);
  const plan =
    planIndex?.byOrderAndColor.get(`${oKey}::${cKey}`) ??
    planIndex?.byOrderFallback.get(oKey);

  const pmcStart = normalizeKnittingDate(
    raw.pmcKnitStartDate ??
      raw.pmc_knit_start_date ??
      raw.pmc_knit_start ??
      raw.pmc_k_start ??
      raw.pmcKStart ??
      plan?.knit_start
  );
  const actStart = normalizeKnittingDate(
    raw.actualKnitStartDate ??
      raw.actual_knit_start_date ??
      raw.actual_knit_start ??
      raw.a_knit_start ??
      raw.aKnitStart ??
      raw.knitStartDate ??
      raw.knit_start_date
  );
  const pmcEnd = normalizeKnittingDate(
    raw.pmcKnitEndDate ??
      raw.pmc_knit_end_date ??
      raw.pmc_knit_end ??
      raw.pmc_k_end ??
      raw.pmcKEnd ??
      plan?.knit_end
  );
  const actEnd = normalizeKnittingDate(
    raw.actualKnitEndDate ??
      raw.actual_knit_end_date ??
      raw.actual_knit_end ??
      raw.lastKnitDate ??
      raw.last_knit_date ??
      raw.lastKnit ??
      raw.last_knit ??
      raw.lastProductionDate ??
      raw.last_production_date ??
      raw.knitEndDate ??
      raw.knit_end_date
  );

  const condition = calculateKnittingCondition(greyQty, knitBalance);
  const hasStarted = production > 0 || hold > 0 || Boolean(actStart.iso);
  const isComplete = knitBalance < 3 || (greyQty > 0 && production >= greyQty);

  const startOtd = computeStartOtd({
    explicit: raw.startOtd ?? raw.knitStartOtd ?? plan?.knit_start_otd,
    actualStartIso: actStart.iso,
    pmcStartIso: pmcStart.iso,
    hasStarted,
    todayIso,
  });
  const endOtd = computeEndOtd({
    explicit: raw.endOtd ?? raw.knitEndOtd ?? plan?.knit_end_otd,
    actualEndIso: actEnd.iso,
    pmcEndIso: pmcEnd.iso,
    isComplete,
    todayIso,
  });
  const otdStatus = computeOverallOtd(startOtd, endOtd);

  return {
    id: cleanStr(raw.id) || fallbackId,
    color,
    mcType,
    fabType,
    fgsm,
    fWidth,
    yarnCount,
    gaugeDia,
    pmcKnitStartDate: pmcStart.display,
    pmcKnitStartIso: pmcStart.iso,
    actualKnitStartDate: actStart.display,
    actualKnitStartIso: actStart.iso,
    startOtd,
    pmcKnitEndDate: pmcEnd.display,
    pmcKnitEndIso: pmcEnd.iso,
    actualKnitEndDate: actEnd.display,
    actualKnitEndIso: actEnd.iso,
    endOtd,
    otdStatus,
    reqQty,
    greyQty,
    production,
    hold,
    reject,
    itmQty,
    knitBalance,
    productionUnit,
    avgProdPerDay,
    remarks: cleanStr(raw.remarks),
    condition,
  };
}

export function aggregateRunningOrder(params: {
  id: string;
  orderNo: string;
  buyerName: string;
  teamLeader: string;
  remarks?: string;
  fallbackStartDate?: unknown;
  fallbackEndDate?: unknown;
  fallbackReqQty?: number;
  fallbackGreyQty?: number;
  fallbackProduction?: number;
  fallbackKnitBalance?: number;
  items: KnittingStatusItem[];
  todayIso?: string;
}): KnittingStatusOrder {
  const sortedItems = sortKnittingItems(params.items);
  const orderNo = normalizeOrderNo(params.orderNo) || '—';

  const hasItems = sortedItems.length > 0;
  const reqQty = hasItems
    ? sortedItems.reduce((s, it) => s + it.reqQty, 0)
    : safeNum(params.fallbackReqQty);
  const greyQty = hasItems
    ? sortedItems.reduce((s, it) => s + it.greyQty, 0)
    : safeNum(params.fallbackGreyQty);
  const production = hasItems
    ? sortedItems.reduce((s, it) => s + it.production, 0)
    : safeNum(params.fallbackProduction);
  const itemBalSum = hasItems
    ? sortedItems.reduce((s, it) => s + it.knitBalance, 0)
    : safeNum(params.fallbackKnitBalance);
  const knitBalance =
    hasItems && sortedItems.some((it) => it.knitBalance > 0 || it.production > 0 || it.greyQty > 0)
      ? itemBalSum
      : Math.max(0, greyQty - production);

  const condition = calculateKnittingCondition(greyQty, knitBalance);

  // Exact date aggregation rules:
  // PMC Start = MIN valid; Actual Start = MIN valid from items with production > 0 || hold > 0
  // PMC End   = MAX valid; Actual End   = MAX valid from items with production > 0 || hold > 0
  const pmcStartMin = minDatePair(
    sortedItems.map((it) => ({ iso: it.pmcKnitStartIso, display: it.pmcKnitStartDate }))
  );
  const pmcEndMax = maxDatePair(
    sortedItems.map((it) => ({ iso: it.pmcKnitEndIso, display: it.pmcKnitEndDate }))
  );

  const activeItems = sortedItems.filter((it) => it.production > 0 || it.hold > 0);
  const actStartPool = activeItems.some((it) => it.actualKnitStartIso) ? activeItems : sortedItems;
  const actEndPool = activeItems.some((it) => it.actualKnitEndIso) ? activeItems : sortedItems;
  const actStartMin = minDatePair(
    actStartPool.map((it) => ({ iso: it.actualKnitStartIso, display: it.actualKnitStartDate }))
  );
  const actEndMax = maxDatePair(
    actEndPool.map((it) => ({ iso: it.actualKnitEndIso, display: it.actualKnitEndDate }))
  );

  const fbStart = normalizeKnittingDate(params.fallbackStartDate);
  const fbEnd = normalizeKnittingDate(params.fallbackEndDate);

  const finalActStart = actStartMin.iso ? actStartMin : fbStart;
  const finalActEnd = actEndMax.iso ? actEndMax : fbEnd;

  const isComplete = knitBalance < 3 || (greyQty > 0 && production >= greyQty);
  const hasStarted = activeItems.length > 0 || production > 0;

  const startOtd = computeStartOtd({
    actualStartIso: finalActStart.iso,
    pmcStartIso: pmcStartMin.iso,
    hasStarted,
    todayIso: params.todayIso,
  });
  const endOtd = computeEndOtd({
    actualEndIso: finalActEnd.iso,
    pmcEndIso: pmcEndMax.iso,
    isComplete,
    todayIso: params.todayIso,
  });
  const otdStatus = computeOverallOtd(startOtd, endOtd);

  const otdSet = new Set<OtdState>([otdStatus]);
  for (const it of sortedItems) {
    otdSet.add(it.otdStatus);
  }

  return {
    id: params.id || orderNo,
    orderNo,
    condition,
    buyerName: cleanStr(params.buyerName) || 'Unassigned',
    teamLeader: cleanStr(params.teamLeader) || 'Unassigned',
    pmcKnitStartDate: pmcStartMin.display,
    pmcKnitStartIso: pmcStartMin.iso,
    actualKnitStartDate: finalActStart.display,
    actualKnitStartIso: finalActStart.iso,
    startOtd,
    pmcKnitEndDate: pmcEndMax.display,
    pmcKnitEndIso: pmcEndMax.iso,
    actualKnitEndDate: finalActEnd.display,
    actualKnitEndIso: finalActEnd.iso,
    endOtd,
    otdStatus,
    reqQty,
    greyQty,
    production,
    knitBalance,
    itemCount: sortedItems.length,
    remarks: cleanStr(params.remarks),
    source: 'running',
    otdStatuses: Array.from(otdSet),
    fabTypes: Array.from(new Set(sortedItems.map((i) => i.fabType).filter((v) => v && v !== '—'))),
    colors: Array.from(new Set(sortedItems.map((i) => i.color).filter((v) => v && v !== '—'))),
    gaugeDias: Array.from(new Set(sortedItems.map((i) => i.gaugeDia).filter((v) => v && v !== '—'))),
    fgsms: Array.from(new Set(sortedItems.map((i) => i.fgsm).filter((v) => v && v !== '—'))),
    items: sortedItems,
  };
}

// ---------------------------------------------------------------------------
// Running Orders Relational / Faceted Filtering
// ---------------------------------------------------------------------------
function orderMatches(
  o: KnittingStatusOrder,
  f: RunningOrdersFilterState,
  skip?: keyof RunningOrdersFilterState | 'pmcStart' | 'pmcEnd'
): boolean {
  if (skip !== 'condition' && f.condition && f.condition !== 'all') {
    if (o.condition !== f.condition) return false;
  }
  if (skip !== 'buyer' && f.buyer) {
    if (o.buyerName !== f.buyer) return false;
  }
  if (skip !== 'leader' && f.leader) {
    if (o.teamLeader !== f.leader) return false;
  }
  if (skip !== 'fabType' && f.fabType) {
    if (!o.fabTypes.includes(f.fabType)) return false;
  }
  if (skip !== 'color' && f.color) {
    if (!o.colors.includes(f.color)) return false;
  }
  if (skip !== 'gaugeDia' && f.gaugeDia) {
    if (!o.gaugeDias.includes(f.gaugeDia)) return false;
  }
  if (skip !== 'fgsm' && f.fgsm) {
    if (!o.fgsms.includes(f.fgsm)) return false;
  }
  if (skip !== 'otd' && f.otd && f.otd !== 'all') {
    if (o.otdStatus !== f.otd) return false;
  }
  if (skip !== 'pmcStart') {
    if (f.pmcStartDate) {
      const hit =
        o.pmcKnitStartIso === f.pmcStartDate ||
        o.pmcKnitStartDate === f.pmcStartDate ||
        o.items.some(
          (i) => i.pmcKnitStartIso === f.pmcStartDate || i.pmcKnitStartDate === f.pmcStartDate
        );
      if (!hit) return false;
    }
    if (f.pmcStartFrom && (!o.pmcKnitStartIso || o.pmcKnitStartIso < f.pmcStartFrom)) return false;
    if (f.pmcStartTo && (!o.pmcKnitStartIso || o.pmcKnitStartIso > f.pmcStartTo)) return false;
  }
  if (skip !== 'pmcEnd') {
    if (f.pmcEndDate) {
      const hit =
        o.pmcKnitEndIso === f.pmcEndDate ||
        o.pmcKnitEndDate === f.pmcEndDate ||
        o.items.some(
          (i) => i.pmcKnitEndIso === f.pmcEndDate || i.pmcKnitEndDate === f.pmcEndDate
        );
      if (!hit) return false;
    }
    if (f.pmcEndFrom && (!o.pmcKnitEndIso || o.pmcKnitEndIso < f.pmcEndFrom)) return false;
    if (f.pmcEndTo && (!o.pmcKnitEndIso || o.pmcKnitEndIso > f.pmcEndTo)) return false;
  }
  if (skip !== 'search' && f.search && f.search.trim()) {
    const q = f.search.trim().toLowerCase();
    const parts: string[] = [
      o.orderNo,
      o.buyerName,
      o.teamLeader,
      o.condition,
      o.otdStatus,
      o.pmcKnitStartDate,
      o.actualKnitStartDate,
      o.pmcKnitEndDate,
      o.actualKnitEndDate,
      String(Math.round(o.reqQty)),
      String(Math.round(o.greyQty)),
      String(Math.round(o.production)),
      String(Math.round(o.knitBalance)),
    ];
    for (const it of o.items) {
      parts.push(
        it.color,
        it.mcType,
        it.fabType,
        it.fgsm,
        it.fWidth,
        it.yarnCount,
        it.gaugeDia,
        it.pmcKnitStartDate,
        it.actualKnitStartDate,
        it.pmcKnitEndDate,
        it.actualKnitEndDate,
        String(Math.round(it.knitBalance)),
        String(Math.round(it.production)),
        String(Math.round(it.greyQty)),
        String(Math.round(it.reqQty))
      );
    }
    if (!parts.join(' ').toLowerCase().includes(q)) return false;
  }
  return true;
}

function buildFacetOptions(
  orders: KnittingStatusOrder[],
  extract: (o: KnittingStatusOrder) => string[],
  sortDateIso = false
): FacetOption[] {
  const counts = new Map<string, number>();
  for (const o of orders) {
    const seen = new Set(extract(o).filter((v) => v && v !== '—'));
    for (const val of seen) {
      counts.set(val, (counts.get(val) ?? 0) + 1);
    }
  }
  const arr = Array.from(counts.entries()).map(([value, count]) => ({ value, count }));
  if (sortDateIso) {
    return arr.sort((a, b) => a.value.localeCompare(b.value));
  }
  return arr.sort((a, b) => COLLATOR.compare(a.value, b.value));
}

export function computeRunningOrdersFaceted(
  allOrders: KnittingStatusOrder[],
  filters: RunningOrdersFilterState
) {
  const criteriaFilteredOrders = allOrders.filter((o) => orderMatches(o, filters, 'condition'));
  const filteredOrders = allOrders.filter((o) => orderMatches(o, filters));

  let runningOrders = 0;
  let completeOrders = 0;
  let pendingOrders = 0;
  for (const o of criteriaFilteredOrders) {
    if (o.condition === 'Running') runningOrders++;
    else if (o.condition === 'Complete') completeOrders++;
    else pendingOrders++;
  }

  let requiredQty = 0;
  let greyQty = 0;
  let productionQty = 0;
  let knittingBalance = 0;
  for (const o of filteredOrders) {
    requiredQty += o.reqQty;
    greyQty += o.greyQty;
    productionQty += o.production;
    knittingBalance += o.knitBalance;
  }

  const buyers = buildFacetOptions(
    allOrders.filter((o) => orderMatches(o, filters, 'buyer')),
    (o) => [o.buyerName]
  );
  const leaders = buildFacetOptions(
    allOrders.filter((o) => orderMatches(o, filters, 'leader')),
    (o) => [o.teamLeader]
  );
  const fabTypes = buildFacetOptions(
    allOrders.filter((o) => orderMatches(o, filters, 'fabType')),
    (o) => o.fabTypes
  );
  const colors = buildFacetOptions(
    allOrders.filter((o) => orderMatches(o, filters, 'color')),
    (o) => o.colors
  );
  const gaugeDias = buildFacetOptions(
    allOrders.filter((o) => orderMatches(o, filters, 'gaugeDia')),
    (o) => o.gaugeDias
  );
  const fgsms = buildFacetOptions(
    allOrders.filter((o) => orderMatches(o, filters, 'fgsm')),
    (o) => o.fgsms
  );
  const otdOrders = allOrders.filter((o) => orderMatches(o, filters, 'otd'));
  const otdMap = new Map<string, number>([
    ['Passed', 0],
    ['Failed', 0],
    ['Pending', 0],
  ]);
  for (const o of otdOrders) {
    otdMap.set(o.otdStatus, (otdMap.get(o.otdStatus) ?? 0) + 1);
  }
  const otdStatuses: FacetOption[] = ['Passed', 'Failed', 'Pending'].map((value) => ({
    value,
    count: otdMap.get(value) ?? 0,
  }));
  const pmcStartDates = buildFacetOptions(
    allOrders.filter((o) => orderMatches(o, filters, 'pmcStart')),
    (o) => (o.pmcKnitStartIso ? [o.pmcKnitStartIso] : []),
    true
  );
  const pmcEndDates = buildFacetOptions(
    allOrders.filter((o) => orderMatches(o, filters, 'pmcEnd')),
    (o) => (o.pmcKnitEndIso ? [o.pmcKnitEndIso] : []),
    true
  );

  return {
    criteriaFilteredOrders,
    filteredOrders,
    kpis: {
      totalOrders: filteredOrders.length,
      runningOrders,
      completeOrders,
      pendingOrders,
      requiredQty,
      greyQty,
      productionQty,
      knittingBalance,
    },
    facets: {
      buyers,
      leaders,
      fabTypes,
      colors,
      gaugeDias,
      fgsms,
      otdStatuses,
      pmcStartDates,
      pmcEndDates,
    },
  };
}

// ---------------------------------------------------------------------------
// Textile Close By PMC Classification, Grouping & Faceted Filtering
// ---------------------------------------------------------------------------
export function classifyPmcStatusCategory(rawStatus: string | null | undefined): PmcStatusCategory {
  const s = String(rawStatus ?? '').trim().toLowerCase();
  if (/cancel|abort|drop|void/.test(s)) return 'cancel';
  if (/complete|closed|close|done|finish|pmc/.test(s)) return 'complete';
  return 'running';
}

export function groupPmcRecords(records: TextileClosePmcRecord[]): PmcOrderGroup[] {
  const map = new Map<string, TextileClosePmcRecord[]>();
  for (const r of records) {
    const key = normalizeOrderNoKey(r.orderNo);
    if (!key) continue;
    const arr = map.get(key) ?? [];
    arr.push(r);
    map.set(key, arr);
  }

  const groups: PmcOrderGroup[] = [];
  for (const items of map.values()) {
    const first = items[0];
    const totalReqQty = items.reduce((s, it) => s + it.reqQty, 0);
    const totalGreyQty = items.reduce((s, it) => s + it.greyQty, 0);
    const totalProduction = items.reduce((s, it) => s + it.production, 0);
    const totalKnitBal = items.reduce((s, it) => s + it.knitBal, 0);
    const completionPct =
      totalReqQty > 0 ? Math.min(100, Math.round((totalProduction / totalReqQty) * 100)) : 0;

    const statuses = Array.from(new Set(items.map((i) => i.status).filter(Boolean)));
    const cats = new Set(items.map((i) => i.statusCategory));
    const statusCategory: PmcStatusCategory = cats.has('cancel') && cats.size === 1
      ? 'cancel'
      : cats.has('running')
      ? 'running'
      : cats.has('complete')
      ? 'complete'
      : 'running';
    const primaryStatus = statuses[0] || (statusCategory === 'complete' ? 'Complete' : statusCategory === 'cancel' ? 'Cancelled' : 'Running');

    groups.push({
      id: first.orderNo,
      orderNo: first.orderNo,
      primaryStatus,
      statusCategory,
      buyerName: first.buyerName || 'Unassigned',
      teamLeader: first.teamLeader || 'Unassigned',
      totalReqQty,
      totalGreyQty,
      totalProduction,
      totalKnitBal,
      completionPct,
      closedDate: items.find((i) => i.closedDate)?.closedDate || '',
      remarks: items.map((i) => i.remarks).filter(Boolean).join(' · '),
      itemCount: items.length,
      colors: Array.from(new Set(items.map((i) => i.color).filter((v) => v && v !== '—'))),
      fabTypes: Array.from(new Set(items.map((i) => i.fabType).filter((v) => v && v !== '—'))),
      fgsms: Array.from(new Set(items.map((i) => i.fgsm).filter((v) => v && v !== '—'))),
      statuses,
      items: [...items].sort((a, b) => {
        const c = COLLATOR.compare(a.color, b.color);
        if (c !== 0) return c;
        return COLLATOR.compare(a.fabType, b.fabType);
      }),
    });
  }

  return groups.sort((a, b) => COLLATOR.compare(b.orderNo, a.orderNo));
}

function pmcGroupMatches(
  g: PmcOrderGroup,
  f: PmcFilterState,
  skip?: keyof PmcFilterState | 'status'
): boolean {
  if (skip !== 'status' && skip !== 'statusCategory' && f.statusCategory && f.statusCategory !== 'all') {
    if (g.statusCategory !== f.statusCategory) return false;
  }
  if (skip !== 'status' && skip !== 'statusExact' && f.statusExact) {
    if (!g.statuses.includes(f.statusExact)) return false;
  }
  if (skip !== 'buyer' && f.buyer) {
    if (g.buyerName !== f.buyer) return false;
  }
  if (skip !== 'leader' && f.leader) {
    if (g.teamLeader !== f.leader) return false;
  }
  if (skip !== 'search' && f.search && f.search.trim()) {
    const q = f.search.trim().toLowerCase();
    const parts = [
      g.orderNo,
      g.buyerName,
      g.teamLeader,
      g.primaryStatus,
      ...g.colors,
      ...g.fabTypes,
      ...g.fgsms,
      ...g.items.map((it) => `${it.fWidth} ${it.status} ${it.remarks}`),
    ];
    if (!parts.join(' ').toLowerCase().includes(q)) return false;
  }
  return true;
}

export function computePmcFaceted(allGroups: PmcOrderGroup[], filters: PmcFilterState) {
  const statusFreeGroups = allGroups.filter((g) => pmcGroupMatches(g, filters, 'status'));
  const filteredGroups = allGroups.filter((g) => pmcGroupMatches(g, filters));

  let completeOrders = 0;
  let cancelOrders = 0;
  let runningOrders = 0;
  for (const g of statusFreeGroups) {
    if (g.statusCategory === 'complete') completeOrders++;
    else if (g.statusCategory === 'cancel') cancelOrders++;
    else runningOrders++;
  }

  let greyQty = 0;
  let productionQty = 0;
  let totalFilteredRecords = 0;
  for (const g of filteredGroups) {
    greyQty += g.totalGreyQty;
    productionQty += g.totalProduction;
    totalFilteredRecords += g.itemCount;
  }

  const countGroupFacet = (groups: PmcOrderGroup[], fn: (g: PmcOrderGroup) => string[]): FacetOption[] => {
    const m = new Map<string, number>();
    for (const g of groups) {
      for (const v of new Set(fn(g).filter((x) => x && x !== '—'))) {
        m.set(v, (m.get(v) ?? 0) + 1);
      }
    }
    return Array.from(m.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => COLLATOR.compare(a.value, b.value));
  };

  return {
    filteredGroups,
    totalFilteredRecords,
    kpis: {
      completeOrders,
      cancelOrders,
      runningOrders,
      greyQty,
      productionQty,
    },
    facets: {
      buyers: countGroupFacet(allGroups.filter((g) => pmcGroupMatches(g, filters, 'buyer')), (g) => [g.buyerName]),
      leaders: countGroupFacet(allGroups.filter((g) => pmcGroupMatches(g, filters, 'leader')), (g) => [g.teamLeader]),
      statuses: countGroupFacet(statusFreeGroups, (g) => g.statuses),
    },
  };
}

/**
 * Converts a PMC order group into the shared KnittingStatusOrder shape for the Snipping Tool modal.
 */
export function convertPmcGroupToSnipOrder(group: PmcOrderGroup): KnittingStatusOrder {
  const condition: KnittingCondition =
    group.statusCategory === 'complete'
      ? 'Complete'
      : group.statusCategory === 'cancel'
      ? 'Pending'
      : calculateKnittingCondition(group.totalGreyQty, group.totalKnitBal);

  return {
    id: group.id,
    orderNo: group.orderNo,
    condition,
    buyerName: group.buyerName,
    teamLeader: group.teamLeader,
    pmcKnitStartDate: '',
    pmcKnitStartIso: '',
    actualKnitStartDate: '',
    actualKnitStartIso: '',
    startOtd: 'Pending',
    pmcKnitEndDate: '',
    pmcKnitEndIso: '',
    actualKnitEndDate: formatDateDDMMMYYYY(group.closedDate) || group.closedDate,
    actualKnitEndIso: '',
    endOtd: group.statusCategory === 'complete' ? 'Passed' : 'Pending',
    otdStatus: group.statusCategory === 'complete' ? 'Passed' : 'Pending',
    reqQty: group.totalReqQty,
    greyQty: group.totalGreyQty,
    production: group.totalProduction,
    knitBalance: group.totalKnitBal,
    itemCount: group.itemCount,
    remarks: group.remarks,
    closedDate: group.closedDate,
    source: 'pmc',
    otdStatuses: [group.statusCategory === 'complete' ? 'Passed' : 'Pending'],
    fabTypes: group.fabTypes,
    colors: group.colors,
    gaugeDias: [],
    fgsms: group.fgsms,
    items: group.items.map((it) => ({
      id: it.id,
      color: it.color,
      mcType: '—',
      fabType: it.fabType,
      fgsm: it.fgsm,
      fWidth: it.fWidth,
      yarnCount: '—',
      gaugeDia: '—',
      pmcKnitStartDate: '',
      pmcKnitStartIso: '',
      actualKnitStartDate: '',
      actualKnitStartIso: '',
      startOtd: 'Pending',
      pmcKnitEndDate: '',
      pmcKnitEndIso: '',
      actualKnitEndDate: formatDateDDMMMYYYY(it.closedDate) || it.closedDate,
      actualKnitEndIso: '',
      endOtd: it.statusCategory === 'complete' ? 'Passed' : 'Pending',
      otdStatus: it.statusCategory === 'complete' ? 'Passed' : 'Pending',
      reqQty: it.reqQty,
      greyQty: it.greyQty,
      production: it.production,
      hold: 0,
      reject: 0,
      itmQty: 0,
      knitBalance: it.knitBal,
      productionUnit: '',
      avgProdPerDay: 0,
      remarks: it.remarks,
      condition: calculateKnittingCondition(it.greyQty, it.knitBal),
    })),
  };
}

// ---------------------------------------------------------------------------
// Pre-flight Duplicate Detection & Grouping for Excel Import
// ---------------------------------------------------------------------------
export interface ImportConflict {
  rowIndex: number;
  orderNo: string;
  key: string;
  reason: string;
}

function getHeaderVal(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    const ck = cand.toLowerCase().replace(/[^a-z0-9]/g, '');
    const found = keys.find((k) => k.toLowerCase().replace(/[^a-z0-9]/g, '') === ck);
    if (found !== undefined) return row[found];
  }
  return undefined;
}

export function buildRunningOrdersImportPlan(
  rawRows: Record<string, unknown>[],
  planIndex?: OrderPlanEnrichmentIndex
) {
  const orderMap = new Map<
    string,
    {
      orderNo: string;
      buyerName: string;
      teamLeader: string;
      remarks: string;
      items: KnittingStatusItem[];
      itemKeys: Set<string>;
    }
  >();
  const conflicts: ImportConflict[] = [];
  let missingOrderNoRows = 0;

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const orderNo = normalizeOrderNo(
      getHeaderVal(r, ['order_no', 'Order No.', 'Order No', 'Order Number', 'EWO'])
    );
    if (!orderNo) {
      missingOrderNoRows++;
      conflicts.push({
        rowIndex: i + 2,
        orderNo: '—',
        key: 'missing',
        reason: 'Missing Order No.',
      });
      continue;
    }

    const orderKey = normalizeOrderNoKey(orderNo);
    const buyerName = cleanStr(getHeaderVal(r, ['buyer_name', 'Buyer Name', 'Buyer'])) || 'Unassigned';
    const teamLeader = cleanStr(getHeaderVal(r, ['team_leader', 'Team Leader', 'Leader', 'TL'])) || 'Unassigned';
    const remarks = cleanStr(getHeaderVal(r, ['remarks', 'Remarks', 'Note']));

    const item = normalizeKnittingItem(
      {
        color: getHeaderVal(r, ['color', 'Color', 'Colour']),
        mcType: getHeaderVal(r, ['mc_type', 'M/C Type', 'MC Type', 'Machine Type']),
        fabType: getHeaderVal(r, ['fab_type', 'Fab. Type', 'Fab Type', 'Fabrication', 'Fabric Type']),
        fgsm: getHeaderVal(r, ['fgsm', 'FGSM', 'GSM']),
        fWidth: getHeaderVal(r, ['f_width', 'F. Width', 'F Width', 'Width']),
        yarnCount: getHeaderVal(r, ['yarn_count', 'Yarn Count', 'ActualCount', 'Actual Count']),
        gaugeDia: getHeaderVal(r, ['gauge_dia', 'Gauge & Dia', 'Gauge Dia']),
        pmcKnitStartDate: getHeaderVal(r, ['pmc_knit_start', 'PMC Knit Start', 'Knit Start Plan', 'PMC K-START', 'PMC K-Start', 'PMC Start', 'PMC Start Date', 'pmc_k_start']),
        actualKnitStartDate: getHeaderVal(r, ['actual_knit_start', 'Actual Knit Start', 'A. Knit Start', 'A. Knit Star', 'A Knit Start', 'Actual Start', 'Actual Start Date', 'Knit Start', 'knit_start_date', 'a_knit_start']),
        pmcKnitEndDate: getHeaderVal(r, ['pmc_knit_end', 'PMC Knit End', 'Knit End Plan', 'PMC K-END', 'PMC K-End', 'PMC End', 'PMC End Date', 'pmc_k_end']),
        actualKnitEndDate: getHeaderVal(r, ['actual_knit_end', 'Actual Knit End', 'Last Knit', 'Last Knit Date', 'Last Production Date', 'Last Production', 'Last Prod Date', 'Actual End', 'Actual End Date', 'Knit End', 'knit_end_date', 'last_knit', 'last_knit_date']),
        startOtd: getHeaderVal(r, ['start_otd', 'Start OTD', 'knit_start_otd']),
        endOtd: getHeaderVal(r, ['end_otd', 'End OTD', 'knit_end_otd']),
        reqQty: getHeaderVal(r, ['req_qty', 'Req. Qty', 'Req. Qty (Kg)', 'Req QTY', 'Required QTY']),
        greyQty: getHeaderVal(r, ['grey_qty', 'Grey Qty', 'Grey Qty (Kg)', 'Grey QTY']),
        production: getHeaderVal(r, ['production', 'Production', 'Production (Kg)', 'Prod Qty']),
        hold: getHeaderVal(r, ['hold', 'Hold']),
        reject: getHeaderVal(r, ['reject', 'Reject']),
        itmQty: getHeaderVal(r, ['itm_qty', 'ITM QTY', 'ITM Qty']),
        knitBalance: getHeaderVal(r, ['knit_balance', 'Knit Balance', 'Knit Balance (Kg)', 'Knit Bal']),
        productionUnit: getHeaderVal(r, ['production_unit', 'Production Unit', 'Unit']),
        avgProdPerDay: getHeaderVal(r, ['avg_prod_per_day', 'Avg. Prod/Day', 'Avg Prod/Day']),
        remarks,
      },
      `${orderNo}-${i + 1}`,
      orderNo,
      planIndex
    );

    const bucket = orderMap.get(orderKey) ?? {
      orderNo,
      buyerName,
      teamLeader,
      remarks,
      items: [],
      itemKeys: new Set<string>(),
    };

    const itemSignature = [
      normalizeColorKey(item.color),
      item.mcType.toLowerCase(),
      item.fabType.toLowerCase(),
      item.fgsm.toLowerCase(),
      item.fWidth.toLowerCase(),
      item.gaugeDia.toLowerCase(),
    ].join('|');

    if (bucket.itemKeys.has(itemSignature)) {
      conflicts.push({
        rowIndex: i + 2,
        orderNo,
        key: itemSignature,
        reason: `Duplicate fabric specification for ${orderNo} (${item.color} / ${item.fabType} / ${item.fgsm}).`,
      });
      continue;
    }
    bucket.itemKeys.add(itemSignature);
    bucket.items.push(item);
    orderMap.set(orderKey, bucket);
  }

  const orders: KnittingStatusOrder[] = Array.from(orderMap.values()).map((b) =>
    aggregateRunningOrder({
      id: b.orderNo,
      orderNo: b.orderNo,
      buyerName: b.buyerName,
      teamLeader: b.teamLeader,
      remarks: b.remarks,
      items: b.items,
    })
  );

  return {
    orders,
    uniqueOrderCount: orders.length,
    totalItemCount: orders.reduce((s, o) => s + o.itemCount, 0),
    missingOrderNoRows,
    conflicts,
  };
}

export function buildPmcImportPlan(rawRows: Record<string, unknown>[]) {
  const records: Array<Omit<TextileClosePmcRecord, 'id' | 'statusCategory'>> = [];
  const conflicts: ImportConflict[] = [];
  const seenKeys = new Set<string>();
  const uniqueOrders = new Set<string>();

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const orderNo = normalizeOrderNo(
      getHeaderVal(r, ['order_no', 'Order No.', 'Order No', 'Order Number'])
    );
    if (!orderNo) {
      conflicts.push({
        rowIndex: i + 2,
        orderNo: '—',
        key: 'missing',
        reason: 'Missing Order No.',
      });
      continue;
    }

    const status = cleanStr(getHeaderVal(r, ['status', 'Status'])) || 'Complete';
    const buyerName = cleanStr(getHeaderVal(r, ['buyer_name', 'Buyer Name', 'Buyer'])) || 'Unassigned';
    const teamLeader = cleanStr(getHeaderVal(r, ['team_leader', 'Team Leader', 'Leader'])) || 'Unassigned';
    const fgsm = cleanStr(getHeaderVal(r, ['fgsm', 'FGSM', 'GSM'])) || '—';
    const fWidth = cleanStr(getHeaderVal(r, ['f_width', 'F. Width', 'F.Width', 'Width'])) || '—';
    const color = cleanStr(getHeaderVal(r, ['color', 'Color', 'Colour'])) || '—';
    const fabType = cleanStr(getHeaderVal(r, ['fab_type', 'Fab. Type', 'Fab Type', 'Fabrication'])) || '—';
    const reqQty = safeNum(getHeaderVal(r, ['req_qty', 'Req QTY', 'Req. Qty', 'Required QTY']));
    const greyQty = safeNum(getHeaderVal(r, ['grey_qty', 'Grey QTY', 'Grey Qty']));
    const production = safeNum(getHeaderVal(r, ['production', 'Production', 'Prod Qty']));
    const rawBal = getHeaderVal(r, ['knit_bal', 'Knit Bal', 'Knit Balance', 'knit_balance']);
    const knitBal =
      rawBal !== undefined && rawBal !== null && rawBal !== ''
        ? safeNum(rawBal)
        : Math.max(0, greyQty - production);
    const closedDate = normalizeKnittingDate(
      getHeaderVal(r, ['closed_date', 'Closed Date', 'Close Date'])
    ).iso || cleanStr(getHeaderVal(r, ['closed_date', 'Closed Date', 'Close Date']));
    const remarks = cleanStr(getHeaderVal(r, ['remarks', 'Remarks']));

    const lineKey = [
      normalizeOrderNoKey(orderNo),
      normalizeColorKey(color),
      fabType.toLowerCase(),
      fgsm.toLowerCase(),
      fWidth.toLowerCase(),
    ].join('|');

    if (seenKeys.has(lineKey)) {
      conflicts.push({
        rowIndex: i + 2,
        orderNo,
        key: lineKey,
        reason: `Duplicate PMC line for ${orderNo} (${color} / ${fabType} / ${fgsm} / ${fWidth}).`,
      });
      continue;
    }
    seenKeys.add(lineKey);
    uniqueOrders.add(normalizeOrderNoKey(orderNo));

    records.push({
      status,
      orderNo,
      buyerName,
      teamLeader,
      fgsm,
      fWidth,
      color,
      fabType,
      reqQty,
      greyQty,
      production,
      knitBal,
      closedDate,
      remarks,
    });
  }

  return {
    records,
    uniqueOrderCount: uniqueOrders.size,
    totalLineCount: records.length,
    conflicts,
  };
}
