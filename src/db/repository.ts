import { desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  districts,
  villages,
  weatherObservations,
  openMeteoWeatherRecords,
  predictions,
  alerts,
  reliefCentres,
  resources,
  allocations,
  disasterEvents,
  emergencyReports,
} from './schema.ts';
import {
  SEED_DISTRICTS,
  SEED_VILLAGES,
  SEED_WEATHER_OBSERVATIONS,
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
  AlertRecord,
  AllocationRecord,
  DashboardSummaryResponse,
  DisasterEventRecord,
  DistrictRecord,
  EmergencyReportRecord,
  OpenMeteoWeatherRecord,
  PredictionRecord,
  ReliefCentreRecord,
  ResourceRecord,
  VillageRecord,
} from '../types/disaster.ts';

let isSeeded = false;

export async function ensureSeeded(): Promise<boolean> {
  if (isSeeded) return true;
  const isDbConfigured = Boolean(
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SQL_HOST
  );
  if (!isDbConfigured) {
    return false;
  }
  try {
    const existingDistricts = await db.select().from(districts);
    if (existingDistricts.length === 0) {
      await db.insert(districts).values(SEED_DISTRICTS).onConflictDoNothing();
      await db.insert(villages).values(SEED_VILLAGES).onConflictDoNothing();
      await db.insert(weatherObservations).values(SEED_WEATHER_OBSERVATIONS);
      await db.insert(predictions).values(SEED_PREDICTIONS).onConflictDoNothing();
      await db.insert(reliefCentres).values(SEED_RELIEF_CENTRES).onConflictDoNothing();
      await db.insert(resources).values(SEED_RESOURCES).onConflictDoNothing();
      await db.insert(allocations).values(SEED_ALLOCATIONS).onConflictDoNothing();
      await db.insert(emergencyReports).values(SEED_EMERGENCY_REPORTS).onConflictDoNothing();
      await db.insert(alerts).values(SEED_ALERTS).onConflictDoNothing();
      await db.insert(disasterEvents).values(SEED_DISASTER_EVENTS).onConflictDoNothing();
    }
    isSeeded = true;
    return true;
  } catch (error) {
    console.error('Database seed/query check failed:', error);
    throw new Error('Failed to initialize PostgreSQL data store.', { cause: error });
  }
}

export async function getDashboardSummary(): Promise<DashboardSummaryResponse> {
  const isDbConfigured = Boolean(
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SQL_HOST
  );
  if (!isDbConfigured) {
    throw new Error('Database not configured; using resilient in-memory fallback.');
  }
  let attempts = 0;
  while (attempts < 2) {
    attempts++;
    try {
      await ensureSeeded();

      const dbDistricts = await db.select().from(districts);
      const dbVillages = await db.select().from(villages);
      const dbPredictions = await db.select().from(predictions);
      const dbAlerts = await db.select().from(alerts);
      const dbReliefCentres = await db.select().from(reliefCentres);
      const dbResources = await db.select().from(resources);
      const dbAllocations = await db.select().from(allocations);
      const dbEvents = await db.select().from(disasterEvents);
      const dbReports = await db.select().from(emergencyReports);

    const highRiskAreasCount = dbVillages.filter(
      (v) => v.floodRisk === 'CRITICAL' || v.floodRisk === 'HIGH' || v.landslideRisk === 'CRITICAL' || v.landslideRisk === 'HIGH'
    ).length;

    const activeAlertsCount = dbAlerts.filter(
      (a) => a.status === 'ACTIVE_VERIFIED' || a.status === 'PENDING_APPROVAL'
    ).length;

    const estimatedAffectedPopulation = dbEvents.reduce(
      (sum, ev) => sum + ev.estimatedAffectedPop,
      0
    );

    const totalStockSum = dbResources.reduce((acc, r) => acc + r.totalStock, 0);
    const availableStockSum = dbResources.reduce((acc, r) => acc + r.availableStock, 0);
    const availableReliefResourcesPct =
      totalStockSum > 0 ? Math.round((availableStockSum / totalStockSum) * 100) : 0;

    const totalMonitoredVillages = dbDistricts.reduce(
      (acc, d) => acc + d.monitoredVillagesCount,
      0
    );

    return {
      kpis: {
        totalMonitoredDistricts: dbDistricts.length,
        totalMonitoredVillages,
        highRiskAreasCount,
        activeAlertsCount,
        estimatedAffectedPopulation,
        availableReliefResourcesPct,
        totalReliefCentres: dbReliefCentres.length,
      },
      districts: dbDistricts as DistrictRecord[],
      villages: dbVillages as VillageRecord[],
      recentPredictions: dbPredictions as PredictionRecord[],
      recentAlerts: dbAlerts as AlertRecord[],
      reliefCentres: dbReliefCentres as ReliefCentreRecord[],
      resources: dbResources as ResourceRecord[],
      allocations: dbAllocations as AllocationRecord[],
      disasterEvents: dbEvents as DisasterEventRecord[],
      reports: dbReports as EmergencyReportRecord[],
      rainfallSeries: SEED_RAINFALL_SERIES,
      systemMeta: {
        databaseConnected: true,
        persistenceEngine: 'SUPABASE_POSTGRESQL',
        databasePoolStatus: 'ONLINE_STRICT_TLS',
        mlFastApiConnected: false,
        weatherFeedMode: dbDistricts.some((d) => d.dataSource === 'OPEN_METEO_OBSERVED')
          ? 'OPEN_METEO_LIVE_HYBRID'
          : 'SIMULATED_ASSAM_MONSOON',
        lastSyncedAt: new Date().toISOString(),
      },
    };
    } catch (error: any) {
      if (attempts < 2) {
        console.warn(`Transient pool connection error on attempt ${attempts}, retrying query... (${error?.message})`);
        continue;
      }
      console.error('Database query in getDashboardSummary failed after retry:', error);
      throw new Error('Unable to load disaster operations summary from database.', { cause: error });
    }
  }
  throw new Error('Unable to load disaster operations summary from database.');
}

