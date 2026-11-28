import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudRain,
  Code2,
  Filter,
  Info,
  MapPin,
  Play,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import {
  DistrictRecord,
  FloodPredictionInput,
  PredictionRecord,
  PredictionSimulationResult,
  RiskLevel,
  VillageRecord,
} from '../types/disaster.ts';
import {
  applyWeatherScenarioModifier,
  buildFastApiFloodRequestPayload,
  executeSimulatedFloodPrediction,
  getVillageFloodBaseline,
} from '../services/floodPredictionService.ts';
import { runFloodPredictionHeuristic } from '../services/predictionEngine.ts';
import { fetchOpenMeteoWeather } from '../services/apiClient.ts';

interface FloodPredictionPageProps {
  districts: DistrictRecord[];
  villages: VillageRecord[];
  recentPredictions: PredictionRecord[];
  token: string | null;
  onPredictionSaved: () => void;
}

function getRiskColorHex(category: RiskLevel): string {
  switch (category) {
    case 'CRITICAL':
      return '#dc2626';
    case 'HIGH':
      return '#d97706';
    case 'MODERATE':
      return '#2563eb';
    case 'LOW':
    default:
      return '#16a34a';
  }
}

function getRiskTextClass(category: RiskLevel): string {
  switch (category) {
    case 'CRITICAL':
      return 'text-red-700 font-bold';
    case 'HIGH':
      return 'text-amber-700 font-bold';
    case 'MODERATE':
      return 'text-blue-700 font-semibold';
    case 'LOW':
    default:
      return 'text-emerald-700 font-semibold';
  }
}

