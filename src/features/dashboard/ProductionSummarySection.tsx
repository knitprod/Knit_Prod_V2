import {
  Activity,
  BarChart3,
  Calendar,
  Factory,
  Gauge,
  PauseCircle,
  Trash2,
  UserX,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatWeight } from '../../../shared/constants.ts';
import type { DashboardV2Payload, UnitSummaryMetric } from '../../../shared/types.ts';

function fmtDateLabel(dateFrom: string | null, dateTo: string | null, fallbackMax: string | null): string {
  const fmtOne = (iso: string) => {
    const dt = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  };
  if (dateFrom && dateTo) {
    return dateFrom === dateTo ? fmtOne(dateFrom) : `${fmtOne(dateFrom)} – ${fmtOne(dateTo)}`;
  }
  if (dateFrom) return `From ${fmtOne(dateFrom)}`;
  if (dateTo) return `Up to ${fmtOne(dateTo)}`;
  return fallbackMax ? fmtOne(fallbackMax) : 'All Dates';
}

function fmtBarTop(value: unknown): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n >= 10_000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}T`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

function fmtMatrixQty(kg: number): string {
  if (!Number.isFinite(kg) || kg === 0) return '0';
  if (Math.abs(kg) >= 10_000) return `${(kg / 1000).toFixed(1)}T`;
  return Math.round(kg).toLocaleString('en-US');
}

interface TooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string;
}

const SWATCH_OVERRIDE: Record<string, string> = {
  '#0f2f5f': '#60a5fa',
  '#1e3a8a': '#60a5fa',
};

function ChartTooltip({
  active,
  payload,
  label,
  valueFormatter,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  valueFormatter: (value: number, name: string) => string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-lg min-w-[160px]">
      {label && (
        <div className="text-[11px] font-semibold text-slate-900 dark:text-white pb-1.5 mb-1.5 border-b border-slate-100 dark:border-slate-800">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const name = String(entry.name ?? entry.dataKey ?? '');
          const rawColor = String(entry.color ?? '#3b82f6');
          const dotColor = SWATCH_OVERRIDE[rawColor.toLowerCase()] ?? rawColor;
          return (
            <div key={`${name}-${idx}`} className="flex items-center justify-between gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-medium">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: dotColor }}
                />
                {name}
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                {valueFormatter(Number(entry.value ?? 0), name)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DiamondDot(props: { cx?: number; cy?: number; fill?: string }) {
  const { cx, cy, fill = '#f59e0b' } = props;
  if (typeof cx !== 'number' || typeof cy !== 'number') return null;
  const r = 4.5;
  return (
    <polygon
      points={`${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`}
      fill={fill}
      stroke="#1e3a8a"
      strokeWidth={1.5}
    />
  );
}

function PctCalloutLabel(props: { x?: number | string; y?: number | string; value?: unknown }) {
  const x = Number(props.x);
  const y = Number(props.y);
  const val = Number(props.value ?? 0);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const txt = `${Math.round(val)}%`;
  const w = txt.length >= 4 ? 32 : 26;
  return (
    <g transform={`translate(${x - w / 2}, ${y - 22})`}>
      <rect
        width={w}
        height={15}
        rx={4}
        fill="#ffffff"
        stroke="#cbd5e1"
        strokeWidth={1}
      />
      <text
        x={w / 2}
        y={10.5}
        textAnchor="middle"
        fill="#0f172a"
        fontSize={9}
        fontWeight={700}
        fontFamily="var(--font-mono)"
      >
        {txt}
      </text>
    </g>
  );
}

function CardShell({
  icon: Icon,
  title,
  subtitle,
  dateBadge,
  rightBadge,
  metaLeft,
  metaRight,
  children,
}: {
  icon: typeof BarChart3;
  title: string;
  subtitle: string;
  dateBadge: string;
  rightBadge: string;
  metaLeft?: string;
  metaRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] overflow-hidden flex flex-col">
      {/* Executive Navy/Slate Card Header */}
      <div className="bg-blue-950 dark:bg-[#14223a] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-blue-900/60 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-7 w-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
            <Icon className="h-3.5 w-3.5 text-blue-200" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h4 className="font-display text-[13px] font-semibold leading-tight truncate">
                {title}
              </h4>
              <span className="hidden xl:inline-flex items-center gap-1 rounded bg-white/10 px-1.5 py-0.5 text-[9.5px] font-medium text-blue-100 whitespace-nowrap shrink-0">
                <Calendar className="h-2.5 w-2.5" />
                {dateBadge}
              </span>
            </div>
            <p className="text-[10.5px] text-blue-200/80 truncate">{subtitle}</p>
          </div>
        </div>
        <span className="rounded-md bg-white/12 border border-white/20 px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums text-white whitespace-nowrap shrink-0">
          {rightBadge}
        </span>
      </div>

      {/* Subtle Sub-bar */}
      {(metaLeft || metaRight) && (
        <div className="px-3.5 py-1.5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
          <span className="font-semibold text-blue-900 dark:text-blue-300">{metaLeft}</span>
          <div className="flex flex-wrap items-center gap-2.5 text-slate-600 dark:text-slate-300">
            {metaRight}
          </div>
        </div>
      )}

      <div className="p-3 flex-1 flex flex-col justify-between gap-3">{children}</div>
    </article>
  );
}

function LegendDot({ color, label, line }: { color: string; label: string; line?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-medium whitespace-nowrap">
      {line ? (
        <span className="inline-block h-0.5 w-3 rounded-full" style={{ backgroundColor: color }} />
      ) : (
        <span className="inline-block h-2 w-2 rounded-[2px]" style={{ backgroundColor: color }} />
      )}
      {label}
    </span>
  );
}

export function ProductionSummarySection({ data }: { data: DashboardV2Payload }) {
  const units: UnitSummaryMetric[] = data.unitSummarySeries ?? [];
  const inHouseCount = units.filter((u) => !u.isSubContact).length;
  const dateLabel = fmtDateLabel(
    data.filters.dateFrom,
    data.filters.dateTo,
    data.activeCards.floorUpdate.referenceDate || data.filterOptions.maxDate
  );

  const totalProd = data.activeCards.bulkProdKg || data.primary.totalProductionKg;
  const totalHold = data.quality.holdKg;
  const totalWastage = data.quality.rejectKg + data.quality.jhuteKg;
  const totalAbsent = data.attendance.absent;

  return (
    <section className="space-y-3.5">
      {/* Photo 4: Production Summary Banner (V2 Deep Navy/Slate Theme) */}
      <div className="rounded-xl border border-blue-900/40 dark:border-slate-700 bg-gradient-to-r from-blue-950 via-blue-900 to-slate-900 dark:from-[#0f1d33] dark:via-[#142642] dark:to-[#0f172a] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="h-7 w-7 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
            <Factory className="h-4 w-4 text-blue-200" />
          </span>
          <h3 className="font-display text-[15px] font-semibold tracking-tight truncate">
            Production Summary
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 border border-white/15 px-2.5 py-1 font-medium text-blue-50 whitespace-nowrap">
            Sample: <strong className="font-mono tabular-nums">{formatWeight(data.activeCards.sampleProdKg)}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 border border-white/15 px-2.5 py-1 font-medium text-blue-50 whitespace-nowrap">
            <Calendar className="h-3 w-3 text-blue-200" />
            {dateLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white text-blue-950 dark:bg-blue-500/20 dark:text-blue-200 dark:border dark:border-blue-400/30 px-2.5 py-1 font-semibold whitespace-nowrap">
            {data.cardMode === 'trend_7d'
              ? `${data.filters.unit ?? ''} · Last ${units.length} Dates`
              : `${inHouseCount} In-House Units`}
          </span>
        </div>
      </div>

      {/* Photo 5: Row 1 — Production Unitwise | Efficiency % | Capacity Utilization % */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {/* 1. Production Unitwise */}
        <CardShell
          icon={BarChart3}
          title="Production Unitwise"
          subtitle="Target vs Bulk Output vs Sample"
          dateBadge={dateLabel}
          rightBadge={`Prod: ${formatWeight(totalProd)}`}
          metaLeft="Unit Metrics"
          metaRight={
            <>
              <LegendDot color="#0f2f5f" label="Target Bulk" />
              <LegendDot color="#2563eb" label="Bulk Prod" />
              <LegendDot color="#059669" label="Sample" />
            </>
          }
        >
          <div className="overflow-x-auto">
            <div className="h-52 min-w-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={units} margin={{ top: 18, right: 6, left: -12, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 9.5, fill: '#64748b' }}
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                    height={40}
                  />
                  <YAxis
                    tick={{ fontSize: 9.5, fill: '#64748b' }}
                    tickFormatter={(v) => (v >= 10_000 ? `${(v / 1000).toFixed(0)}T` : String(v))}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                    content={
                      <ChartTooltip
                        valueFormatter={(val) => formatWeight(val)}
                      />
                    }
                  />
                  <Bar dataKey="targetBulkKg" name="Target Bulk" fill="#0f2f5f" radius={[3, 3, 0, 0]} maxBarSize={14}>
                    <LabelList dataKey="targetBulkKg" position="top" formatter={fmtBarTop} style={{ fontSize: 8.5, fill: '#475569', fontFamily: 'var(--font-mono)' }} />
                  </Bar>
                  <Bar dataKey="bulkProdKg" name="Bulk Prod" fill="#2563eb" radius={[3, 3, 0, 0]} maxBarSize={14}>
                    <LabelList dataKey="bulkProdKg" position="top" formatter={fmtBarTop} style={{ fontSize: 8.5, fill: '#1d4ed8', fontFamily: 'var(--font-mono)' }} />
                  </Bar>
                  <Bar dataKey="sampleProdKg" name="Sample" fill="#059669" radius={[3, 3, 0, 0]} maxBarSize={14}>
                    <LabelList dataKey="sampleProdKg" position="top" formatter={fmtBarTop} style={{ fontSize: 8.5, fill: '#047857', fontFamily: 'var(--font-mono)' }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </CardShell>

        {/* 2. Efficiency % */}
        <CardShell
          icon={Activity}
          title="Efficiency %"
          subtitle="Output vs Planned Capacity"
          dateBadge={dateLabel}
          rightBadge={`Overall: ${data.primary.efficiencyPct.toFixed(2)}%`}
          metaLeft={`Target Standard: ${data.activeCards.effTargetPct.toFixed(1)}%`}
          metaRight={<LegendDot color="#1e3a8a" label="Efficiency Trend" line />}
        >
          <div className="overflow-x-auto">
            <div className="h-52 min-w-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={units} margin={{ top: 26, right: 16, left: -12, bottom: 20 }}>
                  <defs>
                    <linearGradient id="effFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1e3a8a" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#1e3a8a" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 9.5, fill: '#64748b' }}
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                    height={40}
                  />
                  <YAxis
                    tick={{ fontSize: 9.5, fill: '#64748b' }}
                    tickFormatter={(v) => `${v}%`}
                    domain={[0, (dataMax: number) => Math.max(100, Math.ceil(dataMax / 20) * 20)]}
                  />
                  <Tooltip
                    content={
                      <ChartTooltip
                        valueFormatter={(val) => `${val.toFixed(1)}%`}
                      />
                    }
                  />
                  <Area
                    type="linear"
                    dataKey="efficiencyPct"
                    stroke="#1e3a8a"
                    strokeWidth={2}
                    fill="url(#effFill)"
                    dot={<DiamondDot fill="#f59e0b" />}
                    activeDot={{ r: 5 }}
                  >
                    <LabelList dataKey="efficiencyPct" content={<PctCalloutLabel />} />
                  </Area>
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </CardShell>

        {/* 3. Capacity Utilization % */}
        <CardShell
          icon={Gauge}
          title="Capacity Utilization %"
          subtitle="Daily Asset Workload Rate"
          dateBadge={dateLabel}
          rightBadge={`Overall: ${data.activeCards.capacityUtilizationPct.toFixed(2)}%`}
          metaLeft="Asset Load Standard: 80%"
          metaRight={<LegendDot color="#1e3a8a" label="Utilization Trend" line />}
        >
          <div className="overflow-x-auto">
            <div className="h-52 min-w-[360px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={units} margin={{ top: 26, right: 16, left: -12, bottom: 20 }}>
                  <defs>
                    <linearGradient id="capFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 9.5, fill: '#64748b' }}
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                    height={40}
                  />
                  <YAxis
                    tick={{ fontSize: 9.5, fill: '#64748b' }}
                    tickFormatter={(v) => `${v}%`}
                    domain={[0, 100]}
                  />
                  <Tooltip
                    content={
                      <ChartTooltip
                        valueFormatter={(val) => `${val.toFixed(1)}%`}
                      />
                    }
                  />
                  <Area
                    type="linear"
                    dataKey="capacityUtilizationPct"
                    stroke="#1e3a8a"
                    strokeWidth={2}
                    fill="url(#capFill)"
                    dot={<DiamondDot fill="#38bdf8" />}
                    activeDot={{ r: 5 }}
                  >
                    <LabelList dataKey="capacityUtilizationPct" content={<PctCalloutLabel />} />
                  </Area>
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </CardShell>
      </div>

      {/* Photo 6: Row 2 — Hold Summary | Wastage Summary | Absent Summary (Combo Charts + Matrix Tables) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        {/* 4. Hold Summary */}
        <CardShell
          icon={PauseCircle}
          title="Hold Summary"
          subtitle="Quality Hold Quantity & Rate %"
          dateBadge={dateLabel}
          rightBadge={`Hold: ${formatWeight(totalHold)}`}
          metaLeft="Unit Breakdown"
          metaRight={
            <>
              <LegendDot color="#0f2f5f" label="Hold (Kg)" />
              <LegendDot color="#d97706" label="Hold %" line />
            </>
          }
        >
          <div className="overflow-x-auto">
            <div className="h-44 min-w-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={units} margin={{ top: 10, right: 6, left: -14, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 9, fill: '#64748b' }} interval={0} hide />
                  <YAxis yAxisId="left" tick={{ fontSize: 9.5, fill: '#64748b' }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9.5, fill: '#d97706' }} tickFormatter={(v) => `${v}%`} hide />
                  <Tooltip
                    cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                    content={
                      <ChartTooltip
                        valueFormatter={(val, name) =>
                          name.includes('%') ? `${val.toFixed(2)}%` : formatWeight(val)
                        }
                      />
                    }
                  />
                  <Bar yAxisId="left" dataKey="holdKg" name="Hold (Kg)" fill="#0f2f5f" radius={[3, 3, 0, 0]} maxBarSize={18} />
                  <Line yAxisId="right" type="linear" dataKey="holdPct" name="Hold %" stroke="#d97706" strokeWidth={2} dot={{ r: 3, fill: '#d97706' }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[10.5px] font-mono tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="sticky left-0 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 text-left font-sans font-semibold border-r border-slate-200 dark:border-slate-800">
                    Unit
                  </th>
                  {units.map((u) => (
                    <th key={u.unit} className="px-2 py-1.5 text-center font-sans font-semibold whitespace-nowrap">
                      {u.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                <tr>
                  <td className="sticky left-0 bg-white dark:bg-[#0f1623] px-2 py-1 font-sans font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800">
                    Hold
                  </td>
                  {units.map((u) => (
                    <td key={u.unit} className="px-2 py-1 text-center text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {fmtMatrixQty(u.holdKg)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="sticky left-0 bg-white dark:bg-[#0f1623] px-2 py-1 font-sans font-semibold text-amber-700 dark:text-amber-400 border-r border-slate-200 dark:border-slate-800">
                    Hold %
                  </td>
                  {units.map((u) => (
                    <td key={u.unit} className="px-2 py-1 text-center text-amber-700 dark:text-amber-400 whitespace-nowrap">
                      {u.holdPct.toFixed(2)}%
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </CardShell>

        {/* 5. Wastage Summary */}
        <CardShell
          icon={Trash2}
          title="Wastage Summary"
          subtitle="Reject & Jhute / Cut Pieces"
          dateBadge={dateLabel}
          rightBadge={formatWeight(totalWastage)}
          metaLeft=""
          metaRight={
            <>
              <LegendDot color="#0f2f5f" label="Reject" />
              <LegendDot color="#059669" label="Jhute/Cutpcs" />
              <LegendDot color="#d97706" label="Reject%" line />
              <LegendDot color="#2563eb" label="Jhute%" line />
            </>
          }
        >
          <div className="overflow-x-auto">
            <div className="h-44 min-w-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={units} margin={{ top: 10, right: 6, left: -14, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 9, fill: '#64748b' }} interval={0} hide />
                  <YAxis yAxisId="left" tick={{ fontSize: 9.5, fill: '#64748b' }} hide />
                  <YAxis yAxisId="right" tick={{ fontSize: 9.5, fill: '#2563eb' }} tickFormatter={(v) => `${Number(v).toFixed(2)}%`} />
                  <Tooltip
                    cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                    content={
                      <ChartTooltip
                        valueFormatter={(val, name) =>
                          name.includes('%') ? `${val.toFixed(2)}%` : formatWeight(val)
                        }
                      />
                    }
                  />
                  <Bar yAxisId="left" dataKey="rejectKg" name="Reject" fill="#0f2f5f" radius={[3, 3, 0, 0]} maxBarSize={12} />
                  <Bar yAxisId="left" dataKey="jhuteKg" name="Jhute/Cutpcs" fill="#059669" radius={[3, 3, 0, 0]} maxBarSize={12} />
                  <Line yAxisId="right" type="linear" dataKey="rejectPct" name="Reject%" stroke="#d97706" strokeWidth={2} dot={{ r: 2.5, fill: '#d97706' }} />
                  <Line yAxisId="right" type="linear" dataKey="jhutePct" name="Jhute%" stroke="#2563eb" strokeWidth={2} dot={{ r: 2.5, fill: '#2563eb' }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[10.5px] font-mono tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="sticky left-0 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 text-left font-sans font-semibold border-r border-slate-200 dark:border-slate-800">
                    Metric
                  </th>
                  {units.map((u) => (
                    <th key={u.unit} className="px-2 py-1.5 text-center font-sans font-semibold whitespace-nowrap">
                      {u.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                <tr>
                  <td className="sticky left-0 bg-white dark:bg-[#0f1623] px-2 py-1 font-sans font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800">
                    Reject
                  </td>
                  {units.map((u) => (
                    <td key={u.unit} className="px-2 py-1 text-center text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {fmtMatrixQty(u.rejectKg)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="sticky left-0 bg-white dark:bg-[#0f1623] px-2 py-1 font-sans font-semibold text-emerald-700 dark:text-emerald-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    Jhute/Cut
                  </td>
                  {units.map((u) => (
                    <td key={u.unit} className="px-2 py-1 text-center text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      {fmtMatrixQty(u.jhuteKg)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="sticky left-0 bg-white dark:bg-[#0f1623] px-2 py-1 font-sans font-semibold text-amber-700 dark:text-amber-400 border-r border-slate-200 dark:border-slate-800">
                    Reject%
                  </td>
                  {units.map((u) => (
                    <td key={u.unit} className="px-2 py-1 text-center text-amber-700 dark:text-amber-400 whitespace-nowrap">
                      {u.rejectPct.toFixed(2)}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="sticky left-0 bg-white dark:bg-[#0f1623] px-2 py-1 font-sans font-semibold text-blue-700 dark:text-blue-400 border-r border-slate-200 dark:border-slate-800">
                    Jhute%
                  </td>
                  {units.map((u) => (
                    <td key={u.unit} className="px-2 py-1 text-center text-blue-700 dark:text-blue-400 whitespace-nowrap">
                      {u.jhutePct.toFixed(2)}%
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </CardShell>

        {/* 6. Absent Summary */}
        <CardShell
          icon={UserX}
          title="Absent Summary"
          subtitle="Workforce Absenteeism & Rate %"
          dateBadge={dateLabel}
          rightBadge={`Absent: ${totalAbsent.toLocaleString('en-US')} Pers.`}
          metaLeft="Unit Absenteeism"
          metaRight={
            <>
              <LegendDot color="#0f2f5f" label="Absenteeism" />
              <LegendDot color="#d97706" label="Rate %" line />
            </>
          }
        >
          <div className="overflow-x-auto">
            <div className="h-44 min-w-[340px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={units} margin={{ top: 10, right: 6, left: -18, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 9, fill: '#64748b' }} interval={0} hide />
                  <YAxis yAxisId="left" tick={{ fontSize: 9.5, fill: '#64748b' }} allowDecimals={false} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9.5, fill: '#d97706' }} tickFormatter={(v) => `${v}%`} hide />
                  <Tooltip
                    cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                    content={
                      <ChartTooltip
                        valueFormatter={(val, name) =>
                          name.includes('%')
                            ? `${val.toFixed(2)}%`
                            : `${val.toLocaleString('en-US')} Pers.`
                        }
                      />
                    }
                  />
                  <Bar yAxisId="left" dataKey="absent" name="Absenteeism" fill="#0f2f5f" radius={[3, 3, 0, 0]} maxBarSize={18} />
                  <Line yAxisId="right" type="linear" dataKey="absentPct" name="Rate %" stroke="#d97706" strokeWidth={2} dot={{ r: 3, fill: '#d97706' }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[10.5px] font-mono tabular-nums">
              <thead className="bg-slate-50 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="sticky left-0 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 text-left font-sans font-semibold border-r border-slate-200 dark:border-slate-800">
                    Unit
                  </th>
                  {units.map((u) => (
                    <th key={u.unit} className="px-2 py-1.5 text-center font-sans font-semibold whitespace-nowrap">
                      {u.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                <tr>
                  <td className="sticky left-0 bg-white dark:bg-[#0f1623] px-2 py-1 font-sans font-semibold text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    Absent
                  </td>
                  {units.map((u) => (
                    <td key={u.unit} className="px-2 py-1 text-center text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {u.absent}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="sticky left-0 bg-white dark:bg-[#0f1623] px-2 py-1 font-sans font-semibold text-amber-700 dark:text-amber-400 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                    Rate %
                  </td>
                  {units.map((u) => (
                    <td key={u.unit} className="px-2 py-1 text-center text-amber-700 dark:text-amber-400 whitespace-nowrap">
                      {u.absentPct.toFixed(2)}%
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </CardShell>
      </div>
    </section>
  );
}
