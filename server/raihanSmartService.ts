/**
 * Epyllion Knitex Ltd. — Raihan Deterministic Live-Data Service (V2)
 *
 * Executes RBAC-scoped queries strictly server-side against the Internal ERP Database.
 * Every text reply is passed through sanitizeRaihanOutput() so zero database vendor
 * names, external URLs, env vars, credentials, or hashes ever reach the client.
 */

import type { GreyYarnItem, GreyYarnOrderGroup } from '../shared/inventoryEngine.ts';
import {
  buildOrderPlanIndex,
  normalizeKnittingItem,
  type KnittingStatusItem,
  type KnittingStatusOrder,
  type OrderPlanLookupRow,
  type OtdState,
} from '../shared/knittingStatusEngine.ts';
import {
  RAIHAN_CANONICAL_UNITS,
  RAIHAN_ESL_EXT_2_LAUNCH_DATE,
  buildAllocatedYarnTableMarkdown,
  buildCompletionForecast,
  buildGreyFabricStockTableMarkdown,
  buildGreyYarnStockTableMarkdown,
  buildMissingUpdatesMarkdown,
  buildMonthlyUnitSummaryMarkdown,
  buildProductionDataTableMarkdown,
  calcGreyFabricStockFallback,
  calcGreyYarnRowFallbacks,
  calcYarnAllocationBalance,
  classifyRaihanIntent,
  extractColorFilter,
  formatErpDateBst,
  formatNum1,
  formatNum2,
  formatWholeKg,
  getBstTodayIso,
  getCanonicalMachineCount,
  getRaihanUnitSpec,
  isSubContactCanonical,
  isUnitPreLaunchDate,
  normalizeRaihanUnitName,
  resolveKnittingCondition,
  resolvePmcOrderStatus,
  sanitizeRaihanOutput,
  shiftIsoDays,
  toIsoDateBst,
  type RaihanAllocatedYarnRow,
  type RaihanGreyFabricStockRow,
  type RaihanGreyYarnStockRow,
  type RaihanMissingUpdateRow,
  type RaihanMonthlyUnitRow,
  type RaihanProductionLineRow,
  type RaihanSmartResponsePayload,
} from '../shared/raihanSmartEngine.ts';
import type { ErpTableName } from '../shared/constants.ts';
import type { SessionUser } from '../shared/types.ts';
import { expandBuyerScope, expandUnitScope, hasTabAccess } from './authMiddleware.ts';
import { supabaseManager } from './supabaseManager.ts';

type RawRow = Record<string, unknown>;

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function str(v: unknown, fallback = '—'): string {
  const s = String(v ?? '').trim();
  return s || fallback;
}

function cleanFilter(raw: string): string {
  return raw.replace(/[%,()*]/g, '').trim();
}

function normalizeOtd(raw: unknown): OtdState {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('fail') || s.includes('late') || s.includes('delay') || s.includes('miss')) return 'Failed';
  if (s.includes('pass') || s.includes('on time') || s.includes('ontime') || s.includes('ok')) return 'Passed';
  return 'Pending';
}

function emptyPayload(partial: Partial<RaihanSmartResponsePayload> & { handled: boolean; reply: string }): RaihanSmartResponsePayload {
  return {
    orderData: null,
    yarnAllocations: [],
    greyStockItems: [],
    greyYarnStockItems: [],
    greyYarnOrderGroup: null,
    viewMode: 'all',
    filterColor: null,
    activeOrderNo: null,
    sources: [],
    followUps: [],
    reportData: null,
    modelTier: 'deterministic',
    ...partial,
    reply: sanitizeRaihanOutput(partial.reply),
  };
}

