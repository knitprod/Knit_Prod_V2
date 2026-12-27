import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  HardDriveDownload,
  Loader2,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DbStatusOverviewPayload,
  MigrationV2Job,
  ServerSlot,
  ServerSlotOverview,
  TableStatusRow,
  TrackedTableName,
} from '../../../shared/dbStatusEngine.ts';
import { ErrorBanner, TableSkeleton } from '../../components/ui/Feedback.tsx';
import { apiFetch, queryClient } from '../../lib/api.ts';
import { MigrationProgressModal } from './MigrationProgressModal.tsx';

type StatusFilter = 'all' | 'ready' | 'missing' | 'delta';

interface ToastState {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

interface PendingConfirm {
  kind: 'activate' | 'pause' | 'migrate-full' | 'migrate-table';
  slot: ServerSlot;
  targetSlot?: ServerSlot;
  tableName?: TrackedTableName;
}

function formatNum(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US');
}

function formatStamp(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function ServerControlCard({
  server,
  otherServer,
  pendingConfirm,
  onRequestConfirm,
  onCancelConfirm,
  onExecuteConfirm,
  onTest,
  onSaveCredentials,
  onEgressAction,
  busyKey,
}: {
  server: ServerSlotOverview;
  otherServer: ServerSlotOverview;
  pendingConfirm: PendingConfirm | null;
  onRequestConfirm: (next: PendingConfirm) => void;
  onCancelConfirm: () => void;
  onExecuteConfirm: () => void;
  onTest: (slot: ServerSlot) => void;
  onSaveCredentials: (slot: ServerSlot, url: string, key: string) => Promise<void>;
  onEgressAction: (slot: ServerSlot, action: 'calibrate' | 'reset', baselineMb?: number) => Promise<void>;
  busyKey: string | null;
}) {
  const [credOpen, setCredOpen] = useState(!server.configured);
  const [urlInput, setUrlInput] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [credError, setCredError] = useState('');
  const [savingCred, setSavingCred] = useState(false);

  const [egressInput, setEgressInput] = useState(String(server.egress.baselineMb || 0));
  const [savingEgress, setSavingEgress] = useState(false);

  useEffect(() => {
    setEgressInput(String(server.egress.baselineMb || 0));
  }, [server.egress.baselineMb]);

  useEffect(() => {
    if (!server.configured) setCredOpen(true);
  }, [server.configured]);

  const targetSlot: ServerSlot = server.slot === 'server1' ? 'server2' : 'server1';
  const targetLabel = targetSlot === 'server1' ? 'Server 1' : 'Server 2';

  const confirmHere =
    pendingConfirm &&
    pendingConfirm.slot === server.slot &&
    pendingConfirm.kind !== 'migrate-table';

  const dotColor = server.isActive
    ? 'bg-emerald-500'
    : 'bg-slate-400 dark:bg-slate-500';

  const reachColor =
    server.reachability === 'Connected'
      ? 'text-emerald-700 dark:text-emerald-400'
      : server.reachability === 'Degraded'
      ? 'text-amber-700 dark:text-amber-400'
      : server.reachability === 'Unreachable'
      ? 'text-rose-700 dark:text-rose-400'
      : 'text-slate-500 dark:text-slate-400';

  const handleCredSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredError('');
    if (!urlInput.trim() || !keyInput.trim()) {
      setCredError('Enter both HTTPS Project URL and Service Role Key.');
      return;
    }
    setSavingCred(true);
    try {
      await onSaveCredentials(server.slot, urlInput.trim(), keyInput.trim());
      setUrlInput('');
      setKeyInput('');
      setCredOpen(false);
    } catch (err) {
      setCredError(err instanceof Error ? err.message : 'Unable to save credentials.');
    } finally {
      setSavingCred(false);
    }
  };

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotColor}`} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {server.label}
              </h3>
              <span
                className={`text-[11px] font-semibold ${
                  server.isActive
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {server.isActive ? 'Active' : 'Paused'}
              </span>
            </div>
            <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {server.hostMasked ?? 'No endpoint configured'}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={busyKey === `test:${server.slot}`}
          onClick={() => onTest(server.slot)}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          {busyKey === `test:${server.slot}` ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Test Connection
        </button>
      </div>

      {/* Health Telemetry Grid */}
      <div className="grid grid-cols-2 gap-3 px-5 py-4 sm:grid-cols-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Reachability
          </div>
          <div className={`mt-1 text-xs font-bold ${reachColor}`}>{server.reachability}</div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Latency
          </div>
          <div className="mt-1 font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white">
            {server.latencyMs !== null ? `${server.latencyMs} ms` : '—'}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Last Checked
          </div>
          <div className="mt-1 text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
            {formatStamp(server.lastCheckedAt)}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Last Migration
          </div>
          <div className="mt-1 text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
            {formatStamp(server.lastMigratedAt)}
          </div>
        </div>
      </div>

      {server.lastError && (
        <div className="mx-5 mb-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
          {server.lastError}
        </div>
      )}

      {/* Egress / Traffic Guardrail */}
      <div className="mx-5 mb-4 rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Egress / Traffic Guardrail
            </div>
            <div className="mt-0.5 text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
              {server.egress.totalDisplayedMb.toFixed(2)} MB
              <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                (baseline {server.egress.baselineMb.toFixed(2)} + session {server.egress.sessionEstimatedMb.toFixed(3)})
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min="0"
              step="0.1"
              value={egressInput}
              onChange={(e) => setEgressInput(e.target.value)}
              aria-label={`${server.label} egress baseline MB`}
              className="h-7 w-20 rounded border border-slate-300 bg-white px-2 text-right font-mono text-[11px] tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={savingEgress}
              onClick={async () => {
                setSavingEgress(true);
                try {
                  await onEgressAction(server.slot, 'calibrate', Number(egressInput) || 0);
                } finally {
                  setSavingEgress(false);
                }
              }}
              className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Apply Calibration
            </button>
            <button
              type="button"
              disabled={savingEgress}
              onClick={async () => {
                setSavingEgress(true);
                try {
                  await onEgressAction(server.slot, 'reset');
                } finally {
                  setSavingEgress(false);
                }
              }}
              className="h-7 rounded border border-slate-200 px-2 text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50 dark:border-slate-700 dark:text-slate-400"
            >
              Reset to Zero
            </button>
          </div>
        </div>
      </div>

      {/* Action Controls */}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
        {server.isActive ? (
          <button
            type="button"
            disabled={!server.configured || Boolean(busyKey)}
            onClick={() => onRequestConfirm({ kind: 'pause', slot: server.slot })}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <PauseCircle className="h-3.5 w-3.5 text-slate-500" />
            Hard Pause Server
          </button>
        ) : (
          <button
            type="button"
            disabled={!server.configured || Boolean(busyKey)}
            onClick={() => onRequestConfirm({ kind: 'activate', slot: server.slot })}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
          >
            <PlayCircle className="h-3.5 w-3.5" />
            Activate Server
          </button>
        )}

        <button
          type="button"
          disabled={!server.configured || !otherServer.configured || Boolean(busyKey)}
          onClick={() =>
            onRequestConfirm({ kind: 'migrate-full', slot: server.slot, targetSlot })
          }
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50/70 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-40 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-950/50"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          Migrate {server.label} → {targetLabel}
        </button>

        <button
          type="button"
          onClick={() => setCredOpen((v) => !v)}
          className="ml-auto inline-flex h-8 items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
        >
          <span>Credentials</span>
          {credOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Inline Action Confirmation Strip */}
      {confirmHere && pendingConfirm && (
        <div className="mx-5 mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div className="flex-1">
              <div className="font-semibold">
                {pendingConfirm.kind === 'activate' &&
                  `Activate ${server.label} and hard pause ${targetLabel}?`}
                {pendingConfirm.kind === 'pause' &&
                  `Hard pause ${server.label}? Traffic will drop to zero if both are paused.`}
                {pendingConfirm.kind === 'migrate-full' &&
                  `Transfer & Replace ${server.label} → ${targetLabel}?`}
              </div>
              {pendingConfirm.kind === 'migrate-full' && (
                <p className="mt-0.5 text-[11px] opacity-90">
                  All existing rows in {targetLabel} tables will be cleared and overwritten with data
                  from {server.label}. Routing states will not switch automatically.
                </p>
              )}
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={onExecuteConfirm}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md bg-slate-900 px-3 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900"
                >
                  {busyKey && <Loader2 className="h-3 w-3 animate-spin" />}
                  Confirm
                </button>
                <button
                  type="button"
                  disabled={Boolean(busyKey)}
                  onClick={onCancelConfirm}
                  className="h-7 rounded-md border border-amber-300 bg-white px-3 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Write-Only Credential Editor */}
      {credOpen && (
        <form
          onSubmit={handleCredSubmit}
          className="border-t border-slate-100 bg-slate-50/60 px-5 py-4 space-y-3 dark:border-slate-800 dark:bg-slate-950/30"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>Write-Only Server Credentials (never returned to browser)</span>
          </div>
          {credError && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {credError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-2.5">
            <input
              type="url"
              autoComplete="off"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://<project-ref>.supabase.co"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="password"
              autoComplete="new-password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Service Role Key (masked, write-only)"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="submit"
              disabled={savingCred}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-60"
            >
              {savingCred && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save & Test {server.label}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function DatabaseStatusConsole() {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [checkStandby, setCheckStandby] = useState(false);
  const [forceTick, setForceTick] = useState(0);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [migrationModalOpen, setMigrationModalOpen] = useState(false);
  const [migrationJob, setMigrationJob] = useState<MigrationV2Job | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['admin', 'db-status', checkStandby, forceTick],
    queryFn: () =>
      apiFetch<DbStatusOverviewPayload>(
        `/api/admin/db-status/overview?checkStandby=${checkStandby ? '1' : '0'}${
          forceTick > 0 ? '&force=1' : ''
        }`
      ),
    staleTime: 45_000,
    refetchOnWindowFocus: false,
  });

  const showToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Poll migration progress strictly ONLY while a migration job is actively running
  const isJobRunning = Boolean(
    migrationJob && ['preflight', 'clear', 'copy', 'finalize'].includes(migrationJob.phase)
  );
  useEffect(() => {
    if (!isJobRunning) return;
    const timer = window.setInterval(async () => {
      try {
        const res = await apiFetch<{ job: MigrationV2Job | null }>('/api/admin/db-status/migration');
        if (res.job) {
          setMigrationJob(res.job);
          if (!['preflight', 'clear', 'copy', 'finalize'].includes(res.job.phase)) {
            void overviewQuery.refetch();
            void queryClient.invalidateQueries({ queryKey: ['admin', 'servers'] });
          }
        }
      } catch {
        // Silent retry on next tick while active
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isJobRunning, overviewQuery]);

  const data = overviewQuery.data;

  const filteredTables = useMemo(() => {
    const list = data?.tables ?? [];
    if (statusFilter === 'ready') return list.filter((t) => t.schemaStatus === 'Ready');
    if (statusFilter === 'missing') return list.filter((t) => t.schemaStatus === 'Missing Table' || t.schemaStatus === 'Error');
    if (statusFilter === 'delta') return list.filter((t) => t.hasDelta);
    return list;
  }, [data?.tables, statusFilter]);

  const handleCopySql = async (table?: TrackedTableName) => {
    const key = table ?? 'master';
    try {
      const qs = table ? `?table=${encodeURIComponent(table)}` : '';
      const res = await apiFetch<{ sql: string }>(`/api/admin/db-status/setup-sql${qs}`);
      await navigator.clipboard.writeText(res.sql);
      setCopiedKey(key);
      showToast(
        'success',
        table
          ? `Copied setup SQL for public.${table}.`
          : 'Copied Master 12-Table Setup SQL to clipboard.'
      );
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to copy setup SQL.');
    }
  };

  const handleTest = async (slot: ServerSlot) => {
    setBusyKey(`test:${slot}`);
    try {
      await apiFetch('/api/admin/db-status/test', {
        method: 'POST',
        body: JSON.stringify({ slot }),
      });
      await overviewQuery.refetch();
      showToast('success', `${slot === 'server1' ? 'Server 1' : 'Server 2'} connection check complete.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveCredentials = async (slot: ServerSlot, url: string, serviceRoleKey: string) => {
    await apiFetch('/api/admin/db-status/credentials', {
      method: 'POST',
      body: JSON.stringify({ slot, url, serviceRoleKey }),
    });
    setForceTick((n) => n + 1);
    showToast('success', `Saved write-only credentials for ${slot === 'server1' ? 'Server 1' : 'Server 2'}.`);
  };

  const handleEgressAction = async (
    slot: ServerSlot,
    action: 'calibrate' | 'reset',
    baselineMb?: number
  ) => {
    await apiFetch('/api/admin/db-status/egress', {
      method: 'POST',
      body: JSON.stringify({ slot, action, baselineMb }),
    });
    await overviewQuery.refetch();
    showToast(
      'success',
      action === 'reset'
        ? `Reset egress guardrail for ${slot === 'server1' ? 'Server 1' : 'Server 2'}.`
        : `Updated egress calibration for ${slot === 'server1' ? 'Server 1' : 'Server 2'}.`
    );
  };

  const handleExecuteConfirm = async () => {
    if (!pendingConfirm) return;
    setBusyKey(`confirm:${pendingConfirm.kind}`);
    try {
      if (pendingConfirm.kind === 'activate' || pendingConfirm.kind === 'pause') {
        const res = await apiFetch<{ routingLabel: string }>('/api/admin/db-status/switch', {
          method: 'POST',
          body: JSON.stringify({ target: pendingConfirm.slot, mode: pendingConfirm.kind }),
        });
        setPendingConfirm(null);
        setForceTick((n) => n + 1);
        showToast('success', res.routingLabel);
      } else if (pendingConfirm.kind === 'migrate-full' || pendingConfirm.kind === 'migrate-table') {
        const dst =
          pendingConfirm.targetSlot ??
          (pendingConfirm.slot === 'server1' ? 'server2' : 'server1');
        const res = await apiFetch<{ job: MigrationV2Job }>('/api/admin/db-status/migrate', {
          method: 'POST',
          body: JSON.stringify({
            source: pendingConfirm.slot,
            target: dst,
            table: pendingConfirm.tableName,
            confirmReplace: true,
          }),
        });
        setPendingConfirm(null);
        setMigrationJob(res.job);
        setMigrationModalOpen(true);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyKey(null);
    }
  };

  const handlePullCache = async (table: TrackedTableName) => {
    setBusyKey(`pull:${table}`);
    try {
      await apiFetch('/api/admin/db-status/table/pull-cache', {
        method: 'POST',
        body: JSON.stringify({ table }),
      });
      await queryClient.invalidateQueries();
      showToast('success', `Cleared cache & signaled fresh pull for public.${table}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to refresh cache.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleRefreshTable = async (table: TrackedTableName) => {
    setBusyKey(`refresh:${table}`);
    try {
      await apiFetch('/api/admin/db-status/table/refresh', {
        method: 'POST',
        body: JSON.stringify({ table, checkStandby }),
      });
      await overviewQuery.refetch();
      showToast('success', `Refreshed HEAD count for public.${table}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to refresh table count.');
    } finally {
      setBusyKey(null);
    }
  };

  if (overviewQuery.isError) {
    return (
      <ErrorBanner
        message={
          overviewQuery.error instanceof Error
            ? overviewQuery.error.message
            : 'Unable to load database status.'
        }
        onRetry={() => void overviewQuery.refetch()}
      />
    );
  }

  const activeSlot: ServerSlot = data?.activeSlot ?? 'server1';
  const standbySlot: ServerSlot = activeSlot === 'server1' ? 'server2' : 'server1';

  return (
    <div className="space-y-6">
      {/* Top Global Routing Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              data?.allPaused
                ? 'bg-slate-400'
                : data
                ? 'bg-emerald-500'
                : 'bg-slate-300 animate-pulse'
            }`}
          />
          <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {data?.routingLabel ?? 'Checking live server routing...'}
          </span>
          {data?.cacheHit && (
            <span className="hidden text-[11px] text-slate-400 sm:inline">
              · Cached ({data.cacheTtlSeconds}s TTL)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopySql()}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {copiedKey === 'master' ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copy Master 12-Table Setup SQL
          </button>

          <button
            type="button"
            disabled={overviewQuery.isFetching}
            onClick={() => setForceTick((n) => n + 1)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${overviewQuery.isFetching ? 'animate-spin' : ''}`} />
            Force Refresh
          </button>
        </div>
      </div>

      {/* Inline Toast */}
      {toast && (
        <div
          role={toast.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            toast.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} className="rounded p-0.5">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* SECTION A — Dual-Server Control Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Database Connection Status
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dual-server failover control with server-side credentials and manual-only routing.
            </p>
          </div>
        </div>

        {data ? (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ServerControlCard
              server={data.server1}
              otherServer={data.server2}
              pendingConfirm={pendingConfirm}
              onRequestConfirm={setPendingConfirm}
              onCancelConfirm={() => setPendingConfirm(null)}
              onExecuteConfirm={() => void handleExecuteConfirm()}
              onTest={(slot) => void handleTest(slot)}
              onSaveCredentials={handleSaveCredentials}
              onEgressAction={handleEgressAction}
              busyKey={busyKey}
            />
            <ServerControlCard
              server={data.server2}
              otherServer={data.server1}
              pendingConfirm={pendingConfirm}
              onRequestConfirm={setPendingConfirm}
              onCancelConfirm={() => setPendingConfirm(null)}
              onExecuteConfirm={() => void handleExecuteConfirm()}
              onTest={(slot) => void handleTest(slot)}
              onSaveCredentials={handleSaveCredentials}
              onEgressAction={handleEgressAction}
              busyKey={busyKey}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900" />
            <div className="h-56 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900" />
          </div>
        )}
      </section>

      {/* SECTION B — Table Status Matrix (All 13 Tables) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Table Status Matrix
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Zero-egress metadata HEAD counts across all 13 tracked ERP tables.
            </p>
          </div>
        </div>

        {/* 4 Summary KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Core Tables Ready
            </div>
            <div className="mt-1 flex items-baseline gap-1 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {data ? `${data.summary.coreTablesReady} / ${data.summary.coreTablesTotal}` : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[11px] font-medium uppercase tracking-wider text-blue-700 dark:text-blue-400">
              Total Cloud Rows
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {data ? formatNum(data.summary.totalActiveRows) : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="text-[11px] font-medium uppercase tracking-wider text-amber-700 dark:text-amber-400">
              Out-of-Sync / Delta
            </div>
            <div className="mt-1 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
              {data ? (checkStandby ? data.summary.deltaTableCount : '—') : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Last Status Check
              </div>
              <button
                type="button"
                disabled={overviewQuery.isFetching}
                onClick={() => setForceTick((n) => n + 1)}
                className="text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
              >
                Refresh All Counts
              </button>
            </div>
            <div className="mt-1.5 text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
              {data ? formatStamp(data.summary.lastCheckedAt) : '—'}
            </div>
          </div>
        </div>

        {/* Inline Single-Table Migration Confirmation */}
        {pendingConfirm?.kind === 'migrate-table' && pendingConfirm.tableName && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Re-migrate <strong>public.{pendingConfirm.tableName}</strong> from{' '}
                {pendingConfirm.slot === 'server1' ? 'Server 1' : 'Server 2'} to{' '}
                {pendingConfirm.targetSlot === 'server1' ? 'Server 1' : 'Server 2'}? Target rows
                will be cleared and replaced.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => void handleExecuteConfirm()}
                className="h-7 rounded-md bg-slate-900 px-3 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
              >
                Confirm Replace
              </button>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="h-7 rounded-md border border-amber-300 bg-white px-3 text-[11px] font-medium text-slate-700 dark:border-amber-800 dark:bg-slate-900 dark:text-slate-200"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
            {(
              [
                { id: 'all', label: 'All (13)' },
                { id: 'ready', label: 'Ready' },
                { id: 'missing', label: 'Missing / Error' },
                { id: 'delta', label: 'Has Delta' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <input
              type="checkbox"
              checked={checkStandby}
              onChange={(e) => setCheckStandby(e.target.checked)}
              className="rounded border-slate-300 text-blue-600"
            />
            <span>Compare Standby Server Counts</span>
          </label>
        </div>

        {/* 13-Table Matrix */}
        {overviewQuery.isLoading ? (
          <TableSkeleton rows={8} cols={7} />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Table / Module</th>
                  <th className="px-3 py-3">Schema Status</th>
                  <th className="px-3 py-3 text-right">Active Server Rows</th>
                  <th className="px-3 py-3 text-right">Standby Server Rows</th>
                  <th className="px-3 py-3 text-right">Sync / Delta</th>
                  <th className="px-3 py-3">Last Synced / Migrated</th>
                  <th className="px-4 py-3 text-right">Quick Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTables.map((t: TableStatusRow) => (
                  <tr key={t.name} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="w-5 text-[11px] tabular-nums text-slate-400">{t.order}</span>
                        <div>
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                            <span>{t.label}</span>
                            {!t.required && (
                              <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0 text-[10px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                                Optional
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            public.{t.name}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-2.5">
                      {t.schemaStatus === 'Ready' ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          Ready
                        </span>
                      ) : t.schemaStatus === 'Missing Table' ? (
                        <span
                          title={t.errorMessage ?? 'Missing table'}
                          className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-400"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                          Missing Table
                        </span>
                      ) : (
                        <span
                          title={t.errorMessage ?? 'Error'}
                          className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400"
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                          Error
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {formatNum(t.activeRows)}
                    </td>

                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {t.standbyState === 'checked' ? (
                        formatNum(t.standbyRows)
                      ) : t.standbyState === 'paused' ? (
                        <span className="font-sans text-[11px] text-slate-400">Paused</span>
                      ) : t.standbyState === 'missing' ? (
                        <span className="font-sans text-[11px] font-medium text-rose-600">Missing</span>
                      ) : t.standbyState === 'unconfigured' ? (
                        <span className="font-sans text-[11px] text-slate-400">—</span>
                      ) : (
                        <span className="font-sans text-[11px] text-amber-600">Error</span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {t.delta === null ? (
                        <span className="text-slate-400">—</span>
                      ) : t.delta === 0 ? (
                        <span className="font-sans text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Match
                        </span>
                      ) : (
                        <span className="font-semibold text-amber-700 dark:text-amber-400">
                          {t.delta > 0 ? `+${formatNum(t.delta)}` : formatNum(t.delta)}
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 tabular-nums text-slate-500 dark:text-slate-400">
                      {formatStamp(t.lastSyncedAt)}
                    </td>

                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {t.schemaStatus === 'Missing Table' && (
                          <button
                            type="button"
                            onClick={() => void handleCopySql(t.name)}
                            title="Copy Setup SQL"
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                          >
                            <Copy className="h-3 w-3" />
                            SQL
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyKey === `refresh:${t.name}`}
                          onClick={() => void handleRefreshTable(t.name)}
                          title="Refresh HEAD count"
                          aria-label={`Refresh ${t.name}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600 disabled:opacity-40 dark:hover:bg-slate-800"
                        >
                          <RefreshCw
                            className={`h-3.5 w-3.5 ${busyKey === `refresh:${t.name}` ? 'animate-spin' : ''}`}
                          />
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `pull:${t.name}`}
                          onClick={() => void handlePullCache(t.name)}
                          title="Pull to App Cache"
                          aria-label={`Pull ${t.name} to cache`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-600 disabled:opacity-40 dark:hover:bg-slate-800"
                        >
                          <HardDriveDownload className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!data?.server1.configured || !data?.server2.configured}
                          onClick={() =>
                            setPendingConfirm({
                              kind: 'migrate-table',
                              slot: activeSlot,
                              targetSlot: standbySlot,
                              tableName: t.name,
                            })
                          }
                          title="Re-migrate Table"
                          aria-label={`Re-migrate ${t.name}`}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-30 dark:hover:bg-amber-950/40"
                        >
                          <Database className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredTables.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-slate-500">
                      No tables match the selected status filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <MigrationProgressModal
        open={migrationModalOpen}
        job={migrationJob}
        onClose={() => setMigrationModalOpen(false)}
      />
    </div>
  );
}
