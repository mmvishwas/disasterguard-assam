import 'dotenv/config';
import http from 'http';
import { app } from '../src/server/app.ts';
import { createPool } from '../src/db/index.ts';
import { verifySmtpConnection } from '../src/services/gmailSmtpService.ts';
import { verifyAndroidGatewayConnection, sendEmergencySms } from '../src/services/androidSmsGatewayService.ts';
import { sendPushNotification } from '../src/services/fcmPushService.ts';

async function runPreflightTests() {
  console.log('====================================================');
  console.log('DISASTERGUARD — RENDER BACKEND PRE-FLIGHT AUDIT');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail: string = '') {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName} ${detail ? `(${detail})` : ''}`);
      failed++;
    }
  }

  // Start test server on dynamic port
  const TEST_PORT = 3020;
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(TEST_PORT, '127.0.0.1', () => resolve());
  });

  const baseUrl = `http://127.0.0.1:${TEST_PORT}`;

  try {
    // 1. Health Endpoints
    const resRootHealth = await fetch(`${baseUrl}/health`);
    assert(resRootHealth.status === 200, 'Root /health responds with HTTP 200');
    const rootHealthData = (await resRootHealth.json()) as any;
    assert(rootHealthData.status === 'OK', '/health body reports status OK');

    const resApiHealth = await fetch(`${baseUrl}/api/health`);
    assert(resApiHealth.status === 200, '/api/health responds with HTTP 200');
    const apiHealthData = (await resApiHealth.json()) as any;
    assert(apiHealthData.status === 'OK', '/api/health body reports status OK');

    // 2. Security Headers
    assert(resApiHealth.headers.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options is nosniff');
    assert(resApiHealth.headers.get('x-frame-options') === 'SAMEORIGIN', 'X-Frame-Options is SAMEORIGIN');
    assert(resApiHealth.headers.get('referrer-policy') === 'strict-origin-when-cross-origin', 'Referrer-Policy is strict-origin-when-cross-origin');

    // 3. CORS Enforcement for Vercel Frontend
    const resVercelCors = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://disasterguard-assam-eight.vercel.app' },
    });
    assert(
      resVercelCors.headers.get('access-control-allow-origin') === 'https://disasterguard-assam-eight.vercel.app',
      'CORS allows production Vercel frontend origin'
    );

    // 4. Unauthorized API Request Rejection under Production Mode
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const resUnauthorizedStatusChange = await fetch(`${baseUrl}/api/alerts/TEST-ALERT-1/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'ACTIVE_VERIFIED' }),
    });
    assert(
      resUnauthorizedStatusChange.status === 401,
      'Protected alert status modification rejects unauthenticated caller with HTTP 401 in production'
    );

    const resUnauthorizedTestEmail = await fetch(`${baseUrl}/api/notifications/test-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contactId: 'REC-1' }),
    });
    assert(
      resUnauthorizedTestEmail.status === 401,
      'Protected test email dispatch rejects unauthenticated caller with HTTP 401 in production'
    );
    process.env.NODE_ENV = originalNodeEnv;

    // 5. Test Mode Safety Enforcement
    const resProviderStatus = await fetch(`${baseUrl}/api/notifications/provider-status`);
    assert(resProviderStatus.status === 200, '/api/notifications/provider-status responds 200');
    const providerData = (await resProviderStatus.json()) as any;
    assert(providerData.testModeDefault === true, 'EMERGENCY_NOTIFICATION_TEST_MODE is strictly enforced (true)');

    // 6. Supabase Database Connectivity & Query Verification
    const pool = createPool();
    const dbNow = await pool.query('SELECT NOW() as current_time, current_database() as db_name');
    assert(Boolean(dbNow.rows[0]?.current_time), 'Supabase PostgreSQL responds to query over TLS');
    assert(Boolean(dbNow.rows[0]?.db_name), `Connected to Supabase database: ${dbNow.rows[0]?.db_name}`);

    // 7. Python FastAPI ML Microservice Graceful Handling
    const resRainfallMl = await fetch(`${baseUrl}/api/predict/rainfall-alert`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rainfall_mm: 50 }),
    });
    assert(
      resRainfallMl.status === 502 || resRainfallMl.status === 503 || resRainfallMl.status === 200,
      'Rainfall ML inference handles offline ML microservice without server crash',
      `Status: ${resRainfallMl.status}`
    );

    // 8. Flood & Landslide Heuristic Fallback
    const resFlood = await fetch(`${baseUrl}/api/predict/flood`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        districtName: 'Majuli',
        villageName: 'Garamur',
        rainfall24hMm: 120,
        cumulativeRainfall72hMm: 240,
        soilSaturationPct: 85,
        riverGaugeLevelM: 86.5,
        dangerLevelM: 85.5,
      }),
    });
    assert(resFlood.status === 200, 'Flood prediction responds 200 with calibrated model/heuristic');
    const floodData = (await resFlood.json()) as any;
    assert(
      typeof floodData.riskScore === 'number' && floodData.riskScore >= 0 && floodData.riskScore <= 100,
      'Flood risk score is bounded [0, 100]'
    );

    // 9. Render Free Outbound SMTP Safeguard
    const origRender = process.env.RENDER;
    process.env.RENDER = 'true';
    const smtpStatus = await verifySmtpConnection();
    assert(smtpStatus.connected === false, 'Hosted SMTP check reports connected: false on Render Free');
    assert(smtpStatus.message.includes('Render Free'), 'Hosted SMTP check provides clear Render Free port policy explanation');

    // 10. Render Free Android SMS Gateway Safeguard
    const smsStatus = await verifyAndroidGatewayConnection();
    assert(smsStatus.connected === false, 'Hosted Android SMS Gateway check reports connected: false on Render');
    assert(smsStatus.message.includes('private LAN'), 'Hosted SMS Gateway check clarifies LAN isolation');

    // 11. SMS Dispatch Rejection under Hosted Mode
    const smsDispatch = await sendEmergencySms({
      recipientMobile: '+919435022310',
      messageText: 'Test alert message',
      isAuthorizedTest: true,
    });
    assert(smsDispatch.success === false, 'Hosted SMS dispatch rejects real transmission with success: false');
    assert(smsDispatch.provider === 'SIMULATED', 'Hosted SMS dispatch correctly labels provider as SIMULATED');
    assert(smsDispatch.status === 'REJECTED', 'Hosted SMS dispatch sets status to REJECTED');

    // 12. FCM Web Push Staging under Hosted Mode
    const pushDispatch = await sendPushNotification({
      fcmToken: 'fcm-dummy-token-for-test-purposes-only-32chars',
      title: 'DisasterGuard Test',
      body: 'Test notification body',
      isAuthorizedTest: true,
    });
    assert(pushDispatch.success === false, 'Hosted live FCM push is gated with success: false when ENABLE_LIVE_PUSH_DISPATCH is unset');
    assert(pushDispatch.provider === 'SIMULATED', 'Hosted push correctly labels provider as SIMULATED');

    process.env.RENDER = origRender;
  } catch (err: any) {
    console.error('Test execution error:', err.message);
    failed++;
  } finally {
    server.close();
    console.log('\n====================================================');
    console.log(`Audit Results: ${passed} Passed, ${failed} Failed`);
    console.log('====================================================\n');
    process.exit(failed > 0 ? 1 : 0);
  }
}

runPreflightTests();