export async function insertPredictionRecord(record: PredictionRecord): Promise<PredictionRecord> {
  const isDbConfigured = Boolean(
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SQL_HOST
  );
  if (!isDbConfigured) {
    return record;
  }
  try {
    await ensureSeeded();
    const inserted = await db.insert(predictions).values(record).returning();
    return inserted[0] as PredictionRecord;
  } catch (error) {
    console.warn('Failed to insert prediction record to DB:', (error as any)?.message);
    return record;
  }
}

export async function updateAlertStatus(
  id: string,
  status: 'PENDING_APPROVAL' | 'ACTIVE_VERIFIED' | 'RESOLVED' | 'ARCHIVED',
  approvedBy?: string
): Promise<AlertRecord> {
  try {
    await ensureSeeded();
    const updated = await db
      .update(alerts)
      .set({
        status,
        approvedBy: approvedBy ?? 'State Duty Officer',
      })
      .where(eq(alerts.id, id))
      .returning();
    if (!updated.length) {
      throw new Error('Alert not found');
    }
    return updated[0] as AlertRecord;
  } catch (error) {
    console.error('Failed to update alert status:', error);
    throw new Error('Failed to update alert status.', { cause: error });
  }
}

export async function createAlertRecord(record: AlertRecord): Promise<AlertRecord> {
  try {
    await ensureSeeded();
    const inserted = await db.insert(alerts).values(record).returning();
    return inserted[0] as AlertRecord;
  } catch (error) {
    console.error('Failed to create alert record:', error);
    throw new Error('Failed to create alert record.', { cause: error });
  }
}

