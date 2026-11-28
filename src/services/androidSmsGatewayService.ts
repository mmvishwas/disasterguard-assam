import 'dotenv/config';

export interface AndroidGatewayConfig {
  provider: 'ANDROID_GATEWAY';
  gatewayUrl: string;
  username: string;
  password?: string;
  testRecipient: string;
  testMode: boolean;
  rateLimitPerMinute: number;
  maxRetries: number;
}

export interface SmsSendResult {
  success: boolean;
  status: 'ACCEPTED_BY_GATEWAY' | 'TEST_MODE_STAGED' | 'RATE_LIMITED' | 'REJECTED' | 'FAILED';
  provider: 'ANDROID_GATEWAY' | 'SIMULATED';
  recipient: string;
  messageId?: string;
  gatewayState?: string;
  responseSummary: string;
  attemptCount: number;
  isTestMode: boolean;
  error?: string;
}

export interface GatewayConnectionStatus {
  configured: boolean;
  connected: boolean;
  provider: 'ANDROID_GATEWAY';
  gatewayUrl: string;
  model?: string;
  deviceId?: string;
  simCarrier?: string;
  simNumber?: number;
  message: string;
  testMode: boolean;
  error?: string;
  lastCheckedAt: string;
}

export interface SmsSegmentInfo {
  charCount: number;
  segmentCount: number;
  encoding: 'GSM_7BIT' | 'UCS2';
  maxCharsPerSegment: number;
  remainingInSegment: number;
}

// In-memory Rate Limiting (Sliding Window: 60s)
const dispatchTimestamps: number[] = [];
// In-memory Idempotency cache (15-minute deduplication)
const recentDispatches = new Map<string, number>();
// In-flight concurrency lock to prevent parallel duplicate submissions
const inFlightDispatches = new Set<string>();

export function getAndroidGatewayConfig(): AndroidGatewayConfig {
  const gatewayUrl = (process.env.SMS_GATEWAY_URL || 'http://10.4.1.2:8080').trim().replace(/\/+$/, '');
  const username = (process.env.SMS_GATEWAY_USERNAME || 'sms').trim();
  const password = (process.env.SMS_GATEWAY_PASSWORD || '').trim();
  const testRecipient = (process.env.SMS_TEST_RECIPIENT || '').trim();
  const testMode = process.env.EMERGENCY_NOTIFICATION_TEST_MODE !== 'false';
  const rateLimitPerMinute = parseInt(process.env.SMS_RATE_LIMIT_PER_MINUTE || '10', 10);
  const maxRetries = parseInt(process.env.SMS_MAX_RETRIES || '2', 10);

  return {
    provider: 'ANDROID_GATEWAY',
    gatewayUrl,
    username,
    password,
    testRecipient,
    testMode,
    rateLimitPerMinute,
    maxRetries,
  };
}

/**
 * Validates and normalizes phone numbers (E.164 format e.g. +91XXXXXXXXXX)
 */
export function validatePhoneNumber(rawPhone: string): { valid: boolean; normalized: string; reason?: string } {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { valid: false, normalized: '', reason: 'Phone number cannot be empty.' };
  }
  const clean = rawPhone.trim().replace(/[\s\-()]/g, '');
  // Match standard Indian 10-digit mobile or international E.164 (+91 followed by 10 digits)
  if (/^\+91[6-9]\d{9}$/.test(clean)) {
    return { valid: true, normalized: clean };
  }
  if (/^91[6-9]\d{9}$/.test(clean)) {
    return { valid: true, normalized: '+' + clean };
  }
  if (/^[6-9]\d{9}$/.test(clean)) {
    return { valid: true, normalized: '+91' + clean };
  }
  // Generic international E.164 (7 to 15 digits)
  if (/^\+[1-9]\d{6,14}$/.test(clean)) {
    return { valid: true, normalized: clean };
  }
  return {
    valid: false,
    normalized: clean,
    reason: `Invalid mobile number "${rawPhone}". Expected 10-digit Indian number or international E.164 format (e.g. +919435022310).`,
  };
}

/**
 * Standard GSM 7-bit vs UCS-2 character counting & segment calculation
 */
