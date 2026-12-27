import { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  MinusCircle,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';
import type { MigrationPhase, MigrationV2Job } from '../../../shared/dbStatusEngine.ts';

const PHASES: Array<{ id: MigrationPhase; label: string }> = [
  { id: 'preflight', label: 'Preflight' },
  { id: 'clear', label: 'Clear Target' },
  { id: 'copy', label: 'Copy Rows' },
  { id: 'finalize', label: 'Finalize' },
];

function getPhaseIndex(phase: MigrationPhase): number {
  if (phase === 'completed') return 4;
  const idx = PHASES.findIndex((p) => p.id === phase);
  return idx >= 0 ? idx : 0;
}

export function MigrationProgressModal({
  open,
  job,
  onClose,
}: {
  open: boolean;
  job: MigrationV2Job | null;
  onClose: () => void;
}) {
  const isRunning = Boolean(
    job && ['preflight', 'clear', 'copy', 'finalize'].includes(job.phase)
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRunning) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isRunning, onClose]);

  if (!open || !job) return null;

  const phaseIdx = getPhaseIndex(job.phase);
  const doneCount = job.tables.filter(
    (t) => t.state === 'Complete' || t.state === 'Skipped (Optional)'
  ).length;
  const totalCount = job.tables.length;
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Migration Progress"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRunning) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="shrink-0 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {job.onlyTable
                    ? `Re-Migrating public.${job.onlyTable}`
                    : 'Transfer & Replace Migration'}
                </h3>
                <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {job.source === 'server1' ? 'Server 1' : 'Server 2'}
                  <ArrowRight className="h-3 w-3" />
                  {job.target === 'server1' ? 'Server 1' : 'Server 2'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Active/Paused routing states will never switch automatically on completion or failure.
              </p>
            </div>
            {!isRunning && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* 4-Phase Stepper */}
          <div className="mt-4 grid grid-cols-4 gap-2">
            {PHASES.map((p, idx) => {
              const completed = phaseIdx > idx || job.phase === 'completed';
              const active = job.phase === p.id;
              const failedHere = job.phase === 'failed' && active;
              return (
                <div
                  key={p.id}
                  className={`rounded-lg border px-2.5 py-2 text-center text-[11px] font-semibold transition-colors ${
                    failedHere
                      ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                      : completed
                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300'
                      : active
                      ? 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300'
                      : 'border-slate-200 bg-slate-50/60 text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400'
                  }`}
                >
                  {idx + 1}. {p.label}
                </div>
              );
            })}
          </div>

          {/* Overall Bar */}
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400">
              <span className="tabular-nums font-medium">
                {doneCount} / {totalCount} tables finished · {job.rowsCopiedTotal.toLocaleString('en-US')} rows copied
              </span>
              <span className="tabular-nums font-semibold">{pct}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  job.phase === 'failed'
                    ? 'bg-rose-500'
                    : job.phase === 'completed'
                    ? 'bg-emerald-500'
                    : 'bg-blue-600'
                }`}
                style={{ width: `${Math.max(job.phase === 'completed' ? 100 : 4, pct)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Status Banner (Error / Success) */}
        {job.phase === 'failed' && job.error && (
          <div
            role="alert"
            className="mx-5 mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <div className="font-semibold">
                Migration stopped safely
                {job.failingTable ? ` on public.${job.failingTable}` : ''}
              </div>
              <div className="mt-0.5">{job.error}</div>
              <div className="mt-1 text-[11px] opacity-80">
                Active and Paused routing states were preserved without changes.
              </div>
            </div>
          </div>
        )}

        {job.phase === 'completed' && (
          <div className="mx-5 mt-4 flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Transfer & Replace completed and verified ({job.rowsCopiedTotal.toLocaleString('en-US')} rows matched). Server routing remains unchanged until you manually switch.
            </span>
          </div>
        )}

        {/* Ordered 13-Table List */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className="w-10 px-3 py-2">#</th>
                  <th className="px-3 py-2">Table</th>
                  <th className="px-3 py-2">State</th>
                  <th className="px-3 py-2 text-right">Rows</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {job.tables.map((t) => {
                  const isActiveRow = t.state === 'Clearing Target' || t.state === 'Copying';
                  return (
                    <tr
                      key={t.name}
                      className={
                        t.state === 'Error'
                          ? 'bg-rose-50/50 dark:bg-rose-950/20'
                          : isActiveRow
                          ? 'bg-blue-50/40 dark:bg-blue-950/20'
                          : ''
                      }
                    >
                      <td className="px-3 py-2 tabular-nums text-slate-400">{t.order}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {t.label}
                          {!t.required && (
                            <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                              Optional
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">public.{t.name}</div>
                        {t.error && (
                          <div className="mt-0.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            {t.error}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          {t.state === 'Complete' && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          )}
                          {t.state === 'Error' && (
                            <XCircle className="h-3.5 w-3.5 text-rose-600" />
                          )}
                          {t.state === 'Skipped (Optional)' && (
                            <MinusCircle className="h-3.5 w-3.5 text-slate-400" />
                          )}
                          {isActiveRow && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                          )}
                          {t.state === 'Waiting' && (
                            <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-slate-600" />
                          )}
                          <span
                            className={
                              t.state === 'Complete'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : t.state === 'Error'
                                ? 'text-rose-700 dark:text-rose-400'
                                : isActiveRow
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-slate-600 dark:text-slate-400'
                            }
                          >
                            {t.state === 'Copying'
                              ? `Copying (${t.copiedRows.toLocaleString('en-US')} / ${(t.sourceRows ?? 0).toLocaleString('en-US')} rows)`
                              : t.state}
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {t.state === 'Complete'
                          ? `${(t.verifiedTargetRows ?? t.copiedRows).toLocaleString('en-US')}`
                          : t.sourceRows !== null
                          ? `${t.copiedRows.toLocaleString('en-US')} / ${t.sourceRows.toLocaleString('en-US')}`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            {isRunning && <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />}
            <span>
              {isRunning
                ? 'Migration running on server — keep this window open to monitor progress.'
                : 'Closed safely with zero automatic server switching.'}
            </span>
          </div>
          <button
            type="button"
            disabled={isRunning}
            onClick={onClose}
            className="h-9 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            {isRunning ? 'Running...' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