export async function createAllocationRecord(record: AllocationRecord): Promise<AllocationRecord> {
  const isDbConfigured = Boolean(
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SQL_HOST
  );
  if (!isDbConfigured) {
    throw new Error('Database offline. Authoritative resource allocation requires an active PostgreSQL connection.');
  }

  try {
    await ensureSeeded();

    return await db.transaction(async (tx) => {
      // 1. Check for duplicate allocation (idempotency guard)
      const existingAlloc = await tx
        .select()
        .from(allocations)
        .where(eq(allocations.id, record.id));
      if (existingAlloc.length > 0) {
        return existingAlloc[0] as AllocationRecord;
      }

      // 2. Select resource FOR UPDATE to lock row against concurrent race conditions
      const resRows = await tx.execute(
        sql`SELECT id, available_stock, allocated_stock, total_stock, minimum_threshold, unit FROM public.resources WHERE id = ${record.resourceId} FOR UPDATE`
      );

      if (resRows.rows.length === 0) {
        throw new Error(`Resource ${record.resourceId} not found in inventory.`);
      }

      const currentRes: any = resRows.rows[0];
      if (record.quantity <= 0) {
        throw new Error('Allocation quantity must be greater than zero.');
      }
      if (record.quantity > currentRes.available_stock) {
        throw new Error(
          `Allocation rejected: Requested ${record.quantity} ${record.unit} exceeds available stock (${currentRes.available_stock} ${currentRes.unit}).`
        );
      }

      // 3. Atomically update inventory stocks if DISPATCHED or DELIVERED
      if (record.status === 'DISPATCHED' || record.status === 'DELIVERED') {
        const nextAvailable = Math.max(0, currentRes.available_stock - record.quantity);
        const nextAllocated = currentRes.allocated_stock + record.quantity;
        const nextStatus =
          nextAvailable <= currentRes.minimum_threshold * 0.6
            ? 'CRITICAL_SHORTAGE'
            : nextAvailable <= currentRes.minimum_threshold
            ? 'LOW_STOCK'
            : 'OPTIMAL';

        await tx
          .update(resources)
          .set({
            availableStock: nextAvailable,
            allocatedStock: nextAllocated,
            status: nextStatus,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(resources.id, record.resourceId));
      }

      // 4. Insert allocation record
      const inserted = await tx.insert(allocations).values(record).returning();
      return inserted[0] as AllocationRecord;
    });
  } catch (error: any) {
    console.error('Failed to create allocation record:', error);
    throw new Error(error.message || 'Failed to record resource allocation.', { cause: error });
  }
}

export async function updateAllocationStatus(
  id: string,
  status: 'RECOMMENDED' | 'DISPATCHED' | 'DELIVERED'
): Promise<AllocationRecord> {
  const isDbConfigured = Boolean(
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SQL_HOST
  );
  if (!isDbConfigured) {
    throw new Error('Database offline. Allocation state changes require an active PostgreSQL connection.');
  }

  try {
    await ensureSeeded();

    return await db.transaction(async (tx) => {
      const existingAllocRows = await tx
        .select()
        .from(allocations)
        .where(eq(allocations.id, id));
      if (!existingAllocRows.length) {
        throw new Error('Allocation record not found.');
      }
      const existingAlloc = existingAllocRows[0];

      // If transitioning from RECOMMENDED to DISPATCHED, lock and deduct stock with concurrency control
      if (existingAlloc.status === 'RECOMMENDED' && status === 'DISPATCHED') {
        const resRows = await tx.execute(
          sql`SELECT id, available_stock, allocated_stock, total_stock, minimum_threshold, unit FROM public.resources WHERE id = ${existingAlloc.resourceId} FOR UPDATE`
        );

        if (resRows.rows.length > 0) {
          const currentRes: any = resRows.rows[0];
          if (existingAlloc.quantity > currentRes.available_stock) {
            throw new Error(
              `Approval blocked: Requested ${existingAlloc.quantity} ${existingAlloc.unit} exceeds current available stock (${currentRes.available_stock} ${currentRes.unit}).`
            );
          }
          const nextAvailable = Math.max(0, currentRes.available_stock - existingAlloc.quantity);
          const nextAllocated = currentRes.allocated_stock + existingAlloc.quantity;
          const nextStatus =
            nextAvailable <= currentRes.minimum_threshold * 0.6
              ? 'CRITICAL_SHORTAGE'
              : nextAvailable <= currentRes.minimum_threshold
              ? 'LOW_STOCK'
              : 'OPTIMAL';

          await tx
            .update(resources)
            .set({
              availableStock: nextAvailable,
              allocatedStock: nextAllocated,
              status: nextStatus,
              updatedAt: new Date().toISOString(),
            })
            .where(eq(resources.id, existingAlloc.resourceId));
        }
      }

      const updated = await tx
        .update(allocations)
        .set({
          status,
          allocatedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
        })
        .where(eq(allocations.id, id))
        .returning();

      return updated[0] as AllocationRecord;
    });
  } catch (error: any) {
    console.error('Failed to update allocation status:', error);
    throw new Error(error.message || 'Failed to update allocation status.', { cause: error });
  }
}

export async function createEmergencyReport(record: EmergencyReportRecord): Promise<EmergencyReportRecord> {
  try {
    await ensureSeeded();
    const inserted = await db.insert(emergencyReports).values(record).returning();
    return inserted[0] as EmergencyReportRecord;
  } catch (error) {
    console.error('Failed to create emergency report:', error);
    throw new Error('Failed to create emergency report.', { cause: error });
  }
}

export async function upsertOpenMeteoWeatherRecords(
  records: OpenMeteoWeatherRecord[]
): Promise<OpenMeteoWeatherRecord[]> {
  try {
    await ensureSeeded();
    const persisted: OpenMeteoWeatherRecord[] = [];

    for (const rec of records) {
      const insertedRows = await db
        .insert(openMeteoWeatherRecords)
        .values({
          recordId: rec.recordId,
          locationName: rec.locationName,
          districtId: rec.districtId,
          districtName: rec.districtName,
          latitude: rec.latitude,
          longitude: rec.longitude,
          elevationM: rec.elevationM,
          temporalClassification: rec.temporalClassification,
          observationTimeIso: rec.observationTimeIso,
          fetchedAtIso: rec.fetchedAtIso,
          temperatureC: rec.temperatureC,
          apparentTemperatureC: rec.apparentTemperatureC,
          temperatureMaxC: rec.temperatureMaxC,
          temperatureMinC: rec.temperatureMinC,
          // Strictly enforce null observed rainfall for WEATHER_FORECAST records
          observedRainfallMm:
            rec.temporalClassification === 'WEATHER_FORECAST'
              ? null
              : rec.observedRainfallMm,
          observedRainfall24hMm:
            rec.temporalClassification === 'WEATHER_FORECAST'
              ? null
              : rec.observedRainfall24hMm,
          observedRainfall72hMm:
            rec.temporalClassification === 'WEATHER_FORECAST'
              ? null
              : rec.observedRainfall72hMm,
          forecastPrecipitationMm:
            rec.temporalClassification === 'WEATHER_FORECAST'
              ? rec.forecastPrecipitationMm
              : null,
          forecastPrecipitation24hMm:
            rec.temporalClassification === 'WEATHER_FORECAST'
              ? rec.forecastPrecipitation24hMm
              : null,
          forecastPrecipitation72hMm:
            rec.temporalClassification === 'WEATHER_FORECAST'
              ? rec.forecastPrecipitation72hMm
              : null,
          precipitationProbabilityPct: rec.precipitationProbabilityPct,
          relativeHumidityPct: rec.relativeHumidityPct,
          windSpeedKmh: rec.windSpeedKmh,
          soilMoisturePct: rec.soilMoisturePct,
          weatherCode: rec.weatherCode,
          weatherSummary: rec.weatherSummary,
          weatherSource: rec.weatherSource,
          apiStatus: rec.apiStatus,
          missingFields: rec.missingFields,
        })
        .onConflictDoUpdate({
          target: openMeteoWeatherRecords.recordId,
          set: {
            fetchedAtIso: rec.fetchedAtIso,
            temperatureC: rec.temperatureC,
            apparentTemperatureC: rec.apparentTemperatureC,
            observedRainfallMm:
              rec.temporalClassification === 'WEATHER_FORECAST'
                ? null
                : rec.observedRainfallMm,
            observedRainfall24hMm:
              rec.temporalClassification === 'WEATHER_FORECAST'
                ? null
                : rec.observedRainfall24hMm,
            observedRainfall72hMm:
              rec.temporalClassification === 'WEATHER_FORECAST'
                ? null
                : rec.observedRainfall72hMm,
            forecastPrecipitationMm:
              rec.temporalClassification === 'WEATHER_FORECAST'
                ? rec.forecastPrecipitationMm
                : null,
            forecastPrecipitation24hMm:
              rec.temporalClassification === 'WEATHER_FORECAST'
                ? rec.forecastPrecipitation24hMm
                : null,
            forecastPrecipitation72hMm:
              rec.temporalClassification === 'WEATHER_FORECAST'
                ? rec.forecastPrecipitation72hMm
                : null,
            weatherSummary: rec.weatherSummary,
            apiStatus: rec.apiStatus,
            missingFields: rec.missingFields,
          },
        })
        .returning();

      if (insertedRows.length > 0) {
        persisted.push(insertedRows[0] as unknown as OpenMeteoWeatherRecord);
      }

      // If this is a verified CURRENT_CONDITION or HISTORICAL_OBSERVATION with live observed 24h rainfall,
      // update the district's observed rainfall provenance (NEVER using forecast precipitation!)
      if (
        rec.temporalClassification === 'CURRENT_CONDITION' &&
        rec.apiStatus === 'LIVE_OPEN_METEO' &&
        rec.observedRainfall24hMm !== null &&
        Number.isFinite(rec.observedRainfall24hMm)
      ) {
        await db
          .update(districts)
          .set({
            currentRainfallMm: rec.observedRainfall24hMm,
            dataSource: 'OPEN_METEO_OBSERVED',
            updatedAt: new Date(),
          })
          .where(eq(districts.id, rec.districtId));
      }
    }

    return persisted;
  } catch (error) {
    console.error('Failed to persist Open-Meteo weather records:', error);
    return records;
  }
}

export async function getStoredOpenMeteoRecords(
  limit = 60
): Promise<OpenMeteoWeatherRecord[]> {
  const isDbConfigured = Boolean(
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SQL_HOST
  );
  if (!isDbConfigured) {
    return [];
  }
  try {
    await ensureSeeded();
    const rows = await db
      .select()
      .from(openMeteoWeatherRecords)
      .orderBy(desc(openMeteoWeatherRecords.id))
      .limit(limit);
    return rows as unknown as OpenMeteoWeatherRecord[];
  } catch (error) {
    console.warn('Failed to fetch stored Open-Meteo records from DB:', (error as any)?.message);
    return [];
  }
}

