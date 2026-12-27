-- =============================================================================
-- Epyllion Knitex Knitting Production ERP — V2 Safe Non-Destructive Upgrade SQL
-- =============================================================================
-- SAFETY GUARANTEE:
--   * Zero DROP, TRUNCATE, DELETE, or RENAME statements.
--   * Preserves 100% of existing rows, schemas, and user accounts as-is.
--   * Run in Supabase SQL Editor ONLY AFTER your /api/* server routes are live
--     with SUPABASE_SERVICE_ROLE_KEY configured server-side.
-- =============================================================================

-- 1. Safe Indexes for Fast Pagination, Filtering, and Delta Sync
--    Wrapped in existence checks so optional column differences never error.
DO $$
DECLARE
  idx_spec RECORD;
BEGIN
  FOR idx_spec IN
    SELECT * FROM (VALUES
      ('production_ledger', 'idx_v2_prod_ledger_date', 'date'),
      ('production_ledger', 'idx_v2_prod_ledger_floor', 'floor'),
      ('production_ledger', 'idx_v2_prod_ledger_buyer', 'buyer'),
      ('production_ledger', 'idx_v2_prod_ledger_order_no', 'order_no'),
      ('production_ledger', 'idx_v2_prod_ledger_updated_at', 'updated_at'),
      ('yarn_allocations', 'idx_v2_yarn_alloc_date', 'date'),
      ('yarn_allocations', 'idx_v2_yarn_alloc_floor', 'floor'),
      ('yarn_allocations', 'idx_v2_yarn_alloc_buyer', 'buyer'),
      ('yarn_allocations', 'idx_v2_yarn_alloc_order_no', 'order_no'),
      ('yarn_allocations', 'idx_v2_yarn_alloc_updated_at', 'updated_at'),
      ('order_plans', 'idx_v2_order_plans_floor', 'floor'),
      ('order_plans', 'idx_v2_order_plans_buyer', 'buyer'),
      ('order_plans', 'idx_v2_order_plans_order_no', 'order_no'),
      ('order_plans', 'idx_v2_order_plans_updated_at', 'updated_at'),
      ('knitting_orders', 'idx_v2_knit_orders_floor', 'floor'),
      ('knitting_orders', 'idx_v2_knit_orders_buyer', 'buyer'),
      ('knitting_orders', 'idx_v2_knit_orders_order_no', 'order_no'),
      ('knitting_orders', 'idx_v2_knit_orders_updated_at', 'updated_at'),
      ('textile_close_pmc', 'idx_v2_pmc_date', 'date'),
      ('textile_close_pmc', 'idx_v2_pmc_floor', 'floor'),
      ('textile_close_pmc', 'idx_v2_pmc_buyer', 'buyer'),
      ('textile_close_pmc', 'idx_v2_pmc_order_no', 'order_no'),
      ('textile_close_pmc', 'idx_v2_pmc_updated_at', 'updated_at'),
      ('grey_stock_summary', 'idx_v2_grey_sum_date', 'date'),
      ('grey_stock_summary', 'idx_v2_grey_sum_floor', 'floor'),
      ('grey_stock_summary', 'idx_v2_grey_sum_buyer', 'buyer'),
      ('grey_stock_summary', 'idx_v2_grey_sum_updated_at', 'updated_at'),
      ('grey_yarn_stock', 'idx_v2_grey_yarn_date', 'date'),
      ('grey_yarn_stock', 'idx_v2_grey_yarn_floor', 'floor'),
      ('grey_yarn_stock', 'idx_v2_grey_yarn_updated_at', 'updated_at'),
      ('users', 'idx_v2_users_uid', 'uid'),
      ('users', 'idx_v2_users_updated_at', 'updated_at'),
      ('factory_units', 'idx_v2_factory_units_updated_at', 'updated_at'),
      ('buyers', 'idx_v2_buyers_updated_at', 'updated_at'),
      ('system_settings', 'idx_v2_settings_key', 'key'),
      ('activity_logs', 'idx_v2_activity_created_at', 'created_at')
    ) AS t(tbl, idx_name, col_name)
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = idx_spec.tbl
        AND column_name = idx_spec.col_name
    ) THEN
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON public.%I (%I)',
        idx_spec.idx_name, idx_spec.tbl, idx_spec.col_name
      );
    END IF;
  END LOOP;
END $$;

-- 2. Lightweight Read-Only KPI Summary RPC (keeps dashboard egress ~5-15 KB)
--    Server-only via service_role; respects ESL-EXT-2 launch cutoff 2026-11-01
--    and legacy ESL-EXT-1 aliasing.
CREATE OR REPLACE FUNCTION public.get_production_kpis(
  p_floors text[] DEFAULT NULL,
  p_buyers text[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'totalProductionKg', COALESCE(SUM(total_production), 0),
    'totalTargetKg', COALESCE(SUM(target), 0),
    'rowCount', COUNT(*),
    'byFloor', COALESCE((
      SELECT jsonb_agg(f) FROM (
        SELECT
          CASE
            WHEN upper(trim(COALESCE(unit, floor, 'UNASSIGNED'))) IN ('ESL-EXT-1', 'ESL EXT 1', 'ESLEXT1', 'ESL-EXT-2', 'ESL EXT 2', 'ESLEXT2')
              THEN 'ESL-EXT-2'
            ELSE COALESCE(NULLIF(trim(COALESCE(unit, floor)), ''), 'UNASSIGNED')
          END AS floor,
          COALESCE(SUM(total_production), 0) AS "qtyKg",
          COALESCE(SUM(target), 0) AS "targetKg",
          COUNT(*) AS "rowCount"
        FROM public.production_ledger
        WHERE (p_floors IS NULL OR unit = ANY(p_floors) OR floor = ANY(p_floors))
          AND (
            upper(trim(COALESCE(unit, floor, ''))) NOT IN ('ESL-EXT-1', 'ESL EXT 1', 'ESLEXT1', 'ESL-EXT-2', 'ESL EXT 2', 'ESLEXT2')
            OR date::text >= '2026-11-01'
          )
        GROUP BY 1
        ORDER BY 2 DESC
      ) f
    ), '[]'::jsonb),
    'byBuyer', COALESCE((
      SELECT jsonb_agg(b) FROM (
        SELECT
          COALESCE(NULLIF(trim(buyer), ''), 'Unassigned') AS buyer,
          COALESCE(SUM(COALESCE(knit_pro, target, 0)), 0) AS "qtyKg"
        FROM public.order_plans
        WHERE (p_buyers IS NULL OR buyer = ANY(p_buyers))
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 8
      ) b
    ), '[]'::jsonb),
    'dailyTrend', COALESCE((
      SELECT jsonb_agg(d) FROM (
        SELECT
          date::text AS date,
          COALESCE(SUM(total_production), 0) AS "qtyKg",
          COALESCE(SUM(target), 0) AS "targetKg"
        FROM public.production_ledger
        WHERE date IS NOT NULL
          AND (p_floors IS NULL OR unit = ANY(p_floors) OR floor = ANY(p_floors))
        GROUP BY date::text
        ORDER BY date::text DESC
        LIMIT 14
      ) d
    ), '[]'::jsonb)
  ) INTO v_result
  FROM public.production_ledger
  WHERE (p_floors IS NULL OR unit = ANY(p_floors) OR floor = ANY(p_floors));

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_production_kpis(text[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_production_kpis(text[], text[]) TO service_role;

-- 3. Lock Down Public Access: Enable RLS on ALL 12 Existing Tables
--    Revoke anon & authenticated privileges so DevTools cannot query or wipe data.
--    Server-side Express proxy connects with SUPABASE_SERVICE_ROLE_KEY only.
DO $$
DECLARE
  tbl_name text;
  erp_tables text[] := ARRAY[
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
    'activity_logs'
  ];
BEGIN
  FOREACH tbl_name IN ARRAY erp_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl_name
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl_name);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', tbl_name);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', tbl_name);
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', tbl_name);
    END IF;
  END LOOP;
END $$;

-- 4. Verify RLS Status (read-only check)
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'production_ledger','yarn_allocations','order_plans','knitting_orders',
    'textile_close_pmc','grey_stock_summary','grey_yarn_stock',
    'users','factory_units','buyers','system_settings','activity_logs'
  )
ORDER BY tablename;
