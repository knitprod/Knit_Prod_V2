import type { ErpTableName } from './constants.ts';

export type UserRole = 'admin' | 'manager' | 'operator' | 'viewer';

export interface SessionUser {
  id: string;
  uid: string;
  fullName: string;
  role: UserRole;
  assignedUnits: string[];
  assignedBuyers: string[];
  allowedTabs: string[];
  sessionExpiresAt: string;
}

export interface ServerHealthSnapshot {
  configured: boolean;
  dbConnected: boolean;
  activeServer: 'server1' | 'server2';
  server1: {
    configured: boolean;
    reachable: boolean;
    status: 'active' | 'paused' | 'unconfigured' | 'unreachable';
    latencyMs: number | null;
    hostMasked: string | null;
  };
  server2: {
    configured: boolean;
    reachable: boolean;
    status: 'active' | 'paused' | 'unconfigured' | 'unreachable';
    latencyMs: number | null;
    hostMasked: string | null;
  };
  message?: string;
}

export interface TableQueryResult {
  table: ErpTableName;
  rows: Record<string, unknown>[];
  total: number;
  page: number;
  pageSize: number;
  cursor: string | null;
  version: string;
  columnsProjected: string[];
  deltaMode: boolean;
}

export interface UnitCardMetric {
  unit: string;
  isSubContact: boolean;
  totalProductionKg: number;
  targetKg: number;
  achievementPct: number;
  runningMachines: number;
  idleMachines: number;
  totalMachines: number;
  efficiencyPct: number;
  avgKgPerMachine: number;
  rejectKg: number;
  rejectPct: number;
  holdKg: number;
  jhuteKg: number;
  rowCount: number;
  lastDate: string | null;
}

export interface UnitSummaryMetric {
  unit: string;
  label: string;
  isSubContact: boolean;
  targetBulkKg: number;
  bulkProdKg: number;
  sampleProdKg: number;
  totalProdKg: number;
  efficiencyPct: number;
  capacityKg: number;
  capacityUtilizationPct: number;
  holdKg: number;
  holdPct: number;
  rejectKg: number;
  rejectPct: number;
  jhuteKg: number;
  jhutePct: number;
  absent: number;
  totalOperators: number;
  absentPct: number;
  hasRow: boolean;
}

export interface SecondaryElementUnitMetric {
  unit: string;
  label: string;
  needleBroken: number;
  needleSetChange: number;
  kgPerNeedle?: number;
  sinkerBroken: number;
  sinkerSetChange: number;
  kgPerSinker?: number;
  oilLtr: number;
  kgPerLtr?: number;
  beltBroken: number;
  kgPerBelt?: number;
}

