import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatKg, formatPct, formatWeight } from '../../../shared/constants.ts';
import type { DashboardV2Payload } from '../../../shared/types.ts';
import { EmptyState, ErrorBanner, KpiSkeletonGrid } from '../../components/ui/Feedback.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiFetch } from '../../lib/api.ts';
import { ActiveCardsStrip } from './ActiveCardsStrip.tsx';
import {
  DashboardFilterBar,
  type DashboardFilterState,
} from './DashboardFilterBar.tsx';
import { ProductionSummarySection } from './ProductionSummarySection.tsx';
import { SecondaryElementSection } from './SecondaryElementSection.tsx';

export default function DashboardView({
  mode = 'overview',
  onNavigate,
}: {
  mode?: 'overview' | 'floor' | 'management';
  onNavigate: (tabId: string, searchQuery?: string) => void;
}) {
  const { user } = useAuth();
  const captureRef = useRef<HTMLDivElement | null>(null);
  const defaultUnit =
    mode === 'floor' && user?.assignedUnits.length === 1 ? user.assignedUnits[0] : '';

  const [filters, setFilters] = useState<DashboardFilterState>({
    preset: 'default',
    singleDate: '',
    dateFrom: '',
    dateTo: '',
    month: '',
    year: '',
    unit: defaultUnit,
    buyer: '',
  });

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    if (filters.preset === 'default') p.set('dateMode', 'default');
    else if (filters.preset === 'all') p.set('dateMode', 'all');
    else {
      p.set('dateMode', 'range');
      if (filters.dateFrom) p.set('dateFrom', filters.dateFrom);
      if (filters.dateTo) p.set('dateTo', filters.dateTo);
    }
    if (filters.unit) p.set('unit', filters.unit);
    if (filters.buyer) p.set('buyer', filters.buyer);
    return p.toString();
  }, [filters]);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['dashboard-v2', mode, queryString],
    queryFn: () =>
      apiFetch<DashboardV2Payload>(
        `/api/dashboard/v2${queryString ? `?${queryString}` : ''}`,
        { useEtag: true }
      ),
  });

  const greeting = (() => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  const resetFilters = () =>
    setFilters({
      preset: 'default',
      singleDate: '',
      dateFrom: '',
      dateTo: '',
      month: '',
      year: '',
      unit: defaultUnit,
      buyer: '',
    });

  if (isLoading) {
    return (
      <div className="space-y-5">
        <KpiSkeletonGrid />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-52 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorBanner
        message={error instanceof Error ? error.message : 'Unable to load dashboard analytics.'}
        onRetry={() => void refetch()}
      />
    );
  }

  if (!data || !data.configured) {
    return (
      <EmptyState
        title="Connect your Supabase database"
        description="Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server Secrets to stream live dashboard KPIs across all 12 tables."
        actionLabel="Open Servers"
        onAction={() => onNavigate('admin_servers')}
      />
    );
  }

  const pageTitle =
    mode === 'floor'
      ? 'Floor Live Overview'
      : mode === 'management'
      ? 'Executive Management Roll-Up'
      : `${greeting}, ${user?.fullName ?? 'Operator'}`;

  return (
    <div className="space-y-5">
      <DashboardFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={resetFilters}
        onRefresh={() => void refetch()}
        isFetching={isFetching}
        unitOptions={data.filterOptions.units}
        buyerOptions={data.filterOptions.buyers}
        monthOptions={data.filterOptions.months ?? []}
        yearOptions={data.filterOptions.years ?? []}
        latestDate={data.filterOptions.maxDate}
        effectiveDays={data.filters.effectiveDays}
        captureRef={captureRef}
        filename={`epyllion-${mode}-dashboard`}
        lockUnit={mode === 'floor' && user?.assignedUnits.length === 1}
      />

      <div ref={captureRef} className="space-y-5">
        {/* Welcome Banner */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {pageTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {data.cardMode === 'trend_7d'
                ? `${filters.unit} · Last 7 recorded dates trend`
                : filters.unit
                ? `Focused scope: ${filters.unit}`
                : `${data.byUnit.length} active units`}
              {' · '}
              {data.filters.dateLabel ||
                (data.filterOptions.maxDate ? `Latest: ${data.filterOptions.maxDate}` : '—')}
              {typeof data.filters.effectiveDays === 'number' && data.filters.effectiveDays > 1
                ? ` (${data.filters.effectiveDays} days)`
                : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 sm:gap-6 text-right">
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Active Orders</div>
              <div className="font-mono tabular-nums text-sm font-semibold">
                {data.primary.activeOrders.toLocaleString('en-US')}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Grey Required</div>
              <div
                className="font-mono tabular-nums text-sm font-semibold"
                title={`${formatKg(data.primary.greyRequiredKg)} Kg`}
              >
                {formatWeight(data.primary.greyRequiredKg)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Grey Fabric Stock</div>
              <div
                className="font-mono tabular-nums text-sm font-semibold"
                title={`${formatKg(data.primary.greyStockClosingKg)} Kg`}
              >
                {formatWeight(data.primary.greyStockClosingKg)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Grey Yarn Stock</div>
              <div
                className="font-mono tabular-nums text-sm font-semibold"
                title={`${formatKg(data.primary.yarnStockClosingKg)} Kg`}
              >
                {formatWeight(data.primary.yarnStockClosingKg)}
              </div>
            </div>
          </div>
        </section>

        {/* Active 7-Card Executive Strip & Live Pending Floor Bar */}
        <ActiveCardsStrip
          data={data}
          onNavigate={onNavigate}
          onRefresh={() => void refetch()}
        />

        {/* Production Summary Banner & 6 Unit-Wise Charts + Matrix Tables */}
        <ProductionSummarySection data={data} />

        {/* Secondary Element Consumption (Needle, Sinker, Oil, Belt & Spare Parts) */}
        <SecondaryElementSection data={data} />

        {/* Quality Loss Breakdown by Unit */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] overflow-hidden">
          <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3 flex items-center justify-between gap-3">
            <h3 className="font-display text-sm font-semibold">
              {data.cardMode === 'trend_7d'
                ? `Quality Loss Breakdown — ${filters.unit} (Last 7 Recorded Dates)`
                : 'Quality Loss Breakdown by Unit'}
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {data.byUnit.length} {data.cardMode === 'trend_7d' ? 'dates' : 'units'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-2.5 text-left font-medium">
                    {data.cardMode === 'trend_7d' ? 'Date' : 'Unit'}
                  </th>
                  <th className="px-4 py-2.5 text-right font-medium">Reject</th>
                  <th className="px-4 py-2.5 text-right font-medium">Hold</th>
                  <th className="px-4 py-2.5 text-right font-medium">Jhute</th>
                  <th className="px-5 py-2.5 text-right font-medium">Loss %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.byUnit.map((u) => (
                  <tr key={u.unit} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors">
                    <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-slate-100">{u.unit}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums" title={`${formatKg(u.rejectKg)} Kg`}>
                      {formatWeight(u.rejectKg)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums" title={`${formatKg(u.holdKg)} Kg`}>
                      {formatWeight(u.holdKg)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums" title={`${formatKg(u.jhuteKg)} Kg`}>
                      {formatWeight(u.jhuteKg)}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatPct(u.rejectPct)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
