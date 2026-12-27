import { useEffect } from 'react';
import type { DashboardV2Payload, OtdSummaryPayload } from '../../shared/types.ts';
import { apiFetch, queryClient } from '../lib/api.ts';

const PREWARM_STALE_MS = 5 * 60 * 1000;
const INITIAL_DELAY_MS = 2500;

interface PrewarmTask {
  tabId: string;
  queryKey: readonly unknown[];
  run: () => Promise<unknown>;
}

function scheduleIdle(cb: () => void): () => void {
  const win = window as Window & {
    requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(cb, { timeout: 2000 });
    return () => win.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(cb, 300);
  return () => window.clearTimeout(id);
}

/**
 * Gentle, RAM-only background pre-warmer for lightweight summary endpoints.
 * Strictly scoped to tabs the user can access and skips heavy modules like
 * 21k-row Yarn Allocations to protect Supabase egress and UI responsiveness.
 */
export function useBackgroundPrewarm(
  enabled: boolean,
  canAccessTab: (tabId: string) => boolean
): void {
  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let cancelIdle: (() => void) | null = null;

    const tasks: PrewarmTask[] = [
      {
        tabId: 'dashboard',
        queryKey: ['dashboard-v2', 'overview', 'dateMode=default'],
        run: () =>
          apiFetch<DashboardV2Payload>('/api/dashboard/v2?dateMode=default', {
            useEtag: true,
          }),
      },
      {
        tabId: 'order_plans',
        queryKey: ['otd-summary', 'team_leader', ''],
        run: () =>
          apiFetch<OtdSummaryPayload>('/api/otd/summary?groupBy=team_leader', {
            useEtag: true,
          }),
      },
      {
        tabId: 'reports',
        queryKey: ['dashboard-v2', 'reports'],
        run: () => apiFetch<DashboardV2Payload>('/api/dashboard/v2', { useEtag: true }),
      },
      {
        tabId: 'settings',
        queryKey: ['settings'],
        run: () =>
          apiFetch<{ settings: Record<string, string>; logoUrl: string }>('/api/settings', {
            useEtag: true,
          }),
      },
    ];

    const runQueue = async () => {
      for (const task of tasks) {
        if (cancelled || document.hidden) return;
        if (!canAccessTab(task.tabId)) continue;
        if (queryClient.getQueryData(task.queryKey) !== undefined) continue;

        try {
          await queryClient.prefetchQuery({
            queryKey: task.queryKey,
            queryFn: task.run,
            staleTime: PREWARM_STALE_MS,
          });
        } catch {
          // Ignore background prefetch errors; active view will handle retries/errors.
        }

        // Small breathing room between sequential idle requests
        await new Promise((r) => window.setTimeout(r, 400));
      }
    };

    const startTimer = window.setTimeout(() => {
      if (cancelled || document.hidden) return;
      cancelIdle = scheduleIdle(() => {
        void runQueue();
      });
    }, INITIAL_DELAY_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      cancelIdle?.();
    };
  }, [enabled, canAccessTab]);
}
