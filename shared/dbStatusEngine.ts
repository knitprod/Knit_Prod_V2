// ============================================================================
// Database Connection Status & Table Status Console V2 — Shared Engine
// Safe for both Node.js and browser bundles (zero DB secrets / credentials).
// ============================================================================

export type ServerSlot = 'server1' | 'server2';

export type TrackedTableName =
  | 'production_ledger'
  | 'yarn_allocations'
  | 'order_plans'
  | 'knitting_orders'
  | 'textile_close_pmc'
  | 'grey_stock_summary'
  | 'grey_yarn_stock'
  | 'users'
  | 'factory_units'
  | 'buyers'
  | 'system_settings'
  | 'activity_logs'
  | 'app_settings';

export interface TrackedTableSpec {
  order: number;
  name: TrackedTableName;
  label: string;
  required: boolean;
}

export const TRACKED_TABLES: readonly TrackedTableSpec[] = [
  { order: 1, name: 'production_ledger', label: 'Production Ledger', required: true },
  { order: 2, name: 'yarn_allocations', label: 'Yarn Allocations', required: true },
  { order: 3, name: 'order_plans', label: 'Plan Order Followup', required: true },
  { order: 4, name: 'knitting_orders', label: 'Knitting Status Orders', required: true },
  { order: 5, name: 'textile_close_pmc', label: 'Textile Close By PMC', required: true },
  { order: 6, name: 'grey_stock_summary', label: 'Grey Stock Summary', required: true },
  { order: 7, name: 'grey_yarn_stock', label: 'Grey Yarn Stock Summary', required: true },
  { order: 8, name: 'users', label: 'System Users & Permissions', required: true },
  { order: 9, name: 'factory_units', label: 'Factory Units & Capacity', required: true },
  { order: 10, name: 'buyers', label: 'Buyers Directory', required: true },
  { order: 11, name: 'system_settings', label: 'System Settings & Logos', required: true },
  { order: 12, name: 'activity_logs', label: 'Activity Audit Logs', required: true },
  { order: 13, name: 'app_settings', label: 'Legacy App Settings', required: false },
] as const;

export const REQUIRED_TABLES = TRACKED_TABLES.filter((t) => t.required);

export type ReachabilityStatus = 'Connected' | 'Degraded' | 'Unreachable' | 'Not Configured';
export type SchemaStatus = 'Ready' | 'Missing Table' | 'Error';

export type MigrationPhase = 'idle' | 'preflight' | 'clear' | 'copy' | 'finalize' | 'completed' | 'failed';
export type MigrationTableState =
  | 'Waiting'
  | 'Clearing Target'
  | 'Copying'
  | 'Complete'
  | 'Skipped (Optional)'
  | 'Error';

export interface ServerSlotOverview {
  slot: ServerSlot;
  label: string;
  configured: boolean;
  isActive: boolean;
  isPaused: boolean;
  hostMasked: string | null;
  reachability: ReachabilityStatus;
  latencyMs: number | null;
  lastCheckedAt: string | null;
  lastMigratedAt: string | null;
  lastError: string | null;
  egress: {
    baselineMb: number;
    sessionEstimatedMb: number;
    totalDisplayedMb: number;
    calibratedAt: string | null;
  };
}

export interface TableStatusRow {
  order: number;
  name: TrackedTableName;
  label: string;
  required: boolean;
  schemaStatus: SchemaStatus;
  errorCode: string | null;
  errorMessage: string | null;
  activeRows: number | null;
  standbyRows: number | null;
  standbyState: 'checked' | 'paused' | 'unconfigured' | 'missing' | 'error';
  delta: number | null;
  hasDelta: boolean;
  lastSyncedAt: string | null;
}

export interface DbStatusOverviewPayload {
  routingLabel: string;
  activeSlot: ServerSlot | null;
  allPaused: boolean;
  server1: ServerSlotOverview;
  server2: ServerSlotOverview;
  standbyChecked: boolean;
  cacheHit: boolean;
  cacheTtlSeconds: number;
  summary: {
    coreTablesReady: number;
    coreTablesTotal: number;
    totalActiveRows: number;
    deltaTableCount: number;
    missingTableCount: number;
    lastCheckedAt: string;
  };
  tables: TableStatusRow[];
}

export interface MigrationTableProgress {
  order: number;
  name: TrackedTableName;
  label: string;
  required: boolean;
  state: MigrationTableState;
  sourceRows: number | null;
  copiedRows: number;
  verifiedTargetRows: number | null;
  chunkSizeUsed: number | null;
  error: string | null;
}

