export type NavigationPage =
  | 'overview'
  | 'weather-telemetry'
  | 'flood-prediction'
  | 'landslide-prediction'
  | 'gis-map'
  | 'alerts'
  | 'emergency-comm'
  | 'resource-allocation'
  | 'affected-population'
  | 'relief-centres'
  | 'disaster-events'
  | 'reports'
  | 'ai-assistant'
  | 'settings';

export type RiskLevel = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';
export type HazardType = 'FLOOD' | 'LANDSLIDE' | 'EROSION' | 'CYCLONIC_STORM';
export type DataOrigin =
  | 'SIMULATED'
  | 'OBSERVATION_DEMO'
  | 'OPEN_METEO_OBSERVED'
  | 'OPEN_METEO_FORECAST'
  | 'FORECAST_SCENARIO'
  | 'RULE_BASED_DEMO'
  | 'EXTERNAL_ML_STUB';

export type TemporalWeatherClassification =
  | 'HISTORICAL_OBSERVATION'
  | 'CURRENT_CONDITION'
  | 'WEATHER_FORECAST';

export interface DistrictRecord {
  id: string;
  name: string;
  state: string;
  population: number;
  monitoredVillagesCount: number;
  floodRiskScore: number;
  landslideRiskScore: number;
  riskLevel: RiskLevel;
  riverBasin: string;
  currentRainfallMm: number;
  riverLevelM: number;
  dangerLevelM: number;
  lat: number;
  lng: number;
  dataSource: string;
}

export interface VillageRecord {
  id: string;
  name: string;
  districtId: string;
  districtName: string;
  population: number;
  vulnerableCount: number;
  elevationM: number;
  distanceToRiverKm: number;
  slopeDeg: number;
  floodRisk: RiskLevel;
  landslideRisk: RiskLevel;
  overallRiskScore: number;
  evacuationStatus: 'STANDBY' | 'ADVISORY' | 'EVACUATING' | 'SAFE';
  lat: number;
  lng: number;
  dataSource: string;
}

export interface WeatherObservationRecord {
  id?: number;
  districtId: string;
  districtName: string;
  recordedAt: string;
  rainfallMm: number;
  cumulativeRainfall72hMm: number;
  riverWaterLevelM: number;
  dangerThresholdM: number;
  soilMoisturePct: number;
  humidityPct: number;
  windSpeedKmh: number;
  dataSource: string;
}

export interface PredictionRecord {
  id: string;
  hazardType: 'FLOOD' | 'LANDSLIDE' | 'RAINFALL';
  districtName: string;
  villageName: string;
  riskScore: number;
  riskCategory: RiskLevel;
  confidencePct: number;
  modelSource: string;
  keyDrivers: string;
  recommendedAction: string;
  predictedAt: string;
}

export interface AlertRiskIndicator {
  label: string;
  observedValue: string;
  thresholdValue: string;
  status: 'BREACHED' | 'ELEVATED' | 'NOMINAL';
}

export interface AlertRecord {
  id: string;
  title: string;
  hazardType: HazardType;
  severity: RiskLevel;
  districtName: string;
  villageName: string;
  reason: string;
  description?: string;
  riskIndicators?: AlertRiskIndicator[];
  recommendedActions?: string[];
  reviewNotes?: string;
  reviewedAt?: string | null;
  resolvedAt?: string | null;
  status: 'PENDING_APPROVAL' | 'ACTIVE_VERIFIED' | 'RESOLVED' | 'ARCHIVED';
  approvedBy: string | null;
  dataSource: string;
  issuedAt: string;
}


export interface ReliefCentreRecord {
  id: string;
  name: string;
  districtName: string;
  villageName: string;
  capacity: number;
  currentOccupancy: number;
  status: 'OPERATIONAL' | 'NEAR_CAPACITY' | 'STANDBY' | 'MAINTENANCE';
  contactPerson: string;
  contactPhone: string;
  medicalStaffCount: number;
  waterSupplyStatus: 'ADEQUATE' | 'LOW_RESERVE' | 'FILTRATION_ACTIVE';
  powerBackup: boolean;
  lat: number;
  lng: number;
  dataSource: string;
}

