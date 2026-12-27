import { Router } from 'express';
import {
  ERP_MODULES,
  TABLE_PROJECTIONS,
  type ErpTableName,
} from '../../shared/constants.ts';
import {
  QuickSearchSchema,
  RecordPayloadSchema,
  SettingPatchSchema,
  TableListQuerySchema,
  TableNameSchema,
} from '../../shared/schemas.ts';
import {
  expandBuyerScope,
  expandUnitScope,
  hasTabAccess,
  requireAuth,
} from '../authMiddleware.ts';
import { buildDashboardV2, buildOtdSummary } from '../dashboardService.ts';
import { buildOrderStatusPayload, type OrderStatusTable } from '../orderStatusService.ts';
import { buildKpiSummary } from '../raihanEngine.ts';
import { createEtag, sanitizeCsvFilterValue } from '../security.ts';
import { supabaseManager, writeAuditLog } from '../supabaseManager.ts';

export const dataRouter = Router();

dataRouter.get('/sync/versions', requireAuth, (req, res) => {
  const payload = {
    generatedAt: new Date().toISOString(),
    versions: supabaseManager.getVersions(),
  };
  const etag = createEtag(payload.versions);
  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'private, no-cache');
  if (req.get('If-None-Match') === etag) {
    res.status(304).end();
    return;
  }
  res.json(payload);
});

dataRouter.get('/orders/status/:table', requireAuth, async (req, res) => {
  const rawTable = req.params.table;
  if (rawTable !== 'knitting_orders' && rawTable !== 'textile_close_pmc') {
    res.status(404).json({ error: 'Invalid order status source.' });
    return;
  }
  const table: OrderStatusTable = rawTable;
  const user = req.sessionUser!;
  if (!hasTabAccess(user, table)) {
    res.status(403).json({ error: 'You do not have permission to view this module.' });
    return;
  }

  const rawCond = String(req.query.condition ?? 'all');
  const condition =
    rawCond === 'running' || rawCond === 'pending' || rawCond === 'complete' ? rawCond : 'all';

  try {
    const payload = await buildOrderStatusPayload(table, user, {
      condition,
      search: typeof req.query.search === 'string' ? sanitizeCsvFilterValue(req.query.search) : undefined,
      buyer: typeof req.query.buyer === 'string' ? req.query.buyer : undefined,
      leader: typeof req.query.leader === 'string' ? req.query.leader : undefined,
      otd: typeof req.query.otd === 'string' ? req.query.otd : undefined,
      fabType: typeof req.query.fabType === 'string' ? req.query.fabType : undefined,
      color: typeof req.query.color === 'string' ? req.query.color : undefined,
      gaugeDia: typeof req.query.gaugeDia === 'string' ? req.query.gaugeDia : undefined,
      fgsm: typeof req.query.fgsm === 'string' ? req.query.fgsm : undefined,
      startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
      page: Number(req.query.page ?? 1),
      pageSize: Number(req.query.pageSize ?? 30),
    });

    const etag = createEtag({
      v: supabaseManager.getVersions()[table],
      t: table,
      u: user.uid,
      p: payload.page,
      c: condition,
      tf: payload.totalFiltered,
      q: req.query.search ?? '',
      b: req.query.buyer ?? '',
      l: req.query.leader ?? '',
      o: req.query.otd ?? '',
      f: req.query.fabType ?? '',
      col: req.query.color ?? '',
      g: req.query.gaugeDia ?? '',
      fg: req.query.fgsm ?? '',
      sd: req.query.startDate ?? '',
      ed: req.query.endDate ?? '',
    });
    res.setHeader('ETag', etag);
    if (req.get('If-None-Match') === etag) {
      res.status(304).end();
      return;
    }
    res.json(payload);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : `Unable to load ${table} status.`,
    });
  }
});

