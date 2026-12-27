import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Plus, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import { ERP_MODULES, type ErpModuleDef } from '../../../shared/constants.ts';
import type { TableQueryResult } from '../../../shared/types.ts';
import { DataTable } from '../../components/ui/DataTable.tsx';
import { EmptyState, ErrorBanner, TableSkeleton } from '../../components/ui/Feedback.tsx';
import { SnipButton } from '../../components/ui/SnipButton.tsx';
import { useAuth } from '../../hooks/useAuth.tsx';
import { apiFetch, queryClient } from '../../lib/api.ts';
import { GenericExcelImportModal } from './GenericExcelImportModal.tsx';

export default function TableWorkspaceView({
  moduleId,
  initialSearch,
  savedWidths,
  onSaveWidths,
}: {
  moduleId: string;
  initialSearch?: string;
  savedWidths?: Record<string, number>;
  onSaveWidths: (tableKey: string, widths: Record<string, number>) => void;
}) {
  const { user } = useAuth();
  const moduleDef: ErpModuleDef | undefined = ERP_MODULES.find((m) => m.id === moduleId);
  const tableName = moduleDef?.table;

  const [page, setPage] = useState(1);
  const [pageSize] = useState(50);
  const [searchInput, setSearchInput] = useState(initialSearch ?? '');
  const [search, setSearch] = useState(initialSearch ?? '');
  const [floorFilter, setFloorFilter] = useState('');
  const [sortBy, setSortBy] = useState<string | undefined>(moduleDef?.defaultSortColumn);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(moduleDef?.defaultSortAsc ? 'asc' : 'desc');
  const [selectedRow, setSelectedRow] = useState<Record<string, unknown> | null>(null);
  const [editingNew, setEditingNew] = useState(false);
  const [formState, setFormState] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const tableRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPage(1);
    setSortBy(moduleDef?.defaultSortColumn);
    setSortDir(moduleDef?.defaultSortAsc ? 'asc' : 'desc');
    setSearchInput(initialSearch ?? '');
    setSearch(initialSearch ?? '');
    setFloorFilter('');
    setSelectedRow(null);
    setEditingNew(false);
    setImportOpen(false);
  }, [moduleId, initialSearch, moduleDef?.defaultSortColumn, moduleDef?.defaultSortAsc]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const handleImportSuccess = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['table', tableName] });
    void queryClient.invalidateQueries({ queryKey: ['kpis'] });
  }, [tableName]);

  const queryParams = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    sortDir,
  });
  if (search) queryParams.set('search', search);
  if (floorFilter) queryParams.set('floor', floorFilter);
  if (sortBy) queryParams.set('sortBy', sortBy);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['table', tableName, page, pageSize, search, floorFilter, sortBy, sortDir],
    enabled: Boolean(tableName),
    queryFn: () =>
      apiFetch<TableQueryResult & { unconfigured?: boolean }>(
        `/api/tables/${tableName}?${queryParams.toString()}`,
        { useEtag: true }
      ),
  });

  const saveMutation = useMutation({
    mutationFn: async (payload: { id?: string; fields: Record<string, unknown> }) => {
      if (payload.id) {
        return apiFetch(`/api/tables/${tableName}/${payload.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload.fields),
        });
      }
      return apiFetch(`/api/tables/${tableName}`, {
        method: 'POST',
        body: JSON.stringify(payload.fields),
      });
    },
    onSuccess: () => {
      setSelectedRow(null);
      setEditingNew(false);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['table', tableName] });
      void queryClient.invalidateQueries({ queryKey: ['kpis'] });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Unable to save record.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/tables/${tableName}/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setSelectedRow(null);
      void queryClient.invalidateQueries({ queryKey: ['table', tableName] });
      void queryClient.invalidateQueries({ queryKey: ['kpis'] });
    },
  });

  if (!moduleDef || !tableName || !moduleDef.columns) {
    return <EmptyState title="Module unavailable" description="Select another ERP module from the sidebar." />;
  }

  const canWrite = Boolean(moduleDef.allowWrite && user && user.role !== 'viewer');
  const canDelete = Boolean(user && (user.role === 'admin' || user.role === 'manager') && moduleDef.allowWrite);

  const openCreate = () => {
    const initial: Record<string, string> = {};
    for (const c of moduleDef.columns ?? []) initial[c.key] = '';
    setFormState(initial);
    setFormError(null);
    setSelectedRow(null);
    setEditingNew(true);
  };

  const openInspect = (row: Record<string, unknown>) => {
    const next: Record<string, string> = {};
    for (const c of moduleDef.columns ?? []) {
      const v = row[c.key];
      next[c.key] = v === null || v === undefined ? '' : String(v);
    }
    setFormState(next);
    setFormError(null);
    setEditingNew(false);
    setSelectedRow(row);
  };

  const handleSave = () => {
    const fields: Record<string, unknown> = {};
    for (const c of moduleDef.columns ?? []) {
      const raw = formState[c.key];
      if (raw === undefined || raw === '') continue;
      fields[c.key] = c.numeric ? Number(raw) : raw;
    }
    if (Object.keys(fields).length === 0) {
      setFormError('Enter at least one field value.');
      return;
    }
    const id = editingNew ? undefined : String(selectedRow?.id ?? '');
    saveMutation.mutate({ id, fields });
  };

  const handleExport = () => {
    const link = document.createElement('a');
    link.href = `/api/excel/export/${tableName}`;
    link.download = `${tableName}-export.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="space-y-4">
      {/* Standardized Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={`Search ${moduleDef.label.toLowerCase()}...`}
              className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          {moduleDef.unitScopeColumn && (
            <input
              type="text"
              value={floorFilter}
              onChange={(e) => {
                setFloorFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Filter unit (e.g. ESL-EXT-2)"
              className="w-44 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Sync
          </button>

          {moduleDef.allowExcel && (
            <>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload Excel
                </button>
              )}
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Export Excel
              </button>
            </>
          )}

          <SnipButton
            targetRef={tableRef}
            filename={`epyllion-${tableName}`}
            label="Snip"
            className="py-2"
          />

          {canWrite && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-900 dark:bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              New Record
            </button>
          )}
        </div>
      </div>

      {isError && (
        <ErrorBanner
          message={error instanceof Error ? error.message : 'Unable to load records.'}
          onRetry={() => void refetch()}
        />
      )}

      {isLoading ? (
        <TableSkeleton rows={10} cols={Math.min(7, moduleDef.columns.length)} />
      ) : data?.unconfigured ? (
        <EmptyState
          title="Database not connected yet"
          description="Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server Secrets to query your existing table rows."
        />
      ) : data && data.rows.length === 0 ? (
        <EmptyState
          title={`No ${moduleDef.label.toLowerCase()} matched`}
          description={
            search || floorFilter
              ? 'Try clearing your search or floor filter.'
              : 'No rows are currently present in this table for your assigned scope.'
          }
          actionLabel={canWrite ? 'Add First Record' : undefined}
          onAction={canWrite ? openCreate : undefined}
        />
      ) : data ? (
        (() => {
          const defaultKeys = new Set(moduleDef.columns.map((c) => c.key));
          const sampleRow = data.rows[0] ?? {};
          const matchingDefaults = moduleDef.columns.filter(
            (c) => data.columnsProjected.includes(c.key) || c.key in sampleRow
          );
          const extraCols = data.columnsProjected
            .filter((k) => k !== 'id' && !defaultKeys.has(k))
            .slice(0, 8)
            .map((k) => ({
              key: k,
              label: k.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
              width: 130,
              numeric: typeof sampleRow[k] === 'number',
              align: (typeof sampleRow[k] === 'number' ? 'right' : 'left') as 'left' | 'right',
            }));
          const effectiveCols = [...matchingDefaults, ...extraCols];
          return (
            <div ref={tableRef}>
              <DataTable
                tableKey={tableName}
                columnsMeta={effectiveCols.length > 0 ? effectiveCols : moduleDef.columns}
                rows={data.rows}
                total={data.total}
                page={data.page}
                pageSize={data.pageSize}
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={(col) => {
                  if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                  else {
                    setSortBy(col);
                    setSortDir('asc');
                  }
                }}
                onPageChange={setPage}
                onRowClick={openInspect}
                savedWidths={savedWidths}
                onWidthsChange={(w) => onSaveWidths(tableName, w)}
              />
            </div>
          );
        })()
      ) : null}

      {/* Inspector / Create / Edit Slide-Over Drawer */}
      {(selectedRow || editingNew) && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[1px]"
          onClick={() => {
            setSelectedRow(null);
            setEditingNew(false);
          }}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold">
                {editingNew ? `New ${moduleDef.label} Record` : 'Record Details'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setSelectedRow(null);
                  setEditingNew(false);
                }}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {formError && <ErrorBanner message={formError} />}
              {moduleDef.columns.map((col) => (
                <div key={col.key}>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {col.label}
                  </label>
                  <input
                    type={col.numeric ? 'number' : 'text'}
                    step={col.numeric ? 'any' : undefined}
                    disabled={!canWrite}
                    value={formState[col.key] ?? ''}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, [col.key]: e.target.value }))
                    }
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-65 focus:border-blue-700 focus:outline-none"
                  />
                </div>
              ))}
            </div>

            {canWrite && (
              <div className="border-t border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-2">
                {canDelete && selectedRow?.id ? (
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(String(selectedRow.id))}
                    disabled={deleteMutation.isPending}
                    className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 dark:border-rose-900 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRow(null);
                      setEditingNew(false);
                    }}
                    className="rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saveMutation.isPending}
                    className="rounded-md bg-blue-900 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-60"
                  >
                    {saveMutation.isPending ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <GenericExcelImportModal
        open={importOpen}
        moduleDef={moduleDef}
        isAdmin={user?.role === 'admin'}
        onClose={() => setImportOpen(false)}
        onSuccess={handleImportSuccess}
      />
    </div>
  );
}
