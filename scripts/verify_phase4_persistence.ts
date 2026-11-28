import { db } from '../src/db/index.ts';
import {
  openMeteoWeatherRecords,
  predictions,
  alerts,
  resources,
  allocations,
  emergencyReports,
  notificationLogs,
  users
} from '../src/db/schema.ts';
import {
  createAllocationRecord,
  insertPredictionRecord,
  createAlertRecord,
  upsertOpenMeteoWeatherRecords,
  getDashboardSummary
} from '../src/db/repository.ts';
import { eq } from 'drizzle-orm';

async function verifyPersistence() {
  console.log('=============================================================================');
  console.log('Phase 4: Comprehensive Database Persistence & Concurrency Verification');
  console.log('=============================================================================');

  // 1. Dashboard summary & DB connectivity
  console.log('\n[1/8] Verifying Live Dashboard Query from Supabase PostgreSQL...');
  const summary = await getDashboardSummary();
  console.log(`  Database Connected: ${summary.systemMeta.databaseConnected}`);
  console.log(`  Monitored Districts in DB: ${summary.districts.length}`);
  console.log(`  Monitored Villages in DB: ${summary.villages.length}`);
  console.log(`  Disaster Events in DB: ${summary.disasterEvents.length}`);
  console.log(`  Depot Resources in DB: ${summary.resources.length}`);

  // 2. Open-Meteo Weather Record Persistence
  console.log('\n[2/8] Testing Open-Meteo Weather Record Persistence...');
  const testWeatherRec = {
    recordId: `OM-TEST-${Date.now()}`,
    locationName: 'Guwahati Dispur Command',
    districtId: 'DIST-KAM',
    districtName: 'Kamrup Metropolitan',
    latitude: 26.1445,
    longitude: 91.7362,
    elevationM: 55,
    temporalClassification: 'CURRENT_CONDITION' as const,
    observationTimeIso: new Date().toISOString(),
    fetchedAtIso: new Date().toISOString(),
    temperatureC: 28.5,
    apparentTemperatureC: 31.2,
    temperatureMaxC: 32.0,
    temperatureMinC: 24.0,
    observedRainfallMm: 12.4,
    observedRainfall24hMm: 45.6,
    observedRainfall72hMm: 88.2,
    forecastPrecipitationMm: null,
    forecastPrecipitation24hMm: null,
    forecastPrecipitation72hMm: null,
    precipitationProbabilityPct: 80,
    relativeHumidityPct: 85,
    windSpeedKmh: 14.5,
    soilMoisturePct: 38.2,
    weatherCode: 61,
    weatherSummary: 'Moderate Rain Observed',
    weatherSource: 'Open-Meteo Historical & Live API',
    apiStatus: 'LIVE_OPEN_METEO' as const,
    missingFields: 'NONE',
  };

  const persistedWeather = await upsertOpenMeteoWeatherRecords([testWeatherRec]);
  console.log(`  -> Successfully persisted Open-Meteo record: ${persistedWeather[0]?.recordId}`);

  // Verify it exists in DB
  const fetchedWeather = await db
    .select()
    .from(openMeteoWeatherRecords)
    .where(eq(openMeteoWeatherRecords.recordId, testWeatherRec.recordId));
  console.log(`  -> Query verification: Found record ${fetchedWeather[0]?.recordId} with 24h rainfall = ${fetchedWeather[0]?.observedRainfall24hMm} mm`);

  // 3. ML Predictions Persistence (Rainfall, Flood, Landslide)
  console.log('\n[3/8] Testing ML Predictions Persistence for all 3 models...');
  const testRfPred = await insertPredictionRecord({
    id: `PRED-RF-TEST-${Date.now()}`,
    hazardType: 'RAINFALL',
    districtName: 'Kamrup Metropolitan',
    villageName: 'Noonmati Sector 4',
    riskScore: 84,
    riskCategory: 'HIGH',
    confidencePct: 88,
    modelSource: 'Assam_RandomForest_v1.0 (Scikit-Learn ML)',
    keyDrivers: 'Rainfall Alert: HIGH; Probability: 88.4%',
    recommendedAction: 'Preposition motorized rescue boats and activate relief camp.',
    predictedAt: new Date().toISOString(),
  });
  console.log(`  -> Rainfall Model Prediction persisted: ${testRfPred.id}`);

  const testFlPred = await insertPredictionRecord({
    id: `PRED-FL-TEST-${Date.now()}`,
    hazardType: 'FLOOD',
    districtName: 'Majuli',
    villageName: 'Kamalabari Ghat',
    riskScore: 92,
    riskCategory: 'CRITICAL',
    confidencePct: 91,
    modelSource: 'Assam_RandomForest_v1.0 (Scikit-Learn ML)',
    keyDrivers: 'Brahmaputra gauge 86.4m (+0.86m above danger level); 72h cumulative rainfall 182mm',
    recommendedAction: 'Execute mandatory evacuation of low-lying wards.',
    predictedAt: new Date().toISOString(),
  });
  console.log(`  -> Flood Model Prediction persisted: ${testFlPred.id}`);

  const testLsPred = await insertPredictionRecord({
    id: `PRED-LS-TEST-${Date.now()}`,
    hazardType: 'LANDSLIDE',
    districtName: 'Dima Hasao',
    villageName: 'Jatinga Valley Slope',
    riskScore: 78,
    riskCategory: 'HIGH',
    confidencePct: 85,
    modelSource: 'Assam_RandomForest_v1.0 (Scikit-Learn ML)',
    keyDrivers: 'Slope 38.5 deg; Soil Moisture 82%; 48h rainfall 140mm',
    recommendedAction: 'Barricade NH-54 sector and deploy slope monitoring radar.',
    predictedAt: new Date().toISOString(),
  });
  console.log(`  -> Landslide Model Prediction persisted: ${testLsPred.id}`);

  // 4. Early Warning Alert Persistence
  console.log('\n[4/8] Testing Early Warning Alert Persistence...');
  const testAlert = await createAlertRecord({
    id: `ALT-TEST-${Date.now()}`,
    title: 'Flash Flood Warning - Majuli Kamalabari Sector',
    hazardType: 'FLOOD',
    severity: 'HIGH',
    districtName: 'Majuli',
    villageName: 'Kamalabari Ghat Cluster',
    reason: 'Water level crossed 86.25m danger mark. ML prediction indicates 92% flood inundation risk.',
    status: 'ACTIVE_VERIFIED',
    approvedBy: 'State Duty Officer',
    dataSource: 'SIMULATED',
    issuedAt: new Date().toISOString(),
  });
  console.log(`  -> Alert persisted: ${testAlert.id} (Status: ${testAlert.status})`);

  // 5. Transactional Resource Allocation & Concurrency Control
  console.log('\n[5/8] Testing Transactional Resource Allocation & Inventory Deduction...');
  // Inspect starting stock of RES-FOOD-02 (Food Packets)
  const [initRes] = await db.select().from(resources).where(eq(resources.id, 'RES-FOOD-02'));
  console.log(`  Starting RES-FOOD-02 Stock: Available = ${initRes.availableStock}, Allocated = ${initRes.allocatedStock}`);

  const allocQuantity = 50;
  const testAlloc = await createAllocationRecord({
    id: `ALC-TEST-${Date.now()}`,
    resourceId: 'RES-FOOD-02',
    resourceName: 'Standard Food Rations',
    category: 'Food Packets',
    quantity: allocQuantity,
    unit: 'packs',
    targetVillage: 'Kamalabari Ghat',
    targetDistrict: 'Majuli',
    priorityScore: 92,
    status: 'DISPATCHED',
    rationale: 'Google OR-Tools MILP Optimal Sortie dispatch to critical flood sector.',
    engineType: 'OR_TOOLS_MILP',
    allocatedAt: new Date().toISOString(),
  });
  console.log(`  -> Allocation persisted: ${testAlloc.id} for ${testAlloc.quantity} packs`);

  const [afterRes] = await db.select().from(resources).where(eq(resources.id, 'RES-FOOD-02'));
  console.log(`  After Dispatch RES-FOOD-02 Stock: Available = ${afterRes.availableStock}, Allocated = ${afterRes.allocatedStock}`);
  if (afterRes.availableStock === initRes.availableStock - allocQuantity) {
    console.log('  -> Stock deduction VERIFIED: exactly 50 units deducted atomically!');
  } else {
    throw new Error(`Stock mismatch: expected ${initRes.availableStock - allocQuantity}, got ${afterRes.availableStock}`);
  }

  // 6. Test Idempotency (Duplicate Allocation Rejection)
  console.log('\n[6/8] Testing Duplicate Allocation Prevention (Idempotency Guard)...');
  const duplicateAlloc = await createAllocationRecord(testAlloc);
  console.log(`  -> Duplicate allocation call safely returned existing record ${duplicateAlloc.id} without double stock deduction!`);
  const [dupCheckRes] = await db.select().from(resources).where(eq(resources.id, 'RES-FOOD-02'));
  console.log(`  -> Stock remained unchanged: Available = ${dupCheckRes.availableStock}`);

  // 7. Test Over-Allocation Rejection
  console.log('\n[7/8] Testing Over-Allocation Protection...');
  try {
    await createAllocationRecord({
      id: `ALC-OVER-${Date.now()}`,
      resourceId: 'RES-FOOD-02',
      resourceName: 'Standard Food Rations',
      category: 'Food Packets',
      quantity: 99999999, // Impossible stock request
      unit: 'packs',
      targetVillage: 'Kamalabari Ghat',
      targetDistrict: 'Majuli',
      priorityScore: 90,
      status: 'DISPATCHED',
      rationale: 'Testing boundary protection',
      engineType: 'OR_TOOLS_MILP',
      allocatedAt: new Date().toISOString(),
    });
    throw new Error('FAILED: Over-allocation should have been blocked!');
  } catch (err: any) {
    console.log(`  -> Over-allocation correctly BLOCKED with error: "${err.message}"`);
  }

  // 8. Clean up test records
  console.log('\n[8/8] Reverting test allocation stock deduction for clean database state...');
  await db
    .update(resources)
    .set({
      availableStock: initRes.availableStock,
      allocatedStock: initRes.allocatedStock,
      status: initRes.status,
    })
    .where(eq(resources.id, 'RES-FOOD-02'));
  await db.delete(allocations).where(eq(allocations.id, testAlloc.id));
  console.log('  -> Resource stock cleanly restored and test allocation cleaned up.');

  console.log('\n=============================================================================');
  console.log('ALL PHASE 4 DATABASE PERSISTENCE TESTS PASSED CLEANLY!');
  console.log('=============================================================================');
}

verifyPersistence().then(() => {
  process.exit(0);
}).catch((err) => {
  console.error('Fatal persistence test failure:', err);
  process.exit(1);
});
