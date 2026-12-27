/**
 * Epyllion Knitex Ltd. — Production Ledger V2 Canonical Schema & Calculations
 *
 * Single shared definition for all 53 columns (52 data + Actions), exact DB
 * column mapping, ESL-EXT-1 -> ESL-EXT-2 normalization, spare-parts serialization,
 * real-time In-House & Sub-Contact auto-calculations, and frontend/backend validation.
 */

import {
  DEFAULT_IN_HOUSE_UNITS,
  ESL_EXT_2_LAUNCH_DATE,
  buildUnitSpecMap,
  isSubContactUnitKey,
  normalizeCanonicalUnit,
  normalizePctRatio,
  parseSparePartsEntries,
  round1,
  round2,
  safeNum,
  type CanonicalUnitMasterRow,
  type CanonicalUnitSpec,
} from './dashboardCalcEngine.ts';

export type LedgerColumnKind = 'text' | 'number' | 'percent' | 'ratio' | 'date' | 'action';

export interface LedgerColumnDef {
  id: LedgerColumnId;
  label: string;
  dbCol?: string;
  defaultWidth: number;
  kind: LedgerColumnKind;
  align?: 'left' | 'right' | 'center';
  alwaysVisible?: boolean;
  auto?: boolean;
  section?: 'identity' | 'production' | 'machines' | 'quality' | 'consumables' | 'manpower' | 'subcontact' | 'remarks';
}

export const LEDGER_COLUMN_IDS = [
  'unit',
  'year',
  'month',
  'date',
  'floor',
  'target',
  'shiftA',
  'shiftB',
  'shiftC',
  'totalProduction',
  'targetBulk',
  'bulkProd',
  'sampleProd',
  'runningBulk',
  'runningSample',
  'idleMc',
  'machineUtilization',
  'idleMcPct',
  'idleProduction',
  'efficiency',
  'proPerMc',
  'reject',
  'rejectPct',
  'hold',
  'holdPct',
  'jhuteCutpcs',
  'jhuteCutpcsPct',
  'needleBroken',
  'needlePerKg',
  'sinkerBroken',
  'sinkerPerKg',
  'oilConsumption',
  'beltBroken',
  'otherSparePartsName',
  'otherSparePartsQty',
  'setChangeNeedle',
  'setChangeSinker',
  'productionLossForEff',
  'prodLossForSample',
  'capacityUtilization',
  'totalOperator',
  'absent',
  'absentPct',
  'productionFlatKnit',
  'achievmentCircular',
  'otd',
  'yarnIssued',
  'totalRunningFactories',
  'runningMachine',
  'numberVehicles',
  'fabricReturn',
  'remarks',
  'action',
] as const;

export type LedgerColumnId = (typeof LEDGER_COLUMN_IDS)[number];