dataRouter.get('/dashboard/v2', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  const rawMode = String(req.query.dateMode ?? 'default');
  const dateMode =
    rawMode === 'single' ||
    rawMode === 'range' ||
    rawMode === 'month' ||
    rawMode === 'year' ||
    rawMode === 'all'
      ? rawMode
      : 'default';
  const singleDate =
    typeof req.query.singleDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.singleDate)
      ? req.query.singleDate
      : undefined;
  const dateFrom =
    typeof req.query.dateFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.dateFrom)
      ? req.query.dateFrom
      : undefined;
  const dateTo =
    typeof req.query.dateTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.dateTo)
      ? req.query.dateTo
      : undefined;
  const month =
    typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
      ? req.query.month
      : undefined;
  const year =
    typeof req.query.year === 'string' && (req.query.year === 'all' || /^\d{4}$/.test(req.query.year))
      ? req.query.year
      : undefined;
  const unit =
    typeof req.query.unit === 'string' && req.query.unit.trim()
      ? sanitizeCsvFilterValue(req.query.unit)
      : undefined;
  const buyer =
    typeof req.query.buyer === 'string' && req.query.buyer.trim()
      ? sanitizeCsvFilterValue(req.query.buyer)
      : undefined;

  const payload = await buildDashboardV2(user, {
    dateMode,
    singleDate,
    dateFrom,
    dateTo,
    month,
    year,
    unit,
    buyer,
  });
  const etag = createEtag({
    v: supabaseManager.getVersions().production_ledger,
    u: user.uid,
    f: payload.filters,
    t: payload.primary.totalProductionKg,
    cm: payload.cardMode,
  });
  res.setHeader('ETag', etag);
  if (req.get('If-None-Match') === etag) {
    res.status(304).end();
    return;
  }
  res.json(payload);
});

dataRouter.get('/otd/summary', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  if (!hasTabAccess(user, 'order_plans')) {
    res.status(403).json({ error: 'Permission denied for Plan Order Followup.' });
    return;
  }
  const rawGroup = String(req.query.groupBy ?? 'team_leader');
  const groupBy: 'team_leader' | 'buyer' | 'order' =
    rawGroup === 'buyer' || rawGroup === 'order' ? rawGroup : 'team_leader';
  const buyer =
    typeof req.query.buyer === 'string' && req.query.buyer.trim()
      ? sanitizeCsvFilterValue(req.query.buyer)
      : undefined;

  const payload = await buildOtdSummary(user, groupBy, buyer);
  const etag = createEtag({
    v: supabaseManager.getVersions().order_plans,
    g: groupBy,
    b: buyer ?? '',
    u: user.uid,
    n: payload.summary.totalOrders,
  });
  res.setHeader('ETag', etag);
  if (req.get('If-None-Match') === etag) {
    res.status(304).end();
    return;
  }
  res.json(payload);
});

dataRouter.get('/kpis/summary', requireAuth, async (req, res) => {
  const user = req.sessionUser!;
  const summary = await buildKpiSummary(user);
  const etag = createEtag({
    v: supabaseManager.getVersions().production_ledger,
    u: user.uid,
    s: summary.source,
    t: summary.totalProductionKg,
  });
  res.setHeader('ETag', etag);
  if (req.get('If-None-Match') === etag) {
    res.status(304).end();
    return;
  }
  res.json(summary);
});

