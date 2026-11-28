import 'dotenv/config';
import nodemailer, { type Transporter } from 'nodemailer';

export interface SmtpConfig {
  provider: 'GMAIL_SMTP';
  host: string;
  port: number;
  secure: boolean;
  user: string;
  appPassword?: string;
  fromName: string;
  fromAddress: string;
  testRecipient: string;
  testMode: boolean;
  rateLimitPerMinute: number;
  maxRetries: number;
}

export type EmailAlertCategory =
  | 'HIGH_RAINFALL'
  | 'FLOOD'
  | 'LANDSLIDE'
  | 'RELIEF_CENTRE'
  | 'RESOURCE_ALLOCATION'
  | 'ALERT_CANCELLATION'
  | 'TEST_NOTIFICATION';

export interface EmergencyEmailPayload {
  category: EmailAlertCategory;
  severity: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' | 'ADVISORY' | 'TEST';
  districtName: string;
  villageName?: string;
  title: string;
  summary: string;
  recommendedActions: string[];
  alertId?: string;
  riskScore?: number;
  confidencePct?: number;
  modelSource?: string;
  modelLimitations?: string;
  reliefCentreDetails?: {
    name: string;
    capacity: number;
    occupancy: number;
    suppliesSummary: string;
  };
  allocationDetails?: {
    village: string;
    suppliesDispatched: string[];
    priorityLevel: string;
  };
  timestamp?: string;
  notificationRef?: string;
}

/**
 * Standard NDMA-aligned Risk Classification mapping
 * Ensures mathematical and semantic consistency across all operational alerts and tests.
 */
export function getRiskClassification(riskScore: number): {
  severity: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';
  label: string;
  color: string;
} {
  if (riskScore >= 85) {
    return { severity: 'CRITICAL', label: 'Critical Risk (Red Alert)', color: '#991b1b' };
  }
  if (riskScore >= 70) {
    return { severity: 'HIGH', label: 'High Risk (Orange Alert)', color: '#c2410c' };
  }
  if (riskScore >= 40) {
    return { severity: 'MODERATE', label: 'Moderate Risk (Yellow Alert)', color: '#ca8a04' };
  }
  return { severity: 'LOW', label: 'Low Risk / Normal Baseline', color: '#15803d' };
}

export interface EmailSendResult {
  success: boolean;
  status: 'ACCEPTED_BY_SMTP' | 'TEST_MODE_STAGED' | 'RATE_LIMITED' | 'REJECTED' | 'FAILED';
  provider: 'GMAIL_SMTP' | 'SIMULATED';
  recipient: string;
  messageId?: string;
  responseSummary: string;
  attemptCount: number;
  isTestMode: boolean;
  error?: string;
}

export interface SmtpConnectionStatus {
  configured: boolean;
  connected: boolean;
  provider: 'GMAIL_SMTP';
  host: string;
  port: number;
  user: string;
  secure: boolean;
  message: string;
  testMode: boolean;
  error?: string;
  lastCheckedAt: string;
}

// In-memory Rate Limiting (Sliding Window: 60s)
const dispatchTimestamps: number[] = [];
// In-memory Idempotency cache (15-minute deduplication)
const recentDispatches = new Map<string, number>();

export function getSmtpConfig(): SmtpConfig {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const secure = process.env.SMTP_SECURE !== 'false';
  const user = (process.env.SMTP_USER || '').trim();
  const appPassword = (process.env.SMTP_APP_PASSWORD || '').trim().replace(/\s+/g, '');
  const fromName = (process.env.EMAIL_FROM_NAME || 'DisasterGuard Assam Early Warning & Relief Command').trim();
  const fromAddress = (process.env.EMAIL_FROM_ADDRESS || user || 'alerts@assam-disasterguard.gov.in').trim();
  const testRecipient = (process.env.EMAIL_TEST_RECIPIENT || '').trim();
  const testMode = process.env.EMERGENCY_NOTIFICATION_TEST_MODE !== 'false';
  const rateLimitPerMinute = parseInt(process.env.EMAIL_RATE_LIMIT_PER_MINUTE || '10', 10);
  const maxRetries = parseInt(process.env.EMAIL_MAX_RETRIES || '2', 10);

  return {
    provider: 'GMAIL_SMTP',
    host,
    port,
    secure,
    user,
    appPassword,
    fromName,
    fromAddress,
    testRecipient,
    testMode,
    rateLimitPerMinute,
    maxRetries,
  };
}