/** Exact 53-column Production Ledger specification (52 data + Actions). */
export const LEDGER_COLUMNS: readonly LedgerColumnDef[] = [
  { id: 'unit', label: 'Unit', dbCol: 'unit', defaultWidth: 95, kind: 'text', align: 'left', section: 'identity' },
  { id: 'year', label: 'Year', dbCol: 'year', defaultWidth: 65, kind: 'text', align: 'center', auto: true, section: 'identity' },
  { id: 'month', label: 'Month', dbCol: 'month', defaultWidth: 80, kind: 'text', align: 'center', auto: true, section: 'identity' },
  { id: 'date', label: 'Date', dbCol: 'date', defaultWidth: 90, kind: 'date', align: 'center', section: 'identity' },
  { id: 'floor', label: 'Floor', dbCol: 'floor', defaultWidth: 105, kind: 'text', align: 'left', section: 'identity' },
  { id: 'target', label: 'Target Total', dbCol: 'target', defaultWidth: 95, kind: 'number', align: 'right', section: 'production' },
  { id: 'shiftA', label: 'Shift A', dbCol: 'shift_a', defaultWidth: 80, kind: 'number', align: 'right', section: 'production' },
  { id: 'shiftB', label: 'Shift B', dbCol: 'shift_b', defaultWidth: 80, kind: 'number', align: 'right', section: 'production' },
  { id: 'shiftC', label: 'Shift C', dbCol: 'shift_c', defaultWidth: 80, kind: 'number', align: 'right', section: 'production' },
  { id: 'totalProduction', label: 'Total Production', dbCol: 'total_production', defaultWidth: 110, kind: 'number', align: 'right', auto: true, section: 'production' },
  { id: 'targetBulk', label: 'Target Bulk', dbCol: 'target_bulk', defaultWidth: 95, kind: 'number', align: 'right', auto: true, section: 'production' },
  { id: 'bulkProd', label: 'Bulk Prod.', dbCol: 'bulk_prod', defaultWidth: 90, kind: 'number', align: 'right', auto: true, section: 'production' },
  { id: 'sampleProd', label: 'Sample Prod.', dbCol: 'sample_prod', defaultWidth: 90, kind: 'number', align: 'right', section: 'production' },
  { id: 'runningBulk', label: 'Running Bulk', dbCol: 'running_bulk', defaultWidth: 90, kind: 'number', align: 'right', section: 'machines' },
  { id: 'runningSample', label: 'Running Sample', dbCol: 'running_sample', defaultWidth: 100, kind: 'number', align: 'right', section: 'machines' },
  { id: 'idleMc', label: 'Idle Mc', dbCol: 'idle_mc', defaultWidth: 75, kind: 'number', align: 'right', auto: true, section: 'machines' },
  { id: 'machineUtilization', label: 'Machine Utilization', dbCol: 'machine_utilization', defaultWidth: 120, kind: 'percent', align: 'right', auto: true, section: 'machines' },
  { id: 'idleMcPct', label: 'Idle Mc %', dbCol: 'idle_mc_pct', defaultWidth: 85, kind: 'percent', align: 'right', auto: true, section: 'machines' },
  { id: 'idleProduction', label: 'Idle Production', dbCol: 'idle_production', defaultWidth: 105, kind: 'number', align: 'right', auto: true, section: 'machines' },
  { id: 'efficiency', label: 'Efficiency', dbCol: 'efficiency', defaultWidth: 90, kind: 'percent', align: 'right', auto: true, section: 'machines' },
  { id: 'proPerMc', label: 'Pro Per Mc', dbCol: 'pro_per_mc', defaultWidth: 90, kind: 'number', align: 'right', auto: true, section: 'machines' },
  { id: 'reject', label: 'Reject', dbCol: 'reject', defaultWidth: 75, kind: 'number', align: 'right', section: 'quality' },
  { id: 'rejectPct', label: 'Reject%', dbCol: 'reject_pct', defaultWidth: 75, kind: 'percent', align: 'right', auto: true, section: 'quality' },
  { id: 'hold', label: 'Hold', dbCol: 'hold', defaultWidth: 75, kind: 'number', align: 'right', section: 'quality' },
  { id: 'holdPct', label: 'Hold%', dbCol: 'hold_pct', defaultWidth: 75, kind: 'percent', align: 'right', auto: true, section: 'quality' },
  { id: 'jhuteCutpcs', label: 'Jhute/Cutpcs', dbCol: 'jhute_cutpcs', defaultWidth: 95, kind: 'number', align: 'right', section: 'quality' },
  { id: 'jhuteCutpcsPct', label: 'Jhute/Cutpcs%', dbCol: 'jhute_cutpcs_pct', defaultWidth: 95, kind: 'percent', align: 'right', auto: true, section: 'quality' },
  { id: 'needleBroken', label: 'Needle Broken', dbCol: 'needle_broken', defaultWidth: 95, kind: 'number', align: 'right', section: 'consumables' },
  { id: 'needlePerKg', label: 'Needle Broken/KG', dbCol: 'needle_per_kg', defaultWidth: 115, kind: 'ratio', align: 'right', auto: true, section: 'consumables' },
  { id: 'sinkerBroken', label: 'Sinker Broken', dbCol: 'sinker_broken', defaultWidth: 95, kind: 'number', align: 'right', section: 'consumables' },
  { id: 'sinkerPerKg', label: 'Sinker Broken/KG', dbCol: 'sinker_per_kg', defaultWidth: 115, kind: 'ratio', align: 'right', auto: true, section: 'consumables' },
  { id: 'oilConsumption', label: 'Oil Consumption', dbCol: 'oil_consumption', defaultWidth: 105, kind: 'number', align: 'right', section: 'consumables' },
  { id: 'beltBroken', label: 'Belt Broken', dbCol: 'belt_broken', defaultWidth: 90, kind: 'number', align: 'right', section: 'consumables' },
  { id: 'otherSparePartsName', label: 'Other Spare parts Name', dbCol: 'other_spare_parts_name', defaultWidth: 135, kind: 'text', align: 'left', section: 'consumables' },
  { id: 'otherSparePartsQty', label: 'Other Spare parts QTY', dbCol: 'other_spare_parts_qty', defaultWidth: 125, kind: 'number', align: 'right', auto: true, section: 'consumables' },
  { id: 'setChangeNeedle', label: 'Set Change Needle(Pcs)', dbCol: 'set_change_needle', defaultWidth: 135, kind: 'number', align: 'right', section: 'consumables' },
  { id: 'setChangeSinker', label: 'Set Change Sinker(Pcs)', dbCol: 'set_change_sinker', defaultWidth: 135, kind: 'number', align: 'right', section: 'consumables' },
  { id: 'productionLossForEff', label: 'Production Loss For Eff', dbCol: 'production_loss_for_eff', defaultWidth: 130, kind: 'number', align: 'right', auto: true, section: 'machines' },
  { id: 'prodLossForSample', label: 'Production Loss for Sample', dbCol: 'prod_loss_for_sample', defaultWidth: 135, kind: 'number', align: 'right', auto: true, section: 'machines' },
  { id: 'capacityUtilization', label: 'Capacity Utilization', dbCol: 'capacity_utilization', defaultWidth: 120, kind: 'percent', align: 'right', auto: true, section: 'machines' },
  { id: 'totalOperator', label: 'Total Operator', dbCol: 'total_operator', defaultWidth: 95, kind: 'number', align: 'right', section: 'manpower' },
  { id: 'absent', label: 'Absent', dbCol: 'absent', defaultWidth: 75, kind: 'number', align: 'right', section: 'manpower' },
  { id: 'absentPct', label: 'Absent %', dbCol: 'absent_pct', defaultWidth: 80, kind: 'percent', align: 'right', auto: true, section: 'manpower' },
  { id: 'productionFlatKnit', label: 'Production-Flat Knit', dbCol: 'production_flat_knit', defaultWidth: 120, kind: 'number', align: 'right', section: 'subcontact' },
  { id: 'achievmentCircular', label: 'Achievment-Circular', dbCol: 'achievment_circular', defaultWidth: 125, kind: 'percent', align: 'right', auto: true, section: 'subcontact' },
  { id: 'otd', label: 'OTD', dbCol: 'otd', defaultWidth: 75, kind: 'number', align: 'right', section: 'subcontact' },
  { id: 'yarnIssued', label: 'Yarn Issued', dbCol: 'yarn_issued', defaultWidth: 95, kind: 'number', align: 'right', section: 'subcontact' },
  { id: 'totalRunningFactories', label: 'Total Running Factories', dbCol: 'total_running_factories', defaultWidth: 130, kind: 'number', align: 'right', section: 'subcontact' },
  { id: 'runningMachine', label: 'Running Machine', dbCol: 'running_machine', defaultWidth: 105, kind: 'number', align: 'right', section: 'subcontact' },
  { id: 'numberVehicles', label: 'Number Vehicles', dbCol: 'number_vehicles', defaultWidth: 105, kind: 'number', align: 'right', section: 'subcontact' },
  { id: 'fabricReturn', label: 'Fabric Return', dbCol: 'fabric_return', defaultWidth: 100, kind: 'number', align: 'right', section: 'subcontact' },
  { id: 'remarks', label: 'Remarks', dbCol: 'remarks', defaultWidth: 160, kind: 'text', align: 'left', section: 'remarks' },
  { id: 'action', label: 'Actions', defaultWidth: 85, kind: 'action', align: 'center', alwaysVisible: true },
] as const;

export const LEDGER_DATA_COLUMNS = LEDGER_COLUMNS.filter((c) => c.id !== 'action');
export const LEDGER_DB_SELECT_COLUMNS = Array.from(
  new Set([
    'id',
    'total_machines',
    'running_factories',
    'updated_at',
    ...LEDGER_DATA_COLUMNS.map((c) => c.dbCol).filter((c): c is string => Boolean(c)),
  ])
);

export const LEDGER_DEFAULT_FREEZE_COUNT = 4;

export const CANONICAL_FLOOR_LIST = [
  'EKL',
  'EFL',
  'EFL-2',
  'Auto Stripe',
  'EFL-Extension',
  'ESL-Extension',
  'ESL-EXT-2',
  'Sub-Contact',
] as const;

