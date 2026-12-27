import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import type {
  GreyFabricFilterState,
  GreyFabricOrderGroup,
  GreyFabricPayload,
  GreyYarnFilterState,
  GreyYarnOrderGroup,
  GreyYarnPayload,
  InventorySubTab,
} from '../../../shared/inventoryEngine.ts';
import { useAuth } from '../../hooks/useAuth.tsx';
import {
  apiFetch,
  getRamCacheState,
  queryClient,
  SYNC_ALL_EVENT,
  type SyncEventDetail,
} from '../../lib/api.ts';
import { GreyFabricDetailsModal } from './GreyFabricDetailsModal.tsx';
import { GreyFabricSnippingModal } from './GreyFabricSnippingModal.tsx';
import { GreyFabricStockPanel } from './GreyFabricStockPanel.tsx';
import { GreyYarnDetailsModal } from './GreyYarnDetailsModal.tsx';
import { GreyYarnSnippingModal } from './GreyYarnSnippingModal.tsx';
import { GreyYarnStockPanel } from './GreyYarnStockPanel.tsx';
import { InventoryExcelImportModal } from './InventoryExcelImportModal.tsx';
import { formatShortTime, type DensityMode } from './inventoryUi.tsx';

interface InventoryViewProps {
  initialTab?: InventorySubTab;
  initialSearch?: string;
  onTabChange?: (tab: InventorySubTab) => void;
}

const DEFAULT_FABRIC_FILTERS: GreyFabricFilterState = {
  search: '',
  orderNo: '',
  stockStatus: 'all',
  status: '',
  ownerUnit: '',
  buyer: '',
  fabType: '',
  color: '',
  dateMode: 'all',
  dateSpecific: '',
  dateMonth: '',
  dateFrom: '',
  dateTo: '',
  sortField: 'stock',
  sortDir: 'desc',
};

const DEFAULT_YARN_FILTERS: GreyYarnFilterState = {
  search: '',
  orderNo: '',
  stockStatus: 'all',
  status: '',
  buyer: '',
  spinner: '',
  yarnCount: '',
  sortField: 'stock',
  sortDir: 'desc',
};

function buildFabricQuery(
  filters: GreyFabricFilterState,
  page: number,
  pageSize: number,
  forceRefresh = false,
  scope?: 'all' | 'filtered'
): string {
  const qs = new URLSearchParams();
  if (filters.search.trim()) qs.set('search', filters.search.trim());
  if (filters.orderNo.trim()) qs.set('orderNo', filters.orderNo.trim());
  if (filters.stockStatus !== 'all') qs.set('stockStatus', filters.stockStatus);
  if (filters.status) qs.set('status', filters.status);
  if (filters.ownerUnit) qs.set('ownerUnit', filters.ownerUnit);
  if (filters.buyer) qs.set('buyer', filters.buyer);
  if (filters.fabType) qs.set('fabType', filters.fabType);
  if (filters.color) qs.set('color', filters.color);
  if (filters.dateMode !== 'all') {
    qs.set('dateMode', filters.dateMode);
    if (filters.dateMode === 'specific' && filters.dateSpecific) {
      qs.set('dateSpecific', filters.dateSpecific);
    }
    if (filters.dateMode === 'month' && filters.dateMonth) {
      qs.set('dateMonth', filters.dateMonth);
    }
    if (filters.dateMode === 'range') {
      if (filters.dateFrom) qs.set('dateFrom', filters.dateFrom);
      if (filters.dateTo) qs.set('dateTo', filters.dateTo);
    }
  }
  qs.set('sortField', filters.sortField);
  qs.set('sortDir', filters.sortDir);
  if (scope) {
    qs.set('scope', scope);
  } else {
    qs.set('page', String(page));
    qs.set('pageSize', String(pageSize));
  }
  if (forceRefresh) qs.set('forceRefresh', '1');
  return qs.toString();
}

