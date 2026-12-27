import {
  ESL_EXT_2_SPEC,
} from '../shared/constants.ts';
import {
  CANONICAL_LEDGER_COLUMNS,
  normalizeCanonicalUnit,
  runCanonicalDashboardEngine,
  type CanonicalLedgerRow,
  type CanonicalUnitMasterRow,
  type DashboardDateMode,
} from '../shared/dashboardCalcEngine.ts';
import type {
  DashboardV2Payload,
  OtdGroupRow,
  OtdSummaryPayload,
  SecondaryElementUnitMetric,
  SessionUser,
  UnitCardMetric,
  UnitSummaryMetric,
} from '../shared/types.ts';
import { expandBuyerScope, expandUnitScope } from './authMiddleware.ts';
import { supabaseManager } from './supabaseManager.ts';

interface PlanRow {
  ewo?: string | null;
  buyer?: string | null;
  color?: string | null;
  knit_start?: string | null;
  knit_end?: string | null;
  target?: number | null;
  knit_pro?: number | null;
  knit_bal?: number | null;
  knit_start_otd?: string | null;
  knit_end_otd?: string | null;
  knit_team_leaders?: string | null;
  plan_month?: string | null;
}

export interface DashboardFilters {
  dateMode?: DashboardDateMode;
  singleDate?: string;
  dateFrom?: string;
  dateTo?: string;
  month?: string;
  year?: string;
  unit?: string;
  buyer?: string;
}

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export async function buildDashboardV2(
  user: SessionUser,
  filters: DashboardFilters = {}
): Promise<DashboardV2Payload> {
  const client = supabaseManager.getClient();
  const emptyEsl = {
    unitCode: ESL_EXT_2_SPEC.code,
    machines: ESL_EXT_2_SPEC.machines,
    dailyCapacityKg: ESL_EXT_2_SPEC.dailyCapacityKg,
    avgKgPerMachine: ESL_EXT_2_SPEC.avgKgPerMachine,
    launchCutoffDate: ESL_EXT_2_SPEC.launchCutoffDate || '2026-11-01',
    activeProductionKg: 0,
    excludedPreLaunchRows: 0,
    utilizationPct: 0,
    aliasesMatched: [] as string[],
  };

  if (!client) {
    return {
      configured: false,
      generatedAt: new Date().toISOString(),
      source: 'unconfigured',
      cardMode: 'unit',
      filters: {
        dateMode: filters.dateMode ?? 'default',
        singleDate: filters.singleDate ?? null,
        dateFrom: filters.dateFrom ?? null,
        dateTo: filters.dateTo ?? null,
        month: filters.month ?? null,
        year: filters.year ?? null,
        effectiveDays: 1,
        dateLabel: 'No Data',
        unit: filters.unit ?? null,
        buyer: filters.buyer ?? null,
      },
      filterOptions: { units: [], buyers: [], months: [], years: [], minDate: null, maxDate: null },
      primary: {
        totalProductionKg: 0,
        totalTargetKg: 0,
        achievementPct: 0,
        varianceKg: 0,
        runningMachines: 0,
        idleMachines: 0,
        totalMachines: 0,
        efficiencyPct: 0,
        rejectKg: 0,
        rejectPct: 0,
        holdKg: 0,
        jhuteKg: 0,
        jhutePct: 0,
        proPerMc: 0,
        activeOrders: 0,
        greyRequiredKg: 0,
        openYarnBalanceKg: 0,
        greyStockClosingKg: 0,
        yarnStockClosingKg: 0,
      },
      summaryTrio: {
        inHouseKg: 0,
        inHouseTargetKg: 0,
        inHousePct: 0,
        subContactKg: 0,
        subContactTargetKg: 0,
        subContactPct: 0,
        combinedKg: 0,
        combinedTargetKg: 0,
        combinedPct: 0,
      },
      machines: { running: 0, idle: 0, maintenance: 0, total: 0, utilizationPct: 0, idleMcPct: 0 },
      losses: { idleProductionLossKg: 0, efficiencyLossKg: 0, sampleLossKg: 0 },
      quality: {
        goodKg: 0,
        rejectKg: 0,
        holdKg: 0,
        jhuteKg: 0,
        lossPct: 0,
        rejectPct: 0,
        holdPct: 0,
        jhutePct: 0,
      },
      attendance: { totalOperators: 0, present: 0, absent: 0, absentPct: 0, hasData: false },
      eslExt2: emptyEsl,
      byUnit: [],
      unitSummarySeries: [],
      byBuyer: [],
      dailyTrend: [],
      secondaryElements: [],
      activeCards: {
        targetBulkKg: 0,
        inHouseTargetBulkKg: 0,
        subContactTargetBulkKg: 0,
        bulkProdKg: 0,
        inHouseBulkProdKg: 0,
        subContactBulkProdKg: 0,
        sampleProdKg: 0,
        inHouseSampleProdKg: 0,
        subContactSampleProdKg: 0,
        remainingKg: 0,
        effTargetPct: 85,
        effVariancePct: 0,
        capacityKg: 0,
        capacityUtilizationPct: 0,
        runningBulkMc: 0,
        runningSampleMc: 0,
        qualityPassRatePct: 0,
        holdPct: 0,
        jhutePct: 0,
        ledgerRowCount: 0,
        floorUpdate: {
          updatedCount: 0,
          totalUnits: 0,
          pendingUnits: [],
          referenceDate: null,
        },
      },
      secondaryConsumption: {
        units: [],
        totals: {
          needleBroken: 0,
          needleSetChange: 0,
          kgPerNeedle: 0,
          sinkerBroken: 0,
          sinkerSetChange: 0,
          kgPerSinker: 0,
          oilLtr: 0,
          oilAvgLtr: 0,
          kgPerLtr: 0,
          beltBroken: 0,
          kgPerBelt: 0,
        },
        spareParts: {
          totalQty: 0,
          uniqueTypes: 0,
          topPartName: null,
          topPartQty: 0,
          items: [],
        },
      },
      subContactLogistics: {
        flatKnitProdKg: 0,
        yarnIssuedKg: 0,
        runningFactories: 0,
        vehicles: 0,
        fabricReturnKg: 0,
        otdPct: 0,
        achvCircularPct: 0,
        hasData: false,
      },
    };
  }

  // Strictly enforce RBAC server-side (only admin sees all units unfiltered)
  const isSuperadmin = user.role === 'admin';
  const unitScope = isSuperadmin ? null : expandUnitScope(user.assignedUnits);
  const buyerScope = isSuperadmin ? null : expandBuyerScope(user.assignedBuyers);
  const allowedUnitsCanon = unitScope
    ? new Set(unitScope.map((u) => normalizeCanonicalUnit(u)))
    : null;

  // Discover real existing columns on production_ledger so missing optional fields never error
  const ledgerCols = await supabaseManager.discoverExistingColumns(
    'production_ledger',
    CANONICAL_LEDGER_COLUMNS
  );

  // Pull enough ledger history to resolve latest date, month/year options & 7-day unit trend cleanly
  // (low egress because we exclude raw_data JSON blobs and select only numeric/key columns)
  let ledgerQuery = client
    .from('production_ledger')
    .select(ledgerCols.join(', '))
    .order('date', { ascending: false })
    .limit(2500);

  if (unitScope) ledgerQuery = ledgerQuery.in('floor', unitScope);
  // If user requested a specific range/month/year older than top 2500 rows, push a SQL lower/upper bound
  if (filters.dateMode === 'range' && filters.dateFrom && filters.dateTo) {
    // Allow 20 extra days before dateTo so specific-unit 7-day trend always has prior recorded dates
    if (filters.unit && filters.unit !== 'all') {
      ledgerQuery = ledgerQuery.lte('date', filters.dateTo);
    } else {
      ledgerQuery = ledgerQuery.gte('date', filters.dateFrom).lte('date', filters.dateTo);
    }
  } else if (filters.dateMode === 'month' && filters.month && /^\d{4}-\d{2}$/.test(filters.month)) {
    const endDay = `${filters.month}-31`;
    if (filters.unit && filters.unit !== 'all') {
      ledgerQuery = ledgerQuery.lte('date', endDay);
    } else {
      ledgerQuery = ledgerQuery.gte('date', `${filters.month}-01`).lte('date', endDay);
    }
  } else if (filters.dateMode === 'year' && filters.year && /^\d{4}$/.test(filters.year)) {
    ledgerQuery = ledgerQuery.gte('date', `${filters.year}-01-01`).lte('date', `${filters.year}-12-31`);
  }

  let planQuery = client
    .from('order_plans')
    .select('buyer, knit_pro, target')
    .limit(1600);
  if (buyerScope) planQuery = planQuery.in('buyer', buyerScope);
  if (filters.buyer) planQuery = planQuery.ilike('buyer', `%${filters.buyer}%`);

  let ordersCountQuery = client
    .from('knitting_orders')
    .select('grey_qty', { count: 'exact' })
    .limit(2500);
  if (buyerScope) ordersCountQuery = ordersCountQuery.in('buyer_name', buyerScope);
  if (filters.buyer) ordersCountQuery = ordersCountQuery.ilike('buyer_name', `%${filters.buyer}%`);

  let yarnQuery = client.from('yarn_allocations').select('balance').limit(2000);
  if (buyerScope) yarnQuery = yarnQuery.in('buyer', buyerScope);

  let greyQuery = client.from('grey_stock_summary').select('stock_qty').limit(2000);
  if (unitScope) greyQuery = greyQuery.in('owner_unit', unitScope);
  if (buyerScope) greyQuery = greyQuery.in('buyer_name', buyerScope);

  let yarnStockQuery = client.from('grey_yarn_stock').select('total_stock_qty').limit(2000);
  if (buyerScope) yarnStockQuery = yarnStockQuery.in('buyer_name', buyerScope);

  const [ledgerRes, unitMasterRes, buyersRes, planRes, ordersRes, yarnRes, greyRes, yarnStockRes] =
    await Promise.all([
      ledgerQuery,
      client
        .from('factory_units')
        .select('unit_name, total_machine, production_capacity, avg_prod_per_machine, target_efficiency, display_order')
        .order('display_order', { ascending: true }),
      client.from('buyers').select('buyer_name').order('buyer_name', { ascending: true }).limit(100),
      planQuery,
      ordersCountQuery,
      yarnQuery,
      greyQuery,
      yarnStockQuery,
    ]);

  if (ledgerRes.error) {
    throw new Error(`Production ledger query failed: ${ledgerRes.error.message}`);
  }

  const rawRows = (ledgerRes.data ?? []) as CanonicalLedgerRow[];
  const unitMasterRows = (unitMasterRes.data ?? []) as CanonicalUnitMasterRow[];

  const engine = runCanonicalDashboardEngine({
    rawRows,
    unitMasterRows,
    filters,
    allowedUnitsCanon,
  });

  // Map canonical series to existing UI shapes (keeping backwards compatibility)
  const byUnit: UnitCardMetric[] = engine.cardSeries.map((c) => ({
    unit: engine.cardMode === 'trend_7d' ? c.label : c.unit,
    isSubContact: c.isSubContact,
    totalProductionKg: c.totalProdKg,
    targetKg: c.targetBulkKg,
    achievementPct: c.achievementPct,
    runningMachines: c.runningMachines,
    idleMachines: c.idleMachines,
    totalMachines: c.totalMachines,
    efficiencyPct: c.efficiencyPct,
    avgKgPerMachine: c.proPerMc,
    rejectKg: c.rejectKg,
    rejectPct: c.rejectPct,
    holdKg: c.holdKg,
    jhuteKg: c.jhuteKg,
    rowCount: c.rowCount,
    lastDate: c.lastDate,
  }));

  const unitSummarySeries: UnitSummaryMetric[] = engine.cardSeries.map((c) => ({
    unit: c.key,
    label: c.label,
    isSubContact: c.isSubContact,
    targetBulkKg: c.targetBulkKg,
    bulkProdKg: c.bulkProdKg,
    sampleProdKg: c.sampleProdKg,
    totalProdKg: c.totalProdKg,
    efficiencyPct: c.efficiencyPct,
    capacityKg: c.capacityKg,
    capacityUtilizationPct: c.capacityUtilizationPct,
    holdKg: c.holdKg,
    holdPct: c.holdPct,
    rejectKg: c.rejectKg,
    rejectPct: c.rejectPct,
    jhuteKg: c.jhuteKg,
    jhutePct: c.jhutePct,
    absent: c.absent,
    totalOperators: c.totalOperators,
    absentPct: c.absentPct,
    hasRow: c.hasRow,
  }));

  // Secondary Element charts: In-House unit series in Scenario A, or last 7 dates in Scenario B
  const secondaryUnits: SecondaryElementUnitMetric[] = engine.cardSeries
    .filter((c) => engine.cardMode === 'trend_7d' || !c.isSubContact)
    .map((c) => ({
      unit: c.key,
      label: c.label,
      needleBroken: c.needleBroken,
      needleSetChange: c.needleSetChange,
      kgPerNeedle: c.kgPerNeedle,
      sinkerBroken: c.sinkerBroken,
      sinkerSetChange: c.sinkerSetChange,
      kgPerSinker: c.kgPerSinker,
      oilLtr: c.oilLtr,
      kgPerLtr: c.kgPerLtr,
      beltBroken: c.beltBroken,
      kgPerBelt: c.kgPerBelt,
    }));

  const buyerMap = new Map<string, number>();
  let buyerSum = 0;
  for (const row of (planRes.data ?? []) as PlanRow[]) {
    const b = String(row.buyer ?? 'Unassigned').trim() || 'Unassigned';
    const val = num(row.knit_pro) || num(row.target);
    buyerMap.set(b, (buyerMap.get(b) ?? 0) + val);
    buyerSum += val;
  }

  const buyerOptions = ((buyersRes.data ?? []) as Array<{ buyer_name?: string | null }>)
    .map((b) => String(b.buyer_name ?? '').trim())
    .filter(Boolean)
    .filter((b) => !buyerScope || buyerScope.includes(b));

  const secondaryElements = engine.dailyTrend
    .slice()
    .reverse()
    .slice(0, 12)
    .map((t) => ({
      date: t.date,
      unit: engine.isSpecificUnit ? engine.appliedUnit : 'ALL',
      qtyKg: t.qtyKg,
      targetKg: t.targetKg,
      achievementPct: t.achievementPct,
    }));

  const totalLossKg = engine.qualityRejectKg + engine.qualityHoldKg + engine.qualityJhuteKg;
  const goodKg = Math.max(0, engine.combinedTotalProdKg - totalLossKg);

  return {
    configured: true,
    generatedAt: new Date().toISOString(),
    source: 'projected_aggregate',
    cardMode: engine.cardMode,
    filters: {
      dateMode: engine.resolvedDate.dateMode,
      singleDate: engine.resolvedDate.singleDate,
      dateFrom: engine.resolvedDate.dateFrom,
      dateTo: engine.resolvedDate.dateTo,
      month: engine.resolvedDate.month,
      year: engine.resolvedDate.year,
      effectiveDays: engine.resolvedDate.effectiveDays,
      dateLabel: engine.resolvedDate.label,
      unit: engine.appliedUnit === 'all' ? null : engine.appliedUnit,
      buyer: filters.buyer ?? null,
    },
    filterOptions: {
      units: engine.availableUnits,
      buyers: buyerOptions,
      months: engine.availableMonths,
      years: engine.availableYears,
      minDate: engine.minDate,
      maxDate: engine.maxDate,
    },
    primary: {
      totalProductionKg: engine.combinedTotalProdKg,
      totalTargetKg: engine.totalTargetKg,
      achievementPct: engine.achievementPct,
      varianceKg: engine.combinedTotalProdKg - engine.totalTargetKg,
      runningMachines: engine.avgRunningActiveMc,
      idleMachines: engine.idleMc,
      totalMachines: engine.totalMachines,
      efficiencyPct: engine.efficiencyPct,
      rejectKg: engine.qualityRejectKg,
      rejectPct: engine.rejectPct,
      holdKg: engine.qualityHoldKg,
      jhuteKg: engine.qualityJhuteKg,
      jhutePct: engine.jhutePct,
      proPerMc: engine.proPerMc,
      activeOrders: ordersRes.count ?? (ordersRes.data?.length ?? 0),
      greyRequiredKg: sumField(ordersRes.data, 'grey_qty'),
      openYarnBalanceKg: sumField(yarnRes.data, 'balance'),
      greyStockClosingKg: sumField(greyRes.data, 'stock_qty'),
      yarnStockClosingKg: sumField(yarnStockRes.data, 'total_stock_qty'),
    },
    summaryTrio: {
      inHouseKg: engine.inHouseTotalProdKg,
      inHouseTargetKg: engine.inHouseTargetKg,
      inHousePct:
        engine.inHouseTargetKg > 0
          ? Math.round((engine.inHouseTotalProdKg / engine.inHouseTargetKg) * 1000) / 10
          : 0,
      subContactKg: engine.subContactTotalProdKg,
      subContactTargetKg: engine.subContactTargetKg,
      subContactPct:
        engine.subContactTargetKg > 0
          ? Math.round((engine.subContactTotalProdKg / engine.subContactTargetKg) * 1000) / 10
          : 0,
      combinedKg: engine.combinedTotalProdKg,
      combinedTargetKg: engine.totalTargetKg,
      combinedPct: engine.achievementPct,
    },
    machines: {
      running: engine.avgRunningActiveMc,
      idle: engine.idleMc,
      maintenance: engine.maintenanceMc,
      total: engine.totalMachines,
      utilizationPct: engine.machineUtilizationPct,
      idleMcPct: engine.idleMcPct,
    },
    losses: {
      idleProductionLossKg: engine.idleProductionLossKg,
      efficiencyLossKg: engine.efficiencyLossKg,
      sampleLossKg: engine.sampleLossKg,
    },
    quality: {
      goodKg,
      rejectKg: engine.qualityRejectKg,
      holdKg: engine.qualityHoldKg,
      jhuteKg: engine.qualityJhuteKg,
      lossPct: engine.cumulativeScrapPct,
      rejectPct: engine.rejectPct,
      holdPct: engine.holdPct,
      jhutePct: engine.jhutePct,
    },
    attendance: {
      totalOperators: engine.totalOperators,
      present: Math.max(0, engine.totalOperators - engine.totalAbsent),
      absent: engine.totalAbsent,
      absentPct: engine.absentPct,
      hasData: engine.hasAttendance,
    },
    eslExt2: {
      ...emptyEsl,
      activeProductionKg: engine.eslActiveProductionKg,
      excludedPreLaunchRows: engine.excludedPreLaunchRows,
      utilizationPct:
        Math.round(
          (engine.eslActiveProductionKg /
            (ESL_EXT_2_SPEC.dailyCapacityKg * Math.max(1, engine.eslActiveDays))) *
            1000
        ) / 10,
      aliasesMatched: engine.eslAliasesMatched,
    },
    byUnit,
    unitSummarySeries,
    byBuyer: Array.from(buyerMap.entries())
      .map(([buyer, qtyKg]) => ({
        buyer,
        qtyKg,
        sharePct: buyerSum > 0 ? (qtyKg / buyerSum) * 100 : 0,
      }))
      .sort((a, b) => b.qtyKg - a.qtyKg)
      .slice(0, 8),
    dailyTrend: engine.dailyTrend,
    secondaryElements,
    activeCards: {
      targetBulkKg: engine.totalTargetBulkKg,
      inHouseTargetBulkKg: engine.inHouseTargetBulkKg,
      subContactTargetBulkKg: engine.subContactTargetBulkKg,
      bulkProdKg: engine.totalBulkProdKg,
      inHouseBulkProdKg: engine.inHouseBulkProdKg,
      subContactBulkProdKg: engine.subContactBulkProdKg,
      sampleProdKg: engine.totalSampleProdKg,
      inHouseSampleProdKg: engine.inHouseSampleProdKg,
      subContactSampleProdKg: engine.subContactSampleProdKg,
      remainingKg: engine.balanceKg,
      effTargetPct: engine.effTargetPct,
      effVariancePct: engine.effVariancePct,
      capacityKg: engine.periodPlannedCapacityKg,
      capacityUtilizationPct: engine.capacityUtilizationPct,
      runningBulkMc: engine.avgRunningBulkMc,
      runningSampleMc: engine.avgRunningSampleMc,
      qualityPassRatePct: engine.qualityPassRatePct,
      holdPct: engine.holdPct,
      jhutePct: engine.jhutePct,
      ledgerRowCount: engine.filteredRowCount,
      floorUpdate: {
        updatedCount: engine.updatedUnitCount,
        totalUnits: engine.trackedUnits.length,
        pendingUnits: engine.pendingUnits,
        referenceDate: engine.resolvedDate.targetAnchorDate,
      },
    },
    secondaryConsumption: {
      units: secondaryUnits,
      totals: engine.secondaryTotals,
      spareParts: engine.spareParts,
    },
    subContactLogistics: engine.subContactLogistics,
  };
}