export function calculateSmsSegments(text: string): SmsSegmentInfo {
  if (!text) {
    return {
      charCount: 0,
      segmentCount: 0,
      encoding: 'GSM_7BIT',
      maxCharsPerSegment: 160,
      remainingInSegment: 160,
    };
  }

  // GSM 03.38 Basic Character Set
  const gsm7Regex = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;
  const isGsm = gsm7Regex.test(text);
  const encoding = isGsm ? 'GSM_7BIT' : 'UCS2';
  const charCount = text.length;

  if (encoding === 'GSM_7BIT') {
    if (charCount <= 160) {
      return {
        charCount,
        segmentCount: 1,
        encoding,
        maxCharsPerSegment: 160,
        remainingInSegment: 160 - charCount,
      };
    }
    const segmentCount = Math.ceil(charCount / 153);
    const remainingInSegment = segmentCount * 153 - charCount;
    return {
      charCount,
      segmentCount,
      encoding,
      maxCharsPerSegment: 153,
      remainingInSegment,
    };
  } else {
    // UCS-2 (Unicode)
    if (charCount <= 70) {
      return {
        charCount,
        segmentCount: 1,
        encoding,
        maxCharsPerSegment: 70,
        remainingInSegment: 70 - charCount,
      };
    }
    const segmentCount = Math.ceil(charCount / 67);
    const remainingInSegment = segmentCount * 67 - charCount;
    return {
      charCount,
      segmentCount,
      encoding,
      maxCharsPerSegment: 67,
      remainingInSegment,
    };
  }
}

/**
 * Rate Limiter check (Sliding Window: 60s)
 */
function checkRateLimit(limitPerMinute: number): { allowed: boolean; remaining: number } {
  const now = Date.now();
  while (dispatchTimestamps.length > 0 && now - dispatchTimestamps[0] > 60000) {
    dispatchTimestamps.shift();
  }
  if (dispatchTimestamps.length >= limitPerMinute) {
    return { allowed: false, remaining: 0 };
  }
  dispatchTimestamps.push(now);
  return { allowed: true, remaining: limitPerMinute - dispatchTimestamps.length };
}

/**
 * In-memory idempotency check (15-minute deduplication)
 */
function checkDuplicate(idempotencyKey: string): boolean {
  const now = Date.now();
  const existingTime = recentDispatches.get(idempotencyKey);
  if (existingTime && now - existingTime < 15 * 60 * 1000) {
    return true; // Duplicate within 15 mins
  }
  recentDispatches.set(idempotencyKey, now);
  // Prune expired entries
  if (recentDispatches.size > 500) {
    for (const [key, ts] of recentDispatches.entries()) {
      if (now - ts >= 15 * 60 * 1000) {
        recentDispatches.delete(key);
      }
    }
  }
  return false;
}

export function isHostedSmsDisabled(): boolean {
  return (
    process.env.DISABLE_HOSTED_SMS === 'true' ||
    process.env.RENDER === 'true' ||
    process.env.IS_HOSTED_DEMO === 'true' ||
    !process.env.SMS_GATEWAY_PASSWORD
  );
}

/**
 * Verifies live connection to local Android SMS Gateway
 */
