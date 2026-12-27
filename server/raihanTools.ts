import {
  ESL_EXT_2_SPEC,
  canonicalizeUnitCode,
  getUnitFilterVariants,
} from '../shared/constants.ts';
import type { RaihanToolCard, SessionUser } from '../shared/types.ts';
import { expandBuyerScope, expandUnitScope, hasTabAccess } from './authMiddleware.ts';
import { buildDashboardV2, buildOtdSummary } from './dashboardService.ts';
import { supabaseManager } from './supabaseManager.ts';

export const RAIHAN_TOOL_DECLARATIONS = [
  {
    type: 'function' as const,
    name: 'get_missing_production_updates',
    description:
      'Find missing daily production ledger dates per factory unit. Strictly obeys actual ledger dates and unit launch cutoff dates (ESL-EXT-2 launches 2026-11-01; deduplicates legacy ESL-EXT-1).',
    parameters: {
      type: 'object',
      properties: {
        daysBack: {
          type: 'number',
          description: 'How many recent calendar days to check (default 30, max 120).',
        },
        unit: {
          type: 'string',
          description: 'Optional specific unit name to inspect (e.g. ESL-EXT-2, EKL, EFL).',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_unit_production_report',
    description:
      'Return real daily/period production Kg, target Kg, achievement %, running/idle/total machines, efficiency %, and reject/loss % by factory unit.',
    parameters: {
      type: 'object',
      properties: {
        dateFrom: { type: 'string', description: 'Optional YYYY-MM-DD start date.' },
        dateTo: { type: 'string', description: 'Optional YYYY-MM-DD end date.' },
        unit: { type: 'string', description: 'Optional factory unit code.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_order_status',
    description:
      'Look up a specific order/EWO across Plan Order Followup, Running Orders, Textile Close By PMC, Yarn Allocations, Grey Fabric Stock, and Grey Yarn Stock.',
    parameters: {
      type: 'object',
      properties: {
        orderNo: {
          type: 'string',
          description: 'Order number or EWO code (exact or partial match).',
        },
      },
      required: ['orderNo'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_otd_summary',
    description:
      'Get real on-time delivery (OTD) summary grouped by team leader, buyer, or order from order_plans.',
    parameters: {
      type: 'object',
      properties: {
        groupBy: {
          type: 'string',
          enum: ['team_leader', 'buyer', 'order'],
          description: 'Grouping level for OTD rollup.',
        },
        buyer: {
          type: 'string',
          description: 'Optional buyer name filter.',
        },
      },
      required: ['groupBy'],
    },
  },
  {
    type: 'function' as const,
    name: 'get_inventory_summary',
    description:
      'Get real Grey Fabric Stock or Grey Yarn Stock totals and top items filtered by optional buyer or order number.',
    parameters: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: ['grey_fabric', 'grey_yarn'],
          description: 'Inventory table type to query.',
        },
        buyer: { type: 'string', description: 'Optional buyer filter.' },
        orderNo: { type: 'string', description: 'Optional order number filter.' },
      },
      required: ['type'],
    },
  },
  {
    type: 'function' as const,
    name: 'forecast_order_completion',
    description:
      'Compute a pace-based completion ETA for an order using recent actual output and remaining balance from knitting_orders and order_plans.',
    parameters: {
      type: 'object',
      properties: {
        orderNo: { type: 'string', description: 'Order number or EWO to forecast.' },
      },
      required: ['orderNo'],
    },
  },
];

export const TOOL_STATUS_LABELS: Record<string, string> = {
  get_missing_production_updates: 'Checking missing dates in Production Ledger...',
  get_unit_production_report: 'Analyzing Unit Production & Efficiency...',
  get_order_status: 'Querying Order across 6 ERP tables...',
  get_otd_summary: 'Calculating OTD rollup from Order Plans...',
  get_inventory_summary: 'Querying Grey Fabric & Yarn Stock...',
  forecast_order_completion: 'Calculating pace-based order completion ETA...',
};

export interface ExecutedToolResult {
  output: Record<string, unknown>;
  card?: RaihanToolCard;
  sourceLabel: string;
}

function n(v: unknown): number {
  const num = Number(v ?? 0);
  return Number.isFinite(num) ? num : 0;
}

function cleanFilter(raw: unknown): string {
  return String(raw ?? '').replace(/[%,()*]/g, '').trim();
}

export async function executeRaihanTool(
  name: string,
  rawArgs: Record<string, unknown> | undefined,
  user: SessionUser
): Promise<ExecutedToolResult> {
  const args = rawArgs ?? {};
  const client = supabaseManager.getClient();
  if (!client) {
    return {
      output: { error: 'Database connection is currently unavailable.' },
      sourceLabel: 'System',
    };
  }

  const unitScope = expandUnitScope(user.assignedUnits);
  const buyerScope = expandBuyerScope(user.assignedBuyers);

  switch (name) {
    case 'get_missing_production_updates': {
      if (!hasTabAccess(user, 'production_ledger')) {
        return {
          output: { error: 'Access denied: Production Ledger permission required.' },
          sourceLabel: 'RBAC Policy',
        };
      }
      const daysBack = Math.min(120, Math.max(7, Math.round(n(args.daysBack) || 30)));
      const requestedUnit = args.unit ? canonicalizeUnitCode(String(args.unit)) : null;

      if (requestedUnit && unitScope) {
        const allowedSet = new Set(unitScope.map((u) => canonicalizeUnitCode(u)));
        if (!allowedSet.has(requestedUnit)) {
          return {
            output: { error: `Access denied: ${requestedUnit} is outside your assigned units.` },
            sourceLabel: 'RBAC Policy',
          };
        }
      }

      const [unitsRes, ledgerRes] = await Promise.all([
        client.from('factory_units').select('unit_name').order('display_order', { ascending: true }),
        client
          .from('production_ledger')
          .select('date, unit, floor')
          .order('date', { ascending: false })
          .limit(2000),
      ]);

      const rows = (ledgerRes.data ?? []) as Array<{ date?: string; unit?: string; floor?: string }>;
      const allDates = rows.map((r) => String(r.date ?? '').slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
      const latestLedgerDate = allDates.sort().slice(-1)[0] || new Date().toISOString().slice(0, 10);

      const expectedDates: string[] = [];
      const endDate = new Date(`${latestLedgerDate}T00:00:00Z`);
      for (let i = 0; i < daysBack; i++) {
        const d = new Date(endDate);
        d.setUTCDate(endDate.getUTCDate() - i);
        expectedDates.push(d.toISOString().slice(0, 10));
      }
      expectedDates.reverse();

      const targetUnits = new Set<string>();
      for (const u of (unitsRes.data ?? []) as Array<{ unit_name?: string }>) {
        if (u.unit_name) targetUnits.add(canonicalizeUnitCode(u.unit_name));
      }
      for (const r of rows) {
        const name = r.floor || r.unit;
        if (name) targetUnits.add(canonicalizeUnitCode(name));
      }

      let unitList = Array.from(targetUnits).filter((u) => u && u !== 'UNASSIGNED');
      if (unitScope) {
        const allowedCanon = new Set(unitScope.map((u) => canonicalizeUnitCode(u)));
        unitList = unitList.filter((u) => allowedCanon.has(u));
      }
      if (requestedUnit) {
        unitList = unitList.filter((u) => u === requestedUnit);
      }

      const seenByUnit = new Map<string, Set<string>>();
      for (const r of rows) {
        const canon = canonicalizeUnitCode(r.floor ?? r.unit);
        const dt = String(r.date ?? '').slice(0, 10);
        if (!dt) continue;
        const set = seenByUnit.get(canon) ?? new Set<string>();
        set.add(dt);
        seenByUnit.set(canon, set);
      }

      const summaryRows = unitList.sort().map((u) => {
        const present = seenByUnit.get(u) ?? new Set<string>();
        const cutoff = u === ESL_EXT_2_SPEC.code ? ESL_EXT_2_SPEC.launchCutoffDate : null;
        const missingDates = expectedDates.filter((d) => {
          if (cutoff && d < cutoff) return false;
          return !present.has(d);
        });
        return {
          unit: u,
          missingDates,
          totalMissingDays: missingDates.length,
          launchCutoff: cutoff,
        };
      });

      return {
        output: {
          referenceEndDate: latestLedgerDate,
          daysChecked: daysBack,
          eslExt2Cutoff: ESL_EXT_2_SPEC.launchCutoffDate,
          units: summaryRows,
        },
        card: {
          type: 'missing_updates',
          title: 'Missing Production Updates',
          subtitle: `Checked ${daysBack} days up to ${latestLedgerDate} · ESL-EXT-2 cutoff ${ESL_EXT_2_SPEC.launchCutoffDate}`,
          source: 'production_ledger + factory_units',
          data: { referenceEndDate: latestLedgerDate, daysChecked: daysBack, units: summaryRows },
        },
        sourceLabel: `production_ledger (up to ${latestLedgerDate})`,
      };
    }

    case 'get_unit_production_report': {
      if (!hasTabAccess(user, 'production_ledger') && !hasTabAccess(user, 'dashboard')) {
        return {
          output: { error: 'Access denied: Dashboard or Production Ledger permission required.' },
          sourceLabel: 'RBAC Policy',
        };
      }
      const dateFrom = typeof args.dateFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dateFrom) ? args.dateFrom : undefined;
      const dateTo = typeof args.dateTo === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.dateTo) ? args.dateTo : undefined;
      const unit = typeof args.unit === 'string' ? args.unit.trim() : undefined;

      const payload = await buildDashboardV2(user, { dateFrom, dateTo, unit });
      return {
        output: {
          filters: payload.filters,
          primary: payload.primary,
          summaryTrio: payload.summaryTrio,
          units: payload.byUnit,
          eslExt2: payload.eslExt2,
        },
        card: {
          type: 'unit_report',
          title: unit ? `Unit Report — ${canonicalizeUnitCode(unit)}` : 'Production Performance Summary',
          subtitle:
            dateFrom || dateTo
              ? `${dateFrom ?? 'Start'} to ${dateTo ?? 'Latest'}`
              : 'All available scoped dates',
          source: 'production_ledger + factory_units',
          data: {
            primary: payload.primary,
            summaryTrio: payload.summaryTrio,
            units: payload.byUnit.slice(0, 10),
          },
        },
        sourceLabel: 'production_ledger + factory_units',
      };
    }

    case 'get_order_status': {
      const orderNo = cleanFilter(args.orderNo);
      if (!orderNo) {
        return { output: { error: 'Order number is required.' }, sourceLabel: 'Validation' };
      }

      const [planRes, knitRes, pmcRes, yarnRes, greyRes, greyYarnRes] = await Promise.all([
        hasTabAccess(user, 'order_plans')
          ? (() => {
              let q = client
                .from('order_plans')
                .select('ewo, buyer, color, knit_start, knit_end, target, knit_pro, knit_bal, knit_start_otd, knit_end_otd, knit_team_leaders')
                .ilike('ewo', `%${orderNo}%`)
                .limit(5);
              if (buyerScope) q = q.in('buyer', buyerScope);
              return q;
            })()
          : Promise.resolve({ data: [] }),
        hasTabAccess(user, 'knitting_orders')
          ? (() => {
              let q = client
                .from('knitting_orders')
                .select('order_no, buyer_name, team_leader, req_qty, grey_qty, production, knit_balance, knit_start_date, knit_end_date')
                .ilike('order_no', `%${orderNo}%`)
                .limit(5);
              if (buyerScope) q = q.in('buyer_name', buyerScope);
              return q;
            })()
          : Promise.resolve({ data: [] }),
        hasTabAccess(user, 'textile_close_pmc')
          ? (() => {
              let q = client
                .from('textile_close_pmc')
                .select('order_no, buyer_name, status, req_qty, production, knit_bal, closed_date')
                .ilike('order_no', `%${orderNo}%`)
                .limit(5);
              if (buyerScope) q = q.in('buyer_name', buyerScope);
              return q;
            })()
          : Promise.resolve({ data: [] }),
        hasTabAccess(user, 'yarn_allocations')
          ? (() => {
              let q = client
                .from('yarn_allocations')
                .select('order_number, buyer, yarn_rq_qty, allocated_qty, balance, allocation_status')
                .ilike('order_number', `%${orderNo}%`)
                .limit(8);
              if (buyerScope) q = q.in('buyer', buyerScope);
              return q;
            })()
          : Promise.resolve({ data: [] }),
        hasTabAccess(user, 'grey_stock_summary')
          ? (() => {
              let q = client
                .from('grey_stock_summary')
                .select('order_no, buyer_name, owner_unit, stock_qty, net_received_qty, net_issued_qty, status')
                .ilike('order_no', `%${orderNo}%`)
                .limit(8);
              if (unitScope) q = q.in('owner_unit', unitScope);
              if (buyerScope) q = q.in('buyer_name', buyerScope);
              return q;
            })()
          : Promise.resolve({ data: [] }),
        hasTabAccess(user, 'grey_yarn_stock')
          ? (() => {
              let q = client
                .from('grey_yarn_stock')
                .select('order_no, buyer_name, total_stock_qty, total_received, total_issued')
                .ilike('order_no', `%${orderNo}%`)
                .limit(8);
              if (buyerScope) q = q.in('buyer_name', buyerScope);
              return q;
            })()
          : Promise.resolve({ data: [] }),
      ]);

      const plan = ((planRes.data ?? []) as Array<Record<string, unknown>>)[0] ?? null;
      const knit = ((knitRes.data ?? []) as Array<Record<string, unknown>>)[0] ?? null;
      const pmcRows = (pmcRes.data ?? []) as Array<Record<string, unknown>>;
      const yarnRows = (yarnRes.data ?? []) as Array<Record<string, unknown>>;
      const greyRows = (greyRes.data ?? []) as Array<Record<string, unknown>>;
      const greyYarnRows = (greyYarnRes.data ?? []) as Array<Record<string, unknown>>;

      const sumCol = (rows: Array<Record<string, unknown>>, col: string) =>
        rows.reduce((acc, r) => acc + n(r[col]), 0);

      const cardData = {
        orderNo: String(knit?.order_no ?? plan?.ewo ?? orderNo),
        buyer: String(knit?.buyer_name ?? plan?.buyer ?? yarnRows[0]?.buyer ?? '—'),
        teamLeader: String(knit?.team_leader ?? plan?.knit_team_leaders ?? '—'),
        reqQtyKg: n(knit?.req_qty ?? plan?.target),
        producedKg: n(knit?.production ?? plan?.knit_pro),
        balanceKg: n(knit?.knit_balance ?? plan?.knit_bal),
        knitStart: String(knit?.knit_start_date ?? plan?.knit_start ?? '—'),
        knitEnd: String(knit?.knit_end_date ?? plan?.knit_end ?? '—'),
        startOtd: String(plan?.knit_start_otd ?? '—'),
        endOtd: String(plan?.knit_end_otd ?? '—'),
        yarnAllocatedKg: sumCol(yarnRows, 'allocated_qty'),
        yarnBalanceKg: sumCol(yarnRows, 'balance'),
        greyStockKg: sumCol(greyRows, 'stock_qty'),
        greyYarnStockKg: sumCol(greyYarnRows, 'total_stock_qty'),
        pmcStatus: String(pmcRows[0]?.status ?? (pmcRows.length > 0 ? 'Closed' : 'Open')),
        found: Boolean(plan || knit || pmcRows.length || yarnRows.length || greyRows.length || greyYarnRows.length),
      };

      return {
        output: {
          ...cardData,
          counts: {
            order_plans: planRes.data?.length ?? 0,
            knitting_orders: knitRes.data?.length ?? 0,
            textile_close_pmc: pmcRows.length,
            yarn_allocations: yarnRows.length,
            grey_stock_summary: greyRows.length,
            grey_yarn_stock: greyYarnRows.length,
          },
        },
        card: {
          type: 'order_card',
          title: `Order ${cardData.orderNo}`,
          subtitle: `${cardData.buyer} · TL: ${cardData.teamLeader}`,
          source: '6 ERP tables',
          data: cardData,
        },
        sourceLabel: 'order_plans + knitting_orders + pmc + yarn + grey stock',
      };
    }

    case 'get_otd_summary': {
      if (!hasTabAccess(user, 'order_plans')) {
        return {
          output: { error: 'Access denied: Plan Order Followup permission required.' },
          sourceLabel: 'RBAC Policy',
        };
      }
      const groupBy =
        args.groupBy === 'buyer' || args.groupBy === 'order' ? args.groupBy : 'team_leader';
      const buyer = typeof args.buyer === 'string' ? cleanFilter(args.buyer) : undefined;
      const otd = await buildOtdSummary(user, groupBy, buyer);
      return {
        output: {
          groupBy: otd.groupBy,
          summary: otd.summary,
          rows: otd.rows.slice(0, 12),
        },
        card: {
          type: 'otd_table',
          title: `OTD Summary by ${groupBy.replace('_', ' ')}`,
          subtitle: `${otd.summary.totalOrders} orders · ${otd.summary.overdueOrders} overdue`,
          source: 'order_plans',
          data: {
            groupBy: otd.groupBy,
            summary: otd.summary,
            rows: otd.rows.slice(0, 10),
          },
        },
        sourceLabel: 'order_plans',
      };
    }

    case 'get_inventory_summary': {
      const invType = args.type === 'grey_yarn' ? 'grey_yarn' : 'grey_fabric';
      const table = invType === 'grey_yarn' ? 'grey_yarn_stock' : 'grey_stock_summary';
      if (!hasTabAccess(user, table)) {
        return {
          output: { error: `Access denied: ${table} permission required.` },
          sourceLabel: 'RBAC Policy',
        };
      }
      const buyer = typeof args.buyer === 'string' ? cleanFilter(args.buyer) : '';
      const orderNo = typeof args.orderNo === 'string' ? cleanFilter(args.orderNo) : '';

      if (invType === 'grey_yarn') {
        let q = client
          .from('grey_yarn_stock')
          .select('order_no, buyer_name, physical_yarn_count, spinner, total_received, total_issued, total_stock_qty')
          .limit(1200);
        if (buyerScope) q = q.in('buyer_name', buyerScope);
        if (buyer) q = q.ilike('buyer_name', `%${buyer}%`);
        if (orderNo) q = q.ilike('order_no', `%${orderNo}%`);
        const { data } = await q;
        const rows = (data ?? []) as Array<Record<string, unknown>>;
        const totalStockKg = rows.reduce((s, r) => s + n(r.total_stock_qty), 0);
        const totalReceivedKg = rows.reduce((s, r) => s + n(r.total_received), 0);
        const totalIssuedKg = rows.reduce((s, r) => s + n(r.total_issued), 0);
        const topItems = [...rows]
          .sort((a, b) => n(b.total_stock_qty) - n(a.total_stock_qty))
          .slice(0, 8);
        return {
          output: { type: invType, rowCount: rows.length, totalStockKg, totalReceivedKg, totalIssuedKg, topItems },
          card: {
            type: 'inventory_card',
            title: 'Grey Yarn Stock Summary',
            subtitle: `${rows.length.toLocaleString('en-US')} scoped rows`,
            source: 'grey_yarn_stock',
            data: { type: invType, rowCount: rows.length, totalStockKg, totalReceivedKg, totalIssuedKg, topItems },
          },
          sourceLabel: 'grey_yarn_stock',
        };
      }

      let q = client
        .from('grey_stock_summary')
        .select('order_no, buyer_name, owner_unit, fab_type, net_received_qty, net_issued_qty, stock_qty')
        .limit(1200);
      if (unitScope) q = q.in('owner_unit', unitScope);
      if (buyerScope) q = q.in('buyer_name', buyerScope);
      if (buyer) q = q.ilike('buyer_name', `%${buyer}%`);
      if (orderNo) q = q.ilike('order_no', `%${orderNo}%`);
      const { data } = await q;
      const rows = (data ?? []) as Array<Record<string, unknown>>;
      const totalStockKg = rows.reduce((s, r) => s + n(r.stock_qty), 0);
      const totalReceivedKg = rows.reduce((s, r) => s + n(r.net_received_qty), 0);
      const totalIssuedKg = rows.reduce((s, r) => s + n(r.net_issued_qty), 0);
      const topItems = [...rows]
        .sort((a, b) => n(b.stock_qty) - n(a.stock_qty))
        .slice(0, 8);

      return {
        output: { type: invType, rowCount: rows.length, totalStockKg, totalReceivedKg, totalIssuedKg, topItems },
        card: {
          type: 'inventory_card',
          title: 'Grey Fabric Stock Summary',
          subtitle: `${rows.length.toLocaleString('en-US')} scoped rows`,
          source: 'grey_stock_summary',
          data: { type: invType, rowCount: rows.length, totalStockKg, totalReceivedKg, totalIssuedKg, topItems },
        },
        sourceLabel: 'grey_stock_summary',
      };
    }

    case 'forecast_order_completion': {
      const orderNo = cleanFilter(args.orderNo);
      if (!orderNo) {
        return { output: { error: 'Order number is required.' }, sourceLabel: 'Validation' };
      }
      if (!hasTabAccess(user, 'order_plans') && !hasTabAccess(user, 'knitting_orders')) {
        return { output: { error: 'Access denied to order tables.' }, sourceLabel: 'RBAC Policy' };
      }

      const [planRes, knitRes] = await Promise.all([
        (() => {
          let q = client
            .from('order_plans')
            .select('ewo, buyer, target, knit_pro, knit_bal, avg_prod_day, expected_knit_end, knit_end')
            .ilike('ewo', `%${orderNo}%`)
            .limit(3);
          if (buyerScope) q = q.in('buyer', buyerScope);
          return q;
        })(),
        (() => {
          let q = client
            .from('knitting_orders')
            .select('order_no, buyer_name, req_qty, production, knit_balance, knit_start_date, knit_end_date')
            .ilike('order_no', `%${orderNo}%`)
            .limit(3);
          if (buyerScope) q = q.in('buyer_name', buyerScope);
          return q;
        })(),
      ]);

      const plan = ((planRes.data ?? []) as Array<Record<string, unknown>>)[0];
      const knit = ((knitRes.data ?? []) as Array<Record<string, unknown>>)[0];
      if (!plan && !knit) {
        return {
          output: { orderNo, found: false, message: 'No matching order found in your assigned scope.' },
          sourceLabel: 'order_plans + knitting_orders',
        };
      }

      const targetKg = n(knit?.req_qty ?? plan?.target);
      const producedKg = n(knit?.production ?? plan?.knit_pro);
      const balanceKg = Math.max(0, n(knit?.knit_balance ?? plan?.knit_bal) || targetKg - producedKg);
      let dailyPaceKg = n(plan?.avg_prod_day);
      if (dailyPaceKg <= 0 && producedKg > 0) {
        const startStr = String(knit?.knit_start_date ?? '').slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(startStr)) {
          const daysElapsed = Math.max(1, Math.round((Date.now() - new Date(startStr).getTime()) / 86400000));
          dailyPaceKg = producedKg / Math.min(daysElapsed, 60);
        }
      }

      const estDaysLeft = dailyPaceKg > 0 ? Math.ceil(balanceKg / dailyPaceKg) : null;
      const etaDate =
        estDaysLeft !== null
          ? new Date(Date.now() + estDaysLeft * 86400000).toISOString().slice(0, 10)
          : String(plan?.expected_knit_end ?? plan?.knit_end ?? 'Insufficient pace data');

      const cardData = {
        orderNo: String(knit?.order_no ?? plan?.ewo ?? orderNo),
        buyer: String(knit?.buyer_name ?? plan?.buyer ?? '—'),
        targetKg,
        producedKg,
        balanceKg,
        dailyPaceKg: Math.round(dailyPaceKg * 10) / 10,
        estDaysLeft,
        etaDate,
        plannedEnd: String(plan?.knit_end ?? knit?.knit_end_date ?? '—'),
      };

      return {
        output: cardData,
        card: {
          type: 'forecast_card',
          title: `Completion Forecast — ${cardData.orderNo}`,
          subtitle: `Buyer: ${cardData.buyer}`,
          source: 'order_plans + knitting_orders',
          data: cardData,
        },
        sourceLabel: 'order_plans + knitting_orders',
      };
    }

    default:
      return {
        output: { error: `Unknown tool: ${name}` },
        sourceLabel: 'System',
      };
  }
}

export function getUnitVariantsHelper(unit: string): string[] {
  return getUnitFilterVariants(unit);
}
