import { Fragment, useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  Filter,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  formatYarnNumber,
  type GreyYarnFilterState,
  type GreyYarnOrderGroup,
  type GreyYarnPayload,
  type YarnSortField,
  type YarnStockStatusFilter,
} from '../../../shared/inventoryEngine.ts';
import { TableSkeleton } from '../../components/ui/Feedback.tsx';
import {
  CopyOrderButton,
  PaginationFooter,
  SortHeaderButton,
  StatusTextBadge,
  cellMatchesQuery,
  type DensityMode,
} from './inventoryUi.tsx';

interface GreyYarnStockPanelProps {
  payload: GreyYarnPayload | null;
  loading: boolean;
  error: string;
  filters: GreyYarnFilterState;
  searchInput: string;
  orderInput: string;
  density: DensityMode;
  onSearchInputChange: (v: string) => void;
  onOrderInputChange: (v: string) => void;
  onUpdateFilters: (patch: Partial<GreyYarnFilterState>) => void;
  onResetFilters: () => void;
  onPageChange: (p: number) => void;
  onPageSizeChange: (sz: number) => void;
  onOpenDetails: (o: GreyYarnOrderGroup) => void;
  onOpenSnip: (o: GreyYarnOrderGroup) => void;
  onRetry: () => void;
}

const YARN_SEGMENTS: Array<{ id: YarnStockStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active_stock', label: 'Active Stock' },
  { id: 'excess_issued', label: 'Excess Issued' },
  { id: 'pending_balance', label: 'Pending Balance' },
  { id: 'zero_stock', label: 'Zero Stock' },
];

