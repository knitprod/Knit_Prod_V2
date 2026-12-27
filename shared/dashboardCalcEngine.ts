/**
 * Epyllion Knitex Ltd. — Canonical Dashboard Calculation Engine (V2)
 *
 * Pure, zero-dependency calculation module shared identically across:
 *   - Main Dashboard
 *   - Floor Dashboard
 *   - Management Dashboard
 *   - Floating KPI HUD / Summary API
 *   - Production Summary & Secondary Element Cards
 *
 * Strict Data Integrity: Every metric derives strictly from real database rows.
 * Missing data evaluates to 0 (never hardcoded/mock production figures).
 */

export type DashboardDateMode = 'default' | 'single' | 'range' | 'month' | 'year' | 'all';

export interface CanonicalLedgerRow {
  id?: string | number | null;
  date?: string | null;
  month?: string | null;
  year?: string | number | null;
  floor?: string | null;
  unit?: string | null;
  remarks?: string | null;
  // Production & Targets (Kg)
  target?: number | string | null;
  target_bulk?: number | string | null;
  shift_a?: number | string | null;
  shift_b?: number | string | null;
  shift_c?: number | string | null;
  total_production?: number | string | null;
  bulk_prod?: number | string | null;
  sample_prod?: number | string | null;
  // Machines
  total_machines?: number | string | null;
  running_bulk?: number | string | null;
  running_sample?: number | string | null;
  running_machine?: number | string | null;
  idle_mc?: number | string | null;
  // Optional pre-calculated ratios
  efficiency?: number | string | null;
  capacity_utilization?: number | string | null;
  pro_per_mc?: number | string | null;
  // Quality & Scrap
  reject?: number | string | null;
  reject_pct?: number | string | null;
  hold?: number | string | null;
  hold_pct?: number | string | null;
  jhute_cutpcs?: number | string | null;
  jhute_cutpcs_pct?: number | string | null;
  // Manpower
  total_operator?: number | string | null;
  absent?: number | string | null;
  absent_pct?: number | string | null;
  // Secondary Elements / Consumables
  needle_broken?: number | string | null;
  set_change_needle?: number | string | null;
  sinker_broken?: number | string | null;
  set_change_sinker?: number | string | null;
  oil_consumption?: number | string | null;
  belt_broken?: number | string | null;
  other_spare_parts_name?: string | null;
  other_spare_parts_qty?: number | string | null;
  // Sub-Contact Logistics
  production_flat_knit?: number | string | null;
  yarn_issued?: number | string | null;
  running_factories?: number | string | null;
  total_running_factories?: number | string | null;
  number_vehicles?: number | string | null;
  fabric_return?: number | string | null;
  otd?: number | string | null;
  achievment_circular?: number | string | null;
}

export interface CanonicalUnitMasterRow {
  unit_name?: string | null;
  production_capacity?: number | string | null;
  total_machine?: number | string | null;
  avg_prod_per_machine?: number | string | null;
  target_efficiency?: number | string | null;
  display_order?: number | string | null;
}

export interface CanonicalUnitSpec {
  code: string;
  label: string;
  dailyCapacityKg: number;
  totalMachines: number;
  avgProdPerMc: number;
  targetEfficiency: number;
  displayOrder: number;
  launchCutoffDate: string | null;
}

export const ESL_EXT_2_LAUNCH_DATE = '2026-11-01';
export const DEFAULT_EFFICIENCY_TARGET_PCT = 85.0;

/**
 * Default fallback factory_units specifications (used only if a unit row is missing in DB).
 */
export const DEFAULT_IN_HOUSE_UNITS: readonly CanonicalUnitSpec[] = [
  {
    code: 'EKL',
    label: 'EKL',
    dailyCapacityKg: 6350,
    totalMachines: 29,
    avgProdPerMc: 230,
    targetEfficiency: 85,
    displayOrder: 1,
    launchCutoffDate: null,
  },
  {
    code: 'EFL',
    label: 'EFL',
    dailyCapacityKg: 16140,
    totalMachines: 66,
    avgProdPerMc: 230,
    targetEfficiency: 85,
    displayOrder: 2,
    launchCutoffDate: null,
  },
  {
    code: 'EFL-2',
    label: 'EFL-2',
    dailyCapacityKg: 12320,
    totalMachines: 43,
    avgProdPerMc: 280,
    targetEfficiency: 85,
    displayOrder: 3,
    launchCutoffDate: null,
  },
  {
    code: 'AUTO STRIPE',
    label: 'Auto Stripe',
    dailyCapacityKg: 1000,
    totalMachines: 10,
    avgProdPerMc: 120,
    targetEfficiency: 85,
    displayOrder: 4,
    launchCutoffDate: null,
  },
  {
    code: 'EFL-EXTENSION',
    label: 'EFL-Ext',
    dailyCapacityKg: 6620,
    totalMachines: 38,
    avgProdPerMc: 180,
    targetEfficiency: 85,
    displayOrder: 5,
    launchCutoffDate: null,
  },
  {
    code: 'ESL-EXTENSION',
    label: 'ESL-Ext',
    dailyCapacityKg: 7570,
    totalMachines: 36,
    avgProdPerMc: 200,
    targetEfficiency: 85,
    displayOrder: 6,
    launchCutoffDate: null,
  },
  {
    code: 'ESL-EXT-2',
    label: 'ESL-EXT-2',
    dailyCapacityKg: 4200,
    totalMachines: 18,
    avgProdPerMc: 233.33,
    targetEfficiency: 85,
    displayOrder: 7,
    launchCutoffDate: ESL_EXT_2_LAUNCH_DATE,
  },
] as const;

export const CANONICAL_FLOOR_ORDER = [
  'EKL',
  'EFL',
  'EFL-2',
  'AUTO STRIPE',
  'EFL-EXTENSION',
  'ESL-EXTENSION',
  'ESL-EXT-2',
  'SUB-CONTACT',
] as const;

export const FLOOR_SHORT_LABELS: Record<string, string> = {
  EKL: 'EKL',
  EFL: 'EFL',
  'EFL-2': 'EFL-2',
  'AUTO STRIPE': 'Auto Stripe',
  'EFL-EXTENSION': 'EFL-Ext',
  'ESL-EXTENSION': 'ESL-Ext',
  'ESL-EXT-2': 'ESL-EXT-2',
  'SUB-CONTACT': 'Sub-Contact',
};

/** Exact columns required from production_ledger for the canonical engine. */
export const CANONICAL_LEDGER_COLUMNS = [
  'id',
  'date',
  'month',
  'year',
  'floor',
  'unit',
  'remarks',
  'target',
  'target_bulk',
  'shift_a',
  'shift_b',
  'shift_c',
  'total_production',
  'bulk_prod',
  'sample_prod',
  'total_machines',
  'running_bulk',
  'running_sample',
  'running_machine',
  'idle_mc',
  'efficiency',
  'capacity_utilization',
  'pro_per_mc',
  'reject',
  'reject_pct',
  'hold',
  'hold_pct',
  'jhute_cutpcs',
  'jhute_cutpcs_pct',
  'total_operator',
  'absent',
  'absent_pct',
  'needle_broken',
  'set_change_needle',
  'sinker_broken',
  'set_change_sinker',
  'oil_consumption',
  'belt_broken',
  'other_spare_parts_name',
  'other_spare_parts_qty',
  'production_flat_knit',
  'yarn_issued',
  'running_factories',
  'total_running_factories',
  'number_vehicles',
  'fabric_return',
  'otd',
  'achievment_circular',
] as const;

export function safeNum(v: unknown): number {
  if (v === null || v === undefined || v === '') return 0;
  const n = typeof v === 'string' ? Number(v.replace(/,/g, '').replace(/%/g, '').trim()) : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function round1(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 10) / 10 : 0;
}