export async function verifyAndroidGatewayConnection(): Promise<GatewayConnectionStatus> {
  const config = getAndroidGatewayConfig();
  const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';

  if (isHostedSmsDisabled()) {
    return {
      configured: false,
      connected: false,
      provider: 'ANDROID_GATEWAY',
      gatewayUrl: '(hosted preview - private LAN disabled)',
      message:
        'Android SMS Gateway is disabled in hosted environment (Moto G85 gateway operates on private LAN at 10.4.1.2:8080). Local SMS dispatch is preserved for localhost command center runs.',
      testMode: config.testMode,
      lastCheckedAt: now,
    };
  }

  if (!config.gatewayUrl) {
    return {
      configured: false,
      connected: false,
      provider: 'ANDROID_GATEWAY',
      gatewayUrl: '',
      message: 'SMS_GATEWAY_URL is not configured.',
      testMode: config.testMode,
      lastCheckedAt: now,
    };
  }

  const authHeader = 'Basic ' + Buffer.from(`${config.username}:${config.password || ''}`).toString('base64');

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const rootRes = await fetch(`${config.gatewayUrl}/`, {
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!rootRes.ok) {
      return {
        configured: true,
        connected: false,
        provider: 'ANDROID_GATEWAY',
        gatewayUrl: config.gatewayUrl,
        message: `Gateway responded with HTTP ${rootRes.status} (${rootRes.statusText}). Check Basic Auth credentials.`,
        testMode: config.testMode,
        error: `HTTP_${rootRes.status}`,
        lastCheckedAt: now,
      };
    }

    const rootData = await rootRes.json() as any;

    // Also fetch device details
    let deviceModel = rootData?.model || 'Android Smartphone';
    let deviceId: string | undefined;
    let simCarrier: string | undefined;
    let simNumber: number | undefined;

    try {
      const devRes = await fetch(`${config.gatewayUrl}/devices`, {
        method: 'GET',
        headers: { Authorization: authHeader, Accept: 'application/json' },
      });
      if (devRes.ok) {
        const devices = await devRes.json() as any[];
        if (devices && devices.length > 0) {
          const dev = devices[0];
          deviceId = dev.id;
          if (dev.name) deviceModel = `${deviceModel} (${dev.name})`;
          if (dev.simCards && dev.simCards.length > 0) {
            simCarrier = dev.simCards[0].carrierName;
            simNumber = dev.simCards[0].simNumber;
          }
        }
      }
    } catch {
      // Non-critical device metadata fallback
    }

    return {
      configured: true,
      connected: true,
      provider: 'ANDROID_GATEWAY',
      gatewayUrl: config.gatewayUrl,
      model: deviceModel,
      deviceId,
      simCarrier,
      simNumber,
      message: `Android SMS Gateway Online (${deviceModel}${simCarrier ? ` · SIM: ${simCarrier}` : ''})`,
      testMode: config.testMode,
      lastCheckedAt: now,
    };
  } catch (err: any) {
    const isTimeout = err.name === 'AbortError' || err.message?.includes('aborted');
    return {
      configured: true,
      connected: false,
      provider: 'ANDROID_GATEWAY',
      gatewayUrl: config.gatewayUrl,
      message: isTimeout
        ? 'Connection timed out (6s). Check that your smartphone is on the same Wi-Fi and the SMS Gateway app local server is running.'
        : `Connection failed: ${err.message || 'Host unreachable'}`,
      testMode: config.testMode,
      error: isTimeout ? 'TIMEOUT' : 'CONNECTION_REFUSED',
      lastCheckedAt: now,
    };
  }
}

/**
 * Standardized concise SMS Templates aligned with NDMA & ASDMA SOPs
 */
export function renderSmsMessage(params: {
  category: 'HIGH_RAINFALL' | 'FLOOD' | 'LANDSLIDE' | 'RELIEF_CENTRE' | 'RESOURCE_ALLOCATION' | 'ALERT_CANCELLATION' | 'TEST_SMS';
  severity: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' | 'TEST';
  districtName: string;
  villageName?: string;
  riskScore?: number;
  alertId?: string;
  customNote?: string;
  isTestMode?: boolean;
}): string {
  const loc = params.villageName ? `${params.villageName}, ${params.districtName}` : params.districtName;
  const ref = params.alertId ? ` (${params.alertId})` : '';
  const testNotice = '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. ';

  switch (params.category) {
    case 'HIGH_RAINFALL':
      return `${testNotice}DISASTERGUARD: Simulated ${params.severity} RAINFALL advisory for ${loc}. Baseline Risk: ${params.riskScore ?? 80}/100. Routine demonstration payload.${ref}`;

    case 'FLOOD':
      return `${testNotice}DISASTERGUARD: Simulated ${params.severity} FLOOD advisory for ${loc}. Baseline Risk: ${params.riskScore ?? 82}/100. Routine demonstration payload.${ref}`;

    case 'LANDSLIDE':
      return `${testNotice}DISASTERGUARD: Simulated ${params.severity} LANDSLIDE advisory for ${loc}. Baseline Risk: ${params.riskScore ?? 81}/100. Routine demonstration payload.${ref}`;

    case 'RELIEF_CENTRE':
      return `${testNotice}DISASTERGUARD: Shelter facility simulation activated for ${loc}. Research demonstration.${ref}`;

    case 'RESOURCE_ALLOCATION':
      return `${testNotice}DISASTERGUARD: Emergency relief consignment simulation dispatched to ${loc} via Google OR-Tools optimization.${ref}`;

    case 'ALERT_CANCELLATION':
      return `${testNotice}DISASTERGUARD ADVISORY: Hazard advisory simulation for ${loc} DE-ESCALATED. Routine demonstration payload.${ref}`;

    case 'TEST_SMS':
    default:
      if (params.customNote) {
        return `${testNotice}${params.customNote}`;
      }
      return `${testNotice}DISASTERGUARD: Verified administrator test SMS via Moto G85 Android Gateway for ${loc}. System operational.`;
  }
}

