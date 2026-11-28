-- =============================================================================
-- DisasterGuard – Disaster Early Warning & Relief Resource Allocation System
-- Supabase PostgreSQL Migration: 0002_reconciled_disasterguard_schema_and_rls.sql
-- =============================================================================
-- Reconciled Single-Source-of-Truth Schema with Compatibility Views,
-- Security, Row Level Security (RLS) & Multi-Channel Notification Tables
--
-- Primary Physical Tables:
--   1. public.users
--   2. public.districts
--   3. public.villages
--   4. public.weather_observations
--   5. public.open_meteo_weather_records
--   6. public.disaster_events
--   7. public.predictions
--   8. public.alerts
--   9. public.relief_centres
--  10. public.resources
--  11. public.allocations
--  12. public.emergency_reports
--  13. public.emergency_contacts
--  14. public.notification_preferences
--  15. public.notification_rules
--  16. public.notification_templates
--  17. public.notification_approvals
--  18. public.notification_logs
--  19. public.notification_delivery_events
--
-- Compatibility Views (Single Source of Truth, No Redundant Tables):
--   - public.weather_data -> public.weather_observations
--   - public.disaster_predictions -> public.predictions
--   - public.resource_allocations -> public.allocations
-- =============================================================================

BEGIN;

-- 1. users (Administrators & Disaster Officers linked to Firebase UIDs)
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

CREATE INDEX IF NOT EXISTS idx_villages_district ON public.villages (district_id);
CREATE INDEX IF NOT EXISTS idx_villages_risk ON public.villages (overall_risk_score, flood_risk, landslide_risk);