const CANON_TO_DISPLAY_FLOOR: Record<string, string> = {
  EKL: 'EKL',
  EFL: 'EFL',
  'EFL-2': 'EFL-2',
  'AUTO STRIPE': 'Auto Stripe',
  'EFL-EXTENSION': 'EFL-Extension',
  'ESL-EXTENSION': 'ESL-Extension',
  'ESL-EXT-2': 'ESL-EXT-2',
  'SUB-CONTACT': 'Sub-Contact',
};

export function toDisplayFloorName(raw: string | null | undefined): string {
  const canon = normalizeCanonicalUnit(raw);
  if (canon === 'UNASSIGNED' || canon === 'all' || canon === 'In-House') {
    return String(raw ?? '').trim();
  }
  return CANON_TO_DISPLAY_FLOOR[canon] ?? String(raw ?? '').trim();
}

export interface SparePartRow {
  name: string;
  qty: number;
}

export interface ProductionLedgerRecord {
  id: string;
  unit: string;
  year: string;
  month: string;
  date: string;
  floor: string;
  target: number;
  shiftA: number;
  shiftB: number;
  shiftC: number;
  totalProduction: number;
  targetBulk: number;
  bulkProd: number;
  sampleProd: number;
  runningBulk: number;
  runningSample: number;
  idleMc: number;
  machineUtilization: number;
  idleMcPct: number;
  idleProduction: number;
  efficiency: number;
  proPerMc: number;
  reject: number;
  rejectPct: number;
  hold: number;
  holdPct: number;
  jhuteCutpcs: number;
  jhuteCutpcsPct: number;
  needleBroken: number;
  needlePerKg: number;
  sinkerBroken: number;
  sinkerPerKg: number;
  oilConsumption: number;
  beltBroken: number;
  otherSparePartsName: string;
  otherSparePartsQty: number;
  setChangeNeedle: number;
  setChangeSinker: number;
  productionLossForEff: number;
  prodLossForSample: number;
  capacityUtilization: number;
  totalOperator: number;
  absent: number;
  absentPct: number;
  productionFlatKnit: number;
  achievmentCircular: number;
  otd: number;
  yarnIssued: number;
  totalRunningFactories: number;
  runningMachine: number;
  numberVehicles: number;
  fabricReturn: number;
  remarks: string;
  totalMachines?: number;
  updatedAt?: string | null;
}

export interface ProductionLedgerSummary {
  rowCount: number;
  totalProductionKg: number;
  targetTotalKg: number;
  bulkProdKg: number;
  sampleProdKg: number;
  achievementPct: number;
  efficiencyPct: number;
  capacityUtilizationPct: number;
  runningMachinesAvg: number;
  totalMachines: number;
  idleMachinesAvg: number;
  totalRejectKg: number;
  rejectPct: number;
  totalHoldKg: number;
  holdPct: number;
  totalJhuteKg: number;
  jhutePct: number;
  totalOperators: number;
  totalAbsent: number;
  absentPct: number;
  needleBroken: number;
  needlePerKg: number;
  sinkerBroken: number;
  sinkerPerKg: number;
  oilConsume: number;
  oilPerKg: number;
  beltBroken: number;
  beltPerKg: number;
  otherSparePartsQty: number;
}

export interface ProductionLedgerListResponse {
  rows: ProductionLedgerRecord[];
  total: number;
  page: number;
  pageSize: number;
  summary: ProductionLedgerSummary;
  unitOptions: string[];
  yearOptions: string[];
  factoryUnits: CanonicalUnitSpec[];
  permissions: {
    canCreate: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canImportExcel: boolean;
    isAdmin: boolean;
  };
}

export function serializeSpareParts(rows: SparePartRow[]): {
  name: string;
  qty: number;
} {
  const valid = rows
    .map((r) => ({ name: r.name.trim(), qty: safeNum(r.qty) }))
    .filter((r) => r.name.length > 0 && r.qty > 0);
  if (valid.length === 0) return { name: '', qty: 0 };
  const total = valid.reduce((s, r) => s + r.qty, 0);
  return {
    name: valid.map((r) => `${r.name}(${r.qty})`).join(', '),
    qty: Math.round(total * 100) / 100,
  };
}

export function parseSparePartsToRows(rawName: string, fallbackQty: number): SparePartRow[] {
  const parsed = parseSparePartsEntries(rawName || '', fallbackQty || 0);
  return parsed.map((p) => ({ name: p.name, qty: p.qty }));
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function deriveYearMonthFromDate(dateIso: string): { year: string; month: string } {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}/.test(dateIso)) {
    return { year: '', month: '' };
  }
  const year = dateIso.slice(0, 4);
  const mIdx = Number(dateIso.slice(5, 7)) - 1;
  const month = mIdx >= 0 && mIdx < 12 ? MONTH_NAMES[mIdx] : '';
  return { year, month };
}

export function isSubContactFloor(floorOrUnit: string | null | undefined): boolean {
  return isSubContactUnitKey(normalizeCanonicalUnit(floorOrUnit));
}

export function createEmptyLedgerInput(defaultFloor = ''): Partial<ProductionLedgerRecord> {
  const today = new Date().toISOString().slice(0, 10);
  const { year, month } = deriveYearMonthFromDate(today);
  const floor = defaultFloor ? toDisplayFloorName(defaultFloor) : 'EFL';
  return {
    unit: isSubContactFloor(floor) ? 'Sub-Contact' : 'In-House',
    year,
    month,
    date: today,
    floor,
    target: 0,
    shiftA: 0,
    shiftB: 0,
    shiftC: 0,
    totalProduction: 0,
    targetBulk: 0,
    bulkProd: 0,
    sampleProd: 0,
    runningBulk: 0,
    runningSample: 0,
    idleMc: 0,
    machineUtilization: 0,
    idleMcPct: 0,
    idleProduction: 0,
    efficiency: 0,
    proPerMc: 0,
    reject: 0,
    rejectPct: 0,
    hold: 0,
    holdPct: 0,
    jhuteCutpcs: 0,
    jhuteCutpcsPct: 0,
    needleBroken: 0,
    needlePerKg: 0,
    sinkerBroken: 0,
    sinkerPerKg: 0,
    oilConsumption: 0,
    beltBroken: 0,
    otherSparePartsName: '',
    otherSparePartsQty: 0,
    setChangeNeedle: 0,
    setChangeSinker: 0,
    productionLossForEff: 0,
    prodLossForSample: 0,
    capacityUtilization: 0,
    totalOperator: 0,
    absent: 0,
    absentPct: 0,
    productionFlatKnit: 0,
    achievmentCircular: 0,
    otd: 0,
    yarnIssued: 0,
    totalRunningFactories: 0,
    runningMachine: 0,
    numberVehicles: 0,
    fabricReturn: 0,
    remarks: '',
  };
}

