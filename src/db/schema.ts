import { pgTable, serial, text, integer, real, boolean, timestamp } from 'drizzle-orm/pg-core';

// 1. users (Authentication & Role-Based Access Control: ADMIN | DISASTER_OFFICER)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').default('State Emergency Coordinator'),
  role: text('role').notNull().default('ADMIN'), // 'ADMIN' | 'DISASTER_OFFICER'
  assignedDistrict: text('assigned_district').default('Assam State Command (Guwahati)'),
  rlsPolicyScope: text('rls_policy_scope').default('ALL_DISTRICTS_READ_WRITE'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 2. districts
export const districts = pgTable('districts', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  state: text('state').notNull().default('Assam'),
  population: integer('population').notNull(),
  monitoredVillagesCount: integer('monitored_villages_count').notNull(),
  floodRiskScore: integer('flood_risk_score').notNull(),
  landslideRiskScore: integer('landslide_risk_score').notNull(),
  riskLevel: text('risk_level').notNull(),
  riverBasin: text('river_basin').notNull(),
  currentRainfallMm: real('current_rainfall_mm').notNull(),
  riverLevelM: real('river_level_m').notNull(),
  dangerLevelM: real('danger_level_m').notNull(),
  lat: real('lat').notNull(),
  lng: real('lng').notNull(),
  dataSource: text('data_source').notNull().default('SIMULATED'),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// 3. villages
export const villages = pgTable('villages', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  districtId: text('district_id').notNull(),
  districtName: text('district_name').notNull(),
  population: integer('population').notNull(),
  vulnerableCount: integer('vulnerable_count').notNull(),
  elevationM: real('elevation_m').notNull(),
  distanceToRiverKm: real('distance_to_river_km').notNull(),
  slopeDeg: real('slope_deg').notNull(),
  floodRisk: text('flood_risk').notNull(),
  landslideRisk: text('landslide_risk').notNull(),
  overallRiskScore: integer('overall_risk_score').notNull(),
  evacuationStatus: text('evacuation_status').notNull(),
  lat: real('lat').notNull(),
  lng: real('lng').notNull(),
  dataSource: text('data_source').notNull().default('SIMULATED'),
});

// 4. weather_data
export const weatherData = pgTable('weather_data', {
  id: serial('id').primaryKey(),
  districtId: text('district_id').notNull(),
  districtName: text('district_name').notNull(),
  recordedAt: text('recorded_at').notNull(),
  rainfallMm: real('rainfall_mm').notNull(),
  cumulativeRainfall72hMm: real('cumulative_rainfall_72h_mm').notNull(),
  riverWaterLevelM: real('river_water_level_m').notNull(),
  dangerThresholdM: real('danger_threshold_m').notNull(),
  soilMoisturePct: real('soil_moisture_pct').notNull(),
  humidityPct: real('humidity_pct').notNull(),
  windSpeedKmh: real('wind_speed_kmh').notNull(),
  dataSource: text('data_source').notNull().default('SIMULATED'),
});

// Legacy alias table kept in sync
export const weatherObservations = pgTable('weather_observations', {
  id: serial('id').primaryKey(),
  districtId: text('district_id').notNull(),
  districtName: text('district_name').notNull(),
  recordedAt: text('recorded_at').notNull(),
  rainfallMm: real('rainfall_mm').notNull(),
  cumulativeRainfall72hMm: real('cumulative_rainfall_72h_mm').notNull(),
  riverWaterLevelM: real('river_water_level_m').notNull(),
  dangerThresholdM: real('danger_threshold_m').notNull(),
  soilMoisturePct: real('soil_moisture_pct').notNull(),
  humidityPct: real('humidity_pct').notNull(),
  windSpeedKmh: real('wind_speed_kmh').notNull(),
  dataSource: text('data_source').notNull().default('SIMULATED'),
});

// 4b. open_meteo_weather_records (Timestamped Historical Observations, Current Conditions & Forecasts)
export const openMeteoWeatherRecords = pgTable('open_meteo_weather_records', {
  id: serial('id').primaryKey(),
  recordId: text('record_id').notNull().unique(),
  locationName: text('location_name').notNull(),
  districtId: text('district_id').notNull(),
  districtName: text('district_name').notNull(),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  elevationM: real('elevation_m'),
  temporalClassification: text('temporal_classification').notNull(), // 'HISTORICAL_OBSERVATION' | 'CURRENT_CONDITION' | 'WEATHER_FORECAST'
  observationTimeIso: text('observation_time_iso').notNull(),
  fetchedAtIso: text('fetched_at_iso').notNull(),
  temperatureC: real('temperature_c'),
  apparentTemperatureC: real('apparent_temperature_c'),
  temperatureMaxC: real('temperature_max_c'),
  temperatureMinC: real('temperature_min_c'),
  observedRainfallMm: real('observed_rainfall_mm'), // Strictly null for WEATHER_FORECAST
  observedRainfall24hMm: real('observed_rainfall_24h_mm'), // Strictly null for WEATHER_FORECAST
  observedRainfall72hMm: real('observed_rainfall_72h_mm'), // Strictly null for WEATHER_FORECAST
  forecastPrecipitationMm: real('forecast_precipitation_mm'), // Strictly null for HISTORICAL_OBSERVATION
  forecastPrecipitation24hMm: real('forecast_precipitation_24h_mm'),
  forecastPrecipitation72hMm: real('forecast_precipitation_72h_mm'),
  precipitationProbabilityPct: real('precipitation_probability_pct'),
  relativeHumidityPct: real('relative_humidity_pct'),
  windSpeedKmh: real('wind_speed_kmh'),
  soilMoisturePct: real('soil_moisture_pct'),
  weatherCode: integer('weather_code'),
  weatherSummary: text('weather_summary').notNull(),
  weatherSource: text('weather_source').notNull(),
  apiStatus: text('api_status').notNull().default('LIVE_OPEN_METEO'),
  missingFields: text('missing_fields').notNull().default('NONE'),
});

// 5. disaster_events
export const disasterEvents = pgTable('disaster_events', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  hazardType: text('hazard_type').notNull(),
  districtsAffected: text('districts_affected').notNull(),
  villagesAffected: integer('villages_affected').notNull(),
  estimatedAffectedPop: integer('estimated_affected_pop').notNull(),
  severity: text('severity').notNull(),
  status: text('status').notNull(),
  startedAt: text('started_at').notNull(),
  summary: text('summary').notNull(),
  dataSource: text('data_source').notNull().default('SIMULATED'),
});

