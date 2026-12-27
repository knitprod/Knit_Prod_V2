import { useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  Download,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  buyerUniquenessKey,
  getInitials,
  type BuyerRecord,
  type BuyersHubPayload,
} from '../../../shared/adminMasterEngine.ts';
import { EmptyState, ErrorBanner, TableSkeleton } from '../../components/ui/Feedback.tsx';
import { apiFetch, queryClient } from '../../lib/api.ts';

export function BuyersTab({
  onToast,
}: {
  onToast: (kind: 'success' | 'error', text: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [newBuyerName, setNewBuyerName] = useState('');
  const [inlineError, setInlineError] = useState('');
  const [adding, setAdding] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [savingRename, setSavingRename] = useState(false);

  const [inspectBuyer, setInspectBuyer] = useState<BuyerRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<BuyerRecord | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-hub', 'buyers'],
    queryFn: () => apiFetch<BuyersHubPayload>('/api/admin/hub/buyers'),
  });

  const buyers = data?.buyers ?? [];
  const canMutate = Boolean(data?.permissions.canMutate);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return buyers;
    return buyers.filter(
      (b) =>
        b.buyerName.toLowerCase().includes(q) ||
        b.status.toLowerCase().includes(q)
    );
  }, [buyers, search]);

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-hub'] });
    await queryClient.invalidateQueries({ queryKey: ['yarn-allocations'] });
    await queryClient.invalidateQueries({ queryKey: ['inventory'] });
  };

  const handleQuickAdd = async (e: FormEvent) => {
    e.preventDefault();
    setInlineError('');
    const trimmed = newBuyerName.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      setInlineError('Enter a buyer name to add.');
      return;
    }
    if (buyers.some((b) => buyerUniquenessKey(b.buyerName) === buyerUniquenessKey(trimmed))) {
      setInlineError(`"${trimmed}" already exists in the Buyers Directory.`);
      return;
    }
    setAdding(true);
    try {
      await apiFetch('/api/admin/hub/buyers', {
        method: 'POST',
        body: JSON.stringify({ buyerName: trimmed, status: 'Active' }),
      });
      setNewBuyerName('');
      await invalidateAll();
      onToast('success', `Added buyer "${trimmed}".`);
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Unable to add buyer.');
    } finally {
      setAdding(false);
    }
  };

  const handleSaveRename = async (buyer: BuyerRecord) => {
    const trimmed = renameValue.trim().replace(/\s+/g, ' ');
    if (!trimmed) return;
    if (
      buyers.some(
        (b) => b.id !== buyer.id && buyerUniquenessKey(b.buyerName) === buyerUniquenessKey(trimmed)
      )
    ) {
      onToast('error', `Another buyer named "${trimmed}" already exists.`);
      return;
    }
    setSavingRename(true);
    try {
      await apiFetch(`/api/admin/hub/buyers/${encodeURIComponent(buyer.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ buyerName: trimmed, status: buyer.status }),
      });
      setRenamingId(null);
      await invalidateAll();
      onToast('success', `Renamed buyer to "${trimmed}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to rename buyer.');
    } finally {
      setSavingRename(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/hub/buyers/${encodeURIComponent(confirmDelete.id)}`, {
        method: 'DELETE',
      });
      await invalidateAll();
      onToast('success', `Removed buyer "${confirmDelete.buyerName}".`);
      setConfirmDelete(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to delete buyer.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetDefaults = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ inserted: number }>('/api/admin/hub/buyers/reset-defaults', {
        method: 'POST',
      });
      await invalidateAll();
      setConfirmReset(false);
      onToast('success', `Synced default buyers (${res.inserted} new added).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to reset defaults.');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    try {
      const res = await fetch('/api/admin/hub/buyers/export', { credentials: 'include' });
      if (!res.ok) throw new Error('Export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `buyers-directory-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('success', 'Downloaded Buyers Directory (.xlsx).');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to export buyers.');
    }
  };

  if (isError) {
    return (
      <ErrorBanner
        message={error instanceof Error ? error.message : 'Unable to load buyers.'}
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Compact Summary Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Buyers
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
            {(data?.summary.totalBuyers ?? 0).toLocaleString('en-US')}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium uppercase tracking-wider text-blue-700 dark:text-blue-400">
            Assigned Users
          </div>
          <div className="mt-1 text-2xl font-bold text-blue-700 tabular-nums dark:text-blue-400">
            {(data?.summary.totalAssignedLinks ?? 0).toLocaleString('en-US')}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Filtered Matches
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
            {filtered.length.toLocaleString('en-US')}
          </div>
        </div>
      </div>

      {/* Inline Add + Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search buyers..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          {canMutate && (
            <form onSubmit={handleQuickAdd} className="flex items-center gap-2">
              <input
                type="text"
                value={newBuyerName}
                onChange={(e) => {
                  setNewBuyerName(e.target.value);
                  if (inlineError) setInlineError('');
                }}
                placeholder="New buyer name..."
                className="h-9 w-48 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={adding}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-60 whitespace-nowrap"
              >
                {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Add Buyer
              </button>
            </form>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Export Excel
          </button>

          {canMutate && (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Default
            </button>
          )}
        </div>
      </div>

      {inlineError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {inlineError}
        </div>
      )}

      {/* Directory Grid / Table */}
      {isLoading ? (
        <TableSkeleton rows={6} cols={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No buyers found"
          description={search ? 'No buyers match your search query.' : 'Add a buyer or sync default buyers.'}
          actionLabel={canMutate && !search ? 'Reset to Default Buyers' : undefined}
          onAction={canMutate && !search ? () => setConfirmReset(true) : undefined}
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((b) => {
            const isEditing = renamingId === b.id;
            return (
              <div
                key={b.id}
                className="group rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-xs font-bold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                      {getInitials(b.buyerName)}
                    </div>
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveRename(b);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            className="h-7 w-full rounded border border-blue-500 bg-white px-2 text-xs font-semibold text-slate-900 focus:outline-none dark:bg-slate-800 dark:text-white"
                          />
                          <button
                            type="button"
                            disabled={savingRename}
                            onClick={() => void handleSaveRename(b)}
                            className="rounded p-1 text-emerald-600 hover:bg-emerald-50"
                            aria-label="Save rename"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100"
                            aria-label="Cancel rename"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {b.buyerName}
                          </h3>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {b.status}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {canMutate && !isEditing && (
                    <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(b.id);
                          setRenameValue(b.buyerName);
                        }}
                        aria-label={`Rename ${b.buyerName}`}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(b)}
                        aria-label={`Delete ${b.buyerName}`}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-3.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setInspectBuyer(b)}
                    className="inline-flex items-center gap-1.5 text-slate-600 hover:text-blue-700 dark:text-slate-400 dark:hover:text-blue-300"
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span className="tabular-nums font-medium">
                      {b.assignedUserCount} {b.assignedUserCount === 1 ? 'user' : 'users'}
                    </span>
                  </button>
                  <span
                    className={`text-[11px] font-medium ${
                      b.status === 'Active'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    {b.status === 'Active' ? 'Active' : 'Inactive'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
              <tr>
                <th className="w-12 px-4 py-3">#</th>
                <th className="px-4 py-3">Buyer Name</th>
                <th className="px-4 py-3">Assigned Users</th>
                <th className="px-4 py-3">Status</th>
                {canMutate && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((b, idx) => (
                <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-2.5 tabular-nums text-slate-400">{idx + 1}</td>
                  <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                    {renamingId === b.id ? (
                      <div className="flex items-center gap-1.5 max-w-xs">
                        <input
                          type="text"
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveRename(b);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="h-7 flex-1 rounded border border-blue-500 px-2 text-xs text-slate-900 dark:bg-slate-800 dark:text-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveRename(b)}
                          className="rounded p-1 text-emerald-600"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId(null)}
                          className="rounded p-1 text-slate-400"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      b.buyerName
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => setInspectBuyer(b)}
                      className="text-blue-700 hover:underline tabular-nums dark:text-blue-400"
                    >
                      {b.assignedUserCount} assigned
                    </button>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={
                        b.status === 'Active'
                          ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                          : 'text-slate-400'
                      }
                    >
                      {b.status}
                    </span>
                  </td>
                  {canMutate && (
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(b.id);
                            setRenameValue(b.buyerName);
                          }}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                          aria-label={`Rename ${b.buyerName}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(b)}
                          className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                          aria-label={`Delete ${b.buyerName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Assigned Users Preview Modal */}
      {inspectBuyer && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => setInspectBuyer(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {inspectBuyer.buyerName}
                </h4>
                <p className="text-[11px] text-slate-500">
                  {inspectBuyer.assignedUserCount} assigned user account(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectBuyer(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-56 overflow-y-auto space-y-1.5">
              {inspectBuyer.assignedUserNames.length > 0 ? (
                inspectBuyer.assignedUserNames.map((n) => (
                  <div
                    key={n}
                    className="rounded-lg bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:bg-slate-800/60 dark:text-slate-200"
                  >
                    {n}
                  </div>
                ))
              ) : (
                <p className="py-4 text-center text-xs text-slate-500">
                  {data?.permissions.isAdmin
                    ? 'No users are specifically restricted to this buyer.'
                    : 'User list is visible to administrators only.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => !busy && setConfirmDelete(null)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Delete Buyer?
                </h4>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Remove <strong>{confirmDelete.buyerName}</strong> from the Buyers Directory?
                </p>
                {confirmDelete.assignedUserCount > 0 && (
                  <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                    Warning: {confirmDelete.assignedUserCount} user(s) currently have this buyer
                    assigned.
                  </p>
                )}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(null)}
                className="h-9 rounded-lg border border-slate-300 px-3.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDelete()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete Buyer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Reset Defaults Modal */}
      {confirmReset && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={() => !busy && setConfirmReset(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              Sync Default Buyers?
            </h4>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              Adds any missing default master buyers without removing existing custom buyers.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmReset(false)}
                className="h-9 rounded-lg border border-slate-300 px-3.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResetDefaults()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-60"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Sync Defaults
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
