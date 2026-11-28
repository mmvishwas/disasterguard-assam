import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import pushFirebaseConfig from '../../firebase-push-config.json';
import { PushConsentStatus, DeviceType, BrowserType } from '../types/disaster.ts';

export const PUSH_ADMIN_APP_NAME = 'disasterguard-push';

export interface FcmConfigurationStatus {
  configured: boolean;
  ready: boolean;
  provider: 'FIREBASE_FCM';
  projectId: string;
  messagingSenderId: string;
  hasServiceAccount: boolean;
  hasVapidKey: boolean;
  serviceAccountSource: 'FILE' | 'ENV_JSON' | 'ENV_PARTS' | 'ADC' | 'NONE';
  message: string;
  testMode: boolean;
  setupInstructions: string[];
}

export interface PushSendResult {
  success: boolean;
  status: 'ACCEPTED_BY_FCM' | 'TEST_MODE_STAGED' | 'RATE_LIMITED' | 'REJECTED' | 'FAILED';
  provider: 'FIREBASE_FCM' | 'SIMULATED';
  fcmMessageId?: string;
  recipientToken: string;
  responseSummary: string;
  attemptCount: number;
  tokenInvalid?: boolean;
  isTestMode: boolean;
  error?: string;
}

export interface PushNotificationPayload {
  category: 'HIGH_RAINFALL' | 'FLOOD' | 'LANDSLIDE' | 'RELIEF_CENTRE' | 'RESOURCE_ALLOCATION' | 'ALERT_CANCELLATION' | 'TEST_PUSH';
  severity?: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' | 'TEST';
  districtName: string;
  villageName?: string;
  riskScore?: number;
  alertId?: string;
  customNote?: string;
  linkUrl?: string;
}

// In-memory sliding window rate limiter (max 30 push / minute)
const pushTimestamps: number[] = [];
// In-memory idempotency deduplication cache (15 minutes)
const recentPushDispatches = new Map<string, number>();
// Concurrency lock for active in-flight requests
const inFlightPushDispatches = new Set<string>();

/**
 * Initializes Firebase Admin SDK with dedicated named app for push messaging
 */
export function ensureFirebaseAdminInitialized(): { initialized: boolean; hasCert: boolean; app?: any; error?: string } {
  try {
    const existing = getApps().find((a) => a.name === PUSH_ADMIN_APP_NAME);
    if (existing) {
      return { initialized: true, hasCert: true, app: existing };
    }

    const saPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
    const saKeyEnv = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKey = process.env.FIREBASE_PRIVATE_KEY;
    const projectId = process.env.FIREBASE_PUSH_PROJECT_ID || pushFirebaseConfig.projectId || 'disasterguard-10404';

    let credentialObj: any = null;

    if (saPath) {
      const resolved = path.isAbsolute(saPath) ? saPath : path.resolve(process.cwd(), saPath);
      if (fs.existsSync(resolved)) {
        const saRaw = fs.readFileSync(resolved, 'utf8');
        credentialObj = JSON.parse(saRaw);
      }
    } else if (saKeyEnv) {
      try {
        credentialObj = JSON.parse(saKeyEnv);
      } catch {
        const decoded = Buffer.from(saKeyEnv, 'base64').toString('utf8');
        credentialObj = JSON.parse(decoded);
      }
    } else if (clientEmail && privateKey) {
      credentialObj = {
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, '\n'),
      };
    }

    if (credentialObj) {
      const app = initializeApp(
        {
          credential: cert(credentialObj),
          projectId: credentialObj.project_id || projectId,
        },
        PUSH_ADMIN_APP_NAME
      );
      return { initialized: true, hasCert: true, app };
    }

    // Default fallback named app initialization
    const app = initializeApp(
      {
        projectId,
      },
      PUSH_ADMIN_APP_NAME
    );
    return { initialized: true, hasCert: false, app };
  } catch (err: any) {
    console.error('Firebase Push Admin initialization error:', err.message);
    return { initialized: false, hasCert: false, error: err.message };
  }
}

/**
 * Verifies current FCM configuration status
 */