export function round2(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

/** Auto-scale Excel decimal ratios (0 < v <= 1.5 → v * 100). */
export function normalizePctRatio(v: unknown): number {
  const n = safeNum(v);
  if (n <= 0) return 0;
  return n <= 1.5 ? n * 100 : n;
}

function squashKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Exact normalized unit key matching:
 *   - EFL never matches EFL-2 or EFL-Extension
 *   - EFL-Extension never matches ESL-Extension
 *   - ESL-EXT-2 stays distinct from ESL-Extension
 *   - Legacy aliases: esl-ext-1, esl-extension-1 -> ESL-EXT-2
 */
export function normalizeCanonicalUnit(raw: string | null | undefined): string {
  if (!raw) return 'UNASSIGNED';
  const trimmed = String(raw).trim();
  if (!trimmed) return 'UNASSIGNED';
  const key = squashKey(trimmed);

  if (key === 'all' || key === 'allunits') return 'all';
  if (key === 'inhouse' || key === 'inhouseunit' || key === 'inhouseunits') return 'In-House';
  if (key === 'subcontact' || key === 'subcontract' || key === 'subcon') return 'SUB-CONTACT';
  if (key === 'ekl' || key === 'eklunit') return 'EKL';
  if (key === 'efl' || key === 'efl1') return 'EFL';
  if (key === 'efl2') return 'EFL-2';
  if (key === 'autostripe' || key === 'autostrip') return 'AUTO STRIPE';
  if (key === 'eflextension' || key === 'eflext' || key === 'eflextension1') return 'EFL-EXTENSION';
  if (key === 'eslextension' || key === 'eslext') return 'ESL-EXTENSION';
  if (
    key === 'eslext2' ||
    key === 'eslextension2' ||
    key === 'eslext1' ||
    key === 'eslextension1'
  ) {
    return 'ESL-EXT-2';
  }
  return trimmed.toUpperCase();
}

export function isSubContactUnitKey(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const k = squashKey(String(raw));
  return k === 'subcontact' || k === 'subcontract' || k === 'subcon' || (k.includes('sub') && k.includes('cont'));
}

export function isSubContactRecord(r: Pick<CanonicalLedgerRow, 'unit' | 'floor' | 'remarks'>): boolean {
  if (isSubContactUnitKey(r.unit) || isSubContactUnitKey(r.floor)) return true;
  const rem = String(r.remarks ?? '').toLowerCase();
  return rem.includes('sub-contact') || rem.includes('subcontact') || rem.includes('sub-contract');
}

export function resolveRecordUnitKey(r: Pick<CanonicalLedgerRow, 'unit' | 'floor' | 'remarks'>): string {
  if (isSubContactRecord(r)) return 'SUB-CONTACT';
  const rawFloor = String(r.floor ?? '').trim();
  if (rawFloor && !isSubContactUnitKey(rawFloor)) {
    const canon = normalizeCanonicalUnit(rawFloor);
    if (canon !== 'In-House' && canon !== 'UNASSIGNED') return canon;
  }
  const rawUnit = String(r.unit ?? '').trim();
  if (rawUnit) {
    const canon = normalizeCanonicalUnit(rawUnit);
    if (canon !== 'In-House' && canon !== 'UNASSIGNED') return canon;
  }
  return 'UNASSIGNED';
}

export function getShortFloorLabel(unitKey: string): string {
  return FLOOR_SHORT_LABELS[unitKey] ?? unitKey;
}

export function formatDateShort(iso: string): string {
  if (!iso || iso.length < 10) return iso;
  const dt = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return iso.slice(5, 10);
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

export function isDateActiveForUnitSpec(unitKey: string, dateStr: string | null | undefined): boolean {
  if (!dateStr) return false;
  if (unitKey === 'ESL-EXT-2') {
    return dateStr.slice(0, 10) >= ESL_EXT_2_LAUNCH_DATE;
  }
  return true;
}

export function buildUnitSpecMap(
  masterRows: CanonicalUnitMasterRow[]
): Map<string, CanonicalUnitSpec> {
  const map = new Map<string, CanonicalUnitSpec>();
  for (const def of DEFAULT_IN_HOUSE_UNITS) {
    map.set(def.code, { ...def });
  }
  for (const row of masterRows) {
    const rawName = String(row.unit_name ?? '').trim();
    if (!rawName) continue;
    const code = normalizeCanonicalUnit(rawName);
    if (code === 'all' || code === 'In-House' || code === 'UNASSIGNED') continue;
    const prev = map.get(code);
    const cap = safeNum(row.production_capacity);
    const mc = safeNum(row.total_machine);
    const avg = safeNum(row.avg_prod_per_machine);
    const te = normalizePctRatio(row.target_efficiency);
    const ord = safeNum(row.display_order);

    map.set(code, {
      code,
      label: prev?.label ?? getShortFloorLabel(code),
      dailyCapacityKg: cap > 0 ? cap : prev?.dailyCapacityKg ?? 0,
      totalMachines: mc > 0 ? Math.round(mc) : prev?.totalMachines ?? 0,
      avgProdPerMc: avg > 0 ? avg : prev?.avgProdPerMc ?? 0,
      targetEfficiency: te > 0 ? te : prev?.targetEfficiency ?? DEFAULT_EFFICIENCY_TARGET_PCT,
      displayOrder: ord > 0 ? ord : prev?.displayOrder ?? 50,
      launchCutoffDate: code === 'ESL-EXT-2' ? ESL_EXT_2_LAUNCH_DATE : prev?.launchCutoffDate ?? null,
    });
  }
  return map;
}

/**
 * Derive per-row production, targets, and machines using exact V2 formulas.
 */
export interface NormalizedLedgerRow {
  date: string;
  month: string;
  year: string;
  unitKey: string;
  isSubContact: boolean;
  target: number;
  targetBulk: number;
  bulkProd: number;
  sampleProd: number;
  totalProduction: number;
  runningBulk: number;
  runningSample: number;
  runningActive: number;
  idleMc: number;
  totalMachines: number;
  efficiencyRaw: number;
  capacityUtilRaw: number;
  reject: number;
  rejectPctRaw: number;
  hold: number;
  holdPctRaw: number;
  jhute: number;
  jhutePctRaw: number;
  totalOperator: number;
  absent: number;
  absentPctRaw: number;
  needleBroken: number;
  setChangeNeedle: number;
  sinkerBroken: number;
  setChangeSinker: number;
  oilConsumption: number;
  beltBroken: number;
  otherSparePartsName: string;
  otherSparePartsQty: number;
  flatKnitProd: number;
  yarnIssued: number;
  runningFactories: number;
  vehicles: number;
  fabricReturn: number;
  otdPct: number;
  achvCircularPct: number;
}

export function normalizeLedgerRow(
  r: CanonicalLedgerRow,
  specMap: Map<string, CanonicalUnitSpec>
): NormalizedLedgerRow {
  const dateStr = r.date ? String(r.date).slice(0, 10) : '';
  const unitKey = resolveRecordUnitKey(r);
  const isSub = unitKey === 'SUB-CONTACT';
  const spec = specMap.get(unitKey);

  const shiftSum = safeNum(r.shift_a) + safeNum(r.shift_b) + safeNum(r.shift_c);
  const rawBulk = r.bulk_prod === null || r.bulk_prod === undefined || r.bulk_prod === '' ? null : safeNum(r.bulk_prod);
  const sampleProd = safeNum(r.sample_prod);
  const rawTotal = safeNum(r.total_production);

  const totalProduction =
    rawTotal > 0
      ? rawTotal
      : shiftSum > 0
      ? shiftSum
      : (rawBulk ?? 0) + sampleProd;

  const bulkProd =
    rawBulk !== null && rawBulk > 0
      ? rawBulk
      : Math.max(0, totalProduction - sampleProd);

  const runBulk = safeNum(r.running_bulk);
  const runSample = safeNum(r.running_sample);
  const runMcExplicit = safeNum(r.running_machine);
  const runningActive = runBulk + runSample > 0 ? runBulk + runSample : runMcExplicit;

  const rawTarget = safeNum(r.target);
  const rawTargetBulk = safeNum(r.target_bulk);
  const fallbackBulkTarget = !isSub && spec && runBulk > 0 ? runBulk * spec.avgProdPerMc : 0;

  const targetBulk = rawTargetBulk > 0 ? rawTargetBulk : rawTarget > 0 ? rawTarget : fallbackBulkTarget;
  const target = rawTarget > 0 ? rawTarget : targetBulk;

  const totalMachines = safeNum(r.total_machines) || spec?.totalMachines || runningActive + safeNum(r.idle_mc);
  const idleMc =
    r.idle_mc !== null && r.idle_mc !== undefined && r.idle_mc !== ''
      ? Math.max(0, safeNum(r.idle_mc))
      : Math.max(0, totalMachines - runningActive);

  const monthStr =
    typeof r.month === 'string' && r.month.trim()
      ? r.month.trim()
      : dateStr
      ? dateStr.slice(0, 7)
      : '';
  const yearStr =
    r.year !== null && r.year !== undefined && String(r.year).trim()
      ? String(r.year).trim()
      : dateStr
      ? dateStr.slice(0, 4)
      : '';

  return {
    date: dateStr,
    month: monthStr,
    year: yearStr,
    unitKey,
    isSubContact: isSub,
    target,
    targetBulk,
    bulkProd,
    sampleProd,
    totalProduction,
    runningBulk: runBulk,
    runningSample: runSample,
    runningActive,
    idleMc,
    totalMachines,
    efficiencyRaw: normalizePctRatio(r.efficiency),
    capacityUtilRaw: normalizePctRatio(r.capacity_utilization),
    reject: safeNum(r.reject),
    rejectPctRaw: normalizePctRatio(r.reject_pct),
    hold: safeNum(r.hold),
    holdPctRaw: normalizePctRatio(r.hold_pct),
    jhute: safeNum(r.jhute_cutpcs),
    jhutePctRaw: normalizePctRatio(r.jhute_cutpcs_pct),
    totalOperator: safeNum(r.total_operator),
    absent: safeNum(r.absent),
    absentPctRaw: normalizePctRatio(r.absent_pct),
    needleBroken: safeNum(r.needle_broken),
    setChangeNeedle: safeNum(r.set_change_needle),
    sinkerBroken: safeNum(r.sinker_broken),
    setChangeSinker: safeNum(r.set_change_sinker),
    oilConsumption: safeNum(r.oil_consumption),
    beltBroken: safeNum(r.belt_broken),
    otherSparePartsName: String(r.other_spare_parts_name ?? '').trim(),
    otherSparePartsQty: safeNum(r.other_spare_parts_qty),
    flatKnitProd: safeNum(r.production_flat_knit),
    yarnIssued: safeNum(r.yarn_issued),
    runningFactories: safeNum(r.total_running_factories) || safeNum(r.running_factories),
    vehicles: safeNum(r.number_vehicles),
    fabricReturn: safeNum(r.fabric_return),
    otdPct: normalizePctRatio(r.otd),
    achvCircularPct: normalizePctRatio(r.achievment_circular),
  };
}

/**
 * Parse "Name(Qty), Name(Qty)" strings from `other_spare_parts_name`,
 * ignoring trailing "Total ..." summaries. Falls back to `(name, qty)` if no
 * parenthesized items are found.
 */
export function parseSparePartsEntries(
  rawName: string,
  fallbackQty: number
): Array<{ name: string; qty: number }> {
  const cleaned = rawName.replace(/\btotal\b.*$/i, '').trim();
  const entries: Array<{ name: string; qty: number }> = [];

  if (cleaned) {
    const regex = /([^,;\n()]+?)\s*\(\s*([\d,]+(?:\.\d+)?)\s*(?:pcs|pc|nos|set|kg|ltr)?\s*\)/gi;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(cleaned)) !== null) {
      const name = match[1].trim().replace(/^[-:•\s]+/, '');
      const qty = safeNum(match[2]);
      if (name && qty > 0 && !/^total$/i.test(name)) {
        entries.push({ name, qty });
      }
    }
  }

  if (entries.length === 0 && fallbackQty > 0) {
    const label = cleaned.replace(/[,;:\s]+$/, '').trim() || 'Unspecified Part';
    entries.push({ name: label, qty: fallbackQty });
  }
  return entries;
}