function buildYarnQuery(
  filters: GreyYarnFilterState,
  page: number,
  pageSize: number,
  forceRefresh = false,
  scope?: 'all' | 'filtered'
): string {
  const qs = new URLSearchParams();
  if (filters.search.trim()) qs.set('search', filters.search.trim());
  if (filters.orderNo.trim()) qs.set('orderNo', filters.orderNo.trim());
  if (filters.stockStatus !== 'all') qs.set('stockStatus', filters.stockStatus);
  if (filters.status) qs.set('status', filters.status);
  if (filters.buyer) qs.set('buyer', filters.buyer);
  if (filters.spinner) qs.set('spinner', filters.spinner);
  if (filters.yarnCount) qs.set('yarnCount', filters.yarnCount);
  qs.set('sortField', filters.sortField);
  qs.set('sortDir', filters.sortDir);
  if (scope) {
    qs.set('scope', scope);
  } else {
    qs.set('page', String(page));
    qs.set('pageSize', String(pageSize));
  }
  if (forceRefresh) qs.set('forceRefresh', '1');
  return qs.toString();
}

export default function InventoryView({
  initialTab = 'fabric',
  initialSearch,
  onTabChange,
}: InventoryViewProps) {
  const { user, canAccessTab } = useAuth();
  const canViewFabric = canAccessTab('grey_stock_summary');
  const canViewYarn = canAccessTab('grey_yarn_stock');

  const [activeTab, setActiveTab] = useState<InventorySubTab>(() => {
    if (initialTab === 'yarn' && canViewYarn) return 'yarn';
    if (initialTab === 'fabric' && canViewFabric) return 'fabric';
    return canViewFabric ? 'fabric' : 'yarn';
  });

  useEffect(() => {
    if (initialTab === 'yarn' && canViewYarn) setActiveTab('yarn');
    else if (initialTab === 'fabric' && canViewFabric) setActiveTab('fabric');
  }, [initialTab, canViewFabric, canViewYarn]);

  const [density, setDensity] = useState<DensityMode>('comfortable');

  // Grey Fabric Stock state
  const [fabricFilters, setFabricFilters] = useState<GreyFabricFilterState>(() => ({
    ...DEFAULT_FABRIC_FILTERS,
    search: initialSearch ?? '',
  }));
  const [fabricSearchInput, setFabricSearchInput] = useState(initialSearch ?? '');
  const [fabricOrderInput, setFabricOrderInput] = useState('');
  const [fabricPage, setFabricPage] = useState(1);
  const [fabricPageSize, setFabricPageSize] = useState(50);
  const [fabricPayload, setFabricPayload] = useState<GreyFabricPayload | null>(
    () =>
      getRamCacheState<GreyFabricPayload>([
        'inventory',
        'fabric',
        buildFabricQuery(
          { ...DEFAULT_FABRIC_FILTERS, search: initialSearch ?? '' },
          1,
          50,
          false
        ),
      ]).data ?? null
  );
  const [fabricLoading, setFabricLoading] = useState(false);
  const [fabricError, setFabricError] = useState('');

  // Grey Yarn Stock state
  const [yarnFilters, setYarnFilters] = useState<GreyYarnFilterState>(() => ({
    ...DEFAULT_YARN_FILTERS,
    search: initialSearch ?? '',
  }));
  const [yarnSearchInput, setYarnSearchInput] = useState(initialSearch ?? '');
  const [yarnOrderInput, setYarnOrderInput] = useState('');
  const [yarnPage, setYarnPage] = useState(1);
  const [yarnPageSize, setYarnPageSize] = useState(50);
  const [yarnPayload, setYarnPayload] = useState<GreyYarnPayload | null>(
    () =>
      getRamCacheState<GreyYarnPayload>([
        'inventory',
        'yarn',
        buildYarnQuery({ ...DEFAULT_YARN_FILTERS, search: initialSearch ?? '' }, 1, 50, false),
      ]).data ?? null
  );
  const [yarnLoading, setYarnLoading] = useState(false);
  const [yarnError, setYarnError] = useState('');

  // Action progress / toast banner
  const [activity, setActivity] = useState<{
    kind: 'progress' | 'success' | 'error';
    text: string;
    pct?: number;
  } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  // Modals
  const [importOpen, setImportOpen] = useState(false);
  const [fabricDetails, setFabricDetails] = useState<GreyFabricOrderGroup | null>(null);
  const [fabricSnip, setFabricSnip] = useState<GreyFabricOrderGroup | null>(null);
  const [yarnDetails, setYarnDetails] = useState<GreyYarnOrderGroup | null>(null);
  const [yarnSnip, setYarnSnip] = useState<GreyYarnOrderGroup | null>(null);

  // Close export dropdown on outside click
  useEffect(() => {
    if (!exportMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [exportMenuOpen]);

  // Debounce fabric searches
  useEffect(() => {
    const t = window.setTimeout(() => {
      setFabricFilters((prev) =>
        prev.search === fabricSearchInput ? prev : { ...prev, search: fabricSearchInput }
      );
      setFabricPage(1);
    }, 260);
    return () => window.clearTimeout(t);
  }, [fabricSearchInput]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setFabricFilters((prev) =>
        prev.orderNo === fabricOrderInput ? prev : { ...prev, orderNo: fabricOrderInput }
      );
      setFabricPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [fabricOrderInput]);

  // Debounce yarn searches
  useEffect(() => {
    const t = window.setTimeout(() => {
      setYarnFilters((prev) =>
        prev.search === yarnSearchInput ? prev : { ...prev, search: yarnSearchInput }
      );
      setYarnPage(1);
    }, 260);
    return () => window.clearTimeout(t);
  }, [yarnSearchInput]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setYarnFilters((prev) =>
        prev.orderNo === yarnOrderInput ? prev : { ...prev, orderNo: yarnOrderInput }
      );
      setYarnPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [yarnOrderInput]);

  const loadFabric = useCallback(
    async (force = false) => {
      if (!canViewFabric) return;
      const baseQs = buildFabricQuery(fabricFilters, fabricPage, fabricPageSize, false);
      const cacheKey = ['inventory', 'fabric', baseQs] as const;
      const cached = getRamCacheState<GreyFabricPayload>(cacheKey);

      if (!force && cached.data !== undefined) {
        setFabricPayload(cached.data);
        setFabricLoading(false);
        if (cached.isFresh) return;
      } else if (cached.data === undefined) {
        setFabricLoading(true);
      }

      setFabricError('');
      try {
        const qs = force
          ? buildFabricQuery(fabricFilters, fabricPage, fabricPageSize, true)
          : baseQs;
        const data = await apiFetch<GreyFabricPayload>(`/api/inventory/grey-fabric?${qs}`, {
          useEtag: !force,
        });
        queryClient.setQueryData(cacheKey, data);
        setFabricPayload(data);
      } catch (err) {
        if (cached.data === undefined) {
          setFabricError(err instanceof Error ? err.message : 'Unable to load Grey Fabric Stock.');
        }
      } finally {
        setFabricLoading(false);
      }
    },
    [canViewFabric, fabricFilters, fabricPage, fabricPageSize]
  );

  const loadYarn = useCallback(
    async (force = false) => {
      if (!canViewYarn) return;
      const baseQs = buildYarnQuery(yarnFilters, yarnPage, yarnPageSize, false);
      const cacheKey = ['inventory', 'yarn', baseQs] as const;
      const cached = getRamCacheState<GreyYarnPayload>(cacheKey);

      if (!force && cached.data !== undefined) {
        setYarnPayload(cached.data);
        setYarnLoading(false);
        if (cached.isFresh) return;
      } else if (cached.data === undefined) {
        setYarnLoading(true);
      }

      setYarnError('');
      try {
        const qs = force ? buildYarnQuery(yarnFilters, yarnPage, yarnPageSize, true) : baseQs;
        const data = await apiFetch<GreyYarnPayload>(`/api/inventory/grey-yarn?${qs}`, {
          useEtag: !force,
        });
        queryClient.setQueryData(cacheKey, data);
        setYarnPayload(data);
      } catch (err) {
        if (cached.data === undefined) {
          setYarnError(err instanceof Error ? err.message : 'Unable to load Grey Yarn Stock.');
        }
      } finally {
        setYarnLoading(false);
      }
    },
    [canViewYarn, yarnFilters, yarnPage, yarnPageSize]
  );

  useEffect(() => {
    if (activeTab === 'fabric') void loadFabric(false);
  }, [activeTab, loadFabric]);

  useEffect(() => {
    if (activeTab === 'yarn') void loadYarn(false);
  }, [activeTab, loadYarn]);

  useEffect(() => {
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<SyncEventDetail>).detail;
      const shouldForce = Boolean(detail?.force);
      const tables = detail?.tables ?? [];
      const inventoryChanged =
        tables.includes('grey_stock_summary') ||
        tables.includes('grey_yarn_stock') ||
        tables.includes('knitting_orders') ||
        tables.includes('textile_close_pmc');
      if (activeTab === 'fabric' && (shouldForce || inventoryChanged)) {
        void loadFabric(shouldForce);
      } else if (activeTab === 'yarn' && (shouldForce || inventoryChanged)) {
        void loadYarn(shouldForce);
      }
    };
    window.addEventListener(SYNC_ALL_EVENT, onSync);
    return () => window.removeEventListener(SYNC_ALL_EVENT, onSync);
  }, [activeTab, loadFabric, loadYarn]);

  const handleSwitchTab = (next: InventorySubTab) => {
    setActiveTab(next);
    setExportMenuOpen(false);
    onTabChange?.(next);
  };

  const handleSync = async () => {
    setSyncing(true);
    setActivity({ kind: 'progress', text: 'Syncing live inventory data from cloud...', pct: 45 });
    try {
      if (activeTab === 'fabric') {
        await loadFabric(true);
      } else {
        await loadYarn(true);
      }
      setActivity({
        kind: 'success',
        text: `${activeTab === 'fabric' ? 'Grey Fabric Stock' : 'Grey Yarn Stock'} synced cleanly.`,
      });
      window.setTimeout(() => setActivity((a) => (a?.kind === 'success' ? null : a)), 3500);
    } catch {
      setActivity({ kind: 'error', text: 'Cloud sync failed. Please retry.' });
    } finally {
      setSyncing(false);
    }
  };

  const downloadAuthenticatedFile = async (url: string, fallbackName: string, label: string) => {
    setExportMenuOpen(false);
    setActivity({ kind: 'progress', text: `Preparing ${label}...`, pct: 40 });
    try {
      const resp = await fetch(url, { credentials: 'include' });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error((errBody as { error?: string }).error || `Download failed (${resp.status}).`);
      }
      const blob = await resp.blob();
      const disp = resp.headers.get('Content-Disposition') ?? '';
      const nameMatch = disp.match(/filename="?([^"]+)"?/i);
      const fileName = nameMatch?.[1] || fallbackName;
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(objUrl);
      setActivity({ kind: 'success', text: `Downloaded ${fileName}.` });
      window.setTimeout(() => setActivity((x) => (x?.kind === 'success' ? null : x)), 3500);
    } catch (err) {
      setActivity({
        kind: 'error',
        text: err instanceof Error ? err.message : `Unable to download ${label}.`,
      });
    }
  };

  const handleExport = (scope: 'all' | 'filtered') => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (activeTab === 'fabric') {
      const qs = buildFabricQuery(fabricFilters, 1, 0, false, scope);
      void downloadAuthenticatedFile(
        `/api/inventory/grey-fabric/export?${qs}`,
        `grey-fabric-stock-${scope}-${stamp}.xlsx`,
        `Grey Fabric Stock (${scope})`
      );
    } else {
      const qs = buildYarnQuery(yarnFilters, 1, 0, false, scope);
      void downloadAuthenticatedFile(
        `/api/inventory/grey-yarn/export?${qs}`,
        `grey-yarn-stock-${scope}-${stamp}.xlsx`,
        `Grey Yarn Stock (${scope})`
      );
    }
  };

  const handleDownloadYarnTemplate = () => {
    void downloadAuthenticatedFile(
      '/api/inventory/grey-yarn/template',
      'grey-yarn-stock-upload-template.xlsx',
      'Yarn Stock upload template'
    );
  };

  const canUploadExcel =
    user?.role === 'admin' &&
    (activeTab === 'fabric'
      ? (fabricPayload?.permissions.canUploadExcel ?? true)
      : (yarnPayload?.permissions.canUploadExcel ?? true));

  const activeOrderCount =
    activeTab === 'fabric'
      ? fabricPayload?.totalFilteredOrders ?? 0
      : yarnPayload?.totalFilteredOrders ?? 0;
  const activeItemCount =
    activeTab === 'fabric'
      ? fabricPayload?.totalFilteredItems ?? 0
      : yarnPayload?.totalFilteredItems ?? 0;
  const lastSyncedAt =
    activeTab === 'fabric' ? fabricPayload?.lastSyncedAt : yarnPayload?.lastSyncedAt;

  return (
    <div className="space-y-4">
      {/* Editorial Header Shell */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Inventory
            </h1>

            {/* Segmented Sub-Tab Switcher */}
            <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
              {canViewFabric && (
                <button
                  type="button"
                  onClick={() => handleSwitchTab('fabric')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    activeTab === 'fabric'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Grey Fabric Stock
                </button>
              )}
              {canViewYarn && (
                <button
                  type="button"
                  onClick={() => handleSwitchTab('yarn')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    activeTab === 'yarn'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  Grey Yarn Stock
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            <span>{activeOrderCount.toLocaleString('en-US')} orders</span>
            <span aria-hidden="true">·</span>
            <span>{activeItemCount.toLocaleString('en-US')} rows</span>
            <span aria-hidden="true">·</span>
            <span>Synced {formatShortTime(lastSyncedAt)}</span>
          </div>
        </div>

        {/* Right Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Density Toggle */}
          <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setDensity('comfortable')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                density === 'comfortable'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Comfortable
            </button>
            <button
              type="button"
              onClick={() => setDensity('compact')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                density === 'compact'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              Compact
            </button>
          </div>

          <button
            type="button"
            disabled={syncing || fabricLoading || yarnLoading}
            onClick={() => void handleSync()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            Sync Cloud
          </button>

          {activeTab === 'yarn' && (
            <button
              type="button"
              onClick={handleDownloadYarnTemplate}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Download Template
            </button>
          )}

          {canUploadExcel && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-3.5 py-1.5 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#173b5e] dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Excel
            </button>
          )}

          {/* Export Dropdown (Filtered / Full) */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Export Excel
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 z-30 mt-1.5 w-48 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => handleExport('filtered')}
                  className="block w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Export Filtered View (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('all')}
                  className="block w-full px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Export Full Dataset (.xlsx)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Animated Inline Progress / Status Banner */}
      {activity && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2 text-xs font-medium ${
            activity.kind === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200'
              : activity.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200'
              : 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-200'
          }`}
        >
          <div className="flex flex-1 items-center gap-2">
            {activity.kind === 'progress' && <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />}
            {activity.kind === 'success' && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
            {activity.kind === 'error' && <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
            <span>{activity.text}</span>
            {activity.kind === 'progress' && (
              <div className="ml-2 hidden h-1.5 flex-1 max-w-[200px] overflow-hidden rounded-full bg-blue-200/80 sm:block dark:bg-blue-900/60">
                <div
                  className="h-full rounded-full bg-blue-600 transition-all duration-300"
                  style={{ width: `${activity.pct ?? 55}%` }}
                />
              </div>
            )}
          </div>
          {activity.kind !== 'progress' && (
            <button
              type="button"
              onClick={() => setActivity(null)}
              aria-label="Dismiss message"
              className="opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Active Panel */}
      {activeTab === 'fabric' && canViewFabric && (
        <GreyFabricStockPanel
          payload={fabricPayload}
          loading={fabricLoading}
          error={fabricError}
          filters={fabricFilters}
          searchInput={fabricSearchInput}
          orderInput={fabricOrderInput}
          density={density}
          onSearchInputChange={setFabricSearchInput}
          onOrderInputChange={setFabricOrderInput}
          onUpdateFilters={(patch) => {
            setFabricFilters((prev) => ({ ...prev, ...patch }));
            setFabricPage(1);
          }}
          onResetFilters={() => {
            setFabricSearchInput('');
            setFabricOrderInput('');
            setFabricFilters({ ...DEFAULT_FABRIC_FILTERS });
            setFabricPage(1);
          }}
          onPageChange={setFabricPage}
          onPageSizeChange={(sz) => {
            setFabricPageSize(sz);
            setFabricPage(1);
          }}
          onOpenDetails={setFabricDetails}
          onOpenSnip={setFabricSnip}
          onRetry={() => void loadFabric(true)}
        />
      )}

      {activeTab === 'yarn' && canViewYarn && (
        <GreyYarnStockPanel
          payload={yarnPayload}
          loading={yarnLoading}
          error={yarnError}
          filters={yarnFilters}
          searchInput={yarnSearchInput}
          orderInput={yarnOrderInput}
          density={density}
          onSearchInputChange={setYarnSearchInput}
          onOrderInputChange={setYarnOrderInput}
          onUpdateFilters={(patch) => {
            setYarnFilters((prev) => ({ ...prev, ...patch }));
            setYarnPage(1);
          }}
          onResetFilters={() => {
            setYarnSearchInput('');
            setYarnOrderInput('');
            setYarnFilters({ ...DEFAULT_YARN_FILTERS });
            setYarnPage(1);
          }}
          onPageChange={setYarnPage}
          onPageSizeChange={(sz) => {
            setYarnPageSize(sz);
            setYarnPage(1);
          }}
          onOpenDetails={setYarnDetails}
          onOpenSnip={setYarnSnip}
          onRetry={() => void loadYarn(true)}
        />
      )}

      {/* Modals */}
      <InventoryExcelImportModal
        open={importOpen}
        mode={activeTab}
        onClose={() => setImportOpen(false)}
        onSuccess={() => {
          if (activeTab === 'fabric') void loadFabric(true);
          else void loadYarn(true);
        }}
      />

      <GreyFabricDetailsModal
        order={fabricDetails}
        customColumns={fabricPayload?.customColumns ?? []}
        hasOwnerUnit={fabricPayload?.hasOwnerUnit ?? false}
        onClose={() => setFabricDetails(null)}
        onOpenSnip={(o) => {
          setFabricDetails(null);
          setFabricSnip(o);
        }}
      />

      <GreyFabricSnippingModal
        order={fabricSnip}
        hasOwnerUnit={fabricPayload?.hasOwnerUnit ?? false}
        onClose={() => setFabricSnip(null)}
      />

      <GreyYarnDetailsModal
        order={yarnDetails}
        onClose={() => setYarnDetails(null)}
        onOpenSnip={(o) => {
          setYarnDetails(null);
          setYarnSnip(o);
        }}
      />

      <GreyYarnSnippingModal
        order={yarnSnip}
        onClose={() => setYarnSnip(null)}
      />
    </div>
  );
}