// 6. disaster_predictions
export const disasterPredictions = pgTable('disaster_predictions', {
  id: text('id').primaryKey(),
  hazardType: text('hazard_type').notNull(),
  districtName: text('district_name').notNull(),
  villageName: text('village_name').notNull(),
  riskScore: integer('risk_score').notNull(),
  riskCategory: text('risk_category').notNull(),
  confidencePct: integer('confidence_pct').notNull(),
  modelSource: text('model_source').notNull(),
  keyDrivers: text('key_drivers').notNull(),
  recommendedAction: text('recommended_action').notNull(),
  predictedAt: text('predicted_at').notNull(),
});

// Legacy alias table kept in sync
export const predictions = pgTable('predictions', {
  id: text('id').primaryKey(),
  hazardType: text('hazard_type').notNull(),
  districtName: text('district_name').notNull(),
  villageName: text('village_name').notNull(),
  riskScore: integer('risk_score').notNull(),
  riskCategory: text('risk_category').notNull(),
  confidencePct: integer('confidence_pct').notNull(),
  modelSource: text('model_source').notNull(),
  keyDrivers: text('key_drivers').notNull(),
  recommendedAction: text('recommended_action').notNull(),
  predictedAt: text('predicted_at').notNull(),
});

// 7. alerts
export const alerts = pgTable('alerts', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  hazardType: text('hazard_type').notNull(),
  severity: text('severity').notNull(),
  districtName: text('district_name').notNull(),
  villageName: text('village_name').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull(),
  approvedBy: text('approved_by'),
  dataSource: text('data_source').notNull().default('SIMULATED'),
  issuedAt: text('issued_at').notNull(),
});

// 8. relief_centres
export const reliefCentres = pgTable('relief_centres', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  districtName: text('district_name').notNull(),
  villageName: text('village_name').notNull(),
  capacity: integer('capacity').notNull(),
  currentOccupancy: integer('current_occupancy').notNull(),
  status: text('status').notNull(),
  contactPerson: text('contact_person').notNull(),
  contactPhone: text('contact_phone').notNull(),
  medicalStaffCount: integer('medical_staff_count').notNull(),
  waterSupplyStatus: text('water_supply_status').notNull(),
  powerBackup: boolean('power_backup').notNull(),
  lat: real('lat').notNull(),
  lng: real('lng').notNull(),
  dataSource: text('data_source').notNull().default('SIMULATED'),
});

