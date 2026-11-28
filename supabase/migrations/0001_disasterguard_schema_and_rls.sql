-- =============================================================================
-- DisasterGuard – Disaster Early Warning & Relief Resource Allocation System
-- Supabase PostgreSQL / Cloud SQL Migration: 0001_disasterguard_schema_and_rls.sql
-- =============================================================================
-- Tables:
--   1. users
--   2. districts
--   3. villages
--   4. weather_data
--   5. disaster_events
--   6. disaster_predictions
--   7. alerts
--   8. relief_centres
--   9. resources
--  10. resource_allocations
--  11. emergency_reports
-- =============================================================================

BEGIN;

-- 1. users (Administrators & Disaster Officers)
CREATE TABLE IF NOT EXISTS public.users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT DEFAULT 'State Emergency Coordinator',
  role TEXT NOT NULL DEFAULT 'ADMIN' CHECK (role IN ('ADMIN', 'DISASTER_OFFICER')),
  assigned_district TEXT DEFAULT 'Assam State Command (Guwahati)',
  rls_policy_scope TEXT DEFAULT 'ALL_DISTRICTS_READ_WRITE',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. districts
CREATE TABLE IF NOT EXISTS public.districts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Assam',
  population INTEGER NOT NULL,
  monitored_villages_count INTEGER NOT NULL,
  flood_risk_score INTEGER NOT NULL,
  landslide_risk_score INTEGER NOT NULL,
  risk_level TEXT NOT NULL,
  river_basin TEXT NOT NULL,
  current_rainfall_mm REAL NOT NULL,
  river_level_m REAL NOT NULL,
  danger_level_m REAL NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  data_source TEXT NOT NULL DEFAULT 'SIMULATED',
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. villages
CREATE TABLE IF NOT EXISTS public.villages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  district_id TEXT NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  district_name TEXT NOT NULL,
  population INTEGER NOT NULL,
  vulnerable_count INTEGER NOT NULL,
  elevation_m REAL NOT NULL,
  distance_to_river_km REAL NOT NULL,
  slope_deg REAL NOT NULL,
  flood_risk TEXT NOT NULL,
  landslide_risk TEXT NOT NULL,
  overall_risk_score INTEGER NOT NULL,
  evacuation_status TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  data_source TEXT NOT NULL DEFAULT 'SIMULATED'
);

-- 4. weather_data
CREATE TABLE IF NOT EXISTS public.weather_data (
  id SERIAL PRIMARY KEY,
  district_id TEXT NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  district_name TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  rainfall_mm REAL NOT NULL,
  cumulative_rainfall_72h_mm REAL NOT NULL,
  river_water_level_m REAL NOT NULL,
  danger_threshold_m REAL NOT NULL,
  soil_moisture_pct REAL NOT NULL,
  humidity_pct REAL NOT NULL,
  wind_speed_kmh REAL NOT NULL,
  data_source TEXT NOT NULL DEFAULT 'SIMULATED'
);

-- 5. disaster_events
CREATE TABLE IF NOT EXISTS public.disaster_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  hazard_type TEXT NOT NULL,
  districts_affected TEXT NOT NULL,
  villages_affected INTEGER NOT NULL,
  estimated_affected_pop INTEGER NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL,
  started_at TEXT NOT NULL,
  summary TEXT NOT NULL,
  data_source TEXT NOT NULL DEFAULT 'SIMULATED'
);

-- 6. disaster_predictions
CREATE TABLE IF NOT EXISTS public.disaster_predictions (
  id TEXT PRIMARY KEY,
  hazard_type TEXT NOT NULL,
  district_name TEXT NOT NULL,
  village_name TEXT NOT NULL,
  risk_score INTEGER NOT NULL,
  risk_category TEXT NOT NULL,
  confidence_pct INTEGER NOT NULL,
  model_source TEXT NOT NULL,
  key_drivers TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  predicted_at TEXT NOT NULL
);

-- 7. alerts
CREATE TABLE IF NOT EXISTS public.alerts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  hazard_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  district_name TEXT NOT NULL,
  village_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  approved_by TEXT,
  data_source TEXT NOT NULL DEFAULT 'SIMULATED',
  issued_at TEXT NOT NULL
);

-- 8. relief_centres
CREATE TABLE IF NOT EXISTS public.relief_centres (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  district_name TEXT NOT NULL,
  village_name TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  current_occupancy INTEGER NOT NULL,
  status TEXT NOT NULL,
  contact_person TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  medical_staff_count INTEGER NOT NULL,
  water_supply_status TEXT NOT NULL,
  power_backup BOOLEAN NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  data_source TEXT NOT NULL DEFAULT 'SIMULATED'
);