export interface DashboardV2Payload {
  configured: boolean;
  generatedAt: string;
  source: 'sql_rpc' | 'projected_aggregate' | 'unconfigured';
  cardMode?: 'unit' | 'trend_7d';
  filters: {
    dateMode?: 'default' | 'single' | 'range' | 'month' | 'year' | 'all';
    singleDate?: string | null;
    dateFrom: string | null;
    dateTo: string | null;
    month?: string | null;
    year?: string | null;
    effectiveDays?: number;
    dateLabel?: string;
    unit: string | null;
    buyer: string | null;
  };
  filterOptions: {
    units: string[];
    buyers: string[];
    months?: string[];
    years?: string[];
    minDate: string | null;
    maxDate: string | null;
  };
  primary: {
    totalProductionKg: number;
    totalTargetKg: number;
    achievementPct: number;
    varianceKg: number;
    runningMachines: number;
    idleMachines: number;
    totalMachines: number;
    efficiencyPct: number;
    rejectKg: number;
    rejectPct: number;
    holdKg: number;
    jhuteKg: number;
    jhutePct?: number;
    proPerMc?: number;
    activeOrders: number;
    greyRequiredKg: number;
    openYarnBalanceKg: number;
    greyStockClosingKg: number;
    yarnStockClosingKg: number;
  };
  summaryTrio: {
    inHouseKg: number;
    inHouseTargetKg: number;
    inHousePct: number;
    subContactKg: number;
    subContactTargetKg: number;
    subContactPct: number;
    combinedKg: number;
    combinedTargetKg: number;
    combinedPct: number;
  };
  machines: {
    running: number;
    idle: number;
    maintenance: number;
    total: number;
    utilizationPct: number;
    idleMcPct?: number;
  };
  losses?: {
    idleProductionLossKg: number;
    efficiencyLossKg: number;
    sampleLossKg: number;
  };
  quality: {
    goodKg: number;
    rejectKg: number;
    holdKg: number;
    jhuteKg: number;
    lossPct: number;
    rejectPct?: number;
    holdPct?: number;
    jhutePct?: number;
  };
  attendance: {
    totalOperators: number;
    present: number;
    absent: number;
    absentPct: number;
    hasData: boolean;
  };
  eslExt2: {
    unitCode: string;
    machines: number;
    dailyCapacityKg: number;
    avgKgPerMachine: number;
    launchCutoffDate: string;
    activeProductionKg: number;
    excludedPreLaunchRows: number;
    utilizationPct: number;
    aliasesMatched: string[];
  };
  byUnit: UnitCardMetric[];
  unitSummarySeries: UnitSummaryMetric[];
  byBuyer: Array<{
    buyer: string;
    qtyKg: number;
    sharePct: number;
  }>;
  dailyTrend: Array<{
    date: string;
    qtyKg: number;
    targetKg: number;
    achievementPct: number;
    rejectPct: number;
    efficiencyPct: number;
  }>;
  secondaryElements: Array<{
    date: string;
    unit: string;
    qtyKg: number;
    targetKg: number;
    achievementPct: number;
  }>;
  activeCards: {
    targetBulkKg: number;
    inHouseTargetBulkKg: number;
    subContactTargetBulkKg: number;
    bulkProdKg: number;
    inHouseBulkProdKg: number;
    subContactBulkProdKg: number;
    sampleProdKg: number;
    inHouseSampleProdKg?: number;
    subContactSampleProdKg?: number;
    remainingKg: number;
    effTargetPct: number;
    effVariancePct: number;
    capacityKg: number;
    capacityUtilizationPct: number;
    runningBulkMc: number;
    runningSampleMc: number;
    qualityPassRatePct: number;
    holdPct: number;
    jhutePct?: number;
    ledgerRowCount: number;
    floorUpdate: {
      updatedCount: number;
      totalUnits: number;
      pendingUnits: string[];
      referenceDate: string | null;
    };
  };
  secondaryConsumption: {
    units: SecondaryElementUnitMetric[];
    totals: {
      needleBroken: number;
      needleSetChange: number;
      kgPerNeedle?: number;
      sinkerBroken: number;
      sinkerSetChange: number;
      kgPerSinker?: number;
      oilLtr: number;
      oilAvgLtr: number;
      kgPerLtr?: number;
      beltBroken: number;
      kgPerBelt?: number;
    };
    spareParts: {
      totalQty: number;
      uniqueTypes: number;
      topPartName: string | null;
      topPartQty: number;
      items: Array<{
        name: string;
        qty: number;
        units: string[];
      }>;
    };
  };
  subContactLogistics?: {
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

export interface OtdGroupRow {
  key: string;
  label: string;
  subLabel?: string;
  totalOrders: number;
  targetKg: number;
  producedKg: number;
  balanceKg: number;
  startOnTimeCount: number;
  endOnTimeCount: number;
  overdueCount: number;
  startOtdPct: number;
  endOtdPct: number;
  completionPct: number;
}

export interface OtdSummaryPayload {
  groupBy: 'team_leader' | 'buyer' | 'order';
  generatedAt: string;
  summary: {
    totalOrders: number;
    totalTargetKg: number;
    totalProducedKg: number;
    avgStartOtdPct: number;
    avgEndOtdPct: number;
    overdueOrders: number;
  };
  rows: OtdGroupRow[];
}

export interface SyncVersionsPayload {
  generatedAt: string;
  versions: Record<string, string>;
}

export interface ExcelImportJob {
  jobId: string;
  table: ErpTableName;
  fileName: string;
  mode?: 'merge' | 'replace';
  status: 'queued' | 'parsing' | 'importing' | 'completed' | 'failed';
  totalRows: number;
  processedRows: number;
  insertedRows?: number;
  updatedRows?: number;
  replacedRows?: number;
  failedRows: number;
  progressPct: number;
  error?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface MigrationJob {
  jobId: string;
  source: 'server1' | 'server2';
  target: 'server1' | 'server2';
  status: 'idle' | 'checking' | 'transferring' | 'verifying' | 'completed' | 'failed';
  currentTable: string | null;
  tablesDone: number;
  tablesTotal: number;
  rowsTransferred: number;
  verification: Array<{
    table: string;
    sourceCount: number;
    targetCount: number;
    matched: boolean;
  }>;
  error?: string;
  startedAt: string;
  finishedAt?: string;
}

export interface RaihanToolCard {
  type:
    | 'missing_updates'
    | 'unit_report'
    | 'order_card'
    | 'otd_table'
    | 'inventory_card'
    | 'forecast_card';
  title: string;
  subtitle?: string;
  source: string;
  data: Record<string, unknown>;
}

export interface RaihanChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  modelTier?: 'deterministic' | 'fast' | 'reasoning';
  handled?: boolean;
  toolStatuses?: string[];
  cards?: RaihanToolCard[];
  sources?: string[];
  followUps?: string[];
  smartPayload?: import('./raihanSmartEngine.ts').RaihanSmartResponsePayload;
  error?: string;
  createdAt: string;
}

export interface RaihanInsightResponse {
  query: string;
  generatedAt: string;
  headline: string;
  summary: string;
  metrics: Array<{ label: string; value: string; context?: string }>;
  findings: string[];
  floorBreakdown: Array<{
    floor: string;
    qtyKg: number;
    targetKg: number;
    utilizationPct: number;
    status: 'On Track' | 'Watch' | 'Below Target';
  }>;
  eslExt2Compliance: {
    launchCutoffDate: string;
    machines: number;
    dailyCapacityKg: number;
    avgKgPerMachine: number;
    excludedPreLaunchRows: number;
    legacyAliasCount: number;
  };
}

export interface KpiSummaryPayload {
  configured: boolean;
  generatedAt: string;
  source: 'sql_rpc' | 'projected_aggregate' | 'unconfigured';
  totalProductionKg: number;
  totalTargetKg: number;
  utilizationPct: number;
  activeOrders: number;
  openYarnBalanceKg: number;
  greyStockClosingKg: number;
  yarnStockClosingKg: number;
  eslExt2: {
    unitCode: string;
    machines: number;
    dailyCapacityKg: number;
    avgKgPerMachine: number;
    launchCutoffDate: string;
    activeProductionKg: number;
    excludedPreLaunchRows: number;
    utilizationPct: number;
    aliasesMatched: string[];
  };
  byFloor: Array<{
    floor: string;
    qtyKg: number;
    targetKg: number;
    utilizationPct: number;
    rowCount: number;
  }>;
  byBuyer: Array<{
    buyer: string;
    qtyKg: number;
    sharePct: number;
  }>;
  dailyTrend: Array<{
    date: string;
    qtyKg: number;
    targetKg: number;
  }>;
}

export type OrderStatusCondition = 'running' | 'pending' | 'complete';

export interface OrderStatusItem {
  id: string;
  color: string;
  mcType: string;
  fabType: string;
  fgsm: string;
  fWidth: string;
  yarnCount: string;
  gaugeDia: string;
  pmcKnitStartDate: string;
  actualKnitStartDate: string;
  pmcKnitEndDate: string;
  actualKnitEndDate: string;
  reqQty: number;
  greyQty: number;
  production: number;
  hold: number;
  reject: number;
  itmQty: number;
  knitBalance: number;
  avgProdPerDay: number;
  otdStatus: string;
  closedDate: string;
  remarks: string;
  status: string;
}

export interface OrderStatusRecord {
  id: string;
  orderNo: string;
  condition: OrderStatusCondition;
  buyerName: string;
  teamLeader: string;
  pmcStartDate: string;
  actualStartDate: string;
  pmcEndDate: string;
  actualEndDate: string;
  reqQty: number;
  greyQty: number;
  production: number;
  knitBalance: number;
  closedDate: string;
  remarks: string;
  itemCount: number;
  otdStatuses: string[];
  fabTypes: string[];
  colors: string[];
  gaugeDias: string[];
  fgsms: string[];
  items: OrderStatusItem[];
}

export interface OrderStatusPayload {
  sourceTable: 'knitting_orders' | 'textile_close_pmc';
  generatedAt: string;
  summary: {
    totalOrders: number;
    runningCount: number;
    pendingCount: number;
    completeCount: number;
    totalReqQty: number;
    totalGreyQty: number;
    totalProduction: number;
    totalBalance: number;
  };
  filterOptions: {
    buyers: string[];
    leaders: string[];
    otdStatuses: string[];
    fabTypes: string[];
    colors: string[];
    gaugeDias: string[];
    fgsms: string[];
    startDates: string[];
    endDates: string[];
  };
  page: number;
  pageSize: number;
  totalFiltered: number;
  orders: OrderStatusRecord[];
}


