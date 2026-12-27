export const ERP_TABLES = [
  'production_ledger',
  'yarn_allocations',
  'order_plans',
  'knitting_orders',
  'textile_close_pmc',
  'grey_stock_summary',
  'grey_yarn_stock',
  'users',
  'factory_units',
  'buyers',
  'system_settings',
  'activity_logs',
] as const;

export type ErpTableName = (typeof ERP_TABLES)[number];

export interface UnitSpec {
  code: string;
  label: string;
  aliases: string[];
  machines: number;
  dailyCapacityKg: number;
  avgKgPerMachine: number;
  launchCutoffDate: string | null;
}

export const ESL_EXT_2_SPEC: UnitSpec = {
  code: 'ESL-EXT-2',
  label: 'ESL-EXT-2 Extension',
  aliases: ['ESL-EXT-1', 'ESL EXT 1', 'ESLEXT1', 'ESL-EXT-2', 'ESL EXT 2', 'ESLEXT2'],
  machines: 18,
  dailyCapacityKg: 4200,
  avgKgPerMachine: 233.33,
  launchCutoffDate: '2026-11-01',
};

export const UNIT_ALIAS_MAP: Record<string, string> = {
  'ESL-EXT-1': 'ESL-EXT-2',
  'ESL EXT 1': 'ESL-EXT-2',
  ESLEXT1: 'ESL-EXT-2',
  'ESL-EXT-2': 'ESL-EXT-2',
  'ESL EXT 2': 'ESL-EXT-2',
  ESLEXT2: 'ESL-EXT-2',
};

export function canonicalizeUnitCode(raw: string | null | undefined): string {
  if (!raw) return 'UNASSIGNED';
  const normalized = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  return UNIT_ALIAS_MAP[normalized] ?? raw.trim().toUpperCase();
}

export function isDateActiveForUnit(unitCode: string, dateStr: string | null | undefined): boolean {
  if (!dateStr) return false;
  const canonical = canonicalizeUnitCode(unitCode);
  if (canonical === ESL_EXT_2_SPEC.code && ESL_EXT_2_SPEC.launchCutoffDate) {
    return dateStr.slice(0, 10) >= ESL_EXT_2_SPEC.launchCutoffDate;
  }
  return true;
}

export const EKL_MACHINE_COUNT = 29;

export function isSubContactUnit(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const s = raw.toLowerCase();
  return s.includes('sub') && (s.includes('contact') || s.includes('contract') || s.includes('con'));
}

export function getUnitFilterVariants(unitCode: string): string[] {
  const canonical = canonicalizeUnitCode(unitCode);
  if (canonical === ESL_EXT_2_SPEC.code) {
    return ['ESL-EXT-2', 'ESL-Ext-2', 'ESL-EXT-1', 'ESL-Ext-1', 'ESL EXT 2', 'ESL EXT 1'];
  }
  return [unitCode];
}

/**
 * Maps legacy Supabase tab_permissions / allowed_tabs labels to V2 module IDs.
 */
export const LEGACY_TAB_TO_MODULE: Record<string, string[]> = {
  dashboard: ['dashboard'],
  'management dashboard': ['management_dashboard', 'dashboard', 'raihan'],
  'floor dashboard': ['floor_dashboard', 'dashboard'],
  reports: ['reports', 'raihan'],
  'production ledger': ['production_ledger'],
  'yarn allocation': ['yarn_allocations'],
  'plan order followup': ['order_plans'],
  'buyer plan vs actual': ['order_plans'],
  'knitting status': ['knitting_orders'],
  'running orders': ['knitting_orders'],
  'order otd status': ['order_plans'],
  'orderwise otd status': ['order_plans'],
  'buyerwise otd status': ['order_plans'],
  'team leader otd status': ['order_plans'],
  'textile close by pmc': ['textile_close_pmc'],
  'grey stock summary': ['grey_stock_summary', 'grey_yarn_stock'],
  'grey yarn stock': ['grey_yarn_stock'],
  'user management': ['user_management', 'admin_servers'],
  'database connection': ['database_status', 'admin_servers'],
  settings: ['settings'],
};

export interface ModuleColumnMeta {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  numeric?: boolean;
  width?: number;
}

