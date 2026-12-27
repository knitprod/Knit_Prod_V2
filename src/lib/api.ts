import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 15 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const etagCache = new Map<string, { etag: string; data: unknown }>();

export const SYNC_ALL_EVENT = 'epyllion:sync-all';

export interface SyncEventDetail {
  force?: boolean;
  tables?: string[];
}

export function emitSyncEvent(detail: SyncEventDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<SyncEventDetail>(SYNC_ALL_EVENT, { detail }));
}

export const DEFAULT_STALE_MS = 5 * 60 * 1000;

export function getRamCacheState<T>(
  queryKey: readonly unknown[],
  maxAgeMs = DEFAULT_STALE_MS
): { data: T | undefined; isFresh: boolean } {
  const data = queryClient.getQueryData<T>(queryKey);
  const state = queryClient.getQueryState(queryKey);
  const isFresh =
    data !== undefined &&
    state !== undefined &&
    !state.isInvalidated &&
    Date.now() - state.dataUpdatedAt < maxAgeMs;
  return { data, isFresh };
}

export function clearEtagCache(): void {
  etagCache.clear();
}

export function clearMemoryCaches(): void {
  etagCache.clear();
  queryClient.clear();
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;

export function registerUnauthorizedHandler(fn: UnauthorizedHandler | null): void {
  onUnauthorized = fn;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { useEtag?: boolean } = {}
): Promise<T> {
  const { useEtag = false, headers, ...rest } = options;
  const reqHeaders = new Headers(headers);
  reqHeaders.set('X-Requested-With', 'Epyllion-ERP-V2');

  if (rest.body && !(rest.body instanceof FormData) && !reqHeaders.has('Content-Type')) {
    reqHeaders.set('Content-Type', 'application/json');
  }

  const cached = useEtag ? etagCache.get(path) : undefined;
  if (cached) {
    reqHeaders.set('If-None-Match', cached.etag);
  }

  const response = await fetch(path, {
    ...rest,
    credentials: 'include',
    headers: reqHeaders,
  });

  if (response.status === 304 && cached) {
    return cached.data as T;
  }

  if (response.status === 401 && !path.includes('/api/auth/login') && !path.includes('/api/auth/me')) {
    clearMemoryCaches();
    onUnauthorized?.();
  }

  if (!response.ok) {
    let errMsg = `Request failed (${response.status})`;
    let code: string | undefined;
    try {
      const body = (await response.json()) as { error?: string; code?: string };
      if (body.error) errMsg = body.error;
      if (body.code) code = body.code;
    } catch {
      // keep default message
    }
    throw new ApiError(errMsg, response.status, code);
  }

  const data = (await response.json()) as T;
  if (useEtag) {
    const etag = response.headers.get('ETag');
    if (etag) {
      etagCache.set(path, { etag, data });
    }
  }
  return data;
}