/**
 * Dispatches an SMS through the Android SMS Gateway
 */
export async function sendEmergencySms(params: {
  recipientMobile: string;
  recipientName?: string;
  messageText: string;
  idempotencyKey?: string;
  isAuthorizedTest?: boolean;
}): Promise<SmsSendResult> {
  const config = getAndroidGatewayConfig();
  const validation = validatePhoneNumber(params.recipientMobile);

  if (!validation.valid) {
    return {
      success: false,
      status: 'REJECTED',
      provider: 'ANDROID_GATEWAY',
      recipient: params.recipientMobile,
      responseSummary: `Phone validation failed: ${validation.reason}`,
      attemptCount: 0,
      isTestMode: config.testMode,
      error: validation.reason,
    };
  }

  const targetMobile = validation.normalized;
  const idempotencyKey = params.idempotencyKey || `IDEMP:SMS:${targetMobile}:${Date.now().toString().slice(-4)}`;

  // Concurrency check: Reject parallel in-flight duplicate submissions
  if (inFlightDispatches.has(idempotencyKey)) {
    return {
      success: false,
      status: 'REJECTED',
      provider: 'ANDROID_GATEWAY',
      recipient: targetMobile,
      responseSummary: `Concurrent dispatch rejected: A submission with key "${idempotencyKey}" is already actively in-flight.`,
      attemptCount: 0,
      isTestMode: config.testMode,
      error: 'CONCURRENT_REQUEST_BLOCKED',
    };
  }

  // 1. Idempotency Check (15-min deduplication)
  if (checkDuplicate(idempotencyKey)) {
    return {
      success: false,
      status: 'REJECTED',
      provider: 'ANDROID_GATEWAY',
      recipient: targetMobile,
      responseSummary: `Duplicate notification rejected: identical SMS was submitted within the last 15 minutes (Key: ${idempotencyKey}).`,
      attemptCount: 0,
      isTestMode: config.testMode,
      error: 'DUPLICATE_NOTIFICATION',
    };
  }

  inFlightDispatches.add(idempotencyKey);
  try {
    // 0. Hosted Environment Safeguard
    // Moto G85 SMS Gateway resides on private LAN (10.4.1.2:8080).
    // On Render/hosted deployments, real SMS dispatch is cleanly disabled.
    if (isHostedSmsDisabled()) {
      return {
        success: false,
        status: 'REJECTED',
        provider: 'SIMULATED',
        recipient: targetMobile,
        responseSummary:
          'SMS dispatch is unavailable in hosted environment: Android SMS Gateway operates on an isolated private local area network (LAN). Real SMS transmission is preserved for local command center demonstrations.',
        attemptCount: 0,
        isTestMode: true,
        error: 'HOSTED_SMS_UNAVAILABLE',
      };
    }

    return await executeGatewaySubmission(config, targetMobile, idempotencyKey, params);
  } finally {
    inFlightDispatches.delete(idempotencyKey);
  }
}

