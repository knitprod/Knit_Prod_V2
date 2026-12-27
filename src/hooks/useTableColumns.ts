import { useCallback, useEffect, useMemo, useState } from 'react';

export interface CustomizableColumnDef {
  id: string;
  label: string;
  defaultWidth: number;
  alwaysVisible?: boolean;
}

export interface FrozenColumnMeta {
  isFrozen: boolean;
  isLastFrozen: boolean;
  left: number;
}

const MIN_COL_WIDTH = 56;
const MAX_COL_WIDTH = 420;

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function sanitizeKeySegment(raw: string | null | undefined): string {
  return String(raw || 'anon')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Reusable per-user table column visibility, pixel width, and sticky-freeze hook.
 * Persists strictly harmless UI preferences scoped per userId in localStorage.
 */
export function useTableColumns<T extends CustomizableColumnDef>(
  tableId: string,
  columns: readonly T[],
  userId: string | null | undefined,
  defaultFreezeCount = 4
) {
  const safeUser = sanitizeKeySegment(userId);
  const safeTable = sanitizeKeySegment(tableId);
  const keyHidden = `ui_cols_${safeUser}_${safeTable}_hidden`;
  const keyWidths = `ui_cols_${safeUser}_${safeTable}_widths`;
  const keyFrozen = `ui_cols_${safeUser}_${safeTable}_is_frozen`;
  const keyFreezeCount = `ui_cols_${safeUser}_${safeTable}_freeze_count`;

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const [hiddenColumns, setHiddenColumns] = useState<string[]>(() => {
    const stored = readStorage<unknown>(keyHidden, []);
    return Array.isArray(stored) ? stored.filter((v): v is string => typeof v === 'string') : [];
  });

  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(() => {
    const stored = readStorage<unknown>(keyWidths, {});
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(stored as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        out[k] = Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, Math.round(v)));
      }
    }
    return out;
  });

  const [isFrozen, setIsFrozenState] = useState<boolean>(() => {
    const stored = readStorage<unknown>(keyFrozen, true);
    return typeof stored === 'boolean' ? stored : true;
  });

  const [freezeCount, setFreezeCountState] = useState<number>(() => {
    const stored = readStorage<unknown>(keyFreezeCount, defaultFreezeCount);
    if (typeof stored === 'number' && Number.isFinite(stored)) {
      return Math.max(0, Math.min(columns.length - 1, Math.round(stored)));
    }
    return defaultFreezeCount;
  });

  // Reload preferences whenever the signed-in userId changes
  useEffect(() => {
    const h = readStorage<unknown>(keyHidden, []);
    setHiddenColumns(Array.isArray(h) ? h.filter((v): v is string => typeof v === 'string') : []);

    const w = readStorage<unknown>(keyWidths, {});
    const cleanW: Record<string, number> = {};
    if (w && typeof w === 'object' && !Array.isArray(w)) {
      for (const [k, v] of Object.entries(w as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          cleanW[k] = Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, Math.round(v)));
        }
      }
    }
    setColumnWidths(cleanW);

    const f = readStorage<unknown>(keyFrozen, true);
    setIsFrozenState(typeof f === 'boolean' ? f : true);

    const fc = readStorage<unknown>(keyFreezeCount, defaultFreezeCount);
    setFreezeCountState(
      typeof fc === 'number' && Number.isFinite(fc)
        ? Math.max(0, Math.min(columns.length - 1, Math.round(fc)))
        : defaultFreezeCount
    );
  }, [keyHidden, keyWidths, keyFrozen, keyFreezeCount, defaultFreezeCount, columns.length]);

  const setIsFrozen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setIsFrozenState((prev) => {
        const val = typeof next === 'function' ? next(prev) : next;
        writeStorage(keyFrozen, val);
        return val;
      });
    },
    [keyFrozen]
  );

  const setFreezeCount = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(Math.max(0, columns.length - 1), Math.round(next)));
      setFreezeCountState(clamped);
      writeStorage(keyFreezeCount, clamped);
    },
    [keyFreezeCount, columns.length]
  );

  const toggleColumn = useCallback(
    (colId: string) => {
      const col = columns.find((c) => c.id === colId);
      if (!col || col.alwaysVisible) return;
      setHiddenColumns((prev) => {
        const next = prev.includes(colId) ? prev.filter((id) => id !== colId) : [...prev, colId];
        writeStorage(keyHidden, next);
        return next;
      });
    },
    [columns, keyHidden]
  );

  const showAllColumns = useCallback(() => {
    setHiddenColumns([]);
    writeStorage(keyHidden, []);
  }, [keyHidden]);

  const setColumnWidth = useCallback(
    (colId: string, widthPx: number) => {
      if (!Number.isFinite(widthPx)) return;
      const clamped = Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, Math.round(widthPx)));
      setColumnWidths((prev) => {
        const next = { ...prev, [colId]: clamped };
        writeStorage(keyWidths, next);
        return next;
      });
    },
    [keyWidths]
  );

  const resetColumns = useCallback(() => {
    setHiddenColumns([]);
    setColumnWidths({});
    setIsFrozenState(true);
    setFreezeCountState(defaultFreezeCount);
    writeStorage(keyHidden, []);
    writeStorage(keyWidths, {});
    writeStorage(keyFrozen, true);
    writeStorage(keyFreezeCount, defaultFreezeCount);
  }, [keyHidden, keyWidths, keyFrozen, keyFreezeCount, defaultFreezeCount]);

  const hiddenSet = useMemo(() => new Set(hiddenColumns), [hiddenColumns]);

  const visibleColumns = useMemo(
    () => columns.filter((c) => c.alwaysVisible || !hiddenSet.has(c.id)),
    [columns, hiddenSet]
  );

  const getColumnWidth = useCallback(
    (col: CustomizableColumnDef): number => columnWidths[col.id] ?? col.defaultWidth,
    [columnWidths]
  );

  const effectiveIsFrozen = isFrozen && !isMobile;

  // Dynamic cumulative left offsets computed across ONLY visible frozen columns
  const frozenMetaMap = useMemo(() => {
    const map = new Map<string, FrozenColumnMeta>();
    if (!effectiveIsFrozen || freezeCount <= 0) {
      return map;
    }
    const frozenSlice = visibleColumns.filter((c) => !c.alwaysVisible).slice(0, freezeCount);
    let offset = 0;
    frozenSlice.forEach((col, idx) => {
      map.set(col.id, {
        isFrozen: true,
        isLastFrozen: idx === frozenSlice.length - 1,
        left: offset,
      });
      offset += columnWidths[col.id] ?? col.defaultWidth;
    });
    return map;
  }, [effectiveIsFrozen, freezeCount, visibleColumns, columnWidths]);

  const getFrozenMeta = useCallback(
    (colId: string): FrozenColumnMeta =>
      frozenMetaMap.get(colId) ?? { isFrozen: false, isLastFrozen: false, left: 0 },
    [frozenMetaMap]
  );

  const totalWidth = useMemo(
    () => visibleColumns.reduce((sum, c) => sum + (columnWidths[c.id] ?? c.defaultWidth), 0),
    [visibleColumns, columnWidths]
  );

  return {
    isFrozen,
    setIsFrozen,
    effectiveIsFrozen,
    freezeCount,
    setFreezeCount,
    hiddenColumns,
    hiddenSet,
    toggleColumn,
    showAllColumns,
    columnWidths,
    setColumnWidth,
    getColumnWidth,
    resetColumns,
    visibleColumns,
    getFrozenMeta,
    totalWidth,
    isMobile,
  };
}
