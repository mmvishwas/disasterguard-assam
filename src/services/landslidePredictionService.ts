import {
  DistrictRecord,
  LandslidePredictionInput,
  LandUseCategory,
  PredictionSimulationResult,
  VillageRecord,
} from '../types/disaster.ts';
import { submitLandslidePrediction } from './apiClient.ts';
import { runLandslidePredictionHeuristic } from './predictionEngine.ts';

interface VillageLandslideBaseline {
  rainfallIntensityMmHr: number;
  antecedentRainfall72hMm: number;
  soilMoisturePct: number;
  elevationM: number;
  slopeAngleDeg: number;
  landUseCategory: LandUseCategory;
  historicalSlideCount: number;
  historicalSlideSummary: string;
}

const VILLAGE_LANDSLIDE_BASELINES: Record<string, VillageLandslideBaseline> = {
  'VIL-DIM-01': {
    rainfallIntensityMmHr: 42.5,
    antecedentRainfall72hMm: 468.5,
    soilMoisturePct: 91.8,
    elevationM: 710.0,
    slopeAngleDeg: 38.5,
    landUseCategory: 'ROAD_RAIL_CUT_SLOPE',
    historicalSlideCount: 4,
    historicalSlideSummary:
      '4 translational shale debris slides recorded along NH-27 Jatinga ridge cut (2022, 2024, 2026).',
  },
  'VIL-DIM-02': {
    rainfallIntensityMmHr: 36.0,
    antecedentRainfall72hMm: 452.0,
    soilMoisturePct: 89.4,
    elevationM: 680.0,
    slopeAngleDeg: 35.2,
    landUseCategory: 'URBAN_HILL_SETTLEMENT',
    historicalSlideCount: 3,
    historicalSlideSummary:
      '3 escarpment toe slumps near Haflong eastern residential ridge following >400mm 72h rain.',
  },
  'VIL-KAM-01': {
    rainfallIntensityMmHr: 38.0,
    antecedentRainfall72hMm: 294.0,
    soilMoisturePct: 88.0,
    elevationM: 118.0,
    slopeAngleDeg: 31.4,
    landUseCategory: 'URBAN_HILL_SETTLEMENT',
    historicalSlideCount: 3,
    historicalSlideSummary:
      '3 urban cut-slope failures in residual lateritic clay across Kharguli & Noonmati hill wards.',
  },
  'VIL-CAC-01': {
    rainfallIntensityMmHr: 26.0,
    antecedentRainfall72hMm: 348.0,
    soilMoisturePct: 84.5,
    elevationM: 64.0,
    slopeAngleDeg: 18.5,
    landUseCategory: 'TEA_PLANTATION_TERRACE',
    historicalSlideCount: 1,
    historicalSlideSummary:
      '1 localized bank-terrace rotational slump recorded during June 2022 Barak valley deluge.',
  },
  'VIL-LAK-01': {
    rainfallIntensityMmHr: 24.0,
    antecedentRainfall72hMm: 332.0,
    soilMoisturePct: 82.0,
    elevationM: 96.4,
    slopeAngleDeg: 14.2,
    landUseCategory: 'TEA_PLANTATION_TERRACE',
    historicalSlideCount: 1,
    historicalSlideSummary:
      '1 minor piedmont terrace erosion event near Arunachal foothill boundary.',
  },
  'VIL-DHE-01': {
    rainfallIntensityMmHr: 22.0,
    antecedentRainfall72hMm: 379.4,
    soilMoisturePct: 85.0,
    elevationM: 101.2,
    slopeAngleDeg: 9.5,
    landUseCategory: 'SHIFTING_JHUM_CULTIVATION',
    historicalSlideCount: 1,
    historicalSlideSummary:
      'Upper Jiadhal foothill catchment sheet erosion and debris wash.',
  },
  'VIL-GOL-01': {
    rainfallIntensityMmHr: 19.5,
    antecedentRainfall72hMm: 262.0,
    soilMoisturePct: 79.0,
    elevationM: 75.5,
    slopeAngleDeg: 11.0,
    landUseCategory: 'DENSE_RESERVE_FOREST',
    historicalSlideCount: 0,
    historicalSlideSummary:
      'Forested Kaziranga-Karbi foothill buffer; high natural root cohesion.',
  },
  'VIL-MAJ-01': {
    rainfallIntensityMmHr: 21.0,
    antecedentRainfall72hMm: 412.0,
    soilMoisturePct: 92.0,
    elevationM: 84.5,
    slopeAngleDeg: 2.5,
    landUseCategory: 'TEA_PLANTATION_TERRACE',
    historicalSlideCount: 0,
    historicalSlideSummary:
      'Flat alluvial river island terrain; primary hazard is flood/bank scour rather than hill slide.',
  },
};

export const LAND_USE_OPTIONS: { id: LandUseCategory; label: string }[] = [
  {
    id: 'ROAD_RAIL_CUT_SLOPE',
    label: 'Highway / Rail Cut-Slope & Embankment (High Disturbance)',
  },
  {
    id: 'URBAN_HILL_SETTLEMENT',
    label: 'High-Density Urban Hill Settlement (Guwahati / Haflong)',
  },
  {
    id: 'SHIFTING_JHUM_CULTIVATION',
    label: 'Shifting Jhum / Degraded Hill Clearing',
  },
  {
    id: 'TEA_PLANTATION_TERRACE',
    label: 'Terraced Tea / Agro-Forestry Slope',
  },
  {
    id: 'DENSE_RESERVE_FOREST',
    label: 'Dense Reserve Forest Canopy (High Root Cohesion)',
  },
];

