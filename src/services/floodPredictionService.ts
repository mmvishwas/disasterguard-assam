import {
  DistrictRecord,
  FloodPredictionInput,
  PredictionSimulationResult,
  VillageRecord,
} from '../types/disaster.ts';
import { submitFloodPrediction } from './apiClient.ts';
import { runFloodPredictionHeuristic } from './predictionEngine.ts';

export interface VillageFloodBaselineProfile {
  villageId: string;
  villageName: string;
  districtId: string;
  districtName: string;
  rainfall24hMm: number;
  rainfall3dMm: number;
  rainfall7dMm: number;
  soilMoisturePct: number;
  elevationM: number;
  distanceFromRiverKm: number;
  populationDensityPerSqKm: number;
  riverLevelM: number;
  dangerLevelM: number;
}

/**
 * Separate Simulated Flood Prediction Data & Preset Service.
 * Provides realistic Assam village hydrological profiles, stress-test scenarios,
 * and the external Python FastAPI Scikit-learn payload builder.
 */
const VILLAGE_FLOOD_BASELINES: Record<
  string,
  {
    rainfall24hMm: number;
    rainfall3dMm: number;
    rainfall7dMm: number;
    soilMoisturePct: number;
    populationDensityPerSqKm: number;
  }
> = {
  'VIL-MAJ-01': {
    rainfall24hMm: 168.4,
    rainfall3dMm: 412.0,
    rainfall7dMm: 695.0,
    soilMoisturePct: 94.2,
    populationDensityPerSqKm: 920,
  },
  'VIL-MAJ-02': {
    rainfall24hMm: 164.0,
    rainfall3dMm: 404.5,
    rainfall7dMm: 678.0,
    soilMoisturePct: 93.5,
    populationDensityPerSqKm: 840,
  },
  'VIL-DHE-01': {
    rainfall24hMm: 154.0,
    rainfall3dMm: 379.4,
    rainfall7dMm: 642.0,
    soilMoisturePct: 90.5,
    populationDensityPerSqKm: 780,
  },
  'VIL-LAK-01': {
    rainfall24hMm: 138.6,
    rainfall3dMm: 332.0,
    rainfall7dMm: 564.0,
    soilMoisturePct: 86.5,
    populationDensityPerSqKm: 740,
  },
  'VIL-BAR-01': {
    rainfall24hMm: 131.8,
    rainfall3dMm: 318.0,
    rainfall7dMm: 538.0,
    soilMoisturePct: 89.0,
    populationDensityPerSqKm: 1120,
  },
  'VIL-CAC-01': {
    rainfall24hMm: 144.0,
    rainfall3dMm: 348.0,
    rainfall7dMm: 590.0,
    soilMoisturePct: 87.2,
    populationDensityPerSqKm: 1050,
  },
  'VIL-KAM-01': {
    rainfall24hMm: 119.2,
    rainfall3dMm: 294.0,
    rainfall7dMm: 486.0,
    soilMoisturePct: 84.0,
    populationDensityPerSqKm: 1680,
  },
  'VIL-GOL-01': {
    rainfall24hMm: 108.4,
    rainfall3dMm: 262.0,
    rainfall7dMm: 445.0,
    soilMoisturePct: 81.5,
    populationDensityPerSqKm: 520,
  },
  'VIL-DIM-01': {
    rainfall24hMm: 92.0,
    rainfall3dMm: 224.0,
    rainfall7dMm: 380.0,
    soilMoisturePct: 78.0,
    populationDensityPerSqKm: 290,
  },
  'VIL-DIM-02': {
    rainfall24hMm: 88.5,
    rainfall3dMm: 210.0,
    rainfall7dMm: 365.0,
    soilMoisturePct: 76.5,
    populationDensityPerSqKm: 340,
  },
};

