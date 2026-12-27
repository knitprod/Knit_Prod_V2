import { useEffect } from 'react';
import type {
  GreyFabricPayload,
  GreyYarnPayload,
} from '../../shared/inventoryEngine.ts';
import type {
  PmcPayload,
  RunningOrdersPayload,
} from '../../shared/knittingStatusEngine.ts';
import type { ProductionLedgerListResponse } from '../../shared/productionLedgerSchema.ts';
import type { DashboardV2Payload, OtdSummaryPayload } from '../../shared/types.ts';
import { apiFetch, DEFAULT_STALE_MS, queryClient } from '../lib/api.ts';

const INITIAL_DELAY_MS = 1000;
const STEP_GAP_MS = 180;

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
    const id = win.requestIdleCallback(cb, { timeout: 1500 });
    return () => win.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(cb, 200);
  return () => window.clearTimeout(id);
}

/**
 * Gentle, RAM-only background pre-warmer for core daily modules.
 * Strictly scoped to tabs the user can access and skips heavy 21k-row
 * Yarn Allocations to protect Supabase egress and UI responsiveness.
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
        tabId: 'production_ledger',
        queryKey: ['production-ledger', 'page=1&pageSize=200'],
        run: () =>
          apiFetch<ProductionLedgerListResponse>('/api/production-ledger?page=1&pageSize=200', {
            useEtag: true,
          }),
      },
      {
        tabId: 'knitting_orders',
        queryKey: ['knitting-running', 'page=1&pageSize=25'],
        run: () =>
          apiFetch<RunningOrdersPayload>('/api/knitting-status/running-orders?page=1&pageSize=25', {
            useEtag: true,
          }),
      },
      {
        tabId: 'textile_close_pmc',
        queryKey: ['knitting-pmc', 'page=1&pageSize=25'],
        run: () =>
          apiFetch<PmcPayload>('/api/knitting-status/pmc?page=1&pageSize=25', {
            useEtag: true,
          }),
      },
      {
        tabId: 'grey_stock_summary',
        queryKey: ['inventory', 'fabric', 'sortField=stock&sortDir=desc&page=1&pageSize=50'],
        run: () =>
          apiFetch<GreyFabricPayload>(
            '/api/inventory/grey-fabric?sortField=stock&sortDir=desc&page=1&pageSize=50',
            { useEtag: true }
          ),
      },
      {
        tabId: 'grey_yarn_stock',
        queryKey: ['inventory', 'yarn', 'sortField=stock&sortDir=desc&page=1&pageSize=50'],
        run: () =>
          apiFetch<GreyYarnPayload>(
            '/api/inventory/grey-yarn?sortField=stock&sortDir=desc&page=1&pageSize=50',
            { useEtag: true }
          ),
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
        tabId: 'factory_units',
        queryKey: ['admin-hub', 'units'],
        run: () => apiFetch<unknown>('/api/admin/hub/units', { useEtag: true }),
      },
      {
        tabId: 'buyers',
        queryKey: ['admin-hub', 'buyers'],
        run: () => apiFetch<unknown>('/api/admin/hub/buyers', { useEtag: true }),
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
            staleTime: DEFAULT_STALE_MS,
          });
        } catch {
          // Ignore background prefetch errors; active view handles retries/errors.
        }

        await new Promise((r) => window.setTimeout(r, STEP_GAP_MS));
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