export interface ResourceRecord {
  id: string;
  name: string;
  category: 'RESCUE_TEAMS' | 'FOOD_RATIONS' | 'DRINKING_WATER' | 'MEDICINES' | 'VEHICLES_BOATS' | 'SHELTER_KITS';
  unit: string;
  totalStock: number;
  availableStock: number;
  allocatedStock: number;
  minimumThreshold: number;
  depotLocation: string;
  status: 'OPTIMAL' | 'LOW_STOCK' | 'CRITICAL_SHORTAGE';
  updatedAt: string;
}

export interface AllocationRecord {
  id: string;
  resourceId: string;
  resourceName: string;
  category: string;
  quantity: number;
  unit: string;
  targetVillage: string;
  targetDistrict: string;
  priorityScore: number;
  status: 'RECOMMENDED' | 'DISPATCHED' | 'DELIVERED';
  rationale: string;
  engineType: string;
  allocatedAt: string;
}

export interface DisasterEventRecord {
  id: string;
  title: string;
  hazardType: HazardType;
  districtsAffected: string;
  villagesAffected: number;
  estimatedAffectedPop: number;
  severity: RiskLevel;
  status: 'ONGOING_MONITORING' | 'ACTIVE_RESPONSE' | 'RECOVERY_PHASE';
  startedAt: string;
  summary: string;
  dataSource: string;
}

export interface EmergencyReportRecord {
  id: string;
  title: string;
  reportType: 'SITREP' | 'DAMAGE_ASSESSMENT' | 'RESOURCE_AUDIT' | 'POST_EVENT_REVIEW';
  districtName: string;
  author: string;
  generatedAt: string;
  summary: string;
  status: 'PUBLISHED' | 'DRAFT';
}

export interface FloodPredictionInput {
  districtName: string;
  villageName: string;
  rainfall24hMm: number;
  cumulativeRainfall72hMm: number; // Rainfall in last 3 days (mm)
  rainfall7dMm?: number; // Rainfall in last 7 days (mm)
  riverLevelM?: number;
  dangerLevelM?: number;
  soilSaturationPct: number; // Soil moisture (%)
  elevationM: number; // Elevation (m MSL)
  distanceToEmbankmentKm: number; // Distance from river (km)
  populationDensityPerSqKm?: number; // Population density (persons / sq km)
}

export type LandUseCategory =
  | 'ROAD_RAIL_CUT_SLOPE'
  | 'URBAN_HILL_SETTLEMENT'
  | 'SHIFTING_JHUM_CULTIVATION'
  | 'TEA_PLANTATION_TERRACE'
  | 'DENSE_RESERVE_FOREST';

export interface LandslidePredictionInput {
  districtName: string;
  villageName: string;
  slopeAngleDeg: number;
  rainfallIntensityMmHr: number;
  antecedentRainfall72hMm: number; // Cumulative rainfall (mm)
  soilMoisturePct: number;
  elevationM?: number;
  landUseCategory?: LandUseCategory;
  historicalSlideCount?: number;
  historicalSlideSummary?: string;
  lat?: number;
  lng?: number;
  vegetationCoverPct?: number;
  lithologyClass?: 'WEATHERED_SHALE' | 'LATERITIC_CLAY' | 'ALLUVIAL_LOAM' | 'FRACTURED_SANDSTONE';
}

export interface FeatureContribution {
  feature: string;
  valueDisplay: string;
  weightPct: number;
  normalizedScore?: number;
  impactDirection: 'INCREASES_RISK' | 'MITIGATES_RISK';
  explanation: string;
}

export interface FloodInputFeatureSummaryItem {
  key: string;
  label: string;
  rawValue: number | string;
  unit: string;
  formattedValue: string;
  statusNote: string;
}

export interface PredictionSimulationResult {
  id: string;
  hazardType: 'FLOOD' | 'LANDSLIDE';
  districtName: string;
  villageName: string;
  geographicalLocation?: {
    districtName: string;
    villageName: string;
    elevationM: number;
    lat: number;
    lng: number;
    landUseLabel: string;
    historicalSlideNote: string;
  };
  riskScore: number;
  riskCategory: RiskLevel;
  confidencePct: number;
  modelSource: 'DEMO_HEURISTIC_SURROGATE_V1' | 'EXTERNAL_FASTAPI_SCIKIT_STUB';
  predictedAt: string;
  featureContributions: FeatureContribution[];
  inputFeatureSummary?: FloodInputFeatureSummaryItem[];
  recommendedActions: string[];
  disclaimer: string;
}