-- 4. weather_observations (Primary Physical Table for all weather observation records)
CREATE TABLE IF NOT EXISTS public.weather_observations (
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

CREATE INDEX IF NOT EXISTS idx_weather_observations_district ON public.weather_observations (district_id);

-- Compatibility View for weather_data (Single source of truth)
CREATE OR REPLACE VIEW public.weather_data AS 
  SELECT * FROM public.weather_observations;

-- 5. open_meteo_weather_records (Timestamped Historical Observations, Current Conditions & Forecasts)
CREATE TABLE IF NOT EXISTS public.open_meteo_weather_records (
  id SERIAL PRIMARY KEY,
  record_id TEXT NOT NULL UNIQUE,
  location_name TEXT NOT NULL,
  district_id TEXT NOT NULL,
  district_name TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  elevation_m REAL,
  temporal_classification TEXT NOT NULL CHECK (temporal_classification IN ('HISTORICAL_OBSERVATION', 'CURRENT_CONDITION', 'WEATHER_FORECAST')),
  observation_time_iso TEXT NOT NULL,
  fetched_at_iso TEXT NOT NULL,
  temperature_c REAL,
  apparent_temperature_c REAL,
  temperature_max_c REAL,
  temperature_min_c REAL,
  observed_rainfall_mm REAL,
  observed_rainfall_24h_mm REAL,
  observed_rainfall_72h_mm REAL,
  forecast_precipitation_mm REAL,
  forecast_precipitation_24h_mm REAL,
  forecast_precipitation_72h_mm REAL,
  precipitation_probability_pct REAL,
  relative_humidity_pct REAL,
  wind_speed_kmh REAL,
  soil_moisture_pct REAL,
  weather_code INTEGER,
  weather_summary TEXT NOT NULL,
  weather_source TEXT NOT NULL,
  api_status TEXT NOT NULL DEFAULT 'LIVE_OPEN_METEO',
  missing_fields TEXT NOT NULL DEFAULT 'NONE'
);

CREATE INDEX IF NOT EXISTS idx_open_meteo_records_geo ON public.open_meteo_weather_records (district_id, temporal_classification);
CREATE INDEX IF NOT EXISTS idx_open_meteo_records_time ON public.open_meteo_weather_records (observation_time_iso);
CREATE INDEX IF NOT EXISTS idx_open_meteo_record_id ON public.open_meteo_weather_records (record_id);

-- 6. disaster_events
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

-- 7. predictions (Primary Physical Table for all ML predictions)
CREATE TABLE IF NOT EXISTS public.predictions (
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

CREATE INDEX IF NOT EXISTS idx_predictions_hazard ON public.predictions (hazard_type, risk_score);

-- Compatibility View for disaster_predictions (Single source of truth)
CREATE OR REPLACE VIEW public.disaster_predictions AS 
  SELECT * FROM public.predictions;

-- 8. alerts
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

CREATE INDEX IF NOT EXISTS idx_alerts_status ON public.alerts (status);

-- 9. relief_centres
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

-- 10. resources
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

-- 11. allocations (Primary Physical Table for all allocation consignments)
CREATE TABLE IF NOT EXISTS public.allocations (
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

CREATE INDEX IF NOT EXISTS idx_allocations_resource ON public.allocations (resource_id);
CREATE INDEX IF NOT EXISTS idx_allocations_district ON public.allocations (target_district);

-- Compatibility View for resource_allocations (Single source of truth)
CREATE OR REPLACE VIEW public.resource_allocations AS 
  SELECT * FROM public.allocations;

-- 12. emergency_reports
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

-- 13. emergency_contacts (Verified & Consenting Emergency Notification Recipients)
CREATE TABLE IF NOT EXISTS public.emergency_contacts (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  mobile_number TEXT NOT NULL,
  email_address TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Assam',
  district TEXT NOT NULL,
  village_or_locality TEXT NOT NULL,
  contact_category TEXT NOT NULL CHECK (contact_category IN ('Resident', 'Emergency Officer', 'Rescue Team', 'Hospital', 'Relief Centre', 'Administrator')),
  preferred_channels TEXT NOT NULL DEFAULT 'Both' CHECK (preferred_channels IN ('SMS', 'Email', 'Both', 'Push', 'In-App', 'All')),
  consent_status TEXT NOT NULL DEFAULT 'GRANTED' CHECK (consent_status IN ('GRANTED', 'PENDING', 'REVOKED')),
  verification_status TEXT NOT NULL DEFAULT 'VERIFIED' CHECK (verification_status IN ('VERIFIED', 'UNVERIFIED')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_test_recipient BOOLEAN NOT NULL DEFAULT false,
  language_preference TEXT NOT NULL DEFAULT 'en',
  fcm_token TEXT, -- Optional token for Firebase Cloud Messaging push
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_emergency_contacts_geo ON public.emergency_contacts (district, village_or_locality);
CREATE INDEX IF NOT EXISTS idx_emergency_contacts_eligibility ON public.emergency_contacts (is_active, consent_status, verification_status);

-- 14. notification_preferences (Multi-channel Opt-In & Quiet Hours)
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL REFERENCES public.emergency_contacts(id) ON DELETE CASCADE,
  sms_opt_in BOOLEAN NOT NULL DEFAULT true,
  email_opt_in BOOLEAN NOT NULL DEFAULT true,
  push_opt_in BOOLEAN NOT NULL DEFAULT true,
  in_app_opt_in BOOLEAN NOT NULL DEFAULT true,
  min_severity_threshold TEXT NOT NULL DEFAULT 'HIGH',
  quiet_hours_enabled BOOLEAN NOT NULL DEFAULT false,
  cooldown_minutes INTEGER NOT NULL DEFAULT 30,
  opted_out_at TEXT,
  updated_at TEXT NOT NULL
);

-- 15. notification_rules
CREATE TABLE IF NOT EXISTS public.notification_rules (
  id TEXT PRIMARY KEY,
  rule_name TEXT NOT NULL,
  hazard_type TEXT NOT NULL,
  min_severity TEXT NOT NULL DEFAULT 'HIGH',
  min_risk_score INTEGER NOT NULL DEFAULT 70,
  target_categories TEXT NOT NULL,
  channels TEXT NOT NULL DEFAULT 'Both',
  require_admin_approval BOOLEAN NOT NULL DEFAULT true,
  block_demo_auto_send BOOLEAN NOT NULL DEFAULT true,
  cooldown_minutes INTEGER NOT NULL DEFAULT 30,
  max_retries INTEGER NOT NULL DEFAULT 3,
  test_mode_enforced BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TEXT NOT NULL
);

-- 16. notification_templates
CREATE TABLE IF NOT EXISTS public.notification_templates (
  id TEXT PRIMARY KEY,
  template_name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('SMS', 'EMAIL', 'PUSH', 'IN_APP')),
  language_code TEXT NOT NULL DEFAULT 'en',
  dlt_template_id TEXT,
  sender_id TEXT,
  subject_template TEXT,
  body_template TEXT NOT NULL,
  html_template TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TEXT NOT NULL
);

-- 17. notification_approvals
CREATE TABLE IF NOT EXISTS public.notification_approvals (
  id TEXT PRIMARY KEY,
  alert_id TEXT NOT NULL,
  hazard_type TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('HIGH', 'CRITICAL')),
  risk_score INTEGER NOT NULL,
  risk_category TEXT NOT NULL,
  district_name TEXT NOT NULL,
  village_name TEXT NOT NULL,
  alert_title TEXT NOT NULL,
  alert_timestamp TEXT NOT NULL,
  data_provenance TEXT NOT NULL,
  verified_weather_observations TEXT NOT NULL,
  forecast_separated_summary TEXT NOT NULL,
  ml_prediction_summary TEXT NOT NULL,
  ml_model_version TEXT NOT NULL,
  recommended_safety_actions TEXT NOT NULL,
  matched_contacts_count INTEGER NOT NULL DEFAULT 0,
  eligible_verified_contacts_count INTEGER NOT NULL DEFAULT 0,
  sms_preview_text TEXT NOT NULL,
  email_subject_preview TEXT NOT NULL,
  email_html_preview TEXT NOT NULL,
  approval_status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (approval_status IN ('PENDING_APPROVAL', 'ESCALATED_REVIEW', 'APPROVED', 'REJECTED')),
  delivery_mode TEXT NOT NULL DEFAULT 'TEST_MODE' CHECK (delivery_mode IN ('TEST_MODE', 'LIVE_AUTHORIZED')),
  reviewed_by TEXT,
  reviewed_at TEXT,
  review_notes TEXT,
  escalated_by TEXT,
  escalated_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notification_approvals_alert ON public.notification_approvals (alert_id, approval_status);

-- 18. notification_logs (Idempotent Dispatch Ledger for all notification channels)
CREATE TABLE IF NOT EXISTS public.notification_logs (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  approval_id TEXT NOT NULL,
  alert_id TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_destination TEXT NOT NULL,
  contact_category TEXT NOT NULL,
  district_name TEXT NOT NULL,
  village_name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('SMS', 'EMAIL', 'PUSH', 'IN_APP')),
  provider_name TEXT NOT NULL CHECK (provider_name IN ('ANDROID_SMS_GATEWAY', 'GMAIL_SMTP', 'FIREBASE_FCM', 'IN_APP', 'MSG91', 'RESEND')),
  delivery_mode TEXT NOT NULL DEFAULT 'TEST_MODE' CHECK (delivery_mode IN ('TEST_MODE', 'LIVE_AUTHORIZED')),
  status TEXT NOT NULL CHECK (status IN ('PENDING_APPROVAL', 'APPROVED', 'QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'REJECTED')),
  subject TEXT,
  message_content TEXT NOT NULL,
  provider_message_id TEXT,
  provider_response_summary TEXT NOT NULL,
  retry_count INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  approved_by TEXT,
  sent_at TEXT,
  delivered_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notification_logs_idempotency ON public.notification_logs (idempotency_key);
CREATE INDEX IF NOT EXISTS idx_notification_logs_alert ON public.notification_logs (alert_id, channel, status);

-- 19. notification_delivery_events (Audit Trail & Delivery Webhook Event Log)
CREATE TABLE IF NOT EXISTS public.notification_delivery_events (
  id TEXT PRIMARY KEY,
  notification_log_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  alert_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  provider_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  provider_event_id TEXT,
  actor TEXT NOT NULL,
  event_timestamp TEXT NOT NULL,
  details TEXT NOT NULL
);

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- =============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.districts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.villages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weather_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.open_meteo_weather_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disaster_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.relief_centres ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_delivery_events ENABLE ROW LEVEL SECURITY;

-- Operational Telemetry Read Policies (All authenticated users and application services)
CREATE POLICY "read_all_districts" ON public.districts FOR SELECT USING (true);
CREATE POLICY "read_all_villages" ON public.villages FOR SELECT USING (true);
CREATE POLICY "read_all_weather_observations" ON public.weather_observations FOR SELECT USING (true);
CREATE POLICY "read_all_open_meteo" ON public.open_meteo_weather_records FOR SELECT USING (true);
CREATE POLICY "read_all_disaster_events" ON public.disaster_events FOR SELECT USING (true);
CREATE POLICY "read_all_predictions" ON public.predictions FOR SELECT USING (true);
CREATE POLICY "read_all_alerts" ON public.alerts FOR SELECT USING (true);
CREATE POLICY "read_all_relief_centres" ON public.relief_centres FOR SELECT USING (true);
CREATE POLICY "read_all_resources" ON public.resources FOR SELECT USING (true);
CREATE POLICY "read_all_allocations" ON public.allocations FOR SELECT USING (true);
CREATE POLICY "read_all_emergency_reports" ON public.emergency_reports FOR SELECT USING (true);

-- Restricted Access to PII, Directory, and Governance Records
-- Only database superuser / server role (current_user = 'postgres'), service_role, or ADMIN JWTs may read or write
CREATE POLICY "admin_service_users" ON public.users
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' = 'ADMIN');

CREATE POLICY "admin_service_emergency_contacts" ON public.emergency_contacts
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' = 'ADMIN');

CREATE POLICY "admin_service_notification_preferences" ON public.notification_preferences
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' = 'ADMIN');

CREATE POLICY "admin_service_notification_rules" ON public.notification_rules
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' = 'ADMIN');

CREATE POLICY "admin_service_notification_templates" ON public.notification_templates
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' = 'ADMIN');

CREATE POLICY "admin_service_notification_approvals" ON public.notification_approvals
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' = 'ADMIN');

CREATE POLICY "admin_service_notification_logs" ON public.notification_logs
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' = 'ADMIN');

CREATE POLICY "admin_service_notification_events" ON public.notification_delivery_events
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' = 'ADMIN');

-- Server-side / Authenticated write policies for operational entities
CREATE POLICY "service_write_weather" ON public.weather_observations
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' IN ('ADMIN', 'DISASTER_OFFICER'));

CREATE POLICY "service_write_open_meteo" ON public.open_meteo_weather_records
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' IN ('ADMIN', 'DISASTER_OFFICER'));

CREATE POLICY "service_write_predictions" ON public.predictions
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' IN ('ADMIN', 'DISASTER_OFFICER'));

CREATE POLICY "service_write_alerts" ON public.alerts
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' IN ('ADMIN', 'DISASTER_OFFICER'));

CREATE POLICY "service_write_resources" ON public.resources
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' IN ('ADMIN', 'DISASTER_OFFICER'));

CREATE POLICY "service_write_allocations" ON public.allocations
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' IN ('ADMIN', 'DISASTER_OFFICER'));

CREATE POLICY "service_write_reports" ON public.emergency_reports
  FOR ALL USING (current_user = 'postgres' OR auth.role() = 'service_role' OR auth.jwt() ->> 'role' IN ('ADMIN', 'DISASTER_OFFICER'));

COMMIT;