let cachedTransporter: Transporter | null = null;
let lastTransporterConfigKey = '';

function getTransporter(config: SmtpConfig): Transporter | null {
  if (!config.user || !config.appPassword) {
    return null;
  }
  const configKey = `${config.host}:${config.port}:${config.user}:${config.appPassword}:${config.secure}`;
  if (cachedTransporter && lastTransporterConfigKey === configKey) {
    return cachedTransporter;
  }

  const isGmail = config.host.includes('gmail');
  cachedTransporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure, // true for 465, false for other ports
    ...(isGmail ? { service: 'gmail' } : {}),
    auth: {
      user: config.user,
      pass: config.appPassword,
    },
    tls: {
      rejectUnauthorized: true, // Strict certificate verification
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  } as any);

  lastTransporterConfigKey = configKey;
  return cachedTransporter;
}

export function isHostedSmtpDisabled(): boolean {
  return (
    process.env.DISABLE_HOSTED_SMTP === 'true' ||
    process.env.RENDER === 'true' ||
    process.env.IS_HOSTED_DEMO === 'true'
  );
}

export async function verifySmtpConnection(): Promise<SmtpConnectionStatus> {
  const config = getSmtpConfig();
  const now = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';

  // Render Free outbound SMTP safeguard
  if (isHostedSmtpDisabled()) {
    return {
      configured: false,
      connected: false,
      provider: 'GMAIL_SMTP',
      host: config.host,
      port: config.port,
      user: config.user ? `${config.user.slice(0, 3)}***@***` : '(hosted preview)',
      secure: config.secure,
      testMode: true,
      message: 'Gmail SMTP dispatch is disabled on Render Free (Render Free tier policy blocks outbound SMTP ports 25, 465, and 587). Live email dispatch is preserved for local command center demonstrations or optional future HTTPS email API.',
      lastCheckedAt: now,
    };
  }

  if (!config.user || !config.appPassword) {
    return {
      configured: false,
      connected: false,
      provider: 'GMAIL_SMTP',
      host: config.host,
      port: config.port,
      user: config.user || '(not configured)',
      secure: config.secure,
      testMode: config.testMode,
      message: 'Gmail SMTP credentials are unconfigured. Please configure SMTP_USER and a 16-character Google App Password in .env.',
      lastCheckedAt: now,
    };
  }

  const transporter = getTransporter(config);
  if (!transporter) {
    return {
      configured: false,
      connected: false,
      provider: 'GMAIL_SMTP',
      host: config.host,
      port: config.port,
      user: config.user,
      secure: config.secure,
      testMode: config.testMode,
      message: 'Failed to initialize Nodemailer Gmail SMTP transport.',
      lastCheckedAt: now,
    };
  }

  try {
    await transporter.verify();
    return {
      configured: true,
      connected: true,
      provider: 'GMAIL_SMTP',
      host: config.host,
      port: config.port,
      user: config.user,
      secure: config.secure,
      testMode: config.testMode,
      message: 'Gmail SMTP TLS connection verified successfully. Ready for email delivery.',
      lastCheckedAt: now,
    };
  } catch (err: any) {
    return {
      configured: true,
      connected: false,
      provider: 'GMAIL_SMTP',
      host: config.host,
      port: config.port,
      user: config.user,
      secure: config.secure,
      testMode: config.testMode,
      message: `Gmail SMTP authentication or TLS connection failed: ${err.message}`,
      error: err.message,
      lastCheckedAt: now,
    };
  }
}