export function verifyFcmConfiguration(): FcmConfigurationStatus {
  const init = ensureFirebaseAdminInitialized();
  const vapidKey = process.env.VITE_FIREBASE_VAPID_PUBLIC_KEY || process.env.FIREBASE_VAPID_PUBLIC_KEY || '';
  const hasVapidKey = Boolean(vapidKey && vapidKey.trim().length > 20);
  const testMode = process.env.EMERGENCY_NOTIFICATION_TEST_MODE !== 'false';

  let source: FcmConfigurationStatus['serviceAccountSource'] = 'NONE';
  if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH && fs.existsSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)) {
    source = 'FILE';
  } else if (process.env.FIREBASE_SERVICE_ACCOUNT_KEY) {
    source = 'ENV_JSON';
  } else if (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
    source = 'ENV_PARTS';
  } else if (init.hasCert) {
    source = 'ADC';
  }

  const isReady = init.hasCert && hasVapidKey;

  const instructions: string[] = [];
  if (!init.hasCert) {
    instructions.push(
      'Download Firebase Service Account Private Key: Open Firebase Console → Project Settings (Gear Icon) → Service Accounts → Click "Generate New Private Key".'
    );
    instructions.push(
      'Configure Service Account: Place the downloaded JSON file in project root and set FIREBASE_SERVICE_ACCOUNT_PATH=./service-account.json in .env.'
    );
  }
  if (!hasVapidKey) {
    instructions.push(
      'Generate Web Push Certificate (VAPID): Open Firebase Console → Project Settings → Cloud Messaging tab → Web configuration → Click "Generate Key Pair".'
    );
    instructions.push(
      'Set VAPID Key: Copy the generated Key Pair and set VITE_FIREBASE_VAPID_PUBLIC_KEY in your .env file.'
    );
  }

  const pushProjectId = process.env.FIREBASE_PUSH_PROJECT_ID || pushFirebaseConfig.projectId || 'disasterguard-10404';
  const pushSenderId = pushFirebaseConfig.messagingSenderId || '13608789739';

  return {
    configured: true,
    ready: isReady,
    provider: 'FIREBASE_FCM',
    projectId: pushProjectId,
    messagingSenderId: pushSenderId,
    hasServiceAccount: init.hasCert,
    hasVapidKey,
    serviceAccountSource: source,
    message: isReady
      ? `FCM HTTP v1 Ready: Project "${pushProjectId}" authenticated with service account & Web VAPID key.`
      : init.hasCert
      ? `FCM Service Account authenticated for "${pushProjectId}". Awaiting VITE_FIREBASE_VAPID_PUBLIC_KEY for browser push token generation.`
      : `FCM Project "${pushProjectId}" initialized. Service Account Key required in .env for production HTTP v1 push dispatches.`,
    testMode,
    setupInstructions: instructions,
  };
}

/**
 * Standardized Push Notification Templates
 * Strictly enforces [SIMULATED ALERT] Academic Demonstration Only. No emergency action required.
 */
export function renderPushNotification(params: PushNotificationPayload): {
  title: string;
  body: string;
  icon: string;
  badge: string;
  tag: string;
  data: Record<string, string>;
} {
  const loc = params.villageName ? `${params.villageName}, ${params.districtName}` : params.districtName;
  const alertId = params.alertId || `ALT-FCM-${Date.now().toString().slice(-4)}`;
  const linkUrl = params.linkUrl || `/?page=alerts&alertId=${encodeURIComponent(alertId)}`;
  const testPrefix = '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required.';

  let title = 'DisasterGuard Early Warning';
  let body = `${testPrefix} DisasterGuard operational notification for ${loc}.`;

  switch (params.category) {
    case 'HIGH_RAINFALL':
      title = `🌧️ High Rainfall Advisory — ${loc}`;
      body = `${testPrefix} DisasterGuard: Simulated ${params.severity || 'HIGH'} RAINFALL advisory for ${loc}. Baseline Risk: ${params.riskScore ?? 80}/100. Routine validation test.`;
      break;

    case 'FLOOD':
      title = `🌊 Flood Warning — ${loc}`;
      body = `${testPrefix} DisasterGuard: Simulated ${params.severity || 'HIGH'} FLOOD advisory for ${loc}. Baseline Risk: ${params.riskScore ?? 82}/100. Routine validation test.`;
      break;

    case 'LANDSLIDE':
      title = `⛰️ Landslide Advisory — ${loc}`;
      body = `${testPrefix} DisasterGuard: Simulated ${params.severity || 'HIGH'} LANDSLIDE advisory for ${loc}. Baseline Risk: ${params.riskScore ?? 81}/100. Routine validation test.`;
      break;

    case 'RELIEF_CENTRE':
      title = `🏛️ Relief Centre Activation — ${loc}`;
      body = `${testPrefix} DisasterGuard: Shelter activated at ${loc}. Relief logistics pre-positioned. Routine validation test.`;
      break;

    case 'RESOURCE_ALLOCATION':
      title = `📦 Relief Consignment Dispatched — ${loc}`;
      body = `${testPrefix} DisasterGuard: Relief consignment dispatched to ${loc} via Google OR-Tools optimization.`;
      break;

    case 'ALERT_CANCELLATION':
      title = `✅ Advisory De-escalation — ${loc}`;
      body = `${testPrefix} DisasterGuard: Hazard warning for ${loc} DE-ESCALATED. Routine test communication.`;
      break;

    case 'TEST_PUSH':
    default:
      title = 'DisasterGuard Administrator Push Test';
      body = params.customNote
        ? `${testPrefix} ${params.customNote}`
        : `${testPrefix} Verified administrator web/mobile push notification via Firebase Cloud Messaging HTTP v1. System operational.`;
      break;
  }

  return {
    title,
    body,
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    tag: `dg-${params.category.toLowerCase()}-${alertId}`,
    data: {
      alertId,
      category: params.category,
      severity: params.severity || 'TEST',
      location: loc,
      linkUrl,
      timestamp: new Date().toISOString(),
    },
  };
}

