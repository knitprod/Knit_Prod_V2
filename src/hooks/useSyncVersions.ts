import { useCallback, useEffect, useRef, useState } from 'react';
import type { SyncVersionsPayload } from '../../shared/types.ts';
import { apiFetch, clearEtagCache, emitSyncEvent, queryClient } from '../lib/api.ts';

const SYNC_COOLDOWN_SEC = 12;

export type SyncFeedbackState = 'idle' | 'synced' | 'error';

function invalidateForTable(table: string): void {
  void queryClient.invalidateQueries({ queryKey: ['table', table] });

  if (table === 'production_ledger') {
    void queryClient.invalidateQueries({ queryKey: ['dashboard-v2'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    void queryClient.invalidateQueries({ queryKey: ['production-ledger'] });
    void queryClient.invalidateQueries({ queryKey: ['kpis'] });
  }

  if (table === 'knitting_orders') {
    void queryClient.invalidateQueries({ queryKey: ['dashboard-v2'] });
    void queryClient.invalidateQueries({ queryKey: ['otd-summary'] });
    void queryClient.invalidateQueries({ queryKey: ['orders-status'] });
    void queryClient.invalidateQueries({ queryKey: ['knitting-running'] });
    void queryClient.invalidateQueries({ queryKey: ['knitting-pmc'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['yarn-allocations'] });
    void queryClient.invalidateQueries({ queryKey: ['kpis'] });
  }

  if (table === 'textile_close_pmc') {
    void queryClient.invalidateQueries({ queryKey: ['dashboard-v2'] });
    void queryClient.invalidateQueries({ queryKey: ['orders-status'] });
    void queryClient.invalidateQueries({ queryKey: ['knitting-running'] });
    void queryClient.invalidateQueries({ queryKey: ['knitting-pmc'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['yarn-allocations'] });
  }

  if (table === 'plan_order_followup') {
    void queryClient.invalidateQueries({ queryKey: ['dashboard-v2'] });
    void queryClient.invalidateQueries({ queryKey: ['otd-summary'] });
    void queryClient.invalidateQueries({ queryKey: ['orders-status'] });
  }

  if (table === 'grey_stock_summary' || table === 'grey_yarn_stock') {
    void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard-v2'] });
    void queryClient.invalidateQueries({ queryKey: ['kpis'] });
  }

  if (table === 'yarn_allocations') {
    void queryClient.invalidateQueries({ queryKey: ['yarn-allocations'] });
    void queryClient.invalidateQueries({ queryKey: ['kpis'] });
  }

  if (table === 'factory_units') {
    void queryClient.invalidateQueries({ queryKey: ['admin-hub'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard-v2'] });
    void queryClient.invalidateQueries({ queryKey: ['otd-summary'] });
  }

  if (table === 'buyers' || table === 'users') {
    void queryClient.invalidateQueries({ queryKey: ['admin-hub'] });
  }
}

/**
 * Lightweight RAM-only delta sync poller + manual Sync All controller.
 * Automatically pauses polling when the browser tab is hidden to cut Supabase egress.
 */
export function useSyncVersions(enabled: boolean) {
  const prevVersionsRef = useRef<Record<string, string> | null>(null);
  const cooldownUntilRef = useRef<number>(0);
  const syncingRef = useRef<boolean>(false);

  const [isSyncing, setIsSyncing] = useState(false);
  const [cooldownLeftSec, setCooldownLeftSec] = useState(0);
  const [syncFeedback, setSyncFeedback] = useState<SyncFeedbackState>('idle');

  // Reset refs/state on logout
  useEffect(() => {
    if (!enabled) {
      prevVersionsRef.current = null;
      cooldownUntilRef.current = 0;
      syncingRef.current = false;
      setIsSyncing(false);
      setCooldownLeftSec(0);
      setSyncFeedback('idle');
    }
  }, [enabled]);

  // Countdown tick for manual Sync All cooldown
  useEffect(() => {
    if (cooldownLeftSec <= 0) return;
    const id = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((cooldownUntilRef.current - Date.now()) / 1000));
      setCooldownLeftSec(left);
    }, 500);
    return () => window.clearInterval(id);
  }, [cooldownLeftSec]);

  // Clear transient "Synced" / "Error" indicator after 2.5s
  useEffect(() => {
    if (syncFeedback === 'idle') return;
    const id = window.setTimeout(() => setSyncFeedback('idle'), 2500);
    return () => window.clearTimeout(id);
  }, [syncFeedback]);

  // Background ETag-checked version poll (pauses when tab is hidden)
  useEffect(() => {
    if (!enabled) return;

    let timer: number | undefined;
    let cancelled = false;

    const poll = async () => {
      if (cancelled || document.hidden) return;
      try {
        const res = await apiFetch<SyncVersionsPayload>('/api/sync/versions', {
          useEtag: true,
        });
        const prev = prevVersionsRef.current;
        if (prev) {
          const changedTables: string[] = [];
          for (const [table, ver] of Object.entries(res.versions)) {
            if (prev[table] && prev[table] !== ver) {
              changedTables.push(table);
              invalidateForTable(table);
            }
          }
          if (changedTables.length > 0) {
            emitSyncEvent({ tables: changedTables });
          }
        }
        prevVersionsRef.current = res.versions;
      } catch {
        // Ignore transient sync poll errors
      }
    };

    const startInterval = () => {
      if (timer) window.clearInterval(timer);
      timer = window.setInterval(() => void poll(), 25000);
    };

    const onVisibilityChange = () => {
      if (!document.hidden) {
        void poll();
      }
    };

    void poll();
    startInterval();
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled]);

  // Manual Sync All with cooldown protection
  const syncAll = useCallback(async () => {
    if (!enabled || syncingRef.current) return false;
    if (Date.now() < cooldownUntilRef.current) return false;

    syncingRef.current = true;
    setIsSyncing(true);
    setSyncFeedback('idle');

    try {
      const res = await apiFetch<SyncVersionsPayload>('/api/sync/versions', {
        useEtag: false,
      });
      prevVersionsRef.current = res.versions;

      // Clear ETag cache so forced refreshes actually fetch live server data
      // without wiping rendered RAM queries (no blank skeleton flash).
      clearEtagCache();

      // Refetch active queries immediately and mark inactive cached tabs stale
      await queryClient.invalidateQueries();

      // Notify non-Query views (Production Ledger, Knitting Status, Inventory)
      emitSyncEvent({ force: true });

      cooldownUntilRef.current = Date.now() + SYNC_COOLDOWN_SEC * 1000;
      setCooldownLeftSec(SYNC_COOLDOWN_SEC);
      setSyncFeedback('synced');
      return true;
    } catch {
      cooldownUntilRef.current = Date.now() + 4 * 1000;
      setCooldownLeftSec(4);
      setSyncFeedback('error');
      return false;
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [enabled]);

  return {
    syncAll,
    isSyncing,
    cooldownLeftSec,
    syncFeedback,
  };
}