export interface MigrationV2Job {
  jobId: string;
  source: ServerSlot;
  target: ServerSlot;
  onlyTable: TrackedTableName | null;
  phase: MigrationPhase;
  currentTable: TrackedTableName | null;
  rowsCopiedTotal: number;
  tables: MigrationTableProgress[];
  error: string | null;
  failingTable: TrackedTableName | null;
  startedAt: string;
  finishedAt: string | null;
}

export function formatRoutingLabel(s1Active: boolean, s2Active: boolean): string {
  if (s1Active && !s2Active) return 'Server 1 Active · Server 2 Hard Paused';
  if (s2Active && !s1Active) return 'Server 2 Active · Server 1 Hard Paused';
  if (s1Active && s2Active) return 'Server 1 Active · Server 2 Standby';
  return 'All Servers Paused · Zero Traffic';
}

export function classifySchemaError(err: { code?: string; message?: string } | null | undefined): {
  status: SchemaStatus;
  errorCode: string | null;
  errorMessage: string | null;
} {
  if (!err) return { status: 'Ready', errorCode: null, errorMessage: null };
  const code = String(err.code ?? '').trim();
  const msg = String(err.message ?? '').trim();
  if (
    code === 'PGRST205' ||
    code === '42P01' ||
    /could not find the table|schema cache|relation .* does not exist/i.test(msg)
  ) {
    return {
      status: 'Missing Table',
      errorCode: code || 'PGRST205',
      errorMessage: 'Table does not exist or schema cache is stale.',
    };
  }
  return {
    status: 'Error',
    errorCode: code || 'DB_ERR',
    errorMessage: msg.slice(0, 140) || 'Unable to read table metadata.',
  };
}

export function computeTableDelta(
  activeRows: number | null,
  standbyRows: number | null
): { delta: number | null; hasDelta: boolean } {
  if (activeRows === null || standbyRows === null) {
    return { delta: null, hasDelta: false };
  }
  const delta = activeRows - standbyRows;
  return { delta, hasDelta: delta !== 0 };
}

export function classifyReachability(
  configured: boolean,
  reachable: boolean,
  latencyMs: number | null
): ReachabilityStatus {
  if (!configured) return 'Not Configured';
  if (!reachable) return 'Unreachable';
  if (latencyMs !== null && latencyMs >= 1500) return 'Degraded';
  return 'Connected';
}

// ============================================================================
// Setup SQL Templates (All 12 Required Core Tables + Optional Legacy Table)
// Non-destructive (CREATE TABLE IF NOT EXISTS + RLS + service_role access)
// ============================================================================

