import { useMemo, useRef, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnSizingState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { ModuleColumnMeta } from '../../../shared/constants.ts';
import { formatKg } from '../../../shared/constants.ts';

interface DataTableProps {
  tableKey: string;
  columnsMeta: ModuleColumnMeta[];
  rows: Record<string, unknown>[];
  total: number;
  page: number;
  pageSize: number;
  sortBy?: string;
  sortDir: 'asc' | 'desc';
  onSort: (col: string) => void;
  onPageChange: (page: number) => void;
  onRowClick?: (row: Record<string, unknown>) => void;
  savedWidths?: Record<string, number>;
  onWidthsChange?: (widths: Record<string, number>) => void;
}

const ROW_HEIGHT = 40;

export function DataTable({
  tableKey,
  columnsMeta,
  rows,
  total,
  page,
  pageSize,
  sortBy,
  sortDir,
  onSort,
  onPageChange,
  onRowClick,
  savedWidths,
  onWidthsChange,
}: DataTableProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>(savedWidths ?? {});

  const columns = useMemo<ColumnDef<Record<string, unknown>>[]>(() => {
    return columnsMeta.map((col) => ({
      id: col.key,
      accessorFn: (row) => row[col.key],
      size: savedWidths?.[col.key] ?? col.width ?? 130,
      minSize: 72,
      maxSize: 420,
      header: () => col.label,
      cell: (info) => {
        const val = info.getValue();
        if (val === null || val === undefined || val === '') {
          return <span className="text-slate-400 dark:text-slate-600">—</span>;
        }
        if (typeof val === 'boolean') {
          return (
            <span className={val ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500'}>
              {val ? 'Active' : 'Inactive'}
            </span>
          );
        }
        if (col.numeric) {
          const num = Number(val);
          return (
            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {Number.isFinite(num) ? formatKg(num) : String(val)}
            </span>
          );
        }
        if (col.key === 'created_at' || col.key === 'updated_at') {
          const str = String(val);
          return (
            <span className="font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400">
              {str.replace('T', ' ').slice(0, 16)}
            </span>
          );
        }
        return <span className="truncate text-slate-800 dark:text-slate-200">{String(val)}</span>;
      },
    }));
  }, [columnsMeta, savedWidths]);

  const table = useReactTable({
    data: rows,
    columns,
    state: { columnSizing },
    columnResizeMode: 'onChange',
    onColumnSizingChange: (updater) => {
      setColumnSizing((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        onWidthsChange?.(next);
        return next;
      });
    },
    getCoreRowModel: getCoreRowModel(),
  });

  const tableRows = table.getRowModel().rows;
  const virtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 14,
  });

  const virtualItems = virtualizer.getVirtualItems();
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const totalWidth = table.getTotalSize();

  return (
    <div
      key={tableKey}
      className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      <div
        ref={scrollRef}
        className="overflow-auto max-h-[560px] focus:outline-none"
        tabIndex={0}
        aria-label="Data grid"
      >
        <div style={{ minWidth: `${Math.max(totalWidth, 720)}px` }}>
          {/* Sticky Header */}
          {table.getHeaderGroups().map((headerGroup) => (
            <div
              key={headerGroup.id}
              role="row"
              className="sticky top-0 z-10 flex items-center border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/90 text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              {headerGroup.headers.map((header) => {
                const meta = columnsMeta.find((c) => c.key === header.id);
                const isSorted = sortBy === header.id;
                return (
                  <div
                    key={header.id}
                    role="columnheader"
                    style={{ width: header.getSize() }}
                    className="relative flex shrink-0 items-center h-10 px-3 select-none"
                  >
                    <button
                      type="button"
                      onClick={() => onSort(header.id)}
                      className={`flex w-full items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap ${
                        meta?.align === 'right' ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <span className="truncate">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </span>
                      {isSorted ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="h-3 w-3 shrink-0" />
                        ) : (
                          <ArrowDown className="h-3 w-3 shrink-0" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 shrink-0 opacity-40" />
                      )}
                    </button>
                    <div
                      onMouseDown={header.getResizeHandler()}
                      onTouchStart={header.getResizeHandler()}
                      className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-blue-600/50 transition-colors"
                      aria-hidden="true"
                    />
                  </div>
                );
              })}
            </div>
          ))}

          {/* Virtualized Rows */}
          <div
            role="rowgroup"
            style={{
              height: `${virtualizer.getTotalSize()}px`,
              position: 'relative',
            }}
          >
            {virtualItems.map((vRow) => {
              const row = tableRows[vRow.index];
              return (
                <div
                  key={row.id}
                  role="row"
                  tabIndex={0}
                  onClick={() => onRowClick?.(row.original)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onRowClick?.(row.original);
                    }
                  }}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: `${ROW_HEIGHT}px`,
                    transform: `translateY(${vRow.start}px)`,
                  }}
                  className="flex items-center border-b border-slate-100 dark:border-slate-800/70 text-[13px] hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer focus-visible:outline-none focus-visible:bg-blue-50/70 dark:focus-visible:bg-blue-950/35 transition-colors"
                >
                  {row.getVisibleCells().map((cell) => {
                    const meta = columnsMeta.find((c) => c.key === cell.column.id);
                    return (
                      <div
                        key={cell.id}
                        role="cell"
                        style={{ width: cell.column.getSize() }}
                        className={`flex shrink-0 items-center px-3 overflow-hidden ${
                          meta?.align === 'right' ? 'justify-end text-right' : 'justify-start'
                        }`}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
        <span className="tabular-nums">
          {total === 0
            ? '0 records'
            : `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total.toLocaleString('en-US')}`}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <span className="tabular-nums px-1">
            Page {page} / {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