export function getVillageFloodBaseline(
  village: VillageRecord,
  districts: DistrictRecord[]
): FloodPredictionInput {
  const dist = districts.find(
    (d) => d.id === village.districtId || d.name === village.districtName
  );
  const preset = VILLAGE_FLOOD_BASELINES[village.id];

  const rain24 = preset ? preset.rainfall24hMm : dist ? dist.currentRainfallMm : 125.0;
  const rain3d = preset ? preset.rainfall3dMm : Math.round(rain24 * 2.4 * 10) / 10;
  const rain7d = preset ? preset.rainfall7dMm : Math.round(rain24 * 4.1 * 10) / 10;
  const soil = preset
    ? preset.soilMoisturePct
    : village.floodRisk === 'CRITICAL'
    ? 93.0
    : village.floodRisk === 'HIGH'
    ? 86.0
    : 74.0;
  const popDensity = preset
    ? preset.populationDensityPerSqKm
    : Math.max(250, Math.round(village.population / 5.5));

  return {
    districtName: village.districtName,
    villageName: village.name,
    rainfall24hMm: rain24,
    cumulativeRainfall72hMm: rain3d,
    rainfall7dMm: rain7d,
    soilSaturationPct: soil,
    elevationM: village.elevationM,
    distanceToEmbankmentKm: village.distanceToRiverKm,
    populationDensityPerSqKm: popDensity,
    riverLevelM: dist ? dist.riverLevelM : 85.8,
    dangerLevelM: dist ? dist.dangerLevelM : 85.5,
  };
}

export function applyWeatherScenarioModifier(
  currentInput: FloodPredictionInput,
  scenario: 'EXTREME_SURGE' | 'MODERATE_MONSOON' | 'DRY_RECESSION'
): FloodPredictionInput {
  if (scenario === 'EXTREME_SURGE') {
    return {
      ...currentInput,
      rainfall24hMm: 196.0,
      cumulativeRainfall72hMm: 468.0,
      rainfall7dMm: 790.0,
      soilSaturationPct: 96.5,
    };
  }
  if (scenario === 'MODERATE_MONSOON') {
    return {
      ...currentInput,
      rainfall24hMm: 94.0,
      cumulativeRainfall72hMm: 235.0,
      rainfall7dMm: 410.0,
      soilSaturationPct: 76.0,
    };
  }
  return {
    ...currentInput,
    rainfall24hMm: 28.0,
    cumulativeRainfall72hMm: 74.0,
    rainfall7dMm: 155.0,
    soilSaturationPct: 48.0,
  };
}

/**
 * Executes flood risk prediction via the backend simulated service, with local
 * heuristic fallback so the simulation always returns complete feature summaries.
 */
export async function executeSimulatedFloodPrediction(
  input: FloodPredictionInput,
  token?: string | null
): Promise<PredictionSimulationResult> {
  try {
    return await submitFloodPrediction(input, token);
  } catch (err) {
    console.warn('Backend API unreachable, using local simulated heuristic service:', err);
    return runFloodPredictionHeuristic(input);
  }
}

/**
 * Formats the exact JSON request payload expected by an external Python FastAPI
 * Scikit-learn flood prediction microservice (`POST /api/v1/predict/flood`).
 */
export function buildFastApiFloodRequestPayload(input: FloodPredictionInput) {
  return {
    model_target: 'assam_flood_rf_classifier_v1',
    location: {
      state: 'Assam',
      district_name: input.districtName,
      village_name: input.villageName,
    },
    features: {
      rainfall_24h_mm: input.rainfall24hMm,
      rainfall_3d_mm: input.cumulativeRainfall72hMm,
      rainfall_7d_mm: input.rainfall7dMm ?? Math.round(input.cumulativeRainfall72hMm * 1.65),
      soil_moisture_pct: input.soilSaturationPct,
      elevation_m: input.elevationM,
      distance_from_river_km: input.distanceToEmbankmentKm,
      population_density_sq_km: input.populationDensityPerSqKm ?? 680,
    },
    feature_vector_order: [
      'rainfall_24h_mm',
      'rainfall_3d_mm',
      'rainfall_7d_mm',
      'soil_moisture_pct',
      'elevation_m',
      'distance_from_river_km',
      'population_density_sq_km',
    ],
  };
}