export async function buildOtdSummary(
  user: SessionUser,
  groupBy: 'team_leader' | 'buyer' | 'order',
  buyerFilter?: string
): Promise<OtdSummaryPayload> {
  const client = supabaseManager.getClient();
  if (!client) {
    return {
      groupBy,
      generatedAt: new Date().toISOString(),
      summary: {
        totalOrders: 0,
        totalTargetKg: 0,
        totalProducedKg: 0,
        avgStartOtdPct: 0,
        avgEndOtdPct: 0,
        overdueOrders: 0,
      },
      rows: [],
    };
  }

  const buyerScope = user.role === 'admin' ? null : expandBuyerScope(user.assignedBuyers);
  let query = client
    .from('order_plans')
    .select('ewo, buyer, color, knit_start, knit_end, target, knit_pro, knit_bal, knit_start_otd, knit_end_otd, knit_team_leaders, plan_month')
    .limit(1600);
  if (buyerScope) query = query.in('buyer', buyerScope);
  if (buyerFilter) query = query.ilike('buyer', `%${buyerFilter}%`);

  const { data } = await query;
  const rows = (data ?? []) as PlanRow[];

  const map = new Map<
    string,
    {
      label: string;
      subLabel?: string;
      count: number;
      target: number;
      produced: number;
      balance: number;
      startOk: number;
      endOk: number;
      overdue: number;
    }
  >();

  let totalTarget = 0;
  let totalProduced = 0;
  let totalStartOk = 0;
  let totalEndOk = 0;
  let totalOverdue = 0;

  const isOnTime = (v: string | null | undefined) => {
    const s = String(v ?? '').trim().toLowerCase();
    return s.includes('on time') || s.includes('ontime') || s === 'ok' || s === 'yes' || s === 'achieved' || s === 'early';
  };
  const isOverdue = (v: string | null | undefined, bal: number) => {
    const s = String(v ?? '').trim().toLowerCase();
    return bal > 0 && (s.includes('delay') || s.includes('late') || s.includes('overdue') || s.includes('fail'));
  };

  for (const r of rows) {
    const target = num(r.target);
    const produced = num(r.knit_pro);
    const balance = num(r.knit_bal) || Math.max(0, target - produced);
    const startOk = isOnTime(r.knit_start_otd);
    const endOk = isOnTime(r.knit_end_otd);
    const overdue = isOverdue(r.knit_end_otd, balance);

    totalTarget += target;
    totalProduced += produced;
    if (startOk) totalStartOk += 1;
    if (endOk) totalEndOk += 1;
    if (overdue) totalOverdue += 1;

    const key =
      groupBy === 'team_leader'
        ? String(r.knit_team_leaders ?? 'Unassigned').trim() || 'Unassigned'
        : groupBy === 'buyer'
        ? String(r.buyer ?? 'Unassigned').trim() || 'Unassigned'
        : String(r.ewo ?? 'Unknown').trim() || 'Unknown';

    const cur = map.get(key) ?? {
      label: key,
      subLabel:
        groupBy === 'order'
          ? [r.buyer, r.color, r.knit_end].filter(Boolean).join(' · ')
          : undefined,
      count: 0,
      target: 0,
      produced: 0,
      balance: 0,
      startOk: 0,
      endOk: 0,
      overdue: 0,
    };
    cur.count += 1;
    cur.target += target;
    cur.produced += produced;
    cur.balance += balance;
    if (startOk) cur.startOk += 1;
    if (endOk) cur.endOk += 1;
    if (overdue) cur.overdue += 1;
    map.set(key, cur);
  }

  const outRows: OtdGroupRow[] = Array.from(map.entries())
    .map(([key, v]) => ({
      key,
      label: v.label,
      subLabel: v.subLabel,
      totalOrders: v.count,
      targetKg: v.target,
      producedKg: v.produced,
      balanceKg: v.balance,
      startOnTimeCount: v.startOk,
      endOnTimeCount: v.endOk,
      overdueCount: v.overdue,
      startOtdPct: v.count > 0 ? (v.startOk / v.count) * 100 : 0,
      endOtdPct: v.count > 0 ? (v.endOk / v.count) * 100 : 0,
      completionPct: v.target > 0 ? (v.produced / v.target) * 100 : 0,
    }))
    .sort((a, b) => b.targetKg - a.targetKg)
    .slice(0, groupBy === 'order' ? 200 : 60);

  return {
    groupBy,
    generatedAt: new Date().toISOString(),
    summary: {
      totalOrders: rows.length,
      totalTargetKg: totalTarget,
      totalProducedKg: totalProduced,
      avgStartOtdPct: rows.length > 0 ? (totalStartOk / rows.length) * 100 : 0,
      avgEndOtdPct: rows.length > 0 ? (totalEndOk / rows.length) * 100 : 0,
      overdueOrders: totalOverdue,
    },
    rows: outRows,
  };
}

function sumField(rows: unknown[] | null | undefined, field: string): number {
  if (!Array.isArray(rows)) return 0;
  let total = 0;
  for (const r of rows) {
    total += num((r as Record<string, unknown>)[field]);
  }
  return total;
}