-- 9. resources
CREATE TABLE IF NOT EXISTS public.resources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  total_stock INTEGER NOT NULL,
  available_stock INTEGER NOT NULL CHECK (available_stock >= 0),
  allocated_stock INTEGER NOT NULL CHECK (allocated_stock >= 0),
  minimum_threshold INTEGER NOT NULL,
  depot_location TEXT NOT NULL,
  status TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 10. resource_allocations
CREATE TABLE IF NOT EXISTS public.resource_allocations (
  id TEXT PRIMARY KEY,
  resource_id TEXT NOT NULL REFERENCES public.resources(id) ON DELETE RESTRICT,
  resource_name TEXT NOT NULL,
  category TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  target_village TEXT NOT NULL,
  target_district TEXT NOT NULL,
  priority_score INTEGER NOT NULL,
  status TEXT NOT NULL,
  rationale TEXT NOT NULL,
  engine_type TEXT NOT NULL DEFAULT 'RULE_BASED_DEMO',
  allocated_at TEXT NOT NULL
);

-- 11. emergency_reports
CREATE TABLE IF NOT EXISTS public.emergency_reports (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  report_type TEXT NOT NULL,
  district_name TEXT NOT NULL,
  author TEXT NOT NULL,
  generated_at TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL
);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) & ROLE-BASED ACCESS CONTROL POLICIES
-- Roles:
--   - ADMIN (State Emergency Administrator): Full read/write/approval access
--   - DISASTER_OFFICER (District Disaster Officer): Read access to all tables,
--     can run predictions, draft alerts (PENDING_APPROVAL), recommend allocations,
--     and publish field SITREPs. Only ADMIN or authorized Duty Commanders can
--     modify user roles or override verified alert statuses.
-- =============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.districts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.villages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disaster_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disaster_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.relief_centres ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resource_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_reports ENABLE ROW LEVEL SECURITY;

-- Helper function to inspect current session role claim (Supabase JWT / session setting)
CREATE OR REPLACE FUNCTION public.current_disasterguard_role()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    current_setting('request.jwt.claim.role', true),
    current_setting('app.current_user_role', true),
    'DISASTER_OFFICER'
  );
$$;

-- 1. Read Policies (Authenticated Officers & Administrators can read operational telemetry)
CREATE POLICY "read_all_districts" ON public.districts FOR SELECT USING (true);
CREATE POLICY "read_all_villages" ON public.villages FOR SELECT USING (true);
CREATE POLICY "read_all_weather_data" ON public.weather_data FOR SELECT USING (true);
CREATE POLICY "read_all_disaster_events" ON public.disaster_events FOR SELECT USING (true);
CREATE POLICY "read_all_disaster_predictions" ON public.disaster_predictions FOR SELECT USING (true);
CREATE POLICY "read_all_alerts" ON public.alerts FOR SELECT USING (true);
CREATE POLICY "read_all_relief_centres" ON public.relief_centres FOR SELECT USING (true);
CREATE POLICY "read_all_resources" ON public.resources FOR SELECT USING (true);
CREATE POLICY "read_all_resource_allocations" ON public.resource_allocations FOR SELECT USING (true);
CREATE POLICY "read_all_emergency_reports" ON public.emergency_reports FOR SELECT USING (true);
CREATE POLICY "read_users_directory" ON public.users FOR SELECT USING (true);

-- 2. Write Policies for Predictions, Alerts, Allocations & Reports
CREATE POLICY "officers_insert_predictions" ON public.disaster_predictions
  FOR INSERT WITH CHECK (public.current_disasterguard_role() IN ('ADMIN', 'DISASTER_OFFICER'));

CREATE POLICY "officers_insert_alerts" ON public.alerts
  FOR INSERT WITH CHECK (public.current_disasterguard_role() IN ('ADMIN', 'DISASTER_OFFICER'));

CREATE POLICY "admins_approve_alerts" ON public.alerts
  FOR UPDATE USING (public.current_disasterguard_role() = 'ADMIN');

CREATE POLICY "officers_create_allocations" ON public.resource_allocations
  FOR INSERT WITH CHECK (public.current_disasterguard_role() IN ('ADMIN', 'DISASTER_OFFICER'));

CREATE POLICY "admins_update_allocations_and_stock" ON public.resources
  FOR UPDATE USING (public.current_disasterguard_role() IN ('ADMIN', 'DISASTER_OFFICER'));

CREATE POLICY "officers_publish_reports" ON public.emergency_reports
  FOR INSERT WITH CHECK (public.current_disasterguard_role() IN ('ADMIN', 'DISASTER_OFFICER'));

-- 3. Strict Administrator-Only Role Management Policy
CREATE POLICY "admins_manage_users" ON public.users
  FOR UPDATE USING (public.current_disasterguard_role() = 'ADMIN');

COMMIT;
