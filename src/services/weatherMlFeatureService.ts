/**
 * Weather Feature-Processing Service for Rainfall Alert ML Model
 *
 * SCIENTIFIC & ENGINEERING RULES:
 * 1. Never send raw Open-Meteo API fields directly to the ML model without verifying
 *    exact feature names, feature order, units, and scaler/preprocessing parameters.
 * 2. Compute rolling rainfall and meteorological features EXCLUSIVELY from properly
 *    timestamped, chronologically verified historical observations (timestamp <= synopticObservationTime).
 * 3. Never mix or substitute NWP weather forecast data into historical observed rolling features.
 * 4. Never fabricate or impute fake values when historical observations contain missing (null) hours.
 */

export interface TimestampedHourlyObservation {
  timeIso: string;
  epochMs: number;
  isObserved: boolean; // Must be true (timeIso <= current.time) to enter rolling observed calculations
  precipitationMm: number | null;
  rainMm: number | null;
  precipitationProbabilityPct: number | null;
  temperature2mC: number | null;
  relativeHumidity2mPct: number | null;
  windSpeed10mKmh: number | null;
  weatherCode: number | null;
}

export interface MlFeatureSpecificationItem {
  featureIndex: number;
  featureName: string;
  description: string;
  expectedUnit: 'mm' | 'mm/hr' | '°C' | '%' | 'km/h' | 'hours';
  computedValue: number | null;
  windowHours: number;
  validSamplesCount: number;
  missingSamplesCount: number;
  temporalOrigin: 'HISTORICAL_OBSERVED_ONLY';
}

export interface RainfallAlertMlFeaturePayload {
  location: {
    locationName: string;
    latitude: number;
    longitude: number;
  };
  referenceObservationTimeIso: string;
  computedAtIso: string;
  modelContractVerification: {
    rawApiFieldsBlocked: true;
    readyForDirectModelInference: boolean;
    schemaVerificationStatus:
      | 'VERIFIED_HISTORICAL_FEATURES_READY_FOR_SCALER'
      | 'INCOMPLETE_DUE_TO_MISSING_OBSERVATION_HOURS';
    contractNotice: string;
    requiredPreprocessingSteps: string[];
  };
  rollingObservedFeatures: {
    rolling_rain_3h_mm: number | null;
    rolling_rain_6h_mm: number | null;
    rolling_rain_12h_mm: number | null;
    rolling_rain_24h_mm: number | null;
    rolling_rain_72h_mm: number | null;
    max_hourly_rain_24h_mm_hr: number | null;
    wet_hours_count_24h: number | null;
    mean_temperature_24h_c: number | null;
    mean_relative_humidity_24h_pct: number | null;
    max_wind_speed_24h_kmh: number | null;
  };
  orderedFeatureSpecifications: MlFeatureSpecificationItem[];
  separateForecastHorizonSummary: {
    temporalOrigin: 'NWP_FORECAST_SEPARATE_FROM_OBSERVED';
    usageRestriction: 'DO_NOT_PASS_AS_OBSERVED_RAINFALL_FEATURES';
    forecast_precip_next_6h_mm: number | null;
    forecast_precip_next_24h_mm: number | null;
    forecast_precip_next_72h_mm: number | null;
    forecast_max_precip_prob_24h_pct: number | null;
  };
  dataIntegrityAudit: {
    totalHistoricalHoursEvaluated: number;
    chronologicalContinuityVerified: boolean;
    missingObservationHoursDetected: number;
  };
}

function computeRollingWindowSum(
  chronologicalObserved: TimestampedHourlyObservation[],
  windowHours: number,
  extractor: (item: TimestampedHourlyObservation) => number | null
): {
  sum: number | null;
  validCount: number;
  missingCount: number;
} {
  if (chronologicalObserved.length < windowHours) {
    return {
      sum: null,
      validCount: chronologicalObserved.length,
      missingCount: windowHours - chronologicalObserved.length,
    };
  }

  const slice = chronologicalObserved.slice(-windowHours);
  let sum = 0;
  let validCount = 0;
  let missingCount = 0;

  for (const pt of slice) {
    const val = extractor(pt);
    if (val === null || !Number.isFinite(val)) {
      missingCount++;
    } else {
      sum += val;
      validCount++;
    }
  }

  // If any hour in the required window is missing, we still report the partial sum ONLY if all hours are present,
  // or return null if > 0 hours are missing so we never fabricate zero rainfall for missing sensor hours.
  if (missingCount > 0 || validCount === 0) {
    return { sum: null, validCount, missingCount };
  }

  return {
    sum: Math.round(sum * 100) / 100,
    validCount,
    missingCount: 0,
  };
}

