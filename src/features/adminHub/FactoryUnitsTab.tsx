import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Building2,
  Factory,
  LayoutGrid,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import {
  calcCapacity80,
  normalizeEklMachines,
  normalizeMasterUnitName,
  round2,
  suggestAvgProdPerMachine,
  unitUniquenessKey,
  type FactoryUnitRecord,
  type UnitsHubPayload,
} from '../../../shared/adminMasterEngine.ts';
import { EmptyState, ErrorBanner, TableSkeleton } from '../../components/ui/Feedback.tsx';
import { apiFetch, queryClient } from '../../lib/api.ts';

function fmt(n: number, decimals = 0): string {
  return Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function UnitFormModal({
  open,
  unit,
  allUnits,
  onClose,
  onSaved,
}: {
  open: boolean;
  unit: FactoryUnitRecord | null;
  allUnits: FactoryUnitRecord[];
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [unitName, setUnitName] = useState('');
  const [productionCapacity, setProductionCapacity] = useState('');
  const [totalMachine, setTotalMachine] = useState('');
  const [avgProdPerMachine, setAvgProdPerMachine] = useState('');
  const [manualAvg, setManualAvg] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (unit) {
      setUnitName(unit.unitName);
      setProductionCapacity(String(unit.productionCapacity));
      setTotalMachine(String(unit.totalMachine));
      setAvgProdPerMachine(String(unit.avgProdPerMachine));
      setManualAvg(true);
    } else {
      setUnitName('');
      setProductionCapacity('');
      setTotalMachine('');
      setAvgProdPerMachine('');
      setManualAvg(false);
    }
    setFormError('');
  }, [open, unit]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const capNum = Number(productionCapacity) || 0;
  const mcNum = normalizeEklMachines(unitName, Number(totalMachine) || 0);
  const avgNum =
    Number(avgProdPerMachine) > 0
      ? Number(avgProdPerMachine)
      : suggestAvgProdPerMachine(capNum, mcNum);
  const previewCalc80 = calcCapacity80(mcNum, avgNum);

  const otherTotalCap = allUnits
    .filter((u) => !unit || u.id !== unit.id)
    .reduce((s, u) => s + u.productionCapacity, 0);
  const nextTotalCap = otherTotalCap + (capNum > 0 ? capNum : 0);
  const previewShare = nextTotalCap > 0 ? round2((capNum / nextTotalCap) * 100) : 0;
  const normHint =
    unitName.trim() &&
    unitName.trim().toUpperCase().replace(/\s+/g, ' ').includes('ESL-EXT-1')
      ? 'Legacy alias ESL-EXT-1 is automatically normalized to ESL-EXT-2.'
      : '';

  const handleCapacityOrMcChange = (nextCapStr: string, nextMcStr: string) => {
    setProductionCapacity(nextCapStr);
    setTotalMachine(nextMcStr);
    if (!manualAvg) {
      const c = Number(nextCapStr);
      const m = Number(nextMcStr);
      if (c > 0 && m > 0) {
        setAvgProdPerMachine(String(suggestAvgProdPerMachine(c, m)));
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const normalized = normalizeMasterUnitName(unitName);
    if (!normalized) {
      setFormError('Unit Name is required.');
      return;
    }
    if (capNum <= 0) {
      setFormError('Production Capacity must be greater than 0.');
      return;
    }
    if (Number(totalMachine) <= 0) {
      setFormError('Total Machines must be greater than 0.');
      return;
    }
    const key = unitUniquenessKey(normalized);
    if (allUnits.some((u) => (!unit || u.id !== unit.id) && unitUniquenessKey(u.unitName) === key)) {
      setFormError(`Unit "${normalized}" already exists (ESL-EXT-1 aliases to ESL-EXT-2).`);
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch(
        unit ? `/api/admin/hub/units/${encodeURIComponent(unit.id)}` : '/api/admin/hub/units',
        {
          method: unit ? 'PATCH' : 'POST',
          body: JSON.stringify({
            unitName: normalized,
            productionCapacity: capNum,
            totalMachine: Number(totalMachine),
            avgProdPerMachine: avgNum > 0 ? avgNum : undefined,
          }),
        }
      );
      onSaved(unit ? `Updated factory unit "${normalized}".` : `Created factory unit "${normalized}".`);
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save unit.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={unit ? 'Edit Factory Unit' : 'Add Factory Unit'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Factory className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              {unit ? `Edit Unit — ${unit.unitName}` : 'Add Factory Unit'}
            </h3>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
            >
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Unit Name *
            </label>
            <input
              type="text"
              required
              value={unitName}
              onChange={(e) => setUnitName(e.target.value)}
              placeholder="e.g., EFL-3 or ESL-EXT-2"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            {normHint && (
              <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                {normHint}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Production Capacity (Kg/day) *
              </label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={productionCapacity}
                onChange={(e) => handleCapacityOrMcChange(e.target.value, totalMachine)}
                placeholder="e.g., 6350"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Total Machines *
              </label>
              <input
                type="number"
                step="1"
                min="1"
                required
                value={totalMachine}
                onChange={(e) => handleCapacityOrMcChange(productionCapacity, e.target.value)}
                placeholder="e.g., 29"
                className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              {unitUniquenessKey(unitName) === 'ekl' && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  EKL machine count is canonically normalized to 29.
                </p>
              )}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Avg Prod / Machine (Kg) *
              </label>
              {manualAvg && capNum > 0 && mcNum > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setManualAvg(false);
                    setAvgProdPerMachine(String(suggestAvgProdPerMachine(capNum, mcNum)));
                  }}
                  className="text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  Auto-suggest ({suggestAvgProdPerMachine(capNum, mcNum)})
                </button>
              )}
            </div>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={avgProdPerMachine}
              onChange={(e) => {
                setManualAvg(true);
                setAvgProdPerMachine(e.target.value);
              }}
              placeholder="Auto-calculated from Capacity / Machines"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Live Calculation Preview Strip */}
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Calculative Cap. (80% Eff.)
              </div>
              <div className="mt-1 text-base font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                {fmt(previewCalc80, 2)} Kg
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                ({mcNum} × 0.8) × {fmt(avgNum, 2)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Share of Plant Capacity
              </div>
              <div className="mt-1 text-base font-bold text-blue-700 tabular-nums dark:text-blue-400">
                {fmt(previewShare, 1)}%
              </div>
              <div className="text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                of {fmt(nextTotalCap)} Kg/day total
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{unit ? 'Save Changes' : 'Create Unit'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function FactoryUnitsTab({
  onToast,
}: {
  onToast: (kind: 'success' | 'error', text: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<FactoryUnitRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<FactoryUnitRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-hub', 'units'],
    queryFn: () => apiFetch<UnitsHubPayload>('/api/admin/hub/units'),
  });

  const units = data?.units ?? [];
  const canMutate = Boolean(data?.permissions.canMutate);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return units;
    return units.filter(
      (u) =>
        u.unitName.toLowerCase().includes(q) ||
        u.unitType.toLowerCase().includes(q)
    );
  }, [units, search]);

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin-hub'] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    await queryClient.invalidateQueries({ queryKey: ['production-ledger'] });
  };

  const handleSeedDefaults = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ inserted: number; updated: number }>(
        '/api/admin/hub/units/seed-defaults',
        { method: 'POST' }
      );
      await invalidateAll();
      onToast('success', `Synced default units (${res.inserted} added, ${res.updated} updated).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to sync default units.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/hub/units/${encodeURIComponent(confirmDelete.id)}`, {
        method: 'DELETE',
      });
      await invalidateAll();
      onToast('success', `Removed factory unit "${confirmDelete.unitName}".`);
      setConfirmDelete(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to delete unit.');
    } finally {
      setBusy(false);
    }
  };

  if (isError) {
    return (
      <ErrorBanner
        message={error instanceof Error ? error.message : 'Unable to load factory units.'}
        onRetry={() => void refetch()}
      />
    );
  }

  const summary = data?.summary ?? {
    totalUnits: 0,
    totalMachines: 0,
    targetDailyCapacity: 0,
    calculativeCapacity80: 0,
  };

  return (
    <div className="space-y-5">
      {/* 4-Card Bento KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Total Units
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
            {fmt(summary.totalUnits)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium uppercase tracking-wider text-blue-700 dark:text-blue-400">
            Total Machines
          </div>
          <div className="mt-1 text-2xl font-bold text-blue-700 tabular-nums dark:text-blue-400">
            {fmt(summary.totalMachines)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Target Daily Capacity
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-slate-900 tabular-nums dark:text-white">
              {fmt(summary.targetDailyCapacity)}
            </span>
            <span className="text-xs text-slate-500">Kg/day</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-[11px] font-medium uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Calculative Capacity (80% Eff.)
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-2xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {fmt(summary.calculativeCapacity80, 0)}
            </span>
            <span className="text-xs text-slate-500">Kg/day</span>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search factory units..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
          </div>

          {canMutate && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSeedDefaults()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                Sync Defaults
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingUnit(null);
                  setModalOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-600"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Unit
              </button>
            </>
          )}
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No factory units found"
          description={
            search
              ? 'No configured units match your search query.'
              : 'Sync the canonical default factory units or add your first unit.'
          }
          actionLabel={canMutate && !search ? 'Sync Default Units' : undefined}
          onAction={canMutate && !search ? () => void handleSeedDefaults() : undefined}
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((u) => (
            <div
              key={u.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                        {u.unitName}
                      </h3>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {u.unitType} · Share {fmt(u.sharePct, 1)}%
                      </div>
                    </div>
                  </div>
                  {canMutate && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUnit(u);
                          setModalOpen(true);
                        }}
                        aria-label={`Edit ${u.unitName}`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(u)}
                        aria-label={`Delete ${u.unitName}`}
                        className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Capacity Share Bar */}
                <div className="mt-4">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                      style={{ width: `${Math.min(100, Math.max(2, u.sharePct))}%` }}
                    />
                  </div>
                </div>

                {/* 3 Crisp Metric Values */}
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div>
                    <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Machines
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                      {fmt(u.totalMachine)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Target Cap.
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                      {fmt(u.productionCapacity)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Avg / MC
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900 tabular-nums dark:text-white">
                      {fmt(u.avgProdPerMachine, 2)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3.5 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">Calculative Cap. (80%)</span>
                <span className="font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                  {fmt(u.calculativeCapacity80, 0)} Kg
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Unit Name</th>
                <th className="px-4 py-3 text-right">Machines</th>
                <th className="px-4 py-3 text-right">Target Capacity (Kg/day)</th>
                <th className="px-4 py-3 text-right">Avg Prod / MC (Kg)</th>
                <th className="px-4 py-3 text-right">Calculative Cap. (80%)</th>
                <th className="px-4 py-3 text-right">Share %</th>
                {canMutate && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((u) => (
                <tr
                  key={u.id}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                    {u.unitName}
                    <span className="ml-2 text-[10px] font-normal text-slate-500">
                      {u.unitType}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-800 dark:text-slate-200">
                    {fmt(u.totalMachine)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-800 dark:text-slate-200">
                    {fmt(u.productionCapacity)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                    {fmt(u.avgProdPerMachine, 2)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {fmt(u.calculativeCapacity80, 0)}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {fmt(u.sharePct, 1)}%
                  </td>
                  {canMutate && (
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUnit(u);
                            setModalOpen(true);
                          }}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-600 dark:hover:bg-slate-800"
                          aria-label={`Edit ${u.unitName}`}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(u)}
                          className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                          aria-label={`Delete ${u.unitName}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800/60 dark:text-white">
              <tr>
                <td className="px-4 py-3">Grand Total ({filtered.length} Units)</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {fmt(filtered.reduce((s, u) => s + u.totalMachine, 0))}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {fmt(filtered.reduce((s, u) => s + u.productionCapacity, 0))}
                </td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-500">—</td>
                <td className="px-4 py-3 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                  {fmt(filtered.reduce((s, u) => s + u.calculativeCapacity80, 0), 0)}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {fmt(filtered.reduce((s, u) => s + u.sharePct, 0), 1)}%
                </td>
                {canMutate && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <UnitFormModal
        open={modalOpen}
        unit={editingUnit}
        allUnits={units}
        onClose={() => setModalOpen(false)}
        onSaved={(msg) => {
          void invalidateAll();
          onToast('success', msg);
        }}
      />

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
                  Delete Factory Unit?
                </h4>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Are you sure you want to remove <strong>{confirmDelete.unitName}</strong> from the
                  master registry?
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(null)}
                className="h-9 rounded-lg border border-slate-300 px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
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
                Delete Unit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
