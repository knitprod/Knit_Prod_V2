import { Router } from 'express';
import { LoginSchema } from '../../shared/schemas.ts';
import {
  invalidateUserCache,
  isUserRowActive,
  mapDbUserToSessionUser,
  requireAuth,
  resolveRole,
} from '../authMiddleware.ts';
import {
  clearSessionCookie,
  createSessionToken,
  hashPasswordScrypt,
  loginLimiter,
  setSessionCookie,
  verifyPassword,
} from '../security.ts';
import { supabaseManager, writeAuditLog } from '../supabaseManager.ts';

export const authRouter = Router();

authRouter.get('/health', async (_req, res) => {
  const snapshot = await supabaseManager.getHealthSnapshot();
  res.json(snapshot);
});

authRouter.post('/auth/login', loginLimiter, async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials format.' });
    return;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({
      error:
        'Database connection is not configured yet. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server Secrets.',
      code: 'DB_UNCONFIGURED',
    });
    return;
  }

  const { uid, password } = parsed.data;

  try {
    // Match by existing uid column first (case-insensitive), then fallback to email
    let row: Record<string, unknown> | null = null;
    const byUid = await client.from('users').select('*').ilike('uid', uid).maybeSingle();
    if (!byUid.error && byUid.data) {
      row = byUid.data as Record<string, unknown>;
    } else {
      const byEmail = await client.from('users').select('*').ilike('email', uid).maybeSingle();
      if (!byEmail.error && byEmail.data) {
        row = byEmail.data as Record<string, unknown>;
      }
    }

    if (!row) {
      res.status(401).json({ error: 'Invalid user ID or password.' });
      return;
    }

    if (!isUserRowActive(row)) {
      res.status(403).json({ error: 'Your account is currently deactivated.' });
      return;
    }

    const storedSecret = typeof row.password === 'string' ? row.password : '';
    const check = verifyPassword(password, storedSecret);
    if (!check.valid) {
      await writeAuditLog({
        actorUid: uid,
        action: 'auth.login_failed',
        entity: 'users',
        entityId: String(row.id ?? ''),
      });
      res.status(401).json({ error: 'Invalid user ID or password.' });
      return;
    }

    // Seamless transparent upgrade from legacy plaintext password to salted scrypt hash
    const updates: Record<string, unknown> = {
      last_login: new Date().toISOString(),
    };
    if (check.needsUpgrade) {
      updates.password = hashPasswordScrypt(password);
    }
    await client.from('users').update(updates).eq('id', row.id);
    invalidateUserCache(String(row.id));

    const role = resolveRole(row);
    const { token, payload } = createSessionToken({
      id: String(row.id),
      uid: String(row.uid ?? uid),
      role,
    });

    setSessionCookie(res, token);

    const sessionUser = mapDbUserToSessionUser(row, payload.exp);
    await writeAuditLog({
      actorUid: sessionUser.uid,
      action: check.needsUpgrade ? 'auth.login_upgraded_scrypt' : 'auth.login',
      entity: 'users',
      entityId: sessionUser.id,
    });

    res.json({ user: sessionUser });
  } catch {
    res.status(500).json({ error: 'Sign-in service encountered an error.' });
  }
});

authRouter.post('/auth/logout', (req, res) => {
  const uid = req.sessionUser?.uid || 'unknown';
  if (req.sessionUser?.id) {
    invalidateUserCache(req.sessionUser.id);
  }
  clearSessionCookie(res);
  void writeAuditLog({ actorUid: uid, action: 'auth.logout', entity: 'users' });
  res.json({ ok: true });
});

authRouter.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.sessionUser });
});