function computeRollingWindowMean(
  chronologicalObserved: TimestampedHourlyObservation[],
  windowHours: number,
  extractor: (item: TimestampedHourlyObservation) => number | null
): {
  mean: number | null;
  validCount: number;
  missingCount: number;
} {
  if (chronologicalObserved.length < windowHours) {
    return {
      mean: null,
      validCount: chronologicalObserved.length,
      missingCount: windowHours - chronologicalObserved.length,
    };
  }

  const slice = chronologicalObserved.slice(-windowHours);
  let sum = 0;
  let validCount = 0;
  let missingCount = 0;

  for (const pt of slice) {
    const val = extractor(pt);
    if (val === null || !Number.isFinite(val)) {
      missingCount++;
    } else {
      sum += val;
      validCount++;
    }
  }

  if (missingCount > 0 || validCount === 0) {
    return { mean: null, validCount, missingCount };
  }

  return {
    mean: Math.round((sum / validCount) * 100) / 100,
    validCount,
    missingCount: 0,
  };
}

function computeRollingWindowMax(
  chronologicalObserved: TimestampedHourlyObservation[],
  windowHours: number,
  extractor: (item: TimestampedHourlyObservation) => number | null
): {
  max: number | null;
  validCount: number;
  missingCount: number;
} {
  if (chronologicalObserved.length < windowHours) {
    return {
      max: null,
      validCount: chronologicalObserved.length,
      missingCount: windowHours - chronologicalObserved.length,
    };
  }

  const slice = chronologicalObserved.slice(-windowHours);
  let maxVal = -Infinity;
  let validCount = 0;
  let missingCount = 0;

  for (const pt of slice) {
    const val = extractor(pt);
    if (val === null || !Number.isFinite(val)) {
      missingCount++;
    } else {
      if (val > maxVal) maxVal = val;
      validCount++;
    }
  }

  if (missingCount > 0 || validCount === 0) {
    return { max: null, validCount, missingCount };
  }

  return {
    max: Math.round(maxVal * 100) / 100,
    validCount,
    missingCount: 0,
  };
}

/**
 * Builds verified ML feature representations from timestamped Open-Meteo series,
 * strictly separating historical observations from forecast data.
 */
