-- DisasterGuard Supabase PostgreSQL Migration 0002
-- Phase 5C: Push Device Registrations for FCM Web & Mobile Push Notifications

CREATE TABLE IF NOT EXISTS push_device_registrations (
  id TEXT PRIMARY KEY,
  user_uid TEXT,
  contact_id TEXT REFERENCES emergency_contacts(id) ON DELETE SET NULL,
  fcm_token TEXT NOT NULL UNIQUE,
  device_name TEXT NOT NULL,
  device_type TEXT NOT NULL DEFAULT 'DESKTOP' CHECK (device_type IN ('DESKTOP', 'MOBILE', 'TABLET', 'OTHER')),
  browser_type TEXT NOT NULL DEFAULT 'CHROME' CHECK (browser_type IN ('CHROME', 'EDGE', 'FIREFOX', 'SAFARI', 'BRAVE', 'OTHER')),
  os_platform TEXT NOT NULL DEFAULT 'Unknown OS',
  notification_consent TEXT NOT NULL DEFAULT 'GRANTED' CHECK (notification_consent IN ('GRANTED', 'DENIED', 'REVOKED', 'DEFAULT')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_test_device BOOLEAN NOT NULL DEFAULT TRUE,
  registered_at TEXT NOT NULL,
  last_active_at TEXT NOT NULL,
  preferences TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_push_device_fcm_token ON push_device_registrations(fcm_token);
CREATE INDEX IF NOT EXISTS idx_push_device_contact_id ON push_device_registrations(contact_id);
CREATE INDEX IF NOT EXISTS idx_push_device_active ON push_device_registrations(is_active);