export interface CanonicalFilterInput {
  dateMode?: DashboardDateMode;
  singleDate?: string;
  dateFrom?: string;
  dateTo?: string;
  month?: string; // YYYY-MM
  year?: string; // YYYY or 'all'
  unit?: string; // 'all' | 'In-House' | 'Sub-Contact' | specific unit code
  buyer?: string;
}

export interface ResolvedDateFilter {
  dateMode: DashboardDateMode;
  singleDate: string | null;
  dateFrom: string | null;
  dateTo: string | null;
  month: string | null;
  year: string | null;
  targetAnchorDate: string | null;
  effectiveDays: number;
  label: string;
}

function diffDaysInclusive(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 1;
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1);
}

export function resolveEffectiveUnitFilter(rawUnit?: string): string {
  if (!rawUnit || !rawUnit.trim()) return 'all';
  const canon = normalizeCanonicalUnit(rawUnit);
  if (canon === 'all') return 'all';
  if (canon === 'In-House') return 'In-House';
  if (isSubContactUnitKey(canon)) return 'SUB-CONTACT';
  return canon;
}

export function matchesUnitFilter(row: NormalizedLedgerRow, unitFilter: string): boolean {
  if (unitFilter === 'all') return true;
  if (unitFilter === 'In-House') return !row.isSubContact;
  if (unitFilter === 'SUB-CONTACT') return row.isSubContact;
  return row.unitKey === unitFilter;
}

export interface CanonicalCalcSummarySeriesItem {
  key: string; // unitKey in Scenario A, ISO date in Scenario B
  label: string;
  unit: string;
  isSubContact: boolean;
  targetBulkKg: number;
  bulkProdKg: number;
  sampleProdKg: number;
  totalProdKg: number;
  achievementPct: number;
  efficiencyPct: number;
  capacityKg: number;
  capacityUtilizationPct: number;
  runningMachines: number;
  idleMachines: number;
  totalMachines: number;
  proPerMc: number;
  holdKg: number;
  holdPct: number;
  rejectKg: number;
  rejectPct: number;
  jhuteKg: number;
  jhutePct: number;
  absent: number;
  totalOperators: number;
  absentPct: number;
  needleBroken: number;
  needleSetChange: number;
  kgPerNeedle: number;
  sinkerBroken: number;
  sinkerSetChange: number;
  kgPerSinker: number;
  oilLtr: number;
  kgPerLtr: number;
  beltBroken: number;
  kgPerBelt: number;
  rowCount: number;
  lastDate: string | null;
  hasRow: boolean;
}