export interface DashboardSummaryResponse {
  kpis: {
    totalMonitoredDistricts: number;
    totalMonitoredVillages: number;
    highRiskAreasCount: number;
    activeAlertsCount: number;
    estimatedAffectedPopulation: number;
    availableReliefResourcesPct: number;
    totalReliefCentres: number;
  };
  districts: DistrictRecord[];
  villages: VillageRecord[];
  recentPredictions: PredictionRecord[];
  recentAlerts: AlertRecord[];
  reliefCentres: ReliefCentreRecord[];
  resources: ResourceRecord[];
  allocations: AllocationRecord[];
  disasterEvents: DisasterEventRecord[];
  reports: EmergencyReportRecord[];
  rainfallSeries: {
    day: string;
    brahmaputraUpperMm: number;
    barakValleyMm: number;
    hillDistrictsMm: number;
    historicalAvgMm: number;
  }[];
  systemMeta: {
    databaseConnected: boolean;
    mlFastApiConnected: boolean;
    weatherFeedMode: 'SIMULATED_ASSAM_MONSOON' | 'OPEN_METEO_LIVE_HYBRID';
    persistenceEngine?: string;
    databasePoolStatus?: string;
    lastSyncedAt: string;
  };
}

export interface OpenMeteoWeatherRecord {
  id?: number;
  recordId: string;
  locationName: string;
  districtId: string;
  districtName: string;
  latitude: number;
  longitude: number;
  elevationM: number | null;
  temporalClassification: TemporalWeatherClassification;
  observationTimeIso: string;
  fetchedAtIso: string;
  temperatureC: number | null;
  apparentTemperatureC: number | null;
  temperatureMaxC: number | null;
  temperatureMinC: number | null;
  observedRainfallMm: number | null;
  observedRainfall24hMm: number | null;
  observedRainfall72hMm: number | null;
  forecastPrecipitationMm: number | null;
  forecastPrecipitation24hMm: number | null;
  forecastPrecipitation72hMm: number | null;
  precipitationProbabilityPct: number | null;
  relativeHumidityPct: number | null;
  windSpeedKmh: number | null;
  soilMoisturePct: number | null;
  weatherCode: number | null;
  weatherSummary: string;
  weatherSource: string;
  apiStatus: 'LIVE_OPEN_METEO' | 'DEGRADED_FALLBACK';
  missingFields: string;
}

export interface OpenMeteoHourlyPoint {
  timeIso: string;
  displayHour: string;
  temporalClassification: TemporalWeatherClassification;
  isObserved: boolean;
  temperatureC: number | null;
  observedRainMm: number | null;
  forecastPrecipitationMm: number | null;
  precipitationProbabilityPct: number | null;
  relativeHumidityPct: number | null;
  windSpeedKmh: number | null;
  soilMoisturePct: number | null;
  weatherCode: number | null;
  weatherLabel: string;
}

export interface OpenMeteoDailyPoint {
  dateIso: string;
  displayDate: string;
  temporalClassification: 'HISTORICAL_OBSERVATION' | 'CURRENT_CONDITION' | 'WEATHER_FORECAST';
  isObserved: boolean;
  temperatureMaxC: number | null;
  temperatureMinC: number | null;
  observedRainfallSumMm: number | null;
  forecastPrecipitationSumMm: number | null;
  precipitationProbabilityMaxPct: number | null;
  windSpeedMaxKmh: number | null;
  weatherCode: number | null;
  weatherLabel: string;
}

