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
  formatIntKg,
  type FabricDateFilterMode,
  type FabricSortField,
  type FabricStockStatusFilter,
  type GreyFabricFilterState,
  type GreyFabricOrderGroup,
  type GreyFabricPayload,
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

interface GreyFabricStockPanelProps {
  payload: GreyFabricPayload | null;
  loading: boolean;
  error: string;
  filters: GreyFabricFilterState;
  searchInput: string;
  orderInput: string;
  density: DensityMode;
  onSearchInputChange: (v: string) => void;
  onOrderInputChange: (v: string) => void;
  onUpdateFilters: (patch: Partial<GreyFabricFilterState>) => void;
  onResetFilters: () => void;
  onPageChange: (p: number) => void;
  onPageSizeChange: (sz: number) => void;
  onOpenDetails: (o: GreyFabricOrderGroup) => void;
  onOpenSnip: (o: GreyFabricOrderGroup) => void;
  onRetry: () => void;
}

const STOCK_SEGMENTS: Array<{ id: FabricStockStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active_stock', label: 'Active Stock' },
  { id: 'high_stock', label: 'High Stock' },
  { id: 'zero_stock', label: 'Zero Stock' },
  { id: 'deficit', label: 'Deficit' },
];

export function GreyFabricStockPanel({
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
}: GreyFabricStockPanelProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [drawerOpen, setDrawerOpen] = useState(false);

  const orders = payload?.orders ?? [];
  const customColumns = payload?.customColumns ?? [];
  const hasOwnerUnit = payload?.hasOwnerUnit ?? false;
  const kAll = payload?.kpisOverall;
  const kFilt = payload?.kpisFiltered;
  const facets = payload?.facets;

  const isCompact = density === 'compact';
  const rowPad = isCompact ? 'py-1.5 px-2.5' : 'py-2.5 px-3';
  const subPad = isCompact ? 'py-1 px-2.5' : 'py-1.5 px-3';

  // Collapse stale ids if page changes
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

  const cycleSort = (field: FabricSortField, isNumeric: boolean) => {
    if (filters.sortField !== field) {
      onUpdateFilters({ sortField: field, sortDir: isNumeric ? 'desc' : 'asc' });
      return;
    }
    const defaultDir = isNumeric ? 'desc' : 'asc';
    const flipDir = defaultDir === 'desc' ? 'asc' : 'desc';
    if (filters.sortDir === defaultDir) {
      onUpdateFilters({ sortField: field, sortDir: flipDir });
    } else {
      // 3rd click resets to default sort: stock desc
      onUpdateFilters({ sortField: 'stock', sortDir: 'desc' });
    }
  };

  // Count active secondary filters for Filters button indicator
  const activeDrawerCount = [
    filters.status,
    filters.ownerUnit,
    filters.buyer,
    filters.fabType,
    filters.color,
    filters.dateMode !== 'all' ? filters.dateMode : '',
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
    const seg = STOCK_SEGMENTS.find((s) => s.id === filters.stockStatus);
    activeChips.push({
      label: `Stock: ${seg?.label ?? filters.stockStatus}`,
      onClear: () => onUpdateFilters({ stockStatus: 'all' }),
    });
  }
  if (filters.status) {
    activeChips.push({
      label: `Status: ${filters.status}`,
      onClear: () => onUpdateFilters({ status: '' }),
    });
  }
  if (filters.ownerUnit) {
    activeChips.push({
      label: `Unit: ${filters.ownerUnit}`,
      onClear: () => onUpdateFilters({ ownerUnit: '' }),
    });
  }
  if (filters.buyer) {
    activeChips.push({
      label: `Buyer: ${filters.buyer}`,
      onClear: () => onUpdateFilters({ buyer: '' }),
    });
  }
  if (filters.fabType) {
    activeChips.push({
      label: `Fabric: ${filters.fabType}`,
      onClear: () => onUpdateFilters({ fabType: '' }),
    });
  }
  if (filters.color) {
    activeChips.push({
      label: `Colour: ${filters.color}`,
      onClear: () => onUpdateFilters({ color: '' }),
    });
  }
  if (filters.dateMode !== 'all') {
    const dateDesc =
      filters.dateMode === 'specific'
        ? `Date: ${filters.dateSpecific || 'Any'}`
        : filters.dateMode === 'month'
        ? `Month: ${filters.dateMonth || 'Any'}`
        : `Range: ${filters.dateFrom || '…'} → ${filters.dateTo || '…'}`;
    activeChips.push({
      label: dateDesc,
      onClear: () =>
        onUpdateFilters({
          dateMode: 'all',
          dateSpecific: '',
          dateMonth: '',
          dateFrom: '',
          dateTo: '',
        }),
    });
  }

  return (
    <div className="space-y-4">
      {/* 4 Interactive Bento KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => onUpdateFilters({ stockStatus: 'all' })}
          className={`rounded-xl border p-4 text-left transition-colors ${
            filters.stockStatus === 'all'
              ? 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Total Dataset</span>
            <span className="tabular-nums">
              {(kAll?.totalItems ?? 0).toLocaleString('en-US')} rows
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
              {(kAll?.totalOrders ?? 0).toLocaleString('en-US')}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">unique orders</span>
          </div>
          {hasAnyFilter && kFilt && (
            <div className="mt-1.5 text-[11px] font-medium text-blue-700 tabular-nums dark:text-blue-400">
              Filtered: {kFilt.totalOrders.toLocaleString('en-US')} orders ·{' '}
              {kFilt.totalItems.toLocaleString('en-US')} rows
            </div>
          )}
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Net Received</span>
            <span>Total Floor Received</span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatIntKg(kAll?.totalNetReceived ?? 0)}
            </span>
            <span className="text-xs font-medium text-emerald-600/80 dark:text-emerald-400/80">Kg</span>
          </div>
          {hasAnyFilter && kFilt && (
            <div className="mt-1.5 text-[11px] font-medium text-emerald-700/90 tabular-nums dark:text-emerald-300/90">
              Filtered: {formatIntKg(kFilt.totalNetReceived)} Kg
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Net Issued</span>
            <span>Issued to Dyeing</span>
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tracking-tight text-blue-700 tabular-nums dark:text-blue-400">
                {formatIntKg(kAll?.totalNetIssued ?? 0)}
              </span>
              <span className="text-xs font-medium text-blue-600/80 dark:text-blue-400/80">Kg</span>
            </div>
            <span className="text-xs font-semibold text-blue-700 tabular-nums dark:text-blue-300">
              {kAll?.issuedPct ?? 0}% Issued
            </span>
          </div>
          {hasAnyFilter && kFilt && (
            <div className="mt-1.5 text-[11px] font-medium text-blue-700/90 tabular-nums dark:text-blue-300/90">
              Filtered: {formatIntKg(kFilt.totalNetIssued)} Kg · {kFilt.issuedPct}%
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() =>
            onUpdateFilters({
              stockStatus: filters.stockStatus === 'active_stock' ? 'all' : 'active_stock',
            })
          }
          className={`rounded-xl border p-4 text-left transition-colors ${
            filters.stockStatus === 'active_stock'
              ? 'border-amber-400 bg-amber-50/70 dark:border-amber-500/60 dark:bg-amber-500/10'
              : 'border-slate-200 bg-white hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-amber-500/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium">Grey Stock</span>
            <span className="tabular-nums">
              {(kAll?.activeStockOrders ?? 0).toLocaleString('en-US')} active
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold tracking-tight text-amber-700 tabular-nums dark:text-amber-400">
              {formatIntKg(kAll?.totalGreyStock ?? 0)}
            </span>
            <span className="text-xs font-medium text-amber-600/80 dark:text-amber-400/80">Kg</span>
          </div>
          {hasAnyFilter && kFilt ? (
            <div className="mt-1.5 text-[11px] font-medium text-amber-800 tabular-nums dark:text-amber-300">
              Filtered: {formatIntKg(kFilt.totalGreyStock)} Kg
            </div>
          ) : (
            <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              Click to toggle active stock (&gt; 0 Kg)
            </div>
          )}
        </button>
      </div>

      {/* Command Bar & Cascading Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Global Search */}
          <div className="relative min-w-[210px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => onSearchInputChange(e.target.value)}
              placeholder="Search buyer, colour, fabric, style, qty..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/60 py-1.5 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100 dark:focus:bg-slate-800"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  onSearchInputChange('');
                  onUpdateFilters({ search: '' });
                }}
                aria-label="Clear global search"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Dedicated Order No. Search */}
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

          {/* Stock Status Segmented Control */}
          <div className="flex items-center gap-0.5 overflow-x-auto rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            {STOCK_SEGMENTS.map((seg) => (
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

          {/* Filters Drawer Toggle */}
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

          {/* Expand / Collapse Page Controls */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={expandPage}
              disabled={orders.length === 0}
              title="Expand all orders on this page"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ChevronsUpDown className="h-3.5 w-3.5" />
              Expand Page
            </button>
            <button
              type="button"
              onClick={collapseAll}
              disabled={expanded.size === 0}
              title="Collapse all expanded orders"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ChevronsDownUp className="h-3.5 w-3.5" />
              Collapse All
            </button>
          </div>
        </div>

        {/* Cascading Filters Drawer */}
        {drawerOpen && (
          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2 lg:grid-cols-6 dark:border-slate-800">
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
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Owner Unit</span>
              <select
                value={filters.ownerUnit}
                onChange={(e) => onUpdateFilters({ ownerUnit: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">All Units</option>
                {(facets?.ownerUnits ?? []).map((v) => (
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
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Fabric Type</span>
              <select
                value={filters.fabType}
                onChange={(e) => onUpdateFilters({ fabType: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">All Fabric Types</option>
                {(facets?.fabTypes ?? []).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Colour</span>
              <select
                value={filters.color}
                onChange={(e) => onUpdateFilters({ color: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">All Colours</option>
                {(facets?.colors ?? []).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>

            {/* Completion Date Filter (GreyStockDateFilter) */}
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Completion Date Mode
              </span>
              <select
                value={filters.dateMode}
                onChange={(e) =>
                  onUpdateFilters({
                    dateMode: e.target.value as FabricDateFilterMode,
                    dateSpecific: '',
                    dateMonth: '',
                    dateFrom: '',
                    dateTo: '',
                  })
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="all">All Dates</option>
                <option value="specific">Specific Date</option>
                <option value="month">Month-wise</option>
                <option value="range">Date Range</option>
              </select>
            </label>

            {filters.dateMode === 'specific' && (
              <label className="space-y-1 sm:col-span-2 lg:col-span-2">
                <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Specific Completion Date
                </span>
                <input
                  type="date"
                  value={filters.dateSpecific}
                  onChange={(e) => onUpdateFilters({ dateSpecific: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </label>
            )}

            {filters.dateMode === 'month' && (
              <label className="space-y-1 sm:col-span-2 lg:col-span-2">
                <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Select Month
                </span>
                <select
                  value={filters.dateMonth}
                  onChange={(e) => onUpdateFilters({ dateMonth: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="">All Months</option>
                  {(facets?.months ?? []).map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {filters.dateMode === 'range' && (
              <>
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    From Date
                  </span>
                  <input
                    type="date"
                    value={filters.dateFrom}
                    onChange={(e) => onUpdateFilters({ dateFrom: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    To Date
                  </span>
                  <input
                    type="date"
                    value={filters.dateTo}
                    onChange={(e) => onUpdateFilters({ dateTo: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </label>
              </>
            )}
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
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50/70 px-2 py-0.5 text-[11px] font-medium text-blue-800 transition-colors hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25"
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

      {/* Main 9-Column Table + Accordion Inspector Panel */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {error ? (
          <div className="flex flex-col items-center justify-center gap-3 p-10 text-center">
            <AlertCircle className="h-7 w-7 text-rose-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Unable to load Grey Fabric Stock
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
            <TableSkeleton rows={10} cols={9} />
          </div>
        ) : orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-12 text-center">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No Grey Fabric Stock orders match your current view
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {hasAnyFilter
                ? 'Try clearing a filter or broadening your search.'
                : 'Upload an Excel file to populate Grey Fabric Stock records.'}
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
              <table className="w-full min-w-[980px] border-collapse text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] dark:border-slate-800 dark:bg-slate-800/60">
                  <tr>
                    <th className="w-10 px-2.5 py-2.5" aria-label="Expand" />
                    <th className="px-3 py-2.5">
                      <SortHeaderButton
                        label="Order Number"
                        active={filters.sortField === 'orderNo'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('orderNo', false)}
                      />
                    </th>
                    <th className="px-3 py-2.5">
                      <SortHeaderButton
                        label="Status"
                        active={filters.sortField === 'status'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('status', false)}
                      />
                    </th>
                    <th className="px-3 py-2.5">
                      <SortHeaderButton
                        label="Completion Date"
                        active={filters.sortField === 'completionDate'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('completionDate', true)}
                      />
                    </th>
                    <th className="px-3 py-2.5">
                      <SortHeaderButton
                        label="Buyer Name"
                        active={filters.sortField === 'buyer'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('buyer', false)}
                      />
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <SortHeaderButton
                        label="Net Received"
                        align="right"
                        active={filters.sortField === 'received'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('received', true)}
                      />
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <SortHeaderButton
                        label="Net Issued"
                        align="right"
                        active={filters.sortField === 'issued'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('issued', true)}
                      />
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <SortHeaderButton
                        label="Grey Stock"
                        align="right"
                        active={filters.sortField === 'stock'}
                        dir={filters.sortDir}
                        onClick={() => cycleSort('stock', true)}
                      />
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold text-slate-600 dark:text-slate-300">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {orders.map((order) => {
                    const isOpen = expanded.has(order.id);
                    const stockNeg = order.totalGreyStock < 0;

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
                          <td className={`${rowPad} w-10 text-slate-400`}>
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
                            <div className="flex items-center gap-1.5">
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

                          <td className={`${rowPad} max-w-[200px] truncate text-slate-700 dark:text-slate-200`} title={order.buyerName}>
                            {order.buyerName}
                          </td>

                          <td className={`${rowPad} text-right font-medium text-emerald-700 tabular-nums dark:text-emerald-400`}>
                            {formatIntKg(order.totalNetReceived)}
                          </td>

                          <td className={`${rowPad} text-right font-medium text-blue-700 tabular-nums dark:text-blue-400`}>
                            {formatIntKg(order.totalNetIssued)}
                          </td>

                          <td
                            className={`${rowPad} text-right font-bold tabular-nums ${
                              stockNeg
                                ? 'bg-rose-50/60 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400'
                                : 'bg-amber-50/50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300'
                            }`}
                          >
                            {formatIntKg(order.totalGreyStock)}
                          </td>

                          <td className={`${rowPad} text-right`}>
                            <div
                              className="inline-flex items-center gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => onOpenDetails(order)}
                                title="View Details"
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                              >
                                <Eye className="h-3 w-3" />
                                Details
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenSnip(order)}
                                title="Snip Order Card"
                                aria-label={`Snip ${order.orderNo}`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                              >
                                <Camera className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Elevated Accordion Inspector Panel (Layer 2) */}
                        {isOpen && (
                          <tr className="bg-slate-50/90 dark:bg-slate-950/60">
                            <td colSpan={9} className="p-3 sm:px-6 sm:py-3.5">
                              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
                                {/* Order Context Bar */}
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                                    <StatusTextBadge status={order.status} />
                                    <span className="tabular-nums">
                                      <strong className="font-semibold text-slate-900 dark:text-slate-100">
                                        {order.itemCount}
                                      </strong>{' '}
                                      line {order.itemCount === 1 ? 'item' : 'items'}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>Completion: {order.completionDate || '—'}</span>
                                    {order.ownerUnits.length > 0 && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>Unit: {order.ownerUnits.join(', ')}</span>
                                      </>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-3">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                        Issued {order.issuedPct}%
                                      </span>
                                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                        <div
                                          className={`h-full rounded-full ${
                                            order.issuedPct >= 100 ? 'bg-emerald-500' : 'bg-blue-600'
                                          }`}
                                          style={{ width: `${Math.min(100, Math.max(0, order.issuedPct))}%` }}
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

                                {/* Sticky-First-Column Layer 2 Matrix */}
                                <div className="overflow-x-auto">
                                  <table className="w-full border-collapse text-left text-[11px]">
                                    <thead className="border-b border-slate-200 bg-slate-100/60 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                                      <tr>
                                        <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2 dark:bg-slate-800">
                                          Colour
                                        </th>
                                        <th className="px-3 py-2">Fabric Type</th>
                                        <th className="px-3 py-2">Fab Style</th>
                                        {hasOwnerUnit && <th className="px-3 py-2">Unit</th>}
                                        {customColumns.map((col) => (
                                          <th key={col} className="px-3 py-2 whitespace-nowrap">
                                            {col}
                                          </th>
                                        ))}
                                        <th className="px-3 py-2 text-right">Total Received</th>
                                        <th className="px-3 py-2 text-right">Total Issued</th>
                                        <th className="px-3 py-2 text-right">Total Stock</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                                      {order.items.map((it, idx) => {
                                        const matchColor =
                                          (filters.color && it.colour === filters.color) ||
                                          cellMatchesQuery(it.colour, filters.search);
                                        const matchFab =
                                          (filters.fabType && it.fabType === filters.fabType) ||
                                          cellMatchesQuery(it.fabType, filters.search);
                                        const matchStyle = cellMatchesQuery(it.fabStyle, filters.search);
                                        const matchUnit =
                                          (filters.ownerUnit && it.ownerUnit === filters.ownerUnit) ||
                                          cellMatchesQuery(it.ownerUnit, filters.search);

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
                                              className={`sticky left-0 z-10 bg-inherit ${subPad} font-medium text-slate-900 dark:text-slate-100 ${
                                                matchColor ? 'ring-1 ring-inset ring-amber-400 bg-amber-50/60 dark:bg-amber-500/15' : ''
                                              }`}
                                            >
                                              {it.colour}
                                            </td>
                                            <td
                                              className={`${subPad} text-slate-700 dark:text-slate-300 ${
                                                matchFab ? 'ring-1 ring-inset ring-amber-400 bg-amber-50/60 dark:bg-amber-500/15' : ''
                                              }`}
                                            >
                                              {it.fabType}
                                            </td>
                                            <td
                                              className={`${subPad} text-slate-600 dark:text-slate-400 ${
                                                matchStyle ? 'ring-1 ring-inset ring-amber-400 bg-amber-50/60 dark:bg-amber-500/15' : ''
                                              }`}
                                            >
                                              {it.fabStyle}
                                            </td>
                                            {hasOwnerUnit && (
                                              <td
                                                className={`${subPad} text-slate-600 dark:text-slate-400 ${
                                                  matchUnit ? 'ring-1 ring-inset ring-amber-400 bg-amber-50/60 dark:bg-amber-500/15' : ''
                                                }`}
                                              >
                                                {it.ownerUnit || '—'}
                                              </td>
                                            )}
                                            {customColumns.map((col) => (
                                              <td key={col} className={`${subPad} text-slate-600 dark:text-slate-400`}>
                                                {it.customFields[col] || '—'}
                                              </td>
                                            ))}
                                            <td className={`${subPad} text-right font-medium text-emerald-700 tabular-nums dark:text-emerald-400`}>
                                              {formatIntKg(it.netReceivedQty)}
                                            </td>
                                            <td className={`${subPad} text-right font-medium text-blue-700 tabular-nums dark:text-blue-400`}>
                                              {formatIntKg(it.netIssuedQty)}
                                            </td>
                                            <td
                                              className={`${subPad} text-right font-semibold tabular-nums ${
                                                it.stockQty < 0
                                                  ? 'text-rose-700 dark:text-rose-400'
                                                  : 'text-amber-700 dark:text-amber-400'
                                              }`}
                                            >
                                              {formatIntKg(it.stockQty)}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                    <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold dark:border-slate-700 dark:bg-slate-800/60">
                                      <tr>
                                        <td
                                          colSpan={3 + (hasOwnerUnit ? 1 : 0) + customColumns.length}
                                          className="px-3 py-1.5 text-slate-700 dark:text-slate-200"
                                        >
                                          Subtotal ({order.itemCount} rows)
                                        </td>
                                        <td className="px-3 py-1.5 text-right text-emerald-700 tabular-nums dark:text-emerald-400">
                                          {formatIntKg(order.totalNetReceived)}
                                        </td>
                                        <td className="px-3 py-1.5 text-right text-blue-700 tabular-nums dark:text-blue-400">
                                          {formatIntKg(order.totalNetIssued)}
                                        </td>
                                        <td
                                          className={`px-3 py-1.5 text-right tabular-nums ${
                                            stockNeg
                                              ? 'text-rose-700 dark:text-rose-400'
                                              : 'text-amber-800 dark:text-amber-300'
                                          }`}
                                        >
                                          {formatIntKg(order.totalGreyStock)}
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
