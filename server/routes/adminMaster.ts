import { Router, type NextFunction, type Request, type Response } from 'express';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import {
  DEFAULT_BUYERS,
  DEFAULT_FACTORY_UNITS,
  PERMISSION_TABS,
  SUB_CONTACT_FALLBACK_UNIT,
  buyerUniquenessKey,
  calcCapacity80,
  extractBuyerNameFromRow,
  normalizeEklMachines,
  normalizeMasterUnitName,
  round2,
  suggestAvgProdPerMachine,
  unitUniquenessKey,
  type BuyerRecord,
  type BuyersHubPayload,
  type FactoryUnitRecord,
  type SanitizedUserRecord,
  type TabAccessLevel,
  type UnitsHubPayload,
  type UserAccountStatus,
  type UserAccountType,
  type UserPermissionLevel,
  type UsersHubPayload,
} from '../../shared/adminMasterEngine.ts';
import { isSubContactUnit } from '../../shared/constants.ts';
import type { SessionUser } from '../../shared/types.ts';
import { invalidateUserCache, requireAdmin, requireAuth } from '../authMiddleware.ts';
import { createTableAutoIdInserter } from '../autoIdInserter.ts';
import { hashPasswordScrypt } from '../security.ts';
import { supabaseManager, writeAuditLog } from '../supabaseManager.ts';

export const adminMasterRouter = Router();