/**
 * Pure canonical calculation for a single Production Ledger row (both In-House and Sub-Contact).
 * Identical on frontend live preview and backend POST/PATCH/Import.
 */
export function computeLedgerRecord(
  raw: Partial<ProductionLedgerRecord>,
  unitMasterRows: CanonicalUnitMasterRow[] = [],
  sparePartRows?: SparePartRow[]
): ProductionLedgerRecord {
  const specMap = buildUnitSpecMap(unitMasterRows);
  const dateStr = String(raw.date ?? '').slice(0, 10);
  const derived = deriveYearMonthFromDate(dateStr);

  const rawFloor = String(raw.floor ?? raw.unit ?? '').trim();
  const isSub = isSubContactFloor(rawFloor) || isSubContactFloor(raw.unit);
  const canonFloor = isSub ? 'SUB-CONTACT' : normalizeCanonicalUnit(rawFloor);
  const displayFloor = toDisplayFloorName(canonFloor === 'UNASSIGNED' ? rawFloor : canonFloor);
  const unitType = isSub ? 'Sub-Contact' : 'In-House';
  const spec = specMap.get(canonFloor) ?? DEFAULT_IN_HOUSE_UNITS.find((u) => u.code === canonFloor);

  const target = safeNum(raw.target);
  const sampleProd = safeNum(raw.sampleProd);
  const reject = safeNum(raw.reject);
  const hold = safeNum(raw.hold);
  const jhuteCutpcs = safeNum(raw.jhuteCutpcs);
  const totalOperator = safeNum(raw.totalOperator);
  const absent = safeNum(raw.absent);

  const needleBroken = safeNum(raw.needleBroken);
  const sinkerBroken = safeNum(raw.sinkerBroken);
  const oilConsumption = safeNum(raw.oilConsumption);
  const beltBroken = safeNum(raw.beltBroken);
  const setChangeNeedle = safeNum(raw.setChangeNeedle);
  const setChangeSinker = safeNum(raw.setChangeSinker);

  let otherSparePartsName = String(raw.otherSparePartsName ?? '').trim();
  let otherSparePartsQty = safeNum(raw.otherSparePartsQty);
  if (sparePartRows) {
    const ser = serializeSpareParts(sparePartRows);
    otherSparePartsName = ser.name;
    otherSparePartsQty = ser.qty;
  } else if (otherSparePartsName) {
    const entries = parseSparePartsEntries(otherSparePartsName, otherSparePartsQty);
    if (entries.length > 0) {
      otherSparePartsName = entries.map((e) => `${e.name}(${e.qty})`).join(', ');
      otherSparePartsQty = Math.round(entries.reduce((s, e) => s + e.qty, 0) * 100) / 100;
    }
  }

  let shiftA = safeNum(raw.shiftA);
  let shiftB = safeNum(raw.shiftB);
  let shiftC = safeNum(raw.shiftC);
  let totalProduction = safeNum(raw.totalProduction);
  let targetBulk = safeNum(raw.targetBulk);
  let bulkProd = safeNum(raw.bulkProd);
  let runningBulk = safeNum(raw.runningBulk);
  let runningSample = safeNum(raw.runningSample);
  let idleMc = 0;
  let machineUtilization = 0;
  let idleMcPct = 0;
  let idleProduction = 0;
  let efficiency = 0;
  let proPerMc = 0;
  let productionLossForEff = 0;
  let prodLossForSample = 0;
  let capacityUtilization = 0;

  // Sub-Contact fields
  let productionFlatKnit = safeNum(raw.productionFlatKnit);
  let achievmentCircular = 0;
  let otd = safeNum(raw.otd);
  let yarnIssued = safeNum(raw.yarnIssued);
  let totalRunningFactories = safeNum(raw.totalRunningFactories);
  let runningMachine = safeNum(raw.runningMachine);
  let numberVehicles = safeNum(raw.numberVehicles);
  let fabricReturn = safeNum(raw.fabricReturn);

  const unitTotalMc = spec?.totalMachines || safeNum(raw.totalMachines) || 0;
  const unitDailyCap = spec?.dailyCapacityKg || 0;
  const unitAvgPerMc = spec?.avgProdPerMc || 0;

  if (isSub) {
    // Sub-Contact Mode
    shiftA = 0;
    shiftB = 0;
    shiftC = 0;
    runningBulk = 0;
    runningSample = 0;
    totalProduction = safeNum(raw.totalProduction);
    bulkProd = Math.max(0, totalProduction - sampleProd);
    targetBulk = target;
    achievmentCircular = target > 0 ? round2((totalProduction / target) * 100) : 0;
    efficiency = achievmentCircular;
    proPerMc = runningMachine > 0 ? round1(totalProduction / runningMachine) : 0;
  } else {
    // In-House Mode
    const shiftTotal = shiftA + shiftB + shiftC;
    totalProduction = shiftTotal > 0 ? round2(shiftTotal) : safeNum(raw.totalProduction);
    bulkProd = Math.max(0, round2(totalProduction - sampleProd));

    // Target Bulk = runningBulk * avgProdPerMc (fallback to target if missing multiplier/runningBulk)
    targetBulk =
      runningBulk > 0 && unitAvgPerMc > 0
        ? round2(runningBulk * unitAvgPerMc)
        : target;

    const totalRunning = runningBulk + runningSample;
    const effectiveTotalMc = unitTotalMc > 0 ? unitTotalMc : totalRunning;
    idleMc = Math.max(0, effectiveTotalMc - totalRunning);
    machineUtilization =
      effectiveTotalMc > 0 ? round2((totalRunning / effectiveTotalMc) * 100) : 0;
    idleMcPct = effectiveTotalMc > 0 ? round2((idleMc / effectiveTotalMc) * 100) : 0;
    idleProduction = round2(idleMc * unitAvgPerMc);
    efficiency = targetBulk > 0 ? round2((bulkProd / targetBulk) * 100) : 0;
    proPerMc = totalRunning > 0 ? round1(totalProduction / totalRunning) : 0;
    productionLossForEff = round2(Math.max(0, targetBulk - bulkProd));
    prodLossForSample =
      runningBulk > 0
        ? round2(Math.max(0, (bulkProd / runningBulk) * runningSample - sampleProd))
        : 0;
    capacityUtilization =
      unitDailyCap > 0 ? round2((totalProduction / unitDailyCap) * 100) : 0;

    // Reset sub-contact-only logistics fields
    productionFlatKnit = 0;
    achievmentCircular = 0;
    otd = 0;
    yarnIssued = 0;
    totalRunningFactories = 0;
    runningMachine = totalRunning;
    numberVehicles = 0;
    fabricReturn = 0;
  }

  const rejectPct = totalProduction > 0 ? round2((reject / totalProduction) * 100) : 0;
  const holdPct = totalProduction > 0 ? round2((hold / totalProduction) * 100) : 0;
  const jhuteCutpcsPct = totalProduction > 0 ? round2((jhuteCutpcs / totalProduction) * 100) : 0;
  const absentPct = totalOperator > 0 ? round2((absent / totalOperator) * 100) : 0;
  const needlePerKg = needleBroken > 0 ? round1(totalProduction / needleBroken) : 0;
  const sinkerPerKg = sinkerBroken > 0 ? round1(totalProduction / sinkerBroken) : 0;

  return {
    id: String(raw.id ?? ''),
    unit: unitType,
    year: derived.year || String(raw.year ?? ''),
    month: derived.month || String(raw.month ?? ''),
    date: dateStr,
    floor: displayFloor,
    target,
    shiftA,
    shiftB,
    shiftC,
    totalProduction,
    targetBulk,
    bulkProd,
    sampleProd,
    runningBulk,
    runningSample,
    idleMc,
    machineUtilization,
    idleMcPct,
    idleProduction,
    efficiency,
    proPerMc,
    reject,
    rejectPct,
    hold,
    holdPct,
    jhuteCutpcs,
    jhuteCutpcsPct,
    needleBroken,
    needlePerKg,
    sinkerBroken,
    sinkerPerKg,
    oilConsumption,
    beltBroken,
    otherSparePartsName,
    otherSparePartsQty,
    setChangeNeedle,
    setChangeSinker,
    productionLossForEff,
    prodLossForSample,
    capacityUtilization,
    totalOperator,
    absent,
    absentPct,
    productionFlatKnit,
    achievmentCircular,
    otd,
    yarnIssued,
    totalRunningFactories,
    runningMachine,
    numberVehicles,
    fabricReturn,
    remarks: String(raw.remarks ?? '').trim(),
    totalMachines: unitTotalMc,
    updatedAt: raw.updatedAt ?? null,
  };
}

