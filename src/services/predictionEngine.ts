import {
  FloodPredictionInput,
  FloodInputFeatureSummaryItem,
  LandslidePredictionInput,
  PredictionSimulationResult,
  RiskLevel,
  FeatureContribution,
} from '../types/disaster.ts';

// This module is shared by the Express server and the Vite browser bundle.
// Node exposes process.env, while the browser must use Vite's import.meta.env.
const externalMlServiceUrl =
  typeof process !== 'undefined'
    ? process.env.EXTERNAL_ML_SERVICE_URL || ''
    : import.meta.env.VITE_EXTERNAL_ML_SERVICE_URL || '';

/**
 * Modular interface for future external Python FastAPI (Scikit-learn) service.
 * When EXTERNAL_ML_SERVICE_URL is configured and reachable, requests can be
 * routed to the external FastAPI server (`/api/v1/predict/flood` & `/api/v1/predict/landslide`).
 * Until verified, this engine runs a transparent hydrological/geotechnical
 * heuristic surrogate and labels all outputs as DEMO_HEURISTIC_SURROGATE_V1.
 */
export const EXTERNAL_ML_CONFIG = {
  endpointUrl: externalMlServiceUrl,
  isConfigured: Boolean(externalMlServiceUrl),
  expectedFloodRoute: '/api/v1/predict/flood',
  expectedLandslideRoute: '/api/v1/predict/landslide',
};

/**
 * Checks connectivity to the external Python FastAPI ML microservice.
 */
export async function checkFastApiHealth(): Promise<boolean> {
  const serviceUrl = EXTERNAL_ML_CONFIG.endpointUrl;
  if (!serviceUrl) return false;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`${serviceUrl}/health`, { signal: controller.signal });
    clearTimeout(timeoutId);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Executes flood prediction.
 * Routes to the live Python FastAPI ML microservice if configured and reachable.
 * Gracefully falls back to the transparent hydrological heuristic surrogate if offline.
 */
export async function executeFloodPrediction(
  input: FloodPredictionInput
): Promise<PredictionSimulationResult> {
  const serviceUrl = EXTERNAL_ML_CONFIG.endpointUrl;
  if (serviceUrl) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${serviceUrl}${EXTERNAL_ML_CONFIG.expectedFloodRoute}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const mlResult = await res.json();
        return mlResult as PredictionSimulationResult;
      }
    } catch (err: any) {
      console.warn('FastAPI ML flood prediction failed/offline. Using calibrated heuristic:', err?.message);
    }
  }
  return runFloodPredictionHeuristic(input);
}

/**
 * Executes landslide susceptibility prediction.
 * Routes to the live Python FastAPI ML microservice if configured and reachable.
 * Gracefully falls back to the geotechnical heuristic surrogate if offline.
 */
export async function executeLandslidePrediction(
  input: LandslidePredictionInput
): Promise<PredictionSimulationResult> {
  const serviceUrl = EXTERNAL_ML_CONFIG.endpointUrl;
  if (serviceUrl) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${serviceUrl}${EXTERNAL_ML_CONFIG.expectedLandslideRoute}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (res.ok) {
        const mlResult = await res.json();
        return mlResult as PredictionSimulationResult;
      }
    } catch (err: any) {
      console.warn('FastAPI ML landslide prediction failed/offline. Using calibrated heuristic:', err?.message);
    }
  }
  return runLandslidePredictionHeuristic(input);
}

function classifyRisk(score: number): RiskLevel {
  if (score >= 85) return 'CRITICAL';
  if (score >= 68) return 'HIGH';
  if (score >= 42) return 'MODERATE';
  return 'LOW';
}

