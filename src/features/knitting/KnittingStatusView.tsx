import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import type {
  KnittingStatusOrder,
  PmcFilterState,
  PmcOrderGroup,
  PmcPayload,
  RunningOrdersFilterState,
  RunningOrdersPayload,
} from '../../../shared/knittingStatusEngine.ts';
import { useAuth } from '../../hooks/useAuth.tsx';
import {
  apiFetch,
  getRamCacheState,
  queryClient,
  SYNC_ALL_EVENT,
  type SyncEventDetail,
} from '../../lib/api.ts';
import { KnittingExcelImportModal } from './KnittingExcelImportModal.tsx';
import { KnittingOrderDetailsModal } from './KnittingOrderDetailsModal.tsx';
import { KnittingOrderFormModal } from './KnittingOrderFormModal.tsx';
import { KnittingOrderSnippingModal } from './KnittingOrderSnippingModal.tsx';
import { RunningOrdersPanel } from './RunningOrdersPanel.tsx';
import { TextileClosePmcPanel } from './TextileClosePmcPanel.tsx';
import { formatShortTime } from './knittingUi.tsx';

export type KnittingSubTab = 'running' | 'pmc';

interface KnittingStatusViewProps {
  initialTab?: KnittingSubTab;
  initialSearch?: string;
  onTabChange?: (tab: KnittingSubTab) => void;
}

const DEFAULT_RUNNING_FILTERS: RunningOrdersFilterState = {
  search: '',
  condition: 'all',
  buyer: '',
  leader: '',
  fabType: '',
  color: '',
  gaugeDia: '',
  fgsm: '',
  otd: 'all',
  pmcStartDate: '',
  pmcStartFrom: '',
  pmcStartTo: '',
  pmcEndDate: '',
  pmcEndFrom: '',
  pmcEndTo: '',
};

const DEFAULT_PMC_FILTERS: PmcFilterState = {
  search: '',
  buyer: '',
  leader: '',
  statusCategory: 'all',
  statusExact: '',
};

function buildRunningQuery(
  filters: RunningOrdersFilterState,
  page: number,
  pageSize: number,
  forceRefresh = false
): string {
  const qs = new URLSearchParams();
  if (filters.search?.trim()) qs.set('search', filters.search.trim());
  if (filters.condition && filters.condition !== 'all') qs.set('condition', filters.condition);
  if (filters.buyer) qs.set('buyer', filters.buyer);
  if (filters.leader) qs.set('leader', filters.leader);
  if (filters.fabType) qs.set('fabType', filters.fabType);
  if (filters.color) qs.set('color', filters.color);
  if (filters.gaugeDia) qs.set('gaugeDia', filters.gaugeDia);
  if (filters.fgsm) qs.set('fgsm', filters.fgsm);
  if (filters.otd && filters.otd !== 'all') qs.set('otd', filters.otd);
  if (filters.pmcStartDate) qs.set('pmcStartDate', filters.pmcStartDate);
  if (filters.pmcStartFrom) qs.set('pmcStartFrom', filters.pmcStartFrom);
  if (filters.pmcStartTo) qs.set('pmcStartTo', filters.pmcStartTo);
  if (filters.pmcEndDate) qs.set('pmcEndDate', filters.pmcEndDate);
  if (filters.pmcEndFrom) qs.set('pmcEndFrom', filters.pmcEndFrom);
  if (filters.pmcEndTo) qs.set('pmcEndTo', filters.pmcEndTo);
  qs.set('page', String(page));
  qs.set('pageSize', String(pageSize));
  if (forceRefresh) qs.set('forceRefresh', '1');
  return qs.toString();
}

function buildPmcQuery(
  filters: PmcFilterState,
  page: number,
  pageSize: number,
  forceRefresh = false
): string {
  const qs = new URLSearchParams();
  if (filters.search?.trim()) qs.set('search', filters.search.trim());
  if (filters.buyer) qs.set('buyer', filters.buyer);
  if (filters.leader) qs.set('leader', filters.leader);
  if (filters.statusCategory && filters.statusCategory !== 'all') {
    qs.set('statusCategory', filters.statusCategory);
  }
  if (filters.statusExact) qs.set('statusExact', filters.statusExact);
  qs.set('page', String(page));
  qs.set('pageSize', String(pageSize));
  if (forceRefresh) qs.set('forceRefresh', '1');
  return qs.toString();
}