export const FloodPredictionPage: React.FC<FloodPredictionPageProps> = ({
  districts,
  villages,
  recentPredictions,
  token,
  onPredictionSaved,
}) => {
  const defaultVillage = villages[0];
  const [selectedDistrictName, setSelectedDistrictName] = useState<string>(
    defaultVillage?.districtName || 'Majuli'
  );
  const [selectedVillageId, setSelectedVillageId] = useState<string>(
    defaultVillage?.id || 'VIL-MAJ-01'
  );

  const [form, setForm] = useState<FloodPredictionInput>(() =>
    defaultVillage
      ? getVillageFloodBaseline(defaultVillage, districts)
      : {
          districtName: 'Majuli',
          villageName: 'Kamalabari Ghat Cluster',
          rainfall24hMm: 168.4,
          cumulativeRainfall72hMm: 412.0,
          rainfall7dMm: 695.0,
          soilSaturationPct: 94.2,
          elevationM: 84.5,
          distanceToEmbankmentKm: 0.4,
          populationDensityPerSqKm: 920,
          riverLevelM: 86.25,
          dangerLevelM: 85.54,
        }
  );

  // Initialize with a live simulated evaluation so the operator immediately sees a complete output
  const [result, setResult] = useState<PredictionSimulationResult>(() =>
    runFloodPredictionHeuristic(form)
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFastApiSpec, setShowFastApiSpec] = useState(false);
  const [pullingOpenMeteo, setPullingOpenMeteo] = useState(false);
  const [openMeteoBanner, setOpenMeteoBanner] = useState<{
    source: string;
    observedAtIst: string;
    obs24hMm: number | null;
    obs72hMm: number | null;
    forecast24hMm: number | null;
  } | null>(null);

  // Prediction history filters
  const [historyDistrictFilter, setHistoryDistrictFilter] = useState<string>('ALL');
  const [historyRiskFilter, setHistoryRiskFilter] = useState<string>('ALL');

  // Villages belonging to currently selected district (or all if district has no sentinel village)
  const districtVillages = useMemo(() => {
    const matches = villages.filter((v) => v.districtName === selectedDistrictName);
    return matches.length > 0 ? matches : villages;
  }, [villages, selectedDistrictName]);

  // Handle switching District
  const handleSelectDistrict = (districtName: string) => {
    setSelectedDistrictName(districtName);
    const matchingVillage = villages.find((v) => v.districtName === districtName);
    if (matchingVillage) {
      setSelectedVillageId(matchingVillage.id);
      const nextBaseline = getVillageFloodBaseline(matchingVillage, districts);
      setForm(nextBaseline);
    } else {
      const distObj = districts.find((d) => d.name === districtName);
      setForm((prev) => ({
        ...prev,
        districtName,
        villageName: `${districtName} Riverine Sector`,
        rainfall24hMm: distObj ? distObj.currentRainfallMm : prev.rainfall24hMm,
        cumulativeRainfall72hMm: distObj
          ? Math.round(distObj.currentRainfallMm * 2.35)
          : prev.cumulativeRainfall72hMm,
        rainfall7dMm: distObj
          ? Math.round(distObj.currentRainfallMm * 4.0)
          : prev.rainfall7dMm,
      }));
    }
  };

  // Handle switching Village
  const handleSelectVillage = (villageId: string) => {
    setSelectedVillageId(villageId);
    const found = villages.find((v) => v.id === villageId);
    if (found) {
      setSelectedDistrictName(found.districtName);
      const baseline = getVillageFloodBaseline(found, districts);
      setForm(baseline);
    }
  };

  // Apply stress-test weather scenario
  const handleScenarioPreset = (
    scenario: 'EXTREME_SURGE' | 'MODERATE_MONSOON' | 'DRY_RECESSION'
  ) => {
    setOpenMeteoBanner(null);
    const updated = applyWeatherScenarioModifier(form, scenario);
    setForm(updated);
    setResult(runFloodPredictionHeuristic(updated));
  };

  // Pull verified Open-Meteo Historical/Current Observed Rainfall (strictly excluding forecast precipitation)
  const handlePullOpenMeteoObserved = async () => {
    const vil = villages.find((v) => v.id === selectedVillageId);
    const dist = districts.find((d) => d.name === selectedDistrictName);
    const lat = vil?.lat ?? dist?.lat ?? 26.95;
    const lng = vil?.lng ?? dist?.lng ?? 94.16;

    setPullingOpenMeteo(true);
    setError(null);
    try {
      const telemetry = await fetchOpenMeteoWeather(
        {
          lat,
          lng,
          locationName: `${form.villageName} (${form.districtName})`,
          districtId: dist?.id || 'DIST-MAJULI',
          districtName: form.districtName,
          pastDays: 7,
          forecastDays: 3,
          persist: true,
        },
        token
      );
      const obs24 =
        telemetry.historicalObservations.observedRainfallLast24hMm ??
        form.rainfall24hMm;
      const obs72 =
        telemetry.historicalObservations.observedRainfallLast72hMm ??
        form.cumulativeRainfall72hMm;
      const obsSoil =
        telemetry.currentConditions.soilMoisturePct ??
        telemetry.historicalObservations.meanSoilMoisturePast24hPct ??
        form.soilSaturationPct;

      const updated: FloodPredictionInput = {
        ...form,
        rainfall24hMm: obs24,
        cumulativeRainfall72hMm: obs72,
        soilSaturationPct: obsSoil,
      };
      setForm(updated);
      setResult(runFloodPredictionHeuristic(updated));
      setOpenMeteoBanner({
        source: telemetry.sourceMetadata.providerName,
        observedAtIst: telemetry.sourceMetadata.synopticObservationTimeIst,
        obs24hMm: telemetry.historicalObservations.observedRainfallLast24hMm,
        obs72hMm: telemetry.historicalObservations.observedRainfallLast72hMm,
        forecast24hMm:
          telemetry.weatherForecasts.forecastPrecipitationNext24hMm,
      });
    } catch (err: any) {
      setError(
        err.message || 'Could not retrieve Open-Meteo observed rainfall.'
      );
    } finally {
      setPullingOpenMeteo(false);
    }
  };

  // Submit prediction to simulated backend service & persist in prediction history
  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const simResult = await executeSimulatedFloodPrediction(form, token);
      setResult(simResult);
      onPredictionSaved();
    } catch (err: any) {
      setError(err.message || 'Flood prediction simulation failed.');
    } finally {
      setLoading(false);
    }
  };

  // Keep initial heuristic preview synced on first mount
  useEffect(() => {
    setResult((prev) => prev || runFloodPredictionHeuristic(form));
  }, [form]);

  const floodHistory = useMemo(() => {
    return recentPredictions
      .filter((p) => p.hazardType === 'FLOOD')
      .filter((p) => {
        if (historyDistrictFilter !== 'ALL' && p.districtName !== historyDistrictFilter) {
          return false;
        }
        if (historyRiskFilter !== 'ALL' && p.riskCategory !== historyRiskFilter) {
          return false;
        }
        return true;
      });
  }, [recentPredictions, historyDistrictFilter, historyRiskFilter]);

  const fastApiPayloadPreview = useMemo(
    () => buildFastApiFloodRequestPayload(form),
    [form]
  );

  return (
    <div className="space-y-6">
      {/* Module Header & Explicit Simulated Service Disclosure */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 font-display flex items-center gap-2 tracking-tight">
            <CloudRain className="w-6 h-6 text-blue-600 shrink-0" />
            <span>Assam Flood Risk Prediction &amp; Hydrological Simulation Engine</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowFastApiSpec(!showFastApiSpec)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Code2 className="w-4 h-4 text-blue-600" />
            <span>
              {showFastApiSpec
                ? 'Hide FastAPI ML Adapter Spec'
                : 'Inspect FastAPI Scikit-learn Contract'}
            </span>
          </button>
        </div>
      </div>

      {/* Collapsible External Python FastAPI Scikit-learn Contract Panel */}
      {showFastApiSpec && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-bold text-slate-900 font-display">
                External Python FastAPI Scikit-learn Flood Model Integration Contract
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Current Status: <strong className="text-amber-700">External FastAPI Endpoint Not Connected</strong> (Using `floodPredictionService.ts` Simulated Heuristic Service). Set `EXTERNAL_ML_SERVICE_URL` on the server to forward this exact 7-feature vector to your Python laptop server.
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              POST /api/v1/predict/flood
            </span>
          </div>
          <pre className="p-3.5 bg-slate-950 text-slate-100 rounded-lg font-mono text-[11px] overflow-x-auto leading-relaxed">
            {JSON.stringify(fastApiPayloadPreview, null, 2)}
          </pre>
        </div>
      )}

      {/* Main Split: 7-Feature Input Configuration (Left) + Prediction Output & Explainability (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: District/Village Selection & 7 Hydrological/Demographic Inputs */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                <Sliders className="w-4 h-4 text-blue-600" />
                <span>Flood Model Input Parameters</span>
              </h2>
              <p className="text-xs text-slate-500">
                Select an Assam district &amp; village or customize hydrological telemetry
              </p>
            </div>
          </div>

          {/* Scenario Quick-Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-500">
              Hydrometeorological Stress-Test Presets:
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleScenarioPreset('EXTREME_SURGE')}
                className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors whitespace-nowrap"
              >
                Peak Monsoon Cloudburst
              </button>
              <button
                type="button"
                onClick={() => handleScenarioPreset('MODERATE_MONSOON')}
                className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors whitespace-nowrap"
              >
                Moderate Tributary Rise
              </button>
              <button
                type="button"
                onClick={() => handleScenarioPreset('DRY_RECESSION')}
                className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap"
              >
                Post-Monsoon Recession
              </button>
              <button
                type="button"
                onClick={handlePullOpenMeteoObserved}
                disabled={pullingOpenMeteo}
                className="px-2.5 py-1 text-xs font-semibold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-300 rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                {pullingOpenMeteo
                  ? 'Fetching Open-Meteo...'
                  : 'Pull Open-Meteo Observed Rain'}
              </button>
            </div>
            {openMeteoBanner && (
              <div className="p-2.5 bg-teal-50/70 border border-teal-200 rounded-lg text-[11px] text-teal-950 space-y-0.5 mt-2">
                <div className="font-semibold">
                  Source: {openMeteoBanner.source} · Obs Time:{' '}
                  {openMeteoBanner.observedAtIst}
                </div>
                <div>
                  Applied Verified Observed Rain: 24h ={' '}
                  <strong>{openMeteoBanner.obs24hMm ?? 0} mm</strong>, 72h ={' '}
                  <strong>{openMeteoBanner.obs72hMm ?? 0} mm</strong>. (24h NWP
                  Forecast{' '}
                  <strong>{openMeteoBanner.forecast24hMm ?? 0} mm</strong>{' '}
                  excluded from observed rainfall.)
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleRunSimulation} className="space-y-4 text-xs">
            {/* 1. District & Village Selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div>
                <label
                  htmlFor="flood-district-select"
                  className="block font-semibold text-slate-800 mb-1"
                >
                  1. Monitored Assam District
                </label>
                <select
                  id="flood-district-select"
                  value={selectedDistrictName}
                  onChange={(e) => handleSelectDistrict(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {districts.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name} ({d.riverBasin.split(' ')[0]})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="flood-village-select"
                  className="block font-semibold text-slate-800 mb-1"
                >
                  2. Sentinel Village Node
                </label>
                <select
                  id="flood-village-select"
                  value={selectedVillageId}
                  onChange={(e) => handleSelectVillage(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {districtVillages.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.districtName})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 2. Rainfall in Last 24h, Last 3 Days & Last 7 Days */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="rain-24h"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Rainfall Last 24h (mm)
                </label>
                <input
                  id="rain-24h"
                  type="number"
                  step="0.1"
                  min="0"
                  max="600"
                  value={form.rainfall24hMm}
                  onChange={(e) =>
                    setForm({ ...form, rainfall24hMm: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="rain-3d"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Rainfall Last 3 Days (mm)
                </label>
                <input
                  id="rain-3d"
                  type="number"
                  step="0.1"
                  min="0"
                  max="1500"
                  value={form.cumulativeRainfall72hMm}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      cumulativeRainfall72hMm: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="rain-7d"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Rainfall Last 7 Days (mm)
                </label>
                <input
                  id="rain-7d"
                  type="number"
                  step="0.1"
                  min="0"
                  max="2500"
                  value={form.rainfall7dMm ?? 650}
                  onChange={(e) =>
                    setForm({ ...form, rainfall7dMm: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
            </div>

            {/* 3. Soil Moisture & Elevation */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="soil-moisture"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Soil Moisture Saturation (%)
                </label>
                <input
                  id="soil-moisture"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={form.soilSaturationPct}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      soilSaturationPct: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="elevation-msl"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Terrain Elevation (m MSL)
                </label>
                <input
                  id="elevation-msl"
                  type="number"
                  step="0.1"
                  min="1"
                  max="2000"
                  value={form.elevationM}
                  onChange={(e) =>
                    setForm({ ...form, elevationM: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
            </div>

            {/* 4. Distance from River & Population Density */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="distance-river"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Distance from River (km)
                </label>
                <input
                  id="distance-river"
                  type="number"
                  step="0.05"
                  min="0"
                  max="50"
                  value={form.distanceToEmbankmentKm}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      distanceToEmbankmentKm: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="pop-density"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Population Density (persons / km²)
                </label>
                <input
                  id="pop-density"
                  type="number"
                  step="10"
                  min="10"
                  max="10000"
                  value={form.populationDensityPerSqKm ?? 850}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      populationDensityPerSqKm: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>
                  {loading
                    ? 'Running Simulated Flood Prediction...'
                    : 'Run Simulated Flood Prediction'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectVillage(selectedVillageId)}
                className="px-3 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                title="Reset to Village Baseline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Predicted Flood Risk Score, Category, Input Feature Summary, Timestamp & Recommended Actions */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {/* Top Result Banner: Score, Category & Timestamp */}
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                  <span>ID: {result.id}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    <span>{result.predictedAt}</span>
                  </span>
                </div>
                <h2 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-blue-600 shrink-0" />
                  <span>
                    {result.villageName}, {result.districtName}
                  </span>
                </h2>
                <div className="text-xs text-slate-500">
                  Engine Classification:{' '}
                  <strong className="font-mono text-slate-800">{result.modelSource}</strong>{' '}
                  (Simulated Hydrological Service · Not a Trained ML Model)
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs text-slate-500">Predicted Flood Risk Score</div>
                <div
                  className="text-3xl font-bold font-mono tabular-nums mt-0.5"
                  style={{ color: getRiskColorHex(result.riskCategory) }}
                >
                  {result.riskScore}/100
                </div>
                <div className={`text-xs mt-0.5 ${getRiskTextClass(result.riskCategory)}`}>
                  Category: {result.riskCategory} RISK
                </div>
              </div>
            </div>

            {/* Visual Risk Gauge Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                <span>Low (0–41)</span>
                <span>Moderate (42–67)</span>
                <span>High (68–84)</span>
                <span>Critical (85–100)</span>
              </div>
              <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                <div
                  className="h-full transition-all duration-200"
                  style={{
                    width: `${result.riskScore}%`,
                    backgroundColor: getRiskColorHex(result.riskCategory),
                  }}
                />
              </div>
            </div>

            {/* Structured Input Feature Summary (All 7 Features) */}
            {result.inputFeatureSummary && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2.5">
                  Input Feature Summary (7-Variable Hydrological &amp; Exposure Vector)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                  {result.inputFeatureSummary.map((item) => (
                    <div
                      key={item.key}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-0.5"
                    >
                      <div className="text-slate-500 text-[11px]">{item.label}</div>
                      <div className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                        {item.formattedValue}
                      </div>
                      <div className="text-[11px] text-slate-600 leading-snug">
                        {item.statusNote}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Feature Contribution Weights & Chart */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center pt-1">
              <div className="lg:col-span-6 space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Simulated Feature Weight Breakdown
                </h3>
                <div className="h-48 min-h-[192px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
                    <BarChart
                      data={result.featureContributions}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                      <YAxis
                        type="category"
                        dataKey="feature"
                        width={130}
                        tick={{ fontSize: 10, fill: '#334155' }}
                      />
                      <Tooltip
                        formatter={(val: any) => [`${val}% sub-score`, 'Normalized Driver Intensity']}
                        contentStyle={{ fontSize: '11px', borderRadius: '8px' }}
                      />
                      <Bar dataKey="normalizedScore" radius={[0, 4, 4, 0]}>
                        {result.featureContributions.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={
                              entry.impactDirection === 'INCREASES_RISK'
                                ? '#2563eb'
                                : '#16a34a'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-6 space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Hydrological Driver Explanations
                </h3>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {result.featureContributions.map((fc) => (
                    <div
                      key={fc.feature}
                      className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">{fc.feature}</span>
                        <span className="font-mono text-[11px] text-slate-500">
                          Weight {fc.weightPct}%
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-blue-700">{fc.valueDisplay}</div>
                      <div className="text-[11px] text-slate-600">{fc.explanation}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Recommended Actions */}
            <div className="pt-2 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-blue-600" />
                <span>Recommended Emergency Response &amp; Mitigation Actions</span>
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                {result.recommendedActions.map((act, idx) => (
                  <li key={idx}>{act}</li>
                ))}
              </ul>
            </div>

            {/* Mandatory Transparency Notice */}
            <div className="p-3 rounded-lg bg-amber-50/80 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{result.disclaimer}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Flood Prediction History Table with District & Risk Category Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-blue-600" />
              <span>Flood Prediction History Log ({floodHistory.length} Records)</span>
            </h2>
            <p className="text-xs text-slate-500">
              Historical &amp; current-session simulated flood predictions stored in the platform database
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              aria-label="Filter flood history by district"
              value={historyDistrictFilter}
              onChange={(e) => setHistoryDistrictFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="ALL">All Assam Districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter flood history by risk category"
              value={historyRiskFilter}
              onChange={(e) => setHistoryRiskFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="ALL">All Risk Categories</option>
              <option value="CRITICAL">CRITICAL (85–100)</option>
              <option value="HIGH">HIGH (68–84)</option>
              <option value="MODERATE">MODERATE (42–67)</option>
              <option value="LOW">LOW (0–41)</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-2.5 pr-3">Prediction ID &amp; Timestamp</th>
                <th className="py-2.5 px-3">Village &amp; District</th>
                <th className="py-2.5 px-3 text-right">Flood Risk Score</th>
                <th className="py-2.5 px-3">Risk Category</th>
                <th className="py-2.5 px-3">Key Input Feature Summary</th>
                <th className="py-2.5 px-3">Recommended Action</th>
                <th className="py-2.5 pl-3">Service Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {floodHistory.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 pr-3 font-mono tabular-nums text-slate-700">
                    <div className="font-semibold text-slate-900">{item.id}</div>
                    <div className="text-[11px] text-slate-500">{item.predictedAt}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">{item.villageName}</div>
                    <div className="text-[11px] text-slate-500">{item.districtName}</div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                    {item.riskScore}/100
                  </td>
                  <td className="py-3 px-3">
                    <span className={getRiskTextClass(item.riskCategory)}>
                      {item.riskCategory}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-slate-600 max-w-xs">{item.keyDrivers}</td>
                  <td className="py-3 px-3 text-slate-700 max-w-xs">{item.recommendedAction}</td>
                  <td className="py-3 pl-3 font-mono text-[11px] text-slate-500">
                    {item.modelSource}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