export function GreyYarnStockPanel({
  payload,
  loading,
  error,
  filters,
  searchInput,
  orderInput,
  density,
  onSearchInputChange,
  onOrderInputChange,
  onUpdateFilters,
  onResetFilters,
  onPageChange,
  onPageSizeChange,
  onOpenDetails,
  onOpenSnip,
  onRetry,
}: GreyYarnStockPanelProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);

  const orders = payload?.orders ?? [];
  const kFilt = payload?.kpisFiltered;
  const facets = payload?.facets;

  const isCompact = density === 'compact';
  const rowPad = isCompact ? 'py-1.5 px-2' : 'py-2.5 px-2.5';
  const subPad = isCompact ? 'py-1 px-2.5' : 'py-1.5 px-2.5';

  useEffect(() => {
    setExpanded(new Set());
  }, [payload?.page, payload?.pageSize]);

  const toggleRow = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandPage = () => setExpanded(new Set(orders.map((o) => o.id)));
  const collapseAll = () => setExpanded(new Set());

  const cycleSort = (field: YarnSortField, isNumeric: boolean) => {
    if (filters.sortField !== field) {
      onUpdateFilters({ sortField: field, sortDir: isNumeric ? 'desc' : 'asc' });
      return;
    }
    const defaultDir = isNumeric ? 'desc' : 'asc';
    const flipDir = defaultDir === 'desc' ? 'asc' : 'desc';
    if (filters.sortDir === defaultDir) {
      onUpdateFilters({ sortField: field, sortDir: flipDir });
    } else {
      onUpdateFilters({ sortField: 'stock', sortDir: 'desc' });
    }
  };

  const activeDrawerCount = [
    filters.status,
    filters.buyer,
    filters.spinner,
    filters.yarnCount,
  ].filter(Boolean).length;

  const hasAnyFilter =
    Boolean(filters.search.trim()) ||
    Boolean(filters.orderNo.trim()) ||
    filters.stockStatus !== 'all' ||
    activeDrawerCount > 0;

  const activeChips: Array<{ label: string; onClear: () => void }> = [];
  if (filters.search.trim()) {
    activeChips.push({
      label: `Search: ${filters.search.trim()}`,
      onClear: () => {
        onSearchInputChange('');
        onUpdateFilters({ search: '' });
      },
    });
  }
  if (filters.orderNo.trim()) {
    activeChips.push({
      label: `Order No.: ${filters.orderNo.trim()}`,
      onClear: () => {
        onOrderInputChange('');
        onUpdateFilters({ orderNo: '' });
      },
    });
  }
  if (filters.stockStatus !== 'all') {
    const seg = YARN_SEGMENTS.find((s) => s.id === filters.stockStatus);
    activeChips.push({
      label: `Status Filter: ${seg?.label ?? filters.stockStatus}`,
      onClear: () => onUpdateFilters({ stockStatus: 'all' }),
    });
  }
  if (filters.status) {
    activeChips.push({
      label: `Order Status: ${filters.status}`,
      onClear: () => onUpdateFilters({ status: '' }),
    });
  }
  if (filters.buyer) {
    activeChips.push({
      label: `Buyer: ${filters.buyer}`,
      onClear: () => onUpdateFilters({ buyer: '' }),
    });
  }
  if (filters.spinner) {
    activeChips.push({
      label: `Spinner: ${filters.spinner}`,
      onClear: () => onUpdateFilters({ spinner: '' }),
    });
  }
  if (filters.yarnCount) {
    activeChips.push({
      label: `Count: ${filters.yarnCount}`,
      onClear: () => onUpdateFilters({ yarnCount: '' }),
    });
  }

  return (
    <div className="space-y-4">
      {/* 8 Interactive KPI Cards Grid */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
        <button
          type="button"
          onClick={() => onUpdateFilters({ stockStatus: 'all' })}
          className={`rounded-xl border p-3 text-left transition-colors ${
            filters.stockStatus === 'all'
              ? 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Orders</div>
          <div className="mt-1 text-lg font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
            {(kFilt?.totalOrders ?? 0).toLocaleString('en-US')}
          </div>
          <div className="text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
            {(kFilt?.totalItems ?? 0).toLocaleString('en-US')} yarn items
          </div>
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Booking QTY</div>
          <div className="mt-1 text-lg font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
            {formatYarnNumber(kFilt?.totalBookingQty ?? 0)}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">kg</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-400">Yarn Required</div>
          <div className="mt-1 text-lg font-bold tracking-tight text-indigo-700 tabular-nums dark:text-indigo-400">
            {formatYarnNumber(kFilt?.totalYarnRequired ?? 0)}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">kg</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Net Received</div>
          <div className="mt-1 text-lg font-bold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400">
            {formatYarnNumber(kFilt?.totalNetReceived ?? 0)}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">kg</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium text-blue-700 dark:text-blue-400">Net Issued</div>
          <div className="mt-1 text-lg font-bold tracking-tight text-blue-700 tabular-nums dark:text-blue-400">
            {formatYarnNumber(kFilt?.totalNetIssued ?? 0)}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">kg</div>
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateFilters({
              stockStatus: filters.stockStatus === 'excess_issued' ? 'all' : 'excess_issued',
            })
          }
          className={`rounded-xl border p-3 text-left transition-colors ${
            filters.stockStatus === 'excess_issued'
              ? 'border-rose-400 bg-rose-50/70 dark:border-rose-500/60 dark:bg-rose-500/10'
              : 'border-slate-200 bg-white hover:border-rose-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-rose-500/40'
          }`}
        >
          <div className="text-[11px] font-medium text-rose-700 dark:text-rose-400">Excess Issued</div>
          <div className="mt-1 text-lg font-bold tracking-tight text-rose-700 tabular-nums dark:text-rose-400">
            {formatYarnNumber(kFilt?.totalExcessIssued ?? 0)}
          </div>
          <div className="text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
            kg · {(kFilt?.excessIssuedOrders ?? 0).toLocaleString('en-US')} ord
          </div>
        </button>

        <button
          type="button"
          onClick={() =>
            onUpdateFilters({
              stockStatus: filters.stockStatus === 'active_stock' ? 'all' : 'active_stock',
            })
          }
          className={`rounded-xl border p-3 text-left transition-colors ${
            filters.stockStatus === 'active_stock'
              ? 'border-amber-400 bg-amber-50/70 dark:border-amber-500/60 dark:bg-amber-500/10'
              : 'border-slate-200 bg-white hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-amber-500/40'
          }`}
        >
          <div className="text-[11px] font-medium text-amber-800 dark:text-amber-400">Stock QTY</div>
          <div className="mt-1 text-lg font-bold tracking-tight text-amber-700 tabular-nums dark:text-amber-400">
            {formatYarnNumber(kFilt?.totalStockQty ?? 0)}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">Floor stock · kg</div>
        </button>

        <button
          type="button"
          onClick={() =>
            onUpdateFilters({
              stockStatus: filters.stockStatus === 'pending_balance' ? 'all' : 'pending_balance',
            })
          }
          className={`rounded-xl border p-3 text-left transition-colors ${
            filters.stockStatus === 'pending_balance'
              ? 'border-purple-400 bg-purple-50/70 dark:border-purple-500/60 dark:bg-purple-500/10'
              : 'border-slate-200 bg-white hover:border-purple-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-purple-500/40'
          }`}
        >
          <div className="text-[11px] font-medium text-purple-700 dark:text-purple-400">Issue Balance</div>
          <div className="mt-1 text-lg font-bold tracking-tight text-purple-700 tabular-nums dark:text-purple-400">
            {formatYarnNumber(kFilt?.totalIssuedBalance ?? 0)}
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">Balance to issue · kg</div>
        </button>
      </div>

      {/* Command Bar & Cascading Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => onSearchInputChange(e.target.value)}
              placeholder="Search buyer, yarn count, lot, spinner, qty..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 py-1.5 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100 dark:focus:bg-slate-800"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  onSearchInputChange('');
                  onUpdateFilters({ search: '' });
                }}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="relative w-full sm:w-[190px]">
            <input
              type="text"
              value={orderInput}
              onChange={(e) => onOrderInputChange(e.target.value)}
              placeholder="Search Order No."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-1.5 pr-7 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100 dark:focus:bg-slate-800"
            />
            {orderInput && (
              <button
                type="button"
                onClick={() => {
                  onOrderInputChange('');
                  onUpdateFilters({ orderNo: '' });
                }}
                aria-label="Clear order search"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-0.5 overflow-x-auto rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {YARN_SEGMENTS.map((seg) => (
              <button
                key={seg.id}
                type="button"
                onClick={() => onUpdateFilters({ stockStatus: seg.id })}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  filters.stockStatus === seg.id
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {seg.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              drawerOpen || activeDrawerCount > 0
                ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>Filters</span>
            {activeDrawerCount > 0 && (
              <span className="tabular-nums font-bold">({activeDrawerCount})</span>
            )}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={expandPage}
              disabled={orders.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ChevronsUpDown className="h-3.5 w-3.5" />
              Expand Page
            </button>
            <button
              type="button"
              onClick={collapseAll}
              disabled={expanded.size === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ChevronsDownUp className="h-3.5 w-3.5" />
              Collapse All
            </button>
          </div>
        </div>

        {/* Relational Dropdown Drawer */}
        {drawerOpen && (
          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Status</span>
              <select
                value={filters.status}
                onChange={(e) => onUpdateFilters({ status: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">All Statuses</option>
                {(facets?.statuses ?? []).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Buyer Name</span>
              <select
                value={filters.buyer}
                onChange={(e) => onUpdateFilters({ buyer: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">All Buyers</option>
                {(facets?.buyers ?? []).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Spinner</span>
              <select
                value={filters.spinner}
                onChange={(e) => onUpdateFilters({ spinner: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">All Spinners</option>
                {(facets?.spinners ?? []).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Yarn Count</span>
              <select
                value={filters.yarnCount}
                onChange={(e) => onUpdateFilters({ yarnCount: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">All Yarn Counts</option>
                {(facets?.yarnCounts ?? []).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {/* Active Filter Chips */}
        {activeChips.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            {activeChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={chip.onClear}
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50/70 px-2 py-0.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25"
              >
                <span>{chip.label}</span>
                <X className="h-3 w-3 opacity-70" />
              </button>
            ))}
            <button
              type="button"
              onClick={onResetFilters}
              className="ml-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              Reset All Filters
            </button>
          </div>
        )}
      </div>

      {/* Main 13-Column Table + Accordion Inspector Panel + Grand Total Footer */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {error ? (
          <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <AlertCircle className="h-7 w-7 text-rose-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Unable to load Grey Yarn Stock
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{error}</p>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Retry
            </button>
          </div>
        ) : loading && !payload ? (
          <div className="p-4">
            <TableSkeleton rows={10} cols={10} />
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-12 text-center">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No Grey Yarn Stock orders match your current view
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {hasAnyFilter
                ? 'Try clearing a filter or broadening your search.'
                : 'Download the template or upload an Excel file to populate Grey Yarn Stock.'}
            </p>
            {hasAnyFilter && (
              <button
                type="button"
                onClick={onResetFilters}
                className="mt-2 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Reset All Filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1260px] border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] dark:border-slate-800 dark:bg-slate-800/60">
                  <tr>
                    <th className="w-9 px-2 py-2.5" aria-label="Expand" />
                    <th className="px-2.5 py-2.5">
                      <SortHeaderButton
                        label="Order Number"
                        active={filters.sortField === 'orderNo'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('orderNo', false)}
                      />
                    </th>
                    <th className="px-2.5 py-2.5">
                      <SortHeaderButton
                        label="Status"
                        active={filters.sortField === 'status'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('status', false)}
                      />
                    </th>
                    <th className="px-2.5 py-2.5">
                      <SortHeaderButton
                        label="Completion Date"
                        active={filters.sortField === 'completionDate'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('completionDate', true)}
                      />
                    </th>
                    <th className="px-2.5 py-2.5">
                      <SortHeaderButton
                        label="Buyer Name"
                        active={filters.sortField === 'buyer'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('buyer', false)}
                      />
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold text-slate-600 whitespace-nowrap dark:text-slate-300">
                      Booking QTY
                    </th>
                    <th className="px-2.5 py-2.5 text-right">
                      <SortHeaderButton
                        label="Yarn Required"
                        align="right"
                        active={filters.sortField === 'required'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('required', true)}
                      />
                    </th>
                    <th className="px-2.5 py-2.5 text-right">
                      <SortHeaderButton
                        label="Net Received"
                        align="right"
                        active={filters.sortField === 'received'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('received', true)}
                      />
                    </th>
                    <th className="px-2.5 py-2.5 text-right">
                      <SortHeaderButton
                        label="Net Issued"
                        align="right"
                        active={filters.sortField === 'issued'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('issued', true)}
                      />
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold text-slate-600 whitespace-nowrap dark:text-slate-300">
                      Excess Issued
                    </th>
                    <th className="px-2.5 py-2.5 text-right">
                      <SortHeaderButton
                        label="Stock QTY"
                        align="right"
                        active={filters.sortField === 'stock'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('stock', true)}
                      />
                    </th>
                    <th className="px-2.5 py-2.5 text-right">
                      <SortHeaderButton
                        label="Issue Balance"
                        align="right"
                        active={filters.sortField === 'balance'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('balance', true)}
                      />
                    </th>
                    <th className="px-2.5 py-2.5 text-right font-semibold text-slate-600 whitespace-nowrap dark:text-slate-300">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {orders.map((order) => {
                    const isOpen = expanded.has(order.id);
                    const reqPct =
                      order.totalYarnRequired > 0
                        ? Math.round((order.totalNetIssued / order.totalYarnRequired) * 100)
                        : order.totalNetReceived > 0
                        ? Math.round((order.totalNetIssued / order.totalNetReceived) * 100)
                        : 0;

                    return (
                      <Fragment key={order.id}>
                        <tr
                          onClick={() => toggleRow(order.id)}
                          className={`cursor-pointer transition-colors ${
                            isOpen
                              ? 'bg-blue-50/50 dark:bg-blue-500/10'
                              : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <td className={`${rowPad} w-9 text-slate-400`}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleRow(order.id);
                              }}
                              aria-label={isOpen ? `Collapse ${order.orderNo}` : `Expand ${order.orderNo}`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-slate-200/70 dark:hover:bg-slate-700/70"
                            >
                              {isOpen ? (
                                <ChevronDown className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                              ) : (
                                <ChevronRight className="h-4 w-4" />
                              )}
                            </button>
                          </td>

                          <td className={rowPad}>
                            <div className="flex items-center gap-1">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {order.orderNo}
                              </span>
                              <CopyOrderButton value={order.orderNo} />
                            </div>
                          </td>

                          <td className={rowPad}>
                            <StatusTextBadge status={order.status} />
                          </td>

                          <td className={`${rowPad} text-slate-600 tabular-nums whitespace-nowrap dark:text-slate-300`}>
                            {order.completionDate || '—'}
                          </td>

                          <td className={`${rowPad} max-w-[165px] truncate text-slate-700 dark:text-slate-200`} title={order.buyerName}>
                            {order.buyerName}
                          </td>

                          <td className={`${rowPad} text-right tabular-nums text-slate-700 dark:text-slate-300`}>
                            {formatYarnNumber(order.totalBookingQty)}
                          </td>

                          <td className={`${rowPad} text-right font-medium tabular-nums text-indigo-700 dark:text-indigo-400`}>
                            {formatYarnNumber(order.totalYarnRequired)}
                          </td>

                          <td className={`${rowPad} text-right font-medium tabular-nums text-emerald-700 dark:text-emerald-400`}>
                            {formatYarnNumber(order.totalNetReceived)}
                          </td>

                          <td className={`${rowPad} text-right font-medium tabular-nums text-blue-700 dark:text-blue-400`}>
                            {formatYarnNumber(order.totalNetIssued)}
                          </td>

                          <td
                            className={`${rowPad} text-right tabular-nums ${
                              order.totalExcessIssued > 0
                                ? 'font-semibold text-rose-700 dark:text-rose-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {formatYarnNumber(order.totalExcessIssued)}
                          </td>

                          <td className={`${rowPad} bg-amber-50/50 text-right font-bold tabular-nums text-amber-800 dark:bg-amber-500/10 dark:text-amber-300`}>
                            {formatYarnNumber(order.totalStockQty)}
                          </td>

                          <td className={`${rowPad} text-right font-medium tabular-nums text-purple-700 dark:text-purple-400`}>
                            {formatYarnNumber(order.totalIssuedBalance)}
                          </td>

                          <td className={`${rowPad} text-right`}>
                            <div
                              className="inline-flex items-center gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => onOpenDetails(order)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                              >
                                <Eye className="h-3 w-3" />
                                Details
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenSnip(order)}
                                aria-label={`Snip ${order.orderNo}`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                              >
                                <Camera className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Elevated Accordion Inspector Panel (Layer 2 — 10 Columns) */}
                        {isOpen && (
                          <tr className="bg-slate-50/90 dark:bg-slate-950/60">
                            <td colSpan={13} className="p-3 sm:px-6 sm:py-3.5">
                              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                                    <StatusTextBadge status={order.status} />
                                    <span className="tabular-nums">
                                      <strong className="font-semibold text-slate-900 dark:text-slate-100">
                                        {order.itemCount}
                                      </strong>{' '}
                                      yarn {order.itemCount === 1 ? 'lot' : 'lots'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>Completion: {order.completionDate || '—'}</span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-3">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                        Issued {reqPct}%
                                      </span>
                                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                        <div
                                          className={`h-full rounded-full ${
                                            reqPct >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                                          }`}
                                          style={{ width: `${Math.min(100, Math.max(0, reqPct))}%` }}
                                        />
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onOpenDetails(order)}
                                      className="text-[11px] font-semibold text-blue-700 hover:underline dark:text-blue-400"
                                    >
                                      View Details
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onOpenSnip(order)}
                                      className="text-[11px] font-semibold text-slate-700 hover:underline dark:text-slate-300"
                                    >
                                      Snip
                                    </button>
                                  </div>
                                </div>

                                <div className="overflow-x-auto">
                                  <table className="w-full border-collapse text-left text-[11px]">
                                    <thead className="border-b border-slate-200 bg-slate-100/60 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                                      <tr>
                                        <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2 dark:bg-slate-800">
                                          <span className="inline-flex items-center gap-1.5">
                                            Physical Yarn Count
                                            {filters.yarnCount && (
                                              <span
                                                className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse"
                                                title="Active Yarn Count filter"
                                              />
                                            )}
                                          </span>
                                        </th>
                                        <th className="px-2.5 py-2">Physical Yarn Lot</th>
                                        <th className="px-2.5 py-2">
                                          <span className="inline-flex items-center gap-1.5">
                                            Spinner
                                            {filters.spinner && (
                                              <span
                                                className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse"
                                                title="Active Spinner filter"
                                              />
                                            )}
                                          </span>
                                        </th>
                                        <th className="px-2.5 py-2 text-right">Booking QTY</th>
                                        <th className="px-2.5 py-2 text-right">Yarn Required</th>
                                        <th className="px-2.5 py-2 text-right">Total Received</th>
                                        <th className="px-2.5 py-2 text-right">Total Issued</th>
                                        <th className="px-2.5 py-2 text-right">Excess Issued</th>
                                        <th className="px-2.5 py-2 text-right">Total Stock QTY</th>
                                        <th className="px-2.5 py-2 text-right">Issued Balance</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                      {order.items.map((it, idx) => {
                                        const matchCount =
                                          (filters.yarnCount && it.physicalYarnCount === filters.yarnCount) ||
                                          cellMatchesQuery(it.physicalYarnCount, filters.search);
                                        const matchLot = cellMatchesQuery(it.physicalYarnLot, filters.search);
                                        const matchSpinner =
                                          (filters.spinner && it.spinner === filters.spinner) ||
                                          cellMatchesQuery(it.spinner, filters.search);

                                        return (
                                          <tr
                                            key={it.id}
                                            className={
                                              idx % 2 === 0
                                                ? 'bg-white dark:bg-slate-900'
                                                : 'bg-slate-50/60 dark:bg-slate-900/50'
                                            }
                                          >
                                            <td
                                              className={`sticky left-0 z-10 bg-inherit ${subPad} px-3 font-medium text-slate-900 dark:text-slate-100 ${
                                                matchCount ? 'ring-1 ring-inset ring-amber-400 bg-amber-50/60 dark:bg-amber-500/15' : ''
                                              }`}
                                            >
                                              {it.physicalYarnCount}
                                            </td>
                                            <td
                                              className={`${subPad} font-mono text-[11px] text-slate-700 dark:text-slate-300 ${
                                                matchLot ? 'ring-1 ring-inset ring-amber-400 bg-amber-50/60 dark:bg-amber-500/15' : ''
                                              }`}
                                            >
                                              {it.physicalYarnLot}
                                            </td>
                                            <td
                                              className={`${subPad} text-slate-700 dark:text-slate-300 ${
                                                matchSpinner ? 'ring-1 ring-inset ring-amber-400 bg-amber-50/60 dark:bg-amber-500/15' : ''
                                              }`}
                                            >
                                              {it.spinner}
                                            </td>
                                            <td className={`${subPad} text-right tabular-nums text-slate-700 dark:text-slate-300`}>
                                              {formatYarnNumber(it.bookingQty)}
                                            </td>
                                            <td className={`${subPad} text-right tabular-nums text-indigo-700 dark:text-indigo-400`}>
                                              {formatYarnNumber(it.yarnRequired)}
                                            </td>
                                            <td className={`${subPad} text-right font-medium tabular-nums text-emerald-700 dark:text-emerald-400`}>
                                              {formatYarnNumber(it.totalReceived)}
                                            </td>
                                            <td className={`${subPad} text-right font-medium tabular-nums text-blue-700 dark:text-blue-400`}>
                                              {formatYarnNumber(it.totalIssued)}
                                            </td>
                                            <td
                                              className={`${subPad} text-right tabular-nums ${
                                                it.excessIssued > 0
                                                  ? 'font-semibold text-rose-700 dark:text-rose-400'
                                                  : 'text-slate-400'
                                              }`}
                                            >
                                              {formatYarnNumber(it.excessIssued)}
                                            </td>
                                            <td className={`${subPad} bg-amber-50/50 text-right font-bold tabular-nums text-amber-800 dark:bg-amber-500/10 dark:text-amber-300`}>
                                              {formatYarnNumber(it.totalStockQty)}
                                            </td>
                                            <td className={`${subPad} text-right tabular-nums text-purple-700 dark:text-purple-400`}>
                                              {formatYarnNumber(it.issuedBalance)}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                    <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold dark:border-slate-700 dark:bg-slate-800/60">
                                      <tr>
                                        <td colSpan={3} className="px-3 py-1.5 text-slate-700 dark:text-slate-200">
                                          Subtotal ({order.itemCount} lots)
                                        </td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums">
                                          {formatYarnNumber(order.totalBookingQty)}
                                        </td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums text-indigo-700 dark:text-indigo-400">
                                          {formatYarnNumber(order.totalYarnRequired)}
                                        </td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                                          {formatYarnNumber(order.totalNetReceived)}
                                        </td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums text-blue-700 dark:text-blue-400">
                                          {formatYarnNumber(order.totalNetIssued)}
                                        </td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums text-rose-700 dark:text-rose-400">
                                          {formatYarnNumber(order.totalExcessIssued)}
                                        </td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums text-amber-800 dark:text-amber-300">
                                          {formatYarnNumber(order.totalStockQty)}
                                        </td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums text-purple-700 dark:text-purple-400">
                                          {formatYarnNumber(order.totalIssuedBalance)}
                                        </td>
                                      </tr>
                                    </tfoot>
                                  </table>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>

                {/* Sleek Grand Total Footer Row matching exact KPI Totals */}
                {kFilt && (
                  <tfoot className="border-t-2 border-slate-300 bg-slate-100/90 text-xs font-bold dark:border-slate-700 dark:bg-slate-800/90">
                    <tr>
                      <td colSpan={5} className="px-3 py-2.5 text-slate-900 dark:text-slate-100">
                        Grand Total ({kFilt.totalOrders.toLocaleString('en-US')} orders ·{' '}
                        {kFilt.totalItems.toLocaleString('en-US')} yarn items)
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-900 dark:text-slate-100">
                        {formatYarnNumber(kFilt.totalBookingQty)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-indigo-700 dark:text-indigo-300">
                        {formatYarnNumber(kFilt.totalYarnRequired)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-300">
                        {formatYarnNumber(kFilt.totalNetReceived)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-blue-700 dark:text-blue-300">
                        {formatYarnNumber(kFilt.totalNetIssued)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-rose-700 dark:text-rose-300">
                        {formatYarnNumber(kFilt.totalExcessIssued)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-amber-800 dark:text-amber-300">
                        {formatYarnNumber(kFilt.totalStockQty)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums text-purple-700 dark:text-purple-300">
                        {formatYarnNumber(kFilt.totalIssuedBalance)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>

            <PaginationFooter
              page={payload?.page ?? 1}
              pageSize={payload?.pageSize ?? 50}
              totalOrders={payload?.totalFilteredOrders ?? 0}
              totalItems={payload?.totalFilteredItems ?? 0}
              onPageChange={onPageChange}
              onPageSizeChange={onPageSizeChange}
            />
          </>
        )}
      </div>
    </div>
  );
}