export default function KnittingStatusView({
  initialTab = 'running',
  initialSearch,
  onTabChange,
}: KnittingStatusViewProps) {
  const { user, canAccessTab } = useAuth();
  const canViewRunning = canAccessTab('knitting_orders');
  const canViewPmc = canAccessTab('textile_close_pmc');

  const [activeSubTab, setActiveSubTab] = useState<KnittingSubTab>(() => {
    if (initialTab === 'pmc' && canViewPmc) return 'pmc';
    if (initialTab === 'running' && canViewRunning) return 'running';
    return canViewRunning ? 'running' : 'pmc';
  });

  useEffect(() => {
    if (initialTab === 'pmc' && canViewPmc) setActiveSubTab('pmc');
    else if (initialTab === 'running' && canViewRunning) setActiveSubTab('running');
  }, [initialTab, canViewRunning, canViewPmc]);

  // Running Orders State
  const [runFilters, setRunFilters] = useState<RunningOrdersFilterState>(() => ({
    ...DEFAULT_RUNNING_FILTERS,
    search: initialSearch ?? '',
  }));
  const [runSearchInput, setRunSearchInput] = useState(initialSearch ?? '');
  const [runPage, setRunPage] = useState(1);
  const [runPageSize, setRunPageSize] = useState(25);
  const [runPayload, setRunPayload] = useState<RunningOrdersPayload | null>(
    () =>
      getRamCacheState<RunningOrdersPayload>([
        'knitting-running',
        buildRunningQuery(
          { ...DEFAULT_RUNNING_FILTERS, search: initialSearch ?? '' },
          1,
          25,
          false
        ),
      ]).data ?? null
  );
  const [runLoading, setRunLoading] = useState(false);
  const [runError, setRunError] = useState('');

  // PMC State
  const [pmcFilters, setPmcFilters] = useState<PmcFilterState>(() => ({
    ...DEFAULT_PMC_FILTERS,
    search: initialSearch ?? '',
  }));
  const [pmcSearchInput, setPmcSearchInput] = useState(initialSearch ?? '');
  const [pmcPage, setPmcPage] = useState(1);
  const [pmcPageSize, setPmcPageSize] = useState(25);
  const [pmcPayload, setPmcPayload] = useState<PmcPayload | null>(
    () =>
      getRamCacheState<PmcPayload>([
        'knitting-pmc',
        buildPmcQuery({ ...DEFAULT_PMC_FILTERS, search: initialSearch ?? '' }, 1, 25, false),
      ]).data ?? null
  );
  const [pmcLoading, setPmcLoading] = useState(false);
  const [pmcError, setPmcError] = useState('');

  // Sync / Export / Modals
  const [syncing, setSyncing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [detailsRunning, setDetailsRunning] = useState<KnittingStatusOrder | null>(null);
  const [detailsPmc, setDetailsPmc] = useState<PmcOrderGroup | null>(null);
  const [snipOrder, setSnipOrder] = useState<KnittingStatusOrder | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [showDupDetails, setShowDupDetails] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    setToast({ kind, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  // Debounce Running Search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setRunFilters((prev) => {
        if ((prev.search ?? '') === runSearchInput) return prev;
        setRunPage(1);
        return { ...prev, search: runSearchInput };
      });
    }, 280);
    return () => window.clearTimeout(t);
  }, [runSearchInput]);

  // Debounce PMC Search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setPmcFilters((prev) => {
        if ((prev.search ?? '') === pmcSearchInput) return prev;
        setPmcPage(1);
        return { ...prev, search: pmcSearchInput };
      });
    }, 280);
    return () => window.clearTimeout(t);
  }, [pmcSearchInput]);

  const fetchRunning = useCallback(
    async (forceRefresh = false) => {
      if (!canViewRunning) return;
      const baseQs = buildRunningQuery(runFilters, runPage, runPageSize, false);
      const cacheKey = ['knitting-running', baseQs] as const;
      const cached = getRamCacheState<RunningOrdersPayload>(cacheKey);

      if (!forceRefresh && cached.data !== undefined) {
        setRunPayload(cached.data);
        setRunLoading(false);
        if (cached.isFresh) return;
      } else if (forceRefresh) {
        setSyncing(true);
      } else {
        setRunLoading(true);
      }

      setRunError('');
      try {
        const qs = forceRefresh
          ? buildRunningQuery(runFilters, runPage, runPageSize, true)
          : baseQs;
        const data = await apiFetch<RunningOrdersPayload>(
          `/api/knitting-status/running-orders?${qs}`,
          { useEtag: !forceRefresh }
        );
        queryClient.setQueryData(cacheKey, data);
        setRunPayload(data);
        if (forceRefresh) showToast('success', 'Running Orders synced from cloud.');
      } catch (err) {
        if (cached.data === undefined) {
          const msg = err instanceof Error ? err.message : 'Unable to load Running Orders.';
          setRunError(msg);
        }
      } finally {
        setRunLoading(false);
        setSyncing(false);
      }
    },
    [canViewRunning, runFilters, runPage, runPageSize, showToast]
  );

  const fetchPmc = useCallback(
    async (forceRefresh = false) => {
      if (!canViewPmc) return;
      const baseQs = buildPmcQuery(pmcFilters, pmcPage, pmcPageSize, false);
      const cacheKey = ['knitting-pmc', baseQs] as const;
      const cached = getRamCacheState<PmcPayload>(cacheKey);

      if (!forceRefresh && cached.data !== undefined) {
        setPmcPayload(cached.data);
        setPmcLoading(false);
        if (cached.isFresh) return;
      } else if (forceRefresh) {
        setSyncing(true);
      } else {
        setPmcLoading(true);
      }

      setPmcError('');
      try {
        const qs = forceRefresh
          ? buildPmcQuery(pmcFilters, pmcPage, pmcPageSize, true)
          : baseQs;
        const data = await apiFetch<PmcPayload>(
          `/api/knitting-status/pmc?${qs}`,
          { useEtag: !forceRefresh }
        );
        queryClient.setQueryData(cacheKey, data);
        setPmcPayload(data);
        if (forceRefresh) showToast('success', 'Textile Close By PMC synced from cloud.');
      } catch (err) {
        if (cached.data === undefined) {
          const msg = err instanceof Error ? err.message : 'Unable to load Textile Close By PMC.';
          setPmcError(msg);
        }
      } finally {
        setPmcLoading(false);
        setSyncing(false);
      }
    },
    [canViewPmc, pmcFilters, pmcPage, pmcPageSize, showToast]
  );

  useEffect(() => {
    if (activeSubTab === 'running') {
      void fetchRunning(false);
    }
  }, [activeSubTab, fetchRunning]);

  useEffect(() => {
    if (activeSubTab === 'pmc') {
      void fetchPmc(false);
    }
  }, [activeSubTab, fetchPmc]);

  useEffect(() => {
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<SyncEventDetail>).detail;
      const shouldForce = Boolean(detail?.force);
      const tables = detail?.tables ?? [];
      if (
        activeSubTab === 'running' &&
        (shouldForce || tables.includes('knitting_orders') || tables.includes('textile_close_pmc'))
      ) {
        void fetchRunning(shouldForce);
      } else if (
        activeSubTab === 'pmc' &&
        (shouldForce || tables.includes('textile_close_pmc') || tables.includes('knitting_orders'))
      ) {
        void fetchPmc(shouldForce);
      }
    };
    window.addEventListener(SYNC_ALL_EVENT, onSync);
    return () => window.removeEventListener(SYNC_ALL_EVENT, onSync);
  }, [activeSubTab, fetchRunning, fetchPmc]);

  const activePermissions =
    activeSubTab === 'running' ? runPayload?.permissions : pmcPayload?.permissions;
  const canUploadExcel = Boolean(activePermissions?.canUploadExcel);
  const canMutate =
    activePermissions !== undefined
      ? activePermissions.canMutate
      : user?.role !== 'viewer';

  const lastSyncedAt =
    activeSubTab === 'running' ? runPayload?.lastSyncedAt : pmcPayload?.lastSyncedAt;
  const runDiag = runPayload?.diagnostics;
  const liveCountLabel =
    activeSubTab === 'running'
      ? runDiag && runDiag.exactDbRowCount > runDiag.uniqueOrderCount
        ? `${runDiag.uniqueOrderCount.toLocaleString()} unique orders · ${runDiag.exactDbRowCount.toLocaleString()} DB rows`
        : `${runPayload?.totalOrdersAll?.toLocaleString() ?? '0'} orders`
      : `${pmcPayload?.totalGroupsAll?.toLocaleString() ?? '0'} orders · ${
          pmcPayload?.totalRecordsAll?.toLocaleString() ?? '0'
        } lines`;

  const handleSwitchTab = (tab: KnittingSubTab) => {
    setActiveSubTab(tab);
    onTabChange?.(tab);
  };

  const handleSyncCloud = () => {
    if (activeSubTab === 'running') void fetchRunning(true);
    else void fetchPmc(true);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const url =
        activeSubTab === 'running'
          ? `/api/knitting-status/running-orders/export?${buildRunningQuery(runFilters, 1, 100)}`
          : `/api/knitting-status/pmc/export?${buildPmcQuery(pmcFilters, 1, 100)}`;

      const res = await fetch(url, {
        credentials: 'include',
        headers: { 'X-Requested-With': 'Epyllion-ERP-V2' },
      });
      if (!res.ok) {
        let msg = `Export failed (${res.status})`;
        try {
          const j = (await res.json()) as { error?: string };
          if (j.error) msg = j.error;
        } catch {
          // keep fallback
        }
        throw new Error(msg);
      }

      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = objUrl;
      a.download =
        activeSubTab === 'running'
          ? `knitting-running-orders-${stamp}.xlsx`
          : `textile-close-pmc-${stamp}.xlsx`;
      a.click();
      URL.revokeObjectURL(objUrl);
      showToast('success', 'Excel workbook exported.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const showBar = syncing || exporting || runLoading || pmcLoading;

  return (
    <div className="space-y-4">
      {/* Editorial Header Shell */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-[#0f2942] dark:text-slate-100">
                Knitting Status
              </h1>
              <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                {liveCountLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Unified order tracking with unique Order No. enforcement · Last synced{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {formatShortTime(lastSyncedAt)}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Segmented Sub-Tab Switcher */}
            <div
              role="tablist"
              aria-label="Knitting Status Views"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800"
            >
              {canViewRunning && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'running'}
                  onClick={() => handleSwitchTab('running')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeSubTab === 'running'
                      ? 'bg-white text-[#0f2942] shadow-sm dark:bg-slate-900 dark:text-blue-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Running Orders
                </button>
              )}
              {canViewPmc && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'pmc'}
                  onClick={() => handleSwitchTab('pmc')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeSubTab === 'pmc'
                      ? 'bg-white text-[#0f2942] shadow-sm dark:bg-slate-900 dark:text-blue-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  Textile Close By PMC
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={syncing}
              onClick={handleSyncCloud}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Sync Cloud
            </button>

            {canUploadExcel && (
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Excel
              </button>
            )}

            <button
              type="button"
              disabled={exporting}
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Export Excel
            </button>

            {canMutate && (
              <button
                type="button"
                onClick={() => setFormOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#173b5e]"
              >
                <Plus className="h-3.5 w-3.5" />
                New Order
              </button>
            )}
          </div>
        </div>

        {/* Animated Inline Progress Bar */}
        <div className="h-0.5 w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
          {showBar && (
            <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-blue-500 via-emerald-500 to-blue-600" />
          )}
        </div>
      </div>

      {/* Inline Duplicate Merge Notice (only shown when DB rows > unique Order No.) */}
      {activeSubTab === 'running' &&
        runDiag &&
        (runDiag.mergedDuplicateRowCount > 0 || runDiag.buyerScopeActive) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  Loaded <strong className="tabular-nums">{runDiag.fetchedRowCount.toLocaleString()}</strong> of{' '}
                  <strong className="tabular-nums">{runDiag.exactDbRowCount.toLocaleString()}</strong> DB rows →{' '}
                  <strong className="tabular-nums">{runDiag.uniqueOrderCount.toLocaleString()}</strong> unique Order No.
                  {runDiag.mergedDuplicateRowCount > 0 && (
                    <>
                      {' '}
                      (<strong className="tabular-nums">{runDiag.mergedDuplicateRowCount.toLocaleString()}</strong> duplicate Order No. rows merged into Layer 2)
                    </>
                  )}
                  {runDiag.buyerScopeActive && ' · Filtered by assigned buyer scope'}
                </span>
              </div>
              {runDiag.duplicateSamples.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowDupDetails((v) => !v)}
                  className="rounded-md border border-amber-300 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-white dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-300"
                >
                  {showDupDetails ? 'Hide duplicates' : 'View merged Order No.'}
                </button>
              )}
            </div>
            {showDupDetails && runDiag.duplicateSamples.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-amber-200/80 pt-2.5 dark:border-amber-500/20">
                {runDiag.duplicateSamples.map((d) => (
                  <span
                    key={d.orderNo}
                    className="rounded border border-amber-300/80 bg-white px-2 py-0.5 font-mono text-[11px] text-amber-900 dark:border-amber-500/30 dark:bg-slate-900 dark:text-amber-200"
                  >
                    {d.orderNo} <span className="text-amber-600 dark:text-amber-400">×{d.count}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

      {/* Inline Toast Banner */}
      {toast && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            toast.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.kind === 'success' && <CheckCircle2 className="h-4 w-4" />}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Active Sub-View */}
      {activeSubTab === 'running' ? (
        <RunningOrdersPanel
          payload={runPayload}
          loading={runLoading}
          error={runError}
          filters={runFilters}
          searchInput={runSearchInput}
          page={runPage}
          pageSize={runPageSize}
          onSearchInputChange={setRunSearchInput}
          onUpdateFilters={(patch) => {
            setRunPage(1);
            setRunFilters((prev) => ({ ...prev, ...patch }));
          }}
          onClearFilters={() => {
            setRunSearchInput('');
            setRunPage(1);
            setRunFilters(DEFAULT_RUNNING_FILTERS);
          }}
          onPageChange={setRunPage}
          onPageSizeChange={(size) => {
            setRunPageSize(size);
            setRunPage(1);
          }}
          onViewDetails={(o) => {
            setDetailsPmc(null);
            setDetailsRunning(o);
          }}
          onSnip={(o) => setSnipOrder(o)}
          onRetry={() => void fetchRunning(true)}
        />
      ) : (
        <TextileClosePmcPanel
          payload={pmcPayload}
          loading={pmcLoading}
          error={pmcError}
          filters={pmcFilters}
          searchInput={pmcSearchInput}
          page={pmcPage}
          pageSize={pmcPageSize}
          onSearchInputChange={setPmcSearchInput}
          onUpdateFilters={(patch) => {
            setPmcPage(1);
            setPmcFilters((prev) => ({ ...prev, ...patch }));
          }}
          onClearFilters={() => {
            setPmcSearchInput('');
            setPmcPage(1);
            setPmcFilters(DEFAULT_PMC_FILTERS);
          }}
          onPageChange={setPmcPage}
          onPageSizeChange={(size) => {
            setPmcPageSize(size);
            setPmcPage(1);
          }}
          onViewDetails={(g) => {
            setDetailsRunning(null);
            setDetailsPmc(g);
          }}
          onSnip={(o) => setSnipOrder(o)}
          onRetry={() => void fetchPmc(true)}
        />
      )}

      {/* Modals */}
      <KnittingOrderDetailsModal
        runningOrder={detailsRunning}
        pmcGroup={detailsPmc}
        onClose={() => {
          setDetailsRunning(null);
          setDetailsPmc(null);
        }}
        onSnip={(o) => setSnipOrder(o)}
      />

      <KnittingOrderSnippingModal
        order={snipOrder}
        onClose={() => setSnipOrder(null)}
      />

      <KnittingExcelImportModal
        open={importOpen}
        mode={activeSubTab}
        onClose={() => setImportOpen(false)}
        onImported={(msg) => {
          showToast('success', msg);
          if (activeSubTab === 'running') void fetchRunning(true);
          else void fetchPmc(true);
        }}
      />

      <KnittingOrderFormModal
        open={formOpen}
        mode={activeSubTab}
        onClose={() => setFormOpen(false)}
        onSaved={(msg) => {
          showToast('success', msg);
          if (activeSubTab === 'running') void fetchRunning(true);
          else void fetchPmc(true);
        }}
      />
    </div>
  );
}
