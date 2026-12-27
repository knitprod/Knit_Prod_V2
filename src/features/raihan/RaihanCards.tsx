import { useRef, useState } from 'react';
import { BarChart, Bar, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Check, Copy, Download } from 'lucide-react';
import { formatKg, formatPct } from '../../../shared/constants.ts';
import type { RaihanToolCard } from '../../../shared/types.ts';
import { SnipButton } from '../../components/ui/SnipButton.tsx';

function num(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function CardHeader({
  card,
  cardRef,
  onExportCsv,
  copyText,
}: {
  card: RaihanToolCard;
  cardRef: React.RefObject<HTMLDivElement | null>;
  onExportCsv?: () => void;
  copyText?: string;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-3 bg-slate-50/70 dark:bg-slate-900/80">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">{card.title}</div>
        {card.subtitle && (
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{card.subtitle}</div>
        )}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {copyText && (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(copyText);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1600);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Copy card summary"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        )}
        {onExportCsv && (
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Download CSV"
          >
            <Download className="h-3 w-3" />
            CSV
          </button>
        )}
        <SnipButton
          targetRef={cardRef}
          filename={`raihan-${card.type}`}
          label="Snip"
          className="px-2 py-1 text-[11px]"
        />
      </div>
    </div>
  );
}

function MissingUpdatesCard({ card }: { card: RaihanToolCard }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const units = (Array.isArray(card.data.units) ? card.data.units : []) as Array<{
    unit: string;
    missingDates: string[];
    totalMissingDays: number;
    launchCutoff?: string | null;
  }>;

  const copySummary = units
    .map(
      (u) =>
        `${u.unit} — ${
          u.missingDates.length ? u.missingDates.slice(0, 12).join(', ') : 'None'
        } — ${u.totalMissingDays} days`
    )
    .join('\n');

  const handleExport = () =>
    downloadCsv(
      'raihan-missing-updates',
      ['Unit', 'Missing Dates', 'Total Missing Days', 'Launch Cutoff'],
      units.map((u) => [
        u.unit,
        u.missingDates.join('; '),
        u.totalMissingDays,
        u.launchCutoff ?? '',
      ])
    );

  return (
    <div
      ref={ref}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden"
    >
      <CardHeader card={card} cardRef={ref} onExportCsv={handleExport} copyText={copySummary} />
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400">
            <tr>
              <th className="px-3.5 py-2 text-left font-medium">Unit</th>
              <th className="px-3.5 py-2 text-left font-medium">Missing Dates</th>
              <th className="px-3.5 py-2 text-right font-medium whitespace-nowrap">Total Days</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {units.map((u) => (
              <tr key={u.unit}>
                <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                  {u.unit}
                  {u.launchCutoff && (
                    <span className="block text-[10px] font-normal text-slate-400">
                      Cutoff {u.launchCutoff}
                    </span>
                  )}
                </td>
                <td className="px-3.5 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  {u.missingDates.length === 0
                    ? 'Complete (0 missing)'
                    : `${u.missingDates.slice(0, 8).join(', ')}${
                        u.missingDates.length > 8 ? ` (+${u.missingDates.length - 8} more)` : ''
                      }`}
                </td>
                <td className="px-3.5 py-2 text-right font-mono tabular-nums font-semibold">
                  <span
                    className={
                      u.totalMissingDays === 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : u.totalMissingDays <= 3
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }
                  >
                    {u.totalMissingDays}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-1.5 text-[10px] text-slate-400 border-t border-slate-100 dark:border-slate-800/70">
        Source: {card.source}
      </div>
    </div>
  );
}

function UnitReportCard({ card }: { card: RaihanToolCard }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const primary = (card.data.primary ?? {}) as Record<string, unknown>;
  const units = (Array.isArray(card.data.units) ? card.data.units : []) as Array<{
    unit: string;
    totalProductionKg: number;
    targetKg: number;
    achievementPct: number;
    efficiencyPct: number;
    rejectPct: number;
  }>;

  const handleExport = () =>
    downloadCsv(
      'raihan-unit-report',
      ['Unit', 'Production Kg', 'Target Kg', 'Achievement %', 'Efficiency %', 'Reject %'],
      units.map((u) => [
        u.unit,
        u.totalProductionKg,
        u.targetKg,
        u.achievementPct,
        u.efficiencyPct,
        u.rejectPct,
      ])
    );

  return (
    <div
      ref={ref}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden"
    >
      <CardHeader card={card} cardRef={ref} onExportCsv={units.length ? handleExport : undefined} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 border-b border-slate-100 dark:border-slate-800/80">
        <div>
          <div className="text-[11px] text-slate-500">Production</div>
          <div className="font-mono text-sm font-semibold tabular-nums">
            {formatKg(num(primary.totalProductionKg))} Kg
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Target</div>
          <div className="font-mono text-sm font-semibold tabular-nums">
            {formatKg(num(primary.totalTargetKg))} Kg
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Achievement</div>
          <div className="font-mono text-sm font-semibold tabular-nums text-blue-800 dark:text-blue-300">
            {formatPct(num(primary.achievementPct))}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Reject Loss</div>
          <div className="font-mono text-sm font-semibold tabular-nums">
            {formatPct(num(primary.rejectPct))}
          </div>
        </div>
      </div>

      {units.length > 0 && (
        <div className="p-4">
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={units.slice(0, 8)} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
                <XAxis dataKey="unit" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip
                  formatter={(value: unknown) => `${formatKg(num(value))} Kg`}
                  contentStyle={{
                    fontSize: 11,
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                  }}
                />
                <Bar dataKey="totalProductionKg" name="Actual" fill="#1e3a8a" radius={[3, 3, 0, 0]} />
                <Bar dataKey="targetKg" name="Target" fill="#94a3b8" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      <div className="px-4 py-1.5 text-[10px] text-slate-400 border-t border-slate-100 dark:border-slate-800/70">
        Source: {card.source}
      </div>
    </div>
  );
}

function OrderCard({ card }: { card: RaihanToolCard }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const d = card.data;
  const reqKg = num(d.reqQtyKg);
  const prodKg = num(d.producedKg);
  const pct = reqKg > 0 ? Math.min(100, (prodKg / reqKg) * 100) : 0;

  return (
    <div
      ref={ref}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden"
    >
      <CardHeader card={card} cardRef={ref} />
      <div className="p-4 space-y-3">
        <div>
          <div className="flex justify-between text-[11px] mb-1">
            <span className="text-slate-500">Knitting Progress</span>
            <span className="font-mono tabular-nums font-medium">{formatPct(pct)}</span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-blue-900 dark:bg-blue-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <dt className="text-[11px] text-slate-500">Required</dt>
            <dd className="font-mono tabular-nums font-semibold">{formatKg(reqKg)} Kg</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Produced</dt>
            <dd className="font-mono tabular-nums font-semibold">{formatKg(prodKg)} Kg</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Balance</dt>
            <dd className="font-mono tabular-nums font-semibold">{formatKg(num(d.balanceKg))} Kg</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">PMC Status</dt>
            <dd className="font-medium text-slate-800 dark:text-slate-200">{String(d.pmcStatus ?? '—')}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Yarn Allocated</dt>
            <dd className="font-mono tabular-nums">{formatKg(num(d.yarnAllocatedKg))} Kg</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Yarn Balance</dt>
            <dd className="font-mono tabular-nums">{formatKg(num(d.yarnBalanceKg))} Kg</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Grey Fabric Stock</dt>
            <dd className="font-mono tabular-nums">{formatKg(num(d.greyStockKg))} Kg</dd>
          </div>
          <div>
            <dt className="text-[11px] text-slate-500">Grey Yarn Stock</dt>
            <dd className="font-mono tabular-nums">{formatKg(num(d.greyYarnStockKg))} Kg</dd>
          </div>
        </dl>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800 pt-2">
          <span>Start: <strong className="font-mono text-slate-700 dark:text-slate-300">{String(d.knitStart ?? '—')}</strong></span>
          <span>End: <strong className="font-mono text-slate-700 dark:text-slate-300">{String(d.knitEnd ?? '—')}</strong></span>
          <span>Start OTD: <strong className="text-slate-700 dark:text-slate-300">{String(d.startOtd ?? '—')}</strong></span>
          <span>End OTD: <strong className="text-slate-700 dark:text-slate-300">{String(d.endOtd ?? '—')}</strong></span>
        </div>
      </div>
      <div className="px-4 py-1.5 text-[10px] text-slate-400 border-t border-slate-100 dark:border-slate-800/70">
        Source: {card.source}
      </div>
    </div>
  );
}

function OtdTableCard({ card }: { card: RaihanToolCard }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const rows = (Array.isArray(card.data.rows) ? card.data.rows : []) as Array<{
    key: string;
    label: string;
    totalOrders: number;
    targetKg: number;
    producedKg: number;
    startOtdPct: number;
    endOtdPct: number;
    overdueCount: number;
  }>;

  const handleExport = () =>
    downloadCsv(
      'raihan-otd-summary',
      ['Group', 'Orders', 'Target Kg', 'Produced Kg', 'Start OTD %', 'End OTD %', 'Overdue'],
      rows.map((r) => [
        r.label,
        r.totalOrders,
        r.targetKg,
        r.producedKg,
        r.startOtdPct,
        r.endOtdPct,
        r.overdueCount,
      ])
    );

  return (
    <div
      ref={ref}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden"
    >
      <CardHeader card={card} cardRef={ref} onExportCsv={handleExport} />
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500">
            <tr>
              <th className="px-3.5 py-2 text-left font-medium">Group</th>
              <th className="px-2.5 py-2 text-right font-medium">Orders</th>
              <th className="px-2.5 py-2 text-right font-medium">Start OTD</th>
              <th className="px-2.5 py-2 text-right font-medium">End OTD</th>
              <th className="px-3.5 py-2 text-right font-medium">Overdue</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="px-3.5 py-2 font-medium text-slate-900 dark:text-slate-100">
                  {r.label}
                </td>
                <td className="px-2.5 py-2 text-right font-mono tabular-nums">{r.totalOrders}</td>
                <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                  {formatPct(r.startOtdPct)}
                </td>
                <td className="px-2.5 py-2 text-right font-mono tabular-nums">
                  {formatPct(r.endOtdPct)}
                </td>
                <td className="px-3.5 py-2 text-right font-mono tabular-nums">
                  <span className={r.overdueCount > 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}>
                    {r.overdueCount}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-4 py-1.5 text-[10px] text-slate-400 border-t border-slate-100 dark:border-slate-800/70">
        Source: {card.source}
      </div>
    </div>
  );
}

function InventoryCard({ card }: { card: RaihanToolCard }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const d = card.data;
  const topItems = (Array.isArray(d.topItems) ? d.topItems : []) as Array<Record<string, unknown>>;
  const isYarn = d.type === 'grey_yarn';

  return (
    <div
      ref={ref}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden"
    >
      <CardHeader card={card} cardRef={ref} />
      <div className="grid grid-cols-3 gap-3 p-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <div className="text-[11px] text-slate-500">Total Stock</div>
          <div className="font-mono text-sm font-semibold tabular-nums">
            {formatKg(num(d.totalStockKg))} Kg
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Received</div>
          <div className="font-mono text-sm font-semibold tabular-nums">
            {formatKg(num(d.totalReceivedKg))} Kg
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Issued</div>
          <div className="font-mono text-sm font-semibold tabular-nums">
            {formatKg(num(d.totalIssuedKg))} Kg
          </div>
        </div>
      </div>
      {topItems.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500">
              <tr>
                <th className="px-3.5 py-2 text-left font-medium">Order</th>
                <th className="px-2.5 py-2 text-left font-medium">Buyer</th>
                <th className="px-2.5 py-2 text-left font-medium">{isYarn ? 'Count / Spinner' : 'Unit / Fabric'}</th>
                <th className="px-3.5 py-2 text-right font-medium">Stock (Kg)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {topItems.slice(0, 6).map((item, i) => (
                <tr key={i}>
                  <td className="px-3.5 py-1.5 font-mono">{String(item.order_no ?? '—')}</td>
                  <td className="px-2.5 py-1.5 truncate max-w-[140px]">
                    {String(item.buyer_name ?? '—')}
                  </td>
                  <td className="px-2.5 py-1.5 text-slate-500 truncate max-w-[160px]">
                    {isYarn
                      ? `${String(item.physical_yarn_count ?? '')} ${String(item.spinner ?? '')}`.trim() || '—'
                      : `${String(item.owner_unit ?? '')} ${String(item.fab_type ?? '')}`.trim() || '—'}
                  </td>
                  <td className="px-3.5 py-1.5 text-right font-mono tabular-nums font-medium">
                    {formatKg(num(isYarn ? item.total_stock_qty : item.stock_qty))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="px-4 py-1.5 text-[10px] text-slate-400 border-t border-slate-100 dark:border-slate-800/70">
        Source: {card.source}
      </div>
    </div>
  );
}

function ForecastCard({ card }: { card: RaihanToolCard }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const d = card.data;
  return (
    <div
      ref={ref}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden"
    >
      <CardHeader card={card} cardRef={ref} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 text-xs">
        <div>
          <div className="text-[11px] text-slate-500">Remaining Balance</div>
          <div className="font-mono text-sm font-semibold tabular-nums">
            {formatKg(num(d.balanceKg))} Kg
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Daily Pace</div>
          <div className="font-mono text-sm font-semibold tabular-nums">
            {formatKg(num(d.dailyPaceKg))} Kg/d
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Est. Days Left</div>
          <div className="font-mono text-sm font-semibold tabular-nums">
            {d.estDaysLeft !== null && d.estDaysLeft !== undefined ? `${String(d.estDaysLeft)} d` : '—'}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Projected ETA</div>
          <div className="font-mono text-sm font-semibold text-blue-800 dark:text-blue-300">
            {String(d.etaDate ?? '—')}
          </div>
        </div>
      </div>
      <div className="px-4 py-2 text-[11px] text-slate-500 border-t border-slate-100 dark:border-slate-800/70 flex justify-between">
        <span>Planned End: {String(d.plannedEnd ?? '—')}</span>
        <span>Source: {card.source}</span>
      </div>
    </div>
  );
}

export function RaihanCard({ card }: { card: RaihanToolCard }) {
  switch (card.type) {
    case 'missing_updates':
      return <MissingUpdatesCard card={card} />;
    case 'unit_report':
      return <UnitReportCard card={card} />;
    case 'order_card':
      return <OrderCard card={card} />;
    case 'otd_table':
      return <OtdTableCard card={card} />;
    case 'inventory_card':
      return <InventoryCard card={card} />;
    case 'forecast_card':
      return <ForecastCard card={card} />;
    default:
      return null;
  }
}