export function validateEmailAddress(email: string): { valid: boolean; normalized: string; reason?: string } {
  if (!email || typeof email !== 'string') {
    return { valid: false, normalized: '', reason: 'Email address is empty.' };
  }
  const cleaned = email.trim().toLowerCase();
  const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
  if (!emailRegex.test(cleaned)) {
    return { valid: false, normalized: cleaned, reason: 'Invalid email address syntax.' };
  }
  if (cleaned.length > 254) {
    return { valid: false, normalized: cleaned, reason: 'Email address exceeds maximum length of 254 characters.' };
  }
  return { valid: true, normalized: cleaned };
}

function checkRateLimit(limitPerMinute: number): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const windowStart = now - 60000;
  while (dispatchTimestamps.length > 0 && dispatchTimestamps[0] < windowStart) {
    dispatchTimestamps.shift();
  }
  if (dispatchTimestamps.length >= limitPerMinute) {
    return { allowed: false, remaining: 0 };
  }
  dispatchTimestamps.push(now);
  return { allowed: true, remaining: limitPerMinute - dispatchTimestamps.length };
}

function checkDuplicate(idempotencyKey: string): boolean {
  const now = Date.now();
  const existingTime = recentDispatches.get(idempotencyKey);
  if (existingTime && now - existingTime < 15 * 60 * 1000) {
    return true; // Duplicate detected within 15 mins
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

export function renderEmergencyEmail(payload: EmergencyEmailPayload): {
  subject: string;
  html: string;
  text: string;
} {
  const ts = payload.timestamp || (new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST');
  const ref = payload.notificationRef || `NREF-${Date.now().toString().slice(-6)}`;
  const area = payload.villageName
    ? `${payload.villageName}, ${payload.districtName}`
    : payload.districtName;

  const severityColors: Record<string, { bg: string; text: string; border: string }> = {
    CRITICAL: { bg: '#991b1b', text: '#ffffff', border: '#ef4444' },
    HIGH: { bg: '#c2410c', text: '#ffffff', border: '#f97316' },
    MODERATE: { bg: '#ca8a04', text: '#ffffff', border: '#eab308' },
    LOW: { bg: '#15803d', text: '#ffffff', border: '#22c55e' },
    ADVISORY: { bg: '#1d4ed8', text: '#ffffff', border: '#3b82f6' },
    TEST: { bg: '#475569', text: '#ffffff', border: '#94a3b8' },
  };
  const theme = severityColors[payload.severity] || severityColors.HIGH;

  let categoryTitle = 'Emergency Advisory';
  switch (payload.category) {
    case 'HIGH_RAINFALL':
      categoryTitle = 'Heavy Rainfall Alert (Pre-Monsoon / Monsoon)';
      break;
    case 'FLOOD':
      categoryTitle = 'Flash Flood & Riverine Inundation Warning';
      break;
    case 'LANDSLIDE':
      categoryTitle = 'High Landslide Susceptibility Warning';
      break;
    case 'RELIEF_CENTRE':
      categoryTitle = 'Designated Relief Centre & Shelter Activation';
      break;
    case 'RESOURCE_ALLOCATION':
      categoryTitle = 'Emergency Relief Consignment Dispatch Notice';
      break;
    case 'ALERT_CANCELLATION':
      categoryTitle = 'Alert Resolution & De-escalation Notice';
      break;
    case 'TEST_NOTIFICATION':
      categoryTitle = '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required.';
      break;
  }

  const subject = `[${payload.severity}] ${categoryTitle} — ${area} (${ref})`;

  const actionsListHtml = (payload.recommendedActions || [
    'Stay tuned to local ASDMA/DDMA emergency broadcasts.',
    'Avoid crossing flooded riverbanks, char areas, or steep unstable hillslopes.',
    'Keep essential emergency contact numbers and dry rations at hand.'
  ])
    .map(action => `<li style="margin-bottom:8px;line-height:1.5;">${action}</li>`)
    .join('');

  const actionsListText = (payload.recommendedActions || [])
    .map(action => `  * ${action}`)
    .join('\n');

  let specializedBlockHtml = '';
  let specializedBlockText = '';

  if (payload.reliefCentreDetails) {
    const rc = payload.reliefCentreDetails;
    specializedBlockHtml = `
      <div style="background-color:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:16px;margin:16px 0;">
        <h3 style="margin:0 0 8px 0;font-size:15px;color:#166534;">Designated Shelter Facility Information</h3>
        <p style="margin:0;font-size:13px;color:#14532d;line-height:1.6;">
          <strong>Shelter Name:</strong> ${rc.name}<br/>
          <strong>Capacity:</strong> ${rc.capacity} persons | <strong>Current Occupancy:</strong> ${rc.occupancy} persons<br/>
          <strong>Prepositioned Supplies:</strong> ${rc.suppliesSummary}
        </p>
      </div>
    `;
    specializedBlockText = `\nSHELTER DETAILS:\n- Name: ${rc.name}\n- Capacity: ${rc.capacity} (Occupancy: ${rc.occupancy})\n- Supplies: ${rc.suppliesSummary}\n`;
  } else if (payload.allocationDetails) {
    const al = payload.allocationDetails;
    specializedBlockHtml = `
      <div style="background-color:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:16px;margin:16px 0;">
        <h3 style="margin:0 0 8px 0;font-size:15px;color:#1e40af;">Optimized Resource Allocation (Google OR-Tools)</h3>
        <p style="margin:0;font-size:13px;color:#1e3a8a;line-height:1.6;">
          <strong>Target Settlement:</strong> ${al.village}<br/>
          <strong>Priority Level:</strong> ${al.priorityLevel}<br/>
          <strong>Consignments Dispatched:</strong> ${al.suppliesDispatched.join(', ')}
        </p>
      </div>
    `;
    specializedBlockText = `\nRESOURCE ALLOCATION:\n- Village: ${al.village}\n- Priority: ${al.priorityLevel}\n- Supplies: ${al.suppliesDispatched.join(', ')}\n`;
  }

  const modelSource = payload.modelSource || 'DisasterGuard Scientific ML Pipeline (Assam Multi-Criteria Engine)';
  const modelLimitations = payload.modelLimitations ||
    'Forecast models are grounded in statistical historical data and numerical weather models. Local micro-topography, river siltation, and sudden cloudbursts may cause deviations from predicted levels.';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#0f172a;padding:24px 12px;">
    <tr>
      <td align="center">
        <!-- Main Card Container -->
        <table role="presentation" width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;background-color:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 10px 25px rgba(0,0,0,0.4);">
          <!-- Header Bar -->
          <tr>
            <td style="background-color:#020617;padding:22px 24px;border-bottom:3px solid ${theme.border};">
              <div style="font-size:11px;letter-spacing:0.12em;color:#94a3b8;font-weight:700;text-transform:uppercase;">
                DISASTERGUARD · ASSAM EARLY WARNING &amp; RELIEF COMMAND
              </div>
              <h1 style="margin:8px 0 4px 0;font-size:20px;color:#f8fafc;font-weight:700;line-height:1.3;">
                ${categoryTitle}
              </h1>
              <div style="font-size:12px;color:#cbd5e1;">
                Ref ID: <strong>${ref}</strong> · Issued: <strong>${ts}</strong>
              </div>
            </td>
          </tr>

          <!-- Academic Disclaimer Banner -->
          <tr>
            <td style="background-color:#fffbeb;border-bottom:1px solid #fef3c7;padding:10px 20px;">
              <div style="font-size:11px;color:#92400e;line-height:1.4;">
                ⚠️ <strong>[SIMULATED ALERT] Academic Demonstration Only. No emergency action required.</strong><br/>
                This communication is generated for research demonstration purposes. It is <strong>NOT</strong> an official government evacuation order. For official statutory directives, follow Assam State Disaster Management Authority (ASDMA) and District Emergency Operations Centres (DEOC).
              </div>
            </td>
          </tr>

          <!-- Body Content -->
          <tr>
            <td style="padding:24px;">
              <!-- Severity & Area Tag -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;">
                <tr>
                  <td>
                    <span style="display:inline-block;background-color:${theme.bg};color:${theme.text};font-weight:700;font-size:12px;padding:4px 12px;border-radius:9999px;letter-spacing:0.05em;">
                      ${payload.severity} SEVERITY
                    </span>
                    <span style="display:inline-block;margin-left:8px;font-size:14px;color:#475569;font-weight:600;">
                      📍 ${area}
                    </span>
                    ${payload.riskScore !== undefined ? (() => {
                      const classification = getRiskClassification(payload.riskScore);
                      const descriptor = payload.severity === 'TEST' && payload.riskScore < 40
                        ? 'Baseline Benchmark'
                        : classification.label;
                      return `<span style="display:inline-block;margin-left:8px;font-size:12px;color:#475569;background-color:#f1f5f9;padding:2px 8px;border-radius:4px;border:1px solid #cbd5e1;">Risk Score: <strong>${payload.riskScore}/100</strong> &middot; ${descriptor}</span>`;
                    })() : ''}
                  </td>
                </tr>
              </table>

              <!-- Situation Summary -->
              <h2 style="font-size:16px;color:#0f172a;margin:0 0 8px 0;font-weight:700;">
                ${payload.title}
              </h2>
              <p style="font-size:14px;line-height:1.6;color:#334155;margin:0 0 16px 0;">
                ${payload.summary}
              </p>

              ${specializedBlockHtml}

              <!-- Recommended Actions -->
              <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;margin:18px 0;">
                <h3 style="margin:0 0 10px 0;font-size:14px;color:#0f172a;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;">
                  Recommended Safety &amp; Preparedness Actions
                </h3>
                <ul style="margin:0;padding-left:20px;font-size:13px;color:#334155;">
                  ${actionsListHtml}
                </ul>
              </div>

              <!-- Scientific Provenance & Model Limitations -->
              <div style="border-top:1px dashed #cbd5e1;padding-top:14px;margin-top:18px;font-size:11px;color:#64748b;line-height:1.5;">
                <strong>Scientific Data Source:</strong> ${modelSource}<br/>
                <strong>Model Limitations:</strong> ${modelLimitations}
              </div>

              <!-- Official Helplines -->
              <div style="background-color:#f1f5f9;border-radius:8px;padding:12px 16px;margin-top:18px;font-size:12px;color:#334155;line-height:1.5;">
                <strong>Official Assam Emergency Helplines:</strong><br/>
                State Emergency Operations Centre (SEOC): <strong>1070</strong> (Toll-Free) · District Emergency Operations Centre (DEOC): <strong>1077</strong> · All-India Emergency Number: <strong>112</strong>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 24px;text-align:center;font-size:11px;color:#94a3b8;line-height:1.4;">
              DisasterGuard Assam Early Warning &amp; Relief Command Platform<br/>
              Developed for Assam State Flood &amp; Landslide Early Warning &middot; Direct Gmail SMTP Delivery Engine
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = `=============================================================================
DISASTERGUARD · ASSAM EARLY WARNING & RELIEF COMMAND
=============================================================================
CATEGORY: ${categoryTitle}
SEVERITY: ${payload.severity} | LOCATION: ${area}
REF ID:   ${ref} | ISSUED: ${ts}
=============================================================================

[ACADEMIC DEMONSTRATION & PROTOTYPE ONLY]
This communication is generated for research demonstration purposes. It is
NOT an official government evacuation order. Follow official ASDMA/DDMA orders.

SITUATION SUMMARY:
${payload.title}
${payload.summary}
${specializedBlockText}
RECOMMENDED ACTIONS:
${actionsListText}

SCIENTIFIC PROVENANCE & LIMITATIONS:
Data Source: ${modelSource}
Limitations: ${modelLimitations}

OFFICIAL ASSAM EMERGENCY HELPLINES:
- State Emergency Operations Centre (SEOC): 1070 (Toll-Free)
- District Emergency Operations Centre (DEOC): 1077
- National Emergency Helpline: 112

--
DisasterGuard Assam Command Center · Academic Prototype
`;

  return { subject, html, text };
}

export async function sendEmergencyEmail(params: {
  recipientEmail: string;
  recipientName?: string;
  payload: EmergencyEmailPayload;
  idempotencyKey?: string;
  isAuthorizedTest?: boolean;
}): Promise<EmailSendResult> {
  const config = getSmtpConfig();
  const validation = validateEmailAddress(params.recipientEmail);

  if (!validation.valid) {
    return {
      success: false,
      status: 'REJECTED',
      provider: 'GMAIL_SMTP',
      recipient: params.recipientEmail,
      responseSummary: `Email validation failed: ${validation.reason}`,
      attemptCount: 0,
      isTestMode: config.testMode,
      error: validation.reason,
    };
  }

  const targetEmail = validation.normalized;

  // Render Free outbound SMTP safeguard
  if (isHostedSmtpDisabled()) {
    return {
      success: false,
      status: 'REJECTED',
      provider: 'GMAIL_SMTP',
      recipient: targetEmail,
      responseSummary: 'Outbound SMTP is blocked on Render Free tier (ports 25, 465, and 587). Live email dispatch is disabled in this hosted demonstration.',
      attemptCount: 0,
      isTestMode: true,
      error: 'HOSTED_SMTP_UNAVAILABLE',
    };
  }

  const idempotencyKey = params.idempotencyKey || `IDEMP:${params.payload.category}:${targetEmail}:${Date.now().toString().slice(-4)}`;

  // 1. Idempotency Check
  if (checkDuplicate(idempotencyKey)) {
    return {
      success: false,
      status: 'REJECTED',
      provider: 'GMAIL_SMTP',
      recipient: targetEmail,
      responseSummary: `Duplicate notification rejected: identical alert was submitted within the last 15 minutes (Key: ${idempotencyKey}).`,
      attemptCount: 0,
      isTestMode: config.testMode,
      error: 'DUPLICATE_NOTIFICATION',
    };
  }

  // 2. Safe Test Mode Safeguard
  // In TEST_MODE, normal emergency alerts must NEVER broadcast to arbitrary recipients.
  // Only an explicitly authorized test email matching EMAIL_TEST_RECIPIENT or an admin test may proceed.
  if (config.testMode && !params.isAuthorizedTest) {
    return {
      success: true,
      status: 'TEST_MODE_STAGED',
      provider: 'SIMULATED',
      recipient: targetEmail,
      messageId: `sim-staged-${Date.now()}`,
      responseSummary: `EMERGENCY_NOTIFICATION_TEST_MODE=true: Alert staged safely in database. External SMTP delivery suppressed to prevent unauthorized public broadcast.`,
      attemptCount: 1,
      isTestMode: true,
    };
  }

  // If in TEST_MODE and isAuthorizedTest is true, verify recipient matches configured test recipient or admin
  if (config.testMode && params.isAuthorizedTest) {
    if (config.testRecipient && targetEmail !== config.testRecipient.toLowerCase()) {
      return {
        success: false,
        status: 'REJECTED',
        provider: 'GMAIL_SMTP',
        recipient: targetEmail,
        responseSummary: `Test delivery restricted: Recipient ${targetEmail} does not match configured EMAIL_TEST_RECIPIENT (${config.testRecipient}).`,
        attemptCount: 0,
        isTestMode: true,
        error: 'TEST_RECIPIENT_MISMATCH',
      };
    }
  }

  // 3. Rate Limiting Check
  const rateLimit = checkRateLimit(config.rateLimitPerMinute);
  if (!rateLimit.allowed) {
    return {
      success: false,
      status: 'RATE_LIMITED',
      provider: 'GMAIL_SMTP',
      recipient: targetEmail,
      responseSummary: `Rate limit exceeded: maximum ${config.rateLimitPerMinute} emails per minute allowed. Try again shortly.`,
      attemptCount: 0,
      isTestMode: config.testMode,
      error: 'RATE_LIMIT_EXCEEDED',
    };
  }

  // 4. Check SMTP Credentials
  if (!config.user || !config.appPassword) {
    return {
      success: false,
      status: 'FAILED',
      provider: 'GMAIL_SMTP',
      recipient: targetEmail,
      responseSummary: 'GMAIL_SMTP_NOT_CONFIGURED: SMTP_USER and SMTP_APP_PASSWORD are not configured in .env. No actual email could be dispatched.',
      attemptCount: 1,
      isTestMode: config.testMode,
      error: 'MISSING_SMTP_CREDENTIALS',
    };
  }

  const transporter = getTransporter(config);
  if (!transporter) {
    return {
      success: false,
      status: 'FAILED',
      provider: 'GMAIL_SMTP',
      recipient: targetEmail,
      responseSummary: 'Failed to create Nodemailer transport with configured SMTP credentials.',
      attemptCount: 1,
      isTestMode: config.testMode,
      error: 'TRANSPORT_CREATION_FAILED',
    };
  }

  // 5. Render Templates
  const { subject, html, text } = renderEmergencyEmail(params.payload);

  // 6. Bounded Retries with Exponential Backoff
  let attempt = 0;
  let lastError: any = null;
  const maxAttempts = Math.max(1, config.maxRetries + 1);

  while (attempt < maxAttempts) {
    attempt++;
    try {
      const info = await transporter.sendMail({
        from: `"${config.fromName}" <${config.fromAddress}>`,
        to: params.recipientName ? `"${params.recipientName}" <${targetEmail}>` : targetEmail,
        subject,
        text,
        html,
        headers: {
          'X-DisasterGuard-Category': params.payload.category,
          'X-DisasterGuard-Severity': params.payload.severity,
          'X-DisasterGuard-Ref': params.payload.notificationRef || 'NREF-000',
          'X-DisasterGuard-Mode': config.testMode ? 'TEST' : 'LIVE',
        },
      });

      // Note: Adhering strictly to Task 5: Mark as ACCEPTED_BY_SMTP, not DELIVERED
      return {
        success: true,
        status: 'ACCEPTED_BY_SMTP',
        provider: 'GMAIL_SMTP',
        recipient: targetEmail,
        messageId: info.messageId,
        responseSummary: `Accepted by Gmail SMTP (Response: ${info.response || '250 2.0.0 OK'}). Message submitted to outbound mail transfer agent.`,
        attemptCount: attempt,
        isTestMode: config.testMode,
      };
    } catch (err: any) {
      lastError = err;
      // Do not retry on non-transient auth/syntax errors
      if (err.responseCode === 535 || err.responseCode === 550 || err.responseCode === 501) {
        break;
      }
      if (attempt < maxAttempts) {
        const delay = Math.pow(2, attempt) * 500;
        await new Promise(r => setTimeout(r, delay));
      }
    }
  }

  return {
    success: false,
    status: 'FAILED',
    provider: 'GMAIL_SMTP',
    recipient: targetEmail,
    responseSummary: `Gmail SMTP transmission failed after ${attempt} attempt(s): ${lastError?.message || 'Unknown SMTP error'}`,
    attemptCount: attempt,
    isTestMode: config.testMode,
    error: lastError?.message || 'SMTP_SEND_FAILED',
  };
}