async function selectSafe(
  table: ErpTableName,
  preferredCols: readonly string[],
  buildQuery: (selectList: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>
): Promise<RawRow[]> {
  const cols = await supabaseManager.discoverExistingColumns(table, preferredCols);
  if (cols.length === 0) return [];
  const res = await buildQuery(cols.join(', '));
  if (res.error) return [];
  return (Array.isArray(res.data) ? res.data : []) as RawRow[];
}

function getAllowedCanonicalUnits(user: SessionUser): Set<string> | null {
  const scope = expandUnitScope(user.assignedUnits);
  if (!scope) return null;
  return new Set(scope.map((u) => normalizeRaihanUnitName(u)));
}

function isUnitAllowed(user: SessionUser, rawUnit: string): boolean {
  const allowed = getAllowedCanonicalUnits(user);
  if (!allowed) return true;
  return allowed.has(normalizeRaihanUnitName(rawUnit));
}

function buildContextSummaryForLlm(
  user: SessionUser,
  ledgerSummary: {
    latestDate: string;
    totalProdKg: number;
    totalTargetKg: number;
    unitCount: number;
    units: Array<{ unit: string; prodKg: number; targetKg: number; effPct: number }>;
  } | null
): string {
  const lines: string[] = [
    `Active User Role: ${user.role}`,
    `Permitted Units: ${user.assignedUnits.length ? user.assignedUnits.map(normalizeRaihanUnitName).join(', ') : 'All Factory Units'}`,
    `Permitted Buyers: ${user.assignedBuyers.length ? user.assignedBuyers.join(', ') : 'All Buyers'}`,
    'Canonical Factory Rules:',
    ...RAIHAN_CANONICAL_UNITS.map(
      (u) =>
        `- ${u.code} (${u.type}): ${u.totalMachines} MCs${u.targetCapacityKgDay ? `, ${formatWholeKg(u.targetCapacityKgDay)} kg/day target, ${u.avgMcKg} kg/MC avg` : ''}${u.launchDate ? `, official launch date ${u.launchDate}` : ''}`
    ),
  ];
  if (ledgerSummary) {
    lines.push(
      `Latest Verified Production Snapshot (as of ${formatErpDateBst(ledgerSummary.latestDate)}):`,
      `- Total Output: ${formatWholeKg(ledgerSummary.totalProdKg)} kg vs Target ${formatWholeKg(ledgerSummary.totalTargetKg)} kg`,
      `- Units covered: ${ledgerSummary.unitCount}`,
      ...ledgerSummary.units.slice(0, 8).map(
        (u) => `  * ${u.unit}: ${formatWholeKg(u.prodKg)} kg / ${formatWholeKg(u.targetKg)} kg (${formatNum1(u.effPct)}%)`
      )
    );
  }
  return sanitizeRaihanOutput(lines.join('\n'));
}

// ============================================================================
// PRODUCTION LEDGER HANDLERS
// ============================================================================

async function fetchScopedLedgerRows(user: SessionUser, limitRows = 3000): Promise<RawRow[]> {
  const client = supabaseManager.getClient();
  if (!client) return [];
  const preferred = [
    'date',
    'unit',
    'floor',
    'target',
    'shift_a',
    'shift_b',
    'shift_c',
    'total_production',
    'bulk_prod',
    'sample_prod',
    'running_machine',
    'running_bulk',
    'running_sample',
    'idle_mc',
    'total_machines',
    'efficiency',
    'pro_per_mc',
    'reject',
    'hold',
    'jhute_cutpcs',
    'needle_broken',
    'sinker_broken',
    'oil_consumption',
    'belt_broken',
    'other_spare_parts_name',
    'other_spare_parts_qty',
  ];

  const rows = await selectSafe('production_ledger', preferred, (sel) =>
    client.from('production_ledger').select(sel).order('date', { ascending: false }).limit(limitRows)
  );

  const allowedUnits = getAllowedCanonicalUnits(user);
  return rows.filter((r) => {
    const rawUnit = String(r.floor ?? r.unit ?? '').trim();
    if (!rawUnit) return false;
    const canon = normalizeRaihanUnitName(rawUnit);
    if (canon === 'UNASSIGNED') return false;
    if (allowedUnits && !allowedUnits.has(canon)) return false;
    return true;
  });
}

async function handleMissingUpdates(
  user: SessionUser,
  daysBack: number,
  requestedUnit: string | null
): Promise<RaihanSmartResponsePayload> {
  if (!hasTabAccess(user, 'production_ledger') && !hasTabAccess(user, 'dashboard')) {
    return emptyPayload({
      handled: true,
      reply: "Hey there! Raihan here! You don't currently have access to the Production Ledger module.",
      sources: ['Access Policy'],
      reportKind: 'missing_updates',
    });
  }

  if (requestedUnit && !isUnitAllowed(user, requestedUnit)) {
    return emptyPayload({
      handled: true,
      reply: `Hey there! Raihan here! Unit **${requestedUnit}** is outside your assigned factory unit permissions.`,
      sources: ['Access Policy'],
      reportKind: 'missing_updates',
    });
  }

  const client = supabaseManager.getClient();
  if (!client) {
    return emptyPayload({
      handled: true,
      reply: 'The Internal ERP Database is currently unreachable. Please check Database Status.',
      sources: ['Factory Database'],
      reportKind: 'missing_updates',
    });
  }

  const [ledgerRows, unitMasterRows] = await Promise.all([
    fetchScopedLedgerRows(user, 3500),
    selectSafe('factory_units', ['unit_name'], (sel) => client.from('factory_units').select(sel)),
  ]);

  if (ledgerRows.length === 0) {
    return emptyPayload({
      handled: true,
      reply: "Looks like there isn't any data for that in your assigned units.",
      sources: ['Production Ledger'],
      reportKind: 'missing_updates',
    });
  }

  const datesSorted = Array.from(
    new Set(ledgerRows.map((r) => toIsoDateBst(r.date)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
  ).sort();

  const latestDate = datesSorted[datesSorted.length - 1];
  const windowStart = shiftIsoDays(latestDate, -(daysBack - 1));
  const expectedDates: string[] = [];
  for (let i = 0; i < daysBack; i++) {
    expectedDates.push(shiftIsoDays(windowStart, i));
  }

  const seenByUnit = new Map<string, Set<string>>();
  for (const r of ledgerRows) {
    const dt = toIsoDateBst(r.date);
    if (!dt) continue;
    const canon = normalizeRaihanUnitName(String(r.floor ?? r.unit ?? ''));
    const set = seenByUnit.get(canon) ?? new Set<string>();
    set.add(dt);
    seenByUnit.set(canon, set);
  }

  const unitSet = new Set<string>();
  const allowedUnits = getAllowedCanonicalUnits(user);
  for (const u of unitMasterRows) {
    const canon = normalizeRaihanUnitName(String(u.unit_name ?? ''));
    if (canon && canon !== 'UNASSIGNED' && (!allowedUnits || allowedUnits.has(canon))) {
      unitSet.add(canon);
    }
  }
  for (const k of seenByUnit.keys()) unitSet.add(k);

  let units = Array.from(unitSet).sort();
  if (requestedUnit) {
    units = units.filter((u) => u === requestedUnit);
  }

  let hasEslExt2Note = false;
  const rows: RaihanMissingUpdateRow[] = units.map((u) => {
    const present = seenByUnit.get(u) ?? new Set<string>();
    const isEsl2 = u === 'ESL-EXT-2';
    if (isEsl2 && windowStart < RAIHAN_ESL_EXT_2_LAUNCH_DATE) {
      hasEslExt2Note = true;
    }

    if (isEsl2 && latestDate < RAIHAN_ESL_EXT_2_LAUNCH_DATE) {
      return {
        unit: u,
        missingDates: [],
        missingDays: 0,
        note: `Not started in range (official launch: ${formatErpDateBst(RAIHAN_ESL_EXT_2_LAUNCH_DATE)})`,
      };
    }

    const missingDates = expectedDates.filter((d) => {
      if (isUnitPreLaunchDate(u, d)) return false;
      return !present.has(d);
    });

    return {
      unit: u,
      missingDates,
      missingDays: missingDates.length,
    };
  });

  const rangeLabel = `${formatErpDateBst(windowStart)} to ${formatErpDateBst(latestDate)} (${daysBack} days)`;
  const preLaunchNote = hasEslExt2Note
    ? `**ESL-EXT-2** (formerly ESL-EXT-1) officially launched on **${formatErpDateBst(RAIHAN_ESL_EXT_2_LAUNCH_DATE)}**; earlier dates are excluded from missing-update counts.`
    : undefined;

  const reply = buildMissingUpdatesMarkdown(rangeLabel, rows, preLaunchNote);

  return emptyPayload({
    handled: true,
    reply,
    sources: ['Production Ledger', 'Factory Units Master'],
    followUps: [
      'Monthly unit-by-unit production summary',
      'Today floor production report',
      '7-day trend & weighted momentum forecast',
    ],
    reportKind: 'missing_updates',
    reportTitle: `Missing Production Updates (${rangeLabel})`,
    reportData: { rangeLabel, rows, preLaunchNote },
  });
}

async function handleMonthlyUnitSummary(
  user: SessionUser,
  monthKey: string | null,
  requestedUnit: string | null
): Promise<RaihanSmartResponsePayload> {
  if (!hasTabAccess(user, 'production_ledger') && !hasTabAccess(user, 'dashboard')) {
    return emptyPayload({
      handled: true,
      reply: "Hey there! Raihan here! You don't currently have permission to view Production Ledger summaries.",
      sources: ['Access Policy'],
      reportKind: 'monthly_summary',
    });
  }

  if (requestedUnit && !isUnitAllowed(user, requestedUnit)) {
    return emptyPayload({
      handled: true,
      reply: `Hey there! Raihan here! Unit **${requestedUnit}** is outside your assigned factory unit scope.`,
      sources: ['Access Policy'],
      reportKind: 'monthly_summary',
    });
  }

  const allRows = await fetchScopedLedgerRows(user, 4000);
  if (allRows.length === 0) {
    return emptyPayload({
      handled: true,
      reply: "Looks like there isn't any data for that.",
      sources: ['Production Ledger'],
      reportKind: 'monthly_summary',
    });
  }

  const availableMonths = Array.from(
    new Set(allRows.map((r) => toIsoDateBst(r.date).slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))
  ).sort();
  const targetMonth = monthKey && availableMonths.includes(monthKey)
    ? monthKey
    : monthKey
    ? monthKey
    : availableMonths[availableMonths.length - 1];

  const scoped = allRows.filter((r) => {
    const dt = toIsoDateBst(r.date);
    if (!dt) return false;
    if (dt.slice(0, 7) !== targetMonth) return false;
    const canon = normalizeRaihanUnitName(String(r.floor ?? r.unit ?? ''));
    if (requestedUnit && canon !== requestedUnit) return false;
    return true;
  });

  if (scoped.length === 0) {
    const valid = availableMonths.slice(-6).join(', ');
    return emptyPayload({
      handled: true,
      reply: `Looks like there isn't any data for **${targetMonth}**${requestedUnit ? ` (${requestedUnit})` : ''}.${valid ? `\n\nAvailable months in Factory Database: **${valid}**` : ''}`,
      sources: ['Production Ledger'],
      reportKind: 'monthly_summary',
    });
  }

  const byUnit = new Map<
    string,
    { prod: number; tgt: number; sA: number; sB: number; sC: number; days: Set<string>; latestDate: string }
  >();

  for (const r of scoped) {
    const canon = normalizeRaihanUnitName(String(r.floor ?? r.unit ?? ''));
    const dt = toIsoDateBst(r.date);
    const cur = byUnit.get(canon) ?? {
      prod: 0,
      tgt: 0,
      sA: 0,
      sB: 0,
      sC: 0,
      days: new Set<string>(),
      latestDate: dt,
    };
    const rowProd = num(r.total_production) || num(r.shift_a) + num(r.shift_b) + num(r.shift_c);
    const spec = getRaihanUnitSpec(canon);
    const rowTgt = num(r.target) || (spec ? spec.targetCapacityKgDay : 0);

    cur.prod += rowProd;
    cur.tgt += rowTgt;
    cur.sA += num(r.shift_a);
    cur.sB += num(r.shift_b);
    cur.sC += num(r.shift_c);
    cur.days.add(dt);
    if (dt > cur.latestDate) cur.latestDate = dt;
    byUnit.set(canon, cur);
  }

  const summaryRows: RaihanMonthlyUnitRow[] = Array.from(byUnit.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([unit, stats]) => {
      const isSub = isSubContactCanonical(unit);
      const eff = stats.tgt > 0 ? (stats.prod / stats.tgt) * 100 : 0;
      const days = stats.days.size;
      const status = isSub
        ? 'Sub-Contact'
        : eff >= 90
        ? 'On Track'
        : eff >= 75
        ? 'Watch'
        : 'Below Target';
      return {
        unit,
        type: isSub ? 'Sub-Contact' : 'In-House',
        productionKg: stats.prod,
        targetKg: stats.tgt,
        efficiencyPct: eff,
        activeDays: days,
        avgPerDayKg: days > 0 ? stats.prod / days : 0,
        shiftA: stats.sA,
        shiftB: stats.sB,
        shiftC: stats.sC,
        status,
      };
    });

  const title = requestedUnit
    ? `Monthly Unit Summary — ${requestedUnit} (${targetMonth})`
    : `Monthly Unit-by-Unit Production Summary (${targetMonth})`;

  let reply = buildMonthlyUnitSummaryMarkdown(title, summaryRows);
  if (requestedUnit === 'ESL-EXT-2') {
    const spec = getRaihanUnitSpec('ESL-EXT-2')!;
    reply += `\n\n- **ESL-EXT-2 Spec**: ${spec.totalMachines} machines · ${formatWholeKg(spec.targetCapacityKgDay)} kg/day target · ${spec.avgMcKg} kg/MC avg · Launch date: ${formatErpDateBst(spec.launchDate)}.`;
  } else if (requestedUnit === 'EKL') {
    reply += `\n\n- **EKL** machine count is normalized at **29** machines.`;
  }

  return emptyPayload({
    handled: true,
    reply,
    sources: ['Production Ledger'],
    followUps: [
      'Missing production updates last 30 days',
      '7-day trend & weighted momentum forecast',
      'Quality & secondary elements report',
    ],
    reportKind: 'monthly_summary',
    reportTitle: title,
    reportData: { month: targetMonth, rows: summaryRows },
  });
}

async function handleDailyReport(
  user: SessionUser,
  specificDateIso: string | null,
  requestedUnit: string | null
): Promise<RaihanSmartResponsePayload> {
  if (!hasTabAccess(user, 'production_ledger') && !hasTabAccess(user, 'dashboard')) {
    return emptyPayload({
      handled: true,
      reply: "Hey there! Raihan here! You don't have permission to view daily floor production reports.",
      sources: ['Access Policy'],
      reportKind: 'daily_report',
    });
  }

  const allRows = await fetchScopedLedgerRows(user, 2500);
  if (allRows.length === 0) {
    return emptyPayload({
      handled: true,
      reply: "Looks like there isn't any data for that.",
      sources: ['Production Ledger'],
      reportKind: 'daily_report',
    });
  }

  const dates = Array.from(
    new Set(allRows.map((r) => toIsoDateBst(r.date)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
  ).sort();
  const targetDate = specificDateIso ?? dates[dates.length - 1];

  let dayRows = allRows.filter((r) => toIsoDateBst(r.date) === targetDate);
  let fallbackUsed = false;
  if (dayRows.length === 0 && specificDateIso) {
    const latest = dates[dates.length - 1];
    return emptyPayload({
      handled: true,
      reply: `Looks like there isn't any data for **${formatErpDateBst(specificDateIso)}**.\n\nLatest recorded production date in Factory Database: **${formatErpDateBst(latest)}**.`,
      sources: ['Production Ledger'],
      followUps: [`Floor report for ${latest}`, 'Missing production updates last 30 days'],
      reportKind: 'daily_report',
    });
  }
  if (dayRows.length === 0) {
    fallbackUsed = true;
    dayRows = allRows.filter((r) => toIsoDateBst(r.date) === dates[dates.length - 1]);
  }
  if (requestedUnit) {
    dayRows = dayRows.filter((r) => normalizeRaihanUnitName(String(r.floor ?? r.unit ?? '')) === requestedUnit);
  }

  if (dayRows.length === 0) {
    return emptyPayload({
      handled: true,
      reply: "Looks like there isn't any data for that.",
      sources: ['Production Ledger'],
      reportKind: 'daily_report',
    });
  }

  const lines: string[] = [
    `Hey there! Raihan here! Here is the **Daily Floor Report** for **${formatErpDateBst(targetDate)}**${fallbackUsed ? ' (latest available)' : ''}:`,
    '',
    '| Unit | Type | Production (kg) | Target (kg) | Efficiency | Running MCs | Idle MCs | Shifts (A/B/C) | Reject (kg) |',
    '|---|---|---:|---:|---:|---:|---:|---|---:|',
  ];

  let totProd = 0;
  let totTgt = 0;
  let totRun = 0;
  let totIdle = 0;
  let totRej = 0;

  const sorted = [...dayRows].sort((a, b) =>
    normalizeRaihanUnitName(String(a.floor ?? a.unit ?? '')).localeCompare(
      normalizeRaihanUnitName(String(b.floor ?? b.unit ?? ''))
    )
  );

  for (const r of sorted) {
    const unit = normalizeRaihanUnitName(String(r.floor ?? r.unit ?? ''));
    const prod = num(r.total_production) || num(r.shift_a) + num(r.shift_b) + num(r.shift_c);
    const spec = getRaihanUnitSpec(unit);
    const tgt = num(r.target) || (spec ? spec.targetCapacityKgDay : 0);
    const eff = tgt > 0 ? (prod / tgt) * 100 : 0;
    const totalMc = getCanonicalMachineCount(unit, num(r.total_machines));
    const runMc = num(r.running_machine) || num(r.running_bulk) + num(r.running_sample);
    const idleMc = num(r.idle_mc) || (totalMc > 0 ? Math.max(0, totalMc - runMc) : 0);
    const rej = num(r.reject);

    totProd += prod;
    totTgt += tgt;
    totRun += runMc;
    totIdle += idleMc;
    totRej += rej;

    lines.push(
      `| ${unit} | ${isSubContactCanonical(unit) ? 'Sub-Contact' : 'In-House'} | ${formatWholeKg(prod)} | ${formatWholeKg(tgt)} | ${formatNum1(eff)}% | ${Math.round(runMc)} | ${Math.round(idleMc)} | ${formatWholeKg(r.shift_a)} / ${formatWholeKg(r.shift_b)} / ${formatWholeKg(r.shift_c)} | ${formatWholeKg(rej)} |`
    );
  }

  lines.push(
    `| **Total** | **All** | **${formatWholeKg(totProd)}** | **${formatWholeKg(totTgt)}** | **${formatNum1(totTgt > 0 ? (totProd / totTgt) * 100 : 0)}%** | **${Math.round(totRun)}** | **${Math.round(totIdle)}** | — | **${formatWholeKg(totRej)}** |`
  );

  return emptyPayload({
    handled: true,
    reply: lines.join('\n'),
    sources: ['Production Ledger'],
    followUps: [
      '7-day trend & weighted momentum forecast',
      'Missing production updates last 30 days',
      'Quality & secondary elements report',
    ],
    reportKind: 'daily_report',
    reportTitle: `Daily Floor Report — ${formatErpDateBst(targetDate)}`,
  });
}

async function handleTrendForecast(user: SessionUser, requestedUnit: string | null): Promise<RaihanSmartResponsePayload> {
  if (!hasTabAccess(user, 'production_ledger') && !hasTabAccess(user, 'dashboard')) {
    return emptyPayload({
      handled: true,
      reply: "Hey there! Raihan here! You don't have permission to access Production Ledger trends.",
      sources: ['Access Policy'],
      reportKind: 'trend_forecast',
    });
  }

  const allRows = await fetchScopedLedgerRows(user, 3000);
  const filtered = requestedUnit
    ? allRows.filter((r) => normalizeRaihanUnitName(String(r.floor ?? r.unit ?? '')) === requestedUnit)
    : allRows;

  if (filtered.length === 0) {
    return emptyPayload({
      handled: true,
      reply: "Looks like there isn't any data for that.",
      sources: ['Production Ledger'],
      reportKind: 'trend_forecast',
    });
  }

  const byDate = new Map<string, { prod: number; tgt: number; runMc: number }>();
  for (const r of filtered) {
    const dt = toIsoDateBst(r.date);
    if (!dt) continue;
    const cur = byDate.get(dt) ?? { prod: 0, tgt: 0, runMc: 0 };
    const prod = num(r.total_production) || num(r.shift_a) + num(r.shift_b) + num(r.shift_c);
    cur.prod += prod;
    cur.tgt += num(r.target);
    cur.runMc += num(r.running_machine) || num(r.running_bulk) + num(r.running_sample);
    byDate.set(dt, cur);
  }

  const recent7 = Array.from(byDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-7);

  // Weighted momentum forecast: last 3 days weighted at 50%, earlier days weighted at 50%
  const last3 = recent7.slice(-3);
  const earlier = recent7.slice(0, -3);
  const avgLast3 = last3.reduce((s, [, v]) => s + v.prod, 0) / Math.max(1, last3.length);
  const avgEarlier = earlier.length
    ? earlier.reduce((s, [, v]) => s + v.prod, 0) / earlier.length
    : avgLast3;
  const weightedMomentumKg = avgLast3 * 0.5 + avgEarlier * 0.5;
  const latestRunMc = recent7[recent7.length - 1]?.[1].runMc ?? 0;

  const lines: string[] = [
    `Hey there! Raihan here! Here is the **7-Day Production Trend & Weighted Momentum Forecast**${requestedUnit ? ` (${requestedUnit})` : ''}:`,
    '',
    '| Date | Production (kg) | Target (kg) | Achievement | Running MCs |',
    '|---|---:|---:|---:|---:|',
  ];

  for (const [dt, v] of recent7) {
    const ach = v.tgt > 0 ? (v.prod / v.tgt) * 100 : 0;
    lines.push(
      `| ${formatErpDateBst(dt)} | ${formatWholeKg(v.prod)} | ${formatWholeKg(v.tgt)} | ${formatNum1(ach)}% | ${Math.round(v.runMc)} |`
    );
  }

  lines.push(
    '',
    '**Weighted Momentum Forecast (Last 3 Days = 50% Weight):**',
    `- **Last 3-Day Avg**: ${formatWholeKg(avgLast3)} kg/day`,
    `- **Prior 4-Day Avg**: ${formatWholeKg(avgEarlier)} kg/day`,
    `- **Next-Day Projected Output**: **${formatWholeKg(weightedMomentumKg)} kg**`,
    `- **7-Day Projected Run**: **${formatWholeKg(weightedMomentumKg * 7)} kg**`,
    `- **Real-Time Running Machines (Latest Day)**: **${Math.round(latestRunMc)} MCs**`
  );

  return emptyPayload({
    handled: true,
    reply: lines.join('\n'),
    sources: ['Production Ledger'],
    followUps: [
      'Monthly unit-by-unit production summary',
      'Quality & secondary elements report',
      'Missing production updates last 30 days',
    ],
    reportKind: 'trend_forecast',
    reportTitle: `7-Day Trend & Weighted Forecast${requestedUnit ? ` — ${requestedUnit}` : ''}`,
    reportData: { recent7, weightedMomentumKg, avgLast3, avgEarlier, latestRunMc },
  });
}

async function handleQualityElements(user: SessionUser, monthKey: string | null, requestedUnit: string | null): Promise<RaihanSmartResponsePayload> {
  if (!hasTabAccess(user, 'production_ledger') && !hasTabAccess(user, 'dashboard')) {
    return emptyPayload({
      handled: true,
      reply: "Hey there! Raihan here! You don't have permission to access quality & consumable reports.",
      sources: ['Access Policy'],
      reportKind: 'quality_elements',
    });
  }

  const allRows = await fetchScopedLedgerRows(user, 3500);
  if (allRows.length === 0) {
    return emptyPayload({
      handled: true,
      reply: "Looks like there isn't any data for that.",
      sources: ['Production Ledger'],
      reportKind: 'quality_elements',
    });
  }

  const months = Array.from(
    new Set(allRows.map((r) => toIsoDateBst(r.date).slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))
  ).sort();
  const targetMonth = monthKey || months[months.length - 1];

  const scoped = allRows.filter((r) => {
    const dt = toIsoDateBst(r.date);
    if (!dt || dt.slice(0, 7) !== targetMonth) return false;
    if (requestedUnit && normalizeRaihanUnitName(String(r.floor ?? r.unit ?? '')) !== requestedUnit) {
      return false;
    }
    return true;
  });

  if (scoped.length === 0) {
    return emptyPayload({
      handled: true,
      reply: "Looks like there isn't any data for that.",
      sources: ['Production Ledger'],
      reportKind: 'quality_elements',
    });
  }

  let prod = 0;
  let reject = 0;
  let hold = 0;
  let jhute = 0;
  let needle = 0;
  let sinker = 0;
  let oil = 0;
  let belt = 0;
  const spareMap = new Map<string, number>();

  for (const r of scoped) {
    prod += num(r.total_production) || num(r.shift_a) + num(r.shift_b) + num(r.shift_c);
    reject += num(r.reject);
    hold += num(r.hold);
    jhute += num(r.jhute_cutpcs);
    needle += num(r.needle_broken);
    sinker += num(r.sinker_broken);
    oil += num(r.oil_consumption);
    belt += num(r.belt_broken);
    const spName = String(r.other_spare_parts_name ?? '').trim();
    const spQty = num(r.other_spare_parts_qty);
    if (spName && spQty > 0) {
      spareMap.set(spName, (spareMap.get(spName) ?? 0) + spQty);
    }
  }

  const pct = (v: number) => (prod > 0 ? (v / prod) * 100 : 0);
  const perKg = (v: number) => (prod > 0 ? v / prod : 0);
  const topSpares = Array.from(spareMap.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6);

  const lines: string[] = [
    `Hey there! Raihan here! Here is the **Quality & Secondary Elements Report** (${targetMonth}${requestedUnit ? ` · ${requestedUnit}` : ''}):`,
    '',
    '| Metric | Value | Rate / % |',
    '|---|---:|---:|',
    `| Total Production | ${formatWholeKg(prod)} kg | 100.0% |`,
    `| Reject | ${formatWholeKg(reject)} kg | ${formatNum2(pct(reject))}% |`,
    `| Hold | ${formatWholeKg(hold)} kg | ${formatNum2(pct(hold))}% |`,
    `| Jhute / Cutpcs | ${formatWholeKg(jhute)} kg | ${formatNum2(pct(jhute))}% |`,
    `| Needle Broken | ${formatWholeKg(needle)} pcs | ${perKg(needle).toFixed(5)} / kg |`,
    `| Sinker Broken | ${formatWholeKg(sinker)} pcs | ${perKg(sinker).toFixed(5)} / kg |`,
    `| Oil Consumption | ${formatNum1(oil)} L | ${perKg(oil).toFixed(5)} / kg |`,
    `| Belt Broken | ${formatWholeKg(belt)} pcs | ${perKg(belt).toFixed(5)} / kg |`,
  ];

  if (topSpares.length > 0) {
    lines.push('', '**Other Spare Parts Consumed:**');
    for (const [name, qty] of topSpares) {
      lines.push(`- **${name}**: ${formatWholeKg(qty)} pcs`);
    }
  }

  return emptyPayload({
    handled: true,
    reply: lines.join('\n'),
    sources: ['Production Ledger'],
    followUps: [
      'Monthly unit-by-unit production summary',
      '7-day trend & weighted momentum forecast',
      'Missing production updates last 30 days',
    ],
    reportKind: 'quality_elements',
    reportTitle: `Quality & Secondary Elements (${targetMonth})`,
  });
}

// ============================================================================
// ORDER LOOKUP (6-TABLE CROSS-MODULE JOIN + 8 ROUTING CASES)
// ============================================================================

async function handleOrderLookup(
  user: SessionUser,
  orderNoRaw: string,
  intentKind: string,
  message: string
): Promise<RaihanSmartResponsePayload> {
  const client = supabaseManager.getClient();
  if (!client) {
    return emptyPayload({
      handled: true,
      reply: 'The Internal ERP Database is currently unreachable. Please check Database Status.',
      sources: ['Factory Database'],
    });
  }

  const orderNo = cleanFilter(orderNoRaw);
  const buyerScope = expandBuyerScope(user.assignedBuyers);
  const unitScope = expandUnitScope(user.assignedUnits);

  const [knitRows, pmcRows, planRows, allocRows, greyRows, greyYarnRows] = await Promise.all([
    hasTabAccess(user, 'knitting_orders')
      ? selectSafe(
          'knitting_orders',
          [
            'id', 'order_no', 'buyer_name', 'team_leader', 'color', 'fab_type', 'fgsm', 'f_width',
            'mc_type', 'gauge_dia', 'yarn_count', 'knit_start_date', 'knit_end_date',
            'actual_knit_start_date', 'actual_knit_end_date', 'req_qty', 'grey_qty',
            'production', 'hold', 'reject', 'knit_balance', 'avg_prod_day', 'items', 'remarks', 'status',
          ],
          (sel) => {
            let q = client.from('knitting_orders').select(sel).ilike('order_no', `%${orderNo}%`).limit(120);
            if (buyerScope) q = q.in('buyer_name', buyerScope);
            return q;
          }
        )
      : Promise.resolve([]),
    hasTabAccess(user, 'textile_close_pmc')
      ? selectSafe(
          'textile_close_pmc',
          [
            'id', 'order_no', 'buyer_name', 'team_leader', 'color', 'fab_type', 'fgsm', 'f_width',
            'req_qty', 'grey_qty', 'production', 'hold', 'reject', 'knit_bal', 'status', 'closed_date', 'remarks',
          ],
          (sel) => {
            let q = client.from('textile_close_pmc').select(sel).ilike('order_no', `%${orderNo}%`).limit(120);
            if (buyerScope) q = q.in('buyer_name', buyerScope);
            return q;
          }
        )
      : Promise.resolve([]),
    hasTabAccess(user, 'order_plans')
      ? selectSafe(
          'order_plans',
          ['ewo', 'buyer', 'color', 'knit_start', 'knit_end', 'knit_start_otd', 'knit_end_otd', 'target', 'knit_pro', 'knit_bal', 'avg_prod_day', 'knit_team_leaders'],
          (sel) => {
            let q = client.from('order_plans').select(sel).ilike('ewo', `%${orderNo}%`).limit(120);
            if (buyerScope) q = q.in('buyer', buyerScope);
            return q;
          }
        )
      : Promise.resolve([]),
    hasTabAccess(user, 'yarn_allocations')
      ? (async () => {
          const allocPreferred = [
            'order_number', 'order_no', 'buyer', 'buyer_name',
            'fabric_shade', 'color', 'colour',
            'fabrics_type', 'fab_type', 'fabric_gsm', 'gsm',
            'allocated_yarn', 'yarn_count', 'lot_no', 'lot_number',
            'spinners_name', 'spinner', 'yarn_rq_qty', 'allocated_qty',
            'balance', 'allocation_status', 'custom_fields',
          ];
          const cols = await supabaseManager.discoverExistingColumns('yarn_allocations', allocPreferred);
          if (cols.length === 0) return [];
          const ordCol = cols.includes('order_number') ? 'order_number' : cols.includes('order_no') ? 'order_no' : null;
          if (!ordCol) return [];
          let q = client.from('yarn_allocations').select(cols.join(', ')).ilike(ordCol, `%${orderNo}%`).limit(250);
          const buyerCol = cols.includes('buyer') ? 'buyer' : cols.includes('buyer_name') ? 'buyer_name' : null;
          if (buyerScope && buyerCol) q = q.in(buyerCol, buyerScope);
          const res = await q;
          if (res.error) return [];
          return (Array.isArray(res.data) ? res.data : []) as unknown as RawRow[];
        })()
      : Promise.resolve([]),
    hasTabAccess(user, 'grey_stock_summary')
      ? selectSafe(
          'grey_stock_summary',
          ['order_no', 'buyer_name', 'owner_unit', 'colour', 'fab_style', 'fab_type', 'matched_grey_qty', 'net_received_qty', 'net_issued_qty', 'stock_qty', 'status', 'completion_date'],
          (sel) => {
            let q = client.from('grey_stock_summary').select(sel).ilike('order_no', `%${orderNo}%`).limit(150);
            if (unitScope) q = q.in('owner_unit', unitScope);
            if (buyerScope) q = q.in('buyer_name', buyerScope);
            return q;
          }
        )
      : Promise.resolve([]),
    hasTabAccess(user, 'grey_yarn_stock')
      ? selectSafe(
          'grey_yarn_stock',
          ['id', 'order_no', 'buyer_name', 'status', 'completion_date', 'physical_yarn_count', 'physical_yarn_lot', 'spinner', 'booking_qty', 'yarn_required', 'total_received', 'total_issued', 'excess_issued', 'total_stock_qty', 'issued_balance'],
          (sel) => {
            let q = client.from('grey_yarn_stock').select(sel).ilike('order_no', `%${orderNo}%`).limit(150);
            if (buyerScope) q = q.in('buyer_name', buyerScope);
            return q;
          }
        )
      : Promise.resolve([]),
  ]);

  if (
    knitRows.length === 0 &&
    pmcRows.length === 0 &&
    planRows.length === 0 &&
    allocRows.length === 0 &&
    greyRows.length === 0 &&
    greyYarnRows.length === 0
  ) {
    return emptyPayload({
      handled: true,
      reply: `Hey there! Raihan here! Looks like there isn't any data for order **${orderNo}** in your assigned scope.`,
      sources: ['Internal ERP Database'],
      activeOrderNo: null,
    });
  }

  // Canonical order number from matched rows
  const canonicalOrderNo = String(
    knitRows[0]?.order_no ??
      pmcRows[0]?.order_no ??
      planRows[0]?.ewo ??
      allocRows[0]?.order_number ??
      allocRows[0]?.order_no ??
      greyRows[0]?.order_no ??
      greyYarnRows[0]?.order_no ??
      orderNo
  ).trim();

  // Build exact Order Plans lookup index (matches Running Orders module 100%)
  const planIndex = buildOrderPlanIndex(planRows as unknown as OrderPlanLookupRow[]);
  const planByColor = new Map<string, RawRow>();
  for (const p of planRows) {
    const ck = String(p.color ?? '').trim().toLowerCase();
    if (ck) planByColor.set(ck, p);
  }
  const fallbackPlan = planRows[0] ?? null;

  // Helpers to extract custom_fields / overflow keys from yarn_allocations
  const getCf = (row: RawRow): RawRow =>
    row.custom_fields && typeof row.custom_fields === 'object' && !Array.isArray(row.custom_fields)
      ? (row.custom_fields as RawRow)
      : {};

  const getAllocColor = (r: RawRow) => {
    const cf = getCf(r);
    return str(r.fabric_shade ?? r.color ?? r.colour ?? cf.fabric_shade ?? cf.color ?? cf.colour, '');
  };
  const getAllocFabType = (r: RawRow) => {
    const cf = getCf(r);
    return str(r.fabrics_type ?? r.fab_type ?? cf.fabrics_type ?? cf.fab_type, '—');
  };
  const getAllocYarn = (r: RawRow) => {
    const cf = getCf(r);
    const val = String(
      r.allocated_yarn ?? cf.allocated_yarn ?? r.yarn_count ?? cf.yarn_count ?? ''
    ).trim();
    return val === '—' ? '' : val;
  };
  const getAllocLot = (r: RawRow) => {
    const cf = getCf(r);
    return str(r.lot_no ?? r.lot_number ?? cf.lot_no ?? cf.lot_number, '—');
  };
  const getAllocSpinner = (r: RawRow) => {
    const cf = getCf(r);
    return str(r.spinners_name ?? r.spinner ?? cf.spinners_name ?? cf.spinner, '—');
  };

  // Build normalized production line items:
  // ALWAYS unwrap nested `knitting_orders.items` JSON array first (matching Running Orders module!).
  const isPmcSource = pmcRows.length > 0;
  const allUnwrappedItems: KnittingStatusItem[] = [];

  if (knitRows.length > 0) {
    for (let rIdx = 0; rIdx < knitRows.length; rIdx++) {
      const r = knitRows[rIdx];
      const rowId = str(r.id, `ko-${rIdx}`);
      const nested = Array.isArray(r.items) ? (r.items as RawRow[]) : [];
      if (nested.length > 0) {
        nested.forEach((it, idx) => {
          allUnwrappedItems.push(
            normalizeKnittingItem(it, `${rowId}-${idx}`, canonicalOrderNo, planIndex)
          );
        });
      } else {
        const colStr = str(r.color, '—');
        const matchedPlan = planByColor.get(colStr.toLowerCase()) ?? fallbackPlan;
        const reqQty = num(r.req_qty);
        const greyQty = num(r.grey_qty);
        const production = num(r.production);
        const knitBalance = num(r.knit_balance ?? r.knit_bal);
        const pmcStartIso = toIsoDateBst(matchedPlan?.knit_start ?? r.knit_start_date);
        const pmcEndIso = toIsoDateBst(matchedPlan?.knit_end ?? r.knit_end_date);
        const actualStartIso = toIsoDateBst(r.actual_knit_start_date ?? r.knit_start_date);
        const actualEndIso = toIsoDateBst(r.actual_knit_end_date ?? r.knit_end_date);
        const startOtd = normalizeOtd(matchedPlan?.knit_start_otd);
        const endOtd = normalizeOtd(matchedPlan?.knit_end_otd);
        const otdStatus: OtdState =
          startOtd === 'Failed' || endOtd === 'Failed'
            ? 'Failed'
            : startOtd === 'Passed' && endOtd === 'Passed'
            ? 'Passed'
            : 'Pending';

        allUnwrappedItems.push({
          id: rowId,
          color: colStr,
          mcType: str(r.mc_type),
          fabType: str(r.fab_type),
          fgsm: str(r.fgsm),
          fWidth: str(r.f_width),
          yarnCount: str(r.yarn_count),
          gaugeDia: str(r.gauge_dia),
          pmcKnitStartDate: formatErpDateBst(pmcStartIso),
          pmcKnitStartIso: pmcStartIso,
          actualKnitStartDate: formatErpDateBst(actualStartIso),
          actualKnitStartIso: actualStartIso,
          startOtd,
          pmcKnitEndDate: formatErpDateBst(pmcEndIso),
          pmcKnitEndIso: pmcEndIso,
          actualKnitEndDate: formatErpDateBst(actualEndIso),
          actualKnitEndIso: actualEndIso,
          endOtd,
          otdStatus,
          reqQty,
          greyQty,
          production,
          hold: num(r.hold),
          reject: num(r.reject),
          itmQty: 0,
          knitBalance,
          productionUnit: str(r.production_unit),
          avgProdPerDay: num(r.avg_prod_day ?? matchedPlan?.avg_prod_day),
          remarks: str(r.remarks, ''),
          condition: resolveKnittingCondition(greyQty, knitBalance),
        });
      }
    }
  } else if (pmcRows.length > 0) {
    pmcRows.forEach((r, idx) => {
      const colStr = str(r.color, '—');
      const matchedPlan = planByColor.get(colStr.toLowerCase()) ?? fallbackPlan;
      const reqQty = num(r.req_qty);
      const greyQty = num(r.grey_qty);
      const production = num(r.production);
      const knitBalance = num(r.knit_bal);
      const pmcStartIso = toIsoDateBst(matchedPlan?.knit_start);
      const pmcEndIso = toIsoDateBst(matchedPlan?.knit_end);
      const closedIso = toIsoDateBst(r.closed_date);
      const startOtd = normalizeOtd(matchedPlan?.knit_start_otd);
      const endOtd = normalizeOtd(matchedPlan?.knit_end_otd);

      allUnwrappedItems.push({
        id: str(r.id, `pmc-${idx}`),
        color: colStr,
        mcType: '—',
        fabType: str(r.fab_type),
        fgsm: str(r.fgsm),
        fWidth: str(r.f_width),
        yarnCount: '—',
        gaugeDia: '—',
        pmcKnitStartDate: formatErpDateBst(pmcStartIso),
        pmcKnitStartIso: pmcStartIso,
        actualKnitStartDate: '—',
        actualKnitStartIso: '',
        startOtd,
        pmcKnitEndDate: formatErpDateBst(pmcEndIso),
        pmcKnitEndIso: pmcEndIso,
        actualKnitEndDate: formatErpDateBst(closedIso),
        actualKnitEndIso: closedIso,
        endOtd,
        otdStatus: startOtd === 'Failed' || endOtd === 'Failed' ? 'Failed' : startOtd === 'Passed' ? 'Passed' : 'Pending',
        reqQty,
        greyQty,
        production,
        hold: num(r.hold),
        reject: num(r.reject),
        itmQty: 0,
        knitBalance,
        productionUnit: '—',
        avgProdPerDay: 0,
        remarks: str(r.remarks, ''),
        condition: resolveKnittingCondition(greyQty, knitBalance),
      });
    });
  }

  const availableColors = Array.from(
    new Set(
      [
        ...allUnwrappedItems.map((it) => (it.color === '—' ? '' : it.color)),
        ...allocRows.map((r) => getAllocColor(r)),
        ...greyRows.map((r) => str(r.colour, '')),
      ].filter(Boolean)
    )
  ).sort();

  const colorFilter =
    intentKind === 'color_filter' || intentKind === 'order_full' || intentKind === 'production_only'
      ? extractColorFilter(message, availableColors)
      : null;

  if (intentKind === 'color_filter' && !colorFilter) {
    return emptyPayload({
      handled: true,
      reply: `Looks like there isn't any data for that color under **Order ${canonicalOrderNo}**.\n\nRecorded colors for **${canonicalOrderNo}**: ${availableColors.length ? availableColors.map((c) => `\`${c}\``).join(', ') : 'None recorded'}.`,
      activeOrderNo: canonicalOrderNo,
      sources: ['Running Orders', 'Textile Close By PMC'],
      followUps: availableColors.slice(0, 3).map((c) => `${c} only`),
    });
  }

  const matchesColor = (rawCol: unknown) => {
    if (!colorFilter) return true;
    return str(rawCol, '').toLowerCase() === colorFilter.toLowerCase();
  };

  const productionItems = allUnwrappedItems.filter((it) => matchesColor(it.color));

  const prodMdRows: RaihanProductionLineRow[] = productionItems.map((it) => ({
    color: it.color,
    fabType: it.fabType,
    gsm: it.fgsm,
    width: it.fWidth,
    pmcStart: it.pmcKnitStartDate,
    pmcEnd: it.pmcKnitEndDate,
    actualStart: it.actualKnitStartDate,
    actualEnd: it.actualKnitEndDate,
    reqQty: it.reqQty,
    greyQty: it.greyQty,
    production: it.production,
    hold: it.hold,
    reject: it.reject,
    balance: it.knitBalance,
  }));

  // Allocated Yarn rows (strictly positive allocated_qty AND non-empty allocated_yarn)
  const rawAllocRows: RaihanAllocatedYarnRow[] = allocRows
    .filter((r) => matchesColor(getAllocColor(r)))
    .map((r) => ({
      color: getAllocColor(r) || '—',
      fabType: getAllocFabType(r),
      allocatedYarn: getAllocYarn(r),
      lot: getAllocLot(r),
      spinner: getAllocSpinner(r),
      allocatedQty: num(r.allocated_qty),
    }));
  const allocTable = buildAllocatedYarnTableMarkdown(rawAllocRows);

  // Yarn Allocation Balance (preserving negatives)
  const totalYarnReq = allocRows.reduce((s, r) => s + num(r.yarn_rq_qty), 0);
  const totalYarnAlloc = allocRows.reduce((s, r) => s + num(r.allocated_qty), 0);
  const yarnAllocBalance = calcYarnAllocationBalance(totalYarnReq, totalYarnAlloc);

  // Grey Fabric Stock rows
  const greyStockItems: RaihanGreyFabricStockRow[] = greyRows
    .filter((r) => matchesColor(r.colour))
    .map((r) => {
      const recv = num(r.net_received_qty);
      const issued = num(r.net_issued_qty);
      return {
        orderNo: str(r.order_no, canonicalOrderNo),
        colour: str(r.colour),
        fabStyle: str(r.fab_style),
        fabType: str(r.fab_type),
        buyer: str(r.buyer_name),
        ownerUnit: normalizeRaihanUnitName(str(r.owner_unit, '')),
        totalGreyQty: Math.round(num(r.matched_grey_qty)),
        netReceivedQty: Math.round(recv),
        netIssuedQty: Math.round(issued),
        stockQty: calcGreyFabricStockFallback(recv, issued, r.stock_qty as number | null),
      };
    });

  // Grey Yarn Stock rows + GreyYarnOrderGroup for snipping modal
  const greyYarnMapped = greyYarnRows.map((r, idx) => {
    const calc = calcGreyYarnRowFallbacks({
      bookingQty: num(r.booking_qty),
      yarnRequired: num(r.yarn_required ?? r.booking_qty),
      netReceived: num(r.total_received),
      netIssued: num(r.total_issued),
      excessIssued: r.excess_issued as number | null,
      stockQty: r.total_stock_qty as number | null,
      issuedBalance: r.issued_balance as number | null,
    });
    const tableRow: RaihanGreyYarnStockRow = {
      physicalYarnCount: str(r.physical_yarn_count),
      physicalYarnLot: str(r.physical_yarn_lot),
      spinner: str(r.spinner),
      bookingQty: calc.bookingQty,
      yarnRequired: calc.yarnRequired,
      netReceived: calc.netReceived,
      netIssued: calc.netIssued,
      excessIssued: calc.excessIssued,
      stockQty: calc.stockQty,
      issuedBalance: calc.issuedBalance,
    };
    const item: GreyYarnItem = {
      id: String(r.id ?? `gy-${idx}`),
      orderNo: canonicalOrderNo,
      buyerName: str(r.buyer_name),
      status: str(r.status, 'Active'),
      completionDate: formatErpDateBst(r.completion_date),
      completionIso: toIsoDateBst(r.completion_date),
      completionTs: 0,
      physicalYarnCount: tableRow.physicalYarnCount,
      physicalYarnLot: tableRow.physicalYarnLot,
      spinner: tableRow.spinner,
      bookingQty: calc.bookingQty,
      yarnRequired: calc.yarnRequired,
      totalReceived: calc.netReceived,
      totalIssued: calc.netIssued,
      excessIssued: calc.excessIssued,
      totalStockQty: calc.stockQty,
      issuedBalance: calc.issuedBalance,
    };
    return { tableRow, item };
  });

  const greyYarnStockItems = greyYarnMapped.map((x) => x.tableRow);
  const buyerName = str(
    knitRows[0]?.buyer_name ??
      pmcRows[0]?.buyer_name ??
      planRows[0]?.buyer ??
      allocRows[0]?.buyer ??
      greyRows[0]?.buyer_name ??
      greyYarnRows[0]?.buyer_name
  );
  const teamLeader = str(
    knitRows[0]?.team_leader ?? pmcRows[0]?.team_leader ?? planRows[0]?.knit_team_leaders
  );
  const pmcStatus = isPmcSource ? resolvePmcOrderStatus(pmcRows[0]?.status) : null;

  const greyYarnOrderGroup: GreyYarnOrderGroup | null = (() => {
    if (greyYarnMapped.length === 0) return null;
    const totalBookingQty = greyYarnStockItems.reduce((s, r) => s + r.bookingQty, 0);
    const totalYarnRequired = greyYarnStockItems.reduce((s, r) => s + r.yarnRequired, 0);
    const totalNetReceived = greyYarnStockItems.reduce((s, r) => s + r.netReceived, 0);
    const totalNetIssued = greyYarnStockItems.reduce((s, r) => s + r.netIssued, 0);
    const rawStockSum = greyYarnStockItems.reduce((s, r) => s + r.stockQty, 0);
    const totalStockQty =
      rawStockSum === 0 && totalNetReceived > totalNetIssued
        ? totalNetReceived - totalNetIssued
        : rawStockSum;
    const totalExcessIssued =
      totalYarnRequired > 0 && totalNetIssued > totalYarnRequired
        ? totalNetIssued - totalYarnRequired
        : 0;
    const totalIssuedBalance =
      totalYarnRequired > 0
        ? Math.max(0, totalYarnRequired - totalNetIssued)
        : 0;

    if (totalExcessIssued === 0) {
      for (const x of greyYarnMapped) {
        x.tableRow.excessIssued = 0;
        x.item.excessIssued = 0;
      }
    }

    return {
      id: `gy-grp-${canonicalOrderNo}`,
      orderNo: canonicalOrderNo,
      status: pmcStatus ?? str(greyYarnRows[0]?.status, 'Running'),
      statusSource: pmcStatus ? 'pmc' : knitRows.length > 0 ? 'knitting' : 'default',
      completionDate: formatErpDateBst(greyYarnRows[0]?.completion_date),
      completionIso: toIsoDateBst(greyYarnRows[0]?.completion_date),
      completionTs: 0,
      buyerName,
      totalBookingQty,
      totalYarnRequired,
      totalNetReceived,
      totalNetIssued,
      totalExcessIssued,
      totalStockQty,
      totalIssuedBalance,
      itemCount: greyYarnStockItems.length,
      yarnCounts: Array.from(new Set(greyYarnStockItems.map((r) => r.physicalYarnCount))),
      spinners: Array.from(new Set(greyYarnStockItems.map((r) => r.spinner))),
      items: greyYarnMapped.map((x) => x.item),
    };
  })();

  // Build KnittingStatusOrder for Snipping Modal
  const sumReq = productionItems.reduce((s, i) => s + i.reqQty, 0);
  const sumGrey = productionItems.reduce((s, i) => s + i.greyQty, 0);
  const sumProd = productionItems.reduce((s, i) => s + i.production, 0);
  const sumBal = productionItems.reduce((s, i) => s + i.knitBalance, 0);
  const derivedCondition = resolveKnittingCondition(sumGrey, sumBal);

  const orderData: KnittingStatusOrder | null = (() => {
    if (productionItems.length === 0) return null;
    const pickMin = (pairs: Array<{ iso: string; display: string }>) => {
      const valid = pairs.filter((p) => p.iso);
      if (valid.length === 0) return { iso: '', display: '—' };
      return valid.reduce((a, b) => (b.iso < a.iso ? b : a));
    };
    const pickMax = (pairs: Array<{ iso: string; display: string }>) => {
      const valid = pairs.filter((p) => p.iso);
      if (valid.length === 0) return { iso: '', display: '—' };
      return valid.reduce((a, b) => (b.iso > a.iso ? b : a));
    };
    const activeProd = productionItems.filter((i) => i.production > 0 || i.hold > 0);
    const actStartPool = activeProd.some((i) => i.actualKnitStartIso) ? activeProd : productionItems;
    const actEndPool = activeProd.some((i) => i.actualKnitEndIso) ? activeProd : productionItems;
    const pmcStartMin = pickMin(
      productionItems.map((i) => ({ iso: i.pmcKnitStartIso, display: i.pmcKnitStartDate }))
    );
    const pmcEndMax = pickMax(
      productionItems.map((i) => ({ iso: i.pmcKnitEndIso, display: i.pmcKnitEndDate }))
    );
    const actStartMin = pickMin(
      actStartPool.map((i) => ({ iso: i.actualKnitStartIso, display: i.actualKnitStartDate }))
    );
    const actEndMax = pickMax(
      actEndPool.map((i) => ({ iso: i.actualKnitEndIso, display: i.actualKnitEndDate }))
    );
    const fbStartIso = toIsoDateBst(knitRows[0]?.knit_start_date);
    const fbEndIso = toIsoDateBst(knitRows[0]?.knit_end_date);
    const finalActStartIso = actStartMin.iso || fbStartIso;
    const finalActStartDisp = actStartMin.iso ? actStartMin.display : formatErpDateBst(fbStartIso);
    const finalActEndIso = actEndMax.iso || fbEndIso;
    const finalActEndDisp = actEndMax.iso ? actEndMax.display : formatErpDateBst(fbEndIso);

    return {
      id: `ord-${canonicalOrderNo}`,
      orderNo: canonicalOrderNo,
      condition: pmcStatus === 'Complete' ? 'Complete' : derivedCondition,
      buyerName,
      teamLeader,
      pmcKnitStartDate: pmcStartMin.display,
      pmcKnitStartIso: pmcStartMin.iso,
      actualKnitStartDate: finalActStartDisp,
      actualKnitStartIso: finalActStartIso,
      startOtd: productionItems.some((i) => i.startOtd === 'Failed')
        ? 'Failed'
        : productionItems.every((i) => i.startOtd === 'Passed')
        ? 'Passed'
        : productionItems[0]?.startOtd ?? 'Pending',
      pmcKnitEndDate: pmcEndMax.display,
      pmcKnitEndIso: pmcEndMax.iso,
      actualKnitEndDate: finalActEndDisp,
      actualKnitEndIso: finalActEndIso,
      endOtd: productionItems.some((i) => i.endOtd === 'Failed')
        ? 'Failed'
        : productionItems.every((i) => i.endOtd === 'Passed')
        ? 'Passed'
        : productionItems[0]?.endOtd ?? 'Pending',
      otdStatus: productionItems.some((i) => i.otdStatus === 'Failed')
        ? 'Failed'
        : productionItems.every((i) => i.otdStatus === 'Passed')
        ? 'Passed'
        : 'Pending',
      reqQty: sumReq,
      greyQty: sumGrey,
      production: sumProd,
      knitBalance: sumBal,
      itemCount: productionItems.length,
      remarks: productionItems.map((i) => i.remarks).filter(Boolean).slice(0, 2).join('; '),
      closedDate: isPmcSource ? formatErpDateBst(pmcRows[0]?.closed_date) : undefined,
      source: isPmcSource ? 'pmc' : 'running',
      otdStatuses: Array.from(new Set(productionItems.map((i) => i.otdStatus))),
      fabTypes: Array.from(new Set(productionItems.map((i) => i.fabType))),
      colors: availableColors,
      gaugeDias: Array.from(new Set(productionItems.map((i) => i.gaugeDia))),
      fgsms: Array.from(new Set(productionItems.map((i) => i.fgsm))),
      items: productionItems,
    };
  })();

  const sources = [
    knitRows.length > 0 ? 'Running Orders' : '',
    pmcRows.length > 0 ? 'Textile Close By PMC' : '',
    planRows.length > 0 ? 'Plan Order Followup' : '',
    allocRows.length > 0 ? 'Yarn Allocation' : '',
    greyRows.length > 0 ? 'Grey Fabric Stock' : '',
    greyYarnRows.length > 0 ? 'Grey Yarn Stock' : '',
  ].filter(Boolean);

  const followUps = [
    'Allocation',
    'Grey Stock',
    'Grey Yarn Stock',
    'Production',
    'Forecast',
  ];

  const headerLine = `Hey there! Raihan here! **Order ${canonicalOrderNo}** · Buyer: **${buyerName}** · TL: **${teamLeader}** · Status: **${pmcStatus ? `PMC ${pmcStatus}` : derivedCondition}**${colorFilter ? ` · Filter: **${colorFilter}**` : ''}`;

  // Route the 8 Order Cases strictly
  if (intentKind === 'completion_forecast') {
    const fc = buildCompletionForecast(
      canonicalOrderNo,
      productionItems.map((it) => ({
        color: it.color,
        fabType: it.fabType,
        reqQty: it.reqQty,
        greyQty: it.greyQty,
        production: it.production,
        hold: it.hold,
        knitBalance: it.knitBalance,
        avgProdPerDay: it.avgProdPerDay,
        pmcStartIso: it.pmcKnitStartIso,
        actualStartIso: it.actualKnitStartIso,
        pmcEndIso: it.pmcKnitEndIso,
        status: pmcStatus ?? it.condition,
      }))
    );
    return emptyPayload({
      handled: true,
      reply: fc.markdown,
      orderData,
      greyYarnOrderGroup,
      viewMode: 'production',
      activeOrderNo: canonicalOrderNo,
      sources,
      followUps,
      reportKind: 'completion_forecast',
      reportTitle: `Completion Forecast — Order ${canonicalOrderNo}`,
    });
  }

  if (intentKind === 'allocation_only') {
    const reply = `${headerLine}\n\n### Allocated Yarn Summary\n${allocTable.markdown}${allocRows.length > 0 ? `\n\n- **Yarn Allocation Balance (Req − Alloc)**: **${formatWholeKg(yarnAllocBalance)} kg**` : ''}`;
    return emptyPayload({
      handled: true,
      reply,
      orderData,
      yarnAllocations: allocTable.grouped,
      viewMode: 'allocation',
      filterColor: colorFilter,
      activeOrderNo: canonicalOrderNo,
      sources,
      followUps,
      reportKind: 'allocation_only',
    });
  }

  if (intentKind === 'grey_stock_only') {
    const reply = `${headerLine}\n\n### Grey Fabric Stock\n${buildGreyFabricStockTableMarkdown(greyStockItems)}`;
    return emptyPayload({
      handled: true,
      reply,
      orderData,
      greyStockItems,
      viewMode: 'grey_stock',
      filterColor: colorFilter,
      activeOrderNo: canonicalOrderNo,
      sources,
      followUps,
      reportKind: 'grey_stock_only',
    });
  }

  if (intentKind === 'grey_yarn_stock_only') {
    const reply = `${headerLine}\n\n### Grey Yarn Stock\n${buildGreyYarnStockTableMarkdown(greyYarnStockItems)}`;
    return emptyPayload({
      handled: true,
      reply,
      orderData,
      greyYarnStockItems,
      greyYarnOrderGroup,
      viewMode: 'grey_yarn_stock',
      activeOrderNo: canonicalOrderNo,
      sources,
      followUps,
      reportKind: 'grey_yarn_stock_only',
    });
  }

  if (intentKind === 'production_only' || intentKind === 'color_filter') {
    const reply = `${headerLine}\n\n### Production Data\n${buildProductionDataTableMarkdown(prodMdRows)}`;
    return emptyPayload({
      handled: true,
      reply,
      orderData,
      viewMode: 'production',
      filterColor: colorFilter,
      activeOrderNo: canonicalOrderNo,
      sources,
      followUps,
      reportKind: intentKind === 'color_filter' ? 'color_filter' : 'production_only',
    });
  }

  // Case 7: Full Order Lookup (sequential section numbering for present modules!)
  const sections: string[] = [headerLine];
  let secNo = 1;
  if (prodMdRows.length > 0) {
    sections.push('', `### ${secNo++}. Production Data`, buildProductionDataTableMarkdown(prodMdRows));
  }
  if (allocTable.grouped.length > 0 || allocRows.length > 0) {
    sections.push('', `### ${secNo++}. Allocated Yarn`, allocTable.markdown);
    if (allocRows.length > 0) {
      sections.push(`- **Yarn Allocation Balance (Req − Alloc)**: **${formatWholeKg(yarnAllocBalance)} kg**`);
    }
  }
  if (greyStockItems.length > 0) {
    sections.push('', `### ${secNo++}. Grey Fabric Stock`, buildGreyFabricStockTableMarkdown(greyStockItems));
  }
  if (greyYarnStockItems.length > 0) {
    sections.push('', `### ${secNo++}. Grey Yarn Stock`, buildGreyYarnStockTableMarkdown(greyYarnStockItems));
  }

  return emptyPayload({
    handled: true,
    reply: sections.join('\n'),
    orderData,
    yarnAllocations: allocTable.grouped,
    greyStockItems,
    greyYarnStockItems,
    greyYarnOrderGroup,
    viewMode: 'all',
    filterColor: colorFilter,
    activeOrderNo: canonicalOrderNo,
    sources,
    followUps,
    reportKind: 'order_full',
    reportTitle: `Order ${canonicalOrderNo} — Full ERP Snapshot`,
    reportData: {
      yarnAllocBalance,
      totalYarnReq,
      totalYarnAlloc,
      pmcStatus,
      hasAllocRows: allocRows.length > 0,
    },
  });
}

// ============================================================================
// GLOBAL SUMMARIES (OPTIONAL BUYER FILTER, TOP 15 ORDERS)
// ============================================================================

async function handleGlobalSummary(
  user: SessionUser,
  target: 'grey_yarn_stock' | 'grey_stock' | 'yarn_allocation' | 'orders' | 'production',
  buyerHint: string | null
): Promise<RaihanSmartResponsePayload> {
  const client = supabaseManager.getClient();
  if (!client) {
    return emptyPayload({
      handled: true,
      reply: 'The Internal ERP Database is currently unreachable.',
      sources: ['Factory Database'],
    });
  }

  const buyerScope = expandBuyerScope(user.assignedBuyers);
  const unitScope = expandUnitScope(user.assignedUnits);
  const buyerFilter = buyerHint ? cleanFilter(buyerHint) : '';

  if (target === 'grey_yarn_stock') {
    if (!hasTabAccess(user, 'grey_yarn_stock')) {
      return emptyPayload({
        handled: true,
        reply: "Hey there! Raihan here! You don't currently have access to Grey Yarn Stock.",
        sources: ['Access Policy'],
      });
    }
    const rows = await selectSafe(
      'grey_yarn_stock',
      ['order_no', 'buyer_name', 'booking_qty', 'yarn_required', 'total_received', 'total_issued', 'excess_issued', 'total_stock_qty', 'issued_balance'],
      (sel) => {
        let q = client.from('grey_yarn_stock').select(sel).limit(3000);
        if (buyerScope) q = q.in('buyer_name', buyerScope);
        if (buyerFilter) q = q.ilike('buyer_name', `%${buyerFilter}%`);
        return q;
      }
    );
    if (rows.length === 0) {
      return emptyPayload({
        handled: true,
        reply: "Looks like there isn't any Grey Yarn Stock data for that.",
        sources: ['Grey Yarn Stock'],
      });
    }

    const byOrder = new Map<string, { buyer: string; req: number; recv: number; issued: number; stock: number; bal: number }>();
    let gReq = 0; let gRecv = 0; let gIssued = 0; let gStock = 0; let gBal = 0;

    for (const r of rows) {
      const ord = str(r.order_no);
      const calc = calcGreyYarnRowFallbacks({
        bookingQty: num(r.booking_qty),
        yarnRequired: num(r.yarn_required ?? r.booking_qty),
        netReceived: num(r.total_received),
        netIssued: num(r.total_issued),
        excessIssued: r.excess_issued as number | null,
        stockQty: r.total_stock_qty as number | null,
        issuedBalance: r.issued_balance as number | null,
      });
      gReq += calc.yarnRequired; gRecv += calc.netReceived; gIssued += calc.netIssued; gStock += calc.stockQty; gBal += calc.issuedBalance;
      const cur = byOrder.get(ord) ?? { buyer: str(r.buyer_name), req: 0, recv: 0, issued: 0, stock: 0, bal: 0 };
      cur.req += calc.yarnRequired; cur.recv += calc.netReceived; cur.issued += calc.netIssued; cur.stock += calc.stockQty; cur.bal += calc.issuedBalance;
      byOrder.set(ord, cur);
    }

    const top15 = Array.from(byOrder.entries()).sort((a, b) => b[1].stock - a[1].stock).slice(0, 15);
    const fulfillment = gReq > 0 ? (gRecv / gReq) * 100 : 0;
    const issuePct = gReq > 0 ? (gIssued / gReq) * 100 : 0;

    const lines: string[] = [
      `Hey there! Raihan here! Here is the **Global Grey Yarn Stock Summary**${buyerFilter ? ` (Buyer: **${buyerFilter}**)` : ''} — Top 15 Orders by Stock:`,
      '',
      '| Order No. | Buyer | Yarn Required | Net Received | Net Issued | Stock Qty | Issue Balance |',
      '|---|---|---:|---:|---:|---:|---:|',
      ...top15.map(([ord, v]) => `| ${ord} | ${v.buyer} | ${formatWholeKg(v.req)} | ${formatWholeKg(v.recv)} | ${formatWholeKg(v.issued)} | ${formatWholeKg(v.stock)} | ${formatWholeKg(v.bal)} |`),
      `| **Grand Total** | **${byOrder.size} order(s)** | **${formatWholeKg(gReq)}** | **${formatWholeKg(gRecv)}** | **${formatWholeKg(gIssued)}** | **${formatWholeKg(gStock)}** | **${formatWholeKg(gBal)}** |`,
      '',
      '**Analytics Breakdown:**',
      `- **Warehouse Fulfillment %**: ${formatNum1(fulfillment)}%`,
      `- **Floor Issue Progress %**: ${formatNum1(issuePct)}%`,
      `- **Unissued Stock Available**: ${formatWholeKg(gStock)} kg`,
      `- **Remaining Issue Balance**: ${formatWholeKg(gBal)} kg`,
    ];

    return emptyPayload({
      handled: true,
      reply: lines.join('\n'),
      viewMode: 'grey_yarn_stock',
      sources: ['Grey Yarn Stock'],
      followUps: ['Global Grey Fabric Stock summary', 'Missing production updates last 30 days'],
      reportKind: 'global_summary',
      reportTitle: 'Global Grey Yarn Stock Summary',
    });
  }

  if (target === 'grey_stock') {
    if (!hasTabAccess(user, 'grey_stock_summary')) {
      return emptyPayload({
        handled: true,
        reply: "Hey there! Raihan here! You don't currently have access to Grey Fabric Stock.",
        sources: ['Access Policy'],
      });
    }
    const rows = await selectSafe(
      'grey_stock_summary',
      ['order_no', 'buyer_name', 'owner_unit', 'net_received_qty', 'net_issued_qty', 'stock_qty'],
      (sel) => {
        let q = client.from('grey_stock_summary').select(sel).limit(3000);
        if (unitScope) q = q.in('owner_unit', unitScope);
        if (buyerScope) q = q.in('buyer_name', buyerScope);
        if (buyerFilter) q = q.ilike('buyer_name', `%${buyerFilter}%`);
        return q;
      }
    );
    if (rows.length === 0) {
      return emptyPayload({
        handled: true,
        reply: "Looks like there isn't any Grey Fabric Stock data for that.",
        sources: ['Grey Fabric Stock'],
      });
    }
    const byOrder = new Map<string, { buyer: string; recv: number; issued: number; stock: number }>();
    let gRecv = 0; let gIssued = 0; let gStock = 0;
    for (const r of rows) {
      const ord = str(r.order_no);
      const recv = Math.round(num(r.net_received_qty));
      const issued = Math.round(num(r.net_issued_qty));
      const stock = calcGreyFabricStockFallback(recv, issued, r.stock_qty as number | null);
      gRecv += recv; gIssued += issued; gStock += stock;
      const cur = byOrder.get(ord) ?? { buyer: str(r.buyer_name), recv: 0, issued: 0, stock: 0 };
      cur.recv += recv; cur.issued += issued; cur.stock += stock;
      byOrder.set(ord, cur);
    }
    const top15 = Array.from(byOrder.entries()).sort((a, b) => b[1].stock - a[1].stock).slice(0, 15);
    const lines = [
      `Hey there! Raihan here! Here is the **Global Grey Fabric Stock Summary**${buyerFilter ? ` (Buyer: **${buyerFilter}**)` : ''} — Top 15 Orders by Stock:`,
      '',
      '| Order No. | Buyer | Net Received | Net Issued | Stock Qty |',
      '|---|---|---:|---:|---:|',
      ...top15.map(([ord, v]) => `| ${ord} | ${v.buyer} | ${formatWholeKg(v.recv)} | ${formatWholeKg(v.issued)} | ${formatWholeKg(v.stock)} |`),
      `| **Grand Total** | **${byOrder.size} order(s)** | **${formatWholeKg(gRecv)}** | **${formatWholeKg(gIssued)}** | **${formatWholeKg(gStock)}** |`,
    ];
    return emptyPayload({
      handled: true,
      reply: lines.join('\n'),
      viewMode: 'grey_stock',
      sources: ['Grey Fabric Stock'],
      followUps: ['Global Grey Yarn Stock summary', 'Global Yarn Allocation summary'],
      reportKind: 'global_summary',
      reportTitle: 'Global Grey Fabric Stock Summary',
    });
  }

  if (target === 'yarn_allocation') {
    if (!hasTabAccess(user, 'yarn_allocations')) {
      return emptyPayload({
        handled: true,
        reply: "Hey there! Raihan here! You don't currently have access to Yarn Allocation.",
        sources: ['Access Policy'],
      });
    }
    const rows = await selectSafe(
      'yarn_allocations',
      ['order_number', 'buyer', 'yarn_rq_qty', 'allocated_qty'],
      (sel) => {
        let q = client.from('yarn_allocations').select(sel).limit(3000);
        if (buyerScope) q = q.in('buyer', buyerScope);
        if (buyerFilter) q = q.ilike('buyer', `%${buyerFilter}%`);
        return q;
      }
    );
    if (rows.length === 0) {
      return emptyPayload({
        handled: true,
        reply: "Looks like there isn't any Yarn Allocation data for that.",
        sources: ['Yarn Allocation'],
      });
    }
    const byOrder = new Map<string, { buyer: string; req: number; alloc: number }>();
    let gReq = 0; let gAlloc = 0;
    for (const r of rows) {
      const ord = str(r.order_number);
      const req = num(r.yarn_rq_qty);
      const alloc = num(r.allocated_qty);
      gReq += req; gAlloc += alloc;
      const cur = byOrder.get(ord) ?? { buyer: str(r.buyer), req: 0, alloc: 0 };
      cur.req += req; cur.alloc += alloc;
      byOrder.set(ord, cur);
    }
    const top15 = Array.from(byOrder.entries()).sort((a, b) => b[1].req - a[1].req).slice(0, 15);
    const lines = [
      `Hey there! Raihan here! Here is the **Global Yarn Allocation Summary**${buyerFilter ? ` (Buyer: **${buyerFilter}**)` : ''} — Top 15 Orders:`,
      '',
      '| Order No. | Buyer | Required (kg) | Allocated (kg) | Balance (kg) |',
      '|---|---|---:|---:|---:|',
      ...top15.map(([ord, v]) => `| ${ord} | ${v.buyer} | ${formatWholeKg(v.req)} | ${formatWholeKg(v.alloc)} | ${formatWholeKg(calcYarnAllocationBalance(v.req, v.alloc))} |`),
      `| **Grand Total** | **${byOrder.size} order(s)** | **${formatWholeKg(gReq)}** | **${formatWholeKg(gAlloc)}** | **${formatWholeKg(calcYarnAllocationBalance(gReq, gAlloc))}** |`,
    ];
    return emptyPayload({
      handled: true,
      reply: lines.join('\n'),
      viewMode: 'allocation',
      sources: ['Yarn Allocation'],
      followUps: ['Global Grey Yarn Stock summary', 'Global Grey Fabric Stock summary'],
      reportKind: 'global_summary',
      reportTitle: 'Global Yarn Allocation Summary',
    });
  }

  return handleMonthlyUnitSummary(user, null, null);
}

// ============================================================================
// MAIN DETERMINISTIC-FIRST ENTRYPOINT
// ============================================================================

export async function runRaihanSmartQuery(
  user: SessionUser,
  message: string,
  opts?: {
    history?: Array<{ role: 'user' | 'assistant'; text: string }>;
    activeOrderNo?: string | null;
    activeTab?: string | null;
  }
): Promise<{ payload: RaihanSmartResponsePayload; llmContext: string | null }> {
  const intent = classifyRaihanIntent(message, opts?.history, opts?.activeOrderNo);

  switch (intent.kind) {
    case 'missing_updates':
      return {
        payload: await handleMissingUpdates(user, intent.daysBack, intent.unit),
        llmContext: null,
      };
    case 'monthly_summary':
      return {
        payload: await handleMonthlyUnitSummary(user, intent.monthKey, intent.unit),
        llmContext: null,
      };
    case 'daily_report':
      return {
        payload: await handleDailyReport(user, intent.specificDateIso, intent.unit),
        llmContext: null,
      };
    case 'trend_forecast':
      return {
        payload: await handleTrendForecast(user, intent.unit),
        llmContext: null,
      };
    case 'quality_elements':
      return {
        payload: await handleQualityElements(user, intent.monthKey, intent.unit),
        llmContext: null,
      };
    case 'global_summary':
      return {
        payload: await handleGlobalSummary(user, intent.globalTarget ?? 'orders', intent.buyerHint),
        llmContext: null,
      };
    case 'allocation_only':
    case 'grey_stock_only':
    case 'grey_yarn_stock_only':
    case 'production_only':
    case 'completion_forecast':
    case 'color_filter':
    case 'order_full':
      if (intent.orderNo) {
        return {
          payload: await handleOrderLookup(user, intent.orderNo, intent.kind, message),
          llmContext: null,
        };
      }
      break;
    default:
      break;
  }

  // Open-ended fallback: gather compact RBAC-scoped live context for Gemini
  let ledgerSummary: {
    latestDate: string;
    totalProdKg: number;
    totalTargetKg: number;
    unitCount: number;
    units: Array<{ unit: string; prodKg: number; targetKg: number; effPct: number }>;
  } | null = null;

  if (hasTabAccess(user, 'production_ledger') || hasTabAccess(user, 'dashboard')) {
    const rows = await fetchScopedLedgerRows(user, 600);
    if (rows.length > 0) {
      const dates = rows.map((r) => toIsoDateBst(r.date)).filter(Boolean).sort();
      const latestDate = dates[dates.length - 1];
      const latestRows = rows.filter((r) => toIsoDateBst(r.date) === latestDate);
      let totalProdKg = 0;
      let totalTargetKg = 0;
      const units = latestRows.map((r) => {
        const unit = normalizeRaihanUnitName(String(r.floor ?? r.unit ?? ''));
        const prodKg = num(r.total_production) || num(r.shift_a) + num(r.shift_b) + num(r.shift_c);
        const targetKg = num(r.target);
        totalProdKg += prodKg;
        totalTargetKg += targetKg;
        return { unit, prodKg, targetKg, effPct: targetKg > 0 ? (prodKg / targetKg) * 100 : 0 };
      });
      ledgerSummary = {
        latestDate,
        totalProdKg,
        totalTargetKg,
        unitCount: units.length,
        units,
      };
    }
  }

  return {
    payload: emptyPayload({
      handled: false,
      reply: '',
      activeOrderNo: opts?.activeOrderNo ?? null,
    }),
    llmContext: buildContextSummaryForLlm(user, ledgerSummary),
  };
}
