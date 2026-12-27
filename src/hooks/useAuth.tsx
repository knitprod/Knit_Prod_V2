import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ServerHealthSnapshot, SessionUser } from '../../shared/types.ts';
import {
  apiFetch,
  clearMemoryCaches,
  registerUnauthorizedHandler,
} from '../lib/api.ts';
import { purgeLegacyBusinessStorage } from '../lib/preferences.ts';

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  health: ServerHealthSnapshot | null;
  login: (uid: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshHealth: () => Promise<void>;
  canAccessTab: (tabId: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const IDLE_TIMEOUT_MS = 30 * 60 * 1000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<ServerHealthSnapshot | null>(null);

  const clearSession = useCallback(() => {
    setUser(null);
    clearMemoryCaches();
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const snapshot = await apiFetch<ServerHealthSnapshot>('/api/health');
      setHealth(snapshot);
    } catch {
      setHealth(null);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local RAM session regardless
    } finally {
      clearSession();
    }
  }, [clearSession]);

  useEffect(() => {
    purgeLegacyBusinessStorage();
    registerUnauthorizedHandler(clearSession);

    let active = true;
    (async () => {
      try {
        const [healthRes, meRes] = await Promise.allSettled([
          apiFetch<ServerHealthSnapshot>('/api/health'),
          apiFetch<{ user: SessionUser }>('/api/auth/me'),
        ]);
        if (!active) return;
        if (healthRes.status === 'fulfilled') setHealth(healthRes.value);
        if (meRes.status === 'fulfilled') setUser(meRes.value.user);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
      registerUnauthorizedHandler(null);
    };
  }, [clearSession]);

  // Idle auto-logout clears in-RAM business data cleanly
  useEffect(() => {
    if (!user) return;
    let timer: number | undefined;
    const reset = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void logout();
      }, IDLE_TIMEOUT_MS);
    };
    reset();
    window.addEventListener('pointerdown', reset);
    window.addEventListener('keydown', reset);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('pointerdown', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [user, logout]);

  const login = useCallback(async (uid: string, password: string) => {
    const res = await apiFetch<{ user: SessionUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ uid, password }),
    });
    clearMemoryCaches();
    setUser(res.user);
  }, []);

  const canAccessTab = useCallback(
    (tabId: string) => {
      if (!user) return false;
      if (user.role === 'admin') return true;
      if (tabId === 'dashboard' || tabId === 'settings') return true;
      return user.allowedTabs.includes(tabId);
    },
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, health, login, logout, refreshHealth, canAccessTab }),
    [user, loading, health, login, logout, refreshHealth, canAccessTab]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