export function runFloodPredictionHeuristic(
  input: FloodPredictionInput
): PredictionSimulationResult {
  const rain24 = Number(input.rainfall24hMm) || 0;
  const rain3d = Number(input.cumulativeRainfall72hMm) || 0;
  const rain7d =
    input.rainfall7dMm !== undefined
      ? Number(input.rainfall7dMm)
      : Math.round(rain3d * 1.65);
  const soilMoisture = Number(input.soilSaturationPct) || 0;
  const elevationM = Number(input.elevationM) || 0;
  const distRiverKm = Number(input.distanceToEmbankmentKm) || 0;
  const popDensity =
    input.populationDensityPerSqKm !== undefined
      ? Number(input.populationDensityPerSqKm)
      : 680;

  // Weighted heuristic scoring across the 7 core environmental & exposure features
  // 1. Rainfall last 24h (0–24 pts)
  const rain24Comp = Math.min(24, (rain24 / 190) * 24);
  // 2. Rainfall last 3 days (0–20 pts)
  const rain3dComp = Math.min(20, (rain3d / 440) * 20);
  // 3. Rainfall last 7 days (0–14 pts)
  const rain7dComp = Math.min(14, (rain7d / 780) * 14);
  // 4. Soil moisture % (0–14 pts)
  const soilComp = Math.min(14, Math.max(0, ((soilMoisture - 35) / 65) * 14));
  // 5. Low floodplain elevation factor (0–10 pts)
  const elevComp =
    elevationM <= 45
      ? 10
      : elevationM <= 95
      ? 8.5
      : elevationM <= 150
      ? 5
      : Math.max(1, 10 - (elevationM - 150) / 60);
  // 6. Proximity to river channel (0–11 pts)
  const distComp = Math.min(11, Math.max(0, ((4.0 - distRiverKm) / 4.0) * 11));
  // 7. Population density exposure factor (0–7 pts)
  const densityComp = Math.min(7, (popDensity / 1400) * 7);

  const rawScore =
    rain24Comp +
    rain3dComp +
    rain7dComp +
    soilComp +
    elevComp +
    distComp +
    densityComp;

  const riskScore = Math.max(6, Math.min(98, Math.round(rawScore)));
  const riskCategory = classifyRisk(riskScore);

  const inputFeatureSummary: FloodInputFeatureSummaryItem[] = [
    {
      key: 'rainfall_24h_mm',
      label: 'Rainfall (Last 24 Hours)',
      rawValue: rain24,
      unit: 'mm',
      formattedValue: `${rain24.toFixed(1)} mm`,
      statusNote:
        rain24 >= 140
          ? 'Extreme 24h cloudburst / heavy monsoon surge'
          : rain24 >= 85
          ? 'Heavy daily rainfall accumulation'
          : 'Moderate / normal daily rainfall',
    },
    {
      key: 'rainfall_3d_mm',
      label: 'Rainfall (Last 3 Days)',
      rawValue: rain3d,
      unit: 'mm',
      formattedValue: `${rain3d.toFixed(1)} mm`,
      statusNote:
        rain3d >= 350
          ? 'Severe 72h tributary runoff buildup'
          : rain3d >= 200
          ? 'Elevated 3-day catchment inflow'
          : 'Within channel drainage capacity',
    },
    {
      key: 'rainfall_7d_mm',
      label: 'Rainfall (Last 7 Days)',
      rawValue: rain7d,
      unit: 'mm',
      formattedValue: `${rain7d.toFixed(1)} mm`,
      statusNote:
        rain7d >= 650
          ? 'Sustained week-long basin saturation'
          : rain7d >= 400
          ? 'High weekly monsoon accumulation'
          : 'Moderate 7-day baseline',
    },
    {
      key: 'soil_moisture_pct',
      label: 'Soil Moisture Saturation',
      rawValue: soilMoisture,
      unit: '%',
      formattedValue: `${soilMoisture.toFixed(1)}%`,
      statusNote:
        soilMoisture >= 88
          ? 'Near-zero infiltration; rapid surface sheet runoff'
          : soilMoisture >= 72
          ? 'High antecedent soil wetness'
          : 'Unsaturated soil buffer available',
    },
    {
      key: 'elevation_m',
      label: 'Terrain Elevation (MSL)',
      rawValue: elevationM,
      unit: 'm',
      formattedValue: `${elevationM.toFixed(1)} m MSL`,
      statusNote:
        elevationM <= 90
          ? 'Low-lying active floodplain / char topography'
          : elevationM <= 140
          ? 'Intermediate alluvial terrace'
          : 'Elevated upland terrain',
    },
    {
      key: 'distance_from_river_km',
      label: 'Distance from River',
      rawValue: distRiverKm,
      unit: 'km',
      formattedValue: `${distRiverKm.toFixed(2)} km`,
      statusNote:
        distRiverKm <= 0.6
          ? 'Immediate bankline / embankment overtopping zone'
          : distRiverKm <= 1.8
          ? 'Secondary floodplain inundation zone'
          : 'Buffered inland settlement',
    },
    {
      key: 'population_density_sq_km',
      label: 'Population Density',
      rawValue: popDensity,
      unit: 'persons/km²',
      formattedValue: `${Math.round(popDensity).toLocaleString()} / km²`,
      statusNote:
        popDensity >= 900
          ? 'High-density settlement requiring multi-boat evacuation'
          : popDensity >= 500
          ? 'Moderate rural cluster density'
          : 'Dispersed agrarian settlement',
    },
  ];

  const contributions: FeatureContribution[] = [
    {
      feature: '24-Hour Rainfall Intensity',
      valueDisplay: `${rain24.toFixed(1)} mm`,
      weightPct: 24,
      normalizedScore: Math.round((rain24Comp / 24) * 100),
      impactDirection: rain24 >= 95 ? 'INCREASES_RISK' : 'MITIGATES_RISK',
      explanation:
        rain24 >= 95
          ? 'Heavy 24-hour precipitation drives immediate local drainage congestion and flash tributary surge.'
          : '24-hour rainfall remains within local sluice and channel discharge capacity.',
    },
    {
      feature: '3-Day & 7-Day Cumulative Basin Rainfall',
      valueDisplay: `${rain3d.toFixed(1)} mm (3d) · ${rain7d.toFixed(1)} mm (7d)`,
      weightPct: 34,
      normalizedScore: Math.round(((rain3dComp + rain7dComp) / 34) * 100),
      impactDirection: rain3d >= 260 || rain7d >= 520 ? 'INCREASES_RISK' : 'MITIGATES_RISK',
      explanation:
        'Multi-day cumulative rainfall governs upper-catchment discharge wave arrival in the Brahmaputra and Barak stems.',
    },
    {
      feature: 'Soil Moisture & Infiltration Capacity',
      valueDisplay: `${soilMoisture.toFixed(1)}% saturation`,
      weightPct: 14,
      normalizedScore: Math.round((soilComp / 14) * 100),
      impactDirection: soilMoisture >= 78 ? 'INCREASES_RISK' : 'MITIGATES_RISK',
      explanation:
        'Saturated alluvial soils prevent groundwater percolation, converting >85% of new rainfall directly into surface runoff.',
    },
    {
      feature: 'River Proximity & Floodplain Elevation',
      valueDisplay: `${distRiverKm.toFixed(2)} km from river · ${elevationM.toFixed(1)} m MSL`,
      weightPct: 21,
      normalizedScore: Math.round(((elevComp + distComp) / 21) * 100),
      impactDirection: distRiverKm <= 1.2 || elevationM <= 95 ? 'INCREASES_RISK' : 'MITIGATES_RISK',
      explanation:
        'Low-lying villages within 1.2 km of active river channels face direct overbank spill and embankment toe seepage.',
    },
    {
      feature: 'Population Density Exposure Index',
      valueDisplay: `${Math.round(popDensity).toLocaleString()} persons/km²`,
      weightPct: 7,
      normalizedScore: Math.round((densityComp / 7) * 100),
      impactDirection: popDensity >= 750 ? 'INCREASES_RISK' : 'MITIGATES_RISK',
      explanation:
        'Higher settlement density increases human exposure, shelter demand, and evacuation boat turnaround requirements.',
    },
  ];

  const actions: string[] =
    riskCategory === 'CRITICAL'
      ? [
          `Activate Critical Flood Response Protocol for ${input.villageName} (${input.districtName}) and alert SDRF motorized boat platoons.`,
          `Initiate phased evacuation of vulnerable residents (density ${Math.round(popDensity)}/km², ${distRiverKm} km from river) to the nearest designated high-ground relief camp.`,
          'Deploy embankment patrolling teams every 2 hours to inspect for toe seepage, piping, or slumping.',
          'Pre-position mobile Reverse-Osmosis drinking water units, ORS/medical crates, and 7-day dry ration kits.',
        ]
      : riskCategory === 'HIGH'
      ? [
          `Issue High Flood Watch bulletin for ${input.villageName} in ${input.districtName}.`,
          'Place nearest relief shelter, medical staff, and country/motorized rescue boats on immediate standby.',
          'Clear drainage sluices and verify stock of tarpaulin sheets and emergency solar lanterns.',
          'Advise riverside households to secure livestock on raised highland platforms.',
        ]
      : riskCategory === 'MODERATE'
      ? [
          `Maintain Moderate Flood Advisory and 6-hourly rainfall/gauge tracking for ${input.villageName}.`,
          'Coordinate with Gaon Burahs (village heads) and ASDMA community volunteers to verify evacuation routes.',
          'Inspect local culvert clearance and reserve ration stocks at the revenue circle depot.',
        ]
      : [
          `Routine hydrological monitoring for ${input.villageName} (${input.districtName}); current flood risk is Low.`,
          'Continue daily monsoon telemetry logging and routine embankment maintenance.',
        ];

  return {
    id: `PRED-FL-${Date.now().toString().slice(-4)}`,
    hazardType: 'FLOOD',
    districtName: input.districtName,
    villageName: input.villageName,
    riskScore,
    riskCategory,
    confidencePct: 86,
    modelSource: 'DEMO_HEURISTIC_SURROGATE_V1',
    predictedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
    featureContributions: contributions,
    inputFeatureSummary,
    recommendedActions: actions,
    disclaimer:
      'SIMULATED PREDICTION SERVICE (NOT A TRAINED ML MODEL): This output is computed by the rule-based hydrological simulation service for prototype demonstration. The architecture is prepared for external Python FastAPI Scikit-learn model integration.',
  };
}

