import type {
  KnittingCondition,
  OtdState,
  PmcStatusCategory,
} from '../../../shared/knittingStatusEngine.ts';

export function formatKg(val: number): string {
  const n = Number.isFinite(val) ? val : 0;
  return n.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

export function formatKgInt(val: number): string {
  const n = Number.isFinite(val) ? val : 0;
  return Math.round(n).toLocaleString('en-US');
}

export function calcCompletionPct(production: number, greyQty: number): number {
  if (greyQty <= 0) return production > 0 ? 100 : 0;
  return Math.max(0, Math.min(100, Math.round((production / greyQty) * 100)));
}

export function ConditionBadge({
  condition,
  compact = false,
}: {
  condition: KnittingCondition;
  compact?: boolean;
}) {
  const styles: Record<KnittingCondition, string> = {
    Complete:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    Running:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
    Pending:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-semibold whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px] leading-tight' : 'px-2 py-0.5 text-[11px]'
      } ${styles[condition]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          condition === 'Complete'
            ? 'bg-emerald-500'
            : condition === 'Running'
            ? 'bg-blue-500'
            : 'bg-amber-500'
        }`}
      />
      {condition}
    </span>
  );
}

export function OtdBadge({
  state,
  label,
}: {
  state: OtdState;
  label?: string;
}) {
  const styles: Record<OtdState, string> = {
    Passed:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    Failed:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
    Pending:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-tight whitespace-nowrap ${styles[state]}`}
    >
      {label ? `${label}: ${state}` : state}
    </span>
  );
}

export function PmcStatusBadge({
  status,
  category,
}: {
  status: string;
  category: PmcStatusCategory;
}) {
  const styles: Record<PmcStatusCategory, string> = {
    complete:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
    cancel:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30',
    running:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30',
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${styles[category]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          category === 'complete'
            ? 'bg-emerald-500'
            : category === 'cancel'
            ? 'bg-rose-500'
            : 'bg-blue-500'
        }`}
      />
      {status || (category === 'complete' ? 'Complete' : category === 'cancel' ? 'Cancelled' : 'Running')}
    </span>
  );
}

export function formatShortTime(iso: string | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function matchesHighlight(cellValue: string | number | undefined, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q || cellValue === undefined || cellValue === null) return false;
  const s = String(cellValue).toLowerCase();
  return s !== '—' && s.includes(q);
}
