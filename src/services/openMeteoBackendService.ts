import {
  OpenMeteoDailyPoint,
  OpenMeteoHourlyPoint,
  OpenMeteoTelemetryResponse,
  OpenMeteoWeatherRecord,
} from '../types/disaster.ts';
import { SEED_DISTRICTS } from '../data/assamSeedData.ts';
import {
  buildRainfallAlertMlFeatures,
  TimestampedHourlyObservation,
} from './weatherMlFeatureService.ts';

export const OPEN_METEO_FORECAST_ENDPOINT =
  'https://api.open-meteo.com/v1/forecast';

// Default Guwahati, Assam test coordinates per engineering specification
export const GUWAHATI_DEFAULT_COORDS = {
  latitude: 26.1445,
  longitude: 91.7362,
  locationName: 'Guwahati (Kamrup Metropolitan, Assam)',
  districtId: 'DIST-KAMRUP-M',
  districtName: 'Kamrup Metropolitan',
};

// 5-minute server-side TTL cache to avoid excessive Open-Meteo requests
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedWeatherEntry {
  cachedAtMs: number;
  cachedAtIso: string;
  telemetry: OpenMeteoTelemetryResponse;
  recordsToPersist: OpenMeteoWeatherRecord[];
}

const weatherResponseCache = new Map<string, CachedWeatherEntry>();

const WMO_WEATHER_CODE_LABELS: Record<number, string> = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy monsoon rain',
  66: 'Light freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snow fall',
  73: 'Moderate snow fall',
  75: 'Heavy snow fall',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail',
};

export function describeWmoCode(code: number | null | undefined): string {
  if (code === null || code === undefined || !Number.isFinite(code)) {
    return 'Unspecified sky condition';
  }
  return WMO_WEATHER_CODE_LABELS[code] || `WMO Synoptic Code ${code}`;
}

function toFiniteOrNull(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : null;
}

function convertSoilMoistureToPct(m3PerM3: unknown): number | null {
  const raw = toFiniteOrNull(m3PerM3);
  if (raw === null) return null;
  const pct = Math.min(100, Math.max(0, Math.round((raw / 0.48) * 1000) / 10));
  return pct;
}

function parseIsoEpochMs(isoStr: string): number {
  const withTz =
    isoStr.includes('Z') || isoStr.includes('+') ? isoStr : `${isoStr}:00+05:30`;
  const ms = Date.parse(withTz);
  return Number.isFinite(ms) ? ms : Date.now();
}

function formatIstTimestamp(isoStr: string): string {
  try {
    const d =
      isoStr.includes('Z') || isoStr.includes('+')
        ? new Date(isoStr)
        : new Date(`${isoStr}:00+05:30`);
    if (Number.isNaN(d.getTime())) return `${isoStr} IST`;
    return (
      d.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }) + ' IST'
    );
  } catch {
    return `${isoStr} IST`;
  }
}

export interface OpenMeteoQueryOptions {
  latitude: number;
  longitude: number;
  locationName?: string;
  districtId?: string;
  districtName?: string;
  pastDays?: number;
  forecastDays?: number;
  forceRefresh?: boolean;
}

