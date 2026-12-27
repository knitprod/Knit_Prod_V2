import { useEffect, useRef, useState } from 'react';
import { Columns3, Eye, EyeOff, Lock, Minus, Plus, RotateCcw, Unlock, X } from 'lucide-react';
import type { CustomizableColumnDef } from '../../hooks/useTableColumns.ts';

interface TableColumnCustomizerProps {
  columns: readonly CustomizableColumnDef[];
  hiddenSet: Set<string>;
  columnWidths: Record<string, number>;
  isFrozen: boolean;
  effectiveIsFrozen: boolean;
  freezeCount: number;
  isMobile: boolean;
  onToggleFrozen: () => void;
  onFreezeCountChange: (count: number) => void;
  onToggleColumn: (colId: string) => void;
  onWidthChange: (colId: string, widthPx: number) => void;
  onShowAll: () => void;
  onReset: () => void;
}

export function TableColumnCustomizer({
  columns,
  hiddenSet,
  columnWidths,
  isFrozen,
  effectiveIsFrozen,
  freezeCount,
  isMobile,
  onToggleFrozen,
  onFreezeCountChange,
  onToggleColumn,
  onWidthChange,
  onShowAll,
  onReset,
}: TableColumnCustomizerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, [open]);

  const hiddenCount = hiddenSet.size;
  const maxFreeze = Math.max(0, columns.filter((c) => !c.alwaysVisible).length - 1);
  const filteredCols = search.trim()
    ? columns.filter((c) => c.label.toLowerCase().includes(search.trim().toLowerCase()))
    : columns;

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <Columns3 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
        <span>Columns</span>
        {hiddenCount > 0 && (
          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
            -{hiddenCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-20 z-50 flex max-h-[80vh] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:absolute sm:inset-x-auto sm:right-0 sm:top-10 sm:w-[360px]">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-700">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Columns &amp; Freeze
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Saved per user · {columns.length - hiddenCount}/{columns.length} visible
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Close column customizer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Freeze Controls */}
          <div className="border-b border-slate-200 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/40">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onToggleFrozen}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                  isFrozen
                    ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {isFrozen ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                {isFrozen ? 'Frozen ON' : 'Freeze OFF'}
              </button>

              <div className="flex items-center gap-1">
                <span className="mr-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Cols
                </span>
                <button
                  type="button"
                  disabled={!isFrozen || freezeCount <= 0}
                  onClick={() => onFreezeCountChange(freezeCount - 1)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  aria-label="Decrease frozen columns"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-7 text-center font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {freezeCount}
                </span>
                <button
                  type="button"
                  disabled={!isFrozen || freezeCount >= maxFreeze}
                  onClick={() => onFreezeCountChange(freezeCount + 1)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  aria-label="Increase frozen columns"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {isMobile && isFrozen && !effectiveIsFrozen && (
              <p className="mt-1.5 text-[11px] text-amber-600 dark:text-amber-400">
                Sticky freeze auto-disabled on narrow mobile screens for readability.
              </p>
            )}
          </div>

          {/* Search */}
          <div className="border-b border-slate-200 px-3.5 py-2 dark:border-slate-700">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter columns..."
              className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {/* Column List */}
          <div className="flex-1 overflow-y-auto px-2 py-1.5">
            {filteredCols.map((col) => {
              const isHidden = !col.alwaysVisible && hiddenSet.has(col.id);
              const widthVal = columnWidths[col.id] ?? col.defaultWidth;
              return (
                <div
                  key={col.id}
                  className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                >
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={!isHidden}
                      disabled={Boolean(col.alwaysVisible)}
                      onChange={() => onToggleColumn(col.id)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 accent-blue-600 disabled:opacity-50"
                    />
                    <span
                      className={`truncate text-xs ${
                        isHidden
                          ? 'text-slate-400 line-through dark:text-slate-500'
                          : 'font-medium text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {col.label}
                    </span>
                    {col.alwaysVisible && (
                      <span className="shrink-0 text-[10px] font-medium text-slate-400">
                        Pinned
                      </span>
                    )}
                  </label>
                  <div className="flex shrink-0 items-center gap-1">
                    {isHidden ? (
                      <EyeOff className="h-3 w-3 text-slate-400" />
                    ) : (
                      <Eye className="h-3 w-3 text-emerald-500" />
                    )}
                    <input
                      type="number"
                      min={56}
                      max={420}
                      step={5}
                      value={widthVal}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n) && n >= 56 && n <= 420) {
                          onWidthChange(col.id, n);
                        }
                      }}
                      className="h-6 w-14 rounded border border-slate-200 bg-white px-1 text-right font-mono text-[11px] tabular-nums text-slate-700 outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      aria-label={`Width for ${col.label} in pixels`}
                    />
                    <span className="text-[10px] text-slate-400">px</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-700 dark:bg-slate-800/40">
            <button
              type="button"
              onClick={onShowAll}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
            >
              <Eye className="h-3.5 w-3.5" />
              Show All
            </button>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Columns
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
