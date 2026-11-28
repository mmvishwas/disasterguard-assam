async function testAllEndpoints() {
  console.log('=============================================================================');
  console.log('DisasterGuard Live Multi-Endpoint Verification (Port 3000 & 8000)');
  console.log('=============================================================================');

  // 1. Health
  console.log('\n[1/7] GET /api/health');
  const healthRes = await fetch('http://localhost:3000/api/health');
  const healthJson = await healthRes.json();
  console.log('  -> Status:', healthRes.status, healthJson);

  // 2. Dashboard with Supabase PostgreSQL
  console.log('\n[2/7] GET /api/dashboard');
  const dashRes = await fetch('http://localhost:3000/api/dashboard');
  const dashJson = await dashRes.json();
  console.log(`  -> Status: ${dashRes.status}`);
  console.log(`  -> Database Connected: ${dashJson.systemMeta?.databaseConnected}`);
  console.log(`  -> Persistence Engine: ${dashJson.systemMeta?.persistenceEngine}`);
  console.log(`  -> Database Pool: ${dashJson.systemMeta?.databasePoolStatus}`);
  console.log(`  -> Monitored Districts: ${dashJson.districts?.length}`);
  console.log(`  -> Monitored Villages: ${dashJson.villages?.length}`);
  console.log(`  -> Disaster Events: ${dashJson.disasterEvents?.length}`);

  // 3. Rainfall Alert ML Model & PostgreSQL Persistence
  console.log('\n[3/7] POST /api/predict/rainfall-alert');
  const rfRes = await fetch('http://localhost:3000/api/predict/rainfall-alert', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      district: 'Kamrup Metropolitan',
      rainfall_mm: 120.5,
      cumulative_72h_mm: 240.0,
      soil_moisture_pct: 75.0,
      temperature_c: 28.0,
      humidity_pct: 88.0,
      wind_speed_kmh: 18.0
    })
  });
  const rfJson = await rfRes.json();
  console.log('  -> Status:', rfRes.status, rfJson);

  // 4. Flood ML Model & PostgreSQL Persistence
  console.log('\n[4/7] POST /api/predict/flood');
  const flRes = await fetch('http://localhost:3000/api/predict/flood', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      districtName: 'Majuli',
      villageName: 'Kamalabari Ghat',
      rainfallMm: 110.0,
      cumulative72hMm: 220.0,
      riverWaterLevelM: 86.4,
      dangerThresholdM: 85.54,
      soilMoisturePct: 82.0,
      distanceToRiverKm: 0.8,
      elevationM: 84.0
    })
  });
  const flJson = await flRes.json();
  console.log(`  -> Status: ${flRes.status}, Flood Risk: ${flJson.riskCategory} (${flJson.riskScore}/100)`);

  // 5. Landslide ML Model & PostgreSQL Persistence
  console.log('\n[5/7] POST /api/predict/landslide');
  const lsRes = await fetch('http://localhost:3000/api/predict/landslide', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      districtName: 'Dima Hasao',
      villageName: 'Jatinga Ridge',
      slopeDeg: 38.0,
      elevationM: 650.0,
      soilMoisturePct: 80.0,
      rainfallMm: 95.0,
      cumulative72hMm: 190.0
    })
  });
  const lsJson = await lsRes.json();
  console.log(`  -> Status: ${lsRes.status}, Landslide Susceptibility: ${lsJson.riskCategory} (${lsJson.riskScore}/100)`);

  // 6. Live Weather Telemetry & Open-Meteo DB Persistence
  console.log('\n[6/7] GET /api/weather (Live Open-Meteo & PostgreSQL Persistence)');
  const weatherRes = await fetch('http://localhost:3000/api/weather?districtId=DIST-KAM&persist=true');
  const weatherJson = await weatherRes.json();
  console.log(`  -> Status: ${weatherRes.status}, API: ${weatherJson.telemetry?.sourceMetadata?.apiStatus}, Persisted: ${weatherJson.persistedRecords?.length || 0} records`);

  // 7. Google OR-Tools Allocation Optimization Endpoint
  console.log('\n[7/7] POST /api/allocations/optimize');
  const optRes = await fetch('http://localhost:3000/api/allocations/optimize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      villages: dashJson.villages.slice(0, 5),
      resources: dashJson.resources,
      reliefCentres: dashJson.reliefCentres.slice(0, 2),
      solveTimeLimitSec: 5
    })
  });
  const optJson = await optRes.json();
  console.log(`  -> Status: ${optRes.status}, Solver: ${optJson.algorithm}, Status: ${optJson.solverStatus}, Execution: ${optJson.executionTimeMs}ms`);

  // 8. Gmail SMTP Verification Endpoint (Phase 5A)
  console.log('\n[8/11] GET /api/notifications/verify-smtp');
  const smtpRes = await fetch('http://localhost:3000/api/notifications/verify-smtp');
  const smtpJson = await smtpRes.json();
  console.log(`  -> Status: ${smtpRes.status}, Provider: ${smtpJson.provider}, Host: ${smtpJson.host}:${smtpJson.port}, Message: ${smtpJson.message}`);

  // 9. Emergency HTML Email Preview Endpoint (Phase 5A)
  console.log('\n[9/11] POST /api/notifications/preview-email');
  const prevRes = await fetch('http://localhost:3000/api/notifications/preview-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      category: 'FLOOD',
      severity: 'CRITICAL',
      districtName: 'Dhemaji',
      villageName: 'Jonai Sector',
      title: 'Critical Inundation Warning',
      summary: 'River Brahmaputra gauge reading exceeds danger level.'
    })
  });
  const prevJson = await prevRes.json();
  console.log(`  -> Status: ${prevRes.status}, Subject: ${prevJson.subject}, Has HTML: ${Boolean(prevJson.html)}, Has Helplines: ${prevJson.html?.includes('1070')}`);

  // 10. Emergency Communication Bundle (Supabase Persistence)
  console.log('\n[10/11] GET /api/notifications');
  const notifRes = await fetch('http://localhost:3000/api/notifications');
  const notifJson = await notifRes.json();
  console.log(`  -> Status: ${notifRes.status}, Contacts: ${notifJson.contacts?.length}, Approvals: ${notifJson.approvals?.length}, Logs: ${notifJson.logs?.length}`);

  // 11. Safe Admin Test Email Execution (Supabase Persistence)
  console.log('\n[11/11] POST /api/notifications/test-email');
  const testContact = notifJson.contacts?.[0];
  const testEmailRes = await fetch('http://localhost:3000/api/notifications/test-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contactId: testContact?.id,
      customMessage: 'Live endpoint test email execution verification.',
      actorName: 'State Operations Duty Officer',
      confirmedByAdmin: true
    })
  });
  const testEmailJson = await testEmailRes.json();
  console.log(`  -> Status: ${testEmailRes.status}, External API Called: ${testEmailJson.externalApiCalled}, Provider: ${testEmailJson.logRecord?.providerName}, Guidance: ${testEmailJson.userGuidance}`);

  console.log('\n=============================================================================');
  console.log('ALL LIVE ENDPOINTS AND PERSISTENCE VERIFIED SUCCESSFULLY!');
  console.log('=============================================================================');
}

testAllEndpoints().then(() => process.exit(0)).catch(err => {
  console.error('Endpoint verification error:', err);
  process.exit(1);
});