export function getVillageLandslideBaseline(
  village: VillageRecord,
  districts: DistrictRecord[]
): LandslidePredictionInput {
  const dist = districts.find(
    (d) => d.id === village.districtId || d.name === village.districtName
  );
  const preset = VILLAGE_LANDSLIDE_BASELINES[village.id];

  if (preset) {
    return {
      districtName: village.districtName,
      villageName: village.name,
      rainfallIntensityMmHr: preset.rainfallIntensityMmHr,
      antecedentRainfall72hMm: preset.antecedentRainfall72hMm,
      soilMoisturePct: preset.soilMoisturePct,
      elevationM: preset.elevationM,
      slopeAngleDeg: preset.slopeAngleDeg,
      landUseCategory: preset.landUseCategory,
      historicalSlideCount: preset.historicalSlideCount,
      historicalSlideSummary: preset.historicalSlideSummary,
      lat: village.lat,
      lng: village.lng,
    };
  }

  return {
    districtName: village.districtName,
    villageName: village.name,
    rainfallIntensityMmHr: village.landslideRisk === 'CRITICAL' ? 40.0 : 22.0,
    antecedentRainfall72hMm: dist ? Math.round(dist.currentRainfallMm * 2.4) : 310.0,
    soilMoisturePct: village.landslideRisk === 'CRITICAL' ? 91.0 : 80.0,
    elevationM: village.elevationM,
    slopeAngleDeg: village.slopeDeg,
    landUseCategory:
      village.slopeDeg >= 30
        ? 'ROAD_RAIL_CUT_SLOPE'
        : village.slopeDeg >= 18
        ? 'URBAN_HILL_SETTLEMENT'
        : 'TEA_PLANTATION_TERRACE',
    historicalSlideCount: village.slopeDeg >= 28 ? 3 : 0,
    historicalSlideSummary:
      village.slopeDeg >= 28
        ? 'Recurring monsoon cut-slope instability recorded in district DDMA logs.'
        : 'Low historical slope failure frequency in this sector.',
    lat: village.lat,
    lng: village.lng,
  };
}

export function applyLandslideScenarioModifier(
  current: LandslidePredictionInput,
  scenario: 'CLOUDBURST_CUT_SLOPE' | 'MODERATE_HILL_RAIN' | 'DRY_STABLE_SLOPE'
): LandslidePredictionInput {
  if (scenario === 'CLOUDBURST_CUT_SLOPE') {
    return {
      ...current,
      rainfallIntensityMmHr: 48.0,
      antecedentRainfall72hMm: 485.0,
      soilMoisturePct: 95.0,
      slopeAngleDeg: Math.max(current.slopeAngleDeg, 36.5),
      landUseCategory: 'ROAD_RAIL_CUT_SLOPE',
      historicalSlideCount: Math.max(current.historicalSlideCount ?? 2, 4),
    };
  }
  if (scenario === 'MODERATE_HILL_RAIN') {
    return {
      ...current,
      rainfallIntensityMmHr: 24.0,
      antecedentRainfall72hMm: 240.0,
      soilMoisturePct: 76.0,
      landUseCategory: 'TEA_PLANTATION_TERRACE',
    };
  }
  return {
    ...current,
    rainfallIntensityMmHr: 8.0,
    antecedentRainfall72hMm: 65.0,
    soilMoisturePct: 46.0,
    landUseCategory: 'DENSE_RESERVE_FOREST',
  };
}

export async function executeSimulatedLandslidePrediction(
  input: LandslidePredictionInput,
  token?: string | null
): Promise<PredictionSimulationResult> {
  try {
    return await submitLandslidePrediction(input, token);
  } catch (err) {
    console.warn('Backend API unreachable, using local simulated landslide heuristic:', err);
    return runLandslidePredictionHeuristic(input);
  }
}

export function buildFastApiLandslideRequestPayload(input: LandslidePredictionInput) {
  return {
    model_target: 'assam_landslide_gbm_susceptibility_v1',
    geographical_location: {
      state: 'Assam',
      district_name: input.districtName,
      village_or_sector: input.villageName,
      latitude: input.lat ?? 25.1643,
      longitude: input.lng ?? 93.0169,
    },
    features: {
      rainfall_intensity_mm_hr: input.rainfallIntensityMmHr,
      cumulative_rainfall_72h_mm: input.antecedentRainfall72hMm,
      soil_moisture_pct: input.soilMoisturePct,
      elevation_m: input.elevationM ?? 680.0,
      slope_angle_deg: input.slopeAngleDeg,
      land_use_category: input.landUseCategory ?? 'ROAD_RAIL_CUT_SLOPE',
      historical_landslide_count: input.historicalSlideCount ?? 3,
    },
    feature_vector_order: [
      'rainfall_intensity_mm_hr',
      'cumulative_rainfall_72h_mm',
      'soil_moisture_pct',
      'elevation_m',
      'slope_angle_deg',
      'land_use_category',
      'historical_landslide_count',
    ],
  };
}
