import { useEffect } from 'react';
import { Columns3, RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_LAYOUT_PREFS,
  YARN_ALLOC_L2_COLUMNS,
  type YarnAllocColId,
  type YarnAllocLayoutPrefs,
} from './yarnAllocColumns.ts';

export function YarnAllocationColumnDrawer({
  open,
  prefs,
  onChange,
  onClose,
}: {
  open: boolean;
  prefs: YarnAllocLayoutPrefs;
  onChange: (next: YarnAllocLayoutPrefs) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const hiddenSet = new Set(prefs.hiddenCols);

  const toggleCol = (id: YarnAllocColId) => {
    if (id === 'fabricShade') return;
    const next = new Set(prefs.hiddenCols);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ ...prefs, hiddenCols: Array.from(next) });
  };

  const setWidth = (id: YarnAllocColId, width: number) => {
    onChange({
      ...prefs,
      widths: { ...prefs.widths, [id]: Math.min(480, Math.max(64, Math.round(width))) },
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Customize Layer 2 columns"
    >
      <div
        className="flex h-full w-full max-w-sm flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Columns3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Layer 2 Columns
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Hide/show or resize detail columns (saved per user).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close column customizer"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-4 text-xs">
          {YARN_ALLOC_L2_COLUMNS.map((col) => {
            const visible = !hiddenSet.has(col.id);
            const widthVal = prefs.widths[col.id] ?? col.defaultWidth;
            return (
              <div
                key={col.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={visible}
                    disabled={col.locked}
                    onChange={() => toggleCol(col.id)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 disabled:opacity-50"
                  />
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {col.label}
                    {col.locked ? ' (Sticky)' : ''}
                  </span>
                </label>
                <div className="flex shrink-0 items-center gap-1">
                  <input
                    type="number"
                    min={col.minWidth}
                    max={480}
                    step={10}
                    value={widthVal}
                    onChange={(e) => setWidth(col.id, Number(e.target.value) || col.defaultWidth)}
                    aria-label={`${col.label} width in pixels`}
                    className="w-16 rounded border border-slate-200 bg-white px-1.5 py-0.5 text-right font-mono text-[11px] tabular-nums text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  />
                  <span className="text-[10px] text-slate-400">px</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/60">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_LAYOUT_PREFS, wrapText: prefs.wrapText })}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#0f2942] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#173b5e] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