/**
 * Maps a raw Supabase `production_ledger` row into a full 52-column ProductionLedgerRecord
 * using safe parsing and ratio auto-scaling (Excel decimal ratios <= 1.5 scaled x100).
 */
export function mapDbRowToLedgerRecord(
  row: Record<string, unknown>,
  unitMasterRows: CanonicalUnitMasterRow[] = []
): ProductionLedgerRecord {
  const dateStr = row.date ? String(row.date).slice(0, 10) : '';
  const derived = deriveYearMonthFromDate(dateStr);
  const rawFloor = String(row.floor ?? row.unit ?? '').trim();
  const isSub = isSubContactFloor(rawFloor) || isSubContactFloor(String(row.unit ?? ''));
  const displayFloor = isSub ? 'Sub-Contact' : toDisplayFloorName(rawFloor);
  const specMap = buildUnitSpecMap(unitMasterRows);
  const spec = specMap.get(isSub ? 'SUB-CONTACT' : normalizeCanonicalUnit(rawFloor));

  const target = safeNum(row.target);
  const shiftA = safeNum(row.shift_a);
  const shiftB = safeNum(row.shift_b);
  const shiftC = safeNum(row.shift_c);
  const sampleProd = safeNum(row.sample_prod);
  const shiftSum = shiftA + shiftB + shiftC;
  const rawTotal = safeNum(row.total_production);
  const totalProduction = rawTotal > 0 ? rawTotal : shiftSum > 0 ? shiftSum : safeNum(row.bulk_prod) + sampleProd;
  const rawBulk = row.bulk_prod === null || row.bulk_prod === undefined || row.bulk_prod === '' ? null : safeNum(row.bulk_prod);
  const bulkProd = rawBulk !== null && rawBulk > 0 ? rawBulk : Math.max(0, totalProduction - sampleProd);

  const runningBulk = safeNum(row.running_bulk);
  const runningSample = safeNum(row.running_sample);
  const runningTotal = runningBulk + runningSample > 0 ? runningBulk + runningSample : safeNum(row.running_machine);
  const unitTotalMc = safeNum(row.total_machines) || spec?.totalMachines || 0;
  const idleMc =
    row.idle_mc !== null && row.idle_mc !== undefined && row.idle_mc !== ''
      ? safeNum(row.idle_mc)
      : Math.max(0, unitTotalMc - runningTotal);

  const targetBulk =
    safeNum(row.target_bulk) > 0
      ? safeNum(row.target_bulk)
      : target > 0
      ? target
      : spec && runningBulk > 0
      ? round2(runningBulk * spec.avgProdPerMc)
      : 0;

  const reject = safeNum(row.reject);
  const hold = safeNum(row.hold);
  const jhuteCutpcs = safeNum(row.jhute_cutpcs);
  const totalOperator = safeNum(row.total_operator);
  const absent = safeNum(row.absent);
  const needleBroken = safeNum(row.needle_broken);
  const sinkerBroken = safeNum(row.sinker_broken);

  const machineUtilization =
    safeNum(row.machine_utilization) > 0
      ? round2(normalizePctRatio(row.machine_utilization))
      : unitTotalMc > 0
      ? round2((runningTotal / unitTotalMc) * 100)
      : 0;
  const idleMcPct =
    safeNum(row.idle_mc_pct) > 0
      ? round2(normalizePctRatio(row.idle_mc_pct))
      : unitTotalMc > 0
      ? round2((idleMc / unitTotalMc) * 100)
      : 0;
  const idleProduction =
    safeNum(row.idle_production) > 0
      ? safeNum(row.idle_production)
      : spec
      ? round2(idleMc * spec.avgProdPerMc)
      : 0;
  const efficiency =
    safeNum(row.efficiency) > 0
      ? round2(normalizePctRatio(row.efficiency))
      : targetBulk > 0
      ? round2((bulkProd / targetBulk) * 100)
      : 0;
  const proPerMc =
    safeNum(row.pro_per_mc) > 0
      ? round1(safeNum(row.pro_per_mc))
      : runningTotal > 0
      ? round1(totalProduction / runningTotal)
      : 0;
  const rejectPct =
    safeNum(row.reject_pct) > 0
      ? round2(normalizePctRatio(row.reject_pct))
      : totalProduction > 0
      ? round2((reject / totalProduction) * 100)
      : 0;
  const holdPct =
    safeNum(row.hold_pct) > 0
      ? round2(normalizePctRatio(row.hold_pct))
      : totalProduction > 0
      ? round2((hold / totalProduction) * 100)
      : 0;
  const jhuteCutpcsPct =
    safeNum(row.jhute_cutpcs_pct) > 0
      ? round2(normalizePctRatio(row.jhute_cutpcs_pct))
      : totalProduction > 0
      ? round2((jhuteCutpcs / totalProduction) * 100)
      : 0;
  const absentPct =
    safeNum(row.absent_pct) > 0
      ? round2(normalizePctRatio(row.absent_pct))
      : totalOperator > 0
      ? round2((absent / totalOperator) * 100)
      : 0;
  const needlePerKg =
    safeNum(row.needle_per_kg) > 0
      ? round1(safeNum(row.needle_per_kg))
      : needleBroken > 0
      ? round1(totalProduction / needleBroken)
      : 0;
  const sinkerPerKg =
    safeNum(row.sinker_per_kg) > 0
      ? round1(safeNum(row.sinker_per_kg))
      : sinkerBroken > 0
      ? round1(totalProduction / sinkerBroken)
      : 0;
  const productionLossForEff =
    row.production_loss_for_eff !== undefined && row.production_loss_for_eff !== null && row.production_loss_for_eff !== ''
      ? safeNum(row.production_loss_for_eff)
      : round2(Math.max(0, targetBulk - bulkProd));
  const prodLossForSample =
    row.prod_loss_for_sample !== undefined && row.prod_loss_for_sample !== null && row.prod_loss_for_sample !== ''
      ? safeNum(row.prod_loss_for_sample)
      : runningBulk > 0
      ? round2(Math.max(0, (bulkProd / runningBulk) * runningSample - sampleProd))
      : 0;
  const capacityUtilization =
    safeNum(row.capacity_utilization) > 0
      ? round2(normalizePctRatio(row.capacity_utilization))
      : !isSub && spec && spec.dailyCapacityKg > 0
      ? round2((totalProduction / spec.dailyCapacityKg) * 100)
      : 0;

  return {
    id: String(row.id ?? ''),
    unit: isSub ? 'Sub-Contact' : String(row.unit ?? 'In-House').trim() || 'In-House',
    year: String(row.year ?? '').trim() || derived.year,
    month: String(row.month ?? '').trim() || derived.month,
    date: dateStr,
    floor: displayFloor,
    target,
    shiftA,
    shiftB,
    shiftC,
    totalProduction,
    targetBulk,
    bulkProd,
    sampleProd,
    runningBulk,
    runningSample,
    idleMc,
    machineUtilization,
    idleMcPct,
    idleProduction,
    efficiency,
    proPerMc,
    reject,
    rejectPct,
    hold,
    holdPct,
    jhuteCutpcs,
    jhuteCutpcsPct,
    needleBroken,
    needlePerKg,
    sinkerBroken,
    sinkerPerKg,
    oilConsumption: safeNum(row.oil_consumption),
    beltBroken: safeNum(row.belt_broken),
    otherSparePartsName: String(row.other_spare_parts_name ?? '').trim(),
    otherSparePartsQty: safeNum(row.other_spare_parts_qty),
    setChangeNeedle: safeNum(row.set_change_needle),
    setChangeSinker: safeNum(row.set_change_sinker),
    productionLossForEff,
    prodLossForSample,
    capacityUtilization,
    totalOperator,
    absent,
    absentPct,
    productionFlatKnit: safeNum(row.production_flat_knit),
    achievmentCircular:
      safeNum(row.achievment_circular) > 0
        ? round2(normalizePctRatio(row.achievment_circular))
        : isSub && target > 0
        ? round2((totalProduction / target) * 100)
        : 0,
    otd: safeNum(row.otd),
    yarnIssued: safeNum(row.yarn_issued),
    totalRunningFactories: safeNum(row.total_running_factories) || safeNum(row.running_factories),
    runningMachine: safeNum(row.running_machine),
    numberVehicles: safeNum(row.number_vehicles),
    fabricReturn: safeNum(row.fabric_return),
    remarks: String(row.remarks ?? '').trim(),
    totalMachines: unitTotalMc,
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

/**
 * Convert a validated ProductionLedgerRecord to Supabase snake_case columns,
 * keeping strictly columns known to exist on the live database table.
 */
export function mapLedgerRecordToDbPayload(
  rec: ProductionLedgerRecord,
  existingCols: Set<string>
): Record<string, unknown> {
  const full: Record<string, unknown> = {
    unit: rec.unit,
    year: rec.year,
    month: rec.month,
    date: rec.date,
    floor: rec.floor,
    target: rec.target,
    shift_a: rec.shiftA,
    shift_b: rec.shiftB,
    shift_c: rec.shiftC,
    total_production: rec.totalProduction,
    target_bulk: rec.targetBulk,
    bulk_prod: rec.bulkProd,
    sample_prod: rec.sampleProd,
    running_bulk: rec.runningBulk,
    running_sample: rec.runningSample,
    idle_mc: rec.idleMc,
    machine_utilization: rec.machineUtilization,
    idle_mc_pct: rec.idleMcPct,
    idle_production: rec.idleProduction,
    efficiency: rec.efficiency,
    pro_per_mc: rec.proPerMc,
    reject: rec.reject,
    reject_pct: rec.rejectPct,
    hold: rec.hold,
    hold_pct: rec.holdPct,
    jhute_cutpcs: rec.jhuteCutpcs,
    jhute_cutpcs_pct: rec.jhuteCutpcsPct,
    needle_broken: rec.needleBroken,
    needle_per_kg: rec.needlePerKg,
    sinker_broken: rec.sinkerBroken,
    sinker_per_kg: rec.sinkerPerKg,
    oil_consumption: rec.oilConsumption,
    belt_broken: rec.beltBroken,
    other_spare_parts_name: rec.otherSparePartsName || null,
    other_spare_parts_qty: rec.otherSparePartsQty,
    set_change_needle: rec.setChangeNeedle,
    set_change_sinker: rec.setChangeSinker,
    production_loss_for_eff: rec.productionLossForEff,
    prod_loss_for_sample: rec.prodLossForSample,
    capacity_utilization: rec.capacityUtilization,
    total_operator: rec.totalOperator,
    absent: rec.absent,
    absent_pct: rec.absentPct,
    production_flat_knit: rec.productionFlatKnit,
    achievment_circular: rec.achievmentCircular,
    otd: rec.otd,
    yarn_issued: rec.yarnIssued,
    total_running_factories: rec.totalRunningFactories,
    running_factories: rec.totalRunningFactories,
    running_machine: rec.runningMachine,
    number_vehicles: rec.numberVehicles,
    fabric_return: rec.fabricReturn,
    remarks: rec.remarks || null,
    total_machines: rec.totalMachines ?? null,
    updated_at: new Date().toISOString(),
  };

  const filtered: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(full)) {
    if (existingCols.size === 0 || existingCols.has(k)) {
      filtered[k] = v;
    }
  }
  return filtered;
}

/**
 * Mandatory validation enforced identically on both frontend and backend.
 */
export function validateLedgerRecord(
  input: Partial<ProductionLedgerRecord>,
  opts?: { allowedUnitsCanon?: Set<string> | null }
): string[] {
  const errors: string[] = [];
  const dateStr = String(input.date ?? '').trim().slice(0, 10);
  const rawFloor = String(input.floor ?? '').trim();

  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    errors.push('Date is required (YYYY-MM-DD).');
  }
  if (!rawFloor) {
    errors.push('Floor / Unit is required.');
  }

  const isSub = isSubContactFloor(rawFloor) || isSubContactFloor(input.unit);
  const canonFloor = isSub ? 'SUB-CONTACT' : normalizeCanonicalUnit(rawFloor);

  // RBAC floor lock
  if (rawFloor && opts?.allowedUnitsCanon && !opts.allowedUnitsCanon.has(canonFloor)) {
    errors.push(`You are not authorized to add or edit records for ${toDisplayFloorName(canonFloor)}.`);
  }

  // Required numeric fields
  if (safeNum(input.target) <= 0) {
    errors.push('Target Total must be greater than 0.');
  }
  if (safeNum(input.totalOperator) <= 0) {
    errors.push(isSub ? 'Manpower (Total Operator) must be greater than 0.' : 'Total Operator must be greater than 0.');
  }

  if (isSub) {
    if (safeNum(input.totalProduction) < 0) errors.push('Total Production cannot be negative.');
  } else {
    if (safeNum(input.shiftA) < 0) errors.push('Shift A cannot be negative.');
    if (safeNum(input.shiftB) < 0) errors.push('Shift B cannot be negative.');
    if (safeNum(input.shiftC) < 0) errors.push('Shift C cannot be negative.');
    if (safeNum(input.runningBulk) < 0) errors.push('Running Bulk machines cannot be negative.');
    if (safeNum(input.runningSample) < 0) errors.push('Running Sample machines cannot be negative.');
  }

  // Non-negative guards across logistics, quality & consumables
  const nonNegativeFields: Array<[keyof ProductionLedgerRecord, string]> = [
    ['sampleProd', 'Sample Prod.'],
    ['productionFlatKnit', 'Production-Flat Knit'],
    ['yarnIssued', 'Yarn Issued'],
    ['totalRunningFactories', 'Total Running Factories'],
    ['fabricReturn', 'Fabric Return'],
    ['runningMachine', 'Running Machine'],
    ['numberVehicles', 'Number Vehicles'],
    ['reject', 'Reject'],
    ['hold', 'Hold'],
    ['jhuteCutpcs', 'Jhute/Cutpcs'],
    ['needleBroken', 'Needle Broken'],
    ['sinkerBroken', 'Sinker Broken'],
    ['oilConsumption', 'Oil Consumption'],
    ['beltBroken', 'Belt Broken'],
    ['otherSparePartsQty', 'Other Spare parts QTY'],
    ['setChangeNeedle', 'Set Change Needle'],
    ['setChangeSinker', 'Set Change Sinker'],
    ['absent', 'Absent'],
  ];

  for (const [key, label] of nonNegativeFields) {
    if (safeNum(input[key]) < 0) {
      errors.push(`${label} cannot be negative.`);
    }
  }

  if (canonFloor === 'ESL-EXT-2' && dateStr && dateStr < ESL_EXT_2_LAUNCH_DATE) {
    errors.push(`ESL-EXT-2 launch date is ${ESL_EXT_2_LAUNCH_DATE}. Dates earlier than this are restricted.`);
  }

  return errors;
}