async function executeGatewaySubmission(
  config: AndroidGatewayConfig,
  targetMobile: string,
  idempotencyKey: string,
  params: {
    recipientMobile: string;
    recipientName?: string;
    messageText: string;
    idempotencyKey?: string;
    isAuthorizedTest?: boolean;
  }
): Promise<SmsSendResult> {

  // 2. Safe Test Mode Safeguard
  // In TEST_MODE, normal emergency alerts must NEVER broadcast to arbitrary recipients.
  // Only an explicitly authorized test SMS matching SMS_TEST_RECIPIENT may proceed.
  if (config.testMode && !params.isAuthorizedTest) {
    return {
      success: true,
      status: 'TEST_MODE_STAGED',
      provider: 'SIMULATED',
      recipient: targetMobile,
      messageId: `sim-sms-staged-${Date.now()}`,
      responseSummary: `EMERGENCY_NOTIFICATION_TEST_MODE=true: SMS staged safely in database. External SMS transmission suppressed to prevent unauthorized public broadcast.`,
      attemptCount: 1,
      isTestMode: true,
    };
  }

  // If in TEST_MODE and isAuthorizedTest is true, verify recipient matches configured test recipient
  if (config.testMode && params.isAuthorizedTest) {
    const testRecValidation = validatePhoneNumber(config.testRecipient);
    if (!testRecValidation.valid || targetMobile !== testRecValidation.normalized) {
      return {
        success: false,
        status: 'REJECTED',
        provider: 'ANDROID_GATEWAY',
        recipient: targetMobile,
        responseSummary: `TEST MODE REJECTED: Target recipient (${targetMobile}) does not match the configured SMS_TEST_RECIPIENT (${config.testRecipient}). Authorized tests are restricted to the consenting test phone.`,
        attemptCount: 0,
        isTestMode: true,
        error: 'UNAUTHORIZED_TEST_RECIPIENT',
      };
    }
  }

  // 3. Rate Limiting Check
  const rateLimit = checkRateLimit(config.rateLimitPerMinute);
  if (!rateLimit.allowed) {
    return {
      success: false,
      status: 'RATE_LIMITED',
      provider: 'ANDROID_GATEWAY',
      recipient: targetMobile,
      responseSummary: `Rate limit exceeded: maximum ${config.rateLimitPerMinute} SMS/minute allowed. Please wait before retrying.`,
      attemptCount: 0,
      isTestMode: config.testMode,
      error: 'RATE_LIMIT_EXCEEDED',
    };
  }

  // 4. Submit to Android SMS Gateway via HTTP Basic Auth
  const authHeader = 'Basic ' + Buffer.from(`${config.username}:${config.password || ''}`).toString('base64');
  let attempt = 0;
  let lastError = 'Unknown gateway error';

  while (attempt < config.maxRetries) {
    attempt++;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(`${config.gatewayUrl}/messages`, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          message: params.messageText,
          phoneNumbers: [targetMobile],
          withDeliveryReport: true,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json() as any;
        const messageId = data?.id || `gw-${Date.now().toString(36)}`;
        const state = data?.state || 'Pending';
        return {
          success: true,
          status: 'ACCEPTED_BY_GATEWAY',
          provider: 'ANDROID_GATEWAY',
          recipient: targetMobile,
          messageId,
          gatewayState: state,
          responseSummary: `Accepted by Android SMS Gateway (HTTP ${response.status}) · ID: ${messageId} · State: ${state}. Enqueued for SIM dispatch with Delivery Report.`,
          attemptCount: attempt,
          isTestMode: config.testMode,
        };
      }

      const errorText = await response.text();
      lastError = `HTTP ${response.status} (${response.statusText}): ${errorText.slice(0, 150)}`;
    } catch (err: any) {
      const isTimeout = err.name === 'AbortError' || err.message?.includes('aborted');
      lastError = isTimeout
        ? 'Connection to Android SMS Gateway timed out after 10s.'
        : (err.message || 'Gateway network error');
    }

    if (attempt < config.maxRetries) {
      await new Promise(r => setTimeout(r, 1500));
    }
  }

  return {
    success: false,
    status: 'FAILED',
    provider: 'ANDROID_GATEWAY',
    recipient: targetMobile,
    responseSummary: `Android SMS Gateway dispatch failed after ${attempt} attempt(s): ${lastError}`,
    attemptCount: attempt,
    isTestMode: config.testMode,
    error: lastError,
  };
}

/**
 * Polls delivery status of an enqueued message from the Android SMS Gateway
 */
export async function pollSmsDeliveryStatus(messageId: string): Promise<{
  state: 'Pending' | 'Processed' | 'Sent' | 'Delivered' | 'Failed' | 'Cancelled' | 'Unknown';
  delivered: boolean;
  failed: boolean;
  details?: any;
  error?: string;
}> {
  const config = getAndroidGatewayConfig();
  const authHeader = 'Basic ' + Buffer.from(`${config.username}:${config.password || ''}`).toString('base64');

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(`${config.gatewayUrl}/messages/${encodeURIComponent(messageId)}`, {
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      return {
        state: 'Unknown',
        delivered: false,
        failed: false,
        error: `HTTP ${res.status}: ${res.statusText}`,
      };
    }

    const data = await res.json() as any;
    const state = (data?.state || 'Unknown') as any;

    return {
      state,
      delivered: state === 'Delivered',
      failed: state === 'Failed' || state === 'Cancelled',
      details: data,
    };
  } catch (err: any) {
    return {
      state: 'Unknown',
      delivered: false,
      failed: false,
      error: err.message || 'Status poll failed',
    };
  }
}