export interface CanonicalDashboardResult {
  cardMode: 'unit' | 'trend_7d';
  appliedUnit: string;
  isSpecificUnit: boolean;
  resolvedDate: ResolvedDateFilter;
  minDate: string | null;
  maxDate: string | null;
  availableUnits: string[];
  availableMonths: string[];
  availableYears: string[];
  filteredRowCount: number;
  excludedPreLaunchRows: number;
  eslAliasesMatched: string[];
  eslActiveProductionKg: number;
  eslActiveDays: number;
  // Totals
  inHouseTargetKg: number;
  inHouseTargetBulkKg: number;
  subContactTargetKg: number;
  subContactTargetBulkKg: number;
  totalTargetKg: number;
  totalTargetBulkKg: number;
  inHouseBulkProdKg: number;
  subContactBulkProdKg: number;
  totalBulkProdKg: number;
  inHouseSampleProdKg: number;
  subContactSampleProdKg: number;
  totalSampleProdKg: number;
  inHouseTotalProdKg: number;
  subContactTotalProdKg: number;
  combinedTotalProdKg: number;
  balanceKg: number;
  // Ratios
  achievementPct: number; // 1 decimal
  efficiencyPct: number; // 2 decimals
  effTargetPct: number; // 1 decimal
  effVariancePct: number; // 1 decimal
  periodPlannedCapacityKg: number;
  capacityUtilizationPct: number; // 2 decimals
  proPerMc: number;
  // Machines (daily averages)
  totalMachines: number;
  avgRunningBulkMc: number;
  avgRunningSampleMc: number;
  avgRunningActiveMc: number;
  idleMc: number;
  maintenanceMc: number;
  machineUtilizationPct: number; // 1 decimal
  idleMcPct: number; // 2 decimals
  // Losses
  idleProductionLossKg: number;
  efficiencyLossKg: number;
  sampleLossKg: number;
  // Quality & Attendance
  qualityRejectKg: number;
  qualityHoldKg: number;
  qualityJhuteKg: number;
  rejectPct: number; // 2 decimals
  holdPct: number; // 2 decimals
  jhutePct: number; // 2 decimals
  cumulativeScrapPct: number;
  qualityPassRatePct: number; // 1 decimal
  totalOperators: number;
  totalAbsent: number;
  absentPct: number; // 2 decimals
  hasAttendance: boolean;
  // Floor Update tracking
  trackedUnits: string[];
  pendingUnits: string[];
  updatedUnitCount: number;
  // Cards / Series (Scenario A: by unit, Scenario B: last 7 recorded dates for unit)
  cardSeries: CanonicalCalcSummarySeriesItem[];
  unitSeriesAll: CanonicalCalcSummarySeriesItem[];
  dailyTrend: Array<{
    date: string;
    qtyKg: number;
    targetKg: number;
    achievementPct: number;
    rejectPct: number;
    efficiencyPct: number;
  }>;
  // Secondary Elements totals
  secondaryTotals: {
    needleBroken: number;
    needleSetChange: number;
    kgPerNeedle: number;
    sinkerBroken: number;
    sinkerSetChange: number;
    kgPerSinker: number;
    oilLtr: number;
    oilAvgLtr: number;
    kgPerLtr: number;
    beltBroken: number;
    kgPerBelt: number;
  };
  spareParts: {
    totalQty: number;
    uniqueTypes: number;
    topPartName: string | null;
    topPartQty: number;
    items: Array<{ name: string; qty: number; units: string[] }>;
  };
  subContactLogistics: {
    flatKnitProdKg: number;
    yarnIssuedKg: number;
    runningFactories: number;
    vehicles: number;
    fabricReturnKg: number;
    otdPct: number;
    achvCircularPct: number;
    hasData: boolean;
  };
}

