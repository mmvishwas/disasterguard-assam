import express from 'express';
import cors from 'cors';
import * as dotenv from 'dotenv';
import {
  getDashboardSummary,
  insertPredictionRecord,
  updateAlertStatus,
  createAlertRecord,
  createAllocationRecord,
  updateAllocationStatus,
  createEmergencyReport,
  upsertOpenMeteoWeatherRecords,
  getStoredOpenMeteoRecords,
} from '../db/repository.ts';
import { getOrCreateUser, getAllUsers } from '../db/users.ts';
import { requireAuth, optionalAuth, requireRole, AuthRequest } from '../middleware/auth.ts';
import {
  runFloodPredictionHeuristic,
  runLandslidePredictionHeuristic,
  executeFloodPrediction,
  executeLandslidePrediction,
  checkFastApiHealth,
  EXTERNAL_ML_CONFIG,
} from '../services/predictionEngine.ts';
import {
  executeAssistantChat,
  generateDisasterAnalysis,
} from '../services/geminiAssistant.ts';
import { fetchOpenMeteoTelemetry } from '../services/openMeteoBackendService.ts';
import {
  computeVillageAllocationProfiles,
  executeOrToolsOptimization,
} from '../services/resourceAllocationService.ts';
import {
  approveAndDispatchNotification,
  confirmNotificationDeliveryReceipt,
  createOrImportContacts,
  escalateApprovalRecord,
  getEmergencyCommBundle,
  rejectApprovalRecord,
  sendVerifiedAdminTestNotification,
  syncHighCriticalAlertsToApprovals,
  updateApprovalDraftMessages,
  updateEmergencyContact,
  updateNotificationRuleSettings,
  updateNotificationTemplateRecord,
  verifyGmailSmtpStatus,
  pollAndSyncSmsDlr,
  registerPushDeviceRecord,
  unregisterPushDeviceRecord,
  getPushDevicesList,
  sendVerifiedAdminTestPushNotification,
  confirmPushDeliveryReceipt,
} from '../db/notificationRepository.ts';
import { renderEmergencyEmail } from '../services/gmailSmtpService.ts';
import {
  verifyAndroidGatewayConnection,
  calculateSmsSegments,
  renderSmsMessage,
} from '../services/androidSmsGatewayService.ts';
import {
  verifyFcmConfiguration,
  renderPushNotification,
} from '../services/fcmPushService.ts';
import {
  buildTemplateVariablesForAlert,
  createOrSyncMsg91EmailTemplate,
  DEFAULT_EMAIL_HTML_TEMPLATE,
  DEFAULT_EMAIL_SUBJECT_TEMPLATE,
  DEFAULT_SMS_BODY_TEMPLATE,
  fetchMsg91EmailAnalytics,
  generateGeminiAlertMessageDraft,
  getProviderConfigurationStatus,
  renderTemplateString,
  validateEmailViaMsg91,
} from '../services/emergencyNotificationService.ts';
import {
  SEED_DISTRICTS,
  SEED_VILLAGES,
  SEED_PREDICTIONS,
  SEED_ALERTS,
  SEED_RELIEF_CENTRES,
  SEED_RESOURCES,
  SEED_ALLOCATIONS,
  SEED_DISASTER_EVENTS,
  SEED_EMERGENCY_REPORTS,
  SEED_RAINFALL_SERIES,
} from '../data/assamSeedData.ts';
import {
  DEMO_DISTRICT_BOUNDARIES,
  DEMO_FLOOD_RISK_ZONES,
  DEMO_LANDSLIDE_RISK_ZONES,
  DEMO_EMERGENCY_FACILITIES,
  DEMO_VILLAGE_EXTENDED_GIS,
} from '../data/assamGisBoundaries.ts';

dotenv.config();

