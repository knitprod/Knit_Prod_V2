import {
  Activity,
  ArrowRight,
  BarChart3,
  Clock,
  Cpu,
  Database,
  Gauge,
  Percent,
  RefreshCw,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { formatWeight, formatWeightParts } from '../../../shared/constants.ts';
import type { DashboardV2Payload } from '../../../shared/types.ts';
import { CircularProgressRing, MiniDialGauge } from '../../components/ui/Gauges.tsx';

function fmtInt(v: number): string {
  if (!Number.isFinite(v)) return '0';
  return Math.round(v).toLocaleString('en-US');
}

const FLOOR_SHORT_LABELS: Record<string, string> = {
  EKL: 'EKL',
  EFL: 'EFL',
  'EFL-2': 'EFL-2',
  'AUTO STRIPE': 'Auto Stripe',
  'EFL-EXTENSION': 'EFL-Ext',
  'ESL-EXTENSION': 'ESL-Ext',
  'ESL-EXT-2': 'ESL-EXT-2',
  'SUB-CONTACT': 'Sub-Contact',
};

function formatFloorLabel(unit: string): string {
  return FLOOR_SHORT_LABELS[unit.trim().toUpperCase()] ?? unit;
}

function fmtPairTon(aKg: number, bKg: number): { text: string; title: string } {
  const aUseTon = Math.abs(aKg) >= 10_000 || Math.abs(bKg) >= 10_000;
  const title = `${fmtInt(aKg)} Kg / ${fmtInt(bKg)} Kg`;
  if (aUseTon) {
    const aT = (aKg / 1000).toLocaleString('en-US', { maximumFractionDigits: Math.abs(aKg) >= 100_000 ? 0 : 1 });
    const bT = (bKg / 1000).toLocaleString('en-US', { maximumFractionDigits: Math.abs(bKg) >= 100_000 ? 0 : 1 });
    return { text: `${aT}/${bT} T`, title };
  }
  return { text: `${fmtInt(aKg)}/${fmtInt(bKg)} Kg`, title };
}

export function ActiveCardsStrip({
  data,
  onNavigate,
  onRefresh,
}: {
  data: DashboardV2Payload;
  onNavigate: (tabId: string, searchQuery?: string) => void;
  onRefresh: () => void;
}) {
  const ac = data.activeCards;

  const targetTotal = Math.max(0, ac.inHouseTargetBulkKg + ac.subContactTargetBulkKg);
  const planInHousePct = targetTotal > 0 ? Math.round((ac.inHouseTargetBulkKg / targetTotal) * 100) : 0;
  const planSubPct = targetTotal > 0 ? 100 - planInHousePct : 0;

  const prodTotal = Math.max(0, ac.inHouseBulkProdKg + ac.subContactBulkProdKg);
  const prodInHousePct = prodTotal > 0 ? Math.round((ac.inHouseBulkProdKg / prodTotal) * 100) : 0;
  const prodSubPct = prodTotal > 0 ? 100 - prodInHousePct : 0;

  const achievementPct = data.primary.achievementPct;
  const effPct = data.primary.efficiencyPct;
  const capPct = ac.capacityUtilizationPct;
  const capAvailPct = Math.max(0, 100 - capPct);
  const mcPct = data.machines.utilizationPct;
  const passPct = ac.qualityPassRatePct;

  const targetMain = formatWeightParts(ac.targetBulkKg, 1);
  const bulkProdMain = formatWeightParts(ac.bulkProdKg, 1);
  const prodPlanPair = fmtPairTon(data.primary.totalProductionKg, data.primary.totalTargetKg);
  const prodCapPair = fmtPairTon(data.summaryTrio.inHouseKg, ac.capacityKg);

  const capStatus =
    capPct >= 80
      ? {
          label: 'HIGH',
          cls: 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300',
          color: '#059669',
        }
      : capPct >= 55
      ? {
          label: 'MID',
          cls: 'border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300',
          color: '#1d4ed8',
        }
      : {
          label: 'LOW',
          cls: 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300',
          color: '#d97706',
        };

  const qualityStatus =
    passPct >= 96
      ? {
          label: 'PASS',
          cls: 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300',
          color: '#059669',
        }
      : passPct >= 92
      ? {
          label: 'WATCH',
          cls: 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300',
          color: '#d97706',
        }
      : {
          label: 'ALERT',
          cls: 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300',
          color: '#e11d48',
        };

  const lastUpdated = new Date(data.generatedAt).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const achvColor =
    achievementPct >= 92 ? '#059669' : achievementPct >= 75 ? '#1d4ed8' : '#d97706';

  const cardCls =
    'min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-2.5 2xl:p-3 flex flex-col justify-between gap-2';
  const hdrCls =
    'flex items-center justify-between gap-1 pb-1.5 border-b border-slate-100 dark:border-slate-800/80 min-w-0';
  const titleCls =
    'text-[9.5px] 2xl:text-[10.5px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 truncate';
  const badgeCls =
    'rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-1 py-0.5 text-[9px] font-medium leading-none text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0';
  const footCls =
    'space-y-1 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[9.5px] 2xl:text-[10.5px]';
  const rowCls = 'flex items-center justify-between gap-1 min-w-0';
  const lblCls = 'text-slate-500 dark:text-slate-400 truncate';
  const valCls =
    'font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0';
  const metricRowCls =
    'flex flex-col items-start gap-1 xl:flex-row xl:items-center xl:justify-between xl:gap-1 min-w-0';
  const pctCls =
    'font-display text-base 2xl:text-xl font-bold tracking-tight tabular-nums leading-none whitespace-nowrap';

  return (
    <section className="space-y-2.5">
      {/* 7 Active Executive Cards — Single Row on Desktop (lg+) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {/* 1. BULK TARGET */}
        <article className={cardCls}>
          <div className={hdrCls}>
            <div className="flex items-center gap-1 min-w-0">
              <Target className="h-3 w-3 text-blue-700 dark:text-blue-400 shrink-0" />
              <h3 className={titleCls} title="Bulk Target">Bulk Target</h3>
            </div>
            <span className={badgeCls}>Plan</span>
          </div>

          <div className="flex items-baseline gap-1 min-w-0" title={targetMain.exactKg}>
            <span className="font-display text-base xl:text-[17px] 2xl:text-xl font-bold tracking-tight tabular-nums leading-none text-slate-900 dark:text-slate-100 whitespace-nowrap">
              {targetMain.value}
            </span>
            <span className="text-[10px] font-medium text-slate-500 shrink-0">{targetMain.unit}</span>
          </div>

          <div className={footCls}>
            <div className={rowCls} title={`${fmtInt(ac.inHouseTargetBulkKg)} Kg`}>
              <span className={lblCls}>In-House</span>
              <span className={valCls}>{formatWeight(ac.inHouseTargetBulkKg, { tonSuffix: 'T' })}</span>
            </div>
            <div className={rowCls} title={`${fmtInt(ac.subContactTargetBulkKg)} Kg`}>
              <span className={lblCls}>Sub-Cont.</span>
              <span className={valCls}>{formatWeight(ac.subContactTargetBulkKg, { tonSuffix: 'T' })}</span>
            </div>
            <div className={rowCls}>
              <span className={lblCls}>Ratio</span>
              <span className="font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0">
                {planInHousePct}%:{planSubPct}%
              </span>
            </div>
            <div className="h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              <div className="h-full bg-blue-900 dark:bg-blue-500" style={{ width: `${planInHousePct}%` }} />
              <div className="h-full bg-amber-500" style={{ width: `${planSubPct}%` }} />
            </div>
          </div>
        </article>

        {/* 2. BULK PROD */}
        <article className={cardCls}>
          <div className={hdrCls}>
            <div className="flex items-center gap-1 min-w-0">
              <BarChart3 className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h3 className={titleCls} title="Bulk Production">Bulk Prod</h3>
            </div>
            <span className="rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-1 py-0.5 text-[9px] font-medium leading-none text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
              Act
            </span>
          </div>

          <div className="flex items-baseline gap-1 min-w-0" title={bulkProdMain.exactKg}>
            <span className="font-display text-base xl:text-[17px] 2xl:text-xl font-bold tracking-tight tabular-nums leading-none text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
              {bulkProdMain.value}
            </span>
            <span className="text-[10px] font-medium text-slate-500 shrink-0">{bulkProdMain.unit}</span>
          </div>

          <div className={footCls}>
            <div className={rowCls} title={`${fmtInt(ac.inHouseBulkProdKg)} Kg`}>
              <span className={lblCls}>In-House</span>
              <span className={valCls}>{formatWeight(ac.inHouseBulkProdKg, { tonSuffix: 'T' })}</span>
            </div>
            <div className={rowCls} title={`${fmtInt(ac.subContactBulkProdKg)} Kg`}>
              <span className={lblCls}>Sub-Cont.</span>
              <span className={valCls}>{formatWeight(ac.subContactBulkProdKg, { tonSuffix: 'T' })}</span>
            </div>
            <div className={rowCls}>
              <span className={lblCls}>Ratio</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                {prodInHousePct}%:{prodSubPct}%
              </span>
            </div>
            <div className="h-1 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              <div className="h-full bg-emerald-600" style={{ width: `${prodInHousePct}%` }} />
              <div className="h-full bg-amber-500" style={{ width: `${prodSubPct}%` }} />
            </div>
            <div className={rowCls} title={`${fmtInt(ac.sampleProdKg)} Kg`}>
              <span className="text-blue-700 dark:text-blue-400 truncate">Sample</span>
              <span className={valCls}>{formatWeight(ac.sampleProdKg, { tonSuffix: 'T' })}</span>
            </div>
          </div>
        </article>

        {/* 3. % ACHIEVEMENT */}
        <article className={cardCls}>
          <div className={hdrCls}>
            <div className="flex items-center gap-1 min-w-0">
              <Percent className="h-3 w-3 text-blue-700 dark:text-blue-400 shrink-0" />
              <h3 className={titleCls} title="% Achievement">Achieve</h3>
            </div>
            <span className={badgeCls}>Rate</span>
          </div>

          <div className={metricRowCls}>
            <div className={`${pctCls} text-blue-900 dark:text-blue-300`}>
              {achievementPct.toFixed(1)}%
            </div>
            <CircularProgressRing value={achievementPct} size={40} stroke={4} color={achvColor} />
          </div>

          <div className={footCls}>
            <div className={rowCls} title={prodPlanPair.title}>
              <span className={lblCls}>P/P</span>
              <span className={valCls}>{prodPlanPair.text}</span>
            </div>
            <div className={rowCls} title={`${fmtInt(ac.remainingKg)} Kg`}>
              <span className={lblCls}>Rem.</span>
              <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                {formatWeight(ac.remainingKg, { tonSuffix: 'T' })}
              </span>
            </div>
          </div>
        </article>

        {/* 4. EFFICIENCY */}
        <article className={cardCls}>
          <div className={hdrCls}>
            <div className="flex items-center gap-1 min-w-0">
              <Activity className="h-3 w-3 text-blue-700 dark:text-blue-400 shrink-0" />
              <h3 className={titleCls} title="Efficiency">Efficiency</h3>
            </div>
            <span className={badgeCls}>All</span>
          </div>

          <div className={metricRowCls}>
            <div className={`${pctCls} text-slate-900 dark:text-slate-100`}>
              {effPct.toFixed(2)}%
            </div>
            <MiniDialGauge
              value={effPct}
              target={ac.effTargetPct}
              color={effPct >= ac.effTargetPct ? '#059669' : '#1d4ed8'}
              compact
            />
          </div>

          <div className={footCls}>
            <div className={rowCls}>
              <span className={lblCls}>Target</span>
              <span className={valCls}>{ac.effTargetPct.toFixed(1)}%</span>
            </div>
            <div className={rowCls}>
              <span className={lblCls}>Var.</span>
              <span
                className={`font-mono tabular-nums font-semibold whitespace-nowrap shrink-0 ${
                  ac.effVariancePct >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {ac.effVariancePct >= 0 ? '+' : ''}
                {ac.effVariancePct.toFixed(1)}%
              </span>
            </div>
          </div>
        </article>

        {/* 5. CAPACITY */}
        <article className={cardCls}>
          <div className={hdrCls}>
            <div className="flex items-center gap-1 min-w-0">
              <Gauge className="h-3 w-3 text-blue-700 dark:text-blue-400 shrink-0" />
              <h3 className={titleCls} title="Capacity Utilization">Capacity</h3>
            </div>
            <span className={`rounded border px-1 py-0.5 text-[9px] font-semibold leading-none whitespace-nowrap shrink-0 ${capStatus.cls}`}>
              {capStatus.label}
            </span>
          </div>

          <div className={metricRowCls}>
            <div className={`${pctCls} text-slate-900 dark:text-slate-100`}>
              {capPct.toFixed(1)}%
            </div>
            <MiniDialGauge value={capPct} target={85} color={capStatus.color} compact />
          </div>

          <div className={footCls}>
            <div className={rowCls}>
              <span className={lblCls}>Avail.</span>
              <span className="font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap shrink-0">
                {capAvailPct.toFixed(1)}%
              </span>
            </div>
            <div className={rowCls} title={prodCapPair.title}>
              <span className={lblCls}>P/C</span>
              <span className={valCls}>{prodCapPair.text}</span>
            </div>
          </div>
        </article>

        {/* 6. IN-HOUSE M/C */}
        <article className={cardCls}>
          <div className={hdrCls}>
            <div className="flex items-center gap-1 min-w-0">
              <Cpu className="h-3 w-3 text-blue-700 dark:text-blue-400 shrink-0" />
              <h3 className={titleCls} title="In-House Machines">In-H M/C</h3>
            </div>
            <span
              className="rounded border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-1 py-0.5 text-[9px] font-semibold leading-none text-blue-700 dark:text-blue-300 whitespace-nowrap shrink-0 tabular-nums"
              title={`${data.machines.running} Active Machines`}
            >
              {data.machines.running} On
            </span>
          </div>

          <div className={metricRowCls}>
            <div className={`${pctCls} text-slate-900 dark:text-slate-100`}>
              {mcPct.toFixed(1)}%
            </div>
            <MiniDialGauge value={mcPct} target={85} color="#1d4ed8" compact />
          </div>

          <div className={footCls}>
            <div className={rowCls}>
              <span className={lblCls}>Bulk/Smp</span>
              <span className={valCls}>
                {ac.runningBulkMc}/{ac.runningSampleMc}
              </span>
            </div>
            <div className={rowCls}>
              <span className={lblCls}>Tot/Idle</span>
              <span className="font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                {data.machines.total} ({data.machines.idle})
              </span>
            </div>
          </div>
        </article>

        {/* 7. QUALITY */}
        <article className={cardCls}>
          <div className={hdrCls}>
            <div className="flex items-center gap-1 min-w-0">
              <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h3 className={titleCls} title="Quality Pass Rate">Quality</h3>
            </div>
            <span className={`rounded border px-1 py-0.5 text-[9px] font-semibold leading-none whitespace-nowrap shrink-0 ${qualityStatus.cls}`}>
              {qualityStatus.label}
            </span>
          </div>

          <div className={metricRowCls}>
            <div className={`${pctCls} text-emerald-700 dark:text-emerald-400`}>
              {passPct.toFixed(1)}%
            </div>
            <MiniDialGauge value={passPct} target={96} color={qualityStatus.color} compact />
          </div>

          <div className={footCls}>
            <div className={rowCls}>
              <span className={lblCls}>Pass</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                {passPct.toFixed(1)}%
              </span>
            </div>
            <div className={rowCls} title={`Reject ${data.primary.rejectPct.toFixed(2)}% / Hold ${ac.holdPct.toFixed(2)}%`}>
              <span className={lblCls}>Rej/Hld</span>
              <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap shrink-0">
                {data.primary.rejectPct.toFixed(2)}/{ac.holdPct.toFixed(2)}%
              </span>
            </div>
          </div>
        </article>
      </div>

      {/* Bottom Live Ledger & Pending Floors Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
            <span>Production Ledger:</span>
            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {fmtInt(ac.ledgerRowCount)}
            </strong>
            <span className="text-slate-500">records loaded</span>
          </span>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 hover:text-blue-700 dark:hover:text-blue-300 transition-colors"
            title="Refresh ledger summary"
          >
            <RefreshCw className="h-3.5 w-3.5 text-slate-400" />
            <span>Last Updated:</span>
            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {lastUpdated}
            </strong>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
              <span className="text-slate-600 dark:text-slate-300">Floor Update:</span>
              <strong className="font-mono tabular-nums font-semibold text-blue-900 dark:text-blue-300">
                {ac.floorUpdate.updatedCount}/{ac.floorUpdate.totalUnits}
              </strong>
            </span>

            {ac.floorUpdate.pendingUnits.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-semibold whitespace-nowrap">
                  <Clock className="h-3.5 w-3.5" />
                  Pending ({ac.floorUpdate.pendingUnits.length}):
                </span>
                {ac.floorUpdate.pendingUnits.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => onNavigate('production_ledger', unit)}
                    className="rounded-md border border-amber-300/90 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/50 px-2 py-0.5 text-[10.5px] font-semibold leading-tight text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors whitespace-nowrap"
                    title={`Open Production Ledger filtered to ${unit}`}
                  >
                    {formatFloorLabel(unit)}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('production_ledger')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-2.5 py-1 text-xs font-semibold text-blue-900 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors whitespace-nowrap shrink-0"
        >
          Open Production Ledger
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </section>
  );
}