// 9. resources
export const resources = pgTable('resources', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  unit: text('unit').notNull(),
  totalStock: integer('total_stock').notNull(),
  availableStock: integer('available_stock').notNull(),
  allocatedStock: integer('allocated_stock').notNull(),
  minimumThreshold: integer('minimum_threshold').notNull(),
  depotLocation: text('depot_location').notNull(),
  status: text('status').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// 10. resource_allocations
export const resourceAllocations = pgTable('resource_allocations', {
  id: text('id').primaryKey(),
  resourceId: text('resource_id').notNull(),
  resourceName: text('resource_name').notNull(),
  category: text('category').notNull(),
  quantity: integer('quantity').notNull(),
  unit: text('unit').notNull(),
  targetVillage: text('target_village').notNull(),
  targetDistrict: text('target_district').notNull(),
  priorityScore: integer('priority_score').notNull(),
  status: text('status').notNull(),
  rationale: text('rationale').notNull(),
  engineType: text('engine_type').notNull().default('RULE_BASED_DEMO'),
  allocatedAt: text('allocated_at').notNull(),
});

// Legacy alias table kept in sync
export const allocations = pgTable('allocations', {
  id: text('id').primaryKey(),
  resourceId: text('resource_id').notNull(),
  resourceName: text('resource_name').notNull(),
  category: text('category').notNull(),
  quantity: integer('quantity').notNull(),
  unit: text('unit').notNull(),
  targetVillage: text('target_village').notNull(),
  targetDistrict: text('target_district').notNull(),
  priorityScore: integer('priority_score').notNull(),
  status: text('status').notNull(),
  rationale: text('rationale').notNull(),
  engineType: text('engine_type').notNull().default('RULE_BASED_DEMO'),
  allocatedAt: text('allocated_at').notNull(),
});

// 11. emergency_reports
export const emergencyReports = pgTable('emergency_reports', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  reportType: text('report_type').notNull(),
  districtName: text('district_name').notNull(),
  author: text('author').notNull(),
  generatedAt: text('generated_at').notNull(),
  summary: text('summary').notNull(),
  status: text('status').notNull(),
});

