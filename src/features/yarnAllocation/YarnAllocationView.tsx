import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns3,
  Download,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  WrapText,
  X,
} from 'lucide-react';
import type {
  YarnAllocSortDir,
  YarnAllocSortField,
  YarnAllocationLine,
  YarnAllocationOrderGroup,
  YarnAllocationPayload,
} from '../../../shared/yarnAllocationEngine.ts';
import { EmptyState, ErrorBanner, TableSkeleton } from '../../components/ui/Feedback.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiFetch, queryClient } from '../../lib/api.ts';
import {
  CopyOrderButton,
  PaginationFooter,
  SortHeaderButton,
  cellMatchesQuery,
  formatShortTime,
} from '../inventory/inventoryUi.tsx';
import { YarnAllocationColumnDrawer } from './YarnAllocationColumnDrawer.tsx';
import { YarnAllocationExcelImportModal } from './YarnAllocationExcelImportModal.tsx';
import {
  YARN_ALLOC_L2_COLUMNS,
  loadYarnAllocLayoutPrefs,
  saveYarnAllocLayoutPrefs,
  type YarnAllocColId,
  type YarnAllocLayoutPrefs,
} from './yarnAllocColumns.ts';

function formatKgNum(n: number): string {
  const abs = Math.abs(n);
  const hasDec = Math.abs(n - Math.round(n)) > 0.005;
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: hasDec ? 2 : 0,
    maximumFractionDigits: hasDec ? 2 : 0,
  });
  return n < 0 ? `-${formatted}` : formatted;
}

function formatBalanceDisplay(n: number): string {
  if (Math.abs(n) < 0.005) return '0';
  return formatKgNum(n);
}

function balanceToneClass(n: number): string {
  if (n < -0.005) return 'text-rose-600 dark:text-rose-400 font-semibold';
  if (n > 0.005) return 'text-amber-700 dark:text-amber-400 font-medium';
  return 'text-slate-500 dark:text-slate-400';
}

function StatusDotLabel({ value }: { value: string }) {
  const s = (value || '—').trim();
  if (!s || s === '—') return <span className="text-slate-400">—</span>;
  const low = s.toLowerCase();
  let dot = 'bg-slate-400';
  let text = 'text-slate-700 dark:text-slate-300';
  if (low.includes('allocat') && !low.includes('un') && !low.includes('not')) {
    dot = 'bg-emerald-500';
    text = 'text-emerald-700 dark:text-emerald-400';
  } else if (low.includes('complete') || low.includes('avail') || low.includes('deliver')) {
    dot = 'bg-emerald-500';
    text = 'text-emerald-700 dark:text-emerald-400';
  } else if (low.includes('pend') || low.includes('part') || low.includes('prog')) {
    dot = 'bg-amber-500';
    text = 'text-amber-700 dark:text-amber-400';
  } else if (low.includes('short') || low.includes('cancel') || low.includes('no stock')) {
    dot = 'bg-rose-500';
    text = 'text-rose-700 dark:text-rose-400';
  }
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-medium ${text}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
      <span>{s}</span>
    </span>
  );
}