export function buildRainfallAlertMlFeatures(params: {
  locationName: string;
  latitude: number;
  longitude: number;
  referenceObservationTimeIso: string;
  hourlySeries: TimestampedHourlyObservation[];
}): RainfallAlertMlFeaturePayload {
  const {
    locationName,
    latitude,
    longitude,
    referenceObservationTimeIso,
    hourlySeries,
  } = params;

  // 1. Partition strictly into Historical Observed (<= referenceObservationTimeIso) and Forecast (> referenceObservationTimeIso)
  const observedPoints = hourlySeries
    .filter((pt) => pt.isObserved && pt.timeIso <= referenceObservationTimeIso)
    .sort((a, b) => a.epochMs - b.epochMs);

  const forecastPoints = hourlySeries
    .filter((pt) => !pt.isObserved && pt.timeIso > referenceObservationTimeIso)
    .sort((a, b) => a.epochMs - b.epochMs);

  // Verify 1-hour (3,600,000 ms) chronological step continuity across the past 72 observed hours
  const last72Obs = observedPoints.slice(-72);
  let continuityOk = last72Obs.length >= 24;
  for (let i = 1; i < last72Obs.length; i++) {
    const diffHours =
      Math.abs(last72Obs[i].epochMs - last72Obs[i - 1].epochMs) / 3600000;
    if (Math.round(diffHours * 10) / 10 !== 1) {
      continuityOk = false;
      break;
    }
  }

  const getObservedLiquidRain = (pt: TimestampedHourlyObservation) =>
    pt.rainMm !== null ? pt.rainMm : pt.precipitationMm;

  // 2. Compute rolling rainfall & weather features strictly from historical observed points
  const rain3h = computeRollingWindowSum(observedPoints, 3, getObservedLiquidRain);
  const rain6h = computeRollingWindowSum(observedPoints, 6, getObservedLiquidRain);
  const rain12h = computeRollingWindowSum(observedPoints, 12, getObservedLiquidRain);
  const rain24h = computeRollingWindowSum(observedPoints, 24, getObservedLiquidRain);
  const rain72h = computeRollingWindowSum(observedPoints, 72, getObservedLiquidRain);
  const maxIntensity24h = computeRollingWindowMax(
    observedPoints,
    24,
    getObservedLiquidRain
  );

  // Count wet hours (>= 0.1 mm) in last 24 observed hours
  const last24Slice = observedPoints.slice(-24);
  const missingIn24h = last24Slice.filter(
    (p) => getObservedLiquidRain(p) === null
  ).length;
  const wetHours24h =
    last24Slice.length === 24 && missingIn24h === 0
      ? last24Slice.filter((p) => (getObservedLiquidRain(p) ?? 0) >= 0.1).length
      : null;

  const meanTemp24h = computeRollingWindowMean(
    observedPoints,
    24,
    (p) => p.temperature2mC
  );
  const meanRh24h = computeRollingWindowMean(
    observedPoints,
    24,
    (p) => p.relativeHumidity2mPct
  );
  const maxWind24h = computeRollingWindowMax(
    observedPoints,
    24,
    (p) => p.windSpeed10mKmh
  );

  const orderedFeatureSpecifications: MlFeatureSpecificationItem[] = [
    {
      featureIndex: 0,
      featureName: 'rolling_rain_3h_mm',
      description: '3-hour rolling cumulative observed rainfall',
      expectedUnit: 'mm',
      computedValue: rain3h.sum,
      windowHours: 3,
      validSamplesCount: rain3h.validCount,
      missingSamplesCount: rain3h.missingCount,
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY',
    },
    {
      featureIndex: 1,
      featureName: 'rolling_rain_6h_mm',
      description: '6-hour rolling cumulative observed rainfall',
      expectedUnit: 'mm',
      computedValue: rain6h.sum,
      windowHours: 6,
      validSamplesCount: rain6h.validCount,
      missingSamplesCount: rain6h.missingCount,
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY',
    },
    {
      featureIndex: 2,
      featureName: 'rolling_rain_12h_mm',
      description: '12-hour rolling cumulative observed rainfall',
      expectedUnit: 'mm',
      computedValue: rain12h.sum,
      windowHours: 12,
      validSamplesCount: rain12h.validCount,
      missingSamplesCount: rain12h.missingCount,
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY',
    },
    {
      featureIndex: 3,
      featureName: 'rolling_rain_24h_mm',
      description: '24-hour rolling cumulative observed rainfall',
      expectedUnit: 'mm',
      computedValue: rain24h.sum,
      windowHours: 24,
      validSamplesCount: rain24h.validCount,
      missingSamplesCount: rain24h.missingCount,
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY',
    },
    {
      featureIndex: 4,
      featureName: 'rolling_rain_72h_mm',
      description: '72-hour (3-day) antecedent cumulative observed rainfall',
      expectedUnit: 'mm',
      computedValue: rain72h.sum,
      windowHours: 72,
      validSamplesCount: rain72h.validCount,
      missingSamplesCount: rain72h.missingCount,
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY',
    },
    {
      featureIndex: 5,
      featureName: 'max_hourly_rain_24h_mm_hr',
      description: 'Peak 1-hour observed rainfall intensity over past 24 hours',
      expectedUnit: 'mm/hr',
      computedValue: maxIntensity24h.max,
      windowHours: 24,
      validSamplesCount: maxIntensity24h.validCount,
      missingSamplesCount: maxIntensity24h.missingCount,
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY',
    },
    {
      featureIndex: 6,
      featureName: 'wet_hours_count_24h',
      description: 'Count of observed hours with >= 0.1 mm rainfall in past 24 hours',
      expectedUnit: 'hours',
      computedValue: wetHours24h,
      windowHours: 24,
      validSamplesCount: last24Slice.length - missingIn24h,
      missingSamplesCount: missingIn24h,
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY',
    },
    {
      featureIndex: 7,
      featureName: 'mean_temperature_24h_c',
      description: '24-hour rolling mean air temperature at 2m',
      expectedUnit: '°C',
      computedValue: meanTemp24h.mean,
      windowHours: 24,
      validSamplesCount: meanTemp24h.validCount,
      missingSamplesCount: meanTemp24h.missingCount,
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY',
    },
    {
      featureIndex: 8,
      featureName: 'mean_relative_humidity_24h_pct',
      description: '24-hour rolling mean relative humidity at 2m',
      expectedUnit: '%',
      computedValue: meanRh24h.mean,
      windowHours: 24,
      validSamplesCount: meanRh24h.validCount,
      missingSamplesCount: meanRh24h.missingCount,
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY',
    },
    {
      featureIndex: 9,
      featureName: 'max_wind_speed_24h_kmh',
      description: '24-hour maximum wind speed at 10m above ground',
      expectedUnit: 'km/h',
      computedValue: maxWind24h.max,
      windowHours: 24,
      validSamplesCount: maxWind24h.validCount,
      missingSamplesCount: maxWind24h.missingCount,
      temporalOrigin: 'HISTORICAL_OBSERVED_ONLY',
    },
  ];

  // 3. Compute Separate Forecast Horizon Summary (NEVER mixed with observed features)
  const sumForecastSlice = (slice: TimestampedHourlyObservation[]): number | null => {
    if (slice.length === 0) return null;
    let s = 0;
    for (const pt of slice) {
      if (pt.precipitationMm === null) return null;
      s += pt.precipitationMm;
    }
    return Math.round(s * 100) / 100;
  };

  const fcst6h = sumForecastSlice(forecastPoints.slice(0, 6));
  const fcst24h = sumForecastSlice(forecastPoints.slice(0, 24));
  const fcst72h = sumForecastSlice(forecastPoints.slice(0, 72));
  const fcstProbs24h = forecastPoints
    .slice(0, 24)
    .map((p) => p.precipitationProbabilityPct)
    .filter((v): v is number => v !== null && Number.isFinite(v));
  const fcstMaxProb24h =
    fcstProbs24h.length > 0 ? Math.max(...fcstProbs24h) : null;

  const totalMissingObsHours = orderedFeatureSpecifications.reduce(
    (acc, f) => Math.max(acc, f.missingSamplesCount),
    0
  );
  const allComplete =
    continuityOk &&
    orderedFeatureSpecifications.every((f) => f.computedValue !== null);

  return {
    location: {
      locationName,
      latitude,
      longitude,
    },
    referenceObservationTimeIso,
    computedAtIso: new Date().toISOString(),
    modelContractVerification: {
      rawApiFieldsBlocked: true,
      readyForDirectModelInference: false, // Requires verifying exact trained Scikit-learn feature order & scaler artifact
      schemaVerificationStatus: allComplete
        ? 'VERIFIED_HISTORICAL_FEATURES_READY_FOR_SCALER'
        : 'INCOMPLETE_DUE_TO_MISSING_OBSERVATION_HOURS',
      contractNotice:
        'Raw Open-Meteo API fields are blocked from direct model ingestion. Rolling rainfall features are calculated strictly from chronologically verified historical observations (<= current.time). Before invoking the external rainfall alert ML model, verify exact training-time feature names, column ordering, unit scaling, and StandardScaler/imputer artifacts.',
      requiredPreprocessingSteps: [
        '1. Verify exact feature column order against trained Scikit-learn model feature_names_in_ attribute.',
        '2. Confirm unit consistency: precipitation in mm, temperature in °C, relative humidity in %, wind speed in km/h.',
        '3. Ensure zero forecast leakage: only historical observed timestamps (<= synoptic observation cutoff) enter rolling rainfall windows.',
        '4. Apply training-time StandardScaler / RobustScaler transformation prior to model.predict_proba().',
      ],
    },
    rollingObservedFeatures: {
      rolling_rain_3h_mm: rain3h.sum,
      rolling_rain_6h_mm: rain6h.sum,
      rolling_rain_12h_mm: rain12h.sum,
      rolling_rain_24h_mm: rain24h.sum,
      rolling_rain_72h_mm: rain72h.sum,
      max_hourly_rain_24h_mm_hr: maxIntensity24h.max,
      wet_hours_count_24h: wetHours24h,
      mean_temperature_24h_c: meanTemp24h.mean,
      mean_relative_humidity_24h_pct: meanRh24h.mean,
      max_wind_speed_24h_kmh: maxWind24h.max,
    },
    orderedFeatureSpecifications,
    separateForecastHorizonSummary: {
      temporalOrigin: 'NWP_FORECAST_SEPARATE_FROM_OBSERVED',
      usageRestriction: 'DO_NOT_PASS_AS_OBSERVED_RAINFALL_FEATURES',
      forecast_precip_next_6h_mm: fcst6h,
      forecast_precip_next_24h_mm: fcst24h,
      forecast_precip_next_72h_mm: fcst72h,
      forecast_max_precip_prob_24h_pct: fcstMaxProb24h,
    },
    dataIntegrityAudit: {
      totalHistoricalHoursEvaluated: observedPoints.length,
      chronologicalContinuityVerified: continuityOk,
      missingObservationHoursDetected: totalMissingObsHours,
    },
  };
}
