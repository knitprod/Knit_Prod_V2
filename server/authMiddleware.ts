import type { NextFunction, Request, Response } from 'express';
import {
  ERP_MODULES,
  LEGACY_TAB_TO_MODULE,
  getUnitFilterVariants,
} from '../shared/constants.ts';
import type { SessionUser, UserRole } from '../shared/types.ts';
import { SESSION_COOKIE_NAME, verifySessionToken } from './security.ts';
import { supabaseManager } from './supabaseManager.ts';

declare global {
  namespace Express {
    interface Request {
      sessionUser?: SessionUser;
    }
  }
}

interface CachedUserEntry {
  user: SessionUser | null;
  isActive: boolean;
  expiresAt: number;
}

const USER_CACHE_TTL_MS = 30 * 1000;
const userCache = new Map<string, CachedUserEntry>();

export function invalidateUserCache(userId?: string): void {
  if (userId) {
    userCache.delete(userId);
  } else {
    userCache.clear();
  }
}

function normalizeStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v).trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v).trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean);
    }
  }
  return [];
}

export function isUserRowActive(row: Record<string, unknown>): boolean {
  if (row.is_active === false || row.active === false) return false;
  if (typeof row.status === 'string') {
    const s = row.status.trim().toLowerCase();
    if (s === 'inactive' || s === 'disabled' || s === 'suspended' || s === 'blocked') {
      return false;
    }
  }
  return true;
}

export function resolveRole(row: Record<string, unknown>): UserRole {
  const raw = String(row.user_type ?? row.role ?? '').trim().toLowerCase();
  const perm = String(row.permission ?? '').trim().toLowerCase();
  if (
    raw === 'admin' ||
    raw === 'super admin' ||
    raw === 'super_admin' ||
    raw === 'superadmin' ||
    raw === 'administrator'
  ) {
    return 'admin';
  }
  if (raw === 'management' || raw === 'manager' || raw === 'gm' || raw === 'head') {
    return 'manager';
  }
  if (perm.includes('write') || perm.includes('edit') || raw === 'operator' || raw === 'general') {
    return 'operator';
  }
  return 'viewer';
}

function extractAllowedModuleIds(row: Record<string, unknown>, role: UserRole): string[] {
  if (role === 'admin') {
    return ERP_MODULES.map((m) => m.id);
  }

  const modules = new Set<string>(['dashboard', 'settings']);
  const tabPerms = row.tab_permissions;

  if (tabPerms && typeof tabPerms === 'object' && !Array.isArray(tabPerms)) {
    for (const [label, access] of Object.entries(tabPerms as Record<string, unknown>)) {
      const accessStr = String(access ?? '').trim().toLowerCase();
      if (!accessStr || accessStr === 'no access' || accessStr === 'none' || accessStr === 'denied') {
        continue;
      }
      const mapped = LEGACY_TAB_TO_MODULE[label.trim().toLowerCase()];
      if (mapped) {
        for (const id of mapped) modules.add(id);
      } else if (ERP_MODULES.some((m) => m.id === label)) {
        modules.add(label);
      }
    }
  }

  for (const label of normalizeStringArray(row.allowed_tabs)) {
    const mapped = LEGACY_TAB_TO_MODULE[label.trim().toLowerCase()];
    if (mapped) {
      for (const id of mapped) modules.add(id);
    } else if (ERP_MODULES.some((m) => m.id === label)) {
      modules.add(label);
    }
  }

  // Allow Raihan analytics for anyone with Dashboard or Production Ledger access
  if (modules.has('production_ledger') || modules.has('dashboard')) {
    modules.add('raihan');
  }

  return Array.from(modules);
}

export function mapDbUserToSessionUser(
  row: Record<string, unknown>,
  expMs: number
): SessionUser {
  const role = resolveRole(row);
  return {
    id: String(row.id ?? ''),
    uid: String(row.uid ?? row.email ?? ''),
    fullName: String(row.user_name ?? row.full_name ?? row.uid ?? 'ERP User'),
    role,
    assignedUnits: normalizeStringArray(row.assigned_units),
    assignedBuyers: normalizeStringArray(row.assigned_buyers),
    allowedTabs: extractAllowedModuleIds(row, role),
    sessionExpiresAt: new Date(expMs).toISOString(),
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const cached = userCache.get(payload.sub);
  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.isActive || !cached.user) {
      res.status(403).json({ error: 'Account is inactive or revoked.' });
      return;
    }
    req.sessionUser = cached.user;
    next();
    return;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database connection is unavailable or paused.' });
    return;
  }

  try {
    const { data, error } = await client
      .from('users')
      .select(
        'id, uid, user_name, user_type, permission, status, assigned_units, assigned_buyers, allowed_tabs, tab_permissions'
      )
      .eq('id', payload.sub)
      .maybeSingle();

    if (error || !data) {
      userCache.set(payload.sub, { user: null, isActive: false, expiresAt: Date.now() + 5000 });
      res.status(401).json({ error: 'User session is no longer valid.' });
      return;
    }

    const row = data as Record<string, unknown>;
    if (!isUserRowActive(row)) {
      userCache.set(payload.sub, { user: null, isActive: false, expiresAt: Date.now() + 5000 });
      res.status(403).json({ error: 'Your account has been deactivated.' });
      return;
    }

    const sessionUser = mapDbUserToSessionUser(row, payload.exp);
    userCache.set(payload.sub, {
      user: sessionUser,
      isActive: true,
      expiresAt: Date.now() + USER_CACHE_TTL_MS,
    });
    req.sessionUser = sessionUser;
    next();
  } catch {
    res.status(500).json({ error: 'Failed to verify active session.' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.sessionUser || req.sessionUser.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  next();
}

export function hasTabAccess(user: SessionUser, tabId: string): boolean {
  if (user.role === 'admin') return true;
  if (tabId === 'settings' || tabId === 'dashboard') return true;
  return user.allowedTabs.includes(tabId);
}

export function expandUnitScope(assignedUnits: string[]): string[] | null {
  if (
    assignedUnits.length === 0 ||
    assignedUnits.some((u) => ['*', 'all', 'all units'].includes(u.trim().toLowerCase()))
  ) {
    return null;
  }
  const set = new Set<string>();
  for (const unit of assignedUnits) {
    for (const variant of getUnitFilterVariants(unit)) {
      set.add(variant);
    }
  }
  return Array.from(set);
}

export function expandBuyerScope(assignedBuyers: string[]): string[] | null {
  if (
    assignedBuyers.length === 0 ||
    assignedBuyers.some((b) => ['*', 'all', 'all buyers'].includes(b.trim().toLowerCase()))
  ) {
    return null;
  }
  return assignedBuyers;
}