export default function YarnAllocationView({ initialSearch }: { initialSearch?: string }) {
  const { user } = useAuth();

  // Per-user harmless layout preferences only (no business records or permissions)
  const [layoutPrefs, setLayoutPrefs] = useState<YarnAllocLayoutPrefs>(() =>
    loadYarnAllocLayoutPrefs(user?.id)
  );
  useEffect(() => {
    setLayoutPrefs(loadYarnAllocLayoutPrefs(user?.id));
  }, [user?.id]);

  const updateLayoutPrefs = useCallback(
    (next: YarnAllocLayoutPrefs) => {
      setLayoutPrefs(next);
      saveYarnAllocLayoutPrefs(user?.id, next);
    },
    [user?.id]
  );

  // Filters & pagination state
  const [searchInput, setSearchInput] = useState(initialSearch ?? '');
  const [search, setSearch] = useState(initialSearch ?? '');
  const [orderNumber, setOrderNumber] = useState('');
  const [buyer, setBuyer] = useState('');
  const [fabricsType, setFabricsType] = useState('');
  const [spinnersName, setSpinnersName] = useState('');
  const [allocationStatus, setAllocationStatus] = useState('');
  const [sortField, setSortField] = useState<YarnAllocSortField>('orderNumber');
  const [sortDir, setSortDir] = useState<YarnAllocSortDir>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // UI controls
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(() => new Set());
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [banner, setBanner] = useState<{ label: string; pct: number; kind: 'info' | 'success' | 'error' } | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Sync external initialSearch seed
  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearchInput(initialSearch);
      setSearch(initialSearch.trim());
      setPage(1);
    }
  }, [initialSearch]);

  // Debounce global search input & reset page to 1
  useEffect(() => {
    const t = window.setTimeout(() => {
      const next = searchInput.trim();
      setSearch((prev) => {
        if (prev !== next) setPage(1);
        return next;
      });
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // Close export menu on outside click
  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [exportMenuOpen]);

  const queryParams = useMemo(() => {
    const p = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sortField,
      sortDir,
    });
    if (search) p.set('search', search);
    if (orderNumber) p.set('orderNumber', orderNumber);
    if (buyer) p.set('buyer', buyer);
    if (fabricsType) p.set('fabricsType', fabricsType);
    if (spinnersName) p.set('spinnersName', spinnersName);
    if (allocationStatus) p.set('allocationStatus', allocationStatus);
    return p;
  }, [page, pageSize, sortField, sortDir, search, orderNumber, buyer, fabricsType, spinnersName, allocationStatus]);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['yarn-allocations', queryParams.toString()],
    queryFn: () =>
      apiFetch<YarnAllocationPayload>(`/api/yarn-allocations?${queryParams.toString()}`, {
        useEtag: true,
      }),
    placeholderData: (prev) => prev,
  });

  // Auto-expand when user explicitly selects a specific Order Number filter
  useEffect(() => {
    if (orderNumber && data?.orders?.some((o) => o.orderNumber === orderNumber)) {
      setExpandedOrders(new Set([orderNumber]));
    }
  }, [orderNumber, data?.orders]);

  const showTransientBanner = useCallback((kind: 'success' | 'error', label: string) => {
    setBanner({ kind, label, pct: kind === 'success' ? 100 : 0 });
    window.setTimeout(() => {
      setBanner((prev) => (prev && prev.label === label ? null : prev));
    }, 3600);
  }, []);

  const handleSync = async () => {
    setBanner({ kind: 'info', label: 'Syncing Yarn Allocation from cloud database...', pct: 45 });
    try {
      const p = new URLSearchParams(queryParams);
      p.set('forceRefresh', '1');
      await apiFetch<YarnAllocationPayload>(`/api/yarn-allocations?${p.toString()}`);
      await queryClient.invalidateQueries({ queryKey: ['yarn-allocations'] });
      showTransientBanner('success', 'Yarn Allocation synced with latest cloud data.');
    } catch (err) {
      showTransientBanner('error', err instanceof Error ? err.message : 'Cloud sync failed.');
    }
  };

  const handleExport = async (scope: 'filtered' | 'all') => {
    setExportMenuOpen(false);
    setBanner({
      kind: 'info',
      label: scope === 'all' ? 'Preparing full Excel workbook...' : 'Exporting filtered Yarn Allocation...',
      pct: 55,
    });
    try {
      const p = new URLSearchParams(queryParams);
      p.set('scope', scope);
      const res = await fetch(`/api/yarn-allocations/export?${p.toString()}`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const msg = await res.text().catch(() => 'Export failed.');
        throw new Error(msg || 'Export failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `yarn-allocation-${scope}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showTransientBanner(
        'success',
        `Downloaded ${scope === 'all' ? 'complete' : 'filtered'} Yarn Allocation workbook (.xlsx).`
      );
    } catch (err) {
      showTransientBanner('error', err instanceof Error ? err.message : 'Excel export failed.');
    }
  };

  const handleSort = (field: YarnAllocSortField) => {
    setPage(1);
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortField(field);
      setSortDir(field === 'orderNumber' ? 'desc' : 'asc');
    }
  };

  const clearAllFilters = () => {
    setSearchInput('');
    setSearch('');
    setOrderNumber('');
    setBuyer('');
    setFabricsType('');
    setSpinnersName('');
    setAllocationStatus('');
    setPage(1);
  };

  const visibleOrders = data?.orders ?? [];
  const allPageExpanded =
    visibleOrders.length > 0 && visibleOrders.every((o) => expandedOrders.has(o.orderNumber));

  const toggleOrder = (ordNo: string) => {
    setExpandedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(ordNo)) next.delete(ordNo);
      else next.add(ordNo);
      return next;
    });
  };

  const toggleExpandPage = () => {
    if (allPageExpanded) {
      setExpandedOrders(new Set());
    } else {
      setExpandedOrders(new Set(visibleOrders.map((o) => o.orderNumber)));
    }
  };

  const expandMatches = () => {
    const matched = data?.matchedLayer2OrderNumbers ?? [];
    if (matched.length === 0) return;
    setExpandedOrders((prev) => {
      const next = new Set(prev);
      for (const ord of matched) next.add(ord);
      return next;
    });
  };

  const visibleL2Cols = useMemo(() => {
    const hidden = new Set(layoutPrefs.hiddenCols);
    return YARN_ALLOC_L2_COLUMNS.filter((c) => !hidden.has(c.id));
  }, [layoutPrefs.hiddenCols]);

  const activeChips: Array<{ id: string; label: string; onClear: () => void }> = [];
  if (search) activeChips.push({ id: 'search', label: `Search: "${search}"`, onClear: () => { setSearchInput(''); setSearch(''); setPage(1); } });
  if (orderNumber) activeChips.push({ id: 'order', label: `Order: ${orderNumber}`, onClear: () => { setOrderNumber(''); setPage(1); } });
  if (buyer) activeChips.push({ id: 'buyer', label: `Buyer: ${buyer}`, onClear: () => { setBuyer(''); setPage(1); } });
  if (fabricsType) activeChips.push({ id: 'fab', label: `Fabric: ${fabricsType}`, onClear: () => { setFabricsType(''); setPage(1); } });
  if (spinnersName) activeChips.push({ id: 'spinner', label: `Spinner: ${spinnersName}`, onClear: () => { setSpinnersName(''); setPage(1); } });
  if (allocationStatus) activeChips.push({ id: 'status', label: `Status: ${allocationStatus}`, onClear: () => { setAllocationStatus(''); setPage(1); } });

  const kpis = data?.kpisFiltered ?? {
    totalOrders: 0,
    totalLines: 0,
    totalYarnRqQty: 0,
    totalAllocatedQty: 0,
    totalBalance: 0,
    allocationPct: 0,
  };

  const renderL2Cell = (
    colId: YarnAllocColId,
    line: YarnAllocationLine
  ) => {
    const val = line[colId];
    const isHit = Boolean(
      search &&
        colId !== 'yarnRqQty' &&
        colId !== 'allocatedQty' &&
        colId !== 'balance' &&
        cellMatchesQuery(val, search)
    );

    let content: React.ReactNode;
    if (colId === 'allocationStatus' || colId === 'yarnStockStatus' || colId === 'yarnDeliveryStatus') {
      content = <StatusDotLabel value={String(val || '—')} />;
    } else if (colId === 'yarnRqQty' || colId === 'allocatedQty') {
      content = <span className="tabular-nums">{formatKgNum(Number(val))}</span>;
    } else if (colId === 'balance') {
      const num = Number(val);
      content = <span className={`tabular-nums ${balanceToneClass(num)}`}>{formatBalanceDisplay(num)}</span>;
    } else if (colId === 'remarks') {
      content = val ? String(val) : <span className="text-slate-400">—</span>;
    } else {
      content = String(val || '—');
    }

    return (
      <span className={isHit ? 'rounded bg-amber-100 px-1 py-0.5 text-amber-950 dark:bg-amber-500/25 dark:text-amber-100' : ''}>
        {content}
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              <Package className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              Yarn Allocation
            </h1>
            {data && (
              <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                {data.totalFilteredOrders.toLocaleString('en-US')} orders ·{' '}
                {data.totalFilteredLines.toLocaleString('en-US')} lines
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            2-layer order hierarchy enriched with Knitting Status Team Leaders
            {data?.lastSyncedAt ? ` · Synced ${formatShortTime(data.lastSyncedAt)}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => updateLayoutPrefs({ ...layoutPrefs, wrapText: !layoutPrefs.wrapText })}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors ${
              layoutPrefs.wrapText
                ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
            title="Toggle text wrapping inside Layer 2 cells"
          >
            <WrapText className="h-3.5 w-3.5" />
            Wrap Text
          </button>

          <button
            type="button"
            onClick={() => setColumnsOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Columns3 className="h-3.5 w-3.5" />
            Columns
          </button>

          <button
            type="button"
            disabled={isFetching}
            onClick={() => void handleSync()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Sync Cloud
          </button>

          {data?.permissions.canUploadExcel && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#0f2942] px-3 text-xs font-semibold text-white hover:bg-[#173b5e] dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Excel
            </button>
          )}

          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export Excel
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>
            {exportMenuOpen && (
              <div className="absolute right-0 z-30 mt-1 w-48 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => void handleExport('filtered')}
                  className="block w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Export Filtered View (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => void handleExport('all')}
                  className="block w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Export Full Scope (.xlsx)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline Progress / Feedback Banner */}
      {banner && (
        <div
          className={`space-y-1.5 rounded-lg border px-4 py-2.5 text-xs ${
            banner.kind === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
              : banner.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
              : 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 font-medium">
            <span className="flex items-center gap-2">
              {banner.kind === 'info' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {banner.label}
            </span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="opacity-70 hover:opacity-100"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {banner.kind === 'info' && (
            <div className="h-1 overflow-hidden rounded-full bg-blue-200/70 dark:bg-blue-900/50">
              <div
                className="h-full rounded-full bg-blue-600 transition-all duration-300"
                style={{ width: `${banner.pct}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* 4-Card Bento KPI Strip */}
      {isLoading && !data ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 space-y-2.5 animate-pulse dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="h-3 w-24 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-7 w-28 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-2 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Orders
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-white">
                {kpis.totalOrders.toLocaleString('en-US')}
              </span>
              <span className="text-xs text-slate-500 tabular-nums dark:text-slate-400">
                {kpis.totalLines.toLocaleString('en-US')} lines
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[11px] font-medium uppercase tracking-wider text-blue-700 dark:text-blue-400">
              Yarn Required QTY
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tracking-tight text-blue-700 tabular-nums dark:text-blue-400">
                {formatKgNum(kpis.totalYarnRqQty)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">Kg</span>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <span>Allocation QTY</span>
              <span className="font-semibold tabular-nums">{kpis.allocationPct.toFixed(1)}%</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400">
                {formatKgNum(kpis.totalAllocatedQty)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">Kg</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, kpis.allocationPct))}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Balance
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-bold tracking-tight tabular-nums ${
                  kpis.totalBalance < -0.005
                    ? 'text-rose-600 dark:text-rose-400'
                    : kpis.totalBalance > 0.005
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {formatBalanceDisplay(kpis.totalBalance)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">Kg</span>
            </div>
          </div>
        </div>
      )}

      {/* Filter Command Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-2">
          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search Order No., Buyer, Color, Yarn, Lot #, Spinner..."
              className="h-9 w-full rounded-md border border-slate-200 bg-slate-50/60 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100 dark:focus:bg-slate-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            <select
              value={orderNumber}
              onChange={(e) => {
                setOrderNumber(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by Order Number"
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Order Number: All</option>
              {(data?.facets.orderNumbers ?? []).map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>

            <select
              value={buyer}
              onChange={(e) => {
                setBuyer(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by Buyer"
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Buyer: All</option>
              {(data?.facets.buyers ?? []).map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select
              value={fabricsType}
              onChange={(e) => {
                setFabricsType(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by Fabrics Type"
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Fabrics Type: All</option>
              {(data?.facets.fabricsTypes ?? []).map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>

            <select
              value={spinnersName}
              onChange={(e) => {
                setSpinnersName(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by Spinner's Name"
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Spinner: All</option>
              {(data?.facets.spinners ?? []).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={allocationStatus}
              onChange={(e) => {
                setAllocationStatus(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by Allocation Status"
              className="col-span-2 h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none sm:col-span-1 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">Allocation Status: All</option>
              {(data?.facets.allocationStatuses ?? []).map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Active Filter Chips + Actions Strip */}
        {(activeChips.length > 0 || (data?.matchedLayer2OrderNumbers.length ?? 0) > 0) && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              {activeChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={chip.onClear}
                  className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-200"
                >
                  <span>{chip.label}</span>
                  <X className="h-3 w-3" />
                </button>
              ))}
              {activeChips.length > 0 && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Clear All Filters
                </button>
              )}
            </div>

            {search && (data?.matchedLayer2OrderNumbers.length ?? 0) > 0 && (
              <button
                type="button"
                onClick={expandMatches}
                className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
              >
                <ChevronsUpDown className="h-3 w-3" />
                Expand Matches ({data!.matchedLayer2OrderNumbers.length})
              </button>
            )}
          </div>
        )}
      </div>

      {isError && (
        <ErrorBanner
          message={error instanceof Error ? error.message : 'Unable to load Yarn Allocation data.'}
          onRetry={() => void refetch()}
        />
      )}

      {/* 2-Layer Accordion Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {/* Table Master Control Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-4 py-2 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Order Summary (Layer 1)
          </div>
          <button
            type="button"
            disabled={visibleOrders.length === 0}
            onClick={toggleExpandPage}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {allPageExpanded ? (
              <>
                <ChevronsDownUp className="h-3.5 w-3.5" />
                Collapse All
              </>
            ) : (
              <>
                <ChevronsUpDown className="h-3.5 w-3.5" />
                Expand Page
              </>
            )}
          </button>
        </div>

        {isLoading && !data ? (
          <div className="p-4">
            <TableSkeleton rows={10} cols={8} />
          </div>
        ) : visibleOrders.length === 0 ? (
          <EmptyState
            title="No yarn allocations found"
            description={
              activeChips.length > 0
                ? 'Try clearing one or more active filters to view matching orders.'
                : 'No yarn allocation records are available in your assigned buyer scope.'
            }
            actionLabel={activeChips.length > 0 ? 'Clear All Filters' : undefined}
            onAction={activeChips.length > 0 ? clearAllFilters : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/90 text-left text-[11px] uppercase tracking-wide text-slate-600 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-300">
                  <th className="w-10 px-3 py-2.5 text-center" aria-label="Expand toggle" />
                  <th className="px-3 py-2.5">
                    <SortHeaderButton
                      label="Order Number"
                      active={sortField === 'orderNumber'}
                      dir={sortDir}
                      onClick={() => handleSort('orderNumber')}
                    />
                  </th>
                  <th className="px-3 py-2.5">
                    <SortHeaderButton
                      label="Buyer Name"
                      active={sortField === 'buyerName'}
                      dir={sortDir}
                      onClick={() => handleSort('buyerName')}
                    />
                  </th>
                  <th className="px-3 py-2.5">
                    <SortHeaderButton
                      label="Team Leader Name"
                      active={sortField === 'teamLeaderName'}
                      dir={sortDir}
                      onClick={() => handleSort('teamLeaderName')}
                    />
                  </th>
                  <th className="px-3 py-2.5">
                    <SortHeaderButton
                      label="Actual Yarn Requisition Date"
                      active={sortField === 'actualRequisitionDate'}
                      dir={sortDir}
                      onClick={() => handleSort('actualRequisitionDate')}
                    />
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <SortHeaderButton
                      label="Yarn Required QTY"
                      active={sortField === 'yarnRqQty'}
                      dir={sortDir}
                      align="right"
                      onClick={() => handleSort('yarnRqQty')}
                    />
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <SortHeaderButton
                      label="Allocation QTY"
                      active={sortField === 'allocatedQty'}
                      dir={sortDir}
                      align="right"
                      onClick={() => handleSort('allocatedQty')}
                    />
                  </th>
                  <th className="px-4 py-2.5 text-right">
                    <SortHeaderButton
                      label="Balance"
                      active={sortField === 'balance'}
                      dir={sortDir}
                      align="right"
                      onClick={() => handleSort('balance')}
                    />
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                {visibleOrders.map((order: YarnAllocationOrderGroup) => {
                  const isOpen = expandedOrders.has(order.orderNumber);
                  const orderMatchedL2 = Boolean(
                    search && data?.matchedLayer2OrderNumbers.includes(order.orderNumber)
                  );
                  return (
                    <Fragment key={order.orderNumber}>
                      {/* Layer 1 — Order Summary Row */}
                      <tr
                        onClick={() => toggleOrder(order.orderNumber)}
                        className={`cursor-pointer transition-colors ${
                          isOpen
                            ? 'bg-blue-50/50 dark:bg-blue-500/10'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleOrder(order.orderNumber);
                            }}
                            aria-label={isOpen ? `Collapse ${order.orderNumber}` : `Expand ${order.orderNumber}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
                          >
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </button>
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-mono font-semibold ${
                                orderMatchedL2
                                  ? 'rounded bg-amber-100 px-1 text-amber-950 dark:bg-amber-500/25 dark:text-amber-100'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {order.orderNumber}
                            </span>
                            <CopyOrderButton value={order.orderNumber} />
                            <span className="text-[10px] text-slate-400 tabular-nums">
                              ({order.lineCount})
                            </span>
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-800 dark:text-slate-200">
                          {order.buyerName}
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-700 dark:text-slate-300">
                          {order.teamLeaderName}
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-400">
                          {order.actualRequisitionDate}
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                          {formatKgNum(order.totalYarnRqQty)}
                        </td>

                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatKgNum(order.totalAllocatedQty)}
                        </td>

                        <td
                          className={`whitespace-nowrap px-4 py-2.5 text-right tabular-nums ${balanceToneClass(
                            order.totalBalance
                          )}`}
                        >
                          {formatBalanceDisplay(order.totalBalance)}
                        </td>
                      </tr>

                      {/* Layer 2 — Elevated Accordion Inspector Drawer Panel */}
                      {isOpen && (
                        <tr className="bg-slate-50/70 dark:bg-slate-950/50">
                          <td colSpan={8} className="p-0">
                            <div className="border-l-4 border-l-blue-600 bg-slate-50/80 dark:border-l-blue-500 dark:bg-slate-950/40">
                              {/* Mini Summary Bar */}
                              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 px-4 py-2 text-[11px] dark:border-slate-800">
                                <div className="flex flex-wrap items-center gap-4">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-slate-600 dark:text-slate-300">
                                      Allocation:
                                    </span>
                                    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                      <div
                                        className="h-full rounded-full bg-emerald-500"
                                        style={{
                                          width: `${Math.min(100, Math.max(0, order.allocationPct))}%`,
                                        }}
                                      />
                                    </div>
                                    <span className="font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                                      {order.allocationPct.toFixed(1)}%
                                    </span>
                                  </div>
                                  <span className="text-slate-500 tabular-nums dark:text-slate-400">
                                    {order.lineCount} line{order.lineCount === 1 ? '' : 's'}
                                  </span>
                                  <span className="text-slate-500 dark:text-slate-400">
                                    Earliest Req:{' '}
                                    <strong className="font-mono font-medium text-slate-700 dark:text-slate-200">
                                      {order.actualRequisitionDate}
                                    </strong>
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                                  <span className="font-mono">{order.orderNumber}</span>
                                  <CopyOrderButton value={order.orderNumber} />
                                </div>
                              </div>

                              {/* 18-Column Layer 2 Matrix with Sticky Color First Column */}
                              <div className="overflow-x-auto">
                                <table className="w-max min-w-full border-collapse text-[11px]">
                                  <thead>
                                    <tr className="border-b border-slate-200 bg-slate-100/80 text-left text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                                      {visibleL2Cols.map((col, idx) => {
                                        const w = layoutPrefs.widths[col.id] ?? col.defaultWidth;
                                        const isSticky = idx === 0 && col.id === 'fabricShade';
                                        return (
                                          <th
                                            key={col.id}
                                            style={{ width: w, minWidth: col.minWidth }}
                                            className={`px-3 py-2 ${
                                              col.align === 'right' ? 'text-right' : 'text-left'
                                            } ${
                                              isSticky
                                                ? 'sticky left-0 z-10 border-r border-slate-200 bg-slate-100 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)] dark:border-slate-800 dark:bg-slate-900'
                                                : ''
                                            }`}
                                          >
                                            {col.label}
                                          </th>
                                        );
                                      })}
                                    </tr>
                                  </thead>

                                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                                    {order.items.map((line, lIdx) => (
                                      <tr
                                        key={line.id}
                                        className={
                                          lIdx % 2 === 0
                                            ? 'bg-white dark:bg-slate-900/50'
                                            : 'bg-slate-50/70 dark:bg-slate-800/30'
                                        }
                                      >
                                        {visibleL2Cols.map((col, cIdx) => {
                                          const w = layoutPrefs.widths[col.id] ?? col.defaultWidth;
                                          const isSticky = cIdx === 0 && col.id === 'fabricShade';
                                          return (
                                            <td
                                              key={col.id}
                                              style={{ width: w, minWidth: col.minWidth }}
                                              className={`px-3 py-2 text-slate-700 dark:text-slate-300 ${
                                                col.align === 'right' ? 'text-right' : 'text-left'
                                              } ${col.mono ? 'font-mono' : ''} ${
                                                layoutPrefs.wrapText ? 'break-words whitespace-normal' : 'whitespace-nowrap'
                                              } ${
                                                isSticky
                                                  ? `sticky left-0 z-10 border-r border-slate-200 font-medium text-slate-900 shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)] dark:border-slate-800 dark:text-slate-100 ${
                                                      lIdx % 2 === 0
                                                        ? 'bg-white dark:bg-slate-900'
                                                        : 'bg-slate-50 dark:bg-slate-800'
                                                    }`
                                                  : ''
                                              }`}
                                            >
                                              {renderL2Cell(col.id, line)}
                                            </td>
                                          );
                                        })}
                                      </tr>
                                    ))}
                                  </tbody>

                                  {/* Inline Order Subtotal Footer */}
                                  <tfoot>
                                    <tr className="border-t border-slate-300 bg-slate-100/90 font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                                      {visibleL2Cols.map((col, idx) => {
                                        const isSticky = idx === 0 && col.id === 'fabricShade';
                                        if (idx === 0) {
                                          return (
                                            <td
                                              key={col.id}
                                              className={`px-3 py-2 ${
                                                isSticky
                                                  ? 'sticky left-0 z-10 border-r border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-900'
                                                  : ''
                                              }`}
                                            >
                                              Subtotal ({order.lineCount})
                                            </td>
                                          );
                                        }
                                        if (col.id === 'yarnRqQty') {
                                          return (
                                            <td key={col.id} className="px-3 py-2 text-right tabular-nums text-blue-700 dark:text-blue-400">
                                              {formatKgNum(order.totalYarnRqQty)}
                                            </td>
                                          );
                                        }
                                        if (col.id === 'allocatedQty') {
                                          return (
                                            <td key={col.id} className="px-3 py-2 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                                              {formatKgNum(order.totalAllocatedQty)}
                                            </td>
                                          );
                                        }
                                        if (col.id === 'balance') {
                                          return (
                                            <td key={col.id} className={`px-3 py-2 text-right tabular-nums ${balanceToneClass(order.totalBalance)}`}>
                                              {formatBalanceDisplay(order.totalBalance)}
                                            </td>
                                          );
                                        }
                                        return <td key={col.id} className="px-3 py-2" />;
                                      })}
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

              {/* Grand Total Table Footer */}
              <tfoot>
                <tr className="border-t-2 border-slate-300 bg-slate-100/90 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800/90 dark:text-white">
                  <td className="px-3 py-3" />
                  <td className="px-3 py-3" colSpan={4}>
                    Grand Total ({kpis.totalOrders.toLocaleString('en-US')} orders ·{' '}
                    {kpis.totalLines.toLocaleString('en-US')} lines)
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-blue-700 dark:text-blue-400">
                    {formatKgNum(kpis.totalYarnRqQty)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatKgNum(kpis.totalAllocatedQty)}
                  </td>
                  <td className={`px-4 py-3 text-right tabular-nums ${balanceToneClass(kpis.totalBalance)}`}>
                    {formatBalanceDisplay(kpis.totalBalance)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        <PaginationFooter
          page={page}
          pageSize={pageSize}
          totalOrders={data?.totalFilteredOrders ?? 0}
          totalItems={data?.totalFilteredLines ?? 0}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      </div>

      {/* Column Customizer Drawer */}
      <YarnAllocationColumnDrawer
        open={columnsOpen}
        prefs={layoutPrefs}
        onChange={updateLayoutPrefs}
        onClose={() => setColumnsOpen(false)}
      />

      {/* Admin-only Excel Import Modal */}
      {data?.permissions.canUploadExcel && (
        <YarnAllocationExcelImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onSuccess={() => {
            void queryClient.invalidateQueries({ queryKey: ['yarn-allocations'] });
            showTransientBanner('success', 'Yarn Allocation dataset updated.');
          }}
        />
      )}
    </div>
  );
}