const TABLE_DDL: Record<TrackedTableName, string> = {
  production_ledger: `CREATE TABLE IF NOT EXISTS public.production_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date text,
  unit text,
  shift text,
  total_production numeric DEFAULT 0,
  target_production numeric DEFAULT 0,
  running_mc numeric DEFAULT 0,
  total_mc numeric DEFAULT 0,
  needle_broken numeric DEFAULT 0,
  sinker_broken numeric DEFAULT 0,
  oil_ltr numeric DEFAULT 0,
  belt_broken numeric DEFAULT 0,
  remarks text,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_production_ledger_date_unit ON public.production_ledger (date, unit);`,

  yarn_allocations: `CREATE TABLE IF NOT EXISTS public.yarn_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text,
  buyer text,
  yarn_required text,
  allocated_yarn text,
  allocation_status text,
  allocation_date_range text,
  proposed_allocation_date text,
  yarn_rq_qty numeric DEFAULT 0,
  allocated_qty numeric DEFAULT 0,
  balance_qty numeric DEFAULT 0,
  spinner_name text,
  lot_number text,
  fabrics_type text,
  fabric_shade text,
  fabric_gsm text,
  remarks text,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_yarn_allocations_order_buyer ON public.yarn_allocations (order_number, buyer);`,

  order_plans: `CREATE TABLE IF NOT EXISTS public.order_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no text,
  buyer text,
  team_leader text,
  style text,
  fabric_type text,
  target_qty numeric DEFAULT 0,
  produced_qty numeric DEFAULT 0,
  plan_start_date text,
  plan_end_date text,
  actual_start_date text,
  actual_end_date text,
  status text,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_order_plans_order_buyer ON public.order_plans (order_no, buyer);`,

  knitting_orders: `CREATE TABLE IF NOT EXISTS public.knitting_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no text,
  buyer text,
  unit text,
  team_leader text,
  fabric_type text,
  color text,
  gsm text,
  order_qty numeric DEFAULT 0,
  produced_qty numeric DEFAULT 0,
  balance_qty numeric DEFAULT 0,
  status text,
  start_date text,
  end_date text,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_knitting_orders_order_unit ON public.knitting_orders (order_no, unit);`,

  textile_close_pmc: `CREATE TABLE IF NOT EXISTS public.textile_close_pmc (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no text,
  buyer text,
  unit text,
  team_leader text,
  fabric_type text,
  booking_qty numeric DEFAULT 0,
  knitting_qty numeric DEFAULT 0,
  delivery_qty numeric DEFAULT 0,
  close_date text,
  status text,
  remarks text,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_textile_close_pmc_order ON public.textile_close_pmc (order_no);`,

  grey_stock_summary: `CREATE TABLE IF NOT EXISTS public.grey_stock_summary (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text,
  order_no text,
  buyer_name text,
  fabrics_type text,
  colour text,
  fab_style text,
  status text,
  completion_date text,
  net_received numeric DEFAULT 0,
  net_issued numeric DEFAULT 0,
  total_stock numeric DEFAULT 0,
  double_count numeric DEFAULT 0,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_grey_stock_order_buyer ON public.grey_stock_summary (order_no, buyer_name);`,

  grey_yarn_stock: `CREATE TABLE IF NOT EXISTS public.grey_yarn_stock (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no text,
  buyer_name text,
  yarn_type text,
  physical_yarn_lot text,
  net_received numeric DEFAULT 0,
  net_issued numeric DEFAULT 0,
  stock_on_hand numeric DEFAULT 0,
  issue_balance numeric DEFAULT 0,
  status text,
  updated_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_grey_yarn_stock_order_buyer ON public.grey_yarn_stock (order_no, buyer_name);`,

  users: `CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  uid text UNIQUE NOT NULL,
  user_name text NOT NULL,
  password text,
  user_type text DEFAULT 'General',
  designation text,
  department text DEFAULT 'Knitting',
  joining_date text,
  status text DEFAULT 'Active',
  email text,
  phone text,
  address text,
  city text,
  country text,
  permission text DEFAULT 'Read',
  assigned_units jsonb DEFAULT '[]'::jsonb,
  assigned_buyers jsonb DEFAULT '[]'::jsonb,
  allowed_tabs jsonb DEFAULT '[]'::jsonb,
  tab_permissions jsonb DEFAULT '{}'::jsonb,
  force_password_reset boolean DEFAULT false,
  two_factor_enabled boolean DEFAULT false,
  last_login timestamptz,
  updated_at timestamptz DEFAULT now()
);`,

  factory_units: `CREATE TABLE IF NOT EXISTS public.factory_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_name text UNIQUE NOT NULL,
  total_machine integer DEFAULT 0,
  production_capacity numeric DEFAULT 0,
  avg_prod_per_machine numeric DEFAULT 0,
  target_efficiency numeric DEFAULT 85,
  display_order integer DEFAULT 0,
  updated_at timestamptz DEFAULT now()
);`,

  buyers: `CREATE TABLE IF NOT EXISTS public.buyers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_name text UNIQUE NOT NULL,
  status text DEFAULT 'Active',
  contact_person text,
  contact_email text,
  contact_phone text,
  updated_at timestamptz DEFAULT now()
);`,

  system_settings: `CREATE TABLE IF NOT EXISTS public.system_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key text UNIQUE NOT NULL,
  setting_value text,
  updated_at timestamptz DEFAULT now()
);`,

  activity_logs: `CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_uid text,
  action text,
  entity text,
  entity_id text,
  details text,
  created_at timestamptz DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at ON public.activity_logs (created_at DESC);`,

  app_settings: `CREATE TABLE IF NOT EXISTS public.app_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key text UNIQUE,
  setting_value jsonb,
  updated_at timestamptz DEFAULT now()
);`,
};

function wrapWithRls(table: TrackedTableName): string {
  return [
    TABLE_DDL[table],
    `ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`,
    `REVOKE ALL ON public.${table} FROM anon, authenticated;`,
  ].join('\n');
}

export function buildSingleTableSetupSql(table: TrackedTableName): string {
  return [
    `-- Epyllion Knitex ERP V2 — Setup SQL for public.${table}`,
    `-- Non-destructive & safe to re-run.`,
    wrapWithRls(table),
    `NOTIFY pgrst, 'reload schema';`,
  ].join('\n\n');
}

export function buildMaster12TableSetupSql(): string {
  const header = [
    '-- ============================================================================',
    '-- Epyllion Knitex ERP V2 — Master 12-Table Setup SQL (Standby / New Database)',
    '-- Non-destructive: creates missing tables, indexes, enables RLS, revokes anon.',
    '-- Paste into Supabase SQL Editor and click Run.',
    '-- ============================================================================',
    'CREATE EXTENSION IF NOT EXISTS pgcrypto;',
  ].join('\n');

  const blocks = REQUIRED_TABLES.map(
    (t) => `-- [${t.order}/12] ${t.label} (public.${t.name})\n${wrapWithRls(t.name)}`
  );

  return [header, ...blocks, `NOTIFY pgrst, 'reload schema';`].join('\n\n');
}