export interface OpenMeteoTelemetryResponse {
  location: {
    locationName: string;
    districtId: string;
    districtName: string;
    requestedLat: number;
    requestedLng: number;
    resolvedLat: number;
    resolvedLng: number;
    elevationM: number | null;
    timezone: string;
  };
  sourceMetadata: {
    providerName: string;
    endpointUrl: string;
    apiStatus: 'LIVE_OPEN_METEO' | 'DEGRADED_FALLBACK';
    cacheStatus?: 'MISS_FRESH_FETCH' | 'HIT_IN_MEMORY_CACHE' | 'STALE_REAL_CACHE_ON_ERROR';
    cachedAtIso?: string;
    cacheTtlSeconds?: number;
    fallbackReason: string | null;
    synopticObservationTimeIso: string;
    synopticObservationTimeIst: string;
    fetchedAtIso: string;
    fetchedAtIst: string;
    forecastTimestamps?: {
      hourlyForecastStartIso: string;
      hourlyForecastEndIso: string;
      dailyForecastDates: string[];
    };
    normalizedUnits?: {
      temperature_2m: '°C';
      relative_humidity_2m: '%';
      precipitation: 'mm';
      rain: 'mm';
      wind_speed_10m: 'km/h';
      precipitation_probability: '%';
      weather_code: 'WMO code';
    };
    generationTimeMs: number | null;
    scientificSeparationPolicy: string;
  };
  missingValuesAudit: {
    hasMissingValues: boolean;
    missingParameters: string[];
    handlingNote: string;
  };
  historicalObservations: {
    classification: 'HISTORICAL_OBSERVATION';
    isObservedRainfall: true;
    windowHours: number;
    observedRainfallLast24hMm: number | null;
    observedRainfallLast72hMm: number | null;
    peakHourlyObservedRainMm: number | null;
    meanTemperaturePast72hC: number | null;
    meanSoilMoisturePast24hPct: number | null;
    observationStartIso: string;
    observationEndIso: string;
    provenanceNote: string;
  };
  currentConditions: {
    classification: 'CURRENT_CONDITION';
    isObservedSnapshot: true;
    observationTimeIso: string;
    observationTimeIst: string;
    temperatureC: number | null;
    apparentTemperatureC: number | null;
    currentHourObservedRainMm: number | null;
    currentHourPrecipitationMm: number | null;
    relativeHumidityPct: number | null;
    windSpeedKmh: number | null;
    soilMoisturePct: number | null;
    weatherCode: number | null;
    weatherSummary: string;
  };
  weatherForecasts: {
    classification: 'WEATHER_FORECAST';
    isObservedRainfall: false;
    usageWarning: string;
    horizonDays: number;
    forecastPrecipitationNext24hMm: number | null;
    forecastPrecipitationNext72hMm: number | null;
    forecastPrecipitation7dTotalMm: number | null;
    maxPrecipitationProbabilityPct: number | null;
    forecastTempRangeMinC: number | null;
    forecastTempRangeMaxC: number | null;
    forecastStartIso: string;
    forecastEndIso: string;
  };
  hourlyTimeline: OpenMeteoHourlyPoint[];
  dailyTimeline: OpenMeteoDailyPoint[];
  persistedRecords: OpenMeteoWeatherRecord[];
  mlFeaturePreparation?: {
    referenceObservationTimeIso: string;
    computedAtIso: string;
    modelContractVerification: {
      rawApiFieldsBlocked: true;
      readyForDirectModelInference: boolean;
      schemaVerificationStatus: string;
      contractNotice: string;
      requiredPreprocessingSteps: string[];
    };
    rollingObservedFeatures: {
      rolling_rain_3h_mm: number | null;
      rolling_rain_6h_mm: number | null;
      rolling_rain_12h_mm: number | null;
      rolling_rain_24h_mm: number | null;
      rolling_rain_72h_mm: number | null;
      max_hourly_rain_24h_mm_hr: number | null;
      wet_hours_count_24h: number | null;
      mean_temperature_24h_c: number | null;
      mean_relative_humidity_24h_pct: number | null;
      max_wind_speed_24h_kmh: number | null;
    };
    orderedFeatureSpecifications: {
      featureIndex: number;
      featureName: string;
      description: string;
      expectedUnit: string;
      computedValue: number | null;
      windowHours: number;
      validSamplesCount: number;
      missingSamplesCount: number;
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY';
    }[];
    separateForecastHorizonSummary: {
      temporalOrigin: 'NWP_FORECAST_SEPARATE_FROM_OBSERVED';
      usageRestriction: 'DO_NOT_PASS_AS_OBSERVED_RAINFALL_FEATURES';
      forecast_precip_next_6h_mm: number | null;
      forecast_precip_next_24h_mm: number | null;
      forecast_precip_next_72h_mm: number | null;
      forecast_max_precip_prob_24h_pct: number | null;
    };
    dataIntegrityAudit: {
      totalHistoricalHoursEvaluated: number;
      chronologicalContinuityVerified: boolean;
      missingObservationHoursDetected: number;
    };
  };
}

