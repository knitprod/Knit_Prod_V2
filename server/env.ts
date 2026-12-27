import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config();

const ephemeralSessionSecret = crypto.randomBytes(32).toString('hex');

export const serverEnv = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  appUrl: (process.env.APP_URL || '').trim(),
  sessionSecret: (process.env.SESSION_SECRET || '').trim() || ephemeralSessionSecret,
  sessionTtlMs: Math.max(1, Number(process.env.SESSION_TTL_HOURS || 12)) * 60 * 60 * 1000,
  allowedOriginsRaw: (process.env.ALLOWED_ORIGINS || '').trim(),
  server1: {
    url: (process.env.SUPABASE_URL || '').trim(),
    serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  },
  server2: {
    url: (process.env.SUPABASE_SERVER2_URL || '').trim(),
    serviceRoleKey: (process.env.SUPABASE_SERVER2_SERVICE_ROLE_KEY || '').trim(),
  },
};

export function parseAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();
  const addOrigin = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        allowed.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries
    }
  };

  if (serverEnv.appUrl) addOrigin(serverEnv.appUrl);
  if (serverEnv.allowedOriginsRaw) {
    for (const part of serverEnv.allowedOriginsRaw.split(',')) {
      addOrigin(part);
    }
  }
  if (!serverEnv.isProd) {
    allowed.add(`http://localhost:${serverEnv.port}`);
    allowed.add(`http://127.0.0.1:${serverEnv.port}`);
  }
  return allowed;
}

export function maskHost(urlStr: string): string | null {
  if (!urlStr) return null;
  try {
    const host = new URL(urlStr).hostname;
    const parts = host.split('.');
    if (parts.length >= 2) {
      const first = parts[0];
      const maskedFirst =
        first.length <= 4 ? '***' : `${first.slice(0, 3)}***${first.slice(-2)}`;
      return [maskedFirst, ...parts.slice(1)].join('.');
    }
    return '***';
  } catch {
    return null;
  }
}