export interface ErpModuleDef {
  id: string;
  label: string;
  group: 'Overview' | 'Production' | 'Inventory' | 'Settings' | 'Restricted';
  table?: ErpTableName;
  adminOnly?: boolean;
  allowWrite?: boolean;
  allowExcel?: boolean;
  defaultSortColumn?: string;
  defaultSortAsc?: boolean;
  projection?: readonly string[];
  columns?: ModuleColumnMeta[];
  searchColumns?: readonly string[];
  unitScopeColumn?: string;
  buyerScopeColumn?: string;
  dateColumn?: string;
}

/**
 * Exact projections matching the existing Supabase tables.
 * Heavy raw_data JSON blobs and password columns are strictly excluded.
 */
export const TABLE_PROJECTIONS: Record<ErpTableName, readonly string[]> = {
  production_ledger: [
    'id',
    'date',
    'unit',
    'floor',
    'target',
    'shift_a',
    'shift_b',
    'shift_c',
    'total_production',
    'bulk_prod',
    'sample_prod',
    'running_machine',
    'idle_mc',
    'total_machines',
    'efficiency',
    'pro_per_mc',
    'reject',
    'reject_pct',
    'capacity_utilization',
    'remarks',
    'updated_at',
  ],
  yarn_allocations: [
    'id',
    'actual_requisition_date',
    'buyer',
    'order_number',
    'fabrics_type',
    'fabric_gsm',
    'lot_no',
    'spinners_name',
    'yarn_rq_qty',
    'allocated_qty',
    'balance',
    'allocation_status',
    'yarn_stock_status',
    'updated_at',
  ],
  order_plans: [
    'id',
    'plan_month',
    'plan_type',
    'ewo',
    'buyer',
    'color',
    'knit_start',
    'knit_end',
    'target',
    'allocated_qty',
    'grey_req',
    'knit_pro',
    'knit_bal',
    'knit_start_otd',
    'knit_end_otd',
    'knit_team_leaders',
    'updated_at',
  ],
  knitting_orders: [
    'id',
    'order_no',
    'buyer_name',
    'team_leader',
    'knit_start_date',
    'knit_end_date',
    'req_qty',
    'grey_qty',
    'production',
    'knit_balance',
    'remarks',
    'updated_at',
  ],
  textile_close_pmc: [
    'id',
    'closed_date',
    'order_no',
    'buyer_name',
    'team_leader',
    'fab_type',
    'color',
    'fgsm',
    'req_qty',
    'grey_qty',
    'production',
    'knit_bal',
    'status',
    'updated_at',
  ],
  grey_stock_summary: [
    'id',
    'completion_date',
    'owner_unit',
    'buyer_name',
    'order_no',
    'fab_style',
    'fab_type',
    'colour',
    'net_received_qty',
    'net_issued_qty',
    'stock_qty',
    'matched_grey_qty',
    'status',
    'updated_at',
  ],
  grey_yarn_stock: [
    'id',
    'completion_date',
    'buyer_name',
    'order_no',
    'physical_yarn_count',
    'physical_yarn_lot',
    'spinner',
    'booking_qty',
    'total_received',
    'total_issued',
    'total_stock_qty',
    'issued_balance',
    'status',
    'updated_at',
  ],
  users: [
    'id',
    'uid',
    'user_name',
    'user_type',
    'designation',
    'department',
    'assigned_units',
    'assigned_buyers',
    'permission',
    'status',
    'email',
    'phone',
    'last_login',
    'updated_at',
  ],
  factory_units: [
    'id',
    'unit_name',
    'total_machine',
    'production_capacity',
    'avg_prod_per_machine',
    'target_efficiency',
    'display_order',
    'updated_at',
  ],
  buyers: [
    'id',
    'buyer_name',
    'contact_person',
    'contact_email',
    'contact_phone',
    'status',
    'updated_at',
  ],
  system_settings: [
    'id',
    'reject_threshold',
    'max_idle_machines',
    'alarm_email',
    'updated_at',
  ],
  activity_logs: [
    'id',
    'actor_uid',
    'action',
    'entity',
    'entity_id',
    'details',
    'created_at',
  ],
};