export type ContactCategoryType =
  | 'Resident'
  | 'Emergency Officer'
  | 'Rescue Team'
  | 'Hospital'
  | 'Relief Centre'
  | 'Administrator';

export type PreferredNotificationChannel = 'SMS' | 'Email' | 'Both';
export type ConsentStatusType = 'GRANTED' | 'PENDING' | 'REVOKED';
export type VerificationStatusType = 'VERIFIED' | 'UNVERIFIED';

export type NotificationLifecycleStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'QUEUED'
  | 'SENT'
  | 'DELIVERED'
  | 'FAILED'
  | 'REJECTED';

export interface EmergencyContactRecord {
  id: string;
  fullName: string;
  mobileNumber: string;
  emailAddress: string;
  state: string;
  district: string;
  villageOrLocality: string;
  contactCategory: ContactCategoryType;
  preferredChannels: PreferredNotificationChannel;
  consentStatus: ConsentStatusType;
  verificationStatus: VerificationStatusType;
  isActive: boolean;
  isTestRecipient: boolean;
  languagePreference: 'en' | 'as' | 'bn';
  createdAt: string;
  updatedAt: string;
  preference?: NotificationPreferenceRecord;
}

export interface NotificationPreferenceRecord {
  id: string;
  contactId: string;
  smsOptIn: boolean;
  emailOptIn: boolean;
  minSeverityThreshold: 'HIGH' | 'CRITICAL';
  quietHoursEnabled: boolean;
  cooldownMinutes: number;
  optedOutAt: string | null;
  updatedAt: string;
}

export interface NotificationRuleRecord {
  id: string;
  ruleName: string;
  hazardType: 'ALL' | HazardType;
  minSeverity: 'HIGH' | 'CRITICAL';
  minRiskScore: number;
  targetCategories: string;
  channels: PreferredNotificationChannel;
  requireAdminApproval: boolean;
  blockDemoAutoSend: boolean;
  cooldownMinutes: number;
  maxRetries: number;
  testModeEnforced: boolean;
  isActive: boolean;
  updatedAt: string;
}

export interface NotificationTemplateRecord {
  id: string;
  templateName: string;
  channel: 'SMS' | 'EMAIL';
  languageCode: 'en' | 'as' | 'bn';
  dltTemplateId: string | null;
  senderId: string | null;
  subjectTemplate: string | null;
  bodyTemplate: string;
  htmlTemplate: string | null;
  isActive: boolean;
  updatedAt: string;
}

export interface NotificationApprovalRecord {
  id: string;
  alertId: string;
  hazardType: HazardType | string;
  severity: 'HIGH' | 'CRITICAL';
  riskScore: number;
  riskCategory: RiskLevel | string;
  districtName: string;
  villageName: string;
  alertTitle: string;
  alertTimestamp: string;
  dataProvenance:
    | 'SIMULATED_TEST_MODE'
    | 'ML_PREDICTION_ASSESSMENT'
    | 'VERIFIED_OBSERVATION';
  verifiedWeatherObservations: string;
  forecastSeparatedSummary: string;
  mlPredictionSummary: string;
  mlModelVersion: string;
  recommendedSafetyActions: string;
  matchedContactsCount: number;
  eligibleVerifiedContactsCount: number;
  smsPreviewText: string;
  emailSubjectPreview: string;
  emailHtmlPreview: string;
  approvalStatus:
    | 'PENDING_APPROVAL'
    | 'ESCALATED_REVIEW'
    | 'APPROVED'
    | 'REJECTED';
  deliveryMode: 'TEST_MODE' | 'LIVE_AUTHORIZED';
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  escalatedBy: string | null;
  escalatedAt: string | null;
  createdAt: string;
}

