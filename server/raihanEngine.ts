import {
  ESL_EXT_2_SPEC,
  canonicalizeUnitCode,
  formatKg,
  formatPct,
} from '../shared/constants.ts';
import type { KpiSummaryPayload, RaihanInsightResponse, SessionUser } from '../shared/types.ts';
import { buildDashboardV2 } from './dashboardService.ts';

export async function buildKpiSummary(user: SessionUser): Promise<KpiSummaryPayload> {
  const dash = await buildDashboardV2(user, { dateMode: 'default' });
  return {
    configured: dash.configured,
    generatedAt: dash.generatedAt,
    source: dash.source,
    totalProductionKg: dash.primary.totalProductionKg,
    totalTargetKg: dash.primary.totalTargetKg,
    utilizationPct: dash.primary.achievementPct,
    activeOrders: dash.primary.activeOrders,
    openYarnBalanceKg: dash.primary.openYarnBalanceKg,
    greyStockClosingKg: dash.primary.greyStockClosingKg,
    yarnStockClosingKg: dash.primary.yarnStockClosingKg,
    eslExt2: dash.eslExt2,
    byFloor: dash.byUnit.map((u) => ({
      floor: u.unit,
      qtyKg: u.totalProductionKg,
      targetKg: u.targetKg,
      utilizationPct: u.achievementPct,
      rowCount: u.rowCount,
    })),
    byBuyer: dash.byBuyer,
    dailyTrend: dash.dailyTrend.slice(-14).map((t) => ({
      date: t.date,
      qtyKg: t.qtyKg,
      targetKg: t.targetKg,
    })),
  };
}

export async function runRaihanQuery(
  user: SessionUser,
  question: string,
  opts?: { dateFrom?: string; dateTo?: string; floor?: string }
): Promise<RaihanInsightResponse> {
  const kpi = await buildKpiSummary(user);
  const q = question.toLowerCase();

  let filteredFloors = kpi.byFloor;
  if (opts?.floor) {
    const canon = canonicalizeUnitCode(opts.floor);
    filteredFloors = kpi.byFloor.filter((f) => canonicalizeUnitCode(f.floor) === canon);
  }

  const floorBreakdown = filteredFloors.map((f) => ({
    floor: f.floor,
    qtyKg: f.qtyKg,
    targetKg: f.targetKg,
    utilizationPct: f.utilizationPct,
    status: (f.utilizationPct >= 92
      ? 'On Track'
      : f.utilizationPct >= 78
      ? 'Watch'
      : 'Below Target') as 'On Track' | 'Watch' | 'Below Target',
  }));

  const topFloor = floorBreakdown[0];
  const lowestFloor =
    floorBreakdown.length > 1
      ? [...floorBreakdown].sort((a, b) => a.utilizationPct - b.utilizationPct)[0]
      : undefined;

  const findings: string[] = [];
  if (kpi.source === 'unconfigured') {
    findings.push('Connect your existing Supabase credentials in server Secrets to unlock live Raihan calculations.');
  } else {
    findings.push(
      `ESL-EXT-2 benchmark enforced at ${ESL_EXT_2_SPEC.machines} machines, ${formatKg(ESL_EXT_2_SPEC.dailyCapacityKg)} Kg/day capacity, and ${ESL_EXT_2_SPEC.avgKgPerMachine} Kg/MC average.`
    );
    if (kpi.eslExt2.excludedPreLaunchRows > 0) {
      findings.push(
        `Excluded ${kpi.eslExt2.excludedPreLaunchRows} pre-launch records dated before ${ESL_EXT_2_SPEC.launchCutoffDate} for ESL-EXT-2.`
      );
    }
    if (topFloor) {
      findings.push(
        `Highest output unit is ${topFloor.floor} with ${formatKg(topFloor.qtyKg)} Kg (${formatPct(topFloor.utilizationPct)} of target).`
      );
    }
    if (lowestFloor && lowestFloor.floor !== topFloor?.floor) {
      findings.push(
        `Lowest utilization unit is ${lowestFloor.floor} at ${formatPct(lowestFloor.utilizationPct)} (${formatKg(lowestFloor.qtyKg)} / ${formatKg(lowestFloor.targetKg)} Kg).`
      );
    }
    if (kpi.byBuyer[0]) {
      findings.push(
        `Top buyer concentration: ${kpi.byBuyer[0].buyer} accounts for ${formatPct(kpi.byBuyer[0].sharePct)} of tracked order plan volume.`
      );
    }
  }

  let headline = 'Production & Capacity Diagnostics';
  if (q.includes('esl') || q.includes('ext')) {
    headline = 'ESL-EXT-2 Capacity & Launch Cutoff Check';
  } else if (q.includes('buyer')) {
    headline = 'Buyer Volume & Allocation Concentration';
  } else if (q.includes('yarn') || q.includes('stock')) {
    headline = 'Yarn Allocation & Grey Stock Balance';
  } else if (q.includes('low') || q.includes('shortfall') || q.includes('lag')) {
    headline = 'Floor Shortfall & Utilization Review';
  }

  const summary =
    kpi.source === 'unconfigured'
      ? 'Raihan analytics runs strictly on the server with zero client-side data files. Configure Supabase credentials to analyze your existing production ledger.'
      : `Across active scoped records, total production is ${formatKg(kpi.totalProductionKg)} Kg against a target of ${formatKg(kpi.totalTargetKg)} Kg (${formatPct(kpi.utilizationPct)} utilization). ESL-EXT-2 rules alias legacy ESL-EXT-1 entries and apply the ${ESL_EXT_2_SPEC.launchCutoffDate} launch cutoff.`;

  return {
    query: question,
    generatedAt: new Date().toISOString(),
    headline,
    summary,
    metrics: [
      { label: 'Total Output', value: `${formatKg(kpi.totalProductionKg)} Kg` },
      { label: 'Utilization', value: formatPct(kpi.utilizationPct) },
      { label: 'ESL-EXT-2 Output', value: `${formatKg(kpi.eslExt2.activeProductionKg)} Kg`, context: '18 MCs · 4,200 Kg/d cap' },
      { label: 'Open Yarn Balance', value: `${formatKg(kpi.openYarnBalanceKg)} Kg` },
    ],
    findings,
    floorBreakdown,
    eslExt2Compliance: {
      launchCutoffDate: ESL_EXT_2_SPEC.launchCutoffDate || '2026-11-01',
      machines: ESL_EXT_2_SPEC.machines,
      dailyCapacityKg: ESL_EXT_2_SPEC.dailyCapacityKg,
      avgKgPerMachine: ESL_EXT_2_SPEC.avgKgPerMachine,
      excludedPreLaunchRows: kpi.eslExt2.excludedPreLaunchRows,
      legacyAliasCount: kpi.eslExt2.aliasesMatched.filter((a) => a !== 'ESL-EXT-2').length,
    },
  };
}

function sumField(rows: unknown[] | null | undefined, field: string): number {
  if (!Array.isArray(rows)) return 0;
  let total = 0;
  for (const r of rows) {
    const val = Number((r as Record<string, unknown>)[field] ?? 0);
    if (Number.isFinite(val)) total += val;
  }
  return total;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyIn(query: any, col: string, values: string[] | null): any {
  if (values && values.length > 0) {
    return query.in(col, values);
  }
  return query;
}
