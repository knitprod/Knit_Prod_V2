import { useEffect, useRef } from 'react';
import type { SyncVersionsPayload } from '../../shared/types.ts';
import { apiFetch, queryClient } from '../lib/api.ts';

/**
 * Lightweight delta sync poller.
 * Automatically pauses when the browser tab is hidden to eliminate wasted egress.
 */
export function useSyncVersions(enabled: boolean): void {
  const prevVersionsRef = useRef<Record<string, string> | null>(null);

  useEffect(() => {
    if (!enabled) {
      prevVersionsRef.current = null;
      return;
    }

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
          let kpisDirty = false;
          for (const [table, ver] of Object.entries(res.versions)) {
            if (prev[table] && prev[table] !== ver) {
              void queryClient.invalidateQueries({ queryKey: ['table', table] });
              if (
                table === 'production_ledger' ||
                table === 'knitting_orders' ||
                table === 'yarn_allocations' ||
                table === 'grey_stock_summary' ||
                table === 'grey_yarn_stock'
              ) {
                kpisDirty = true;
              }
              if (
                table === 'grey_stock_summary' ||
                table === 'grey_yarn_stock' ||
                table === 'knitting_orders' ||
                table === 'textile_close_pmc'
              ) {
                void queryClient.invalidateQueries({ queryKey: ['inventory'] });
              }
              if (
                table === 'yarn_allocations' ||
                table === 'knitting_orders' ||
                table === 'textile_close_pmc'
              ) {
                void queryClient.invalidateQueries({ queryKey: ['yarn-allocations'] });
              }
              if (
                table === 'factory_units' ||
                table === 'buyers' ||
                table === 'users'
              ) {
                void queryClient.invalidateQueries({ queryKey: ['admin-hub'] });
              }
            }
          }
          if (kpisDirty) {
            void queryClient.invalidateQueries({ queryKey: ['kpis'] });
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
}