const LAND_USE_LABELS: Record<string, string> = {
  ROAD_RAIL_CUT_SLOPE: 'Highway / Rail Cut-Slope & Embankment',
  URBAN_HILL_SETTLEMENT: 'High-Density Urban Hill Settlement',
  SHIFTING_JHUM_CULTIVATION: 'Shifting Jhum / Degraded Hill Clearing',
  TEA_PLANTATION_TERRACE: 'Terraced Tea / Agro-Forestry Slope',
  DENSE_RESERVE_FOREST: 'Dense Reserve Forest Canopy',
};

export function runLandslidePredictionHeuristic(
  input: LandslidePredictionInput
): PredictionSimulationResult {
  const slopeDeg = Number(input.slopeAngleDeg) || 0;
  const rainIntensity = Number(input.rainfallIntensityMmHr) || 0;
  const cumulativeRain = Number(input.antecedentRainfall72hMm) || 0;
  const soilMoisture = Number(input.soilMoisturePct) || 0;
  const elevationM = input.elevationM !== undefined ? Number(input.elevationM) : 340;
  const landUse = input.landUseCategory || 'ROAD_RAIL_CUT_SLOPE';
  const histCount = input.historicalSlideCount !== undefined ? Number(input.historicalSlideCount) : 2;
  const histSummary =
    input.historicalSlideSummary ||
    (histCount > 0
      ? `${histCount} past slope instability events recorded along this hill corridor (2022–2025).`
      : 'No major translational slide recorded in recent 5-year archive.');
  const lat = input.lat ?? 25.1643;
  const lng = input.lng ?? 93.0169;

  // Weighted geotechnical heuristic across the 7 input features:
  // 1. Slope angle (0–26 pts)
  const slopeComp = Math.min(26, Math.max(0, ((slopeDeg - 10) / 36) * 26));
  // 2. Rainfall intensity mm/hr (0–20 pts)
  const intensityComp = Math.min(20, (rainIntensity / 60) * 20);
  // 3. Cumulative 72h rainfall mm (0–18 pts)
  const cumRainComp = Math.min(18, (cumulativeRain / 480) * 18);
  // 4. Soil moisture % (0–12 pts)
  const moistureComp = Math.min(12, Math.max(0, ((soilMoisture - 40) / 60) * 12));
  // 5. Elevation & relief energy (0–6 pts)
  const elevComp = Math.min(6, Math.max(1, (elevationM / 800) * 6));
  // 6. Land-use category modifier (0–10 pts)
  const landUseComp =
    landUse === 'ROAD_RAIL_CUT_SLOPE'
      ? 10
      : landUse === 'URBAN_HILL_SETTLEMENT'
      ? 8.5
      : landUse === 'SHIFTING_JHUM_CULTIVATION'
      ? 7
      : landUse === 'TEA_PLANTATION_TERRACE'
      ? 4.5
      : 2;
  // 7. Historical landslide recurrence factor (0–8 pts)
  const historyComp = Math.min(8, histCount * 2.2);

  const rawScore =
    slopeComp +
    intensityComp +
    cumRainComp +
    moistureComp +
    elevComp +
    landUseComp +
    historyComp;

  const riskScore = Math.max(6, Math.min(98, Math.round(rawScore)));
  const riskCategory = classifyRisk(riskScore);

  const landUseLabel = LAND_USE_LABELS[landUse] || landUse.replace(/_/g, ' ');

  const inputFeatureSummary: FloodInputFeatureSummaryItem[] = [
    {
      key: 'slope_angle_deg',
      label: 'Terrain Slope Angle',
      rawValue: slopeDeg,
      unit: '°',
      formattedValue: `${slopeDeg.toFixed(1)}°`,
      statusNote:
        slopeDeg >= 32
          ? 'Critical steep escarpment (>32°); high shear stress'
          : slopeDeg >= 22
          ? 'Moderately steep hill slope (22°–31°)'
          : 'Gentle gradient (<22°)',
    },
    {
      key: 'rainfall_intensity_mm_hr',
      label: 'Rainfall Intensity',
      rawValue: rainIntensity,
      unit: 'mm/hr',
      formattedValue: `${rainIntensity.toFixed(1)} mm/hr`,
      statusNote:
        rainIntensity >= 35
          ? 'Intense convective cloudburst exceeding infiltration rate'
          : rainIntensity >= 18
          ? 'Heavy sustained hourly monsoon rain'
          : 'Low-to-moderate hourly rainfall rate',
    },
    {
      key: 'cumulative_rainfall_72h_mm',
      label: 'Cumulative Rainfall (72h)',
      rawValue: cumulativeRain,
      unit: 'mm',
      formattedValue: `${cumulativeRain.toFixed(1)} mm`,
      statusNote:
        cumulativeRain >= 350
          ? 'Severe 72h antecedent accumulation; perched water table active'
          : cumulativeRain >= 180
          ? 'Elevated multi-day hill catchment wetness'
          : 'Below critical pore-pressure threshold',
    },
    {
      key: 'soil_moisture_pct',
      label: 'Soil Moisture Saturation',
      rawValue: soilMoisture,
      unit: '%',
      formattedValue: `${soilMoisture.toFixed(1)}%`,
      statusNote:
        soilMoisture >= 88
          ? 'Near-complete regolith saturation; loss of matric suction'
          : soilMoisture >= 72
          ? 'High sub-surface soil moisture'
          : 'Adequate soil drainage buffer',
    },
    {
      key: 'elevation_m',
      label: 'Slope Elevation (MSL)',
      rawValue: elevationM,
      unit: 'm',
      formattedValue: `${elevationM.toFixed(0)} m MSL`,
      statusNote:
        elevationM >= 500
          ? 'High-relief Barail hill escarpment zone'
          : elevationM >= 110
          ? 'Dissected urban/foothill residual ridge'
          : 'Low-relief piedmont / valley margin',
    },
    {
      key: 'land_use_category',
      label: 'Land-Use Category',
      rawValue: landUse,
      unit: '',
      formattedValue: landUseLabel,
      statusNote:
        landUse === 'ROAD_RAIL_CUT_SLOPE' || landUse === 'URBAN_HILL_SETTLEMENT'
          ? 'Engineered toe cut / surcharged slope face increases failure risk'
          : landUse === 'DENSE_RESERVE_FOREST'
          ? 'Deep root cohesion provides natural shear reinforcement'
          : 'Moderate vegetative root anchoring',
    },
    {
      key: 'historical_landslides',
      label: 'Historical Landslide Record',
      rawValue: histCount,
      unit: 'events',
      formattedValue: `${histCount} Past Events`,
      statusNote: histSummary,
    },
  ];

  const contributions: FeatureContribution[] = [
    {
      feature: 'Slope Angle & Relief Elevation',
      valueDisplay: `${slopeDeg.toFixed(1)}° gradient · ${elevationM.toFixed(0)} m MSL`,
      weightPct: 32,
      normalizedScore: Math.round(((slopeComp + elevComp) / 32) * 100),
      impactDirection: slopeDeg >= 26 ? 'INCREASES_RISK' : 'MITIGATES_RISK',
      explanation:
        slopeDeg >= 26
          ? 'Steep slope geometry amplifies gravitational driving forces along weathered bedding planes.'
          : 'Lower slope gradient limits downslope gravitational shear stress.',
    },
    {
      feature: 'Rainfall Intensity & 72h Cumulative Rain',
      valueDisplay: `${rainIntensity.toFixed(1)} mm/hr · ${cumulativeRain.toFixed(1)} mm (72h)`,
      weightPct: 38,
      normalizedScore: Math.round(((intensityComp + cumRainComp) / 38) * 100),
      impactDirection:
        rainIntensity >= 24 || cumulativeRain >= 260 ? 'INCREASES_RISK' : 'MITIGATES_RISK',
      explanation:
        'High-intensity bursts atop 72-hour antecedent rain build positive pore-water pressure and trigger shallow debris slides.',
    },
    {
      feature: 'Soil Moisture & Regolith Saturation',
      valueDisplay: `${soilMoisture.toFixed(1)}% moisture`,
      weightPct: 12,
      normalizedScore: Math.round((moistureComp / 12) * 100),
      impactDirection: soilMoisture >= 78 ? 'INCREASES_RISK' : 'MITIGATES_RISK',
      explanation:
        'Elevated moisture increases bulk soil unit weight while reducing effective normal stress and cohesion.',
    },
    {
      feature: 'Land-Use Disturbance & Toe Modification',
      valueDisplay: landUseLabel,
      weightPct: 10,
      normalizedScore: Math.round((landUseComp / 10) * 100),
      impactDirection:
        landUse === 'ROAD_RAIL_CUT_SLOPE' ||
        landUse === 'URBAN_HILL_SETTLEMENT' ||
        landUse === 'SHIFTING_JHUM_CULTIVATION'
          ? 'INCREASES_RISK'
          : 'MITIGATES_RISK',
      explanation:
        'Unbuttressed highway/rail cut-slopes and dense hillside housing remove lateral toe support and concentrate roof/road runoff.',
    },
    {
      feature: 'Historical Landslide Recurrence',
      valueDisplay: `${histCount} recorded events`,
      weightPct: 8,
      normalizedScore: Math.round((historyComp / 8) * 100),
      impactDirection: histCount >= 2 ? 'INCREASES_RISK' : 'MITIGATES_RISK',
      explanation:
        'Previously failed colluvial scars and reactivated shear zones exhibit lower residual friction angles.',
    },
  ];

  const actions: string[] =
    riskCategory === 'CRITICAL'
      ? [
          `Immediately evacuate households at the slope toe and crest in ${input.villageName} (${input.districtName}) to the nearest designated shelter.`,
          `Enforce temporary traffic closure or axle-load restrictions along ${landUseLabel} corridors (NH-27 / hill roads).`,
          'Clear blocked catch-water drains, chute drains, and retaining-wall weep holes to relieve pore-water pressure.',
          'Pre-position hydraulic excavators, SDRF rope-rescue teams, and trauma medical kits at the sector staging hub.',
        ]
      : riskCategory === 'HIGH'
      ? [
          `Broadcast High Landslide Watch advisory for ${input.villageName} (${input.districtName}).`,
          'Inspect hillside tension cracks, tilting utility poles, and muddy water seepage at the base of cut-slopes.',
          'Advise vulnerable hillside families to prepare emergency go-bags and suspend night-time occupancy in toe dwellings.',
          'Place PWD/NHIDCL earth-moving machinery on 15-minute operational standby.',
        ]
      : riskCategory === 'MODERATE'
      ? [
          `Maintain Moderate Slope Advisory and 6-hourly rain-gauge tracking for ${input.villageName}.`,
          'Clear silt and debris from roadside lined drains and hill-toe culverts.',
          'Prohibit unauthorized hill cutting or earth excavation during the active monsoon window.',
        ]
      : [
          `Routine geotechnical observation for ${input.villageName} (${input.districtName}); current landslide susceptibility is Low.`,
          'Continue periodic inspection of slope drainage and bio-engineering vetiver/bamboo plantations.',
        ];

  return {
    id: `PRED-LS-${Date.now().toString().slice(-4)}`,
    hazardType: 'LANDSLIDE',
    districtName: input.districtName,
    villageName: input.villageName,
    geographicalLocation: {
      districtName: input.districtName,
      villageName: input.villageName,
      elevationM,
      lat,
      lng,
      landUseLabel,
      historicalSlideNote: histSummary,
    },
    riskScore,
    riskCategory,
    confidencePct: 85,
    modelSource: 'DEMO_HEURISTIC_SURROGATE_V1',
    predictedAt: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST',
    featureContributions: contributions,
    inputFeatureSummary,
    recommendedActions: actions,
    disclaimer:
      'SIMULATED PREDICTION SERVICE (NOT A TRAINED ML MODEL): This landslide susceptibility assessment is generated by the rule-based geotechnical simulation service for prototype demonstration. Prepared for external Python FastAPI Scikit-learn model connection.',
  };
}
