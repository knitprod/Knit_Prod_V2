import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { parseAllowedOrigins, serverEnv } from './env.ts';

export const SESSION_COOKIE_NAME = 'epyllion_sid';
const SCRYPT_KEYLEN = 64;
const SCRYPT_PREFIX = 'scrypt$';

export interface SignedSessionPayload {
  sub: string; // user id
  uid: string;
  role: string;
  iat: number;
  exp: number;
  jti: string;
}

export function hashPasswordScrypt(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, SCRYPT_KEYLEN).toString('hex');
  return `${SCRYPT_PREFIX}${salt}$${derived}`;
}

export function isScryptHash(stored: string | null | undefined): boolean {
  return typeof stored === 'string' && stored.startsWith(SCRYPT_PREFIX);
}

/**
 * Verifies a password against either an upgraded scrypt hash or a legacy
 * stored plaintext password (supporting transparent first-login migration).
 */
export function verifyPassword(
  plain: string,
  stored: string | null | undefined
): { valid: boolean; needsUpgrade: boolean } {
  if (!stored || typeof stored !== 'string') {
    return { valid: false, needsUpgrade: false };
  }

  if (isScryptHash(stored)) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const [, salt, hexHash] = parts;
    if (!salt || !hexHash) return { valid: false, needsUpgrade: false };
    try {
      const expected = Buffer.from(hexHash, 'hex');
      const actual = crypto.scryptSync(plain, salt, expected.length);
      if (expected.length !== actual.length) return { valid: false, needsUpgrade: false };
      return { valid: crypto.timingSafeEqual(expected, actual), needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Constant-time comparison for legacy plaintext passwords from existing users table
  const a = Buffer.from(plain, 'utf8');
  const b = Buffer.from(stored, 'utf8');
  const maxLen = Math.max(a.length, b.length, 1);
  const padA = Buffer.alloc(maxLen);
  const padB = Buffer.alloc(maxLen);
  a.copy(padA);
  b.copy(padB);
  const match = a.length === b.length && crypto.timingSafeEqual(padA, padB);
  return { valid: match, needsUpgrade: match };
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

function signPayload(data: string): string {
  return base64UrlEncode(
    crypto.createHmac('sha256', serverEnv.sessionSecret).update(data).digest()
  );
}

export function createSessionToken(user: { id: string; uid: string; role: string }): {
  token: string;
  payload: SignedSessionPayload;
} {
  const now = Date.now();
  const payload: SignedSessionPayload = {
    sub: user.id,
    uid: user.uid,
    role: user.role,
    iat: now,
    exp: now + serverEnv.sessionTtlMs,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = signPayload(body);
  return { token: `${body}.${sig}`, payload };
}

export function verifySessionToken(token: string | undefined): SignedSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = signPayload(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const decoded = JSON.parse(base64UrlDecode(body).toString('utf8')) as SignedSessionPayload;
    if (!decoded.sub || !decoded.uid || typeof decoded.exp !== 'number') return null;
    if (decoded.exp <= Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: serverEnv.sessionTtlMs,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    path: '/',
  });
}

/**
 * Checks Origin against forwarded/direct Host or accepts the custom SPA header
 * on cookie-authenticated mutations to stop cross-site request forgery.
 */
export function csrfOriginGuard(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const customHeader = req.get('X-Requested-With');
  if (customHeader === 'Epyllion-ERP-V2') {
    next();
    return;
  }

  const origin = req.get('Origin');
  const forwardedHost = (req.get('X-Forwarded-Host') || req.get('Host') || '').split(',')[0].trim();
  const allowedOrigins = parseAllowedOrigins();

  if (origin) {
    if (allowedOrigins.has(origin)) {
      next();
      return;
    }
    try {
      const originHost = new URL(origin).host;
      if (forwardedHost && originHost === forwardedHost) {
        next();
        return;
      }
    } catch {
      // fall through to rejection
    }
  }

  res.status(403).json({ error: 'Request origin verification failed.' });
}

export function isSameOriginAllowed(origin: string | undefined, hostHeader: string | undefined): boolean {
  if (!origin) return true;
  const allowed = parseAllowedOrigins();
  if (allowed.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (hostHeader && parsed.host === hostHeader.split(',')[0].trim()) return true;
    // Allow AI Studio preview domains on exact https host match
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.run.app')) {
      return hostHeader ? parsed.host === hostHeader.split(',')[0].trim() : false;
    }
  } catch {
    return false;
  }
  return false;
}

export function validateSafeSupabaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.internal') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return host.endsWith('.supabase.co') || host.endsWith('.supabase.in') || host.includes('.');
  } catch {
    return false;
  }
}

export function createEtag(payload: unknown): string {
  const hash = crypto
    .createHash('sha1')
    .update(typeof payload === 'string' ? payload : JSON.stringify(payload))
    .digest('hex')
    .slice(0, 16);
  return `W/"${hash}"`;
}

export function sanitizeCsvFilterValue(value: string): string {
  return value.replace(/[%,()*]/g, '').trim();
}

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please wait before trying again.' },
});

export const raihanLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Analytics query limit reached. Please retry in a moment.' },
});

export const uploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Upload rate limit reached. Please wait before uploading again.' },
});

export const failoverLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Server switching/migration limit reached. Please wait before retrying.' },
});
