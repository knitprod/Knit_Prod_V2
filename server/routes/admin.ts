import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import {
  ServerMigrateSchema,
  ServerSwitchSchema,
  UserUpsertSchema,
} from '../../shared/schemas.ts';
import { invalidateUserCache, requireAdmin, requireAuth } from '../authMiddleware.ts';
import { failoverLimiter, hashPasswordScrypt } from '../security.ts';
import { supabaseManager, writeAuditLog } from '../supabaseManager.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/admin/servers', async (_req, res) => {
  const health = await supabaseManager.getHealthSnapshot();
  const migration = supabaseManager.getMigrationStatus();
  res.json({ health, migration });
});

adminRouter.post('/admin/servers/switch', failoverLimiter, async (req, res) => {
  const parsed = ServerSwitchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid server switch request.' });
    return;
  }
  try {
    const health = await supabaseManager.setSlotMode(parsed.data.target, parsed.data.mode);
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: `server.${parsed.data.mode}`,
      entity: parsed.data.target,
    });
    res.json({ health });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to switch server state.',
    });
  }
});

adminRouter.post('/admin/servers/migrate', failoverLimiter, async (req, res) => {
  const parsed = ServerMigrateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Confirm transfer-and-replace migration before proceeding.' });
    return;
  }
  try {
    const job = supabaseManager.startTransferAndReplace(parsed.data.source, parsed.data.target);
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: 'server.migrate_start',
      entity: `${parsed.data.source}->${parsed.data.target}`,
      entityId: job.jobId,
    });
    res.status(202).json({ job });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to start migration.',
    });
  }
});

adminRouter.post('/admin/users', async (req, res) => {
  const parsed = UserUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user payload.' });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const d = parsed.data;
  const payload: Record<string, unknown> = {
    uid: d.uid,
    user_name: d.fullName,
    user_type: d.role === 'admin' ? 'Admin' : d.role === 'manager' ? 'Management' : 'General',
    permission: d.role === 'viewer' ? 'View Only' : 'Read / Write',
    status: d.isActive ? 'Active' : 'Inactive',
    assigned_units: d.assignedUnits,
    assigned_buyers: d.assignedBuyers,
    allowed_tabs: d.tabPermissions,
    updated_at: new Date().toISOString(),
  };

  if (d.password) {
    payload.password = hashPasswordScrypt(d.password);
  }

  const { data, error } = await client
    .from('users')
    .upsert(payload, { onConflict: 'uid' })
    .select('id, uid, user_name, user_type, permission, status, assigned_units, assigned_buyers, updated_at')
    .single();

  if (error) {
    res.status(500).json({ error: 'Failed to save user account.' });
    return;
  }

  invalidateUserCache(String((data as Record<string, unknown>)?.id ?? ''));
  supabaseManager.bumpTableVersion('users');
  await writeAuditLog({
    actorUid: req.sessionUser!.uid,
    action: 'users.upsert',
    entity: 'users',
    entityId: d.uid,
  });
  res.json({ user: data });
});

adminRouter.get('/admin/sql-script', async (_req, res) => {
  const baseDir = path.resolve(process.cwd(), 'supabase');
  const scriptPath = path.resolve(baseDir, 'v2_security_and_performance.sql');
  if (!scriptPath.startsWith(baseDir + path.sep)) {
    res.status(400).json({ error: 'Invalid script path.' });
    return;
  }
  try {
    const sql = await fs.readFile(scriptPath, 'utf8');
    res.json({ filename: 'v2_security_and_performance.sql', sql });
  } catch {
    res.status(404).json({ error: 'SQL upgrade script not found.' });
  }
});
