import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { formatWeight } from '../../../shared/constants.ts';
import { normalizeCanonicalUnit } from '../../../shared/dashboardCalcEngine.ts';
import {
  LEDGER_COLUMNS,
  LEDGER_DEFAULT_FREEZE_COUNT,
  type LedgerColumnDef,
  type ProductionLedgerListResponse,
  type ProductionLedgerRecord,
} from '../../../shared/productionLedgerSchema.ts';
import { useAuth } from '../../hooks/useAuth.tsx';
import { useTableColumns } from '../../hooks/useTableColumns.ts';
import {
  apiFetch,
  getRamCacheState,
  queryClient,
  SYNC_ALL_EVENT,
  type SyncEventDetail,
} from '../../lib/api.ts';
import { ProductionExcelImportModal } from './ProductionExcelImportModal.tsx';
import { ProductionRecordModal } from './ProductionRecordModal.tsx';
import { TableColumnCustomizer } from './TableColumnCustomizer.tsx';

interface ProductionLedgerViewProps {
  initialUnit?: string;
}

const ROW_HEIGHT = 36;
const PAGE_SIZE_OPTIONS = [100, 200, 500];

function formatCellValue(rec: ProductionLedgerRecord, col: LedgerColumnDef): string {
  const raw = rec[col.id as keyof ProductionLedgerRecord];
  if (col.kind === 'percent') {
    const n = typeof raw === 'number' ? raw : 0;
    return `${n.toFixed(2)}%`;
  }
  if (col.kind === 'ratio') {
    const n = typeof raw === 'number' ? raw : 0;
    return n > 0 ? n.toLocaleString('en-US', { maximumFractionDigits: 1 }) : '0';
  }
  if (col.kind === 'number') {
    const n = typeof raw === 'number' ? raw : 0;
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  return raw === null || raw === undefined || raw === '' ? '—' : String(raw);
}

export default function ProductionLedgerView({ initialUnit }: ProductionLedgerViewProps) {
  const { user } = useAuth();
  const [filterUnit, setFilterUnit] = useState<string>(() =>
    initialUnit && initialUnit.trim() ? initialUnit.trim() : 'all'
  );
  const [filterYear, setFilterYear] = useState<string>('all');
  const [filterFromDate, setFilterFromDate] = useState<string>('');
  const [filterToDate, setFilterToDate] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(200);

  const initialQueryKey = useMemo(() => {
    const params = new URLSearchParams();
    const u = initialUnit && initialUnit.trim() ? initialUnit.trim() : 'all';
    if (u && u !== 'all') params.set('unit', u);
    params.set('page', '1');
    params.set('pageSize', '200');
    return params.toString();
  }, [initialUnit]);

  const [data, setData] = useState<ProductionLedgerListResponse | null>(
    () => getRamCacheState<ProductionLedgerListResponse>(['production-ledger', initialQueryKey]).data ?? null
  );
  const [loading, setLoading] = useState<boolean>(
    () => getRamCacheState<ProductionLedgerListResponse>(['production-ledger', initialQueryKey]).data === undefined
  );
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [exporting, setExporting] = useState<boolean>(false);

  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [recordModalMode, setRecordModalMode] = useState<'create' | 'edit'>('create');
  const [editingRecord, setEditingRecord] = useState<ProductionLedgerRecord | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductionLedgerRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const showToast = useCallback((kind: 'success' | 'error', message: string) => {
    setToast({ kind, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  const colPrefs = useTableColumns(
    'production_ledger',
    LEDGER_COLUMNS,
    user?.id ?? user?.uid ?? 'anon',
    LEDGER_DEFAULT_FREEZE_COUNT
  );

  const allowedUnitsCanon = useMemo(() => {
    if (!user || user.role === 'admin') return null;
    if (
      !user.assignedUnits ||
      user.assignedUnits.length === 0 ||
      user.assignedUnits.some((u) => ['*', 'all', 'all units'].includes(u.trim().toLowerCase()))
    ) {
      return null;
    }
    const set = new Set<string>();
    for (const u of user.assignedUnits) {
      const canon = normalizeCanonicalUnit(u);
      if (canon && canon !== 'UNASSIGNED' && canon !== 'all' && canon !== 'In-House') {
        set.add(canon);
      }
    }
    return set.size > 0 ? set : null;
  }, [user]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (filterUnit && filterUnit !== 'all') params.set('unit', filterUnit);
    if (filterYear && filterYear !== 'all') params.set('year', filterYear);
    if (filterFromDate) params.set('dateFrom', filterFromDate);
    if (filterToDate) params.set('dateTo', filterToDate);
    params.set('page', String(page));
    params.set('pageSize', String(pageSize));
    return params.toString();
  }, [filterUnit, filterYear, filterFromDate, filterToDate, page, pageSize]);

  const loadData = useCallback(
    async (force = false) => {
      const cacheKey = ['production-ledger', queryString] as const;
      const cached = getRamCacheState<ProductionLedgerListResponse>(cacheKey);

      if (cached.data !== undefined && !force) {
        setData(cached.data);
        setLoading(false);
        if (cached.isFresh) return;
      } else if (cached.data === undefined) {
        setLoading(true);
      }

      setErrorMsg('');
      try {
        const res = await apiFetch<ProductionLedgerListResponse>(
          `/api/production-ledger?${queryString}`,
          { useEtag: !force }
        );
        queryClient.setQueryData(cacheKey, res);
        setData(res);
      } catch (err) {
        if (cached.data === undefined) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load production ledger.');
        }
      } finally {
        setLoading(false);
      }
    },
    [queryString]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<SyncEventDetail>).detail;
      if (detail?.force || detail?.tables?.includes('production_ledger')) {
        void loadData(Boolean(detail?.force));
      }
    };
    window.addEventListener(SYNC_ALL_EVENT, onSync);
    return () => window.removeEventListener(SYNC_ALL_EVENT, onSync);
  }, [loadData]);

  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const summary = data?.summary;
  const perms = data?.permissions ?? {
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canImportExcel: false,
    isAdmin: false,
  };

  const scrollParentRef = useRef<HTMLDivElement>(null);
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 12,
  });

  // Drag-to-resize column handler
  const startResize = (e: ReactMouseEvent, col: LedgerColumnDef) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startWidth = colPrefs.getColumnWidth(col);
    const onMove = (ev: MouseEvent) => {
      colPrefs.setColumnWidth(col.id, startWidth + (ev.clientX - startX));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleResetFilters = () => {
    setFilterUnit('all');
    setFilterYear('all');
    setFilterFromDate('');
    setFilterToDate('');
    setPage(1);
  };

  const hasActiveFilter =
    filterUnit !== 'all' ||
    filterYear !== 'all' ||
    Boolean(filterFromDate) ||
    Boolean(filterToDate);

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (filterUnit && filterUnit !== 'all') params.set('unit', filterUnit);
      if (filterYear && filterYear !== 'all') params.set('year', filterYear);
      if (filterFromDate) params.set('dateFrom', filterFromDate);
      if (filterToDate) params.set('dateTo', filterToDate);

      const response = await fetch(`/api/production-ledger/export?${params.toString()}`, {
        credentials: 'include',
        headers: { 'X-Requested-With': 'Epyllion-ERP-V2' },
      });
      if (!response.ok) {
        throw new Error('Failed to generate Excel export.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `production-ledger-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('success', 'Excel export downloaded.');
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/production-ledger/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      showToast('success', `Deleted ${deleteTarget.floor} record (${deleteTarget.date}).`);
      setDeleteTarget(null);
      await loadData(true);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const virtualItems = rowVirtualizer.getVirtualItems();
  const totalVirtualSize = rowVirtualizer.getTotalSize();

  return (
    <div className="flex flex-col gap-3">
      {/* Inline Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg ${
            toast.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200'
          }`}
        >
          {toast.kind === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          )}
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-1 opacity-70 hover:opacity-100"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Top Toolbar: Filters & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-2">
          {/* Unit Filter */}
          <div className="flex items-center gap-1">
            <select
              value={filterUnit}
              onChange={(e) => {
                setFilterUnit(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              aria-label="Filter by Unit"
            >
              <option value="all">All Units</option>
              <option value="In-House">In-House Only</option>
              {(data?.unitOptions ?? []).map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            {filterUnit !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setFilterUnit('all');
                  setPage(1);
                }}
                className="inline-flex h-6 items-center gap-0.5 rounded-md bg-blue-100 px-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-200 dark:bg-blue-900/40 dark:text-blue-300"
                title="Clear unit filter"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Year Filter */}
          <div className="flex items-center gap-1">
            <select
              value={filterYear}
              onChange={(e) => {
                setFilterYear(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              aria-label="Filter by Year"
            >
              <option value="all">All Years</option>
              {(data?.yearOptions ?? []).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            {filterYear !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setFilterYear('all');
                  setPage(1);
                }}
                className="inline-flex h-6 items-center rounded-md bg-blue-100 px-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-200 dark:bg-blue-900/40 dark:text-blue-300"
                title="Clear year filter"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {/* Date Range */}
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={filterFromDate}
              onChange={(e) => {
                setFilterFromDate(e.target.value);
                setPage(1);
              }}
              aria-label="From Date"
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={filterToDate}
              onChange={(e) => {
                setFilterToDate(e.target.value);
                setPage(1);
              }}
              aria-label="To Date"
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Filters
            </button>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData(true)}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            title="Refresh"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {perms.canImportExcel && (
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-600/40 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload Excel
            </button>
          )}

          <button
            type="button"
            disabled={exporting || total === 0}
            onClick={() => void handleExportExcel()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            {exporting ? 'Exporting...' : 'Export Excel'}
          </button>

          <TableColumnCustomizer
            columns={LEDGER_COLUMNS}
            hiddenSet={colPrefs.hiddenSet}
            columnWidths={colPrefs.columnWidths}
            isFrozen={colPrefs.isFrozen}
            effectiveIsFrozen={colPrefs.effectiveIsFrozen}
            freezeCount={colPrefs.freezeCount}
            isMobile={colPrefs.isMobile}
            onToggleFrozen={() => colPrefs.setIsFrozen((v) => !v)}
            onFreezeCountChange={colPrefs.setFreezeCount}
            onToggleColumn={colPrefs.toggleColumn}
            onWidthChange={colPrefs.setColumnWidth}
            onShowAll={colPrefs.showAllColumns}
            onReset={colPrefs.resetColumns}
          />

          {perms.canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingRecord(null);
                setRecordModalMode('create');
                setRecordModalOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Production Entry
            </button>
          )}
        </div>
      </div>

      {/* Floor Summary Cards Strip + 2-Column Secondary Element Consumption */}
      {summary && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Total Prod / Target
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-slate-900 dark:text-white">
              {formatWeight(summary.totalProductionKg)}
            </div>
            <div className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
              Plan {formatWeight(summary.targetTotalKg)} · {summary.achievementPct.toFixed(1)}%
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Bulk / Sample
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatWeight(summary.bulkProdKg)}
            </div>
            <div className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
              Sample {formatWeight(summary.sampleProdKg)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Efficiency / Cap Util
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-blue-700 dark:text-blue-400">
              {summary.efficiencyPct.toFixed(2)}%
            </div>
            <div className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
              Cap Util {summary.capacityUtilizationPct.toFixed(2)}%
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Quality &amp; Absent
            </div>
            <div className="mt-1 font-mono text-base font-bold tabular-nums text-rose-700 dark:text-rose-400">
              Rej {summary.rejectPct.toFixed(2)}%
            </div>
            <div className="mt-0.5 text-[11px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
              Hold {summary.holdPct.toFixed(2)}% · Abs {summary.absentPct.toFixed(2)}%
            </div>
          </div>

          {/* Crisp 2-Column Secondary Element Consumption Card */}
          <div className="col-span-2 rounded-xl border border-amber-200/80 bg-white p-3 dark:border-amber-900/50 dark:bg-slate-900">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                <Wrench className="h-3 w-3" />
                Secondary Element Consumption
              </span>
              <span className="text-[10px] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                Active MC {summary.runningMachinesAvg}/{summary.totalMachines} · Idle {summary.idleMachinesAvg}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-0.5 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Needle Broken</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {summary.needleBroken.toLocaleString()}
                  <span className="font-normal text-slate-400"> / {summary.needlePerKg.toLocaleString()} Kg</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-0.5 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Sinker Broken</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {summary.sinkerBroken.toLocaleString()}
                  <span className="font-normal text-slate-400"> / {summary.sinkerPerKg.toLocaleString()} Kg</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Oil Consume</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {summary.oilConsume.toLocaleString()} L
                  <span className="font-normal text-slate-400"> / {summary.oilPerKg.toLocaleString()} Kg</span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">Belt Broken</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {summary.beltBroken.toLocaleString()}
                  <span className="font-normal text-slate-400"> / {summary.beltPerKg.toLocaleString()} Kg</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Virtualized 53-Column Spreadsheet */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div
          ref={scrollParentRef}
          className="relative max-h-[62vh] overflow-auto"
          style={{ scrollbarGutter: 'stable' }}
        >
          <div style={{ width: `${colPrefs.totalWidth}px`, minWidth: '100%' }}>
            {/* Sticky Header Row */}
            <div className="sticky top-0 z-30 flex border-b border-slate-200 bg-slate-100 text-[11px] font-bold uppercase tracking-tight text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {colPrefs.visibleColumns.map((col) => {
                const width = colPrefs.getColumnWidth(col);
                const fMeta = colPrefs.getFrozenMeta(col.id);
                return (
                  <div
                    key={col.id}
                    className={`group relative flex h-10 shrink-0 select-none items-center border-r border-slate-200 px-2 dark:border-slate-700 ${
                      col.align === 'right'
                        ? 'justify-end text-right'
                        : col.align === 'center'
                        ? 'justify-center text-center'
                        : 'justify-start text-left'
                    } ${
                      fMeta.isFrozen
                        ? 'sticky z-40 bg-slate-100 dark:bg-slate-800'
                        : 'bg-slate-100 dark:bg-slate-800'
                    } ${
                      fMeta.isLastFrozen
                        ? 'border-r-2 border-r-blue-500/70 shadow-[4px_0_8px_-2px_rgba(15,23,42,0.12)] dark:shadow-[4px_0_8px_-2px_rgba(0,0,0,0.45)]'
                        : ''
                    }`}
                    style={{
                      width: `${width}px`,
                      ...(fMeta.isFrozen ? { left: `${fMeta.left}px` } : {}),
                    }}
                    title={col.label}
                  >
                    <span className="truncate">{col.label}</span>
                    <div
                      onMouseDown={(e) => startResize(e, col)}
                      className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-blue-500/50"
                      title="Drag to resize column"
                    />
                  </div>
                );
              })}
            </div>

            {/* Virtualized Rows Body */}
            {loading && rows.length === 0 ? (
              <div className="flex h-48 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                Loading production ledger records...
              </div>
            ) : rows.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center gap-1 text-sm text-slate-500 dark:text-slate-400">
                <span>No production ledger records match the active filters.</span>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="mt-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Reset all filters
                  </button>
                )}
              </div>
            ) : (
              <div className="relative" style={{ height: `${totalVirtualSize}px` }}>
                {virtualItems.map((vRow) => {
                  const rec = rows[vRow.index];
                  const isEven = vRow.index % 2 === 0;
                  const rowBg = isEven
                    ? 'bg-white dark:bg-slate-900'
                    : 'bg-slate-50/70 dark:bg-slate-800/35';
                  const frozenBg = isEven
                    ? 'bg-white dark:bg-slate-900'
                    : 'bg-slate-50 dark:bg-[#131d2e]';

                  return (
                    <div
                      key={rec.id || `${rec.date}-${rec.floor}-${vRow.index}`}
                      className={`group absolute left-0 top-0 flex border-b border-slate-100 text-xs transition-colors hover:bg-blue-50/60 dark:border-slate-800/80 dark:hover:bg-blue-950/30 ${rowBg}`}
                      style={{
                        height: `${ROW_HEIGHT}px`,
                        width: `${colPrefs.totalWidth}px`,
                        transform: `translateY(${vRow.start}px)`,
                      }}
                    >
                      {colPrefs.visibleColumns.map((col) => {
                        const width = colPrefs.getColumnWidth(col);
                        const fMeta = colPrefs.getFrozenMeta(col.id);
                        const baseCell = `flex h-full shrink-0 items-center border-r border-slate-100 px-2 dark:border-slate-800/80 ${
                          fMeta.isFrozen
                            ? `sticky z-20 ${frozenBg} group-hover:bg-blue-50 dark:group-hover:bg-[#162238]`
                            : ''
                        } ${
                          fMeta.isLastFrozen
                            ? 'border-r-2 border-r-blue-500/70 shadow-[4px_0_8px_-2px_rgba(15,23,42,0.10)] dark:shadow-[4px_0_8px_-2px_rgba(0,0,0,0.4)]'
                            : ''
                        }`;

                        if (col.id === 'action') {
                          return (
                            <div
                              key={col.id}
                              className={`${baseCell} justify-center gap-1`}
                              style={{ width: `${width}px` }}
                            >
                              {perms.canEdit && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRecord(rec);
                                    setRecordModalMode('edit');
                                    setRecordModalOpen(true);
                                  }}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded text-blue-600 hover:bg-blue-100 dark:text-blue-400 dark:hover:bg-blue-900/40"
                                  title="Edit record"
                                  aria-label={`Edit ${rec.floor} ${rec.date}`}
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {perms.canDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(rec)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded text-rose-600 hover:bg-rose-100 dark:text-rose-400 dark:hover:bg-rose-900/40"
                                  title="Delete record"
                                  aria-label={`Delete ${rec.floor} ${rec.date}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                              {!perms.canEdit && !perms.canDelete && (
                                <span className="text-[10px] text-slate-400">Read</span>
                              )}
                            </div>
                          );
                        }

                        const alignClass =
                          col.align === 'right'
                            ? 'justify-end text-right font-mono tabular-nums'
                            : col.align === 'center'
                            ? 'justify-center text-center tabular-nums'
                            : 'justify-start text-left';

                        const isFloorSub =
                          col.id === 'unit' && rec.unit.toLowerCase().includes('sub');
                        const formatted = formatCellValue(rec, col);

                        return (
                          <div
                            key={col.id}
                            className={`${baseCell} ${alignClass} ${
                              isFloorSub
                                ? 'font-semibold text-amber-700 dark:text-amber-400'
                                : col.id === 'totalProduction'
                                ? 'font-bold text-slate-900 dark:text-white'
                                : col.id === 'efficiency' && rec.efficiency >= 85
                                ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                : col.id === 'efficiency' && rec.efficiency > 0 && rec.efficiency < 70
                                ? 'font-semibold text-rose-600 dark:text-rose-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                            style={{
                              width: `${width}px`,
                              ...(fMeta.isFrozen ? { left: `${fMeta.left}px` } : {}),
                            }}
                            title={formatted}
                          >
                            <span className="truncate">{formatted}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Pagination Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/40">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
            <span className="tabular-nums">
              Showing{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)}
              </strong>{' '}
              of <strong className="text-slate-900 dark:text-slate-100">{total.toLocaleString()}</strong> records
            </span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-7 rounded border border-slate-300 bg-white px-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              aria-label="Rows per page"
            >
              {PAGE_SIZE_OPTIONS.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}/page
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span className="px-2 font-mono tabular-nums text-slate-700 dark:text-slate-300">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Unified Add / Edit Modal */}
      <ProductionRecordModal
        open={recordModalOpen}
        mode={recordModalMode}
        initialRecord={editingRecord}
        factoryUnits={data?.factoryUnits ?? []}
        allowedUnitsCanon={allowedUnitsCanon}
        onClose={() => setRecordModalOpen(false)}
        onSaved={(rec, m) => {
          setRecordModalOpen(false);
          showToast(
            'success',
            m === 'edit'
              ? `Updated ${rec.floor} record (${rec.date}).`
              : `Added ${rec.floor} record (${rec.date}).`
          );
          void loadData(true);
        }}
      />

      {/* Admin-Only Excel Import Modal */}
      {perms.canImportExcel && (
        <ProductionExcelImportModal
          open={importModalOpen}
          onClose={() => setImportModalOpen(false)}
          onImported={({ inserted, updated, replaced, skippedDuplicates }) => {
            const parts = [`${inserted} inserted`];
            if (updated && updated > 0) parts.push(`${updated} updated`);
            if (replaced && replaced > 0) parts.push(`${replaced} replaced`);
            if (skippedDuplicates > 0) parts.push(`${skippedDuplicates} duplicates skipped`);
            showToast('success', `Excel import complete: ${parts.join(', ')}.`);
            void loadData(true);
          }}
        />
      )}

      {/* In-App Delete Confirmation Modal (zero window.confirm) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Delete Production Entry?
                </h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  This will permanently remove the ledger record for{' '}
                  <strong>{deleteTarget.floor}</strong> on <strong>{deleteTarget.date}</strong> (
                  {deleteTarget.totalProduction.toLocaleString()} Kg).
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex h-9 items-center rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting ? 'Deleting...' : 'Delete Record'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