/**
 * Normalize Excel header strings for automatic smart column mapping during import.
 */
function headerKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

const EXCEL_HEADER_SYNONYMS: Record<string, LedgerColumnId> = {
  unittype: 'unit',
  targettotal: 'target',
  totaltarget: 'target',
  targetkg: 'target',
  bulkprod: 'bulkProd',
  bulkproduction: 'bulkProd',
  sampleprod: 'sampleProd',
  sampleproduction: 'sampleProd',
  idle: 'idleMc',
  idlemc: 'idleMc',
  idlemcpercent: 'idleMcPct',
  idleprod: 'idleProduction',
  idleproduction: 'idleProduction',
  propermc: 'proPerMc',
  prodpermc: 'proPerMc',
  jhute: 'jhuteCutpcs',
  jhutecutpcs: 'jhuteCutpcs',
  jhutecutpcspct: 'jhuteCutpcsPct',
  needlebrokenkg: 'needlePerKg',
  needleperkg: 'needlePerKg',
  sinkerbrokenkg: 'sinkerPerKg',
  sinkerperkg: 'sinkerPerKg',
  oilconsume: 'oilConsumption',
  oilconsumption: 'oilConsumption',
  othersparepartsname: 'otherSparePartsName',
  othersparepartsqty: 'otherSparePartsQty',
  setchangeneedlepcs: 'setChangeNeedle',
  setchangesinkerpcs: 'setChangeSinker',
  productionlossforeff: 'productionLossForEff',
  productionlossforsample: 'prodLossForSample',
  prodlossforsample: 'prodLossForSample',
  capacityutil: 'capacityUtilization',
  capacityutilization: 'capacityUtilization',
  totaloperator: 'totalOperator',
  manpower: 'totalOperator',
  productionflatknit: 'productionFlatKnit',
  achievementcircular: 'achievmentCircular',
  achievmentcircular: 'achievmentCircular',
  runningfactories: 'totalRunningFactories',
  totalrunningfactories: 'totalRunningFactories',
  runningmc: 'runningMachine',
  runningmachine: 'runningMachine',
  numbervehicles: 'numberVehicles',
  vehicles: 'numberVehicles',
  fabricreturn: 'fabricReturn',
};

