import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer } from 'lucide-react';
import { formatKg, formatPct } from '../../../shared/constants.ts';
import type { DashboardV2Payload } from '../../../shared/types.ts';
import { ErrorBanner, KpiSkeletonGrid } from '../../components/ui/Feedback.tsx';
import { SnipButton } from '../../components/ui/SnipButton.tsx';
import { apiFetch } from '../../lib/api.ts';

export default function ReportsView() {
  const reportRef = useRef<HTMLDivElement | null>(null);
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['dashboard-v2', 'reports'],
    queryFn: () => apiFetch<DashboardV2Payload>('/api/dashboard/v2', { useEtag: true }),
  });

  const downloadExcel = (table: string) => {
    const link = document.createElement('a');
    link.href = `/api/excel/export/${table}`;
    link.download = `${table}-export.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  if (isLoading) return <KpiSkeletonGrid />;
  if (isError) {
    return (
      <ErrorBanner
        message={error instanceof Error ? error.message : 'Unable to generate report.'}
        onRetry={() => void refetch()}
      />
    );
  }
  if (!data) return null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="font-display text-lg font-semibold">Executive Production Reports</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Printable executive summaries, PNG snapshots, and projected Excel exports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </button>
          <SnipButton targetRef={reportRef} filename="epyllion-executive-report" label="Save PNG" />
        </div>
      </div>

      {/* Printable Report Surface */}
      <div
        ref={reportRef}
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-6 space-y-6"
      >
        <div className="border-b border-slate-200 dark:border-slate-800 pb-4 flex flex-wrap justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-semibold">
              Epyllion Knitex Ltd. — Knitting Performance Summary
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generated {new Date(data.generatedAt).toLocaleString()} · ESL-EXT-2 launch cutoff{' '}
              {data.eslExt2.launchCutoffDate}
            </p>
          </div>
          <div className="text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
            <div>Total: {formatKg(data.primary.totalProductionKg)} Kg</div>
            <div>Achievement: {formatPct(data.primary.achievementPct)}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-500">In-House</div>
            <div className="mt-1 font-mono tabular-nums text-base font-semibold">
              {formatKg(data.summaryTrio.inHouseKg)} Kg
            </div>
          </div>
          <div>
            <div className="text-slate-500">Sub-Contact</div>
            <div className="mt-1 font-mono tabular-nums text-base font-semibold">
              {formatKg(data.summaryTrio.subContactKg)} Kg
            </div>
          </div>
          <div>
            <div className="text-slate-500">Running Machines</div>
            <div className="mt-1 font-mono tabular-nums text-base font-semibold">
              {data.machines.running} / {data.machines.total}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Reject / Loss %</div>
            <div className="mt-1 font-mono tabular-nums text-base font-semibold">
              {formatPct(data.primary.rejectPct)}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Unit</th>
                <th className="px-3 py-2 text-right font-medium">Target (Kg)</th>
                <th className="px-3 py-2 text-right font-medium">Actual (Kg)</th>
                <th className="px-3 py-2 text-right font-medium">Achv %</th>
                <th className="px-3 py-2 text-right font-medium">Machines</th>
                <th className="px-3 py-2 text-right font-medium">Reject %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.byUnit.map((u) => (
                <tr key={u.unit}>
                  <td className="px-3 py-2 font-medium">{u.unit}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatKg(u.targetKg)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatKg(u.totalProductionKg)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatPct(u.achievementPct)}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {u.runningMachines}/{u.totalMachines}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{formatPct(u.rejectPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quick Module Excel Exports */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-5 no-print">
        <h3 className="text-sm font-semibold mb-3">Direct Server Excel Exports</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[
            ['production_ledger', 'Production Ledger'],
            ['knitting_orders', 'Running Orders'],
            ['order_plans', 'Order Plans & OTD'],
            ['yarn_allocations', 'Yarn Allocations'],
            ['textile_close_pmc', 'Textile Close PMC'],
            ['grey_stock_summary', 'Grey Fabric Stock'],
            ['grey_yarn_stock', 'Grey Yarn Stock'],
            ['factory_units', 'Factory Units'],
          ].map(([tbl, label]) => (
            <button
              key={tbl}
              type="button"
              onClick={() => downloadExcel(tbl)}
              className="flex items-center justify-between rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors"
            >
              <span>{label}</span>
              <Download className="h-3.5 w-3.5 text-slate-400" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
