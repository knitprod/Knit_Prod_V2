import type { RefObject } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { SnipButton } from '../../components/ui/SnipButton.tsx';

export type FilterPreset = 'default' | '7d' | 'all' | 'range';

export interface DashboardFilterState {
  preset: FilterPreset;
  singleDate: string;
  dateFrom: string;
  dateTo: string;
  month: string;
  year: string;
  unit: string;
  buyer: string;
}

function isoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function DashboardFilterBar({
  filters,
  onChange,
  onReset,
  onRefresh,
  isFetching,
  unitOptions,
  buyerOptions,
  latestDate,
  effectiveDays,
  captureRef,
  filename,
  lockUnit,
}: {
  filters: DashboardFilterState;
  onChange: (next: DashboardFilterState) => void;
  onReset: () => void;
  onRefresh: () => void;
  isFetching: boolean;
  unitOptions: string[];
  buyerOptions: string[];
  monthOptions?: string[];
  yearOptions?: string[];
  latestDate?: string | null;
  effectiveDays?: number;
  captureRef: RefObject<HTMLElement | null>;
  filename: string;
  lockUnit?: boolean;
}) {
  const applyPreset = (preset: 'default' | '7d' | 'all') => {
    if (preset === 'default') {
      onChange({
        ...filters,
        preset: 'default',
        singleDate: '',
        dateFrom: '',
        dateTo: '',
        month: '',
        year: '',
      });
    } else if (preset === 'all') {
      onChange({
        ...filters,
        preset: 'all',
        singleDate: '',
        dateFrom: '',
        dateTo: '',
        month: '',
        year: '',
      });
    } else {
      const anchor = latestDate || isoDate(0);
      const startDt = new Date(`${anchor}T00:00:00Z`);
      startDt.setUTCDate(startDt.getUTCDate() - 6);
      onChange({
        ...filters,
        preset: '7d',
        singleDate: '',
        dateFrom: startDt.toISOString().slice(0, 10),
        dateTo: anchor,
        month: '',
        year: '',
      });
    }
  };

  const specificUnits = unitOptions.filter(
    (u) => !['ALL', 'IN-HOUSE', 'SUB-CONTACT'].includes(u.toUpperCase())
  );

  const displayedFrom =
    filters.preset === 'default' ? latestDate || '' : filters.dateFrom;
  const displayedTo =
    filters.preset === 'default' ? latestDate || '' : filters.dateTo;

  const handleDateChange = (field: 'dateFrom' | 'dateTo', value: string) => {
    const nextFrom = field === 'dateFrom' ? value : displayedFrom;
    const nextTo = field === 'dateTo' ? value : displayedTo;
    if (!nextFrom && !nextTo) {
      applyPreset('all');
      return;
    }
    onChange({
      ...filters,
      preset: 'range',
      singleDate: '',
      dateFrom: nextFrom,
      dateTo: nextTo,
      month: '',
      year: '',
    });
  };

  return (
    <div className="sticky top-14 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2.5 bg-white/95 dark:bg-[#0b111d]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.06)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.35)] no-print">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Quick Presets: Latest / 7D / All */}
          <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            {(
              [
                ['default', 'Latest'],
                ['7d', '7D'],
                ['all', 'All'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  filters.preset === key
                    ? 'bg-blue-900 text-white dark:bg-blue-600'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Always-visible Date Range Filter */}
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              aria-label="Date from"
              value={displayedFrom}
              onChange={(e) => handleDateChange('dateFrom', e.target.value)}
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-200"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              aria-label="Date to"
              value={displayedTo}
              onChange={(e) => handleDateChange('dateTo', e.target.value)}
              className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-200"
            />
          </div>

          {/* Unit Scope Selector */}
          <select
            aria-label="Filter unit"
            disabled={lockUnit}
            value={filters.unit}
            onChange={(e) => onChange({ ...filters, unit: e.target.value })}
            className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200 disabled:opacity-60"
          >
            <option value="">All Units</option>
            <option value="In-House">In-House Only</option>
            <option value="Sub-Contact">Sub-Contact Only</option>
            {specificUnits.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter buyer"
            value={filters.buyer}
            onChange={(e) => onChange({ ...filters, buyer: e.target.value })}
            className="hidden sm:block max-w-[150px] rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="">All Buyers</option>
            {buyerOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          {typeof effectiveDays === 'number' && effectiveDays > 0 && (
            <span className="hidden xl:inline-flex items-center rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-[10.5px] font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
              {effectiveDays} {effectiveDays === 1 ? 'Day' : 'Days'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isFetching}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <SnipButton targetRef={captureRef} filename={filename} label="Executive Snip" />
        </div>
      </div>
    </div>
  );
}