export function autoMapExcelHeaders(headers: string[]): Record<string, LedgerColumnId | ''> {
  const map: Record<string, LedgerColumnId | ''> = {};
  const byId = new Map<string, LedgerColumnId>();
  const byLabel = new Map<string, LedgerColumnId>();
  const byDb = new Map<string, LedgerColumnId>();

  for (const col of LEDGER_DATA_COLUMNS) {
    byId.set(headerKey(col.id), col.id);
    byLabel.set(headerKey(col.label), col.id);
    if (col.dbCol) byDb.set(headerKey(col.dbCol), col.id);
  }

  for (const h of headers) {
    const k = headerKey(h);
    map[h] = byId.get(k) ?? byLabel.get(k) ?? byDb.get(k) ?? EXCEL_HEADER_SYNONYMS[k] ?? '';
  }
  return map;
}

/**
 * Parse various Excel date representations (ISO string, DD/MM/YYYY, Excel serial number)
 * into canonical YYYY-MM-DD format.
 */
export function parseExcelDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    const epoch = Date.UTC(1899, 11, 30);
    const dt = new Date(epoch + raw * 86_400_000);
    return dt.toISOString().slice(0, 10);
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, p1, p2, yr] = dmy;
    const n1 = Number(p1);
    const n2 = Number(p2);
    // Support both DD/MM/YYYY and MM/DD/YYYY safely
    const day = n1 > 12 ? n1 : n2 > 12 ? n2 : n1;
    const mon = n1 > 12 ? n2 : n2 > 12 ? n1 : n2;
    return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  const parsed = Date.parse(s);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return '';
}

