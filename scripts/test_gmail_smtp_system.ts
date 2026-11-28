import 'dotenv/config';
import {
  validateEmailAddress,
  renderEmergencyEmail,
  sendEmergencyEmail,
  verifySmtpConnection,
  getSmtpConfig,
  EmailAlertCategory
} from '../src/services/gmailSmtpService.ts';
import {
  sendVerifiedAdminTestNotification,
  getEmergencyCommBundle,
} from '../src/db/notificationRepository.ts';
import { db } from '../src/db/index.ts';
import { notificationLogs } from '../src/db/schema.ts';
import { eq } from 'drizzle-orm';

async function runTestSuite() {
  console.log('=============================================================================');
  console.log('DisasterGuard — Phase 5A Gmail SMTP & Notification Regression Test Suite');
  console.log('=============================================================================\n');

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    total++;
    if (condition) {
      console.log(`  [PASS] Test ${total}: ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] Test ${total}: ${testName} - ${detail || 'Assertion failed'}`);
    }
  }

  // 1. Recipient Validation
  console.log('--- 1. Recipient Validation Tests ---');
  const validEmail = validateEmailAddress('officer.disaster@assam.gov.in');
  assert(validEmail.valid && validEmail.normalized === 'officer.disaster@assam.gov.in', 'Valid official email accepted');

  const invalidEmail = validateEmailAddress('not-an-email');
  assert(!invalidEmail.valid, 'Malformed email rejected without crash');

  const emptyEmail = validateEmailAddress('');
  assert(!emptyEmail.valid, 'Empty email rejected safely');

  // 2. Email Template Generation (All 7 Categories)
  console.log('\n--- 2. Responsive Email Template Generation (All 7 Categories) ---');
  const categories: EmailAlertCategory[] = [
    'HIGH_RAINFALL',
    'FLOOD',
    'LANDSLIDE',
    'RELIEF_CENTRE',
    'RESOURCE_ALLOCATION',
    'ALERT_CANCELLATION',
    'TEST_NOTIFICATION',
  ];

  for (const cat of categories) {
    const rendered = renderEmergencyEmail({
      category: cat,
      severity: cat === 'TEST_NOTIFICATION' ? 'TEST' : (cat === 'ALERT_CANCELLATION' ? 'ADVISORY' : 'HIGH'),
      districtName: 'Dhemaji',
      villageName: 'Jonai Sector',
      title: `${cat} Situation Report`,
      summary: 'Automated telemetry test anomaly detection.',
      recommendedActions: [
        'Monitor local river gauge data.',
        'Follow instructions from District Emergency Operations Centre.'
      ],
      reliefCentreDetails: cat === 'RELIEF_CENTRE' ? {
        name: 'Jonai High School Relief Camp',
        capacity: 450,
        occupancy: 120,
        suppliesSummary: 'Drinking water packets, dry rations, first aid kits.'
      } : undefined,
      allocationDetails: cat === 'RESOURCE_ALLOCATION' ? {
        village: 'Jonai Sector',
        suppliesDispatched: ['Clean Water (500L)', 'Emergency Rations (200 units)'],
        priorityLevel: 'HIGH',
      } : undefined,
    });

    const hasSubject = Boolean(rendered.subject && rendered.subject.includes(cat === 'TEST_NOTIFICATION' ? '[TEST]' : 'Dhemaji'));
    const hasBranding = rendered.html.includes('DISASTERGUARD') && rendered.html.includes('ASSAM EARLY WARNING');
    const hasDisclaimer = rendered.html.includes('ACADEMIC DEMONSTRATION') || rendered.html.includes('PROTOTYPE ONLY');
    const hasHelplines = rendered.html.includes('1070') && rendered.html.includes('1077') && rendered.html.includes('112');
    const hasPlainFallback = Boolean(rendered.text && rendered.text.includes('1070'));

    assert(
      hasSubject && hasBranding && hasDisclaimer && hasHelplines && hasPlainFallback,
      `Template for ${cat} rendered with branding, academic disclaimer, and helplines`
    );
  }

  // 3. Unauthorized Public Broadcast Prevention & Test Mode Guardrail
  console.log('\n--- 3. Safe Test Mode Guardrail Tests ---');
  const unauthDispatch = await sendEmergencyEmail({
    recipientEmail: 'random.citizen@example.com',
    recipientName: 'Public Citizen',
    isAuthorizedTest: false,
    payload: {
      category: 'FLOOD',
      severity: 'CRITICAL',
      districtName: 'Majuli',
      title: 'Simulated Critical Flood',
      summary: 'Testing test mode suppression.',
      recommendedActions: ['Do not broadcast'],
    },
  });

  assert(
    unauthDispatch.success === true &&
    unauthDispatch.status === 'TEST_MODE_STAGED' &&
    unauthDispatch.isTestMode === true,
    'Ordinary emergency alert suppressed from external SMTP dispatch in TEST_MODE'
  );

  // 4. Duplicate Notification Prevention (Idempotency)
  console.log('\n--- 4. Idempotency & Duplicate Prevention Tests ---');
  const idempKey = `IDEMP-TEST-KEY-${Date.now()}`;
  const firstSend = await sendEmergencyEmail({
    recipientEmail: 'test.admin@assam.gov.in',
    idempotencyKey: idempKey,
    payload: {
      category: 'TEST_NOTIFICATION',
      severity: 'TEST',
      districtName: 'Kamrup',
      title: 'First send',
      summary: 'Testing idempotency',
      recommendedActions: [],
    },
  });

  const duplicateSend = await sendEmergencyEmail({
    recipientEmail: 'test.admin@assam.gov.in',
    idempotencyKey: idempKey,
    payload: {
      category: 'TEST_NOTIFICATION',
      severity: 'TEST',
      districtName: 'Kamrup',
      title: 'Duplicate send',
      summary: 'Testing idempotency duplicate',
      recommendedActions: [],
    },
  });

  assert(
    duplicateSend.success === false &&
    duplicateSend.status === 'REJECTED' &&
    duplicateSend.error === 'DUPLICATE_NOTIFICATION',
    'Duplicate notification with identical idempotency key rejected within 15-min window'
  );

  // 5. SMTP Connectivity Verification Check
  console.log('\n--- 5. Gmail SMTP Transport & Connectivity Verification ---');
  const smtpStatus = await verifySmtpConnection();
  const config = getSmtpConfig();
  assert(
    smtpStatus.provider === 'GMAIL_SMTP' &&
    smtpStatus.host === 'smtp.gmail.com' &&
    smtpStatus.port === 465 &&
    smtpStatus.secure === true,
    'Gmail SMTP configured with strict TLS on port 465'
  );

  if (!config.user || !config.appPassword) {
    assert(
      smtpStatus.configured === false &&
      smtpStatus.message.includes('credentials are unconfigured'),
      'Unconfigured SMTP correctly returns actionable guidance rather than false positive'
    );
  } else {
    console.log(`  [INFO] SMTP credentials provided: ${config.user}. Connected status: ${smtpStatus.connected}`);
  }

  // 6. Supabase Notification Persistence & Audit Log
  console.log('\n--- 6. Supabase Notification Persistence & Repository Tests ---');
  const bundle = await getEmergencyCommBundle();
  assert(bundle.contacts.length > 0, `Emergency contacts fetched from Supabase (${bundle.contacts.length} contacts)`);

  const testContact = bundle.contacts.find((c) => c.isTestRecipient || c.emailAddress.includes('assam')) || bundle.contacts[0];
  const adminTestResult = await sendVerifiedAdminTestNotification({
    channel: 'EMAIL',
    contactId: testContact.id,
    customMessage: 'Automated test suite verification message.',
    actorName: 'DisasterGuard QA Automated Runner',
    confirmedByAdmin: true,
  });

  assert(
    adminTestResult.logRecord !== undefined &&
    adminTestResult.logRecord.channel === 'EMAIL' &&
    adminTestResult.logRecord.providerName === 'GMAIL_SMTP',
    'Admin test email logged with GMAIL_SMTP provider'
  );

  // Verify record directly in Supabase PostgreSQL
  const persistedLog = await db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.id, adminTestResult.logRecord.id));

  assert(
    persistedLog.length === 1 &&
    persistedLog[0].deliveryMode === 'TEST_MODE' &&
    persistedLog[0].recipientDestination === testContact.emailAddress,
    'Notification log permanently persisted in Supabase notification_logs table'
  );

  console.log('\n-----------------------------------------------------------------------------');
  console.log(`Regression Test Results: ${passed} / ${total} Tests Passed`);
  console.log('-----------------------------------------------------------------------------');

  process.exit(passed === total ? 0 : 1);
}

runTestSuite().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