// 12. emergency_contacts (Emergency Communication Center - Verified & Consenting Contacts)
export const emergencyContacts = pgTable('emergency_contacts', {
  id: text('id').primaryKey(),
  fullName: text('full_name').notNull(),
  mobileNumber: text('mobile_number').notNull(), // E.164 with country code e.g. +919435011201
  emailAddress: text('email_address').notNull(),
  state: text('state').notNull().default('Assam'),
  district: text('district').notNull(),
  villageOrLocality: text('village_or_locality').notNull(),
  contactCategory: text('contact_category').notNull(), // 'Resident' | 'Emergency Officer' | 'Rescue Team' | 'Hospital' | 'Relief Centre' | 'Administrator'
  preferredChannels: text('preferred_channels').notNull().default('Both'), // 'SMS' | 'Email' | 'Both'
  consentStatus: text('consent_status').notNull().default('GRANTED'), // 'GRANTED' | 'PENDING' | 'REVOKED'
  verificationStatus: text('verification_status').notNull().default('VERIFIED'), // 'VERIFIED' | 'UNVERIFIED'
  isActive: boolean('is_active').notNull().default(true),
  isTestRecipient: boolean('is_test_recipient').notNull().default(false),
  languagePreference: text('language_preference').notNull().default('en'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// 13. notification_preferences (Per-Contact Opt-In, Severity Threshold & Cooldown Preferences)
export const notificationPreferences = pgTable('notification_preferences', {
  id: text('id').primaryKey(),
  contactId: text('contact_id')
    .notNull()
    .references(() => emergencyContacts.id, { onDelete: 'cascade' }),
  smsOptIn: boolean('sms_opt_in').notNull().default(true),
  emailOptIn: boolean('email_opt_in').notNull().default(true),
  minSeverityThreshold: text('min_severity_threshold').notNull().default('HIGH'), // 'HIGH' | 'CRITICAL'
  quietHoursEnabled: boolean('quiet_hours_enabled').notNull().default(false),
  cooldownMinutes: integer('cooldown_minutes').notNull().default(30),
  optedOutAt: text('opted_out_at'),
  updatedAt: text('updated_at').notNull(),
});

// 14. notification_rules (Automated Alert Detection & Dispatch Governance Rules)
export const notificationRules = pgTable('notification_rules', {
  id: text('id').primaryKey(),
  ruleName: text('rule_name').notNull(),
  hazardType: text('hazard_type').notNull(), // 'ALL' | 'FLOOD' | 'LANDSLIDE' | 'EROSION' | 'CYCLONIC_STORM'
  minSeverity: text('min_severity').notNull().default('HIGH'), // 'HIGH' | 'CRITICAL'
  minRiskScore: integer('min_risk_score').notNull().default(70),
  targetCategories: text('target_categories').notNull(), // Comma-separated categories
  channels: text('channels').notNull().default('Both'), // 'SMS' | 'Email' | 'Both'
  requireAdminApproval: boolean('require_admin_approval').notNull().default(true),
  blockDemoAutoSend: boolean('block_demo_auto_send').notNull().default(true),
  cooldownMinutes: integer('cooldown_minutes').notNull().default(30),
  maxRetries: integer('max_retries').notNull().default(3),
  testModeEnforced: boolean('test_mode_enforced').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: text('updated_at').notNull(),
});

// 15. notification_templates (DLT-Compatible SMS & Responsive HTML Email Templates)
export const notificationTemplates = pgTable('notification_templates', {
  id: text('id').primaryKey(),
  templateName: text('template_name').notNull(),
  channel: text('channel').notNull(), // 'SMS' | 'EMAIL'
  languageCode: text('language_code').notNull().default('en'), // 'en' | 'as' | 'bn'
  dltTemplateId: text('dlt_template_id'),
  senderId: text('sender_id'),
  subjectTemplate: text('subject_template'),
  bodyTemplate: text('body_template').notNull(),
  htmlTemplate: text('html_template'),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: text('updated_at').notNull(),
});

// 16. notification_approvals (Administrator Approval Queue for HIGH & CRITICAL Alerts)
export const notificationApprovals = pgTable('notification_approvals', {
  id: text('id').primaryKey(),
  alertId: text('alert_id').notNull(),
  hazardType: text('hazard_type').notNull(),
  severity: text('severity').notNull(), // 'HIGH' | 'CRITICAL'
  riskScore: integer('risk_score').notNull(),
  riskCategory: text('risk_category').notNull(),
  districtName: text('district_name').notNull(),
  villageName: text('village_name').notNull(),
  alertTitle: text('alert_title').notNull(),
  alertTimestamp: text('alert_timestamp').notNull(),
  dataProvenance: text('data_provenance').notNull(), // 'SIMULATED_TEST_MODE' | 'ML_PREDICTION_ASSESSMENT' | 'VERIFIED_OBSERVATION'
  verifiedWeatherObservations: text('verified_weather_observations').notNull(),
  forecastSeparatedSummary: text('forecast_separated_summary').notNull(),
  mlPredictionSummary: text('ml_prediction_summary').notNull(),
  mlModelVersion: text('ml_model_version').notNull(),
  recommendedSafetyActions: text('recommended_safety_actions').notNull(),
  matchedContactsCount: integer('matched_contacts_count').notNull().default(0),
  eligibleVerifiedContactsCount: integer('eligible_verified_contacts_count').notNull().default(0),
  smsPreviewText: text('sms_preview_text').notNull(),
  emailSubjectPreview: text('email_subject_preview').notNull(),
  emailHtmlPreview: text('email_html_preview').notNull(),
  approvalStatus: text('approval_status').notNull().default('PENDING_APPROVAL'), // 'PENDING_APPROVAL' | 'ESCALATED_REVIEW' | 'APPROVED' | 'REJECTED'
  deliveryMode: text('delivery_mode').notNull().default('TEST_MODE'), // 'TEST_MODE' | 'LIVE_AUTHORIZED'
  reviewedBy: text('reviewed_by'),
  reviewedAt: text('reviewed_at'),
  reviewNotes: text('review_notes'),
  escalatedBy: text('escalated_by'),
  escalatedAt: text('escalated_at'),
  createdAt: text('created_at').notNull(),
});

// 17. notification_logs (Idempotent Dispatch Ledger for SMS & Email)
export const notificationLogs = pgTable('notification_logs', {
  id: text('id').primaryKey(),
  idempotencyKey: text('idempotency_key').notNull().unique(),
  approvalId: text('approval_id').notNull(),
  alertId: text('alert_id').notNull(),
  contactId: text('contact_id').notNull(),
  recipientName: text('recipient_name').notNull(),
  recipientDestination: text('recipient_destination').notNull(),
  contactCategory: text('contact_category').notNull(),
  districtName: text('district_name').notNull(),
  villageName: text('village_name').notNull(),
  channel: text('channel').notNull(), // 'SMS' | 'EMAIL'
  providerName: text('provider_name').notNull(), // 'MSG91' | 'RESEND'
  deliveryMode: text('delivery_mode').notNull().default('TEST_MODE'), // 'TEST_MODE' | 'LIVE_AUTHORIZED'
  status: text('status').notNull(), // 'PENDING_APPROVAL' | 'APPROVED' | 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED' | 'REJECTED'
  subject: text('subject'),
  messageContent: text('message_content').notNull(),
  providerMessageId: text('provider_message_id'),
  providerResponseSummary: text('provider_response_summary').notNull(),
  retryCount: integer('retry_count').notNull().default(0),
  errorMessage: text('error_message'),
  approvedBy: text('approved_by'),
  sentAt: text('sent_at'),
  deliveredAt: text('delivered_at'),
  createdAt: text('created_at').notNull(),
});

// 18. notification_delivery_events (Granular Audit Trail & DLR Webhook Event Log)
export const notificationDeliveryEvents = pgTable('notification_delivery_events', {
  id: text('id').primaryKey(),
  notificationLogId: text('notification_log_id').notNull(),
  idempotencyKey: text('idempotency_key').notNull(),
  alertId: text('alert_id').notNull(),
  channel: text('channel').notNull(), // 'SMS' | 'EMAIL' | 'PUSH' | 'GOVERNANCE'
  providerName: text('provider_name').notNull(), // 'MSG91' | 'RESEND' | 'GMAIL_SMTP' | 'ANDROID_GATEWAY' | 'FIREBASE_FCM' | 'ASDMA_AUDIT'
  eventType: text('event_type').notNull(), // 'STAGE_CREATED' | 'MESSAGE_EDITED' | 'ESCALATED' | 'APPROVED' | 'REJECTED' | 'QUEUED' | 'API_ACCEPTED_SENT' | 'DELIVERY_CONFIRMED' | 'DELIVERY_FAILED' | 'RETRY_BACKOFF' | 'IDEMPOTENCY_DUPLICATE_BLOCKED' | 'COOLDOWN_SUPPRESSED'
  providerEventId: text('provider_event_id'),
  actor: text('actor').notNull(),
  eventTimestamp: text('event_timestamp').notNull(),
  details: text('details').notNull(),
});

// 19. push_device_registrations (FCM Web & Mobile Push Device Registry)
export const pushDeviceRegistrations = pgTable('push_device_registrations', {
  id: text('id').primaryKey(),
  userUid: text('user_uid'),
  contactId: text('contact_id').references(() => emergencyContacts.id, { onDelete: 'set null' }),
  fcmToken: text('fcm_token').notNull().unique(),
  deviceName: text('device_name').notNull(),
  deviceType: text('device_type').notNull().default('DESKTOP'), // 'DESKTOP' | 'MOBILE' | 'TABLET' | 'OTHER'
  browserType: text('browser_type').notNull().default('CHROME'), // 'CHROME' | 'EDGE' | 'FIREFOX' | 'SAFARI' | 'BRAVE' | 'OTHER'
  osPlatform: text('os_platform').notNull().default('Unknown OS'),
  notificationConsent: text('notification_consent').notNull().default('GRANTED'), // 'GRANTED' | 'DENIED' | 'REVOKED' | 'DEFAULT'
  isActive: boolean('is_active').notNull().default(true),
  isTestDevice: boolean('is_test_device').notNull().default(true),
  registeredAt: text('registered_at').notNull(),
  lastActiveAt: text('last_active_at').notNull(),
  preferences: text('preferences').notNull().default('{}'),
});

