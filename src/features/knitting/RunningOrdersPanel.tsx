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
import type {
  KnittingCondition,
  KnittingStatusOrder,
  OtdState,
  RunningOrdersFilterState,
  RunningOrdersPayload,
} from '../../../shared/knittingStatusEngine.ts';
import {
  ConditionBadge,
  OtdBadge,
  calcCompletionPct,
  formatKg,
  matchesHighlight,
} from './knittingUi.tsx';

interface RunningOrdersPanelProps {
  payload: RunningOrdersPayload | null;
  loading: boolean;
  error: string;
  filters: RunningOrdersFilterState;
  searchInput: string;
  page: number;
  pageSize: number;
  onSearchInputChange: (val: string) => void;
  onUpdateFilters: (patch: Partial<RunningOrdersFilterState>) => void;
  onClearFilters: () => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onViewDetails: (order: KnittingStatusOrder) => void;
  onSnip: (order: KnittingStatusOrder) => void;
  onRetry: () => void;
}

export function RunningOrdersPanel({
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
}: RunningOrdersPanelProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const orders = payload?.orders ?? [];
  const kpis = payload?.kpis ?? {
    totalOrders: 0,
    runningOrders: 0,
    completeOrders: 0,
    pendingOrders: 0,
    requiredQty: 0,
    greyQty: 0,
    productionQty: 0,
    knittingBalance: 0,
  };
  const facets = payload?.facets ?? {
    buyers: [],
    leaders: [],
    fabTypes: [],
    colors: [],
    gaugeDias: [],
    fgsms: [],
    otdStatuses: [],
    pmcStartDates: [],
    pmcEndDates: [],
  };

  const totalFiltered = payload?.totalFiltered ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const balancePct = calcCompletionPct(kpis.productionQty, kpis.greyQty);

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
    if (filters.condition && filters.condition !== 'all') {
      chips.push({
        key: 'condition',
        label: `Condition: ${filters.condition}`,
        clear: () => onUpdateFilters({ condition: 'all' }),
      });
    }
    if (filters.buyer) {
      chips.push({ key: 'buyer', label: `Buyer: ${filters.buyer}`, clear: () => onUpdateFilters({ buyer: '' }) });
    }
    if (filters.leader) {
      chips.push({ key: 'leader', label: `Leader: ${filters.leader}`, clear: () => onUpdateFilters({ leader: '' }) });
    }
    if (filters.fabType) {
      chips.push({ key: 'fabType', label: `Fab. Type: ${filters.fabType}`, clear: () => onUpdateFilters({ fabType: '' }) });
    }
    if (filters.color) {
      chips.push({ key: 'color', label: `Color: ${filters.color}`, clear: () => onUpdateFilters({ color: '' }) });
    }
    if (filters.gaugeDia) {
      chips.push({ key: 'gaugeDia', label: `Gauge & Dia: ${filters.gaugeDia}`, clear: () => onUpdateFilters({ gaugeDia: '' }) });
    }
    if (filters.fgsm) {
      chips.push({ key: 'fgsm', label: `FGSM: ${filters.fgsm}`, clear: () => onUpdateFilters({ fgsm: '' }) });
    }
    if (filters.otd && filters.otd !== 'all') {
      chips.push({ key: 'otd', label: `OTD: ${filters.otd}`, clear: () => onUpdateFilters({ otd: 'all' }) });
    }
    if (filters.pmcStartDate) {
      chips.push({ key: 'pmcStartDate', label: `PMC Start: ${filters.pmcStartDate}`, clear: () => onUpdateFilters({ pmcStartDate: '' }) });
    }
    if (filters.pmcStartFrom || filters.pmcStartTo) {
      chips.push({
        key: 'pmcStartRange',
        label: `PMC Start: ${filters.pmcStartFrom || '…'} → ${filters.pmcStartTo || '…'}`,
        clear: () => onUpdateFilters({ pmcStartFrom: '', pmcStartTo: '' }),
      });
    }
    if (filters.pmcEndDate) {
      chips.push({ key: 'pmcEndDate', label: `PMC End: ${filters.pmcEndDate}`, clear: () => onUpdateFilters({ pmcEndDate: '' }) });
    }
    if (filters.pmcEndFrom || filters.pmcEndTo) {
      chips.push({
        key: 'pmcEndRange',
        label: `PMC End: ${filters.pmcEndFrom || '…'} → ${filters.pmcEndTo || '…'}`,
        clear: () => onUpdateFilters({ pmcEndFrom: '', pmcEndTo: '' }),
      });
    }
    return chips;
  }, [filters, onSearchInputChange, onUpdateFilters]);

  const drawerActiveCount = activeChips.filter(
    (c) => !['search', 'condition', 'buyer'].includes(c.key)
  ).length;

  const allExpanded = orders.length > 0 && orders.every((o) => expandedIds.has(o.id));
  const toggleRow = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleExpandAll = () => {
    if (allExpanded) {
      setExpandedIds(new Set());
    } else {
      setExpandedIds(new Set(orders.map((o) => o.id)));
    }
  };

  const setConditionCard = (cond: 'all' | KnittingCondition) => {
    onUpdateFilters({
      condition: filters.condition === cond && cond !== 'all' ? 'all' : cond,
    });
  };

  const searchQ = (filters.search ?? '').trim();

  const renderConditionCard = (
    label: string,
    value: number,
    cond: 'all' | KnittingCondition,
    accent: 'slate' | 'blue' | 'emerald' | 'amber'
  ) => {
    const isActive = (filters.condition ?? 'all') === cond;
    const accentClasses = {
      slate: isActive
        ? 'border-[#0f2942] bg-[#0f2942]/5 ring-2 ring-[#0f2942]/20 dark:border-blue-400 dark:bg-blue-500/10'
        : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700',
      blue: isActive
        ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-500/25 dark:border-blue-400 dark:bg-blue-500/15'
        : 'border-slate-200 hover:border-blue-300 dark:border-slate-800 dark:hover:border-blue-500/40',
      emerald: isActive
        ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/25 dark:border-emerald-400 dark:bg-emerald-500/15'
        : 'border-slate-200 hover:border-emerald-300 dark:border-slate-800 dark:hover:border-emerald-500/40',
      amber: isActive
        ? 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-500/25 dark:border-amber-400 dark:bg-amber-500/15'
        : 'border-slate-200 hover:border-amber-300 dark:border-slate-800 dark:hover:border-amber-500/40',
    }[accent];
    const numColor = {
      slate: 'text-slate-900 dark:text-slate-100',
      blue: 'text-blue-700 dark:text-blue-400',
      emerald: 'text-emerald-700 dark:text-emerald-400',
      amber: 'text-amber-700 dark:text-amber-400',
    }[accent];

    return (
      <button
        type="button"
        onClick={() => setConditionCard(cond)}
        className={`rounded-xl border bg-white p-3.5 text-left transition dark:bg-slate-900 ${accentClasses}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {label}
          </span>
          {isActive && cond !== 'all' && (
            <span className="h-2 w-2 rounded-full bg-current text-blue-600" />
          )}
        </div>
        <div className={`mt-1 text-2xl font-bold tabular-nums ${numColor}`}>
          {value.toLocaleString()}
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-4">
      {/* 8-Card Bento KPI Grid (2 Visual Groups: 4 Status + 4 Qty) */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {renderConditionCard('Total Orders', kpis.totalOrders, 'all', 'slate')}
          {renderConditionCard('Running Orders', kpis.runningOrders, 'Running', 'blue')}
          {renderConditionCard('Complete Order', kpis.completeOrders, 'Complete', 'emerald')}
          {renderConditionCard('Pending Orders', kpis.pendingOrders, 'Pending', 'amber')}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Required QTY
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {formatKg(kpis.requiredQty)}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">Kg</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Grey QTY
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
              {formatKg(kpis.greyQty)}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-400">Kg</div>
          </div>
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
              Production QTY
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatKg(kpis.productionQty)}
            </div>
            <div className="mt-0.5 text-[10px] text-emerald-600/80 dark:text-emerald-300/80">
              {balancePct}% of Grey
            </div>
          </div>
          <div className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5 dark:border-amber-500/30 dark:bg-amber-500/10">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
              Knitting Balance
            </div>
            <div className="mt-1 text-xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
              {formatKg(kpis.knittingBalance)}
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-500/20">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${balancePct}%` }}
              />
            </div>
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
              placeholder="Search Order No., Buyer, Leader, Color, Fabric, FGSM, Gauge & Dia..."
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
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={filters.condition ?? 'all'}
            onChange={(e) => onUpdateFilters({ condition: e.target.value as 'all' | KnittingCondition })}
            aria-label="Filter by condition"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">All Conditions</option>
            <option value="Running">Running ({kpis.runningOrders})</option>
            <option value="Complete">Complete ({kpis.completeOrders})</option>
            <option value="Pending">Pending ({kpis.pendingOrders})</option>
          </select>

          <select
            value={filters.buyer ?? ''}
            onChange={(e) => onUpdateFilters({ buyer: e.target.value })}
            aria-label="Filter by buyer"
            className="max-w-[180px] rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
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
            disabled={orders.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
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

        {/* Dismissible Active Filter Chips Strip */}
        {activeChips.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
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
              className="ml-1 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
            >
              <RotateCcw className="h-3 w-3" /> Clear All Filters
            </button>
          </div>
        )}

        {/* Collapsible Relational Faceted Filter Panel */}
        {drawerOpen && (
          <div className="mt-3 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 md:grid-cols-3 dark:border-slate-800">
            {/* Group 1: Scope */}
            <div className="space-y-2.5 rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Scope
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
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
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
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
            </div>

            {/* Group 2: Fabric Specs */}
            <div className="space-y-2.5 rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Fabric Specs
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    FAB. Type
                  </label>
                  <select
                    value={filters.fabType ?? ''}
                    onChange={(e) => onUpdateFilters({ fabType: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">All</option>
                    {facets.fabTypes.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.value} ({f.count})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Color
                  </label>
                  <select
                    value={filters.color ?? ''}
                    onChange={(e) => onUpdateFilters({ color: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">All</option>
                    {facets.colors.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.value} ({c.count})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Gauge & Dia
                  </label>
                  <select
                    value={filters.gaugeDia ?? ''}
                    onChange={(e) => onUpdateFilters({ gaugeDia: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">All</option>
                    {facets.gaugeDias.map((g) => (
                      <option key={g.value} value={g.value}>
                        {g.value} ({g.count})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    FGSM
                  </label>
                  <select
                    value={filters.fgsm ?? ''}
                    onChange={(e) => onUpdateFilters({ fgsm: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="">All</option>
                    {facets.fgsms.map((g) => (
                      <option key={g.value} value={g.value}>
                        {g.value} ({g.count})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Group 3: Schedule / OTD */}
            <div className="space-y-2.5 rounded-lg border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Schedule / OTD
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  OTD Status
                </label>
                <select
                  value={filters.otd ?? 'all'}
                  onChange={(e) => onUpdateFilters({ otd: e.target.value as 'all' | OtdState })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="all">All OTD States</option>
                  {facets.otdStatuses.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.value} ({o.count})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  PMC Knit Start (Specific Date or Range)
                </label>
                <select
                  value={filters.pmcStartDate ?? ''}
                  onChange={(e) => onUpdateFilters({ pmcStartDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="">Any PMC Start Date</option>
                  {facets.pmcStartDates.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.value} ({d.count})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="date"
                    value={filters.pmcStartFrom ?? ''}
                    onChange={(e) => onUpdateFilters({ pmcStartFrom: e.target.value })}
                    aria-label="PMC Start From"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="date"
                    value={filters.pmcStartTo ?? ''}
                    onChange={(e) => onUpdateFilters({ pmcStartTo: e.target.value })}
                    aria-label="PMC Start To"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  PMC Knit End (Specific Date or Range)
                </label>
                <select
                  value={filters.pmcEndDate ?? ''}
                  onChange={(e) => onUpdateFilters({ pmcEndDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="">Any PMC End Date</option>
                  {facets.pmcEndDates.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.value} ({d.count})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="date"
                    value={filters.pmcEndFrom ?? ''}
                    onChange={(e) => onUpdateFilters({ pmcEndFrom: e.target.value })}
                    aria-label="PMC End From"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="date"
                    value={filters.pmcEndTo ?? ''}
                    onChange={(e) => onUpdateFilters({ pmcEndTo: e.target.value })}
                    aria-label="PMC End To"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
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
            className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-300"
          >
            Retry
          </button>
        </div>
      )}

      {/* Desktop 12-Col Table + Inspector Drawer Row */}
      <div className="hidden overflow-hidden rounded-xl border border-slate-200 bg-white md:block dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1140px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-600 dark:bg-slate-800/90 dark:text-slate-300">
              <tr>
                <th className="w-10 border-b border-slate-200 px-2 py-3 text-center dark:border-slate-700" />
                <th className="border-b border-slate-200 px-3 py-3 font-semibold dark:border-slate-700">Order No.</th>
                <th className="border-b border-slate-200 px-2.5 py-3 font-semibold dark:border-slate-700">Condition</th>
                <th className="border-b border-slate-200 px-2.5 py-3 font-semibold dark:border-slate-700">Buyer Name</th>
                <th className="border-b border-slate-200 px-2.5 py-3 font-semibold dark:border-slate-700">Team Leader</th>
                <th className="border-b border-slate-200 px-2.5 py-3 font-semibold dark:border-slate-700">Knit Start</th>
                <th className="border-b border-slate-200 px-2.5 py-3 font-semibold dark:border-slate-700">Knit End</th>
                <th className="border-b border-slate-200 px-2.5 py-3 text-right font-semibold dark:border-slate-700">Req. Qty</th>
                <th className="border-b border-slate-200 px-2.5 py-3 text-right font-semibold dark:border-slate-700">Grey Qty</th>
                <th className="border-b border-slate-200 px-2.5 py-3 text-right font-semibold dark:border-slate-700">Production</th>
                <th className="border-b border-slate-200 px-2.5 py-3 text-right font-semibold dark:border-slate-700">Knit Balance</th>
                <th className="border-b border-slate-200 px-3 py-3 text-right font-semibold dark:border-slate-700">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading && orders.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-600" />
                    Loading Running Orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-slate-500 dark:text-slate-400">
                    No Running Orders match your current filters.
                  </td>
                </tr>
              ) : (
                orders.map((o) => {
                  const isExp = expandedIds.has(o.id);
                  const pct = calcCompletionPct(o.production, o.greyQty);
                  const railColor =
                    o.condition === 'Complete'
                      ? 'border-l-emerald-500'
                      : o.condition === 'Running'
                      ? 'border-l-blue-600'
                      : 'border-l-amber-500';

                  const sumHold = o.items.reduce((s, it) => s + it.hold, 0);
                  const sumReject = o.items.reduce((s, it) => s + it.reject, 0);
                  const sumItm = o.items.reduce((s, it) => s + it.itmQty, 0);

                  return (
                    <Fragment key={o.id}>
                      <tr
                        tabIndex={0}
                        aria-expanded={isExp}
                        onClick={() => toggleRow(o.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleRow(o.id);
                          }
                        }}
                        className={`cursor-pointer transition hover:bg-blue-50/40 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/40 dark:hover:bg-slate-800/60 ${
                          isExp ? 'bg-blue-50/30 dark:bg-blue-950/20' : ''
                        }`}
                      >
                        <td className="px-2 py-2.5 text-center">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700">
                            {isExp ? (
                              <ChevronDown className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-bold text-[#0f2942] dark:text-blue-300">
                          <div>{o.orderNo}</div>
                          <div className="text-[10px] font-medium text-slate-400">
                            {o.itemCount} item{o.itemCount === 1 ? '' : 's'}
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5">
                          <ConditionBadge condition={o.condition} />
                        </td>
                        <td className="px-2.5 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                          {o.buyerName}
                        </td>
                        <td className="px-2.5 py-2.5 text-slate-600 dark:text-slate-300">
                          {o.teamLeader}
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap">
                          <div className="text-[11px] font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {o.pmcKnitStartDate || '—'}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span className="text-[10px] tabular-nums text-slate-400">
                              {o.actualKnitStartDate || '—'}
                            </span>
                            <OtdBadge state={o.startOtd} />
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 whitespace-nowrap">
                          <div className="text-[11px] font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                            {o.pmcKnitEndDate || '—'}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span className="text-[10px] tabular-nums text-slate-400">
                              {o.actualKnitEndDate || '—'}
                            </span>
                            <OtdBadge state={o.endOtd} />
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-medium tabular-nums text-slate-700 dark:text-slate-300">
                          {formatKg(o.reqQty)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-medium tabular-nums text-slate-800 dark:text-slate-200">
                          {formatKg(o.greyQty)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatKg(o.production)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                          {formatKg(o.knitBalance)}
                        </td>
                        <td
                          className="px-3 py-2.5 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="View Details"
                              onClick={() => onViewDetails(o)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Details
                            </button>
                            <button
                              type="button"
                              title="Snip Order"
                              onClick={() => onSnip(o)}
                              className="inline-flex items-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                            >
                              <Camera className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Structured Inspector Drawer Row (Layer 2 — 17 cols) */}
                      {isExp && (
                        <tr className="bg-slate-50/90 dark:bg-slate-950/70">
                          <td colSpan={12} className={`border-l-4 p-0 ${railColor}`}>
                            <div className="p-3.5 space-y-2.5">
                              {/* Order Context Mini-Bar */}
                              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2 dark:border-slate-800 dark:bg-slate-900">
                                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                                  <span className="font-bold text-slate-900 dark:text-slate-100">
                                    {o.orderNo} · {o.itemCount} Fabric Spec{o.itemCount === 1 ? '' : 's'}
                                  </span>
                                  <div className="flex items-center gap-2">
                                    <div className="h-1.5 w-28 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                      <div
                                        className={`h-full rounded-full ${
                                          pct >= 100
                                            ? 'bg-emerald-500'
                                            : pct > 0
                                            ? 'bg-blue-600'
                                            : 'bg-amber-500'
                                        }`}
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                    <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                                      {pct}%
                                    </span>
                                  </div>
                                  <OtdBadge state={o.otdStatus} label="Overall OTD" />
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => onSnip(o)}
                                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                  >
                                    <Camera className="h-3 w-3" /> Snip
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onViewDetails(o)}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#0f2942] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#173b5e]"
                                  >
                                    <Eye className="h-3 w-3" /> View Details
                                  </button>
                                </div>
                              </div>

                              {/* Horizontal Scrollable 17-Column Layer 2 Matrix */}
                              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                                <div className="overflow-x-auto">
                                  <table className="w-full min-w-[1360px] border-collapse text-left text-[11px]">
                                    <thead className="bg-slate-100 text-[10px] uppercase tracking-wider text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                      <tr>
                                        <th className="sticky left-0 z-10 border-b border-slate-200 bg-slate-100 px-3 py-2 font-semibold dark:border-slate-700 dark:bg-slate-800">
                                          Color
                                        </th>
                                        <th className="border-b border-slate-200 px-2 py-2 font-semibold dark:border-slate-700">M/C Type</th>
                                        <th className="border-b border-slate-200 px-2 py-2 font-semibold dark:border-slate-700">Fab. Type</th>
                                        <th className="border-b border-slate-200 px-2 py-2 font-semibold dark:border-slate-700">FGSM</th>
                                        <th className="border-b border-slate-200 px-2 py-2 font-semibold dark:border-slate-700">F. Width</th>
                                        <th className="border-b border-slate-200 px-2 py-2 font-semibold dark:border-slate-700">Yarn Count</th>
                                        <th className="border-b border-slate-200 px-2 py-2 font-semibold dark:border-slate-700">Gauge & Dia</th>
                                        <th className="border-b border-slate-200 px-2 py-2 font-semibold dark:border-slate-700">Knit Start (PMC/ACT)</th>
                                        <th className="border-b border-slate-200 px-2 py-2 font-semibold dark:border-slate-700">Knit End (PMC/ACT)</th>
                                        <th className="border-b border-slate-200 px-2 py-2 text-right font-semibold dark:border-slate-700">Req. Qty</th>
                                        <th className="border-b border-slate-200 px-2 py-2 text-right font-semibold dark:border-slate-700">Grey Qty</th>
                                        <th className="border-b border-slate-200 px-2 py-2 text-right font-semibold dark:border-slate-700">Production</th>
                                        <th className="border-b border-slate-200 px-2 py-2 text-right font-semibold dark:border-slate-700">Hold</th>
                                        <th className="border-b border-slate-200 px-2 py-2 text-right font-semibold dark:border-slate-700">Reject</th>
                                        <th className="border-b border-slate-200 px-2 py-2 text-right font-semibold dark:border-slate-700">ITM QTY</th>
                                        <th className="border-b border-slate-200 px-2 py-2 text-right font-semibold dark:border-slate-700">Knit Balance</th>
                                        <th className="border-b border-slate-200 px-2 py-2 text-right font-semibold dark:border-slate-700">Avg. Prod/Day</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                      {o.items.length === 0 ? (
                                        <tr>
                                          <td colSpan={17} className="px-4 py-5 text-center text-slate-400">
                                            No Layer 2 fabric items recorded.
                                          </td>
                                        </tr>
                                      ) : (
                                        o.items.map((it, idx) => {
                                          const hlColor =
                                            (filters.color && it.color === filters.color) ||
                                            matchesHighlight(it.color, searchQ);
                                          const hlFab =
                                            (filters.fabType && it.fabType === filters.fabType) ||
                                            matchesHighlight(it.fabType, searchQ);
                                          const hlFgsm =
                                            (filters.fgsm && it.fgsm === filters.fgsm) ||
                                            matchesHighlight(it.fgsm, searchQ);
                                          const hlGauge =
                                            (filters.gaugeDia && it.gaugeDia === filters.gaugeDia) ||
                                            matchesHighlight(it.gaugeDia, searchQ);
                                          const condMatched =
                                            filters.condition &&
                                            filters.condition !== 'all' &&
                                            it.condition === filters.condition;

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
                                                  hlColor ? ring : ''
                                                }`}
                                              >
                                                {it.color}
                                              </td>
                                              <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                                                {it.mcType}
                                              </td>
                                              <td className={`px-2 py-1.5 text-slate-700 dark:text-slate-200 ${hlFab ? ring : ''}`}>
                                                {it.fabType}
                                              </td>
                                              <td className={`px-2 py-1.5 tabular-nums text-slate-700 dark:text-slate-300 ${hlFgsm ? ring : ''}`}>
                                                {it.fgsm}
                                              </td>
                                              <td className="px-2 py-1.5 tabular-nums text-slate-700 dark:text-slate-300">
                                                {it.fWidth}
                                              </td>
                                              <td className="px-2 py-1.5 text-slate-600 dark:text-slate-300">
                                                {it.yarnCount}
                                              </td>
                                              <td className={`px-2 py-1.5 text-slate-600 dark:text-slate-300 ${hlGauge ? ring : ''}`}>
                                                {it.gaugeDia}
                                              </td>
                                              <td className="px-2 py-1.5 whitespace-nowrap tabular-nums text-[10px]">
                                                <div className="text-slate-700 dark:text-slate-200">{it.pmcKnitStartDate || '—'}</div>
                                                <div className="text-slate-400">{it.actualKnitStartDate || '—'}</div>
                                              </td>
                                              <td className="px-2 py-1.5 whitespace-nowrap tabular-nums text-[10px]">
                                                <div className="text-slate-700 dark:text-slate-200">{it.pmcKnitEndDate || '—'}</div>
                                                <div className="text-slate-400">{it.actualKnitEndDate || '—'}</div>
                                              </td>
                                              <td className="px-2 py-1.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                                                {formatKg(it.reqQty)}
                                              </td>
                                              <td className="px-2 py-1.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                                                {formatKg(it.greyQty)}
                                              </td>
                                              <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                                {formatKg(it.production)}
                                              </td>
                                              <td className="px-2 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                                                {formatKg(it.hold)}
                                              </td>
                                              <td className="px-2 py-1.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                                                {formatKg(it.reject)}
                                              </td>
                                              <td className="px-2 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                                                {formatKg(it.itmQty)}
                                              </td>
                                              <td
                                                className={`px-2 py-1.5 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-400 ${
                                                  condMatched ? ring : ''
                                                }`}
                                              >
                                                <div className="flex flex-col items-end gap-0.5">
                                                  <span>{formatKg(it.knitBalance)}</span>
                                                  {condMatched && (
                                                    <ConditionBadge condition={it.condition} compact />
                                                  )}
                                                </div>
                                              </td>
                                              <td className="px-2 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-300">
                                                {formatKg(it.avgProdPerDay)}
                                              </td>
                                            </tr>
                                          );
                                        })
                                      )}
                                    </tbody>
                                    {o.items.length > 0 && (
                                      <tfoot className="border-t border-slate-200 bg-slate-100/90 font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100">
                                        <tr>
                                          <td colSpan={9} className="px-3 py-1.5 text-right text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                            Order Total ({o.items.length} specs)
                                          </td>
                                          <td className="px-2 py-1.5 text-right tabular-nums">{formatKg(o.reqQty)}</td>
                                          <td className="px-2 py-1.5 text-right tabular-nums">{formatKg(o.greyQty)}</td>
                                          <td className="px-2 py-1.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400">{formatKg(o.production)}</td>
                                          <td className="px-2 py-1.5 text-right tabular-nums">{formatKg(sumHold)}</td>
                                          <td className="px-2 py-1.5 text-right tabular-nums text-rose-600 dark:text-rose-400">{formatKg(sumReject)}</td>
                                          <td className="px-2 py-1.5 text-right tabular-nums">{formatKg(sumItm)}</td>
                                          <td className="px-2 py-1.5 text-right tabular-nums text-amber-700 dark:text-amber-400">{formatKg(o.knitBalance)}</td>
                                          <td className="px-2 py-1.5 text-right text-slate-400">—</td>
                                        </tr>
                                      </tfoot>
                                    )}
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

      {/* Responsive Mobile Card Fallback */}
      <div className="space-y-2.5 md:hidden">
        {loading && orders.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-600" />
            Loading Running Orders...
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            No Running Orders match your filters.
          </div>
        ) : (
          orders.map((o) => {
            const pct = calcCompletionPct(o.production, o.greyQty);
            return (
              <div
                key={o.id}
                className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[#0f2942] dark:text-blue-300">
                      {o.orderNo}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      {o.buyerName} · {o.teamLeader}
                    </div>
                  </div>
                  <ConditionBadge condition={o.condition} />
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/50">
                    <div className="text-slate-500">Grey / Prod</div>
                    <div className="font-semibold tabular-nums text-slate-800 dark:text-slate-100">
                      {formatKg(o.greyQty)} / <span className="text-emerald-600">{formatKg(o.production)}</span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-amber-50/70 p-2 dark:bg-amber-500/10">
                    <div className="text-amber-700 dark:text-amber-300">Knit Balance</div>
                    <div className="font-bold tabular-nums text-amber-700 dark:text-amber-400">
                      {formatKg(o.knitBalance)} ({pct}%)
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  <OtdBadge state={o.otdStatus} label="OTD" />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onViewDetails(o)}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onSnip(o)}
                      className="rounded-lg bg-[#0f2942] px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Snip
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="text-slate-600 dark:text-slate-300">
          Showing{' '}
          <strong className="tabular-nums text-slate-900 dark:text-slate-100">
            {totalFiltered === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalFiltered)}
          </strong>{' '}
          of <strong className="tabular-nums text-slate-900 dark:text-slate-100">{totalFiltered}</strong> unique orders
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
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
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
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