export function buildLedgerSummary(
  rows: ProductionLedgerRecord[],
  unitMasterRows: CanonicalUnitMasterRow[] = []
): ProductionLedgerSummary {
  const specMap = buildUnitSpecMap(unitMasterRows);
  let totalProductionKg = 0;
  let targetTotalKg = 0;
  let bulkProdKg = 0;
  let sampleProdKg = 0;
  let inHouseBulk = 0;
  let inHouseTargetBulk = 0;
  let inHouseProd = 0;
  let totalRejectKg = 0;
  let totalHoldKg = 0;
  let totalJhuteKg = 0;
  let totalOperators = 0;
  let totalAbsent = 0;
  let needleBroken = 0;
  let sinkerBroken = 0;
  let oilConsume = 0;
  let beltBroken = 0;
  let otherSparePartsQty = 0;

  const dailyMcMap = new Map<string, number>();
  const activeInHouseUnits = new Set<string>();
  const activeDates = new Set<string>();

  for (const r of rows) {
    const isSub = isSubContactFloor(r.floor) || isSubContactFloor(r.unit);
    totalProductionKg += r.totalProduction;
    targetTotalKg += r.target;
    bulkProdKg += r.bulkProd;
    sampleProdKg += r.sampleProd;
    totalRejectKg += r.reject;
    totalHoldKg += r.hold;
    totalJhuteKg += r.jhuteCutpcs;
    totalOperators += r.totalOperator;
    totalAbsent += r.absent;
    if (r.date) activeDates.add(r.date);

    if (!isSub) {
      inHouseBulk += r.bulkProd;
      inHouseTargetBulk += r.targetBulk > 0 ? r.targetBulk : r.target;
      inHouseProd += r.totalProduction;
      needleBroken += r.needleBroken;
      sinkerBroken += r.sinkerBroken;
      oilConsume += r.oilConsumption;
      beltBroken += r.beltBroken;
      otherSparePartsQty += r.otherSparePartsQty;
      const canon = normalizeCanonicalUnit(r.floor);
      if (canon !== 'UNASSIGNED') activeInHouseUnits.add(canon);
      if (r.date) {
        dailyMcMap.set(r.date, (dailyMcMap.get(r.date) ?? 0) + (r.runningBulk + r.runningSample));
      }
    }
  }

  let capSum = 0;
  let mcTotal = 0;
  for (const u of activeInHouseUnits) {
    const spec = specMap.get(u);
    if (spec) {
      capSum += spec.dailyCapacityKg;
      mcTotal += spec.totalMachines;
    }
  }
  const dayCount = Math.max(1, activeDates.size);
  const mcDays = Math.max(1, dailyMcMap.size);
  const runSum = Array.from(dailyMcMap.values()).reduce((a, b) => a + b, 0);
  const runningMachinesAvg = dailyMcMap.size > 0 ? Math.round(runSum / mcDays) : 0;
  const idleMachinesAvg = Math.max(0, mcTotal - runningMachinesAvg);

  const periodCap = capSum * dayCount;
  const effDen = inHouseTargetBulk > 0 ? inHouseTargetBulk : targetTotalKg;
  const effNum = inHouseTargetBulk > 0 ? inHouseBulk : bulkProdKg;

  return {
    rowCount: rows.length,
    totalProductionKg: round2(totalProductionKg),
    targetTotalKg: round2(targetTotalKg),
    bulkProdKg: round2(bulkProdKg),
    sampleProdKg: round2(sampleProdKg),
    achievementPct: targetTotalKg > 0 ? round1((totalProductionKg / targetTotalKg) * 100) : 0,
    efficiencyPct: effDen > 0 ? round2((effNum / effDen) * 100) : 0,
    capacityUtilizationPct: periodCap > 0 ? round2((inHouseProd / periodCap) * 100) : 0,
    runningMachinesAvg,
    totalMachines: mcTotal,
    idleMachinesAvg,
    totalRejectKg: Math.round(totalRejectKg),
    rejectPct: totalProductionKg > 0 ? round2((totalRejectKg / totalProductionKg) * 100) : 0,
    totalHoldKg: Math.round(totalHoldKg),
    holdPct: totalProductionKg > 0 ? round2((totalHoldKg / totalProductionKg) * 100) : 0,
    totalJhuteKg: Math.round(totalJhuteKg),
    jhutePct: totalProductionKg > 0 ? round2((totalJhuteKg / totalProductionKg) * 100) : 0,
    totalOperators: Math.round(totalOperators),
    totalAbsent: Math.round(totalAbsent),
    absentPct: totalOperators > 0 ? round2((totalAbsent / totalOperators) * 100) : 0,
    needleBroken: Math.round(needleBroken),
    needlePerKg: needleBroken > 0 ? Math.round(inHouseProd / needleBroken) : 0,
    sinkerBroken: Math.round(sinkerBroken),
    sinkerPerKg: sinkerBroken > 0 ? Math.round(inHouseProd / sinkerBroken) : 0,
    oilConsume: round1(oilConsume),
    oilPerKg: oilConsume > 0 ? Math.round(inHouseProd / oilConsume) : 0,
    beltBroken: Math.round(beltBroken),
    beltPerKg: beltBroken > 0 ? Math.round(inHouseProd / beltBroken) : 0,
    otherSparePartsQty: Math.round(otherSparePartsQty),
  };
}