export function runCanonicalDashboardEngine(params: {
  rawRows: CanonicalLedgerRow[];
  unitMasterRows: CanonicalUnitMasterRow[];
  filters: CanonicalFilterInput;
  allowedUnitsCanon?: Set<string> | null;
}): CanonicalDashboardResult {
  const { rawRows, unitMasterRows, filters, allowedUnitsCanon = null } = params;
  const specMap = buildUnitSpecMap(unitMasterRows);

  const appliedUnit = resolveEffectiveUnitFilter(filters.unit);
  const isSpecificUnit =
    appliedUnit !== 'all' && appliedUnit !== 'In-House' && appliedUnit !== 'SUB-CONTACT';

  // Normalize all rows while tracking aliases, pre-launch exclusions, min/max dates & options
  let minDate: string | null = null;
  let maxDate: string | null = null;
  const unitUniverseSet = new Set<string>(CANONICAL_FLOOR_ORDER);
  const monthSet = new Set<string>();
  const yearSet = new Set<string>();
  const eslAliasesMatched = new Set<string>();
  let excludedPreLaunchRows = 0;

  const validRows: NormalizedLedgerRow[] = [];

  for (const raw of rawRows) {
    const rawUnitStr = String(raw.floor ?? raw.unit ?? '').trim();
    const normRow = normalizeLedgerRow(raw, specMap);

    if (allowedUnitsCanon && !allowedUnitsCanon.has(normRow.unitKey)) {
      continue;
    }

    if (normRow.unitKey === 'ESL-EXT-2') {
      if (rawUnitStr) eslAliasesMatched.add(rawUnitStr.toUpperCase());
      if (!isDateActiveForUnitSpec('ESL-EXT-2', normRow.date)) {
        excludedPreLaunchRows += 1;
        continue;
      }
    }

    if (normRow.date) {
      if (!minDate || normRow.date < minDate) minDate = normRow.date;
      if (!maxDate || normRow.date > maxDate) maxDate = normRow.date;
      monthSet.add(normRow.date.slice(0, 7));
      yearSet.add(normRow.date.slice(0, 4));
    }
    if (normRow.unitKey && normRow.unitKey !== 'UNASSIGNED') {
      unitUniverseSet.add(normRow.unitKey);
    }

    validRows.push(normRow);
  }

  // Resolve dateMode & anchor date
  let mode: DashboardDateMode = filters.dateMode ?? 'default';
  if (mode === 'default') {
    if (filters.singleDate) mode = 'single';
    else if (filters.month) mode = 'month';
    else if (filters.year) mode = 'year';
    else if (filters.dateFrom && filters.dateTo && filters.dateFrom === filters.dateTo) mode = 'single';
    else if (filters.dateFrom || filters.dateTo) mode = 'range';
    else mode = 'default';
  }
  if (mode === 'range' && filters.dateFrom && filters.dateTo && filters.dateFrom === filters.dateTo) {
    mode = 'single';
  }

  // When no filter is provided, automatically pick latest recorded date in production_ledger
  const effectiveSingleDate =
    mode === 'single'
      ? (filters.singleDate || filters.dateFrom || filters.dateTo || maxDate)
      : mode === 'default'
      ? maxDate
      : null;

  const dateFrom = mode === 'range' ? (filters.dateFrom || null) : null;
  const dateTo = mode === 'range' ? (filters.dateTo || null) : null;
  const monthFilter = mode === 'month' ? (filters.month || (maxDate ? maxDate.slice(0, 7) : null)) : null;
  const yearFilter = mode === 'year' ? (filters.year || (maxDate ? maxDate.slice(0, 4) : null)) : null;

  const dateMatches = (r: NormalizedLedgerRow): boolean => {
    if (mode === 'all') return true;
    if (mode === 'default' || mode === 'single') {
      return effectiveSingleDate ? r.date === effectiveSingleDate : true;
    }
    if (mode === 'range') {
      if (dateFrom && r.date < dateFrom) return false;
      if (dateTo && r.date > dateTo) return false;
      return true;
    }
    if (mode === 'month') {
      return monthFilter ? r.date.startsWith(monthFilter) : true;
    }
    if (mode === 'year') {
      if (!yearFilter || yearFilter === 'all') return true;
      return r.year === yearFilter || r.date.startsWith(yearFilter);
    }
    return true;
  };

  // Rows matching the date filter (all units, for Floor Update tracking)
  const dateScopedAllUnits = validRows.filter(dateMatches);
  // Rows matching both date filter AND unit scope filter
  const filteredRows = dateScopedAllUnits.filter((r) => matchesUnitFilter(r, appliedUnit));

  // Unique recorded dates in filteredRows
  const distinctFilteredDates = new Set<string>();
  for (const r of filteredRows) {
    if (r.date) distinctFilteredDates.add(r.date);
  }
  const distinctDateCount = distinctFilteredDates.size;

  // Effective Days per specification
  let effectiveDays = 1;
  if (mode === 'single' || mode === 'default') {
    effectiveDays = 1;
  } else if (mode === 'range') {
    if (dateFrom && dateTo) {
      effectiveDays = diffDaysInclusive(dateFrom, dateTo);
    } else {
      effectiveDays = Math.max(1, distinctDateCount);
    }
  } else {
    // month / year / all: count of unique recorded dates
    effectiveDays = Math.max(1, distinctDateCount);
  }

  const targetAnchorDate =
    effectiveSingleDate || dateTo || dateFrom || (monthFilter ? `${monthFilter}-31` : null) || maxDate;

  const dateLabel =
    mode === 'all'
      ? 'All Dates'
      : mode === 'single' || mode === 'default'
      ? effectiveSingleDate || 'Latest Date'
      : mode === 'range'
      ? `${dateFrom || minDate || 'Start'} to ${dateTo || maxDate || 'Latest'}`
      : mode === 'month'
      ? `Month ${monthFilter || ''}`
      : yearFilter === 'all'
      ? 'All Years'
      : `Year ${yearFilter || ''}`;

  // Tracked factory universe (strictly RBAC-scoped + ESL-EXT-2 launch date aware)
  const refDateForFloorList = targetAnchorDate || maxDate;
  const trackedUnits = Array.from(unitUniverseSet)
    .filter((u) => u && u !== 'UNASSIGNED')
    .filter((u) => !allowedUnitsCanon || allowedUnitsCanon.has(u))
    .filter((u) => {
      if (appliedUnit === 'In-House' && isSubContactUnitKey(u)) return false;
      if (appliedUnit === 'SUB-CONTACT' && !isSubContactUnitKey(u)) return false;
      if (isSpecificUnit && u !== appliedUnit) return false;
      if (u === 'ESL-EXT-2' && refDateForFloorList && refDateForFloorList < ESL_EXT_2_LAUNCH_DATE) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const ia = CANONICAL_FLOOR_ORDER.indexOf(a as (typeof CANONICAL_FLOOR_ORDER)[number]);
      const ib = CANONICAL_FLOOR_ORDER.indexOf(b as (typeof CANONICAL_FLOOR_ORDER)[number]);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

  // Floor Update tracking across ALL tracked units for the target date(s)
  const updatedUnitSet = new Set<string>();
  for (const r of dateScopedAllUnits) {
    updatedUnitSet.add(r.unitKey);
  }
  const pendingUnits = trackedUnits.filter((u) => !updatedUnitSet.has(u));

  // Target Efficiency benchmark
  let effTargetSum = 0;
  let effTargetCnt = 0;
  for (const u of trackedUnits) {
    if (!isSubContactUnitKey(u)) {
      const te = specMap.get(u)?.targetEfficiency ?? 0;
      if (te > 0) {
        effTargetSum += te;
        effTargetCnt += 1;
      }
    }
  }
  const effTargetPct = round1(effTargetCnt > 0 ? effTargetSum / effTargetCnt : DEFAULT_EFFICIENCY_TARGET_PCT);

  // Aggregate main KPIs across filteredRows
  let inHouseTargetKg = 0;
  let inHouseTargetBulkKg = 0;
  let subContactTargetKg = 0;
  let subContactTargetBulkKg = 0;
  let inHouseBulkProdKg = 0;
  let subContactBulkProdKg = 0;
  let inHouseSampleProdKg = 0;
  let subContactSampleProdKg = 0;
  let inHouseTotalProdKg = 0;
  let subContactTotalProdKg = 0;

  let qualityRejectKg = 0;
  let qualityHoldKg = 0;
  let qualityJhuteKg = 0;
  let totalOperators = 0;
  let totalAbsent = 0;
  let hasAttendance = false;

  let eslActiveProductionKg = 0;
  const eslActiveDates = new Set<string>();
  const activeInHouseUnits = new Set<string>();
  const inHouseRows: NormalizedLedgerRow[] = [];
  const subContactRows: NormalizedLedgerRow[] = [];

  // Daily machine sums (In-House only)
  const dailyMcMap = new Map<string, { bulk: number; sample: number; active: number }>();

  // Sub-contact logistics
  let flatKnitProdKg = 0;
  let yarnIssuedKg = 0;
  let runningFactoriesSum = 0;
  let vehiclesSum = 0;
  let fabricReturnKg = 0;
  let otdSum = 0;
  let otdCount = 0;
  let circSum = 0;
  let circCount = 0;
  let hasSubLogistics = false;

  // Spare parts accumulator
  const sparePartsMap = new Map<string, { name: string; qty: number; units: Set<string> }>();
  let totalSpareQty = 0;

  for (const r of filteredRows) {
    if (r.unitKey === 'ESL-EXT-2') {
      eslActiveProductionKg += r.totalProduction;
      if (r.date) eslActiveDates.add(r.date);
    }

    if (r.isSubContact) {
      subContactRows.push(r);
      subContactTargetKg += r.target > 0 ? r.target : r.targetBulk;
      subContactTargetBulkKg += r.targetBulk > 0 ? r.targetBulk : r.target;
      subContactBulkProdKg += r.bulkProd;
      subContactSampleProdKg += r.sampleProd;
      subContactTotalProdKg += r.totalProduction;
      qualityRejectKg += r.reject;

      if (
        r.flatKnitProd > 0 ||
        r.yarnIssued > 0 ||
        r.runningFactories > 0 ||
        r.vehicles > 0 ||
        r.fabricReturn > 0 ||
        r.otdPct > 0 ||
        r.achvCircularPct > 0
      ) {
        hasSubLogistics = true;
      }
      flatKnitProdKg += r.flatKnitProd;
      yarnIssuedKg += r.yarnIssued;
      runningFactoriesSum += r.runningFactories;
      vehiclesSum += r.vehicles;
      fabricReturnKg += r.fabricReturn;
      if (r.otdPct > 0) {
        otdSum += r.otdPct;
        otdCount += 1;
      }
      if (r.achvCircularPct > 0) {
        circSum += r.achvCircularPct;
        circCount += 1;
      }
    } else {
      inHouseRows.push(r);
      activeInHouseUnits.add(r.unitKey);
      inHouseTargetKg += r.target > 0 ? r.target : r.targetBulk;
      inHouseTargetBulkKg += r.targetBulk > 0 ? r.targetBulk : r.target;
      inHouseBulkProdKg += r.bulkProd;
      inHouseSampleProdKg += r.sampleProd;
      inHouseTotalProdKg += r.totalProduction;

      qualityRejectKg += r.reject;
      qualityHoldKg += r.hold;
      qualityJhuteKg += r.jhute;

      if (r.totalOperator > 0 || r.absent > 0) {
        hasAttendance = true;
        totalOperators += r.totalOperator;
        totalAbsent += r.absent;
      }

      if (r.date) {
        const dMc = dailyMcMap.get(r.date) ?? { bulk: 0, sample: 0, active: 0 };
        dMc.bulk += r.runningBulk;
        dMc.sample += r.runningSample;
        dMc.active += r.runningActive;
        dailyMcMap.set(r.date, dMc);
      }

      // Parse spare parts from In-House rows
      if (r.otherSparePartsName || r.otherSparePartsQty > 0) {
        const entries = parseSparePartsEntries(r.otherSparePartsName, r.otherSparePartsQty);
        for (const entry of entries) {
          totalSpareQty += entry.qty;
          const k = entry.name.toLowerCase();
          const ex = sparePartsMap.get(k) ?? { name: entry.name, qty: 0, units: new Set<string>() };
          ex.qty += entry.qty;
          ex.units.add(getShortFloorLabel(r.unitKey));
          sparePartsMap.set(k, ex);
        }
      }
    }
  }

  const totalTargetKg = inHouseTargetKg + subContactTargetKg;
  const totalTargetBulkKg = inHouseTargetBulkKg + subContactTargetBulkKg;
  const totalBulkProdKg = inHouseBulkProdKg + subContactBulkProdKg;
  const totalSampleProdKg = inHouseSampleProdKg + subContactSampleProdKg;
  const combinedTotalProdKg = inHouseTotalProdKg + subContactTotalProdKg;

  const prodForAchievement = combinedTotalProdKg > 0 ? combinedTotalProdKg : totalBulkProdKg;
  const targetForAchievement = totalTargetKg > 0 ? totalTargetKg : totalTargetBulkKg;
  const balanceKg = Math.max(0, targetForAchievement - prodForAchievement);
  const achievementPct =
    targetForAchievement > 0 ? round1((prodForAchievement / targetForAchievement) * 100) : 0;

  // Efficiency % (exact canonical rule)
  let efficiencyPct = 0;
  if (inHouseRows.length === 1 && inHouseRows[0].efficiencyRaw > 0 && subContactRows.length === 0) {
    efficiencyPct = round2(inHouseRows[0].efficiencyRaw);
  } else if (inHouseRows.length > 0 && inHouseTargetBulkKg > 0) {
    efficiencyPct = round2((inHouseBulkProdKg / inHouseTargetBulkKg) * 100);
  } else if (subContactRows.length > 0 && subContactTargetBulkKg > 0) {
    efficiencyPct = round2((subContactBulkProdKg / subContactTargetBulkKg) * 100);
  }
  const effVariancePct = round1(efficiencyPct - effTargetPct);

  // Period Planned Capacity (Kg) — scales with active In-House units in factory_units
  const inHouseTrackedUniverse = trackedUnits.filter((u) => !isSubContactUnitKey(u));
  const capacityUnitsForTotal =
    appliedUnit === 'all' || appliedUnit === 'In-House'
      ? activeInHouseUnits.size > 0
        ? Array.from(activeInHouseUnits)
        : inHouseTrackedUniverse
      : appliedUnit === 'SUB-CONTACT'
      ? []
      : [appliedUnit];

  let dailyCapacitySum = 0;
  let configuredMcTotal = 0;
  let weightedAvgPerMcNum = 0;
  let weightedAvgPerMcDen = 0;

  for (const u of capacityUnitsForTotal) {
    const spec = specMap.get(u);
    if (spec) {
      dailyCapacitySum += spec.dailyCapacityKg;
      configuredMcTotal += spec.totalMachines;
      if (spec.totalMachines > 0 && spec.avgProdPerMc > 0) {
        weightedAvgPerMcNum += spec.totalMachines * spec.avgProdPerMc;
        weightedAvgPerMcDen += spec.totalMachines;
      }
    }
  }
  const effectiveDailyCapacityKg = dailyCapacitySum;
  const periodPlannedCapacityKg = effectiveDailyCapacityKg * Math.max(1, effectiveDays);

  // Capacity Utilization % (exact canonical rule)
  let capacityUtilizationPct = 0;
  if (inHouseRows.length === 1 && inHouseRows[0].capacityUtilRaw > 0 && subContactRows.length === 0) {
    capacityUtilizationPct = round2(inHouseRows[0].capacityUtilRaw);
  } else if (periodPlannedCapacityKg > 0 && inHouseTotalProdKg > 0) {
    capacityUtilizationPct = round2((inHouseTotalProdKg / periodPlannedCapacityKg) * 100);
  }

  // Machine Status (Daily Averages Across Multi-Day Filters)
  const mcDistinctDays = Math.max(1, dailyMcMap.size);
  let sumDailyBulkRun = 0;
  let sumDailySampleRun = 0;
  let sumDailyTotalRun = 0;
  for (const d of dailyMcMap.values()) {
    sumDailyBulkRun += d.bulk;
    sumDailySampleRun += d.sample;
    sumDailyTotalRun += d.active;
  }
  const avgRunningBulkMc = dailyMcMap.size > 0 ? Math.round(sumDailyBulkRun / mcDistinctDays) : 0;
  const avgRunningSampleMc = dailyMcMap.size > 0 ? Math.round(sumDailySampleRun / mcDistinctDays) : 0;
  const avgRunningActiveMc = dailyMcMap.size > 0 ? Math.round(sumDailyTotalRun / mcDistinctDays) : 0;

  // Use totalMachines across tracked In-House units when all units viewed
  const totalMachinesAllInHouse = inHouseTrackedUniverse.reduce(
    (sum, u) => sum + (specMap.get(u)?.totalMachines ?? 0),
    0
  );
  const totalMachines =
    configuredMcTotal > 0 ? configuredMcTotal : totalMachinesAllInHouse;

  const idleMc = Math.max(0, totalMachines - avgRunningActiveMc);
  const maintenanceMc = 0;
  const machineUtilizationPct =
    totalMachines > 0 ? round1((avgRunningActiveMc / totalMachines) * 100) : 0;
  const idleMcPct = totalMachines > 0 ? round2((idleMc / totalMachines) * 100) : 0;

  const avgProdPerMcGlobal =
    weightedAvgPerMcDen > 0 ? weightedAvgPerMcNum / weightedAvgPerMcDen : 0;
  const proPerMc =
    avgRunningBulkMc + avgRunningSampleMc > 0
      ? round1(inHouseTotalProdKg / Math.max(1, (avgRunningBulkMc + avgRunningSampleMc) * effectiveDays))
      : 0;

  // Losses (exact V2 formulas)
  const idleProductionLossKg = Math.round(idleMc * avgProdPerMcGlobal);
  const efficiencyLossKg = Math.round(Math.max(0, inHouseTargetBulkKg - inHouseBulkProdKg));
  const sampleLossKg =
    avgRunningBulkMc > 0
      ? Math.round(
          Math.max(0, (inHouseBulkProdKg / Math.max(1, sumDailyBulkRun)) * sumDailySampleRun - inHouseSampleProdKg)
        )
      : 0;

  // Quality, Scrap & Attendance (exact rounding rules)
  const roundedReject = Math.round(qualityRejectKg);
  const roundedHold = Math.round(qualityHoldKg);
  const roundedJhute = Math.round(qualityJhuteKg);

  const rejectPct =
    combinedTotalProdKg > 0 ? round2((roundedReject / combinedTotalProdKg) * 100) : 0;
  const holdPct =
    combinedTotalProdKg > 0 ? round2((roundedHold / combinedTotalProdKg) * 100) : 0;
  const jhutePct =
    combinedTotalProdKg > 0 ? round2((roundedJhute / combinedTotalProdKg) * 100) : 0;
  const cumulativeScrapPct = round2(rejectPct + holdPct);
  const qualityPassRatePct =
    combinedTotalProdKg > 0 ? round1(clamp(100 - cumulativeScrapPct, 0, 100)) : 0;
  const absentPct = totalOperators > 0 ? round2((totalAbsent / totalOperators) * 100) : 0;

  // Helper to build a CanonicalCalcSummarySeriesItem from a bucket of rows
  const buildSeriesItem = (
    key: string,
    label: string,
    unitCode: string,
    rows: NormalizedLedgerRow[],
    daysForCap: number,
    isSub: boolean
  ): CanonicalCalcSummarySeriesItem => {
    const spec = specMap.get(unitCode);
    let target = 0;
    let targetBulk = 0;
    let bulk = 0;
    let sample = 0;
    let total = 0;
    let rej = 0;
    let hold = 0;
    let jhute = 0;
    let ops = 0;
    let abs = 0;
    let needleB = 0;
    let needleSC = 0;
    let sinkerB = 0;
    let sinkerSC = 0;
    let oil = 0;
    let belt = 0;

    // Optional stored ratio averages for Unit/Date Loss Cards
    let holdPctSum = 0;
    let holdPctCnt = 0;
    let rejPctSum = 0;
    let rejPctCnt = 0;
    let jhutePctSum = 0;
    let jhutePctCnt = 0;
    let absPctSum = 0;
    let absPctCnt = 0;
    let effRawSum = 0;
    let effRawCnt = 0;
    let capRawSum = 0;
    let capRawCnt = 0;
    let lastDate: string | null = null;

    const perDateMc = new Map<string, number>();

    for (const r of rows) {
      target += r.target > 0 ? r.target : r.targetBulk;
      targetBulk += r.targetBulk > 0 ? r.targetBulk : r.target;
      bulk += r.bulkProd;
      sample += r.sampleProd;
      total += r.totalProduction;
      rej += r.reject;
      hold += r.hold;
      jhute += r.jhute;
      ops += r.totalOperator;
      abs += r.absent;
      needleB += r.needleBroken;
      needleSC += r.setChangeNeedle;
      sinkerB += r.sinkerBroken;
      sinkerSC += r.setChangeSinker;
      oil += r.oilConsumption;
      belt += r.beltBroken;

      if (r.holdPctRaw > 0) { holdPctSum += r.holdPctRaw; holdPctCnt += 1; }
      if (r.rejectPctRaw > 0) { rejPctSum += r.rejectPctRaw; rejPctCnt += 1; }
      if (r.jhutePctRaw > 0) { jhutePctSum += r.jhutePctRaw; jhutePctCnt += 1; }
      if (r.absentPctRaw > 0) { absPctSum += r.absentPctRaw; absPctCnt += 1; }
      if (r.efficiencyRaw > 0) { effRawSum += r.efficiencyRaw; effRawCnt += 1; }
      if (r.capacityUtilRaw > 0) { capRawSum += r.capacityUtilRaw; capRawCnt += 1; }
      if (r.date) {
        if (!lastDate || r.date > lastDate) lastDate = r.date;
        perDateMc.set(r.date, (perDateMc.get(r.date) ?? 0) + r.runningActive);
      }
    }

    const mcSumDays = Array.from(perDateMc.values()).reduce((a, b) => a + b, 0);
    const avgRunMc = perDateMc.size > 0 ? Math.round(mcSumDays / perDateMc.size) : 0;
    const totMc = isSub ? 0 : spec?.totalMachines ?? 0;
    const idle = isSub ? 0 : Math.max(0, totMc - avgRunMc);

    const capKg = isSub ? 0 : (spec?.dailyCapacityKg ?? 0) * Math.max(1, daysForCap);
    const effPct =
      rows.length === 1 && effRawCnt === 1
        ? round2(effRawSum)
        : targetBulk > 0
        ? round2((bulk / targetBulk) * 100)
        : effRawCnt > 0
        ? round2(effRawSum / effRawCnt)
        : 0;
    const capPct =
      isSub
        ? 0
        : rows.length === 1 && capRawCnt === 1
        ? round2(capRawSum)
        : capKg > 0 && total > 0
        ? round2((total / capKg) * 100)
        : 0;

    return {
      key,
      label,
      unit: unitCode,
      isSubContact: isSub,
      targetBulkKg: targetBulk,
      bulkProdKg: bulk,
      sampleProdKg: sample,
      totalProdKg: total,
      achievementPct: target > 0 ? round1((total / target) * 100) : 0,
      efficiencyPct: effPct,
      capacityKg: capKg,
      capacityUtilizationPct: capPct,
      runningMachines: avgRunMc,
      idleMachines: idle,
      totalMachines: totMc,
      proPerMc: avgRunMc > 0 ? round1(total / Math.max(1, avgRunMc * Math.max(1, perDateMc.size))) : 0,
      holdKg: hold,
      holdPct: holdPctCnt > 0 ? round2(holdPctSum / holdPctCnt) : total > 0 ? round2((hold / total) * 100) : 0,
      rejectKg: rej,
      rejectPct: rejPctCnt > 0 ? round2(rejPctSum / rejPctCnt) : total > 0 ? round2((rej / total) * 100) : 0,
      jhuteKg: jhute,
      jhutePct: jhutePctCnt > 0 ? round2(jhutePctSum / jhutePctCnt) : total > 0 ? round2((jhute / total) * 100) : 0,
      absent: Math.round(abs),
      totalOperators: Math.round(ops),
      absentPct: absPctCnt > 0 ? round2(absPctSum / absPctCnt) : ops > 0 ? round2((abs / ops) * 100) : 0,
      needleBroken: Math.round(needleB),
      needleSetChange: Math.round(needleSC),
      kgPerNeedle: needleB > 0 ? Math.round(total / needleB) : 0,
      sinkerBroken: Math.round(sinkerB),
      sinkerSetChange: Math.round(sinkerSC),
      kgPerSinker: sinkerB > 0 ? Math.round(total / sinkerB) : 0,
      oilLtr: round1(oil),
      kgPerLtr: oil > 0 ? Math.round(total / oil) : 0,
      beltBroken: Math.round(belt),
      kgPerBelt: belt > 0 ? Math.round(total / belt) : 0,
      rowCount: rows.length,
      lastDate,
      hasRow: rows.length > 0,
    };
  };

  // Scenario A: Unit-wise series across tracked units
  const rowsByUnit = new Map<string, NormalizedLedgerRow[]>();
  for (const r of filteredRows) {
    const arr = rowsByUnit.get(r.unitKey) ?? [];
    arr.push(r);
    rowsByUnit.set(r.unitKey, arr);
  }
  const unitSeriesAll = trackedUnits.map((unitCode) =>
    buildSeriesItem(
      unitCode,
      getShortFloorLabel(unitCode),
      unitCode,
      rowsByUnit.get(unitCode) ?? [],
      effectiveDays,
      isSubContactUnitKey(unitCode)
    )
  );

  // Scenario B: Specific unit selected → last 7 recorded dates leading up to target anchor date
  let cardMode: 'unit' | 'trend_7d' = 'unit';
  let cardSeries: CanonicalCalcSummarySeriesItem[] = unitSeriesAll;

  if (isSpecificUnit) {
    cardMode = 'trend_7d';
    const unitHistory = validRows.filter((r) => r.unitKey === appliedUnit);
    const byDate = new Map<string, NormalizedLedgerRow[]>();
    for (const r of unitHistory) {
      if (!r.date) continue;
      if (targetAnchorDate && r.date > targetAnchorDate) continue;
      const arr = byDate.get(r.date) ?? [];
      arr.push(r);
      byDate.set(r.date, arr);
    }
    const last7Dates = Array.from(byDate.keys())
      .sort((a, b) => a.localeCompare(b))
      .slice(-7);

    cardSeries = last7Dates.map((d) =>
      buildSeriesItem(
        d,
        formatDateShort(d),
        appliedUnit,
        byDate.get(d) ?? [],
        1,
        isSubContactUnitKey(appliedUnit)
      )
    );
  }

  // Secondary Element Totals (In-House only)
  const secNeedleB = Math.round(inHouseRows.reduce((s, r) => s + r.needleBroken, 0));
  const secNeedleSC = Math.round(inHouseRows.reduce((s, r) => s + r.setChangeNeedle, 0));
  const secSinkerB = Math.round(inHouseRows.reduce((s, r) => s + r.sinkerBroken, 0));
  const secSinkerSC = Math.round(inHouseRows.reduce((s, r) => s + r.setChangeSinker, 0));
  const secOil = round1(inHouseRows.reduce((s, r) => s + r.oilConsumption, 0));
  const oilByUnit = new Map<string, number>();
  for (const r of inHouseRows) {
    if (r.oilConsumption > 0) {
      oilByUnit.set(r.unitKey, (oilByUnit.get(r.unitKey) ?? 0) + r.oilConsumption);
    }
  }
  const secOilAvg = oilByUnit.size > 0 ? round1(secOil / oilByUnit.size) : 0;
  const secBelt = Math.round(inHouseRows.reduce((s, r) => s + r.beltBroken, 0));

  const spareItems = Array.from(sparePartsMap.values())
    .map((item) => ({
      name: item.name,
      qty: Math.round(item.qty),
      units: Array.from(item.units),
    }))
    .sort((a, b) => b.qty - a.qty);

  // Daily trend (last 18 recorded dates for the unit filter)
  const trendHistoryMap = new Map<
    string,
    { qtyKg: number; targetKg: number; inHouseBulk: number; inHouseTBulk: number; rejectKg: number }
  >();
  for (const r of validRows) {
    if (!matchesUnitFilter(r, appliedUnit)) continue;
    if (!r.date) continue;
    if (dateTo && r.date > dateTo) continue;
    if (mode === 'range' && dateFrom && r.date < dateFrom) continue;
    if (mode === 'month' && monthFilter && !r.date.startsWith(monthFilter)) continue;
    if (mode === 'year' && yearFilter && yearFilter !== 'all' && r.year !== yearFilter && !r.date.startsWith(yearFilter)) continue;
    if ((mode === 'single' || mode === 'default') && targetAnchorDate && r.date > targetAnchorDate) continue;

    const t = trendHistoryMap.get(r.date) ?? {
      qtyKg: 0,
      targetKg: 0,
      inHouseBulk: 0,
      inHouseTBulk: 0,
      rejectKg: 0,
    };
    t.qtyKg += r.totalProduction;
    t.targetKg += r.target > 0 ? r.target : r.targetBulk;
    if (!r.isSubContact) {
      t.inHouseBulk += r.bulkProd;
      t.inHouseTBulk += r.targetBulk > 0 ? r.targetBulk : r.target;
    }
    t.rejectKg += r.reject;
    trendHistoryMap.set(r.date, t);
  }
  const dailyTrend = Array.from(trendHistoryMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-18)
    .map(([date, t]) => ({
      date,
      qtyKg: t.qtyKg,
      targetKg: t.targetKg,
      achievementPct: t.targetKg > 0 ? round1((t.qtyKg / t.targetKg) * 100) : 0,
      rejectPct: t.qtyKg > 0 ? round2((t.rejectKg / t.qtyKg) * 100) : 0,
      efficiencyPct: t.inHouseTBulk > 0 ? round2((t.inHouseBulk / t.inHouseTBulk) * 100) : 0,
    }));

  return {
    cardMode,
    appliedUnit,
    isSpecificUnit,
    resolvedDate: {
      dateMode: mode,
      singleDate: effectiveSingleDate,
      dateFrom,
      dateTo,
      month: monthFilter,
      year: yearFilter,
      targetAnchorDate,
      effectiveDays,
      label: dateLabel,
    },
    minDate,
    maxDate,
    availableUnits: Array.from(unitUniverseSet)
      .filter((u) => u && u !== 'UNASSIGNED')
      .filter((u) => !allowedUnitsCanon || allowedUnitsCanon.has(u))
      .sort((a, b) => {
        const ia = CANONICAL_FLOOR_ORDER.indexOf(a as (typeof CANONICAL_FLOOR_ORDER)[number]);
        const ib = CANONICAL_FLOOR_ORDER.indexOf(b as (typeof CANONICAL_FLOOR_ORDER)[number]);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.localeCompare(b);
      }),
    availableMonths: Array.from(monthSet).sort((a, b) => b.localeCompare(a)),
    availableYears: Array.from(yearSet).sort((a, b) => b.localeCompare(a)),
    filteredRowCount: filteredRows.length,
    excludedPreLaunchRows,
    eslAliasesMatched: Array.from(eslAliasesMatched),
    eslActiveProductionKg,
    eslActiveDays: Math.max(1, eslActiveDates.size),
    inHouseTargetKg,
    inHouseTargetBulkKg,
    subContactTargetKg,
    subContactTargetBulkKg,
    totalTargetKg,
    totalTargetBulkKg,
    inHouseBulkProdKg,
    subContactBulkProdKg,
    totalBulkProdKg,
    inHouseSampleProdKg,
    subContactSampleProdKg,
    totalSampleProdKg,
    inHouseTotalProdKg,
    subContactTotalProdKg,
    combinedTotalProdKg,
    balanceKg,
    achievementPct,
    efficiencyPct,
    effTargetPct,
    effVariancePct,
    periodPlannedCapacityKg,
    capacityUtilizationPct,
    proPerMc,
    totalMachines,
    avgRunningBulkMc,
    avgRunningSampleMc,
    avgRunningActiveMc,
    idleMc,
    maintenanceMc,
    machineUtilizationPct,
    idleMcPct,
    idleProductionLossKg,
    efficiencyLossKg,
    sampleLossKg,
    qualityRejectKg: roundedReject,
    qualityHoldKg: roundedHold,
    qualityJhuteKg: roundedJhute,
    rejectPct,
    holdPct,
    jhutePct,
    cumulativeScrapPct,
    qualityPassRatePct,
    totalOperators: Math.round(totalOperators),
    totalAbsent: Math.round(totalAbsent),
    absentPct,
    hasAttendance,
    trackedUnits,
    pendingUnits,
    updatedUnitCount: Math.max(0, trackedUnits.length - pendingUnits.length),
    cardSeries,
    unitSeriesAll,
    dailyTrend,
    secondaryTotals: {
      needleBroken: secNeedleB,
      needleSetChange: secNeedleSC,
      kgPerNeedle: secNeedleB > 0 ? Math.round(inHouseTotalProdKg / secNeedleB) : 0,
      sinkerBroken: secSinkerB,
      sinkerSetChange: secSinkerSC,
      kgPerSinker: secSinkerB > 0 ? Math.round(inHouseTotalProdKg / secSinkerB) : 0,
      oilLtr: secOil,
      oilAvgLtr: secOilAvg,
      kgPerLtr: secOil > 0 ? Math.round(inHouseTotalProdKg / secOil) : 0,
      beltBroken: secBelt,
      kgPerBelt: secBelt > 0 ? Math.round(inHouseTotalProdKg / secBelt) : 0,
    },
    spareParts: {
      totalQty: Math.round(totalSpareQty),
      uniqueTypes: spareItems.length,
      topPartName: spareItems[0]?.name ?? null,
      topPartQty: spareItems[0]?.qty ?? 0,
      items: spareItems,
    },
    subContactLogistics: {
      flatKnitProdKg,
      yarnIssuedKg,
      runningFactories: Math.round(runningFactoriesSum),
      vehicles: Math.round(vehiclesSum),
      fabricReturnKg,
      otdPct: otdCount > 0 ? round2(otdSum / otdCount) : 0,
      achvCircularPct: circCount > 0 ? round2(circSum / circCount) : 0,
      hasData: hasSubLogistics,
    },
  };
}