dataRouter.get('/search', requireAuth, async (req, res) => {
  const parsed = QuickSearchSchema.safeParse(req.query);
  if (!parsed.success) {
    res.json({ results: [] });
    return;
  }
  const q = sanitizeCsvFilterValue(parsed.data.q);
  if (!q) {
    res.json({ results: [] });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.json({ results: [] });
    return;
  }

  const user = req.sessionUser!;
  const buyerScope = expandBuyerScope(user.assignedBuyers);
  const results: Array<{
    id: string;
    table: ErpTableName;
    moduleLabel: string;
    title: string;
    subtitle: string;
  }> = [];

  await Promise.all([
    hasTabAccess(user, 'knitting_orders')
      ? (async () => {
          let query = client
            .from('knitting_orders')
            .select('id, order_no, buyer_name, team_leader')
            .or(`order_no.ilike.%${q}%,buyer_name.ilike.%${q}%,team_leader.ilike.%${q}%`)
            .limit(6);
          if (buyerScope) query = query.in('buyer_name', buyerScope);
          const { data } = await query;
          for (const row of (data ?? []) as Array<Record<string, unknown>>) {
            results.push({
              id: String(row.id ?? ''),
              table: 'knitting_orders',
              moduleLabel: 'Knitting Orders',
              title: String(row.order_no ?? row.buyer_name ?? 'Order'),
              subtitle: [row.buyer_name, row.team_leader].filter(Boolean).join(' · '),
            });
          }
        })()
      : Promise.resolve(),
    hasTabAccess(user, 'order_plans')
      ? (async () => {
          let query = client
            .from('order_plans')
            .select('id, ewo, buyer, color')
            .or(`ewo.ilike.%${q}%,buyer.ilike.%${q}%,color.ilike.%${q}%`)
            .limit(6);
          if (buyerScope) query = query.in('buyer', buyerScope);
          const { data } = await query;
          for (const row of (data ?? []) as Array<Record<string, unknown>>) {
            results.push({
              id: String(row.id ?? ''),
              table: 'order_plans',
              moduleLabel: 'Order Plans',
              title: String(row.ewo ?? row.buyer ?? 'Plan'),
              subtitle: [row.buyer, row.color].filter(Boolean).join(' · '),
            });
          }
        })()
      : Promise.resolve(),
    hasTabAccess(user, 'yarn_allocations')
      ? (async () => {
          let query = client
            .from('yarn_allocations')
            .select('id, order_number, buyer, lot_no')
            .or(`order_number.ilike.%${q}%,buyer.ilike.%${q}%,lot_no.ilike.%${q}%`)
            .limit(6);
          if (buyerScope) query = query.in('buyer', buyerScope);
          const { data } = await query;
          for (const row of (data ?? []) as Array<Record<string, unknown>>) {
            results.push({
              id: String(row.id ?? ''),
              table: 'yarn_allocations',
              moduleLabel: 'Yarn Allocations',
              title: String(row.order_number ?? row.lot_no ?? 'Allocation'),
              subtitle: [row.buyer, row.lot_no].filter(Boolean).join(' · '),
            });
          }
        })()
      : Promise.resolve(),
  ]);

  res.json({ results: results.slice(0, 18) });
});