function sanitizeExcelText(val: unknown): string {
  const s = String(val ?? '');
  if (!s) return '';
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`;
  return s;
}

function normalizeStringArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((v) => String(v ?? '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v ?? '').trim()).filter(Boolean);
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

function normalizeTabPermissionsMap(raw: unknown): Record<string, TabAccessLevel> {
  const out: Record<string, TabAccessLevel> = {};
  if (!raw) return out;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return out;
    }
  }
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const s = String(v ?? '').trim().toLowerCase();
      if (s === 'full access' || s === 'full' || s === 'write' || s === 'read / write' || s === 'read/write') {
        out[k] = 'Full Access';
      } else if (s === 'view only' || s === 'view' || s === 'read' || s === 'read only' || s === 'readonly') {
        out[k] = 'View Only';
      } else {
        out[k] = 'No Access';
      }
    }
  }
  return out;
}

function isRowSuperAdmin(row: Record<string, unknown>): boolean {
  const ut = String(row.user_type ?? row.role ?? '').trim().toLowerCase();
  if (ut === 'super admin' || ut === 'super_admin' || ut === 'superadmin') return true;
  // Also recognize primary unrestricted Admin accounts with zero unit restrictions as master admin
  const isAdmin = ut === 'admin' || ut === 'administrator';
  const units = normalizeStringArray(row.assigned_units);
  const buyers = normalizeStringArray(row.assigned_buyers);
  return isAdmin && units.length === 0 && buyers.length === 0;
}

async function resolveSessionSuperAdmin(user: SessionUser): Promise<boolean> {
  if (user.role !== 'admin') return false;
  const client = supabaseManager.getClient();
  if (!client) return false;
  try {
    const cols = await supabaseManager.discoverExistingColumns('users', [
      'id',
      'user_type',
      'assigned_units',
      'assigned_buyers',
    ]);
    const { data } = await client.from('users').select(cols.join(', ')).eq('id', user.id).maybeSingle();
    if (!data) return false;
    return isRowSuperAdmin(data as unknown as Record<string, unknown>);
  } catch {
    return false;
  }
}

async function requireUserManager(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = req.sessionUser;
  if (!user || user.role !== 'admin') {
    res.status(403).json({ error: 'Only Admin / Super Admin accounts can manage users.' });
    return;
  }
  next();
}

// Strict safe column projection for users (NEVER selects password or hash columns)
const SAFE_USER_CANDIDATE_COLS = [
  'id',
  'uid',
  'user_name',
  'full_name',
  'user_type',
  'role',
  'designation',
  'department',
  'joining_date',
  'status',
  'is_active',
  'email',
  'phone',
  'address',
  'city',
  'country',
  'permission',
  'assigned_units',
  'assigned_buyers',
  'allowed_tabs',
  'tab_permissions',
  'force_password_reset',
  'two_factor_enabled',
  'last_login',
  'updated_at',
];

function mapUserRowToSanitized(row: Record<string, unknown>): SanitizedUserRecord {
  const utRaw = String(row.user_type ?? row.role ?? '').trim().toLowerCase();
  const isAdmin =
    utRaw === 'admin' ||
    utRaw === 'super admin' ||
    utRaw === 'super_admin' ||
    utRaw === 'superadmin' ||
    utRaw === 'administrator';
  const superAdmin = isRowSuperAdmin(row);

  const permRaw = String(row.permission ?? '').trim().toLowerCase();
  let permission: UserPermissionLevel = 'Read';
  if (permRaw.includes('hide') || permRaw === 'none') permission = 'Hide';
  else if (permRaw.includes('write') || permRaw.includes('full')) permission = 'Read / Write';
  else permission = 'Read';

  const active =
    row.is_active === false
      ? false
      : !['inactive', 'disabled', 'suspended', 'blocked'].includes(
          String(row.status ?? 'Active').trim().toLowerCase()
        );
  const status: UserAccountStatus = active ? 'Active' : 'Inactive';

  const assignedUnits = Array.from(
    new Set(
      normalizeStringArray(row.assigned_units)
        .map((u) => normalizeMasterUnitName(u))
        .filter(Boolean)
    )
  );
  const assignedBuyers = Array.from(
    new Set(normalizeStringArray(row.assigned_buyers).filter(Boolean))
  );
  const allowedTabs = normalizeStringArray(row.allowed_tabs);
  const tabPermissions = normalizeTabPermissionsMap(row.tab_permissions);

  // Backfill tabPermissions map from allowedTabs if empty
  if (Object.keys(tabPermissions).length === 0 && allowedTabs.length > 0) {
    const defaultLevel: TabAccessLevel =
      permission === 'Read / Write' ? 'Full Access' : 'View Only';
    for (const label of allowedTabs) {
      tabPermissions[label] = defaultLevel;
    }
  }

  return {
    id: String(row.id ?? ''),
    uid: String(row.uid ?? ''),
    userName: String(row.user_name ?? row.full_name ?? row.uid ?? 'ERP User'),
    userType: isAdmin ? 'Admin' : 'General',
    isSuperAdmin: superAdmin,
    designation: String(row.designation ?? ''),
    department: String(row.department ?? 'Knitting') || 'Knitting',
    joiningDate: row.joining_date ? String(row.joining_date).slice(0, 10) : '',
    status,
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    address: String(row.address ?? ''),
    city: String(row.city ?? ''),
    country: String(row.country ?? ''),
    permission,
    assignedUnits,
    assignedBuyers,
    allowedTabs,
    tabPermissions,
    forcePasswordReset: Boolean(row.force_password_reset),
    twoFactorEnabled: Boolean(row.two_factor_enabled),
    lastLogin: row.last_login ? String(row.last_login) : null,
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

// ============================================================================
// MODULE A — FACTORY UNITS
// ============================================================================

const UnitInputSchema = z.object({
  unitName: z.string().trim().min(1, 'Unit Name is required.').max(80),
  productionCapacity: z.coerce.number().positive('Production Capacity must be greater than 0.'),
  totalMachine: z.coerce.number().positive('Total Machines must be greater than 0.'),
  avgProdPerMachine: z.coerce.number().positive('Avg Prod / Machine must be greater than 0.').optional(),
  targetEfficiency: z.coerce.number().min(1).max(100).optional(),
  displayOrder: z.coerce.number().int().min(0).max(9999).optional(),
});

async function fetchUnitsNormalized(): Promise<UnitsHubPayload['units']> {
  const client = supabaseManager.getClient();
  if (!client) return [];

  const cols = await supabaseManager.discoverExistingColumns('factory_units', [
    'id',
    'unit_name',
    'total_machine',
    'production_capacity',
    'avg_prod_per_machine',
    'target_efficiency',
    'display_order',
    'updated_at',
  ]);
  const { data, error } = await client.from('factory_units').select(cols.join(', ')).limit(200);
  if (error) throw new Error(`Failed to load factory units: ${error.message}`);

  const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
  const byKey = new Map<string, FactoryUnitRecord>();
  let totalCap = 0;

  for (const r of rows) {
    const rawName = String(r.unit_name ?? '').trim();
    if (!rawName) continue;
    const normalizedName = normalizeMasterUnitName(rawName);
    const key = unitUniquenessKey(normalizedName);
    const capacity = round2(Number(r.production_capacity ?? 0));
    const machines = normalizeEklMachines(normalizedName, Number(r.total_machine ?? 0));
    const avgRaw = Number(r.avg_prod_per_machine ?? 0);
    const avg = avgRaw > 0 ? round2(avgRaw) : suggestAvgProdPerMachine(capacity, machines);
    const calc80 = calcCapacity80(machines, avg);

    const record: FactoryUnitRecord = {
      id: String(r.id ?? key),
      unitName: normalizedName,
      unitType: isSubContactUnit(normalizedName) ? 'Sub-Contact' : 'In-House',
      productionCapacity: capacity,
      totalMachine: machines,
      avgProdPerMachine: avg,
      calculativeCapacity80: calc80,
      sharePct: 0,
      targetEfficiency: round2(Number(r.target_efficiency ?? 85)) || 85,
      displayOrder: Number(r.display_order ?? 99) || 99,
      updatedAt: r.updated_at ? String(r.updated_at) : null,
    };

    // Deduplicate legacy ESL-EXT-1 vs ESL-EXT-2 keeping the canonical ESL-EXT-2 row
    const existing = byKey.get(key);
    if (!existing || rawName.toUpperCase() === normalizedName.toUpperCase()) {
      byKey.set(key, record);
    }
  }

  const list = Array.from(byKey.values()).sort(
    (a, b) => a.displayOrder - b.displayOrder || a.unitName.localeCompare(b.unitName)
  );
  for (const u of list) totalCap += u.productionCapacity;
  for (const u of list) {
    u.sharePct = totalCap > 0 ? round2((u.productionCapacity / totalCap) * 100) : 0;
  }
  return list;
}

adminMasterRouter.get('/admin/hub/units', requireAuth, async (req, res) => {
  try {
    const user = req.sessionUser!;
    const units = await fetchUnitsNormalized();
    const totalMachines = round2(units.reduce((s, u) => s + u.totalMachine, 0));
    const targetDailyCapacity = round2(units.reduce((s, u) => s + u.productionCapacity, 0));
    const calculativeCapacity80 = round2(units.reduce((s, u) => s + u.calculativeCapacity80, 0));

    const assignableSet = new Set(units.map((u) => u.unitName));
    assignableSet.add(SUB_CONTACT_FALLBACK_UNIT.unitName);

    const payload: UnitsHubPayload = {
      units,
      summary: {
        totalUnits: units.length,
        totalMachines,
        targetDailyCapacity,
        calculativeCapacity80,
      },
      assignableUnitNames: Array.from(assignableSet),
      permissions: {
        canMutate: user.role === 'admin',
        isAdmin: user.role === 'admin',
      },
      lastSyncedAt: new Date().toISOString(),
    };
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load factory units.' });
  }
});

adminMasterRouter.post('/admin/hub/units', requireAuth, requireAdmin, async (req, res) => {
  const parsed = UnitInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid unit details.' });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  try {
    const normalizedName = normalizeMasterUnitName(parsed.data.unitName);
    const key = unitUniquenessKey(normalizedName);
    const existing = await fetchUnitsNormalized();
    if (existing.some((u) => unitUniquenessKey(u.unitName) === key)) {
      res.status(409).json({
        error: `Unit "${normalizedName}" already exists (ESL-EXT-1 is normalized to ESL-EXT-2).`,
      });
      return;
    }

    const cols = await supabaseManager.discoverExistingColumns('factory_units', [
      'id',
      'unit_name',
      'total_machine',
      'production_capacity',
      'avg_prod_per_machine',
      'target_efficiency',
      'display_order',
      'updated_at',
    ]);
    const machines = normalizeEklMachines(normalizedName, parsed.data.totalMachine);
    const avg =
      parsed.data.avgProdPerMachine && parsed.data.avgProdPerMachine > 0
        ? round2(parsed.data.avgProdPerMachine)
        : suggestAvgProdPerMachine(parsed.data.productionCapacity, machines);

    const row: Record<string, unknown> = {};
    if (cols.includes('unit_name')) row.unit_name = normalizedName;
    if (cols.includes('production_capacity')) row.production_capacity = round2(parsed.data.productionCapacity);
    if (cols.includes('total_machine')) row.total_machine = machines;
    if (cols.includes('avg_prod_per_machine')) row.avg_prod_per_machine = avg;
    if (cols.includes('target_efficiency')) row.target_efficiency = parsed.data.targetEfficiency ?? 85;
    if (cols.includes('display_order')) row.display_order = parsed.data.displayOrder ?? existing.length + 1;
    if (cols.includes('updated_at')) row.updated_at = new Date().toISOString();

    const inserter = await createTableAutoIdInserter(client, 'factory_units');
    const insertRes = await inserter.insertBatch([row]);
    if (insertRes.error) {
      res.status(500).json({ error: insertRes.error.message || 'Unable to create factory unit.' });
      return;
    }

    supabaseManager.bumpTableVersion('factory_units');
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: 'factory_units.create',
      entity: 'factory_units',
      entityId: normalizedName,
    });
    res.status(201).json({ ok: true, unitName: normalizedName });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to create factory unit.' });
  }
});

adminMasterRouter.patch('/admin/hub/units/:id', requireAuth, requireAdmin, async (req, res) => {
  const unitId = String(req.params.id ?? '').trim();
  if (!unitId) {
    res.status(400).json({ error: 'Unit ID is required.' });
    return;
  }
  const parsed = UnitInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid unit details.' });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  try {
    const normalizedName = normalizeMasterUnitName(parsed.data.unitName);
    const key = unitUniquenessKey(normalizedName);
    const existing = await fetchUnitsNormalized();
    if (existing.some((u) => u.id !== unitId && unitUniquenessKey(u.unitName) === key)) {
      res.status(409).json({
        error: `Another unit named "${normalizedName}" already exists.`,
      });
      return;
    }

    const cols = await supabaseManager.discoverExistingColumns('factory_units', [
      'id',
      'unit_name',
      'total_machine',
      'production_capacity',
      'avg_prod_per_machine',
      'target_efficiency',
      'display_order',
      'updated_at',
    ]);
    const machines = normalizeEklMachines(normalizedName, parsed.data.totalMachine);
    const avg =
      parsed.data.avgProdPerMachine && parsed.data.avgProdPerMachine > 0
        ? round2(parsed.data.avgProdPerMachine)
        : suggestAvgProdPerMachine(parsed.data.productionCapacity, machines);

    const patch: Record<string, unknown> = {};
    if (cols.includes('unit_name')) patch.unit_name = normalizedName;
    if (cols.includes('production_capacity')) patch.production_capacity = round2(parsed.data.productionCapacity);
    if (cols.includes('total_machine')) patch.total_machine = machines;
    if (cols.includes('avg_prod_per_machine')) patch.avg_prod_per_machine = avg;
    if (cols.includes('target_efficiency') && parsed.data.targetEfficiency !== undefined) {
      patch.target_efficiency = parsed.data.targetEfficiency;
    }
    if (cols.includes('display_order') && parsed.data.displayOrder !== undefined) {
      patch.display_order = parsed.data.displayOrder;
    }
    if (cols.includes('updated_at')) patch.updated_at = new Date().toISOString();

    const { error } = await client.from('factory_units').update(patch).eq('id', unitId);
    if (error) {
      res.status(500).json({ error: error.message || 'Unable to update factory unit.' });
      return;
    }

    supabaseManager.bumpTableVersion('factory_units');
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: 'factory_units.update',
      entity: 'factory_units',
      entityId: unitId,
      details: { unitName: normalizedName },
    });
    res.json({ ok: true, unitName: normalizedName });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update factory unit.' });
  }
});

adminMasterRouter.delete('/admin/hub/units/:id', requireAuth, requireAdmin, async (req, res) => {
  const unitId = String(req.params.id ?? '').trim();
  const client = supabaseManager.getClient();
  if (!client || !unitId) {
    res.status(400).json({ error: 'Invalid delete request.' });
    return;
  }
  const { error } = await client.from('factory_units').delete().eq('id', unitId);
  if (error) {
    res.status(500).json({ error: error.message || 'Unable to delete unit.' });
    return;
  }
  supabaseManager.bumpTableVersion('factory_units');
  await writeAuditLog({
    actorUid: req.sessionUser!.uid,
    action: 'factory_units.delete',
    entity: 'factory_units',
    entityId: unitId,
  });
  res.json({ ok: true });
});

adminMasterRouter.post('/admin/hub/units/seed-defaults', requireAuth, requireAdmin, async (req, res) => {
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }
  try {
    const existing = await fetchUnitsNormalized();
    const existingMap = new Map(existing.map((u) => [unitUniquenessKey(u.unitName), u]));
    const cols = await supabaseManager.discoverExistingColumns('factory_units', [
      'id',
      'unit_name',
      'total_machine',
      'production_capacity',
      'avg_prod_per_machine',
      'target_efficiency',
      'display_order',
      'updated_at',
    ]);
    const inserter = await createTableAutoIdInserter(client, 'factory_units');
    const toInsert: Array<Record<string, unknown>> = [];
    let updated = 0;

    for (const seed of DEFAULT_FACTORY_UNITS) {
      const k = unitUniquenessKey(seed.unitName);
      const found = existingMap.get(k);
      const payload: Record<string, unknown> = {};
      if (cols.includes('unit_name')) payload.unit_name = seed.unitName;
      if (cols.includes('production_capacity')) payload.production_capacity = seed.productionCapacity;
      if (cols.includes('total_machine')) payload.total_machine = seed.totalMachine;
      if (cols.includes('avg_prod_per_machine')) payload.avg_prod_per_machine = seed.avgProdPerMachine;
      if (cols.includes('target_efficiency')) payload.target_efficiency = seed.targetEfficiency;
      if (cols.includes('display_order')) payload.display_order = seed.displayOrder;
      if (cols.includes('updated_at')) payload.updated_at = new Date().toISOString();

      if (found) {
        const { error } = await client.from('factory_units').update(payload).eq('id', found.id);
        if (!error) updated++;
      } else {
        toInsert.push(payload);
      }
    }

    if (toInsert.length > 0) {
      const insertRes = await inserter.insertBatch(toInsert);
      if (insertRes.error) {
        res.status(500).json({ error: insertRes.error.message || 'Unable to insert default units.' });
        return;
      }
    }

    supabaseManager.bumpTableVersion('factory_units');
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: 'factory_units.seed_defaults',
      entity: 'factory_units',
      details: { inserted: toInsert.length, updated },
    });
    res.json({ ok: true, inserted: toInsert.length, updated });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to sync default units.' });
  }
});

// ============================================================================
// MODULE B — BUYERS DIRECTORY
// ============================================================================

const BuyerInputSchema = z.object({
  buyerName: z.string().trim().min(1, 'Buyer Name is required.').max(120),
  status: z.enum(['Active', 'Inactive']).optional(),
  contactPerson: z.string().trim().max(120).optional(),
  contactEmail: z.string().trim().max(160).optional(),
  contactPhone: z.string().trim().max(60).optional(),
});

async function fetchBuyersNormalized(includeUserNames: boolean): Promise<BuyersHubPayload['buyers']> {
  const client = supabaseManager.getClient();
  if (!client) return [];

  const [buyerCols, userCols] = await Promise.all([
    supabaseManager.discoverExistingColumns('buyers', [
      'id',
      'buyer_name',
      'name',
      'label',
      'status',
      'contact_person',
      'contact_email',
      'contact_phone',
      'updated_at',
    ]),
    supabaseManager.discoverExistingColumns('users', ['user_name', 'uid', 'assigned_buyers']),
  ]);

  const [buyersRes, usersRes] = await Promise.all([
    client.from('buyers').select(buyerCols.join(', ')).limit(1000),
    userCols.includes('assigned_buyers')
      ? client.from('users').select(userCols.join(', ')).limit(1000)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);

  if (buyersRes.error) throw new Error(`Failed to load buyers: ${buyersRes.error.message}`);

  const buyerUsersMap = new Map<string, string[]>();
  const userRows = (usersRes.data ?? []) as Array<Record<string, unknown>>;
  for (const ur of userRows) {
    const label = String(ur.user_name ?? ur.uid ?? '').trim();
    if (!label) continue;
    const assigned = normalizeStringArray(ur.assigned_buyers);
    for (const b of assigned) {
      const k = buyerUniquenessKey(b);
      if (!k) continue;
      let list = buyerUsersMap.get(k);
      if (!list) {
        list = [];
        buyerUsersMap.set(k, list);
      }
      if (!list.includes(label)) list.push(label);
    }
  }

  const buyerRows = (buyersRes.data ?? []) as unknown as Array<Record<string, unknown>>;
  const seen = new Set<string>();
  const out: BuyerRecord[] = [];
  for (const r of buyerRows) {
    const name = extractBuyerNameFromRow(r);
    if (!name) continue;
    const k = buyerUniquenessKey(name);
    if (seen.has(k)) continue;
    seen.add(k);

    const rawStatus = String(r.status ?? 'Active').trim().toLowerCase();
    const status: 'Active' | 'Inactive' = rawStatus === 'inactive' ? 'Inactive' : 'Active';
    const assignedNames = buyerUsersMap.get(k) ?? [];

    out.push({
      id: String(r.id ?? k),
      buyerName: name,
      status,
      assignedUserCount: assignedNames.length,
      assignedUserNames: includeUserNames ? assignedNames.sort() : [],
      contactPerson: String(r.contact_person ?? ''),
      contactEmail: String(r.contact_email ?? ''),
      contactPhone: String(r.contact_phone ?? ''),
      updatedAt: r.updated_at ? String(r.updated_at) : null,
    });
  }

  return out.sort((a, b) => a.buyerName.localeCompare(b.buyerName, undefined, { sensitivity: 'base' }));
}

adminMasterRouter.get('/admin/hub/buyers', requireAuth, async (req, res) => {
  try {
    const user = req.sessionUser!;
    const isAdmin = user.role === 'admin';
    const buyers = await fetchBuyersNormalized(isAdmin);
    const activeBuyers = buyers.filter((b) => b.status === 'Active').length;
    const totalAssignedLinks = buyers.reduce((s, b) => s + b.assignedUserCount, 0);

    const payload: BuyersHubPayload = {
      buyers,
      summary: {
        totalBuyers: buyers.length,
        activeBuyers,
        totalAssignedLinks,
      },
      permissions: {
        canMutate: isAdmin,
        isAdmin,
      },
      lastSyncedAt: new Date().toISOString(),
    };
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load buyers.' });
  }
});

adminMasterRouter.post('/admin/hub/buyers', requireAuth, requireAdmin, async (req, res) => {
  const parsed = BuyerInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid buyer name.' });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  try {
    const name = parsed.data.buyerName.trim().replace(/\s+/g, ' ');
    const k = buyerUniquenessKey(name);
    const existing = await fetchBuyersNormalized(false);
    if (existing.some((b) => buyerUniquenessKey(b.buyerName) === k)) {
      res.status(409).json({ error: `Buyer "${name}" already exists.` });
      return;
    }

    const cols = await supabaseManager.discoverExistingColumns('buyers', [
      'id',
      'buyer_name',
      'name',
      'status',
      'contact_person',
      'contact_email',
      'contact_phone',
      'updated_at',
    ]);
    const row: Record<string, unknown> = {};
    if (cols.includes('buyer_name')) row.buyer_name = name;
    else if (cols.includes('name')) row.name = name;
    if (cols.includes('status')) row.status = parsed.data.status ?? 'Active';
    if (cols.includes('contact_person') && parsed.data.contactPerson !== undefined) {
      row.contact_person = parsed.data.contactPerson;
    }
    if (cols.includes('contact_email') && parsed.data.contactEmail !== undefined) {
      row.contact_email = parsed.data.contactEmail;
    }
    if (cols.includes('contact_phone') && parsed.data.contactPhone !== undefined) {
      row.contact_phone = parsed.data.contactPhone;
    }
    if (cols.includes('updated_at')) row.updated_at = new Date().toISOString();

    const inserter = await createTableAutoIdInserter(client, 'buyers');
    const insertRes = await inserter.insertBatch([row]);
    if (insertRes.error) {
      res.status(500).json({ error: insertRes.error.message || 'Unable to add buyer.' });
      return;
    }

    supabaseManager.bumpTableVersion('buyers');
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: 'buyers.create',
      entity: 'buyers',
      entityId: name,
    });
    res.status(201).json({ ok: true, buyerName: name });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to add buyer.' });
  }
});

adminMasterRouter.patch('/admin/hub/buyers/:id', requireAuth, requireAdmin, async (req, res) => {
  const buyerId = String(req.params.id ?? '').trim();
  const parsed = BuyerInputSchema.safeParse(req.body);
  if (!parsed.success || !buyerId) {
    res.status(400).json({ error: parsed.success ? 'Buyer ID required.' : parsed.error.issues[0]?.message });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  try {
    const newName = parsed.data.buyerName.trim().replace(/\s+/g, ' ');
    const newKey = buyerUniquenessKey(newName);
    const existing = await fetchBuyersNormalized(false);
    const current = existing.find((b) => b.id === buyerId);
    if (existing.some((b) => b.id !== buyerId && buyerUniquenessKey(b.buyerName) === newKey)) {
      res.status(409).json({ error: `Another buyer named "${newName}" already exists.` });
      return;
    }

    const cols = await supabaseManager.discoverExistingColumns('buyers', [
      'id',
      'buyer_name',
      'name',
      'status',
      'contact_person',
      'contact_email',
      'contact_phone',
      'updated_at',
    ]);
    const patch: Record<string, unknown> = {};
    if (cols.includes('buyer_name')) patch.buyer_name = newName;
    else if (cols.includes('name')) patch.name = newName;
    if (cols.includes('status') && parsed.data.status) patch.status = parsed.data.status;
    if (cols.includes('contact_person') && parsed.data.contactPerson !== undefined) {
      patch.contact_person = parsed.data.contactPerson;
    }
    if (cols.includes('contact_email') && parsed.data.contactEmail !== undefined) {
      patch.contact_email = parsed.data.contactEmail;
    }
    if (cols.includes('contact_phone') && parsed.data.contactPhone !== undefined) {
      patch.contact_phone = parsed.data.contactPhone;
    }
    if (cols.includes('updated_at')) patch.updated_at = new Date().toISOString();

    const { error } = await client.from('buyers').update(patch).eq('id', buyerId);
    if (error) {
      res.status(500).json({ error: error.message || 'Unable to rename buyer.' });
      return;
    }

    // Propagate renamed buyer to assigned_buyers on user records so RBAC stays synced
    if (current && buyerUniquenessKey(current.buyerName) !== newKey) {
      const oldKey = buyerUniquenessKey(current.buyerName);
      const { data: uData } = await client
        .from('users')
        .select('id, assigned_buyers')
        .limit(1000);
      for (const u of (uData ?? []) as Array<Record<string, unknown>>) {
        const list = normalizeStringArray(u.assigned_buyers);
        if (list.some((b) => buyerUniquenessKey(b) === oldKey)) {
          const updatedList = Array.from(
            new Set(list.map((b) => (buyerUniquenessKey(b) === oldKey ? newName : b)))
          );
          await client
            .from('users')
            .update({ assigned_buyers: updatedList, updated_at: new Date().toISOString() })
            .eq('id', String(u.id));
          invalidateUserCache(String(u.id));
        }
      }
      supabaseManager.bumpTableVersion('users');
    }

    supabaseManager.bumpTableVersion('buyers');
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: 'buyers.update',
      entity: 'buyers',
      entityId: buyerId,
      details: { buyerName: newName },
    });
    res.json({ ok: true, buyerName: newName });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update buyer.' });
  }
});

adminMasterRouter.delete('/admin/hub/buyers/:id', requireAuth, requireAdmin, async (req, res) => {
  const buyerId = String(req.params.id ?? '').trim();
  const client = supabaseManager.getClient();
  if (!client || !buyerId) {
    res.status(400).json({ error: 'Invalid delete request.' });
    return;
  }
  const { error } = await client.from('buyers').delete().eq('id', buyerId);
  if (error) {
    res.status(500).json({ error: error.message || 'Unable to delete buyer.' });
    return;
  }
  supabaseManager.bumpTableVersion('buyers');
  await writeAuditLog({
    actorUid: req.sessionUser!.uid,
    action: 'buyers.delete',
    entity: 'buyers',
    entityId: buyerId,
  });
  res.json({ ok: true });
});

adminMasterRouter.post('/admin/hub/buyers/reset-defaults', requireAuth, requireAdmin, async (req, res) => {
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }
  try {
    const existing = await fetchBuyersNormalized(false);
    const existingKeys = new Set(existing.map((b) => buyerUniquenessKey(b.buyerName)));
    const cols = await supabaseManager.discoverExistingColumns('buyers', [
      'id',
      'buyer_name',
      'name',
      'status',
      'updated_at',
    ]);
    const toInsert: Array<Record<string, unknown>> = [];
    for (const name of DEFAULT_BUYERS) {
      if (existingKeys.has(buyerUniquenessKey(name))) continue;
      const r: Record<string, unknown> = {};
      if (cols.includes('buyer_name')) r.buyer_name = name;
      else if (cols.includes('name')) r.name = name;
      if (cols.includes('status')) r.status = 'Active';
      if (cols.includes('updated_at')) r.updated_at = new Date().toISOString();
      toInsert.push(r);
    }
    if (toInsert.length > 0) {
      const inserter = await createTableAutoIdInserter(client, 'buyers');
      const insertRes = await inserter.insertBatch(toInsert);
      if (insertRes.error) {
        res.status(500).json({ error: insertRes.error.message || 'Unable to insert default buyers.' });
        return;
      }
    }
    supabaseManager.bumpTableVersion('buyers');
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: 'buyers.reset_defaults',
      entity: 'buyers',
      details: { inserted: toInsert.length },
    });
    res.json({ ok: true, inserted: toInsert.length });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to reset default buyers.' });
  }
});

adminMasterRouter.get('/admin/hub/buyers/export', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.sessionUser!.role === 'admin';
    const buyers = await fetchBuyersNormalized(isAdmin);
    const rows = buyers.map((b, i) => ({
      '#': i + 1,
      'Buyer Name': sanitizeExcelText(b.buyerName),
      Status: b.status,
      'Assigned Users': b.assignedUserCount,
      'Contact Person': sanitizeExcelText(b.contactPerson),
      'Contact Email': sanitizeExcelText(b.contactEmail),
      'Contact Phone': sanitizeExcelText(b.contactPhone),
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 6 }, { wch: 28 }, { wch: 12 }, { wch: 15 }, { wch: 22 }, { wch: 26 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Buyers Directory');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="buyers-directory.xlsx"');
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed.' });
  }
});

// ============================================================================
// MODULE C — USER MANAGEMENT (Write-Only Salted scrypt Passwords, Strict RBAC)
// ============================================================================

const UserCreateUpdateSchema = z.object({
  userName: z.string().trim().min(1, 'User Name is required.').max(120),
  uid: z.string().trim().min(2, 'UID must be at least 2 characters.').max(80),
  userType: z.enum(['Admin', 'General']),
  department: z.string().trim().min(1).max(60),
  designation: z.string().trim().max(80).optional().default(''),
  joiningDate: z.string().trim().max(20).optional().default(''),
  status: z.enum(['Active', 'Inactive']),
  email: z.string().trim().max(160).optional().default(''),
  phone: z.string().trim().max(60).optional().default(''),
  address: z.string().trim().max(240).optional().default(''),
  city: z.string().trim().max(80).optional().default(''),
  country: z.string().trim().max(80).optional().default(''),
  permission: z.enum(['Read', 'Read / Write', 'Hide']),
  assignedUnits: z.array(z.string().trim().min(1)).default([]),
  assignedBuyers: z.array(z.string().trim().min(1)).default([]),
  tabPermissions: z.record(z.string(), z.enum(['Full Access', 'View Only', 'No Access'])).default({}),
  password: z.string().optional(),
  forcePasswordReset: z.boolean().optional().default(false),
  twoFactorEnabled: z.boolean().optional().default(false),
});

async function buildUsersPayload(sessionUser: SessionUser): Promise<UsersHubPayload> {
  const client = supabaseManager.getClient();
  const isSuper = await resolveSessionSuperAdmin(sessionUser);
  if (!client) {
    return {
      users: [],
      summary: { totalUsers: 0, activeUsers: 0, adminUsers: 0, inactiveUsers: 0 },
      availableUnits: [SUB_CONTACT_FALLBACK_UNIT.unitName],
      availableBuyers: [],
      permissions: { canManageUsers: false, isSuperAdmin: false, currentUserId: sessionUser.id },
      lastSyncedAt: new Date().toISOString(),
    };
  }

  const [safeCols, units, buyers] = await Promise.all([
    supabaseManager.discoverExistingColumns('users', SAFE_USER_CANDIDATE_COLS),
    fetchUnitsNormalized(),
    fetchBuyersNormalized(false),
  ]);

  const { data, error } = await client.from('users').select(safeCols.join(', ')).limit(1000);
  if (error) throw new Error(`Failed to load users: ${error.message}`);

  const allUsers = ((data ?? []) as unknown as Array<Record<string, unknown>>)
    .map(mapUserRowToSanitized)
    .sort((a, b) => a.userName.localeCompare(b.userName, undefined, { sensitivity: 'base' }));

  // Non-Super Admins only see users sharing at least one assigned unit (or all if they have none)
  const adminUnitKeys = new Set(
    sessionUser.assignedUnits.map((u) => unitUniquenessKey(u)).filter(Boolean)
  );
  const users =
    isSuper || adminUnitKeys.size === 0
      ? allUsers
      : allUsers.filter(
          (u) =>
            u.id === sessionUser.id ||
            u.assignedUnits.some((unit) => adminUnitKeys.has(unitUniquenessKey(unit)))
        );

  const unitSet = new Set<string>(units.map((u) => u.unitName));
  unitSet.add(SUB_CONTACT_FALLBACK_UNIT.unitName);

  const payload: UsersHubPayload = {
    users,
    summary: {
      totalUsers: users.length,
      activeUsers: users.filter((u) => u.status === 'Active').length,
      adminUsers: users.filter((u) => u.userType === 'Admin').length,
      inactiveUsers: users.filter((u) => u.status === 'Inactive').length,
    },
    availableUnits: Array.from(unitSet),
    availableBuyers: buyers.filter((b) => b.status === 'Active').map((b) => b.buyerName),
    permissions: {
      canManageUsers: true,
      isSuperAdmin: isSuper,
      currentUserId: sessionUser.id,
    },
    lastSyncedAt: new Date().toISOString(),
  };
  return payload;
}

adminMasterRouter.get('/admin/hub/users', requireAuth, requireUserManager, async (req, res) => {
  try {
    const payload = await buildUsersPayload(req.sessionUser!);
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to load users.' });
  }
});

function buildUserDbWriteObject(
  data: z.infer<typeof UserCreateUpdateSchema>,
  cols: string[],
  isCreate: boolean
): Record<string, unknown> {
  const normalizedUnits = Array.from(
    new Set(data.assignedUnits.map((u) => normalizeMasterUnitName(u)).filter(Boolean))
  );
  const allowedTabsList = PERMISSION_TABS.map((t) => t.id).filter((tabId) => {
    const lvl = data.tabPermissions[tabId];
    return lvl === 'Full Access' || lvl === 'View Only';
  });

  const row: Record<string, unknown> = {};
  if (cols.includes('uid')) row.uid = data.uid;
  if (cols.includes('user_name')) row.user_name = data.userName;
  else if (cols.includes('full_name')) row.full_name = data.userName;
  if (cols.includes('user_type')) row.user_type = data.userType;
  if (cols.includes('department')) row.department = data.department;
  if (cols.includes('designation')) row.designation = data.designation;
  if (cols.includes('joining_date')) row.joining_date = data.joiningDate || null;
  if (cols.includes('status')) row.status = data.status;
  if (cols.includes('is_active')) row.is_active = data.status === 'Active';
  if (cols.includes('email')) row.email = data.email;
  if (cols.includes('phone')) row.phone = data.phone;
  if (cols.includes('address')) row.address = data.address;
  if (cols.includes('city')) row.city = data.city;
  if (cols.includes('country')) row.country = data.country;
  if (cols.includes('permission')) row.permission = data.permission;
  if (cols.includes('assigned_units')) row.assigned_units = normalizedUnits;
  if (cols.includes('assigned_buyers')) row.assigned_buyers = data.assignedBuyers;
  if (cols.includes('allowed_tabs')) row.allowed_tabs = allowedTabsList;
  if (cols.includes('tab_permissions')) row.tab_permissions = data.tabPermissions;
  if (cols.includes('force_password_reset')) row.force_password_reset = Boolean(data.forcePasswordReset);
  if (cols.includes('two_factor_enabled')) row.two_factor_enabled = Boolean(data.twoFactorEnabled);
  if (cols.includes('updated_at')) row.updated_at = new Date().toISOString();

  if (data.password && data.password.length > 0) {
    const hashed = hashPasswordScrypt(data.password);
    if (cols.includes('password')) row.password = hashed;
    else if (cols.includes('password_hash')) row.password_hash = hashed;
  } else if (isCreate) {
    throw new Error('Password is required when creating a new user.');
  }

  return row;
}

adminMasterRouter.post('/admin/hub/users', requireAuth, requireUserManager, async (req, res) => {
  const parsed = UserCreateUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid user details.' });
    return;
  }
  const d = parsed.data;
  if (!d.password || d.password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    return;
  }
  if (d.userType !== 'Admin' && d.assignedUnits.length === 0) {
    res.status(400).json({ error: 'Non-Admin users must have at least 1 assigned factory unit.' });
    return;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  try {
    // Enforce unique UID (case-insensitive)
    const { data: existingRows } = await client.from('users').select('id, uid').limit(2000);
    const uidLower = d.uid.toLowerCase();
    if (
      (existingRows ?? []).some(
        (r) => String((r as Record<string, unknown>).uid ?? '').trim().toLowerCase() === uidLower
      )
    ) {
      res.status(409).json({ error: `UID "${d.uid}" is already registered.` });
      return;
    }

    const cols = await supabaseManager.discoverExistingColumns('users', [
      ...SAFE_USER_CANDIDATE_COLS,
      'password',
      'password_hash',
    ]);
    const writeRow = buildUserDbWriteObject(d, cols, true);
    const inserter = await createTableAutoIdInserter(client, 'users');
    const insertRes = await inserter.insertBatch([writeRow]);
    if (insertRes.error) {
      res.status(500).json({ error: insertRes.error.message || 'Unable to create user.' });
      return;
    }

    supabaseManager.bumpTableVersion('users');
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: 'users.create',
      entity: 'users',
      entityId: d.uid,
      details: { userType: d.userType, department: d.department },
    });
    res.status(201).json({ ok: true, uid: d.uid });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to create user.' });
  }
});

adminMasterRouter.patch('/admin/hub/users/:id', requireAuth, requireUserManager, async (req, res) => {
  const userId = String(req.params.id ?? '').trim();
  const parsed = UserCreateUpdateSchema.safeParse(req.body);
  if (!parsed.success || !userId) {
    res.status(400).json({ error: parsed.success ? 'User ID required.' : parsed.error.issues[0]?.message });
    return;
  }
  const d = parsed.data;
  if (d.password && d.password.length > 0 && d.password.length < 6) {
    res.status(400).json({ error: 'New password must be at least 6 characters long.' });
    return;
  }
  if (d.userType !== 'Admin' && d.assignedUnits.length === 0) {
    res.status(400).json({ error: 'Non-Admin users must have at least 1 assigned factory unit.' });
    return;
  }
  if (userId === req.sessionUser!.id && d.status === 'Inactive') {
    res.status(400).json({ error: 'You cannot deactivate your own active session account.' });
    return;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  try {
    // Enforce unique UID excluding target user
    const { data: existingRows } = await client.from('users').select('id, uid').limit(2000);
    const uidLower = d.uid.toLowerCase();
    if (
      (existingRows ?? []).some((r) => {
        const rec = r as Record<string, unknown>;
        return (
          String(rec.id ?? '') !== userId &&
          String(rec.uid ?? '').trim().toLowerCase() === uidLower
        );
      })
    ) {
      res.status(409).json({ error: `UID "${d.uid}" is already used by another account.` });
      return;
    }

    const cols = await supabaseManager.discoverExistingColumns('users', [
      ...SAFE_USER_CANDIDATE_COLS,
      'password',
      'password_hash',
    ]);
    const writeRow = buildUserDbWriteObject(d, cols, false);

    const { error } = await client.from('users').update(writeRow).eq('id', userId);
    if (error) {
      res.status(500).json({ error: error.message || 'Unable to update user.' });
      return;
    }

    invalidateUserCache(userId);
    supabaseManager.bumpTableVersion('users');
    await writeAuditLog({
      actorUid: req.sessionUser!.uid,
      action: d.password ? 'users.update_with_password_reset' : 'users.update',
      entity: 'users',
      entityId: d.uid,
    });
    res.json({ ok: true, uid: d.uid });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to update user.' });
  }
});

adminMasterRouter.patch('/admin/hub/users/:id/status', requireAuth, requireUserManager, async (req, res) => {
  const userId = String(req.params.id ?? '').trim();
  const parsed = z.object({ status: z.enum(['Active', 'Inactive']) }).safeParse(req.body);
  if (!parsed.success || !userId) {
    res.status(400).json({ error: 'Invalid status update request.' });
    return;
  }
  if (userId === req.sessionUser!.id && parsed.data.status === 'Inactive') {
    res.status(400).json({ error: 'You cannot deactivate your own active account.' });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const cols = await supabaseManager.discoverExistingColumns('users', ['status', 'is_active', 'updated_at']);
  const patch: Record<string, unknown> = {};
  if (cols.includes('status')) patch.status = parsed.data.status;
  if (cols.includes('is_active')) patch.is_active = parsed.data.status === 'Active';
  if (cols.includes('updated_at')) patch.updated_at = new Date().toISOString();

  const { error } = await client.from('users').update(patch).eq('id', userId);
  if (error) {
    res.status(500).json({ error: error.message || 'Unable to update status.' });
    return;
  }

  invalidateUserCache(userId);
  supabaseManager.bumpTableVersion('users');
  await writeAuditLog({
    actorUid: req.sessionUser!.uid,
    action: parsed.data.status === 'Active' ? 'users.activate' : 'users.deactivate',
    entity: 'users',
    entityId: userId,
  });
  res.json({ ok: true, status: parsed.data.status });
});

adminMasterRouter.delete('/admin/hub/users/:id', requireAuth, requireUserManager, async (req, res) => {
  const userId = String(req.params.id ?? '').trim();
  if (!userId) {
    res.status(400).json({ error: 'User ID required.' });
    return;
  }
  if (userId === req.sessionUser!.id) {
    res.status(400).json({ error: 'You cannot delete your own active session account.' });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const { error } = await client.from('users').delete().eq('id', userId);
  if (error) {
    res.status(500).json({ error: error.message || 'Unable to delete user.' });
    return;
  }

  invalidateUserCache(userId);
  supabaseManager.bumpTableVersion('users');
  await writeAuditLog({
    actorUid: req.sessionUser!.uid,
    action: 'users.delete',
    entity: 'users',
    entityId: userId,
  });
  res.json({ ok: true });
});

// Explicit unused-type guard check helper
export type _AdminHubTypeCheck = UserAccountType;