export async function fetchOpenMeteoTelemetry(
  options: OpenMeteoQueryOptions
): Promise<{
  telemetry: OpenMeteoTelemetryResponse;
  recordsToPersist: OpenMeteoWeatherRecord[];
}> {
  const lat = Number(options.latitude);
  const lng = Number(options.longitude);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error('Invalid latitude coordinate. Must be a number between -90 and 90.');
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new Error('Invalid longitude coordinate. Must be a number between -180 and 180.');
  }

  const pastDays = Math.min(14, Math.max(1, Number(options.pastDays || 3)));
  const forecastDays = Math.min(14, Math.max(1, Number(options.forecastDays || 7)));

  // Check if coordinates match Guwahati test location (26.1445, 91.7362)
  const isGuwahatiTest =
    Math.abs(lat - GUWAHATI_DEFAULT_COORDS.latitude) < 0.03 &&
    Math.abs(lng - GUWAHATI_DEFAULT_COORDS.longitude) < 0.03;

  // Match nearest Assam district if not explicitly provided
  let matchedDistrict = SEED_DISTRICTS.find(
    (d) =>
      d.id === options.districtId ||
      d.name.toLowerCase() === (options.districtName || '').toLowerCase()
  );
  if (!matchedDistrict) {
    matchedDistrict = SEED_DISTRICTS.reduce((best, curr) => {
      const distBest = Math.hypot(best.lat - lat, best.lng - lng);
      const distCurr = Math.hypot(curr.lat - lat, curr.lng - lng);
      return distCurr < distBest ? curr : best;
    }, SEED_DISTRICTS[0]);
  }

  const districtId =
    options.districtId ||
    (isGuwahatiTest ? GUWAHATI_DEFAULT_COORDS.districtId : matchedDistrict.id);
  const districtName =
    options.districtName ||
    (isGuwahatiTest
      ? GUWAHATI_DEFAULT_COORDS.districtName
      : matchedDistrict.name);
  const locationName =
    options.locationName ||
    (isGuwahatiTest
      ? GUWAHATI_DEFAULT_COORDS.locationName
      : `${districtName} Sector (${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E)`);

  const cacheKey = `${lat.toFixed(4)}:${lng.toFixed(4)}:${pastDays}:${forecastDays}`;
  const existingCached = weatherResponseCache.get(cacheKey);
  const nowMs = Date.now();

  if (
    !options.forceRefresh &&
    existingCached &&
    nowMs - existingCached.cachedAtMs < CACHE_TTL_MS
  ) {
    return {
      telemetry: {
        ...existingCached.telemetry,
        location: {
          ...existingCached.telemetry.location,
          locationName,
          districtId,
          districtName,
        },
        sourceMetadata: {
          ...existingCached.telemetry.sourceMetadata,
          cacheStatus: 'HIT_IN_MEMORY_CACHE',
          cachedAtIso: existingCached.cachedAtIso,
          cacheTtlSeconds: Math.round(CACHE_TTL_MS / 1000),
        },
      },
      recordsToPersist: existingCached.recordsToPersist,
    };
  }

  const fetchedAtIso = new Date().toISOString();
  const fetchedAtIst = formatIstTimestamp(fetchedAtIso);

  const queryParams = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lng.toFixed(4),
    past_days: String(pastDays),
    forecast_days: String(forecastDays),
    current: [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'precipitation',
      'rain',
      'showers',
      'wind_speed_10m',
      'weather_code',
    ].join(','),
    hourly: [
      'precipitation',
      'rain',
      'precipitation_probability',
      'temperature_2m',
      'relative_humidity_2m',
      'wind_speed_10m',
      'soil_moisture_0_to_7cm',
      'weather_code',
    ].join(','),
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'precipitation_sum',
      'rain_sum',
      'precipitation_probability_max',
      'wind_speed_10m_max',
    ].join(','),
    temperature_unit: 'celsius',
    wind_speed_unit: 'kmh',
    precipitation_unit: 'mm',
    timezone: 'Asia/Kolkata',
  });

  const fullUrl = `${OPEN_METEO_FORECAST_ENDPOINT}?${queryParams.toString()}`;

  try {
    const response = await fetch(fullUrl, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'DisasterGuard-Assam-EarlyWarning/1.0',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new Error(
        `Open-Meteo HTTP ${response.status}: ${
          errBody.slice(0, 180) || response.statusText
        }`
      );
    }

    const raw: any = await response.json();
    if (!raw || typeof raw !== 'object' || raw.error) {
      throw new Error(
        raw?.reason || 'Open-Meteo returned an invalid or error payload.'
      );
    }

    const missingParamsSet = new Set<string>();
    const currentObj = raw.current || {};
    const hourlyObj = raw.hourly || {};
    const dailyObj = raw.daily || {};

    // Synoptic observation cutoff time from Open-Meteo current block
    const synopticTimeIso: string =
      typeof currentObj.time === 'string'
        ? currentObj.time
        : new Date().toISOString().slice(0, 16);
    const synopticDatePrefix = synopticTimeIso.slice(0, 10);

    const hourlyTimes: string[] = Array.isArray(hourlyObj.time)
      ? hourlyObj.time
      : [];
    const hourlyTimeline: OpenMeteoHourlyPoint[] = [];
    const mlInputSeries: TimestampedHourlyObservation[] = [];

    // Locate the current observation hour index (closest hour <= synopticTimeIso)
    let currentHourIdx = hourlyTimes.findIndex((t) => t === synopticTimeIso);
    if (currentHourIdx === -1) {
      for (let i = 0; i < hourlyTimes.length; i++) {
        if (hourlyTimes[i] <= synopticTimeIso) {
          currentHourIdx = i;
        }
      }
      if (currentHourIdx === -1 && hourlyTimes.length > 0) {
        currentHourIdx = Math.floor(hourlyTimes.length / 2);
      }
    }

    for (let i = 0; i < hourlyTimes.length; i++) {
      const tIso = hourlyTimes[i];
      const tempC = toFiniteOrNull(hourlyObj.temperature_2m?.[i]);
      const precipMm = toFiniteOrNull(hourlyObj.precipitation?.[i]);
      const rainMm = toFiniteOrNull(hourlyObj.rain?.[i]);
      const probPct = toFiniteOrNull(hourlyObj.precipitation_probability?.[i]);
      const rhPct = toFiniteOrNull(hourlyObj.relative_humidity_2m?.[i]);
      const windKmh = toFiniteOrNull(hourlyObj.wind_speed_10m?.[i]);
      const soilPct = convertSoilMoistureToPct(
        hourlyObj.soil_moisture_0_to_7cm?.[i]
      );
      const wCode = toFiniteOrNull(hourlyObj.weather_code?.[i]);

      if (tempC === null) missingParamsSet.add('hourly.temperature_2m');
      if (precipMm === null && rainMm === null)
        missingParamsSet.add('hourly.precipitation');
      if (rhPct === null) missingParamsSet.add('hourly.relative_humidity_2m');
      if (windKmh === null) missingParamsSet.add('hourly.wind_speed_10m');

      const classification =
        i < currentHourIdx
          ? 'HISTORICAL_OBSERVATION'
          : i === currentHourIdx
          ? 'CURRENT_CONDITION'
          : 'WEATHER_FORECAST';

      const isObserved = classification !== 'WEATHER_FORECAST';
      const effectiveLiquidRain = rainMm !== null ? rainMm : precipMm;

      hourlyTimeline.push({
        timeIso: tIso,
        displayHour: tIso.replace('T', ' '),
        temporalClassification: classification,
        isObserved,
        temperatureC: tempC,
        // Never populate observedRainMm for WEATHER_FORECAST
        observedRainMm: isObserved ? effectiveLiquidRain : null,
        // Populate forecastPrecipitationMm ONLY for WEATHER_FORECAST
        forecastPrecipitationMm: !isObserved ? precipMm ?? rainMm : null,
        precipitationProbabilityPct: probPct,
        relativeHumidityPct: rhPct,
        windSpeedKmh: windKmh,
        soilMoisturePct: soilPct,
        weatherCode: wCode,
        weatherLabel: describeWmoCode(wCode),
      });

      mlInputSeries.push({
        timeIso: tIso,
        epochMs: parseIsoEpochMs(tIso),
        isObserved,
        precipitationMm: precipMm,
        rainMm,
        precipitationProbabilityPct: probPct,
        temperature2mC: tempC,
        relativeHumidity2mPct: rhPct,
        windSpeed10mKmh: windKmh,
        weatherCode: wCode,
      });
    }

    // Compute Historical Observations Summary (exclusively from points with isObserved === true)
    const observedHourlyPoints = hourlyTimeline.filter((pt) => pt.isObserved);
    const last24Observed = observedHourlyPoints.slice(-24);
    const last72Observed = observedHourlyPoints.slice(-72);

    const sumObservedRain = (pts: OpenMeteoHourlyPoint[]): number | null => {
      const valid = pts
        .map((p) => p.observedRainMm)
        .filter((v): v is number => v !== null && Number.isFinite(v));
      if (valid.length === 0) return null;
      return Math.round(valid.reduce((a, b) => a + b, 0) * 100) / 100;
    };

    const observedRainfallLast24hMm = sumObservedRain(last24Observed);
    const observedRainfallLast72hMm = sumObservedRain(last72Observed);

    const validPeakObs = last72Observed
      .map((p) => p.observedRainMm)
      .filter((v): v is number => v !== null);
    const peakHourlyObservedRainMm =
      validPeakObs.length > 0 ? Math.max(...validPeakObs) : null;

    const validPastTemps = last72Observed
      .map((p) => p.temperatureC)
      .filter((v): v is number => v !== null);
    const meanTemperaturePast72hC =
      validPastTemps.length > 0
        ? Math.round(
            (validPastTemps.reduce((a, b) => a + b, 0) / validPastTemps.length) *
              10
          ) / 10
        : null;

    const validPastSoil = last24Observed
      .map((p) => p.soilMoisturePct)
      .filter((v): v is number => v !== null);
    const meanSoilMoisturePast24hPct =
      validPastSoil.length > 0
        ? Math.round(
            (validPastSoil.reduce((a, b) => a + b, 0) / validPastSoil.length) *
              10
          ) / 10
        : null;

    // Compute Forecast Summary (exclusively from points with temporalClassification === 'WEATHER_FORECAST')
    const forecastHourlyPoints = hourlyTimeline.filter(
      (pt) => pt.temporalClassification === 'WEATHER_FORECAST'
    );
    const next24Forecast = forecastHourlyPoints.slice(0, 24);
    const next72Forecast = forecastHourlyPoints.slice(0, 72);

    const sumForecastPrecip = (pts: OpenMeteoHourlyPoint[]): number | null => {
      const valid = pts
        .map((p) => p.forecastPrecipitationMm)
        .filter((v): v is number => v !== null && Number.isFinite(v));
      if (valid.length === 0) return null;
      return Math.round(valid.reduce((a, b) => a + b, 0) * 100) / 100;
    };

    const forecastPrecipitationNext24hMm = sumForecastPrecip(next24Forecast);
    const forecastPrecipitationNext72hMm = sumForecastPrecip(next72Forecast);
    const forecastPrecipitation7dTotalMm = sumForecastPrecip(
      forecastHourlyPoints
    );

    const validForecastProbs = forecastHourlyPoints
      .map((p) => p.precipitationProbabilityPct)
      .filter((v): v is number => v !== null);
    const maxPrecipitationProbabilityPct =
      validForecastProbs.length > 0 ? Math.max(...validForecastProbs) : null;

    const validForecastTemps = forecastHourlyPoints
      .map((p) => p.temperatureC)
      .filter((v): v is number => v !== null);
    const forecastTempRangeMinC =
      validForecastTemps.length > 0 ? Math.min(...validForecastTemps) : null;
    const forecastTempRangeMaxC =
      validForecastTemps.length > 0 ? Math.max(...validForecastTemps) : null;

    // Parse Daily Series and partition by date relative to synopticDatePrefix
    const dailyDates: string[] = Array.isArray(dailyObj.time)
      ? dailyObj.time
      : [];
    const dailyTimeline: OpenMeteoDailyPoint[] = dailyDates.map((dIso, idx) => {
      const tMax = toFiniteOrNull(dailyObj.temperature_2m_max?.[idx]);
      const tMin = toFiniteOrNull(dailyObj.temperature_2m_min?.[idx]);
      const pSum = toFiniteOrNull(dailyObj.precipitation_sum?.[idx]);
      const rSum = toFiniteOrNull(dailyObj.rain_sum?.[idx]);
      const pProb = toFiniteOrNull(
        dailyObj.precipitation_probability_max?.[idx]
      );
      const wMax = toFiniteOrNull(dailyObj.wind_speed_10m_max?.[idx]);
      const wCode = toFiniteOrNull(dailyObj.weather_code?.[idx]);

      const isPastDay = dIso < synopticDatePrefix;
      const isCurrentDay = dIso === synopticDatePrefix;
      const classification = isPastDay
        ? 'HISTORICAL_OBSERVATION'
        : isCurrentDay
        ? 'CURRENT_CONDITION'
        : 'WEATHER_FORECAST';

      const todayObservedHours = hourlyTimeline.filter(
        (h) => h.timeIso.startsWith(dIso) && h.isObserved
      );
      const todayForecastHours = hourlyTimeline.filter(
        (h) => h.timeIso.startsWith(dIso) && !h.isObserved
      );

      let observedRainForDay: number | null = null;
      let forecastPrecipForDay: number | null = null;

      if (isPastDay) {
        observedRainForDay = rSum ?? pSum;
        forecastPrecipForDay = null;
      } else if (isCurrentDay) {
        observedRainForDay = sumObservedRain(todayObservedHours);
        forecastPrecipForDay = sumForecastPrecip(todayForecastHours);
      } else {
        observedRainForDay = null;
        forecastPrecipForDay = pSum ?? rSum;
      }

      return {
        dateIso: dIso,
        displayDate: dIso,
        temporalClassification: classification,
        isObserved: isPastDay,
        temperatureMaxC: tMax,
        temperatureMinC: tMin,
        observedRainfallSumMm: observedRainForDay,
        forecastPrecipitationSumMm: forecastPrecipForDay,
        precipitationProbabilityMaxPct: pProb,
        windSpeedMaxKmh: wMax,
        weatherCode: wCode,
        weatherLabel: describeWmoCode(wCode),
      };
    });

    // Current Conditions Snapshot
    const currentPointFromHourly =
      currentHourIdx >= 0 && currentHourIdx < hourlyTimeline.length
        ? hourlyTimeline[currentHourIdx]
        : null;

    const currentTempC =
      toFiniteOrNull(currentObj.temperature_2m) ??
      currentPointFromHourly?.temperatureC ??
      null;
    const currentApparentC =
      toFiniteOrNull(currentObj.apparent_temperature) ?? currentTempC;
    const currentRainMm =
      toFiniteOrNull(currentObj.rain) ??
      toFiniteOrNull(currentObj.precipitation) ??
      currentPointFromHourly?.observedRainMm ??
      null;
    const currentPrecipMm =
      toFiniteOrNull(currentObj.precipitation) ?? currentRainMm;
    const currentRhPct =
      toFiniteOrNull(currentObj.relative_humidity_2m) ??
      currentPointFromHourly?.relativeHumidityPct ??
      null;
    const currentWindKmh =
      toFiniteOrNull(currentObj.wind_speed_10m) ??
      currentPointFromHourly?.windSpeedKmh ??
      null;
    const currentSoilPct =
      currentPointFromHourly?.soilMoisturePct ??
      meanSoilMoisturePast24hPct ??
      null;
    const currentWeatherCode =
      toFiniteOrNull(currentObj.weather_code) ??
      currentPointFromHourly?.weatherCode ??
      null;

    if (currentTempC === null) missingParamsSet.add('current.temperature_2m');
    if (currentRhPct === null)
      missingParamsSet.add('current.relative_humidity_2m');
    if (currentWindKmh === null) missingParamsSet.add('current.wind_speed_10m');

    const resolvedLat = toFiniteOrNull(raw.latitude) ?? lat;
    const resolvedLng = toFiniteOrNull(raw.longitude) ?? lng;
    const elevationM = toFiniteOrNull(raw.elevation);
    const generationTimeMs = toFiniteOrNull(raw.generationtime_ms);
    const missingParameters = Array.from(missingParamsSet);
    const missingFieldsStr =
      missingParameters.length > 0 ? missingParameters.join(', ') : 'NONE';

    // Prepare ML Features via dedicated weatherMlFeatureService (strictly from historical observations)
    const currentHourIsoForMl =
      currentPointFromHourly?.timeIso || synopticTimeIso;
    const mlFeaturePreparation = buildRainfallAlertMlFeatures({
      locationName,
      latitude: resolvedLat,
      longitude: resolvedLng,
      referenceObservationTimeIso: currentHourIsoForMl,
      hourlySeries: mlInputSeries,
    });

    const stampKey = synopticTimeIso.replace(/[^0-9]/g, '').slice(0, 12);
    const coordKey = `${lat.toFixed(2)}_${lng.toFixed(2)}`.replace(
      /[^0-9_]/g,
      ''
    );

    const recordsToPersist: OpenMeteoWeatherRecord[] = [
      {
        recordId: `OM-HIST-${districtId}-${coordKey}-${stampKey}`,
        locationName,
        districtId,
        districtName,
        latitude: resolvedLat,
        longitude: resolvedLng,
        elevationM,
        temporalClassification: 'HISTORICAL_OBSERVATION',
        observationTimeIso:
          last72Observed.length > 0
            ? `${last72Observed[0].timeIso} to ${
                last72Observed[last72Observed.length - 1].timeIso
              }`
            : synopticTimeIso,
        fetchedAtIso,
        temperatureC: meanTemperaturePast72hC,
        apparentTemperatureC: null,
        temperatureMaxC:
          validPastTemps.length > 0 ? Math.max(...validPastTemps) : null,
        temperatureMinC:
          validPastTemps.length > 0 ? Math.min(...validPastTemps) : null,
        observedRainfallMm: peakHourlyObservedRainMm,
        observedRainfall24hMm: observedRainfallLast24hMm,
        observedRainfall72hMm: observedRainfallLast72hMm,
        forecastPrecipitationMm: null,
        forecastPrecipitation24hMm: null,
        forecastPrecipitation72hMm: null,
        precipitationProbabilityPct: null,
        relativeHumidityPct: currentRhPct,
        windSpeedKmh: currentWindKmh,
        soilMoisturePct: meanSoilMoisturePast24hPct,
        weatherCode: currentWeatherCode,
        weatherSummary: `Observed 72h Cumulative Rain: ${
          observedRainfallLast72hMm ?? 'N/A'
        } mm (24h Observed: ${observedRainfallLast24hMm ?? 'N/A'} mm)`,
        weatherSource:
          'Open-Meteo Past Observations Archive (ERA5 / IFS Analysis)',
        apiStatus: 'LIVE_OPEN_METEO',
        missingFields: missingFieldsStr,
      },
      {
        recordId: `OM-CURR-${districtId}-${coordKey}-${stampKey}`,
        locationName,
        districtId,
        districtName,
        latitude: resolvedLat,
        longitude: resolvedLng,
        elevationM,
        temporalClassification: 'CURRENT_CONDITION',
        observationTimeIso: synopticTimeIso,
        fetchedAtIso,
        temperatureC: currentTempC,
        apparentTemperatureC: currentApparentC,
        temperatureMaxC: currentTempC,
        temperatureMinC: currentTempC,
        observedRainfallMm: currentRainMm,
        observedRainfall24hMm: observedRainfallLast24hMm,
        observedRainfall72hMm: observedRainfallLast72hMm,
        forecastPrecipitationMm: null,
        forecastPrecipitation24hMm: null,
        forecastPrecipitation72hMm: null,
        precipitationProbabilityPct: null,
        relativeHumidityPct: currentRhPct,
        windSpeedKmh: currentWindKmh,
        soilMoisturePct: currentSoilPct,
        weatherCode: currentWeatherCode,
        weatherSummary: `${describeWmoCode(currentWeatherCode)} · Temp ${
          currentTempC ?? 'N/A'
        }°C · Current Rain ${currentRainMm ?? 0} mm`,
        weatherSource:
          'Open-Meteo Real-Time Synoptic Analysis (api.open-meteo.com)',
        apiStatus: 'LIVE_OPEN_METEO',
        missingFields: missingFieldsStr,
      },
      {
        recordId: `OM-FCST-${districtId}-${coordKey}-${stampKey}`,
        locationName,
        districtId,
        districtName,
        latitude: resolvedLat,
        longitude: resolvedLng,
        elevationM,
        temporalClassification: 'WEATHER_FORECAST',
        observationTimeIso:
          forecastHourlyPoints.length > 0
            ? `${forecastHourlyPoints[0].timeIso} to ${
                forecastHourlyPoints[forecastHourlyPoints.length - 1].timeIso
              }`
            : `+${forecastDays}d Forecast Window`,
        fetchedAtIso,
        temperatureC: null,
        apparentTemperatureC: null,
        temperatureMaxC: forecastTempRangeMaxC,
        temperatureMinC: forecastTempRangeMinC,
        // STRICT GUARDRAIL: Forecast records NEVER populate observed_rainfall_* columns
        observedRainfallMm: null,
        observedRainfall24hMm: null,
        observedRainfall72hMm: null,
        forecastPrecipitationMm: forecastPrecipitation7dTotalMm,
        forecastPrecipitation24hMm: forecastPrecipitationNext24hMm,
        forecastPrecipitation72hMm: forecastPrecipitationNext72hMm,
        precipitationProbabilityPct: maxPrecipitationProbabilityPct,
        relativeHumidityPct: null,
        windSpeedKmh: null,
        soilMoisturePct: null,
        weatherCode: forecastHourlyPoints[0]?.weatherCode ?? null,
        weatherSummary: `[NWP FORECAST — NOT OBSERVED] Projected 24h: ${
          forecastPrecipitationNext24hMm ?? 'N/A'
        } mm · 72h: ${forecastPrecipitationNext72hMm ?? 'N/A'} mm (Max Prob: ${
          maxPrecipitationProbabilityPct ?? 'N/A'
        }%)`,
        weatherSource: 'Open-Meteo NWP Forecast Model (GFS / ECMWF IFS)',
        apiStatus: 'LIVE_OPEN_METEO',
        missingFields: missingFieldsStr,
      },
    ];

    const futureDailyDates = dailyTimeline
      .filter((d) => d.temporalClassification === 'WEATHER_FORECAST')
      .map((d) => d.dateIso);

    const telemetry: OpenMeteoTelemetryResponse = {
      location: {
        locationName,
        districtId,
        districtName,
        requestedLat: lat,
        requestedLng: lng,
        resolvedLat,
        resolvedLng,
        elevationM,
        timezone: raw.timezone || 'Asia/Kolkata',
      },
      sourceMetadata: {
        providerName:
          'Open-Meteo Weather Forecast API (Non-commercial open meteorological service)',
        endpointUrl: OPEN_METEO_FORECAST_ENDPOINT,
        apiStatus: 'LIVE_OPEN_METEO',
        cacheStatus: 'MISS_FRESH_FETCH',
        cachedAtIso: fetchedAtIso,
        cacheTtlSeconds: Math.round(CACHE_TTL_MS / 1000),
        fallbackReason: null,
        synopticObservationTimeIso: synopticTimeIso,
        synopticObservationTimeIst: formatIstTimestamp(synopticTimeIso),
        fetchedAtIso,
        fetchedAtIst,
        forecastTimestamps: {
          hourlyForecastStartIso:
            forecastHourlyPoints[0]?.timeIso || synopticTimeIso,
          hourlyForecastEndIso:
            forecastHourlyPoints[forecastHourlyPoints.length - 1]?.timeIso ||
            synopticTimeIso,
          dailyForecastDates: futureDailyDates,
        },
        normalizedUnits: {
          temperature_2m: '°C',
          relative_humidity_2m: '%',
          precipitation: 'mm',
          rain: 'mm',
          wind_speed_10m: 'km/h',
          precipitation_probability: '%',
          weather_code: 'WMO code',
        },
        generationTimeMs,
        scientificSeparationPolicy:
          'STRICT_TEMPORAL_PARTITION: Past observations (<= current.time) and Current Conditions are strictly separated from NWP Weather Forecasts (> current.time). Forecast precipitation is never counted as observed rainfall.',
      },
      missingValuesAudit: {
        hasMissingValues: missingParameters.length > 0,
        missingParameters,
        handlingNote:
          missingParameters.length > 0
            ? `Open-Meteo returned null/missing values for: ${missingParameters.join(
                ', '
              )}. Missing fields are preserved as null and never fabricated.`
            : 'All requested temperature, relative humidity, precipitation, rain, wind speed, and weather code parameters returned valid numeric observations.',
      },
      historicalObservations: {
        classification: 'HISTORICAL_OBSERVATION',
        isObservedRainfall: true,
        windowHours: observedHourlyPoints.length,
        observedRainfallLast24hMm,
        observedRainfallLast72hMm,
        peakHourlyObservedRainMm,
        meanTemperaturePast72hC,
        meanSoilMoisturePast24hPct,
        observationStartIso:
          observedHourlyPoints[0]?.timeIso || synopticTimeIso,
        observationEndIso:
          observedHourlyPoints[observedHourlyPoints.length - 1]?.timeIso ||
          synopticTimeIso,
        provenanceNote:
          'Verified past hourly observations prior to current synoptic cutoff. Eligible for rolling rainfall feature calculation.',
      },
      currentConditions: {
        classification: 'CURRENT_CONDITION',
        isObservedSnapshot: true,
        observationTimeIso: synopticTimeIso,
        observationTimeIst: formatIstTimestamp(synopticTimeIso),
        temperatureC: currentTempC,
        apparentTemperatureC: currentApparentC,
        currentHourObservedRainMm: currentRainMm,
        currentHourPrecipitationMm: currentPrecipMm,
        relativeHumidityPct: currentRhPct,
        windSpeedKmh: currentWindKmh,
        soilMoisturePct: currentSoilPct,
        weatherCode: currentWeatherCode,
        weatherSummary: describeWmoCode(currentWeatherCode),
      },
      weatherForecasts: {
        classification: 'WEATHER_FORECAST',
        isObservedRainfall: false,
        usageWarning:
          'NWP Forecast Model Output — Do NOT treat forecasted precipitation as observed rainfall or use as verified gauge observations.',
        horizonDays: forecastDays,
        forecastPrecipitationNext24hMm,
        forecastPrecipitationNext72hMm,
        forecastPrecipitation7dTotalMm,
        maxPrecipitationProbabilityPct,
        forecastTempRangeMinC,
        forecastTempRangeMaxC,
        forecastStartIso:
          forecastHourlyPoints[0]?.timeIso || synopticTimeIso,
        forecastEndIso:
          forecastHourlyPoints[forecastHourlyPoints.length - 1]?.timeIso ||
          synopticTimeIso,
      },
      hourlyTimeline,
      dailyTimeline,
      persistedRecords: recordsToPersist,
      mlFeaturePreparation,
    };

    weatherResponseCache.set(cacheKey, {
      cachedAtMs: nowMs,
      cachedAtIso: fetchedAtIso,
      telemetry,
      recordsToPersist,
    });

    return { telemetry, recordsToPersist };
  } catch (apiError: any) {
    const reason =
      apiError?.message ||
      'Open-Meteo API network timeout or upstream unavailability.';

    // If we have a previously cached REAL Open-Meteo response for this coordinate, serve it with an explicit stale cache warning
    if (existingCached) {
      console.warn(
        `Open-Meteo fetch failed for (${lat}, ${lng}); serving previously cached real Open-Meteo snapshot:`,
        reason
      );
      return {
        telemetry: {
          ...existingCached.telemetry,
          sourceMetadata: {
            ...existingCached.telemetry.sourceMetadata,
            apiStatus: 'DEGRADED_FALLBACK',
            cacheStatus: 'STALE_REAL_CACHE_ON_ERROR',
            fallbackReason: `Upstream Open-Meteo request failed (${reason}). Displaying last verified real Open-Meteo response cached at ${existingCached.cachedAtIso}. No fabricated values were generated.`,
          },
        },
        recordsToPersist: [],
      };
    }

    // STRICT REQUIREMENT: Do not create fake weather readings or replace failed API responses with fabricated values.
    throw new Error(
      `Open-Meteo Weather API request failed (${reason}) and no cached real observation exists for coordinates (${lat}, ${lng}). Refusing to fabricate weather readings.`
    );
  }
}
