import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Search } from 'lucide-react';
import { formatKg, formatPct } from '../../../shared/constants.ts';
import type { OtdSummaryPayload } from '../../../shared/types.ts';
import { ErrorBanner, KpiSkeletonGrid, TableSkeleton } from '../../components/ui/Feedback.tsx';
import { apiFetch } from '../../lib/api.ts';
import TableWorkspaceView from '../ledger/TableWorkspaceView.tsx';

export default function OtdFollowupView({
  initialSearch,
  savedWidths,
  onSaveWidths,
}: {
  initialSearch?: string;
  savedWidths?: Record<string, number>;
  onSaveWidths: (tableKey: string, widths: Record<string, number>) => void;
}) {
  const [segment, setSegment] = useState<'team_leader' | 'buyer' | 'order' | 'ledger'>('team_leader');
  const [buyerFilter, setBuyerFilter] = useState(initialSearch ?? '');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['otd-summary', segment, buyerFilter],
    enabled: segment !== 'ledger',
    queryFn: () => {
      const p = new URLSearchParams({ groupBy: segment });
      if (buyerFilter.trim()) p.set('buyer', buyerFilter.trim());
      return apiFetch<OtdSummaryPayload>(`/api/otd/summary?${p.toString()}`, { useEtag: true });
    },
  });

  const handleExport = () => {
    const link = document.createElement('a');
    link.href = '/api/excel/export/order_plans';
    link.download = 'order_plans-otd-export.xlsx';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] p-1 gap-0.5">
          {(
            [
              ['team_leader', 'Team Leader OTD'],
              ['buyer', 'Buyerwise OTD'],
              ['order', 'Orderwise OTD'],
              ['ledger', 'Full Plan Grid'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSegment(id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                segment === id
                  ? 'bg-blue-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          {segment !== 'ledger' && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={buyerFilter}
                onChange={(e) => setBuyerFilter(e.target.value)}
                placeholder="Filter buyer..."
                className="w-44 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] pl-8 pr-2.5 py-1.5 text-xs"
              />
            </div>
          )}
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {segment === 'ledger' ? (
        <TableWorkspaceView
          moduleId="order_plans"
          initialSearch={initialSearch}
          savedWidths={savedWidths}
          onSaveWidths={onSaveWidths}
        />
      ) : isLoading ? (
        <div className="space-y-4">
          <KpiSkeletonGrid />
          <TableSkeleton rows={8} cols={6} />
        </div>
      ) : isError ? (
        <ErrorBanner
          message={error instanceof Error ? error.message : 'Unable to load OTD summary.'}
          onRetry={() => void refetch()}
        />
      ) : data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-4">
              <div className="text-xs text-slate-500">Total Plans</div>
              <div className="mt-1 font-display text-xl font-semibold tabular-nums">
                {data.summary.totalOrders.toLocaleString('en-US')}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-4">
              <div className="text-xs text-slate-500">Avg Start OTD</div>
              <div className="mt-1 font-display text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatPct(data.summary.avgStartOtdPct)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-4">
              <div className="text-xs text-slate-500">Avg End OTD</div>
              <div className="mt-1 font-display text-xl font-semibold tabular-nums text-blue-900 dark:text-blue-300">
                {formatPct(data.summary.avgEndOtdPct)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-4">
              <div className="text-xs text-slate-500">Overdue Orders</div>
              <div className="mt-1 font-display text-xl font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                {data.summary.overdueOrders.toLocaleString('en-US')}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">
                    {segment === 'team_leader'
                      ? 'Team Leader'
                      : segment === 'buyer'
                      ? 'Buyer'
                      : 'Order / EWO'}
                  </th>
                  <th className="px-3 py-2.5 text-right font-medium">Orders</th>
                  <th className="px-3 py-2.5 text-right font-medium">Target (Kg)</th>
                  <th className="px-3 py-2.5 text-right font-medium">Produced (Kg)</th>
                  <th className="px-3 py-2.5 text-right font-medium">Balance (Kg)</th>
                  <th className="px-3 py-2.5 text-right font-medium">Start OTD</th>
                  <th className="px-3 py-2.5 text-right font-medium">End OTD</th>
                  <th className="px-4 py-2.5 text-right font-medium">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.rows.map((row) => (
                  <tr
                    key={row.key}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      row.overdueCount > 0 ? 'bg-rose-50/30 dark:bg-rose-950/15' : ''
                    }`}
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{row.label}</div>
                      {row.subLabel && (
                        <div className="text-[11px] text-slate-500">{row.subLabel}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{row.totalOrders}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatKg(row.targetKg)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatKg(row.producedKg)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatKg(row.balanceKg)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatPct(row.startOtdPct)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatPct(row.endOtdPct)}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono tabular-nums font-semibold ${
                        row.overdueCount > 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {row.overdueCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
