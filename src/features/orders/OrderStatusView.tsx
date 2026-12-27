import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  Download,
  RefreshCw,
  Search,
} from 'lucide-react';
import type {
  OrderStatusCondition,
  OrderStatusPayload,
  OrderStatusRecord,
} from '../../../shared/types.ts';
import { EmptyState, ErrorBanner, TableSkeleton } from '../../components/ui/Feedback.tsx';
import { SnipButton } from '../../components/ui/SnipButton.tsx';
import { apiFetch } from '../../lib/api.ts';
import { OrderAccordionRow, OrderDetailsModal } from './OrderAccordionRow.tsx';

function fmtInt(v: number): string {
  if (!Number.isFinite(v)) return '0';
  return Math.round(v).toLocaleString('en-US');
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder: string;
}) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <span className="text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
        {label}:
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-indigo-500 focus:outline-none"
      >
        <option value="">
          {placeholder} ({options.length})
        </option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}

export default function OrderStatusView({
  sourceTable,
  initialSearch,
}: {
  sourceTable: 'knitting_orders' | 'textile_close_pmc';
  initialSearch?: string;
}) {
  const captureRef = useRef<HTMLDivElement | null>(null);
  const [condition, setCondition] = useState<'all' | OrderStatusCondition>('all');
  const [searchInput, setSearchInput] = useState(initialSearch ?? '');
  const [search, setSearch] = useState(initialSearch ?? '');
  const [buyer, setBuyer] = useState('');
  const [leader, setLeader] = useState('');
  const [otd, setOtd] = useState('');
  const [fabType, setFabType] = useState('');
  const [color, setColor] = useState('');
  const [gaugeDia, setGaugeDia] = useState('');
  const [fgsm, setFgsm] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [detailOrder, setDetailOrder] = useState<OrderStatusRecord | null>(null);
  const pageSize = 25;

  // Reset cleanly when switching between Knitting Status and Textile Close PMC
  useEffect(() => {
    setCondition('all');
    setSearchInput(initialSearch ?? '');
    setSearch(initialSearch ?? '');
    setBuyer('');
    setLeader('');
    setOtd('');
    setFabType('');
    setColor('');
    setGaugeDia('');
    setFgsm('');
    setStartDate('');
    setEndDate('');
    setPage(1);
    setExpandedIds(new Set());
    setDetailOrder(null);
  }, [sourceTable, initialSearch]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 240);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const queryParams = useMemo(() => {
    const p = new URLSearchParams({
      condition,
      page: String(page),
      pageSize: String(pageSize),
    });
    if (search) p.set('search', search);
    if (buyer) p.set('buyer', buyer);
    if (leader) p.set('leader', leader);
    if (otd) p.set('otd', otd);
    if (fabType) p.set('fabType', fabType);
    if (color) p.set('color', color);
    if (gaugeDia) p.set('gaugeDia', gaugeDia);
    if (fgsm) p.set('fgsm', fgsm);
    if (startDate) p.set('startDate', startDate);
    if (endDate) p.set('endDate', endDate);
    return p.toString();
  }, [condition, page, search, buyer, leader, otd, fabType, color, gaugeDia, fgsm, startDate, endDate]);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['orders-status', sourceTable, queryParams],
    queryFn: () =>
      apiFetch<OrderStatusPayload>(`/api/orders/status/${sourceTable}?${queryParams}`, {
        useEtag: true,
      }),
  });

  const summary = data?.summary;
  const opts = data?.filterOptions;
  const orders = data?.orders ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.totalFiltered / data.pageSize)) : 1;

  const setFilter = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setPage(1);
  };

  const toggleRow = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setExpandedIds(new Set(orders.map((o) => o.id)));
  const collapseAll = () => setExpandedIds(new Set());

  const handleExport = () => {
    const link = document.createElement('a');
    link.href = `/api/excel/export/${sourceTable}`;
    link.download = `${sourceTable}-export.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const isPmc = sourceTable === 'textile_close_pmc';

  return (
    <div ref={captureRef} className="space-y-4">
      {/* 8 Top KPI Summary Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setCondition('all');
            setPage(1);
          }}
          className={`text-left rounded-xl border p-3 transition-all bg-white dark:bg-[#0f1623] ${
            condition === 'all'
              ? 'border-slate-500 ring-1 ring-slate-400/60 dark:border-slate-400'
              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Total Orders
            </span>
            <span className="h-2 w-2 rounded-full bg-slate-400" />
          </div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {summary ? summary.totalOrders : '–'}
          </div>
          <div className="text-[10px] text-slate-500">
            {isPmc ? 'PMC Closed' : 'In follow-up'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setCondition('running');
            setPage(1);
          }}
          className={`text-left rounded-xl border p-3 transition-all bg-blue-50/70 dark:bg-blue-950/30 ${
            condition === 'running'
              ? 'border-blue-500 ring-1 ring-blue-400/60'
              : 'border-blue-200/80 dark:border-blue-900/70 hover:border-blue-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
              Running
            </span>
            <span className="h-2 w-2 rounded-full bg-blue-500" />
          </div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums text-blue-700 dark:text-blue-300">
            {summary ? summary.runningCount : '–'}
          </div>
          <div className="text-[10px] text-blue-600/80 dark:text-blue-400">Grey &gt; Balance</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setCondition('pending');
            setPage(1);
          }}
          className={`text-left rounded-xl border p-3 transition-all bg-amber-50/75 dark:bg-amber-950/30 ${
            condition === 'pending'
              ? 'border-amber-500 ring-1 ring-amber-400/60'
              : 'border-amber-200/80 dark:border-amber-900/70 hover:border-amber-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Pending
            </span>
          </div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {summary ? summary.pendingCount : '–'}
          </div>
          <div className="text-[10px] text-amber-600/80 dark:text-amber-400">Grey = Balance</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setCondition('complete');
            setPage(1);
          }}
          className={`text-left rounded-xl border p-3 transition-all bg-emerald-50/75 dark:bg-emerald-950/30 ${
            condition === 'complete'
              ? 'border-emerald-500 ring-1 ring-emerald-400/60'
              : 'border-emerald-200/80 dark:border-emerald-900/70 hover:border-emerald-400'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Complete
            </span>
          </div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {summary ? summary.completeCount : '–'}
          </div>
          <div className="text-[10px] text-emerald-600/80 dark:text-emerald-400">
            Balance &lt; 3 Kg
          </div>
        </button>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Req. Qty
          </div>
          <div className="mt-1 font-display text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {summary ? fmtInt(summary.totalReqQty) : '–'}
            <span className="ml-1 text-[10px] font-normal text-slate-500">Kg</span>
          </div>
          <div className="text-[10px] text-slate-500">Total booked</div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Grey Qty
          </div>
          <div className="mt-1 font-display text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
            {summary ? fmtInt(summary.totalGreyQty) : '–'}
            <span className="ml-1 text-[10px] font-normal text-slate-500">Kg</span>
          </div>
          <div className="text-[10px] text-slate-500">Allocated Grey</div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
            Production
          </div>
          <div className="mt-1 font-display text-lg font-bold tabular-nums text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
            {summary ? fmtInt(summary.totalProduction) : '–'}
            <span className="ml-1 text-[10px] font-normal text-slate-500">Kg</span>
          </div>
          <div className="text-[10px] text-indigo-600/80 dark:text-indigo-400">Knitted Qty</div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            Knit Balance
          </div>
          <div className="mt-1 font-display text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400 whitespace-nowrap">
            {summary ? fmtInt(summary.totalBalance) : '–'}
            <span className="ml-1 text-[10px] font-normal text-slate-500">Kg</span>
          </div>
          <div className="text-[10px] text-amber-600/80 dark:text-amber-400">Pending Knit</div>
        </div>
      </section>

      {/* Multi-row Filter Panel */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] p-4 space-y-3">
        {/* Row 1: Condition Tabs + Expand / Collapse All + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All', count: undefined, activeCls: 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white shadow-xs', badgeCls: '' },
                { id: 'running', label: 'Running', count: summary?.runningCount, activeCls: 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-800 dark:text-blue-200', badgeCls: 'bg-blue-100 dark:bg-blue-900/70 text-blue-700 dark:text-blue-200' },
                { id: 'pending', label: 'Pending', count: summary?.pendingCount, activeCls: 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200', badgeCls: 'bg-amber-100 dark:bg-amber-900/70 text-amber-700 dark:text-amber-200' },
                { id: 'complete', label: 'Complete', count: summary?.completeCount, activeCls: 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200', badgeCls: 'bg-emerald-100 dark:bg-emerald-900/70 text-emerald-700 dark:text-emerald-200' },
              ] as const
            ).map((tab) => {
              const active = condition === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setCondition(tab.id);
                    setPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? tab.activeCls
                      : 'border-transparent text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {tab.label}
                  {tab.count !== undefined && (
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-semibold ${tab.badgeCls}`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={expandAll}
              className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-400 hover:underline font-medium"
            >
              <ChevronsDown className="h-3.5 w-3.5" />
              Expand All
            </button>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <button
              type="button"
              onClick={collapseAll}
              className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 font-medium"
            >
              <ChevronsUp className="h-3.5 w-3.5" />
              Collapse All
            </button>
            <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">|</span>
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3 w-3 ${isFetching ? 'animate-spin' : ''}`} />
              Sync
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-3 w-3" />
              Excel
            </button>
            <SnipButton
              targetRef={captureRef}
              filename={`epyllion-${sourceTable}`}
              label="Snip"
              className="px-2.5 py-1 text-[11px]"
            />
          </div>
        </div>

        {/* Row 2: Search + Buyer + Leader + OTD */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 pt-1">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by Order No, Buyer, Leader, Color, Fab..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <FilterSelect
            label="Buyer"
            value={buyer}
            onChange={setFilter(setBuyer)}
            options={opts?.buyers ?? []}
            placeholder="All Buyers"
          />
          <FilterSelect
            label="Leader"
            value={leader}
            onChange={setFilter(setLeader)}
            options={opts?.leaders ?? []}
            placeholder="All Team Leaders"
          />
          <FilterSelect
            label="OTD"
            value={otd}
            onChange={setFilter(setOtd)}
            options={opts?.otdStatuses ?? []}
            placeholder="All OTD Status"
          />
        </div>

        {/* Row 3: FAB Type + Color + Gauge Dia + FGSM */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <FilterSelect
            label="FAB. Type"
            value={fabType}
            onChange={setFilter(setFabType)}
            options={opts?.fabTypes ?? []}
            placeholder="All FAB Types"
          />
          <FilterSelect
            label="Color"
            value={color}
            onChange={setFilter(setColor)}
            options={opts?.colors ?? []}
            placeholder="All Colors"
          />
          <FilterSelect
            label="Gauge Dia"
            value={gaugeDia}
            onChange={setFilter(setGaugeDia)}
            options={opts?.gaugeDias ?? []}
            placeholder="All Gauge & Dia"
          />
          <FilterSelect
            label="FGSM"
            value={fgsm}
            onChange={setFilter(setFgsm)}
            options={opts?.fgsms ?? []}
            placeholder="All FGSM"
          />
        </div>

        {/* Row 4: Knit Start / End Plan Dates */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-950/60 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Calendar className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>{isPmc ? 'PMC Closed Date Filter' : 'Knit Start Plan Date.'}</span>
              <span className="text-[10px] font-mono text-slate-400">
                {isPmc ? '(CLOSED)' : '(PMC K-START)'}
              </span>
            </div>
            <select
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] px-3 py-1.5 text-xs"
            >
              <option value="">All Start Dates ({opts?.startDates.length ?? 0})</option>
              {(opts?.startDates ?? []).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50/50 dark:bg-slate-950/60 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Calendar className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
              <span>{isPmc ? 'Order End / Closed Date' : 'Knit End Plan Date.'}</span>
              <span className="text-[10px] font-mono text-slate-400">
                {isPmc ? '(PMC END)' : '(PMC K-END)'}
              </span>
            </div>
            <select
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f1623] px-3 py-1.5 text-xs"
            >
              <option value="">All End Dates ({opts?.endDates.length ?? 0})</option>
              {(opts?.endDates ?? []).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {isError && (
        <ErrorBanner
          message={error instanceof Error ? error.message : 'Unable to load order status.'}
          onRetry={() => void refetch()}
        />
      )}

      {/* Expandable Accordion Order Table */}
      {isLoading ? (
        <TableSkeleton rows={10} cols={8} />
      ) : orders.length === 0 ? (
        <EmptyState
          title="No orders match the current filters"
          description="Try clearing search text or switching back to the All condition tab."
        />
      ) : (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1623] overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[1260px]">
              {/* Header */}
              <div className="grid grid-cols-[28px_132px_100px_135px_125px_120px_120px_82px_82px_90px_92px_138px] items-center gap-2 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <div />
                <div>Order No.</div>
                <div>Condition</div>
                <div>Buyer Name</div>
                <div>Team Leader</div>
                <div>
                  Knit Start
                  <span className="block font-normal lowercase text-[9px] text-slate-400">
                    pmc / actual
                  </span>
                </div>
                <div>
                  Knit End
                  <span className="block font-normal lowercase text-[9px] text-slate-400">
                    pmc / actual
                  </span>
                </div>
                <div className="text-right">Req. Qty</div>
                <div className="text-right">Grey Qty</div>
                <div className="text-right">Production</div>
                <div className="text-right">Knit Balance</div>
                <div className="text-right pr-2">Action</div>
              </div>

              {orders.map((order) => (
                <OrderAccordionRow
                  key={order.id}
                  order={order}
                  expanded={expandedIds.has(order.id)}
                  onToggle={() => toggleRow(order.id)}
                  onViewDetails={() => setDetailOrder(order)}
                />
              ))}
            </div>
          </div>

          {/* Pagination Footer */}
          <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/40">
            <span className="font-mono tabular-nums">
              Showing {((page - 1) * pageSize + 1).toLocaleString('en-US')}–
              {Math.min(page * pageSize, data?.totalFiltered ?? 0).toLocaleString('en-US')} of{' '}
              {(data?.totalFiltered ?? 0).toLocaleString('en-US')} orders
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                Page {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>
      )}

      {detailOrder && (
        <OrderDetailsModal order={detailOrder} onClose={() => setDetailOrder(null)} />
      )}
    </div>
  );
}