export function createExpressApp() {
  const app = express();

  // Restrict CORS origins; prevent open wildcard in production
  const defaultAllowedOrigins = [
    'https://disasterguard-assam-eight.vercel.app',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    process.env.APP_URL,
  ].filter(Boolean) as string[];

  const envOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
    : [];

  const allowedOrigins = Array.from(new Set([...defaultAllowedOrigins, ...envOrigins]));

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          process.env.NODE_ENV !== 'production' ||
          allowedOrigins.includes(origin) ||
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
        ) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-DisasterGuard-Role'],
    })
  );

  // Security Headers Middleware
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Request Body Size Limits to prevent DoS attacks
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ limit: '1mb', extended: true }));

  // Health check endpoints (supports both /api/health and /health)
  const sendHealthCheck = (_req: express.Request, res: express.Response) => {
    res.json({
      status: 'OK',
      timestamp: new Date().toISOString(),
      platform: 'DisasterGuard Assam Early Warning & Relief Command',
    });
  };
  app.get('/api/health', sendHealthCheck);
  app.get('/health', sendHealthCheck);

  // 1. Dashboard & Full Platform State Endpoint
  app.get('/api/dashboard', optionalAuth, async (_req: AuthRequest, res) => {
    const isMlLive = await checkFastApiHealth();
    try {
      const summary = await getDashboardSummary();
      summary.systemMeta.mlFastApiConnected = isMlLive;
      res.json(summary);
    } catch (error: any) {
      console.warn('Fallback to in-memory seed dataset due to DB status:', error?.message);
      const totalStockSum = SEED_RESOURCES.reduce((acc, r) => acc + r.totalStock, 0);
      const availableStockSum = SEED_RESOURCES.reduce((acc, r) => acc + r.availableStock, 0);
      res.json({
        kpis: {
          totalMonitoredDistricts: SEED_DISTRICTS.length,
          totalMonitoredVillages: SEED_DISTRICTS.reduce((a, d) => a + d.monitoredVillagesCount, 0),
          highRiskAreasCount: SEED_VILLAGES.filter(
            (v) =>
              v.floodRisk === 'CRITICAL' ||
              v.floodRisk === 'HIGH' ||
              v.landslideRisk === 'CRITICAL' ||
              v.landslideRisk === 'HIGH'
          ).length,
          activeAlertsCount: SEED_ALERTS.filter(
            (a) => a.status === 'ACTIVE_VERIFIED' || a.status === 'PENDING_APPROVAL'
          ).length,
          estimatedAffectedPopulation: SEED_DISASTER_EVENTS.reduce(
            (a, e) => a + e.estimatedAffectedPop,
            0
          ),
          availableReliefResourcesPct: Math.round((availableStockSum / totalStockSum) * 100),
          totalReliefCentres: SEED_RELIEF_CENTRES.length,
        },
        districts: SEED_DISTRICTS,
        villages: SEED_VILLAGES,
        recentPredictions: SEED_PREDICTIONS,
        recentAlerts: SEED_ALERTS,
        reliefCentres: SEED_RELIEF_CENTRES,
        resources: SEED_RESOURCES,
        allocations: SEED_ALLOCATIONS,
        disasterEvents: SEED_DISASTER_EVENTS,
        reports: SEED_EMERGENCY_REPORTS,
        rainfallSeries: SEED_RAINFALL_SERIES,
        systemMeta: {
          databaseConnected: false,
          mlFastApiConnected: isMlLive,
          weatherFeedMode: 'SIMULATED_ASSAM_MONSOON',
          lastSyncedAt: new Date().toISOString(),
        },
      });
    }
  });

  // 2. User Auth Sync & User Management Endpoints
  app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || 'officer@assam-disasterguard.gov.in';
      const name = req.user!.name || req.body?.name;
      const userRecord = await getOrCreateUser(uid, email, name);
      res.json({ user: userRecord });
    } catch (error: any) {
      console.error('Failed to sync user:', error);
      res.status(500).json({ error: error.message || 'Failed to sync user profile' });
    }
  });

  app.get('/api/users', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const allUsers = await getAllUsers();
      res.json({ users: allUsers });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to fetch users' });
    }
  });

  // 3. Flood Prediction Endpoint (FastAPI ML with graceful heuristic fallback)
  app.post('/api/predict/flood', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const result = await executeFloodPrediction(req.body);
      try {
        await insertPredictionRecord({
          id: result.id,
          hazardType: 'FLOOD',
          districtName: result.districtName,
          villageName: result.villageName,
          riskScore: result.riskScore,
          riskCategory: result.riskCategory,
          confidencePct: result.confidencePct,
          modelSource: result.modelSource,
          keyDrivers: result.featureContributions
            .slice(0, 2)
            .map((c) => `${c.feature}: ${c.valueDisplay}`)
            .join('; '),
          recommendedAction: result.recommendedActions[0] || 'Monitor river gauge closely.',
          predictedAt: result.predictedAt,
        });
      } catch (dbErr) {
        console.warn('Prediction generated but DB persistence skipped:', dbErr);
      }
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Flood prediction calculation failed' });
    }
  });

  // 4. Landslide Prediction Endpoint (FastAPI ML with graceful heuristic fallback)
  app.post('/api/predict/landslide', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const result = await executeLandslidePrediction(req.body);
      try {
        await insertPredictionRecord({
          id: result.id,
          hazardType: 'LANDSLIDE',
          districtName: result.districtName,
          villageName: result.villageName,
          riskScore: result.riskScore,
          riskCategory: result.riskCategory,
          confidencePct: result.confidencePct,
          modelSource: result.modelSource,
          keyDrivers: result.featureContributions
            .slice(0, 2)
            .map((c) => `${c.feature}: ${c.valueDisplay}`)
            .join('; '),
          recommendedAction: result.recommendedActions[0] || 'Inspect slope stability.',
          predictedAt: result.predictedAt,
        });
      } catch (dbErr) {
        console.warn('Prediction generated but DB persistence skipped:', dbErr);
      }
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Landslide prediction calculation failed' });
    }
  });

  // 4b. Dedicated Rainfall Alert Random Forest Model Inference Endpoint
  app.post('/api/predict/rainfall-alert', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const serviceUrl = EXTERNAL_ML_CONFIG.endpointUrl;
      if (!serviceUrl) {
        return res.status(503).json({
          error: 'FastAPI ML microservice is not configured or pending deployment.',
          status: 'UNAVAILABLE',
          hint: process.env.NODE_ENV === 'production'
            ? 'FastAPI microservice URL pending deployment on Render.'
            : 'Set EXTERNAL_ML_SERVICE_URL or start Python FastAPI on port 8000.'
        });
      }
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);

      const rainfallInput = {
        precipitation_sum: req.body.precipitation_sum ?? req.body.rainfall_mm ?? req.body.rainfallMm ?? 25.0,
        rainfall_3day_mm: req.body.rainfall_3day_mm ?? req.body.cumulative_72h_mm ?? req.body.cumulative72hMm ?? 65.0,
        rainfall_7day_mm: req.body.rainfall_7day_mm ?? (req.body.cumulative_72h_mm ? req.body.cumulative_72h_mm * 1.8 : 120.0),
        rainfall_14day_mm: req.body.rainfall_14day_mm ?? (req.body.cumulative_72h_mm ? req.body.cumulative_72h_mm * 2.8 : 210.0),
        rainy_days_7day: req.body.rainy_days_7day ?? 4.0,
        humidity_3day_avg: req.body.humidity_3day_avg ?? req.body.humidity_pct ?? req.body.humidityPct ?? 82.0,
        temperature_2m_mean: req.body.temperature_2m_mean ?? req.body.temperature_c ?? req.body.temperatureC ?? 26.0,
        temperature_2m_max: req.body.temperature_2m_max ?? 30.0,
        temperature_2m_min: req.body.temperature_2m_min ?? 22.0,
        relative_humidity_2m_mean: req.body.relative_humidity_2m_mean ?? req.body.humidity_pct ?? 84.0,
        wind_speed_10m_max: req.body.wind_speed_10m_max ?? req.body.wind_speed_kmh ?? 14.0,
        wind_gusts_10m_max: req.body.wind_gusts_10m_max ?? 25.0,
        surface_pressure_mean: req.body.surface_pressure_mean ?? 998.0,
        cloud_cover_mean: req.body.cloud_cover_mean ?? 70.0,
      };

      const response = await fetch(`${serviceUrl}/api/v1/predict/rainfall-alert`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rainfallInput),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        return res.status(response.status).json({ error: err.detail || 'Rainfall ML inference failed' });
      }
      const data = await response.json();
      try {
        const districtName = req.body?.districtName || req.body?.district || 'Kamrup Metropolitan';
        const villageName = req.body?.villageName || req.body?.village || 'Monitored Sector';
        const isHigh = data.alert === 'HIGH' || data.rainfall_alert === 'HIGH';
        await insertPredictionRecord({
          id: `PRED-RF-${Date.now().toString().slice(-6)}`,
          hazardType: 'RAINFALL',
          districtName,
          villageName,
          riskScore: isHigh ? 85 : 30,
          riskCategory: isHigh ? 'HIGH' : 'LOW',
          confidencePct: Math.round((data.confidence ?? data.probability ?? 0.85) * 100),
          modelSource: 'Assam_RandomForest_v1.0 (Scikit-Learn ML)',
          keyDrivers: `Alert: ${data.alert || 'PROCESSED'}; Probability: ${((data.probability ?? 0.85) * 100).toFixed(1)}%`,
          recommendedAction: isHigh
            ? 'Issue flash flood advisory; preposition flood relief consignments.'
            : 'Normal monsoon hydrological observation.',
          predictedAt: new Date().toISOString(),
        });
      } catch (dbErr) {
        console.warn('Rainfall prediction generated but DB persistence skipped:', dbErr);
      }
      res.json(data);
    } catch (error: any) {
      res.status(502).json({
        error: error.message || 'FastAPI ML microservice is offline or unreachable.',
        hint: process.env.NODE_ENV === 'production'
          ? 'FastAPI microservice is pending deployment.'
          : 'Ensure Python FastAPI is running at http://localhost:8000'
      });
    }
  });

  // 5. Early Warnings & Alerts Management Endpoints
  app.post('/api/alerts/:id/status', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const { id } = req.params;
      const { status, approvedBy } = req.body;
      const updated = await updateAlertStatus(id, status, approvedBy);
      res.json({ alert: updated });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to update alert status' });
    }
  });

  app.post('/api/alerts', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const initialStatus =
        req.body.status === 'ACTIVE_VERIFIED' ? 'ACTIVE_VERIFIED' : 'PENDING_APPROVAL';
      const newAlert = await createAlertRecord({
        id: `ALT-AS-${Date.now().toString().slice(-4)}`,
        title: req.body.title,
        hazardType: req.body.hazardType || 'FLOOD',
        severity: req.body.severity || 'HIGH',
        districtName: req.body.districtName,
        villageName: req.body.villageName,
        reason: req.body.reason,
        status: initialStatus,
        approvedBy: initialStatus === 'ACTIVE_VERIFIED' ? req.body.approvedBy || 'ASDMA Duty Officer' : null,
        dataSource: 'SIMULATED',
        issuedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
      });
      if (newAlert.severity === 'HIGH' || newAlert.severity === 'CRITICAL') {
        await syncHighCriticalAlertsToApprovals().catch((err) =>
          console.warn('Auto-sync to approval queue warning:', err)
        );
      }
      res.json({ alert: newAlert });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to create alert' });
    }
  });

  app.post('/api/alerts/:id/stage-notification', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const { id } = req.params;
      const smsConfigured = Boolean(process.env.MSG91_AUTH_KEY || process.env.NIC_SMS_GATEWAY_API_KEY);
      const emailConfigured = Boolean(process.env.MSG91_AUTH_KEY || process.env.RESEND_API_KEY || process.env.SMTP_RELAY_HOST);
      res.json({
        alertId: id,
        smsGatewayConfigured: smsConfigured,
        emailGatewayConfigured: emailConfigured,
        liveMessagesSent: false,
        deliveryMode: 'DRY_RUN_STAGED_ONLY',
        stagedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
        message:
          'Notification payload staged. Production dispatch requires authorized officer approval in the Emergency Communication Center.',
        channelsRequested: req.body.channels || ['SMS', 'EMAIL'],
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to stage notification payload' });
    }
  });

  // 6. Relief Resource Allocation Endpoints
  app.post('/api/allocations', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const requestedStatus =
        req.body.status === 'RECOMMENDED' ? 'RECOMMENDED' : 'DISPATCHED';
      const created = await createAllocationRecord({
        id: `ALC-${Date.now().toString().slice(-4)}`,
        resourceId: req.body.resourceId,
        resourceName: req.body.resourceName,
        category: req.body.category,
        quantity: Number(req.body.quantity),
        unit: req.body.unit,
        targetVillage: req.body.targetVillage,
        targetDistrict: req.body.targetDistrict,
        priorityScore: Number(req.body.priorityScore || 88),
        status: requestedStatus,
        rationale:
          req.body.rationale ||
          'Rule Engine: Dispatched based on village vulnerability index and active alert status.',
        engineType: 'RULE_BASED_DEMO',
        allocatedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
      });
      res.json({ allocation: created });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to dispatch allocation' });
    }
  });

  app.post('/api/allocations/:id/status', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body;
      const updated = await updateAllocationStatus(id, status);
      res.json({ allocation: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to update allocation status' });
    }
  });

  // 6b. Google OR-Tools Mathematical Optimization Endpoint
  app.post('/api/allocations/optimize', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      let villagesList = SEED_VILLAGES;
      let resourcesList = SEED_RESOURCES;
      let centresList = SEED_RELIEF_CENTRES;
      let allocationsList = SEED_ALLOCATIONS;

      try {
        const summary = await getDashboardSummary();
        if (summary.villages?.length) villagesList = summary.villages;
        if (summary.resources?.length) resourcesList = summary.resources;
        if (summary.reliefCentres?.length) centresList = summary.reliefCentres;
        if (summary.allocations?.length) allocationsList = summary.allocations;
      } catch {
        // Resilient in-memory fallback
      }

      const profiles = computeVillageAllocationProfiles(
        villagesList,
        resourcesList,
        centresList,
        allocationsList
      );
      const result = await executeOrToolsOptimization(
        profiles,
        resourcesList,
        centresList,
        req.body?.parameters
      );
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to execute relief optimization' });
    }
  });

  // 7. Emergency Reports Endpoint
  app.post('/api/reports', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const created = await createEmergencyReport({
        id: `REP-SIT-${Date.now().toString().slice(-4)}`,
        title: req.body.title,
        reportType: req.body.reportType || 'SITREP',
        districtName: req.body.districtName,
        author: req.body.author || 'State Emergency Operations Centre',
        generatedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
        summary: req.body.summary,
        status: 'PUBLISHED',
      });
      res.json({ report: created });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to save emergency report' });
    }
  });

  // 7b. Assam GIS Spatial Layers Endpoint
  app.get('/api/gis/layers', optionalAuth, (_req: AuthRequest, res) => {
    res.json({
      districtBoundaries: DEMO_DISTRICT_BOUNDARIES,
      floodRiskZones: DEMO_FLOOD_RISK_ZONES,
      landslideRiskZones: DEMO_LANDSLIDE_RISK_ZONES,
      emergencyFacilities: DEMO_EMERGENCY_FACILITIES,
      villageExtendedMetadata: DEMO_VILLAGE_EXTENDED_GIS,
      metadata: {
        crs: 'EPSG:4326 (WGS84)',
        source: 'DEMONSTRATION_GEOJSON_SERVICE',
        readyForExternalShapefiles: true,
      },
    });
  });

  // 7c. Open-Meteo Weather Telemetry Endpoints
  const handleWeatherRequest = async (req: AuthRequest, res: express.Response) => {
    try {
      const rawLat =
        req.query.latitude !== undefined
          ? req.query.latitude
          : req.query.lat !== undefined
          ? req.query.lat
          : '26.1445';
      const rawLng =
        req.query.longitude !== undefined
          ? req.query.longitude
          : req.query.lng !== undefined
          ? req.query.lng
          : '91.7362';

      const lat = Number(rawLat);
      const lng = Number(rawLng);

      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        return res.status(400).json({
          error: 'Invalid latitude parameter. Must be a valid number between -90 and 90.',
        });
      }
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
        return res.status(400).json({
          error: 'Invalid longitude parameter. Must be a valid number between -180 and 180.',
        });
      }

      const locationName =
        typeof req.query.locationName === 'string' ? req.query.locationName : undefined;
      const districtId =
        typeof req.query.districtId === 'string' ? req.query.districtId : undefined;
      const districtName =
        typeof req.query.districtName === 'string' ? req.query.districtName : undefined;
      const pastDays = req.query.pastDays ? Number(req.query.pastDays) : 3;
      const forecastDays = req.query.forecastDays ? Number(req.query.forecastDays) : 7;
      const persist = req.query.persist !== 'false';
      const forceRefresh = req.query.refresh === 'true' || req.query.forceRefresh === 'true';

      if (
        !Number.isFinite(pastDays) ||
        pastDays < 1 ||
        pastDays > 14 ||
        !Number.isFinite(forecastDays) ||
        forecastDays < 1 ||
        forecastDays > 14
      ) {
        return res.status(400).json({
          error: 'Invalid pastDays or forecastDays parameter. Must be between 1 and 14.',
        });
      }

      const { telemetry, recordsToPersist } = await fetchOpenMeteoTelemetry({
        latitude: lat,
        longitude: lng,
        locationName,
        districtId,
        districtName,
        pastDays,
        forecastDays,
        forceRefresh,
      });

      if (persist && recordsToPersist.length > 0) {
        await upsertOpenMeteoWeatherRecords(recordsToPersist).catch((err) =>
          console.warn('Weather persistence skipped:', err?.message)
        );
      }

      let storedRecords: any[] = [];
      try {
        storedRecords = await getStoredOpenMeteoRecords(60);
      } catch {
        storedRecords = recordsToPersist;
      }

      return res.json({
        ...telemetry,
        persistedRecords: storedRecords.length > 0 ? storedRecords : recordsToPersist,
      });
    } catch (error: any) {
      const msg = error?.message || 'Failed to retrieve Open-Meteo weather telemetry.';
      const status = msg.includes('Invalid ') ? 400 : 502;
      return res.status(status).json({ error: msg });
    }
  };

  app.get('/api/weather', optionalAuth, handleWeatherRequest);
  app.get('/api/weather/open-meteo', optionalAuth, handleWeatherRequest);

  app.post('/api/weather/open-meteo/sync-assam', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      let liveSuccessCount = 0;
      let fallbackCount = 0;

      const results = await Promise.all(
        SEED_DISTRICTS.map(async (dist) => {
          const { telemetry, recordsToPersist } = await fetchOpenMeteoTelemetry({
            latitude: dist.lat,
            longitude: dist.lng,
            locationName: `${dist.name} District HQ (${dist.riverBasin})`,
            districtId: dist.id,
            districtName: dist.name,
            pastDays: 3,
            forecastDays: 7,
          });
          if (telemetry.sourceMetadata.apiStatus === 'LIVE_OPEN_METEO') {
            liveSuccessCount++;
          } else {
            fallbackCount++;
          }
          await upsertOpenMeteoWeatherRecords(recordsToPersist).catch(() => {});
          return telemetry;
        })
      );

      let storedRecords: any[] = [];
      try {
        storedRecords = await getStoredOpenMeteoRecords(80);
      } catch {
        storedRecords = [];
      }

      res.json({
        syncedDistrictsCount: results.length,
        liveSuccessCount,
        fallbackCount,
        syncedAt: new Date().toISOString(),
        records: storedRecords,
      });
    } catch (error: any) {
      res.status(500).json({
        error: error.message || 'Failed to batch-synchronize Assam Open-Meteo telemetry.',
      });
    }
  });

  app.get('/api/weather/records', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const records = await getStoredOpenMeteoRecords(80);
      res.json({ records });
    } catch (error: any) {
      res.status(500).json({
        error: error.message || 'Failed to load stored weather records.',
      });
    }
  });

  // 8. Server-Side Gemini AI Disaster Assistant Endpoints
  app.post('/api/ai/analyze', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { prompt, taskCategory, focusDistrict } = req.body;
      if (!prompt || typeof prompt !== 'string') {
        return res.status(400).json({ error: 'Prompt is required for AI disaster analysis.' });
      }
      let summaryContext;
      try {
        summaryContext = await getDashboardSummary();
      } catch {
        summaryContext = {
          kpis: {
            totalMonitoredDistricts: SEED_DISTRICTS.length,
            totalMonitoredVillages: 416,
            highRiskAreasCount: 8,
            activeAlertsCount: 5,
            estimatedAffectedPopulation: 85370,
            availableReliefResourcesPct: 31,
            totalReliefCentres: SEED_RELIEF_CENTRES.length,
          },
          districts: SEED_DISTRICTS,
          villages: SEED_VILLAGES,
          recentPredictions: SEED_PREDICTIONS,
          recentAlerts: SEED_ALERTS,
          reliefCentres: SEED_RELIEF_CENTRES,
          resources: SEED_RESOURCES,
          allocations: SEED_ALLOCATIONS,
          disasterEvents: SEED_DISASTER_EVENTS,
          reports: SEED_EMERGENCY_REPORTS,
          rainfallSeries: SEED_RAINFALL_SERIES,
          systemMeta: {
            databaseConnected: false,
            mlFastApiConnected: false,
            weatherFeedMode: 'SIMULATED_ASSAM_MONSOON' as const,
            lastSyncedAt: new Date().toISOString(),
          },
        };
      }

      const aiResult = await generateDisasterAnalysis(prompt, summaryContext, {
        taskCategory,
        focusDistrict,
      });
      res.json(aiResult);
    } catch (error: any) {
      console.error('Gemini AI analysis error:', error);
      res.status(500).json({
        error:
          error.message ||
          'Gemini AI analysis failed. Please verify GEMINI_API_KEY in environment variables.',
      });
    }
  });

  app.post('/api/ai/chat', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { messages, focusDistrict } = req.body;
      if (!messages || !Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: 'Valid messages array is required for AI chat.' });
      }
      const userRole =
        req.user?.role === 'ADMIN' || req.body.userRole === 'ADMIN'
          ? 'ADMIN'
          : 'PUBLIC_USER';
      const chatResult = await executeAssistantChat({
        messages,
        userRole,
        focusDistrict: focusDistrict || 'ALL',
      });
      res.json(chatResult);
    } catch (error: any) {
      console.error('Gemini AI Chat error:', error);
      res.status(500).json({
        error:
          error.message ||
          'DisasterGuard Intelligence AI assistant encountered an error.',
      });
    }
  });

  // 9. Emergency Communication Center Endpoints
  app.get('/api/notifications', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const bundle = await getEmergencyCommBundle();
      res.json(bundle);
    } catch (error: any) {
      res.status(500).json({
        error: error.message || 'Failed to load Emergency Communication Center data.',
      });
    }
  });

  app.get('/api/notifications/history', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const bundle = await getEmergencyCommBundle();
      res.json({
        logs: bundle.logs,
        deliveryEvents: bundle.deliveryEvents,
      });
    } catch (error: any) {
      res.status(500).json({
        error: error.message || 'Failed to load notification history.',
      });
    }
  });

  app.get('/api/notifications/provider-status', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const bundle = await getEmergencyCommBundle();
      res.json(bundle.providerStatus);
    } catch (error: any) {
      res.json(getProviderConfigurationStatus());
    }
  });

  app.get('/api/contacts', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const bundle = await getEmergencyCommBundle();
      res.json({ contacts: bundle.contacts });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to load emergency contacts.' });
    }
  });

  app.post('/api/contacts', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const contactsInput = Array.isArray(req.body.contacts)
        ? req.body.contacts
        : [req.body];
      const result = await createOrImportContacts({ contactsInput });
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to register contact(s).' });
    }
  });

  app.put('/api/contacts/:id', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const updated = await updateEmergencyContact(req.params.id, req.body);
      res.json({ contact: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to update contact.' });
    }
  });

  app.post('/api/notifications/detect', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const approvals = await syncHighCriticalAlertsToApprovals();
      res.json({
        detectedCount: approvals.length,
        approvals,
      });
    } catch (error: any) {
      res.status(500).json({
        error: error.message || 'Failed to run automated HIGH/CRITICAL alert detection.',
      });
    }
  });

  app.post('/api/notifications/preview', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const vars = buildTemplateVariablesForAlert({
        alertId: req.body.alertId || 'ALT-AS-PREVIEW',
        hazardType: req.body.hazardType || 'FLOOD',
        severity: req.body.severity || 'HIGH',
        riskCategory: req.body.riskCategory || req.body.severity || 'HIGH',
        riskScore: Number(req.body.riskScore || 84),
        districtName: req.body.districtName || 'Kamrup Metropolitan',
        villageName: req.body.villageName || 'Guwahati',
        timestamp:
          req.body.timestamp ||
          new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
        dataProvenance: req.body.dataProvenance || 'SIMULATED_TEST_MODE',
        verifiedWeather:
          req.body.verifiedWeather ||
          'Verified Open-Meteo historical observations strictly separated from forecast.',
        forecastSummary:
          req.body.forecastSummary ||
          'NWP Forecast precipitation kept separate from observed rainfall.',
        mlSummary:
          req.body.mlSummary ||
          'Assam Rainfall Alert RF v1.0 / Hydrological Risk Assessment.',
        mlModelVersion: req.body.mlModelVersion || 'Assam Rainfall Alert RF v1.0',
        recommendedActions:
          req.body.recommendedActions ||
          'Follow verified instructions from local ASDMA/DDMA authorities.',
        deliveryMode: req.body.deliveryMode || 'TEST_MODE',
      });

      const smsPreview = renderTemplateString(
        req.body.smsBodyTemplate || DEFAULT_SMS_BODY_TEMPLATE,
        vars
      );
      const emailSubjectPreview = renderTemplateString(
        req.body.emailSubjectTemplate || DEFAULT_EMAIL_SUBJECT_TEMPLATE,
        vars
      );
      const emailHtmlPreview = renderTemplateString(
        req.body.emailHtmlTemplate || DEFAULT_EMAIL_HTML_TEMPLATE,
        vars
      );

      res.json({
        smsPreview,
        emailSubjectPreview,
        emailHtmlPreview,
        variablesUsed: vars,
      });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to render preview.' });
    }
  });

  app.put('/api/notifications/approvals/:id/message', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const updated = await updateApprovalDraftMessages({
        approvalId: req.params.id,
        smsPreviewText: req.body.smsPreviewText,
        emailSubjectPreview: req.body.emailSubjectPreview,
        emailHtmlPreview: req.body.emailHtmlPreview,
        editorName: req.body.editorName || 'ASDMA Duty Administrator',
      });
      res.json({ approval: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to update message draft.' });
    }
  });

  app.post('/api/notifications/approve', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const result = await approveAndDispatchNotification({
        approvalId: req.body.approvalId,
        approverName: req.body.approverName || 'ASDMA Duty Administrator',
        reviewNotes: req.body.reviewNotes,
        requestedChannels: req.body.channels,
      });
      res.json(result);
    } catch (error: any) {
      res.status(400).json({
        error: error.message || 'Failed to approve and dispatch notifications.',
      });
    }
  });

  app.post('/api/notifications/reject', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const updated = await rejectApprovalRecord({
        approvalId: req.body.approvalId,
        actorName: req.body.actorName || 'ASDMA Duty Administrator',
        reason: req.body.reason || 'Rejected during administrative verification.',
      });
      res.json({ approval: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to reject approval item.' });
    }
  });

  app.post('/api/notifications/escalate', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const updated = await escalateApprovalRecord({
        approvalId: req.body.approvalId,
        actorName: req.body.actorName || 'ASDMA Duty Officer',
        reason:
          req.body.reason ||
          'Escalated to State Relief & Rehabilitation Commissioner for authorization.',
      });
      res.json({ approval: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to escalate approval item.' });
    }
  });

  app.post('/api/notifications/confirm-dlr', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const updated = await confirmNotificationDeliveryReceipt({
        logId: req.body.logId,
        actorName: req.body.actorName,
      });
      res.json({ log: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to confirm delivery receipt.' });
    }
  });

  // Helper to sanitize server error messages and protect against exposing SQL queries or unmasked PII
  function sanitizeServerError(error: any, fallbackMessage: string): string {
    if (!error) return fallbackMessage;
    const rawMsg = String(error.message || error);
    console.error('[Server Internal Error]:', rawMsg);

    if (
      rawMsg.includes('Failed query:') ||
      rawMsg.includes('violates check constraint') ||
      rawMsg.includes('syntax error at or near') ||
      rawMsg.includes('DrizzleQueryError') ||
      rawMsg.includes('INSERT INTO') ||
      rawMsg.includes('notification_logs')
    ) {
      return 'Notification ledger recording failed. Dispatch attempt was aborted to prevent duplicate transmission. Check server logs.';
    }

    return rawMsg.replace(/(\+?91\d{2})\d{5}(\d{3})/g, '$1*****$2');
  }

  app.post('/api/notifications/test-sms', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const result = await sendVerifiedAdminTestNotification({
        channel: 'SMS',
        contactId: req.body.contactId,
        customMessage: req.body.customMessage,
        actorName: req.body.actorName || 'ASDMA Administrator',
        confirmedByAdmin: Boolean(req.body.confirmedByAdmin),
      });
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: sanitizeServerError(error, 'Test SMS execution failed.') });
    }
  });

  app.post('/api/notifications/test-email', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const result = await sendVerifiedAdminTestNotification({
        channel: 'EMAIL',
        contactId: req.body.contactId,
        customMessage: req.body.customMessage,
        actorName: req.body.actorName || 'ASDMA Administrator',
        confirmedByAdmin: Boolean(req.body.confirmedByAdmin),
      });
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: sanitizeServerError(error, 'Test Email execution failed.') });
    }
  });

  // 9c. Gmail SMTP Diagnostics & Email Preview Endpoints
  app.get('/api/notifications/verify-smtp', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const status = await verifyGmailSmtpStatus();
      res.json(status);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'SMTP verification failed.' });
    }
  });

  // 9d. Android SMS Gateway Diagnostics & Segment Counter
  app.get('/api/notifications/verify-sms-gateway', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const status = await verifyAndroidGatewayConnection();
      res.json(status);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'SMS Gateway verification failed.' });
    }
  });

  app.post('/api/notifications/sms-segments', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const text = String(req.body.text || '');
      const segments = calculateSmsSegments(text);
      res.json(segments);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Segment calculation failed.' });
    }
  });

  app.post('/api/notifications/poll-sms-dlr/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const result = await pollAndSyncSmsDlr(req.params.id);
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to poll SMS delivery status.' });
    }
  });

  // 9e. Firebase Cloud Messaging (FCM Web & Mobile Push) Endpoints
  app.get('/api/notifications/verify-fcm', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const status = verifyFcmConfiguration();
      res.json(status);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'FCM verification failed.' });
    }
  });

  app.get('/api/notifications/push/devices', optionalAuth, async (_req: AuthRequest, res) => {
    try {
      const devices = await getPushDevicesList();
      res.json({ devices });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to fetch registered push devices.' });
    }
  });

  app.post('/api/notifications/push/register', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { fcmToken, deviceName, deviceType, browserType, osPlatform, userUid, contactId, isTestDevice } = req.body;
      if (!fcmToken || typeof fcmToken !== 'string') {
        return res.status(400).json({ error: 'fcmToken is required for device registration.' });
      }

      const device = await registerPushDeviceRecord({
        fcmToken,
        deviceName: deviceName || 'Web Browser',
        deviceType: deviceType || 'DESKTOP',
        browserType: browserType || 'CHROME',
        osPlatform: osPlatform || 'Web Platform',
        userUid: userUid || req.user?.uid,
        contactId,
        isTestDevice: isTestDevice !== undefined ? Boolean(isTestDevice) : true,
      });

      res.json({ success: true, device });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Device registration failed.' });
    }
  });

  app.post('/api/notifications/push/unregister', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { fcmToken } = req.body;
      if (!fcmToken) {
        return res.status(400).json({ error: 'fcmToken is required to unregister device.' });
      }
      const result = await unregisterPushDeviceRecord(fcmToken);
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Device unregistration failed.' });
    }
  });

  app.post('/api/notifications/test-push', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const { deviceId, templateCategory, customMessage, actorName, confirmedByAdmin } = req.body;
      if (!deviceId) {
        return res.status(400).json({ error: 'Target deviceId is required for test push notification.' });
      }

      const result = await sendVerifiedAdminTestPushNotification({
        deviceId,
        templateCategory,
        customMessage,
        actorName: actorName || 'ASDMA Administrator',
        confirmedByAdmin: Boolean(confirmedByAdmin),
      });

      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: sanitizeServerError(error, 'Test push dispatch failed.') });
    }
  });

  app.post('/api/notifications/push/confirm-receipt/:id', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const result = await confirmPushDeliveryReceipt({
        logId: req.params.id,
        actor: req.body.actor,
        eventType: req.body.eventType || 'DELIVERY_CONFIRMED',
        details: req.body.details,
      });
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to record push delivery confirmation.' });
    }
  });

  app.post('/api/notifications/preview-email', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const { category, severity, districtName, villageName, title, summary, recommendedActions } = req.body;
      const preview = renderEmergencyEmail({
        category: category || 'HIGH_RAINFALL',
        severity: severity || 'HIGH',
        districtName: districtName || 'Kamrup Metropolitan',
        villageName: villageName || 'Guwahati Municipal Cluster',
        title: title || 'Emergency Weather & Hydrological Alert',
        summary: summary || 'Elevated risk parameters detected by DisasterGuard early warning monitoring network.',
        recommendedActions: recommendedActions || [
          'Stay tuned to local ASDMA/DDMA emergency broadcasts.',
          'Avoid low-lying flood-prone areas and fast-moving water bodies.',
          'Keep dry emergency rations, flashlights, and contact numbers accessible.'
        ],
        notificationRef: `PREVIEW-${Date.now().toString().slice(-4)}`,
      });
      res.json(preview);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to render email preview.' });
    }
  });

  app.put('/api/notifications/templates/:id', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const updated = await updateNotificationTemplateRecord(
        req.params.id,
        req.body
      );
      res.json({ template: updated });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to update template.' });
    }
  });

  app.put('/api/notifications/settings', optionalAuth, requireRole(['ADMIN', 'DISASTER_OFFICER']), async (req: AuthRequest, res) => {
    try {
      const rules = await updateNotificationRuleSettings(req.body);
      const bundle = await getEmergencyCommBundle();
      res.json({
        rules,
        providerStatus: bundle.providerStatus,
      });
    } catch (error: any) {
      res.status(400).json({
        error: error.message || 'Failed to update notification settings.',
      });
    }
  });

  app.post('/api/notifications/ai-draft', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const bundle = await getEmergencyCommBundle();
      const approval = bundle.approvals.find(
        (a) => a.id === req.body.approvalId || a.alertId === req.body.alertId
      );
      if (!approval) {
        return res.status(404).json({ error: 'Approval item not found for AI drafting.' });
      }
      const draft = await generateGeminiAlertMessageDraft({
        approval,
        customInstruction: req.body.customInstruction,
      });
      res.json(draft);
    } catch (error: any) {
      res.status(500).json({
        error: error.message || 'Failed to generate AI alert draft.',
      });
    }
  });

  // 9b. MSG91 Email API v5 Dedicated Endpoints
  app.post('/api/notifications/msg91/validate-email', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const rawEmail = String(req.body?.email || '').trim();
      if (!rawEmail) {
        return res.status(400).json({ error: 'Email address is required for MSG91 validation.' });
      }
      const result = await validateEmailViaMsg91(rawEmail);
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({
        error: error.message || 'MSG91 Email Validation check failed.',
      });
    }
  });

  app.post('/api/notifications/msg91/email-templates', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const name = String(req.body?.name || 'DisasterGuard Emergency Alert').trim();
      const slug = String(
        req.body?.slug ||
          process.env.MSG91_EMAIL_TEMPLATE_ID ||
          'disasterguard_emergency_alert'
      ).trim();
      const subject = String(
        req.body?.subject || DEFAULT_EMAIL_SUBJECT_TEMPLATE
      ).trim();
      const htmlBody = String(
        req.body?.htmlBody || DEFAULT_EMAIL_HTML_TEMPLATE
      ).trim();
      const result = await createOrSyncMsg91EmailTemplate({
        name,
        slug,
        subject,
        htmlBody,
      });
      return res.json(result);
    } catch (error: any) {
      return res.status(500).json({
        error: error.message || 'Failed to sync template with MSG91 Email API.',
      });
    }
  });

  app.get('/api/notifications/msg91/email-analytics', optionalAuth, async (req: AuthRequest, res) => {
    try {
      const bundle = await getEmergencyCommBundle();
      const startDate =
        typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
      const endDate =
        typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
      const emailLogs = bundle.logs.filter((l) => l.channel === 'EMAIL');
      const delivered = emailLogs.filter((l) => l.status === 'DELIVERED').length;
      const sent = emailLogs.filter((l) => l.status === 'SENT').length;
      const failed = emailLogs.filter((l) => l.status === 'FAILED').length;
      const analytics = await fetchMsg91EmailAnalytics({
        startDate,
        endDate,
        localEmailLogsCount: emailLogs.length,
        localDeliveredCount: delivered,
        localSentCount: sent,
        localFailedCount: failed,
      });
      return res.json(analytics);
    } catch (error: any) {
      return res.status(500).json({
        error: error.message || 'Failed to fetch MSG91 Email Analytics.',
      });
    }
  });

  return app;
}

export const app = createExpressApp();
export default app;

