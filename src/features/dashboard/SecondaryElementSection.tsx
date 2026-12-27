import { useState } from 'react';
import {
  Box,
  Calendar,
  Disc,
  Droplet,
  Layers,
  Maximize2,
  Minimize2,
  Tag,
  Wrench,
  Cpu,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardV2Payload, SecondaryElementUnitMetric } from '../../../shared/types.ts';

function fmtDateLabel(
  dateFrom: string | null,
  dateTo: string | null,
  fallbackMax: string | null
): string {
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

function SecondaryTooltip({
  active,
  payload,
  label,
  unitSuffix = '',
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  unitSuffix?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-lg min-w-[145px]">
      {label && (
        <div className="text-[11px] font-semibold text-slate-900 dark:text-white pb-1 mb-1 border-b border-slate-100 dark:border-slate-800">
          {label}
        </div>
      )}
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const name = String(entry.name ?? entry.dataKey ?? '');
          const rawColor = String(entry.color ?? '#3b82f6');
          const dotColor = SWATCH_OVERRIDE[rawColor.toLowerCase()] ?? rawColor;
          const numVal = Number(entry.value ?? 0);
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
                {numVal.toLocaleString('en-US')}
                {unitSuffix ? ` ${unitSuffix}` : ''}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PointCallout(props: { x?: number | string; y?: number | string; value?: unknown }) {
  const x = Number(props.x);
  const y = Number(props.y);
  const val = Number(props.value ?? 0);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const txt = Number.isInteger(val) ? String(val) : val.toFixed(1);
  const w = Math.max(18, txt.length * 6 + 10);
  return (
    <g transform={`translate(${x - w / 2}, ${y - 21})`}>
      <rect width={w} height={14} rx={4} fill="#eff6ff" stroke="#bfdbfe" strokeWidth={1} />
      <text
        x={w / 2}
        y={10}
        textAnchor="middle"
        fill="#1e3a8a"
        fontSize={8.5}
        fontWeight={700}
        fontFamily="var(--font-mono)"
      >
        {txt}
      </text>
    </g>
  );
}

function LegendSwatch({ color, label, line }: { color: string; label: string; line?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
      {line ? (
        <span className="inline-block h-0.5 w-3 rounded-full" style={{ backgroundColor: color }} />
      ) : (
        <span className="inline-block h-2 w-2 rounded-[2px]" style={{ backgroundColor: color }} />
      )}
      {label}
    </span>
  );
}

function ElementCard({
  icon: Icon,
  title,
  badge,
  subLeft,
  subRight,
  footLeft,
  footRight,
  footRightCls = 'text-slate-900 dark:text-slate-100',
  children,
}: {
  icon: typeof Wrench;
  title: string;
  badge: string;
  subLeft: string;
  subRight: React.ReactNode;
  footLeft: React.ReactNode;
  footRight: React.ReactNode;
  footRightCls?: string;
  children: React.ReactNode;
}) {
  return (
    <article className="min-w-0 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] overflow-hidden flex flex-col">
      <div className="bg-blue-950 dark:bg-[#14223a] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-blue-900/60 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-6 w-6 rounded-md bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
            <Icon className="h-3.5 w-3.5 text-blue-200" />
          </span>
          <h4 className="font-display text-[12.5px] font-semibold truncate">{title}</h4>
        </div>
        <span className="rounded-md bg-white/12 border border-white/20 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-white whitespace-nowrap shrink-0">
          {badge}
        </span>
      </div>

      <div className="px-3.5 py-1.5 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/40 flex items-center justify-between gap-2 text-[10px]">
        <span className="text-slate-500 dark:text-slate-400 truncate">{subLeft}</span>
        <div className="flex items-center gap-2 shrink-0">{subRight}</div>
      </div>

      <div className="p-2.5 flex-1">{children}</div>

      <div className="px-3.5 py-2 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/30 flex items-center justify-between gap-2 text-[10.5px]">
        <span className="text-slate-600 dark:text-slate-300 font-medium">{footLeft}</span>
        <span className={`font-mono tabular-nums font-semibold ${footRightCls}`}>{footRight}</span>
      </div>
    </article>
  );
}

export function SecondaryElementSection({ data }: { data: DashboardV2Payload }) {
  const [spareExpanded, setSpareExpanded] = useState(false);
  const sec = data.secondaryConsumption;
  const units: SecondaryElementUnitMetric[] = sec?.units ?? [];
  const totals = sec?.totals ?? {
    needleBroken: 0,
    needleSetChange: 0,
    sinkerBroken: 0,
    sinkerSetChange: 0,
    oilLtr: 0,
    oilAvgLtr: 0,
    beltBroken: 0,
  };
  const spare = sec?.spareParts ?? {
    totalQty: 0,
    uniqueTypes: 0,
    topPartName: null,
    topPartQty: 0,
    items: [],
  };

  const dateLabel = fmtDateLabel(
    data.filters.dateFrom,
    data.filters.dateTo,
    data.activeCards.floorUpdate.referenceDate || data.filterOptions.maxDate
  );

  const beltStatus = totals.beltBroken === 0 ? 'Optimal' : totals.beltBroken <= 3 ? 'Watch' : 'High';
  const beltStatusCls =
    totals.beltBroken === 0
      ? 'text-emerald-700 dark:text-emerald-400'
      : totals.beltBroken <= 3
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-rose-600 dark:text-rose-400';

  return (
    <section className="space-y-3.5">
      {/* Banner Header */}
      <div className="rounded-xl border border-blue-900/40 dark:border-slate-700 bg-gradient-to-r from-blue-950 via-blue-900 to-slate-900 dark:from-[#0f1d33] dark:via-[#142642] dark:to-[#0f172a] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="h-7 w-7 rounded-lg bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
            <Wrench className="h-4 w-4 text-blue-200" />
          </span>
          <h3 className="font-display text-[15px] font-semibold tracking-tight truncate">
            Secondary Element Consumption
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 border border-white/15 px-2.5 py-1 font-medium text-blue-50 whitespace-nowrap">
            <Box className="h-3 w-3 text-amber-300" />
            Spare Parts:{' '}
            <strong className="font-mono tabular-nums">{spare.totalQty.toLocaleString('en-US')} pcs</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 border border-white/15 px-2.5 py-1 font-medium text-blue-50 whitespace-nowrap">
            <Calendar className="h-3 w-3 text-blue-200" />
            {dateLabel}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white text-blue-950 dark:bg-blue-500/20 dark:text-blue-200 dark:border dark:border-blue-400/30 px-2.5 py-1 font-semibold whitespace-nowrap">
            {data.cardMode === 'trend_7d'
              ? `${data.filters.unit ?? ''} · Last ${units.length} Dates`
              : `${units.length} In-House Units`}
          </span>
        </div>
      </div>

      {/* 4 Unit-Wise Chart Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* 1. Needle Broken (pcs) */}
        <ElementCard
          icon={Wrench}
          title="Needle Broken (pcs)"
          badge={`Tot: ${totals.needleBroken.toLocaleString('en-US')} pcs`}
          subLeft="Left: Broken • Right: Set Chg"
          subRight={
            <>
              <LegendSwatch color="#d97706" label="Set" />
              <LegendSwatch color="#1e3a8a" label="Broken" line />
            </>
          }
          footLeft={
            <>
              Set: <strong className="font-mono tabular-nums">{totals.needleSetChange}</strong>
              {' · '}
              <strong className="font-mono tabular-nums">{(totals.kgPerNeedle ?? 0).toLocaleString('en-US')}</strong> Kg/N
            </>
          }
          footRight={`Broken: ${totals.needleBroken.toLocaleString('en-US')}`}
          footRightCls="text-blue-900 dark:text-blue-300"
        >
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={units} margin={{ top: 22, right: 6, left: -18, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 9, fill: '#64748b' }}
                  interval={0}
                  angle={-28}
                  textAnchor="end"
                  height={38}
                />
                <YAxis yAxisId="left" tick={{ fontSize: 9.5, fill: '#64748b' }} allowDecimals={false} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9, fill: '#d97706' }} allowDecimals={false} width={30} />
                <Tooltip content={<SecondaryTooltip unitSuffix="pcs" />} />
                <Bar yAxisId="right" dataKey="needleSetChange" name="Set Change" fill="#d97706" radius={[2, 2, 0, 0]} maxBarSize={14} />
                <Line
                  yAxisId="left"
                  type="linear"
                  dataKey="needleBroken"
                  name="Broken"
                  stroke="#1e3a8a"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#1e3a8a' }}
                >
                  <LabelList dataKey="needleBroken" content={<PointCallout />} />
                </Line>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ElementCard>

        {/* 2. Sinker Broken (pcs) */}
        <ElementCard
          icon={Disc}
          title="Sinker Broken (pcs)"
          badge={`Tot: ${totals.sinkerBroken.toLocaleString('en-US')} pcs`}
          subLeft="Left: Broken • Right: Set Chg"
          subRight={
            <>
              <LegendSwatch color="#0284c7" label="Set" />
              <LegendSwatch color="#0f2f5f" label="Broken" line />
            </>
          }
          footLeft={
            <>
              Set: <strong className="font-mono tabular-nums">{totals.sinkerSetChange}</strong>
              {' · '}
              <strong className="font-mono tabular-nums">{(totals.kgPerSinker ?? 0).toLocaleString('en-US')}</strong> Kg/S
            </>
          }
          footRight={`Broken: ${totals.sinkerBroken.toLocaleString('en-US')}`}
          footRightCls="text-blue-900 dark:text-blue-300"
        >
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={units} margin={{ top: 22, right: 6, left: -18, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 9, fill: '#64748b' }}
                  interval={0}
                  angle={-28}
                  textAnchor="end"
                  height={38}
                />
                <YAxis yAxisId="left" tick={{ fontSize: 9.5, fill: '#64748b' }} allowDecimals={false} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 9, fill: '#0284c7' }} allowDecimals={false} width={30} />
                <Tooltip content={<SecondaryTooltip unitSuffix="pcs" />} />
                <Bar yAxisId="right" dataKey="sinkerSetChange" name="Set Change" fill="#0284c7" radius={[2, 2, 0, 0]} maxBarSize={14} />
                <Line
                  yAxisId="left"
                  type="linear"
                  dataKey="sinkerBroken"
                  name="Broken"
                  stroke="#0f2f5f"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#0f2f5f' }}
                >
                  <LabelList dataKey="sinkerBroken" content={<PointCallout />} />
                </Line>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </ElementCard>

        {/* 3. Oil Consumption (Ltr) */}
        <ElementCard
          icon={Droplet}
          title="Oil Consumption (Ltr)"
          badge={`Tot: ${totals.oilLtr.toLocaleString('en-US')} Ltr`}
          subLeft="Lubrication Oil Consumption"
          subRight={<LegendSwatch color="#2563eb" label="Oil (Ltr)" line />}
          footLeft={
            <>
              Avg: <strong className="font-mono tabular-nums">{totals.oilAvgLtr.toFixed(1)} Ltr</strong>
              {' · '}
              <strong className="font-mono tabular-nums">{(totals.kgPerLtr ?? 0).toLocaleString('en-US')}</strong> Kg/L
            </>
          }
          footRight={`Total: ${totals.oilLtr.toLocaleString('en-US')} Ltr`}
          footRightCls="text-blue-700 dark:text-blue-400"
        >
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={units} margin={{ top: 22, right: 12, left: -18, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 9, fill: '#64748b' }}
                  interval={0}
                  angle={-28}
                  textAnchor="end"
                  height={38}
                />
                <YAxis tick={{ fontSize: 9.5, fill: '#64748b' }} allowDecimals={false} />
                <Tooltip content={<SecondaryTooltip unitSuffix="Ltr" />} />
                <Line
                  type="linear"
                  dataKey="oilLtr"
                  name="Oil"
                  stroke="#2563eb"
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: '#2563eb' }}
                >
                  <LabelList dataKey="oilLtr" content={<PointCallout />} />
                </Line>
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ElementCard>

        {/* 4. Belt Broken (pcs) */}
        <ElementCard
          icon={Layers}
          title="Belt Broken (pcs)"
          badge={`Tot: ${totals.beltBroken.toLocaleString('en-US')} pcs`}
          subLeft="Replacement Belt Consumption"
          subRight={<LegendSwatch color="#059669" label="Broken (pcs)" line />}
          footLeft={
            <>
              <strong className="font-mono tabular-nums">{(totals.kgPerBelt ?? 0).toLocaleString('en-US')}</strong> Kg/Belt
              {' · '}
              Total: <strong className="font-mono tabular-nums">{totals.beltBroken.toLocaleString('en-US')}</strong>
            </>
          }
          footRight={`Status: ${beltStatus}`}
          footRightCls={beltStatusCls}
        >
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={units} margin={{ top: 22, right: 12, left: -18, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 9, fill: '#64748b' }}
                  interval={0}
                  angle={-28}
                  textAnchor="end"
                  height={38}
                />
                <YAxis tick={{ fontSize: 9.5, fill: '#64748b' }} allowDecimals={false} />
                <Tooltip content={<SecondaryTooltip unitSuffix="pcs" />} />
                <Line
                  type="linear"
                  dataKey="beltBroken"
                  name="Broken"
                  stroke="#059669"
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: '#059669' }}
                >
                  <LabelList dataKey="beltBroken" content={<PointCallout />} />
                </Line>
              </LineChart>
            </ResponsiveContainer>
          </div>
        </ElementCard>
      </div>

      {/* Spare Parts Section */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] overflow-hidden">
        <div className="bg-blue-950 dark:bg-[#14223a] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-blue-900/60 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-7 w-7 rounded-lg bg-amber-500/20 border border-amber-400/30 flex items-center justify-center shrink-0">
              <Box className="h-4 w-4 text-amber-300" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h4 className="font-display text-sm font-semibold truncate">Spare Parts Section</h4>
                <span className="rounded-md bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums text-amber-200 whitespace-nowrap">
                  {spare.totalQty.toLocaleString('en-US')} pcs Total
                </span>
              </div>
              <p className="text-[10.5px] text-blue-200/80">Filtered by: {dateLabel}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSpareExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 px-2.5 py-1 text-xs font-medium text-white transition-colors whitespace-nowrap"
          >
            {spareExpanded ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                Minimize
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" />
                Maximize
              </>
            )}
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Total Consumed
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {spare.totalQty.toLocaleString('en-US')}
                  </span>
                  <span className="text-xs text-slate-500">pcs</span>
                </div>
              </div>
              <span className="h-9 w-9 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 flex items-center justify-center shrink-0">
                <Box className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Unique Part Types
                </div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="font-display text-2xl font-bold tabular-nums text-blue-900 dark:text-blue-300">
                    {spare.uniqueTypes.toLocaleString('en-US')}
                  </span>
                  <span className="text-xs text-slate-500">categories</span>
                </div>
              </div>
              <span className="h-9 w-9 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center shrink-0">
                <Tag className="h-4 w-4 text-blue-700 dark:text-blue-400" />
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Top Replaced Item
                </div>
                <div className="mt-1 font-display text-base font-bold text-emerald-700 dark:text-emerald-400 truncate">
                  {spare.topPartName ?? 'None Logged'}
                </div>
                {spare.topPartName && (
                  <div className="text-[10.5px] font-mono tabular-nums text-slate-500">
                    {spare.topPartQty.toLocaleString('en-US')} pcs
                  </div>
                )}
              </div>
              <span className="h-9 w-9 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center shrink-0">
                <Cpu className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              </span>
            </div>
          </div>

          {spare.items.length > 0 && (
            <div
              className={`overflow-auto rounded-lg border border-slate-200 dark:border-slate-800 ${
                spareExpanded ? 'max-h-[480px]' : 'max-h-48'
              }`}
            >
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="px-3.5 py-2 text-left font-semibold">Part Name</th>
                    <th className="px-3.5 py-2 text-left font-semibold">Units</th>
                    <th className="px-3.5 py-2 text-right font-semibold">Qty (pcs)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {spare.items.map((item) => (
                    <tr key={item.name}>
                      <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-slate-100">
                        {item.name}
                      </td>
                      <td className="px-3.5 py-2 text-slate-600 dark:text-slate-300">
                        {item.units.join(', ')}
                      </td>
                      <td className="px-3.5 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {item.qty.toLocaleString('en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