// Separate cached brand assets endpoint reading existing single-row system_settings (company_logo / my_logo)
dataRouter.get('/assets/brand/:kind', async (req, res) => {
  const column = req.params.kind === 'avatar' ? 'my_logo' : 'company_logo';
  res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');

  const client = supabaseManager.getClient();
  if (client) {
    try {
      const { data } = await client
        .from('system_settings')
        .select(`${column}, updated_at`)
        .limit(1)
        .maybeSingle();

      const row = data as Record<string, unknown> | null;
      const value = row?.[column];
      if (typeof value === 'string' && value.startsWith('data:image/')) {
        const match = value.match(/^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,(.+)$/);
        if (match) {
          const mime = match[1];
          const buf = Buffer.from(match[2], 'base64');
          const etag = createEtag(`${column}:${String(row?.updated_at ?? buf.length)}`);
          res.setHeader('ETag', etag);
          if (req.get('If-None-Match') === etag) {
            res.status(304).end();
            return;
          }
          res.type(mime).send(buf);
          return;
        }
      }
    } catch {
      // Fall through to clean geometric SVG mark
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
    <rect width="64" height="64" rx="14" fill="#0f766e"/>
    <path d="M18 22h28M18 32h20M18 42h28" stroke="#f8fafc" stroke-width="4.5" stroke-linecap="round"/>
  </svg>`;
  res.type('image/svg+xml').send(svg);
});

interface PortalMetricsPayload {
  configured: boolean;
  framesSynced: number | null;
  dailyOutputKg: number | null;
  dailyDate: string | null;
  otdPct: number | null;
  yarnAllocationLines: number | null;
  activeOrders: number | null;
  generatedAt: string;
}

let portalMetricsCache: { version: string; expiresAt: number; data: PortalMetricsPayload } | null =
  null;

function numOrZero(v: unknown): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

// Public anonymous aggregate metrics for the landing portal (zero PII, zero row data, zero secrets)
dataRouter.get('/public/portal-metrics', async (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  const client = supabaseManager.getClient();
  if (!client) {
    res.json({
      configured: false,
      framesSynced: null,
      dailyOutputKg: null,
      dailyDate: null,
      otdPct: null,
      yarnAllocationLines: null,
      activeOrders: null,
      generatedAt: new Date().toISOString(),
    } satisfies PortalMetricsPayload);
    return;
  }

  const v = supabaseManager.getVersions();
  const verKey = `${v.production_ledger}|${v.factory_units}|${v.order_plans}|${v.yarn_allocations}|${v.knitting_orders}`;
  if (portalMetricsCache && portalMetricsCache.version === verKey && portalMetricsCache.expiresAt > Date.now()) {
    const etag = createEtag({ verKey, ts: portalMetricsCache.data.generatedAt });
    res.setHeader('ETag', etag);
    if (req.get('If-None-Match') === etag) {
      res.status(304).end();
      return;
    }
    res.json(portalMetricsCache.data);
    return;
  }

  try {
    const [unitCols, ledgerCols] = await Promise.all([
      supabaseManager.discoverExistingColumns('factory_units', ['total_machine', 'production_capacity']),
      supabaseManager.discoverExistingColumns('production_ledger', [
        'date',
        'floor',
        'total_production',
        'bulk_prod',
        'sample_prod',
        'shift_a',
        'shift_b',
        'shift_c',
        'active_mc',
        'idle_mc',
        'running_mc',
        'total_mc',
      ]),
    ]);

    const [unitsRes, ledgerRes, otdRes, yarnCountRes, orderCountRes] = await Promise.all([
      unitCols.length
        ? client.from('factory_units').select(unitCols.join(', ')).limit(200)
        : Promise.resolve({ data: [] as unknown[] }),
      ledgerCols.includes('date')
        ? client
            .from('production_ledger')
            .select(ledgerCols.join(', '))
            .order('date', { ascending: false })
            .limit(120)
        : Promise.resolve({ data: [] as unknown[] }),
      client
        .from('order_plans')
        .select('knit_end_otd, knit_start_otd')
        .limit(3000),
      client.from('yarn_allocations').select('id', { count: 'exact', head: true }),
      client.from('knitting_orders').select('id', { count: 'exact', head: true }),
    ]);

    // 1. Frames Synced (total machines across factory units, fallback to latest-day active+idle from ledger)
    let framesSynced = 0;
    const unitRows = (unitsRes.data ?? []) as Array<Record<string, unknown>>;
    for (const u of unitRows) {
      framesSynced += numOrZero(u.total_machine);
    }

    // 2. Latest Daily Output Kg using canonical total_production precedence
    const ledgerRows = (ledgerRes.data ?? []) as Array<Record<string, unknown>>;
    let dailyDate: string | null = null;
    let dailyOutputKg = 0;
    let latestLedgerMachines = 0;
    if (ledgerRows.length > 0) {
      const uniqueDates = Array.from(
        new Set(
          ledgerRows
            .map((r) => String(r.date ?? '').slice(0, 10))
            .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
        )
      )
        .sort()
        .reverse();

      for (const candidateDate of uniqueDates) {
        const dayRows = ledgerRows.filter((r) => String(r.date ?? '').slice(0, 10) === candidateDate);
        let daySum = 0;
        let dayMc = 0;
        for (const r of dayRows) {
          const explicitTotal = numOrZero(r.total_production);
          const shiftSum = numOrZero(r.shift_a) + numOrZero(r.shift_b) + numOrZero(r.shift_c);
          const bulkSample = numOrZero(r.bulk_prod) + numOrZero(r.sample_prod);
          daySum += explicitTotal > 0 ? explicitTotal : shiftSum > 0 ? shiftSum : bulkSample;

          const mcTotal = numOrZero(r.total_mc);
          const mcSum = (numOrZero(r.active_mc) || numOrZero(r.running_mc)) + numOrZero(r.idle_mc);
          dayMc += mcTotal > 0 ? mcTotal : mcSum;
        }
        if (daySum > 0) {
          dailyDate = candidateDate;
          dailyOutputKg = daySum;
          latestLedgerMachines = dayMc;
          break;
        }
      }
    }
    if (framesSynced <= 0 && latestLedgerMachines > 0) {
      framesSynced = latestLedgerMachines;
    }

    // 3. OTD % from order_plans (matching shared/knittingStatusEngine.ts Passed / Failed states)
    const otdRows = (otdRes.data ?? []) as Array<Record<string, unknown>>;
    let otdEvaluated = 0;
    let otdOnTime = 0;
    const classifyOtd = (val: unknown): 'passed' | 'failed' | 'pending' => {
      const s = String(val ?? '').trim().toLowerCase();
      if (!s || s === 'pending' || s === '-' || s === '—' || s === 'n/a') return 'pending';
      if (
        s === 'passed' ||
        s === 'pass' ||
        s.includes('on time') ||
        s.includes('ontime') ||
        s === 'ok' ||
        s === 'yes' ||
        s === 'achieved' ||
        s === 'early'
      ) {
        return 'passed';
      }
      if (
        s === 'failed' ||
        s === 'fail' ||
        s.includes('delay') ||
        s.includes('late') ||
        s.includes('overdue') ||
        s === 'no'
      ) {
        return 'failed';
      }
      return 'pending';
    };
    for (const r of otdRows) {
      const status = classifyOtd(r.knit_end_otd);
      if (status === 'pending') continue;
      otdEvaluated += 1;
      if (status === 'passed') otdOnTime += 1;
    }
    const otdPct =
      otdEvaluated > 0 ? Math.round((otdOnTime / otdEvaluated) * 1000) / 10 : null;

    const payload: PortalMetricsPayload = {
      configured: true,
      framesSynced: framesSynced > 0 ? Math.round(framesSynced) : null,
      dailyOutputKg: dailyOutputKg > 0 ? Math.round(dailyOutputKg) : null,
      dailyDate,
      otdPct,
      yarnAllocationLines: typeof yarnCountRes.count === 'number' ? yarnCountRes.count : null,
      activeOrders: typeof orderCountRes.count === 'number' ? orderCountRes.count : null,
      generatedAt: new Date().toISOString(),
    };

    portalMetricsCache = {
      version: verKey,
      expiresAt: Date.now() + 60 * 1000,
      data: payload,
    };

    const etag = createEtag({ verKey, ts: payload.generatedAt });
    res.setHeader('ETag', etag);
    res.json(payload);
  } catch {
    res.json({
      configured: true,
      framesSynced: null,
      dailyOutputKg: null,
      dailyDate: null,
      otdPct: null,
      yarnAllocationLines: null,
      activeOrders: null,
      generatedAt: new Date().toISOString(),
    } satisfies PortalMetricsPayload);
  }
});

// Lightweight settings endpoint (strips heavy base64 logo blobs)
dataRouter.get('/settings', requireAuth, async (_req, res) => {
  const client = supabaseManager.getClient();
  if (!client) {
    res.json({
      settings: { company_name: 'Epyllion Knitex Ltd.', erp_edition: 'V2 Production Console' },
      logoUrl: '/api/assets/brand/logo',
    });
    return;
  }

  try {
    const { data, error } = await client
      .from('system_settings')
      .select('id, reject_threshold, max_idle_machines, alarm_email, updated_at')
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      res.json({
        settings: { company_name: 'Epyllion Knitex Ltd.' },
        logoUrl: '/api/assets/brand/logo',
      });
      return;
    }

    const row = data as Record<string, unknown>;
    res.json({
      settings: {
        company_name: 'Epyllion Knitex Ltd.',
        reject_threshold: String(row.reject_threshold ?? ''),
        max_idle_machines: String(row.max_idle_machines ?? ''),
        alarm_email: String(row.alarm_email ?? ''),
      },
      logoUrl: '/api/assets/brand/logo',
    });
  } catch {
    res.status(500).json({ error: 'Unable to load settings.' });
  }
});

dataRouter.patch('/settings', requireAuth, async (req, res) => {
  if (req.sessionUser!.role !== 'admin') {
    res.status(403).json({ error: 'Only administrators can update system settings.' });
    return;
  }
  const parsed = SettingPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid setting payload.' });
    return;
  }
  const allowedCols = new Set(['reject_threshold', 'max_idle_machines', 'alarm_email']);
  if (!allowedCols.has(parsed.data.key)) {
    res.status(400).json({ error: 'Unsupported setting key.' });
    return;
  }
  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const { data: existing } = await client.from('system_settings').select('id').limit(1).maybeSingle();
  if (!existing) {
    res.status(404).json({ error: 'Settings record not found.' });
    return;
  }
  const { error } = await client
    .from('system_settings')
    .update({ [parsed.data.key]: parsed.data.value, updated_at: new Date().toISOString() })
    .eq('id', (existing as Record<string, unknown>).id);
  if (error) {
    res.status(500).json({ error: 'Failed to save setting.' });
    return;
  }
  supabaseManager.bumpTableVersion('system_settings');
  await writeAuditLog({
    actorUid: req.sessionUser!.uid,
    action: 'settings.update',
    entity: 'system_settings',
    entityId: parsed.data.key,
  });
  res.json({ ok: true });
});

dataRouter.get('/tables/:table', requireAuth, async (req, res) => {
  const tableCheck = TableNameSchema.safeParse(req.params.table);
  if (!tableCheck.success) {
    res.status(404).json({ error: 'Unknown table resource.' });
    return;
  }
  const table = tableCheck.data;
  const user = req.sessionUser!;

  if (table === 'users' || table === 'activity_logs') {
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
  } else if (!hasTabAccess(user, table)) {
    res.status(403).json({ error: 'You do not have permission to view this module.' });
    return;
  }

  const qParsed = TableListQuerySchema.safeParse(req.query);
  if (!qParsed.success) {
    res.status(400).json({ error: qParsed.error.issues[0]?.message || 'Invalid query parameters.' });
    return;
  }
  const q = qParsed.data;
  const moduleDef = ERP_MODULES.find((m) => m.table === table);
  const projectedCols = [...TABLE_PROJECTIONS[table]];
  const version = supabaseManager.getVersions()[table] || '0';

  const client = supabaseManager.getClient();
  if (!client) {
    res.json({
      table,
      rows: [],
      total: 0,
      page: q.page,
      pageSize: q.pageSize,
      cursor: null,
      version,
      columnsProjected: projectedCols,
      deltaMode: Boolean(q.cursor),
      unconfigured: true,
    });
    return;
  }

  try {
    const safeCols = await supabaseManager.resolveSafeColumns(table, projectedCols);
    const safeSet = new Set(safeCols);

    let query = client.from(table).select(safeCols.join(', '), { count: 'exact' });

    const unitCol = moduleDef?.unitScopeColumn;
    const buyerCol = moduleDef?.buyerScopeColumn;
    const dateCol = moduleDef?.dateColumn;

    const unitScope = unitCol && safeSet.has(unitCol) ? expandUnitScope(user.assignedUnits) : null;
    const buyerScope = buyerCol && safeSet.has(buyerCol) ? expandBuyerScope(user.assignedBuyers) : null;
    if (unitScope && unitCol) query = query.in(unitCol, unitScope);
    if (buyerScope && buyerCol) query = query.in(buyerCol, buyerScope);

    if (q.floor && unitCol && safeSet.has(unitCol)) {
      query = query.ilike(unitCol, `%${sanitizeCsvFilterValue(q.floor)}%`);
    }
    if (q.buyer && buyerCol && safeSet.has(buyerCol)) {
      query = query.ilike(buyerCol, `%${sanitizeCsvFilterValue(q.buyer)}%`);
    }
    if (q.dateFrom && dateCol && safeSet.has(dateCol)) {
      query = query.gte(dateCol, q.dateFrom);
    }
    if (q.dateTo && dateCol && safeSet.has(dateCol)) {
      query = query.lte(dateCol, q.dateTo);
    }
    if (q.cursor && safeSet.has('updated_at')) {
      query = query.gt('updated_at', q.cursor);
    }
    if (q.search && moduleDef?.searchColumns && moduleDef.searchColumns.length > 0) {
      const safeSearch = sanitizeCsvFilterValue(q.search);
      const validSearchCols = moduleDef.searchColumns.filter((col) => safeSet.has(col));
      if (safeSearch && validSearchCols.length > 0) {
        query = query.or(validSearchCols.map((col) => `${col}.ilike.%${safeSearch}%`).join(','));
      }
    }

    const sortCol =
      q.sortBy && safeSet.has(q.sortBy)
        ? q.sortBy
        : moduleDef?.defaultSortColumn && safeSet.has(moduleDef.defaultSortColumn)
        ? moduleDef.defaultSortColumn
        : safeCols[0];

    const from = (q.page - 1) * q.pageSize;
    const to = from + q.pageSize - 1;

    query = query.order(sortCol, { ascending: q.sortDir === 'asc' }).range(from, to);

    const { data, error, count } = await query;
    if (error) {
      res.status(500).json({ error: `Failed to read ${table}.` });
      return;
    }

    const rows = (data ?? []) as unknown as Record<string, unknown>[];
    let nextCursor: string | null = q.cursor ?? null;
    for (const r of rows) {
      const ts = typeof r.updated_at === 'string' ? r.updated_at : null;
      if (ts && (!nextCursor || ts > nextCursor)) nextCursor = ts;
    }

    const responseBody = {
      table,
      rows,
      total: count ?? rows.length,
      page: q.page,
      pageSize: q.pageSize,
      cursor: nextCursor,
      version,
      columnsProjected: safeCols,
      deltaMode: Boolean(q.cursor),
    };

    const etag = createEtag({ v: version, p: q.page, ps: q.pageSize, s: q.search, total: count });
    res.setHeader('ETag', etag);
    if (req.get('If-None-Match') === etag && !q.cursor) {
      res.status(304).end();
      return;
    }
    res.json(responseBody);
  } catch {
    res.status(500).json({ error: `Unable to query ${table}.` });
  }
});

dataRouter.get('/tables/:table/:id', requireAuth, async (req, res) => {
  const tableCheck = TableNameSchema.safeParse(req.params.table);
  if (!tableCheck.success) {
    res.status(404).json({ error: 'Unknown table resource.' });
    return;
  }
  const table = tableCheck.data;
  const user = req.sessionUser!;
  if (table === 'users' || table === 'activity_logs') {
    if (user.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
  } else if (!hasTabAccess(user, table)) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const safeCols = await supabaseManager.resolveSafeColumns(table, TABLE_PROJECTIONS[table]);
  const { data, error } = await client
    .from(table)
    .select(safeCols.join(', '))
    .eq('id', req.params.id)
    .maybeSingle();

  if (error || !data) {
    res.status(404).json({ error: 'Record not found.' });
    return;
  }
  res.json({ record: data });
});

dataRouter.post('/tables/:table', requireAuth, async (req, res) => {
  const tableCheck = TableNameSchema.safeParse(req.params.table);
  if (!tableCheck.success) {
    res.status(404).json({ error: 'Unknown table resource.' });
    return;
  }
  const table = tableCheck.data;
  const user = req.sessionUser!;
  if (table === 'users' || table === 'activity_logs' || table === 'system_settings') {
    res.status(403).json({ error: 'Use the dedicated admin endpoint for this resource.' });
    return;
  }
  if (!hasTabAccess(user, table) || user.role === 'viewer') {
    res.status(403).json({ error: 'Write permission denied.' });
    return;
  }
  const bodyCheck = RecordPayloadSchema.safeParse(req.body);
  if (!bodyCheck.success) {
    res.status(400).json({ error: bodyCheck.error.issues[0]?.message || 'Invalid record payload.' });
    return;
  }

  const allowedCols = new Set(TABLE_PROJECTIONS[table]);
  const sanitized: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const [k, v] of Object.entries(bodyCheck.data)) {
    if (k !== 'id' && allowedCols.has(k)) sanitized[k] = v;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const { data, error } = await client
    .from(table)
    .insert(sanitized)
    .select(TABLE_PROJECTIONS[table].join(', '))
    .single();

  if (error) {
    res.status(500).json({ error: 'Failed to create record.' });
    return;
  }
  supabaseManager.bumpTableVersion(table);
  await writeAuditLog({
    actorUid: user.uid,
    action: `${table}.create`,
    entity: table,
    entityId: String((data as unknown as Record<string, unknown>)?.id ?? ''),
  });
  res.status(201).json({ record: data });
});

dataRouter.patch('/tables/:table/:id', requireAuth, async (req, res) => {
  const tableCheck = TableNameSchema.safeParse(req.params.table);
  if (!tableCheck.success) {
    res.status(404).json({ error: 'Unknown table resource.' });
    return;
  }
  const table = tableCheck.data;
  const user = req.sessionUser!;
  if (table === 'users' || table === 'activity_logs' || table === 'system_settings') {
    res.status(403).json({ error: 'Use the dedicated admin endpoint for this resource.' });
    return;
  }
  if (!hasTabAccess(user, table) || user.role === 'viewer') {
    res.status(403).json({ error: 'Update permission denied.' });
    return;
  }
  const bodyCheck = RecordPayloadSchema.safeParse(req.body);
  if (!bodyCheck.success) {
    res.status(400).json({ error: bodyCheck.error.issues[0]?.message || 'Invalid update payload.' });
    return;
  }

  const allowedCols = new Set(TABLE_PROJECTIONS[table]);
  const sanitized: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const [k, v] of Object.entries(bodyCheck.data)) {
    if (k !== 'id' && allowedCols.has(k)) sanitized[k] = v;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const { data, error } = await client
    .from(table)
    .update(sanitized)
    .eq('id', req.params.id)
    .select(TABLE_PROJECTIONS[table].join(', '))
    .maybeSingle();

  if (error || !data) {
    res.status(404).json({ error: 'Record not found or update failed.' });
    return;
  }
  supabaseManager.bumpTableVersion(table);
  await writeAuditLog({
    actorUid: user.uid,
    action: `${table}.update`,
    entity: table,
    entityId: req.params.id,
  });
  res.json({ record: data });
});

dataRouter.delete('/tables/:table/:id', requireAuth, async (req, res) => {
  const tableCheck = TableNameSchema.safeParse(req.params.table);
  if (!tableCheck.success) {
    res.status(404).json({ error: 'Unknown table resource.' });
    return;
  }
  const table = tableCheck.data;
  const user = req.sessionUser!;
  if (user.role !== 'admin' && user.role !== 'manager') {
    res.status(403).json({ error: 'Only administrators or managers can delete records.' });
    return;
  }
  if (table === 'users' || table === 'activity_logs' || table === 'system_settings') {
    res.status(403).json({ error: 'Direct deletion is disabled for system tables.' });
    return;
  }

  const client = supabaseManager.getClient();
  if (!client) {
    res.status(503).json({ error: 'Database is not connected.' });
    return;
  }

  const { error } = await client.from(table).delete().eq('id', req.params.id);
  if (error) {
    res.status(500).json({ error: 'Failed to delete record.' });
    return;
  }
  supabaseManager.bumpTableVersion(table);
  await writeAuditLog({
    actorUid: user.uid,
    action: `${table}.delete`,
    entity: table,
    entityId: req.params.id,
  });
  res.json({ ok: true });
});