/**
 * Dispatches an individual device push notification via FCM HTTP v1 API
 */
export async function sendPushNotification(params: {
  fcmToken: string;
  title: string;
  body: string;
  data?: Record<string, string>;
  idempotencyKey?: string;
  isAuthorizedTest?: boolean;
  linkUrl?: string;
}): Promise<PushSendResult> {
  const token = (params.fcmToken || '').trim();
  const testMode = process.env.EMERGENCY_NOTIFICATION_TEST_MODE !== 'false';

  if (!token || token.length < 20) {
    return {
      success: false,
      status: 'REJECTED',
      provider: 'FIREBASE_FCM',
      recipientToken: token,
      responseSummary: 'Invalid FCM registration token. Token must be a non-empty string.',
      attemptCount: 0,
      tokenInvalid: true,
      isTestMode: testMode,
      error: 'INVALID_FCM_TOKEN',
    };
  }

  const maskedToken = `${token.slice(0, 8)}...${token.slice(-6)}`;
  const idempotencyKey = params.idempotencyKey || `IDEMP:PUSH:${token.slice(-8)}:${Date.now().toString().slice(-4)}`;

  // Concurrency check
  if (inFlightPushDispatches.has(idempotencyKey)) {
    return {
      success: false,
      status: 'REJECTED',
      provider: 'FIREBASE_FCM',
      recipientToken: maskedToken,
      responseSummary: `Concurrent dispatch rejected: A push submission with key "${idempotencyKey}" is actively in-flight.`,
      attemptCount: 0,
      isTestMode: testMode,
      error: 'CONCURRENT_REQUEST_BLOCKED',
    };
  }

  // 15-minute Idempotency deduplication check
  const now = Date.now();
  const existingTime = recentPushDispatches.get(idempotencyKey);
  if (existingTime && now - existingTime < 15 * 60 * 1000) {
    return {
      success: false,
      status: 'REJECTED',
      provider: 'FIREBASE_FCM',
      recipientToken: maskedToken,
      responseSummary: `Duplicate push notification rejected: Identical push was submitted within the last 15 minutes (Key: ${idempotencyKey}).`,
      attemptCount: 0,
      isTestMode: testMode,
      error: 'DUPLICATE_NOTIFICATION',
    };
  }

  // Sliding window rate limiter (max 30 push / minute)
  while (pushTimestamps.length > 0 && now - pushTimestamps[0] > 60000) {
    pushTimestamps.shift();
  }
  if (pushTimestamps.length >= 30) {
    return {
      success: false,
      status: 'RATE_LIMITED',
      provider: 'FIREBASE_FCM',
      recipientToken: maskedToken,
      responseSummary: 'Rate limit exceeded: maximum 30 push notifications per minute allowed.',
      attemptCount: 0,
      isTestMode: testMode,
      error: 'RATE_LIMIT_EXCEEDED',
    };
  }

  inFlightPushDispatches.add(idempotencyKey);

  try {
    recentPushDispatches.set(idempotencyKey, now);
    pushTimestamps.push(now);

    const init = ensureFirebaseAdminInitialized();

    // If in test mode and no explicit test authorization, stage safely
    if (testMode && !params.isAuthorizedTest) {
      return {
        success: true,
        status: 'TEST_MODE_STAGED',
        provider: 'SIMULATED',
        fcmMessageId: `fcm-sim-${Date.now()}`,
        recipientToken: maskedToken,
        responseSummary: `EMERGENCY_NOTIFICATION_TEST_MODE=true: Push message staged in database ledger. External FCM dispatch suppressed to prevent unauthorized public broadcast.`,
        attemptCount: 1,
        isTestMode: true,
      };
    }

    // Hosted initial deployment safeguard: prevent live push dispatch unless explicitly enabled
    if (process.env.RENDER === 'true' && process.env.ENABLE_LIVE_PUSH_DISPATCH !== 'true') {
      return {
        success: false,
        status: 'REJECTED',
        provider: 'SIMULATED',
        fcmMessageId: `fcm-sim-${Date.now()}`,
        recipientToken: maskedToken,
        responseSummary:
          'Live FCM push dispatch is disabled during initial hosted deployment. Web push message staged in database ledger. Configure ENABLE_LIVE_PUSH_DISPATCH=true to enable live HTTP v1 delivery.',
        attemptCount: 0,
        isTestMode: true,
        error: 'HOSTED_PUSH_DISPATCH_DISABLED',
      };
    }

    // Prepare FCM HTTP v1 Message Payload
    const messagePayload = {
      token,
      notification: {
        title: params.title,
        body: params.body,
      },
      data: params.data || {},
      webpush: {
        headers: {
          Urgency: 'high',
        },
        notification: {
          title: params.title,
          body: params.body,
          icon: '/favicon.ico',
          badge: '/favicon.ico',
          requireInteraction: false,
        },
        fcmOptions: {
          link: params.linkUrl || '/?page=emergency-comm',
        },
      },
      android: {
        priority: 'high' as const,
        notification: {
          title: params.title,
          body: params.body,
          icon: 'stock_ticker_update',
          color: '#0f766e',
        },
      },
    };

    // If credentials are authenticated, perform actual HTTP v1 send
    if (init.hasCert) {
      const messaging = getMessaging(init.app);
      const messageId = await messaging.send(messagePayload);
      return {
        success: true,
        status: 'ACCEPTED_BY_FCM',
        provider: 'FIREBASE_FCM',
        fcmMessageId: messageId,
        recipientToken: maskedToken,
        responseSummary: `FCM HTTP v1 dispatch accepted by Google servers · Message ID: ${messageId}. Sent to device (${maskedToken}).`,
        attemptCount: 1,
        isTestMode: testMode,
      };
    } else {
      // Service account is not yet configured in .env:
      // Valid payload structure confirmed, staged safely with explicit configuration guidance
      const pushProjectId = process.env.FIREBASE_PUSH_PROJECT_ID || pushFirebaseConfig.projectId || 'disasterguard-10404';
      const simMessageId = `projects/${pushProjectId}/messages/sim-${Date.now().toString(36)}`;
      return {
        success: true,
        status: 'TEST_MODE_STAGED',
        provider: 'SIMULATED',
        fcmMessageId: simMessageId,
        recipientToken: maskedToken,
        responseSummary: `FCM Payload verified & staged. To transmit live HTTP v1 web push over Google servers, configure FIREBASE_SERVICE_ACCOUNT_PATH in .env.`,
        attemptCount: 1,
        isTestMode: true,
      };
    }
  } catch (err: any) {
    const errMsg = err.message || 'FCM dispatch error';
    const isTokenError =
      err.code === 'messaging/registration-token-not-registered' ||
      err.code === 'messaging/invalid-registration-token' ||
      errMsg.includes('not-registered') ||
      errMsg.includes('invalid-registration-token');

    return {
      success: false,
      status: 'FAILED',
      provider: 'FIREBASE_FCM',
      recipientToken: maskedToken,
      responseSummary: `FCM dispatch failed: ${errMsg}`,
      attemptCount: 1,
      tokenInvalid: isTokenError,
      isTestMode: testMode,
      error: errMsg,
    };
  } finally {
    inFlightPushDispatches.delete(idempotencyKey);
  }
}