export const ERP_MODULES: ErpModuleDef[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Overview' },
  { id: 'raihan', label: 'Raihan AI', group: 'Overview' },
  {
    id: 'production_ledger',
    label: 'Production Ledger',
    group: 'Production',
    table: 'production_ledger',
    allowWrite: true,
    allowExcel: true,
    defaultSortColumn: 'date',
    defaultSortAsc: false,
    projection: TABLE_PROJECTIONS.production_ledger,
    searchColumns: ['unit', 'floor', 'remarks'],
    unitScopeColumn: 'floor',
    dateColumn: 'date',
    columns: [
      { key: 'date', label: 'Date', width: 112 },
      { key: 'unit', label: 'Unit', width: 118 },
      { key: 'floor', label: 'Floor', width: 118 },
      { key: 'target', label: 'Target (Kg)', align: 'right', numeric: true, width: 110 },
      { key: 'total_production', label: 'Actual (Kg)', align: 'right', numeric: true, width: 115 },
      { key: 'running_machine', label: 'Run MC', align: 'right', numeric: true, width: 88 },
      { key: 'idle_mc', label: 'Idle MC', align: 'right', numeric: true, width: 84 },
      { key: 'efficiency', label: 'Eff (%)', align: 'right', numeric: true, width: 88 },
      { key: 'pro_per_mc', label: 'Kg/MC', align: 'right', numeric: true, width: 88 },
      { key: 'reject', label: 'Reject (Kg)', align: 'right', numeric: true, width: 100 },
    ],
  },
  {
    id: 'knitting_orders',
    label: 'Running Orders',
    group: 'Production',
    table: 'knitting_orders',
    allowWrite: true,
    allowExcel: true,
    defaultSortColumn: 'updated_at',
    defaultSortAsc: false,
    projection: TABLE_PROJECTIONS.knitting_orders,
    searchColumns: ['order_no', 'buyer_name', 'team_leader'],
    buyerScopeColumn: 'buyer_name',
    columns: [
      { key: 'order_no', label: 'Order No', width: 140 },
      { key: 'buyer_name', label: 'Buyer', width: 160 },
      { key: 'team_leader', label: 'Team Leader', width: 135 },
      { key: 'knit_start_date', label: 'Start', width: 108 },
      { key: 'knit_end_date', label: 'End', width: 108 },
      { key: 'req_qty', label: 'Req (Kg)', align: 'right', numeric: true, width: 105 },
      { key: 'grey_qty', label: 'Grey (Kg)', align: 'right', numeric: true, width: 105 },
      { key: 'production', label: 'Prod (Kg)', align: 'right', numeric: true, width: 105 },
      { key: 'knit_balance', label: 'Balance (Kg)', align: 'right', numeric: true, width: 112 },
    ],
  },
  {
    id: 'order_plans',
    label: 'Order Plans',
    group: 'Production',
    table: 'order_plans',
    allowWrite: true,
    allowExcel: true,
    defaultSortColumn: 'updated_at',
    defaultSortAsc: false,
    projection: TABLE_PROJECTIONS.order_plans,
    searchColumns: ['ewo', 'buyer', 'color', 'knit_team_leaders'],
    buyerScopeColumn: 'buyer',
    columns: [
      { key: 'plan_month', label: 'Month', width: 100 },
      { key: 'ewo', label: 'EWO', width: 130 },
      { key: 'buyer', label: 'Buyer', width: 150 },
      { key: 'color', label: 'Color', width: 110 },
      { key: 'knit_start', label: 'Start', width: 106 },
      { key: 'knit_end', label: 'End', width: 106 },
      { key: 'target', label: 'Target (Kg)', align: 'right', numeric: true, width: 110 },
      { key: 'knit_pro', label: 'Produced (Kg)', align: 'right', numeric: true, width: 115 },
      { key: 'knit_bal', label: 'Balance (Kg)', align: 'right', numeric: true, width: 110 },
    ],
  },
  {
    id: 'yarn_allocations',
    label: 'Yarn Allocation',
    group: 'Inventory',
    table: 'yarn_allocations',
    allowWrite: true,
    allowExcel: true,
    defaultSortColumn: 'updated_at',
    defaultSortAsc: false,
    projection: TABLE_PROJECTIONS.yarn_allocations,
    searchColumns: ['order_number', 'buyer', 'fabrics_type', 'lot_no', 'spinners_name'],
    buyerScopeColumn: 'buyer',
    columns: [
      { key: 'actual_requisition_date', label: 'Req Date', width: 108 },
      { key: 'buyer', label: 'Buyer', width: 140 },
      { key: 'order_number', label: 'Order No', width: 130 },
      { key: 'fabrics_type', label: 'Fabric', width: 155 },
      { key: 'lot_no', label: 'Lot', width: 100 },
      { key: 'spinners_name', label: 'Spinner', width: 135 },
      { key: 'yarn_rq_qty', label: 'Req (Kg)', align: 'right', numeric: true, width: 105 },
      { key: 'allocated_qty', label: 'Allocated (Kg)', align: 'right', numeric: true, width: 118 },
      { key: 'balance', label: 'Balance (Kg)', align: 'right', numeric: true, width: 110 },
      { key: 'allocation_status', label: 'Status', width: 110 },
    ],
  },
  {
    id: 'textile_close_pmc',
    label: 'Textile Close PMC Status',
    group: 'Production',
    table: 'textile_close_pmc',
    allowWrite: true,
    allowExcel: true,
    defaultSortColumn: 'closed_date',
    defaultSortAsc: false,
    projection: TABLE_PROJECTIONS.textile_close_pmc,
    searchColumns: ['order_no', 'buyer_name', 'team_leader', 'fab_type'],
    buyerScopeColumn: 'buyer_name',
    dateColumn: 'closed_date',
    columns: [
      { key: 'closed_date', label: 'Closed Date', width: 112 },
      { key: 'order_no', label: 'Order No', width: 130 },
      { key: 'buyer_name', label: 'Buyer', width: 145 },
      { key: 'team_leader', label: 'Team Leader', width: 125 },
      { key: 'fab_type', label: 'Fabric', width: 145 },
      { key: 'req_qty', label: 'Req (Kg)', align: 'right', numeric: true, width: 105 },
      { key: 'production', label: 'Prod (Kg)', align: 'right', numeric: true, width: 105 },
      { key: 'knit_bal', label: 'Bal (Kg)', align: 'right', numeric: true, width: 100 },
      { key: 'status', label: 'Status', width: 105 },
    ],
  },
  {
    id: 'grey_stock_summary',
    label: 'Grey Fabric Stock',
    group: 'Inventory',
    table: 'grey_stock_summary',
    allowWrite: true,
    allowExcel: true,
    defaultSortColumn: 'updated_at',
    defaultSortAsc: false,
    projection: TABLE_PROJECTIONS.grey_stock_summary,
    searchColumns: ['order_no', 'buyer_name', 'owner_unit', 'fab_type'],
    unitScopeColumn: 'owner_unit',
    buyerScopeColumn: 'buyer_name',
    dateColumn: 'completion_date',
    columns: [
      { key: 'completion_date', label: 'Date', width: 108 },
      { key: 'owner_unit', label: 'Unit', width: 115 },
      { key: 'buyer_name', label: 'Buyer', width: 145 },
      { key: 'order_no', label: 'Order No', width: 128 },
      { key: 'fab_type', label: 'Fabric Type', width: 155 },
      { key: 'net_received_qty', label: 'Received (Kg)', align: 'right', numeric: true, width: 115 },
      { key: 'net_issued_qty', label: 'Issued (Kg)', align: 'right', numeric: true, width: 108 },
      { key: 'stock_qty', label: 'Stock (Kg)', align: 'right', numeric: true, width: 108 },
      { key: 'status', label: 'Status', width: 105 },
    ],
  },
  {
    id: 'grey_yarn_stock',
    label: 'Grey Yarn Stock',
    group: 'Inventory',
    table: 'grey_yarn_stock',
    allowWrite: true,
    allowExcel: true,
    defaultSortColumn: 'updated_at',
    defaultSortAsc: false,
    projection: TABLE_PROJECTIONS.grey_yarn_stock,
    searchColumns: ['order_no', 'buyer_name', 'physical_yarn_count', 'physical_yarn_lot', 'spinner'],
    buyerScopeColumn: 'buyer_name',
    dateColumn: 'completion_date',
    columns: [
      { key: 'completion_date', label: 'Date', width: 108 },
      { key: 'buyer_name', label: 'Buyer', width: 140 },
      { key: 'order_no', label: 'Order No', width: 128 },
      { key: 'physical_yarn_count', label: 'Count', width: 120 },
      { key: 'physical_yarn_lot', label: 'Lot', width: 105 },
      { key: 'spinner', label: 'Spinner', width: 135 },
      { key: 'total_received', label: 'Received (Kg)', align: 'right', numeric: true, width: 115 },
      { key: 'total_issued', label: 'Issued (Kg)', align: 'right', numeric: true, width: 108 },
      { key: 'total_stock_qty', label: 'Stock (Kg)', align: 'right', numeric: true, width: 108 },
    ],
  },
  {
    id: 'factory_units',
    label: 'Factory Units',
    group: 'Settings',
    table: 'factory_units',
    allowWrite: true,
    defaultSortColumn: 'display_order',
    defaultSortAsc: true,
    projection: TABLE_PROJECTIONS.factory_units,
    searchColumns: ['unit_name'],
    columns: [
      { key: 'unit_name', label: 'Unit Name', width: 180 },
      { key: 'total_machine', label: 'Machines', align: 'right', numeric: true, width: 110 },
      { key: 'production_capacity', label: 'Capacity (Kg/d)', align: 'right', numeric: true, width: 140 },
      { key: 'avg_prod_per_machine', label: 'Avg (Kg/MC)', align: 'right', numeric: true, width: 125 },
      { key: 'target_efficiency', label: 'Target Eff (%)', align: 'right', numeric: true, width: 125 },
      { key: 'display_order', label: 'Order', align: 'right', numeric: true, width: 88 },
    ],
  },
  {
    id: 'buyers',
    label: 'Buyers',
    group: 'Settings',
    table: 'buyers',
    allowWrite: true,
    defaultSortColumn: 'buyer_name',
    defaultSortAsc: true,
    projection: TABLE_PROJECTIONS.buyers,
    searchColumns: ['buyer_name', 'contact_person', 'contact_email'],
    columns: [
      { key: 'buyer_name', label: 'Buyer Name', width: 210 },
      { key: 'contact_person', label: 'Contact Person', width: 170 },
      { key: 'contact_email', label: 'Email', width: 200 },
      { key: 'contact_phone', label: 'Phone', width: 140 },
      { key: 'status', label: 'Status', width: 100 },
    ],
  },
  {
    id: 'user_management',
    label: 'User Management',
    group: 'Settings',
    adminOnly: true,
  },
  {
    id: 'database_status',
    label: 'Database Status',
    group: 'Restricted',
    adminOnly: true,
  },
  {
    id: 'sql_commands',
    label: 'SQL Commands',
    group: 'Restricted',
    adminOnly: true,
  },
];