export interface NotificationLogRecord {
  id: string;
  idempotencyKey: string;
  approvalId: string;
  alertId: string;
  contactId: string;
  recipientName: string;
  recipientDestination: string;
  contactCategory: string;
  districtName: string;
  villageName: string;
  channel: 'SMS' | 'EMAIL' | 'PUSH' | 'IN_APP';
  providerName: 'GMAIL_SMTP' | 'MSG91' | 'RESEND' | 'ANDROID_GATEWAY' | 'ANDROID_SMS_GATEWAY' | 'FIREBASE_FCM';
  deliveryMode: 'TEST_MODE' | 'LIVE_AUTHORIZED';
  status: NotificationLifecycleStatus;
  subject: string | null;
  messageContent: string;
  providerMessageId: string | null;
  providerResponseSummary: string;
  retryCount: number;
  errorMessage: string | null;
  approvedBy: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

export type DeviceType = 'DESKTOP' | 'MOBILE' | 'TABLET' | 'OTHER';
export type BrowserType = 'CHROME' | 'EDGE' | 'FIREFOX' | 'SAFARI' | 'BRAVE' | 'OTHER';
export type PushConsentStatus = 'GRANTED' | 'DENIED' | 'REVOKED' | 'DEFAULT';

export interface PushDeviceRegistrationRecord {
  id: string; // PDEV-AS-XXXXX
  userUid?: string | null;
  contactId?: string | null;
  fcmToken: string;
  deviceName: string;
  deviceType: DeviceType;
  browserType: BrowserType;
  osPlatform: string;
  notificationConsent: PushConsentStatus;
  isActive: boolean;
  isTestDevice: boolean;
  registeredAt: string;
  lastActiveAt: string;
  preferences?: string | Record<string, any>;
}

export interface NotificationDeliveryEventRecord {
  id: string;
  notificationLogId: string;
  idempotencyKey: string;
  alertId: string;
  channel: 'SMS' | 'EMAIL' | 'PUSH' | 'GOVERNANCE';
  providerName: 'GMAIL_SMTP' | 'MSG91' | 'RESEND' | 'ANDROID_GATEWAY' | 'ANDROID_SMS_GATEWAY' | 'FIREBASE_FCM' | 'ASDMA_AUDIT';
  eventType:
    | 'STAGE_CREATED'
    | 'MESSAGE_EDITED'
    | 'ESCALATED'
    | 'APPROVED'
    | 'REJECTED'
    | 'QUEUED'
    | 'API_ACCEPTED_SENT'
    | 'DELIVERY_CONFIRMED'
    | 'DELIVERY_FAILED'
    | 'RETRY_BACKOFF'
    | 'IDEMPOTENCY_DUPLICATE_BLOCKED'
    | 'COOLDOWN_SUPPRESSED';
  providerEventId: string | null;
  actor: string;
  eventTimestamp: string;
  details: string;
}

export interface ProviderConfigurationStatus {
  testModeDefault: boolean;
  androidGateway?: {
    provider: string;
    status: 'ONLINE' | 'OFFLINE' | 'CONFIGURED' | 'NOT_CONFIGURED' | 'ERROR';
    gatewayUrl: string;
    username: string;
    model: string | null;
    deviceId?: string;
    simCarrier?: string;
    simNumber?: number;
    testRecipient: string;
    message: string;
    lastPingAt?: string;
  };
  gmailSmtp: {
    provider: string;
    status: 'CONFIGURED' | 'NOT_CONFIGURED' | 'CONNECTED' | 'ERROR';
    host: string;
    port: number;
    user: string;
    secure: boolean;
    hasAppPassword: boolean;
    fromEmail: string;
    testRecipient: string;
    message: string;
    setupInstructions: string[];
  };
  msg91: {
    provider: string;
    status: 'CONFIGURED' | 'NOT_CONFIGURED' | 'ERROR';
    hasAuthKey: boolean;
    hasTemplateId: boolean;
    senderId: string;
    baseUrl: string;
    dltComplianceNote: string;
    setupInstructions: string[];
  };
  resend: {
    provider: string;
    status: 'CONFIGURED' | 'NOT_CONFIGURED' | 'ERROR';
    hasApiKey: boolean;
    fromEmail: string;
    endpointUrl: string;
    setupInstructions: string[];
  };
  fcmPush?: {
    provider: string;
    status: 'CONFIGURED' | 'READY_SIMULATED' | 'CREDENTIALS_NEEDED' | 'ERROR';
    projectId: string;
    hasServiceAccount: boolean;
    hasVapidKey: boolean;
    messagingSenderId: string;
    registeredDevicesCount: number;
    activeTestDevicesCount: number;
    message: string;
    setupInstructions: string[];
  };
  database: {
    engine: 'PostgreSQL (Cloud SQL / Supabase Compatible)';
    tablesVerified: string[];
    rlsPoliciesReady: boolean;
  };
}

export interface EmergencyCommOverviewKpis {
  totalNotifications: number;
  smsSentCount: number;
  emailsSentCount: number;
  pushSentCount: number;
  deliveredCount: number;
  failedCount: number;
  pendingApprovalsCount: number;
  activeHighAlertsCount: number;
  activeCriticalAlertsCount: number;
  verifiedContactsCount: number;
  totalContactsCount: number;
}

export interface EmergencyCommBundleResponse {
  kpis: EmergencyCommOverviewKpis;
  providerStatus: ProviderConfigurationStatus;
  contacts: EmergencyContactRecord[];
  pushDevices?: PushDeviceRegistrationRecord[];
  preferences: NotificationPreferenceRecord[];
  rules: NotificationRuleRecord[];
  templates: NotificationTemplateRecord[];
  approvals: NotificationApprovalRecord[];
  logs: NotificationLogRecord[];
  deliveryEvents: NotificationDeliveryEventRecord[];
  sqlAndRlsReference: string;
}

export interface OptimizationAllocationRecommendation {
  id: string;
  centreId: string;
  centreName: string;
  villageId: string;
  villageName: string;
  districtName: string;
  category: string;
  resourceName: string;
  unit: string;
  allocatedQuantity: number;
  demandedQuantity: number;
  priorityScore: number;
  distanceKm: number;
  estimatedTransitMins: number;
  limitingConstraint: string;
  rationale: string;
}

export interface OptimizationUnmetDemandReport {
  villageId: string;
  villageName: string;
  districtName: string;
  category: string;
  demandedQuantity: number;
  allocatedQuantity: number;
  shortageQuantity: number;
  satisfactionPct: number;
  priorityScore: number;
  urgencyLevel: string;
}

export interface OptimizationCentreSummary {
  centreId: string;
  centreName: string;
  districtName: string;
  initialStocks: Record<string, number>;
  dispatchedStocks: Record<string, number>;
  remainingStocks: Record<string, number>;
  shelterCapacity: number;
  shelterOccupancyBefore: number;
  shelterOccupancyAfter: number;
  spareShelterCapacityRemaining: number;
  vehicleSortiesUsed: number;
  vehicleCapacity: number;
}

export interface OptimizationShortageAlert {
  category: string;
  totalDemand: number;
  totalAvailable: number;
  totalAllocated: number;
  deficitQuantity: number;
  severity: string;
  recommendation: string;
}

export interface ResourceOptimizationResponseDto {
  status: 'OPTIMAL' | 'FEASIBLE' | 'INFEASIBLE' | 'TIMEOUT' | 'ERROR';
  isOptimal: boolean;
  solverStatus: string;
  algorithm: string;
  solverExecutionTimeMs: number;
  objectiveValue: number;
  totalDemandUnits: number;
  totalAllocatedUnits: number;
  totalShortageUnits: number;
  overallSatisfactionPct: number;
  priorityWeightedSatisfactionPct: number;
  totalTransitDistanceKm: number;
  allocations: OptimizationAllocationRecommendation[];
  unmetDemands: OptimizationUnmetDemandReport[];
  centreSummaries: OptimizationCentreSummary[];
  shortageAlerts: OptimizationShortageAlert[];
  solverDetails: Record<string, any>;
  disclaimer: string;
  dataProvenance: string;
}



