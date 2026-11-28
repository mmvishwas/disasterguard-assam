import fetch from 'node-fetch';

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';

async function runTests() {
  console.log(`Starting Phase 5D Security & Integration Tests against: ${BASE_URL}\n`);
  let passed = 0;
  let failed = 0;

  function assert(condition, testName, detail = '') {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName} ${detail ? `(${detail})` : ''}`);
      failed++;
    }
  }

  // 1. Health check & Security Headers
  try {
    const res = await fetch(`${BASE_URL}/api/health`);
    assert(res.status === 200, 'Health endpoint responds with HTTP 200');
    assert(res.headers.get('x-content-type-options') === 'nosniff', 'Security header X-Content-Type-Options is nosniff');
    assert(res.headers.get('x-frame-options') === 'SAMEORIGIN', 'Security header X-Frame-Options is SAMEORIGIN');
    assert(res.headers.get('referrer-policy') === 'strict-origin-when-cross-origin', 'Referrer-Policy header is configured');
  } catch (err) {
    assert(false, 'Health check failed', err.message);
  }

  // 2. Authentication: Reject tampered token
  try {
    const res = await fetch(`${BASE_URL}/api/auth/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.tampered.signature',
      },
      body: JSON.stringify({ name: 'Attacker' }),
    });
    assert(res.status === 401, 'Tampered Firebase ID token is rejected with HTTP 401');
  } catch (err) {
    assert(false, 'Auth token validation test failed', err.message);
  }

  // 3. Flood ML Prediction Endpoint
  try {
    const res = await fetch(`${BASE_URL}/api/predict/flood`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        districtName: 'Kamrup Metropolitan',
        villageName: 'Noonmati Kharguli',
        rainfall24h: 95.0,
        riverLevel: 51.5,
        dangerLevel: 49.68,
        soilMoisture: 78.0,
      }),
    });
    const data = await res.json();
    assert(res.status === 200, 'Flood prediction endpoint responds with HTTP 200');
    assert(typeof data.riskScore === 'number' && data.riskScore >= 0 && data.riskScore <= 100, 'Flood risk score is within [0, 100]');
    assert(Boolean(data.riskCategory), `Flood risk category is present: ${data.riskCategory}`);
  } catch (err) {
    assert(false, 'Flood prediction test failed', err.message);
  }

  // 4. Landslide ML Prediction Endpoint
  try {
    const res = await fetch(`${BASE_URL}/api/predict/landslide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        districtName: 'Dima Hasao',
        villageName: 'Haflong Hill Sector',
        rainfall24h: 120.0,
        slopeAngle: 38.0,
        soilMoisture: 82.0,
      }),
    });
    const data = await res.json();
    assert(res.status === 200, 'Landslide prediction endpoint responds with HTTP 200');
    assert(typeof data.riskScore === 'number' && data.riskScore >= 0 && data.riskScore <= 100, 'Landslide risk score is within [0, 100]');
    assert(Boolean(data.riskCategory), `Landslide risk category is present: ${data.riskCategory}`);
  } catch (err) {
    assert(false, 'Landslide prediction test failed', err.message);
  }

  // 5. OR-Tools Relief Optimization Endpoint
  try {
    const res = await fetch(`${BASE_URL}/api/allocations/optimize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parameters: {
          enableRoadAccessibilityPenalties: true,
          prioritizeVulnerablePopulations: true,
        },
      }),
    });
    const data = await res.json();
    assert(res.status === 200, 'Resource optimization responds with HTTP 200');
    assert(Array.isArray(data.allocations), 'Optimization returns allocations array');
    assert(Boolean(data.solverStatus), `OR-Tools solver status is: ${data.solverStatus}`);
  } catch (err) {
    assert(false, 'Resource optimization test failed', err.message);
  }

  // 6. Notification Preview: Disclaimer Verification
  try {
    const res = await fetch(`${BASE_URL}/api/notifications/preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alertId: 'ALT-TEST-5D',
        districtName: 'Kamrup Metropolitan',
        villageName: 'Guwahati Municipal Cluster',
        hazardType: 'FLOOD',
        severity: 'HIGH',
      }),
    });
    const data = await res.json();
    assert(res.status === 200, 'Notification preview responds with HTTP 200');
    assert(
      data.smsPreview.includes('[SIMULATED ALERT] Academic Demonstration Only. No emergency action required.'),
      'SMS preview enforces standardized disclaimer'
    );
    assert(
      data.emailSubjectPreview.includes('[SIMULATED ALERT]'),
      'Email subject preview includes [SIMULATED ALERT]'
    );
  } catch (err) {
    assert(false, 'Notification preview test failed', err.message);
  }

  // 7. Email Render Preview: Disclaimer Banner
  try {
    const res = await fetch(`${BASE_URL}/api/notifications/preview-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'HIGH_FLOOD',
        severity: 'HIGH',
        districtName: 'Dhemaji',
        villageName: 'Jonai Sector',
      }),
    });
    const data = await res.json();
    assert(res.status === 200, 'Email preview endpoint responds with HTTP 200');
    assert(
      data.html.includes('[SIMULATED ALERT] Academic Demonstration Only. No emergency action required.'),
      'Email HTML preview includes mandatory disclaimer banner'
    );
  } catch (err) {
    assert(false, 'Email preview test failed', err.message);
  }

  // 8. Open-Meteo Weather Telemetry Endpoint
  try {
    const res = await fetch(`${BASE_URL}/api/weather?latitude=26.1445&longitude=91.7362`);
    const data = await res.json();
    assert(res.status === 200, 'Open-Meteo telemetry responds with HTTP 200');
    assert(
      Boolean(data.currentConditions && data.historicalObservations && data.weatherForecasts),
      'Open-Meteo strictly separates historical observations from forecasts'
    );
    assert(
      data.sourceMetadata && data.sourceMetadata.scientificSeparationPolicy.includes('STRICT_TEMPORAL_PARTITION'),
      'Source metadata verifies STRICT_TEMPORAL_PARTITION policy'
    );
  } catch (err) {
    assert(false, 'Weather telemetry test failed', err.message);
  }

  console.log(`\n========================================`);
  console.log(`Summary: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
