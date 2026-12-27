import { Fragment, useMemo, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  convertPmcGroupToSnipOrder,
  type KnittingStatusOrder,
  type PmcFilterState,
  type PmcOrderGroup,
  type PmcPayload,
  type PmcStatusCategory,
} from '../../../shared/knittingStatusEngine.ts';
import {
  PmcStatusBadge,
  calcCompletionPct,
  formatKg,
  matchesHighlight,
} from './knittingUi.tsx';

interface TextileClosePmcPanelProps {
  payload: PmcPayload | null;
  loading: boolean;
  error: string;
  filters: PmcFilterState;
  searchInput: string;
  page: number;
  pageSize: number;
  onSearchInputChange: (val: string) => void;
  onUpdateFilters: (patch: Partial<PmcFilterState>) => void;
  onClearFilters: () => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onViewDetails: (group: PmcOrderGroup) => void;
  onSnip: (order: KnittingStatusOrder) => void;
  onRetry: () => void;
}

export function TextileClosePmcPanel({
  payload,
  loading,
  error,
  filters,
  searchInput,
  page,
  pageSize,
  onSearchInputChange,
  onUpdateFilters,
  onClearFilters,
  onPageChange,
  onPageSizeChange,
  onViewDetails,
  onSnip,
  onRetry,
}: TextileClosePmcPanelProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const groups = payload?.groups ?? [];
  const kpis = payload?.kpis ?? {
    completeOrders: 0,
    cancelOrders: 0,
    runningOrders: 0,
    greyQty: 0,
    productionQty: 0,
  };
  const facets = payload?.facets ?? {
    buyers: [],
    leaders: [],
    statuses: [],
  };

  const totalFilteredGroups = payload?.totalFilteredGroups ?? 0;
  const totalFilteredRecords = payload?.totalFilteredRecords ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalFilteredGroups / pageSize));
  const prodPct = calcCompletionPct(kpis.productionQty, kpis.greyQty);

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (filters.search?.trim()) {
      chips.push({
        key: 'search',
        label: `Search: "${filters.search.trim()}"`,
        clear: () => {
          onSearchInputChange('');
          onUpdateFilters({ search: '' });
        },
      });
    }
    if (filters.statusCategory && filters.statusCategory !== 'all') {
      const catLabel =
        filters.statusCategory === 'complete'
          ? 'Complete'
          : filters.statusCategory === 'cancel'
          ? 'Cancelled'
          : 'Running';
      chips.push({
        key: 'statusCategory',
        label: `Status Group: ${catLabel}`,
        clear: () => onUpdateFilters({ statusCategory: 'all' }),
      });
    }
    if (filters.statusExact) {
      chips.push({
        key: 'statusExact',
        label: `Exact Status: ${filters.statusExact}`,
        clear: () => onUpdateFilters({ statusExact: '' }),
      });
    }
    if (filters.buyer) {
      chips.push({ key: 'buyer', label: `Buyer: ${filters.buyer}`, clear: () => onUpdateFilters({ buyer: '' }) });
    }
    if (filters.leader) {
      chips.push({ key: 'leader', label: `Leader: ${filters.leader}`, clear: () => onUpdateFilters({ leader: '' }) });
    }
    return chips;
  }, [filters, onSearchInputChange, onUpdateFilters]);

  const drawerActiveCount = activeChips.filter(
    (c) => !['search', 'buyer'].includes(c.key)
  ).length;

  const allExpanded = groups.length > 0 && groups.every((g) => expandedIds.has(g.id));
  const toggleRow = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleExpandAll = () => {
    if (allExpanded) setExpandedIds(new Set());
    else setExpandedIds(new Set(groups.map((g) => g.id)));
  };

  const toggleCategory = (cat: PmcStatusCategory) => {
    onUpdateFilters({
      statusCategory: filters.statusCategory === cat ? 'all' : cat,
      statusExact: '',
    });
  };

  const searchQ = (filters.search ?? '').trim();

  const renderStatusCard = (
    label: string,
    count: number,
    cat: PmcStatusCategory,
    accent: 'emerald' | 'rose' | 'blue'
  ) => {
    const active = filters.statusCategory === cat;
    const cls = {
      emerald: active
        ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/25 dark:border-emerald-400 dark:bg-emerald-500/15'
        : 'border-slate-200 hover:border-emerald-300 dark:border-slate-800',
      rose: active
        ? 'border-rose-600 bg-rose-50/70 ring-2 ring-rose-500/25 dark:border-rose-400 dark:bg-rose-500/15'
        : 'border-slate-200 hover:border-rose-300 dark:border-slate-800',
      blue: active
        ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/25 dark:border-blue-400 dark:bg-blue-500/15'
        : 'border-slate-200 hover:border-blue-300 dark:border-slate-800',
    }[accent];
    const numCls = {
      emerald: 'text-emerald-700 dark:text-emerald-400',
      rose: 'text-rose-700 dark:text-rose-400',
      blue: 'text-blue-700 dark:text-blue-400',
    }[accent];

    return (
      <button
        type="button"
        onClick={() => toggleCategory(cat)}
        className={`rounded-xl border bg-white p-3.5 text-left transition dark:bg-slate-900 ${cls}`}
      >
        <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {label}
        </div>
        <div className={`mt-1 text-2xl font-bold tabular-nums ${numCls}`}>
          {count.toLocaleString()}
        </div>
        <div className="mt-0.5 text-[10px] text-slate-400">Unique Order No.</div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* 5-Card KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {renderStatusCard('Complete Orders', kpis.completeOrders, 'complete', 'emerald')}
        {renderStatusCard('Cancel Orders', kpis.cancelOrders, 'cancel', 'rose')}
        {renderStatusCard('Running Orders', kpis.runningOrders, 'running', 'blue')}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Grey QTY
          </div>
          <div className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {formatKg(kpis.greyQty)}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-400">Kg · {totalFilteredRecords} lines</div>
        </div>
        <div className="col-span-2 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 lg:col-span-1 dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
            <span>Production QTY</span>
            <span className="tabular-nums">{prodPct}%</span>
          </div>
          <div className="mt-1 text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatKg(kpis.productionQty)}
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-emerald-200/70 dark:bg-emerald-500/20">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all"
              style={{ width: `${prodPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Top Command Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => onSearchInputChange(e.target.value)}
              placeholder="Search Order No., Buyer, Team Leader, Status, Color, Fab. Type..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  onSearchInputChange('');
                  onUpdateFilters({ search: '' });
                }}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={filters.buyer ?? ''}
            onChange={(e) => onUpdateFilters({ buyer: e.target.value })}
            aria-label="Filter by buyer"
            className="max-w-[190px] rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="">All Buyers ({facets.buyers.length})</option>
            {facets.buyers.map((b) => (
              <option key={b.value} value={b.value}>
                {b.value} ({b.count})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
              drawerOpen || drawerActiveCount > 0
                ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-500/15 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
            {drawerActiveCount > 0 && (
              <span className="rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                {drawerActiveCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleExpandAll}
            disabled={groups.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {allExpanded ? (
              <>
                <ChevronsDownUp className="h-3.5 w-3.5" /> Collapse All
              </>
            ) : (
              <>
                <ChevronsUpDown className="h-3.5 w-3.5" /> Expand Page
              </>
            )}
          </button>
        </div>

        {/* Active Filter Chips */}
        {activeChips.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Filter className="h-3 w-3" /> Active:
            </span>
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.clear}
                className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-200"
              >
                {chip.label}
                <X className="h-3 w-3" />
              </button>
            ))}
            <button
              type="button"
              onClick={onClearFilters}
              className="ml-1 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400"
            >
              <RotateCcw className="h-3 w-3" /> Clear All Filters
            </button>
          </div>
        )}

        {/* Faceted Filter Panel (4 PMC Filters) */}
        {drawerOpen && (
          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-3 dark:border-slate-800">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Buyer Name
              </label>
              <select
                value={filters.buyer ?? ''}
                onChange={(e) => onUpdateFilters({ buyer: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">All Buyers</option>
                {facets.buyers.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.value} ({b.count})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Team Leader
              </label>
              <select
                value={filters.leader ?? ''}
                onChange={(e) => onUpdateFilters({ leader: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">All Team Leaders</option>
                {facets.leaders.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.value} ({l.count})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Status (Exact Values)
              </label>
              <select
                value={filters.statusExact ?? ''}
                onChange={(e) => onUpdateFilters({ statusExact: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">All Exact Statuses</option>
                {facets.statuses.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.value} ({s.count})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Error State */}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 dark:border-rose-500/40 dark:bg-slate-900"
          >
            Retry
          </button>
        </div>
      )}

      {/* Desktop 10-Col Table + Inspector Drawer Row (8-Col Layer 2) */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-600 dark:bg-slate-800/90 dark:text-slate-300">
              <tr>
                <th className="w-10 border-b border-slate-200 px-2 py-3 dark:border-slate-700" />
                <th className="border-b border-slate-200 px-2.5 py-3 font-semibold dark:border-slate-700">Status</th>
                <th className="border-b border-slate-200 px-3 py-3 font-semibold dark:border-slate-700">Order No.</th>
                <th className="border-b border-slate-200 px-2.5 py-3 font-semibold dark:border-slate-700">Buyer Name</th>
                <th className="border-b border-slate-200 px-2.5 py-3 font-semibold dark:border-slate-700">Team Leader</th>
                <th className="border-b border-slate-200 px-2.5 py-3 text-right font-semibold dark:border-slate-700">Total Req QTY</th>
                <th className="border-b border-slate-200 px-2.5 py-3 text-right font-semibold dark:border-slate-700">Total Grey QTY</th>
                <th className="border-b border-slate-200 px-2.5 py-3 text-right font-semibold dark:border-slate-700">Total Production</th>
                <th className="border-b border-slate-200 px-2.5 py-3 text-right font-semibold dark:border-slate-700">Total Knit Balance</th>
                <th className="border-b border-slate-200 px-3 py-3 text-right font-semibold dark:border-slate-700">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading && groups.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-600" />
                    Loading Textile Close By PMC...
                  </td>
                </tr>
              ) : groups.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-slate-500 dark:text-slate-400">
                    No PMC orders match your current filters.
                  </td>
                </tr>
              ) : (
                groups.map((g) => {
                  const isExp = expandedIds.has(g.id);
                  const railColor =
                    g.statusCategory === 'complete'
                      ? 'border-l-emerald-500'
                      : g.statusCategory === 'cancel'
                      ? 'border-l-rose-500'
                      : 'border-l-blue-600';

                  return (
                    <Fragment key={g.id}>
                      <tr
                        tabIndex={0}
                        aria-expanded={isExp}
                        onClick={() => toggleRow(g.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleRow(g.id);
                          }
                        }}
                        className={`cursor-pointer transition hover:bg-blue-50/40 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/40 dark:hover:bg-slate-800/60 ${
                          isExp ? 'bg-blue-50/30 dark:bg-blue-950/20' : ''
                        }`}
                      >
                        <td className="px-2 py-2.5 text-center">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-500">
                            {isExp ? (
                              <ChevronDown className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </span>
                        </td>
                        <td className="px-2.5 py-2.5">
                          <PmcStatusBadge status={g.primaryStatus} category={g.statusCategory} />
                        </td>
                        <td className="px-3 py-2.5 font-bold text-[#0f2942] dark:text-blue-300">
                          <div>{g.orderNo}</div>
                          <div className="text-[10px] font-medium text-slate-400">
                            {g.itemCount} line{g.itemCount === 1 ? '' : 's'}
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                          {g.buyerName}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-600 dark:text-slate-300">
                          {g.teamLeader}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-medium tabular-nums text-slate-700 dark:text-slate-300">
                          {formatKg(g.totalReqQty)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-medium tabular-nums text-slate-800 dark:text-slate-200">
                          {formatKg(g.totalGreyQty)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatKg(g.totalProduction)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                          {formatKg(g.totalKnitBal)}
                        </td>
                        <td
                          className="px-3 py-2.5 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onViewDetails(g)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                            >
                              <Eye className="h-3.5 w-3.5" /> Details
                            </button>
                            <button
                              type="button"
                              title="Snip Order"
                              onClick={() => onSnip(convertPmcGroupToSnipOrder(g))}
                              className="inline-flex items-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            >
                              <Camera className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExp && (
                        <tr className="bg-slate-50/90 dark:bg-slate-950/70">
                          <td colSpan={10} className={`border-l-4 p-0 ${railColor}`}>
                            <div className="space-y-2.5 p-3.5">
                              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2 dark:border-slate-800 dark:bg-slate-900">
                                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                                  <span className="font-bold text-slate-900 dark:text-slate-100">
                                    {g.orderNo} · {g.itemCount} line{g.itemCount === 1 ? '' : 's'}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <div className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                      <div
                                        className={`h-full rounded-full ${
                                          g.statusCategory === 'complete'
                                            ? 'bg-emerald-500'
                                            : g.statusCategory === 'cancel'
                                            ? 'bg-rose-500'
                                            : 'bg-blue-600'
                                        }`}
                                        style={{ width: `${g.completionPct}%` }}
                                      />
                                    </div>
                                    <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                                      {g.completionPct}% vs Req
                                    </span>
                                  </div>
                                  {g.closedDate && (
                                    <span className="text-slate-500">Closed: {g.closedDate}</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onSnip(convertPmcGroupToSnipOrder(g))}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                  >
                                    <Camera className="h-3 w-3" /> Snip
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onViewDetails(g)}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#0f2942] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#173b5e]"
                                  >
                                    <Eye className="h-3 w-3" /> View Details
                                  </button>
                                </div>
                              </div>

                              {/* 8-Column Layer 2 Matrix */}
                              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                                <div className="overflow-x-auto">
                                  <table className="w-full min-w-[740px] border-collapse text-left text-[11px]">
                                    <thead className="bg-slate-100 text-[10px] uppercase tracking-wider text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                      <tr>
                                        <th className="sticky left-0 z-10 border-b border-slate-200 bg-slate-100 px-3 py-2 font-semibold dark:border-slate-700 dark:bg-slate-800">
                                          Color
                                        </th>
                                        <th className="border-b border-slate-200 px-2.5 py-2 font-semibold dark:border-slate-700">Fab. Type</th>
                                        <th className="border-b border-slate-200 px-2.5 py-2 text-center font-semibold dark:border-slate-700">FGSM</th>
                                        <th className="border-b border-slate-200 px-2.5 py-2 font-semibold dark:border-slate-700">F.Width</th>
                                        <th className="border-b border-slate-200 px-2.5 py-2 text-right font-semibold dark:border-slate-700">Req QTY</th>
                                        <th className="border-b border-slate-200 px-2.5 py-2 text-right font-semibold dark:border-slate-700">Grey QTY</th>
                                        <th className="border-b border-slate-200 px-2.5 py-2 text-right font-semibold dark:border-slate-700">Production</th>
                                        <th className="border-b border-slate-200 px-2.5 py-2 text-right font-semibold dark:border-slate-700">Knit Balance</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                      {g.items.map((it, idx) => {
                                        const ring =
                                          'rounded ring-2 ring-inset ring-blue-500/70 bg-blue-50/70 dark:bg-blue-500/15';
                                        return (
                                          <tr
                                            key={it.id}
                                            className={
                                              idx % 2 === 0
                                                ? 'bg-white dark:bg-slate-900'
                                                : 'bg-slate-50/70 dark:bg-slate-800/30'
                                            }
                                          >
                                            <td
                                              className={`sticky left-0 z-10 bg-inherit px-3 py-1.5 font-semibold text-slate-900 dark:text-slate-100 ${
                                                matchesHighlight(it.color, searchQ) ? ring : ''
                                              }`}
                                            >
                                              {it.color}
                                            </td>
                                            <td
                                              className={`px-2.5 py-1.5 text-slate-700 dark:text-slate-200 ${
                                                matchesHighlight(it.fabType, searchQ) ? ring : ''
                                              }`}
                                            >
                                              {it.fabType}
                                            </td>
                                            <td className="px-2.5 py-1.5 text-center tabular-nums text-slate-700 dark:text-slate-300">
                                              {it.fgsm}
                                            </td>
                                            <td className="px-2.5 py-1.5 tabular-nums text-slate-700 dark:text-slate-300">
                                              {it.fWidth}
                                            </td>
                                            <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                                              {formatKg(it.reqQty)}
                                            </td>
                                            <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                                              {formatKg(it.greyQty)}
                                            </td>
                                            <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                              {formatKg(it.production)}
                                            </td>
                                            <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                                              {formatKg(it.knitBal)}
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                    <tfoot className="border-t border-slate-200 bg-slate-100/90 font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100">
                                      <tr>
                                        <td colSpan={4} className="px-3 py-1.5 text-right text-[10px] uppercase tracking-wide text-slate-500">
                                          Order Total ({g.items.length} lines)
                                        </td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums">{formatKg(g.totalReqQty)}</td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums">{formatKg(g.totalGreyQty)}</td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400">{formatKg(g.totalProduction)}</td>
                                        <td className="px-2.5 py-1.5 text-right tabular-nums text-amber-700 dark:text-amber-400">{formatKg(g.totalKnitBal)}</td>
                                      </tr>
                                    </tfoot>
                                  </table>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Card Fallback */}
      <div className="space-y-2.5 md:hidden">
        {loading && groups.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-600" />
            Loading PMC Orders...
          </div>
        ) : groups.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            No PMC orders match your filters.
          </div>
        ) : (
          groups.map((g) => (
            <div
              key={g.id}
              className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#0f2942] dark:text-blue-300">{g.orderNo}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {g.buyerName} · {g.teamLeader}
                  </div>
                </div>
                <PmcStatusBadge status={g.primaryStatus} category={g.statusCategory} />
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/50">
                  <div className="text-slate-500">Grey / Prod</div>
                  <div className="font-semibold tabular-nums">
                    {formatKg(g.totalGreyQty)} / <span className="text-emerald-600">{formatKg(g.totalProduction)}</span>
                  </div>
                </div>
                <div className="rounded-lg bg-amber-50/70 p-2 dark:bg-amber-500/10">
                  <div className="text-amber-700 dark:text-amber-300">Knit Balance</div>
                  <div className="font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    {formatKg(g.totalKnitBal)}
                  </div>
                </div>
              </div>
              <div className="mt-2.5 flex justify-end gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onViewDetails(g)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                >
                  Details
                </button>
                <button
                  type="button"
                  onClick={() => onSnip(convertPmcGroupToSnipOrder(g))}
                  className="rounded-lg bg-[#0f2942] px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  Snip
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="text-slate-600 dark:text-slate-300">
          Showing{' '}
          <strong className="tabular-nums text-slate-900 dark:text-slate-100">
            {totalFilteredGroups === 0 ? 0 : (page - 1) * pageSize + 1}–
            {Math.min(page * pageSize, totalFilteredGroups)}
          </strong>{' '}
          of <strong className="tabular-nums text-slate-900 dark:text-slate-100">{totalFilteredGroups}</strong> unique orders
          <span className="ml-1.5 text-slate-400">({totalFilteredRecords} lines)</span>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Rows per page"
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {[25, 50, 100].map((s) => (
              <option key={s} value={s}>
                {s} / page
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Prev
          </button>
          <span className="tabular-nums text-slate-600 dark:text-slate-300">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