export function formatKg(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

export const TON_DISPLAY_THRESHOLD_KG = 10_000;

export function formatWeightParts(
  value: number | null | undefined,
  decimals = 1
): { value: string; unit: 'Kg' | 'Ton'; exactKg: string } {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return { value: '0', unit: 'Kg', exactKg: '0 Kg' };
  const exactKg = `${Math.round(num).toLocaleString('en-US')} Kg`;
  if (Math.abs(num) >= TON_DISPLAY_THRESHOLD_KG) {
    const tons = num / 1000;
    const dec = Math.abs(tons) >= 10_000 ? 0 : decimals;
    return {
      value: tons.toLocaleString('en-US', {
        minimumFractionDigits: dec,
        maximumFractionDigits: dec,
      }),
      unit: 'Ton',
      exactKg,
    };
  }
  return {
    value: Math.round(num).toLocaleString('en-US'),
    unit: 'Kg',
    exactKg,
  };
}

export function formatWeight(
  value: number | null | undefined,
  opts?: { decimals?: number; tonSuffix?: string; kgSuffix?: string }
): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return `0 ${opts?.kgSuffix ?? 'Kg'}`.trim();
  const parts = formatWeightParts(num, opts?.decimals ?? 1);
  const suffix = parts.unit === 'Ton' ? (opts?.tonSuffix ?? 'Ton') : (opts?.kgSuffix ?? 'Kg');
  return suffix ? `${parts.value} ${suffix}` : parts.value;
}

export function formatPct(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0.0%';
  return `${num.toFixed(1)}%`;
}
