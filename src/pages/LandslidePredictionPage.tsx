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
  Code2,
  Compass,
  Filter,
  History,
  Info,
  MapPin,
  Mountain,
  Play,
  RotateCcw,
  Sliders,
} from 'lucide-react';
import {
  DistrictRecord,
  LandslidePredictionInput,
  LandUseCategory,
  PredictionRecord,
  PredictionSimulationResult,
  RiskLevel,
  VillageRecord,
} from '../types/disaster.ts';
import {
  applyLandslideScenarioModifier,
  buildFastApiLandslideRequestPayload,
  executeSimulatedLandslidePrediction,
  getVillageLandslideBaseline,
  LAND_USE_OPTIONS,
} from '../services/landslidePredictionService.ts';
import { runLandslidePredictionHeuristic } from '../services/predictionEngine.ts';
import { fetchOpenMeteoWeather } from '../services/apiClient.ts';

interface LandslidePredictionPageProps {
  districts?: DistrictRecord[];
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

export const LandslidePredictionPage: React.FC<LandslidePredictionPageProps> = ({
  districts = [],
  villages,
  recentPredictions,
  token,
  onPredictionSaved,
}) => {
  // Default to Jatinga Ridge Settlement in Dima Hasao (hill-slope sentinel node)
  const defaultHillVillage =
    villages.find((v) => v.id === 'VIL-DIM-01') || villages[0];

  const [selectedDistrictName, setSelectedDistrictName] = useState<string>(
    defaultHillVillage?.districtName || 'Dima Hasao'
  );
  const [selectedVillageId, setSelectedVillageId] = useState<string>(
    defaultHillVillage?.id || 'VIL-DIM-01'
  );

  const [form, setForm] = useState<LandslidePredictionInput>(() =>
    defaultHillVillage
      ? getVillageLandslideBaseline(defaultHillVillage, districts)
      : {
          districtName: 'Dima Hasao',
          villageName: 'Jatinga Ridge Settlement',
          rainfallIntensityMmHr: 42.5,
          antecedentRainfall72hMm: 468.5,
          soilMoisturePct: 91.8,
          elevationM: 710.0,
          slopeAngleDeg: 38.5,
          landUseCategory: 'ROAD_RAIL_CUT_SLOPE',
          historicalSlideCount: 4,
          historicalSlideSummary:
            '4 translational shale debris slides recorded along NH-27 Jatinga ridge cut (2022–2026).',
          lat: 25.128,
          lng: 93.035,
        }
  );

  const [result, setResult] = useState<PredictionSimulationResult>(() =>
    runLandslidePredictionHeuristic(form)
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFastApiSpec, setShowFastApiSpec] = useState(false);
  const [pullingOpenMeteo, setPullingOpenMeteo] = useState(false);
  const [openMeteoBanner, setOpenMeteoBanner] = useState<{
    source: string;
    observedAtIst: string;
    peakHourlyMm: number | null;
    obs72hMm: number | null;
    forecast24hMm: number | null;
  } | null>(null);

  // History filters
  const [historyDistrictFilter, setHistoryDistrictFilter] = useState<string>('ALL');
  const [historyRiskFilter, setHistoryRiskFilter] = useState<string>('ALL');

  const uniqueDistrictNames = useMemo(() => {
    if (districts.length > 0) return districts.map((d) => d.name);
    return Array.from(new Set(villages.map((v) => v.districtName)));
  }, [districts, villages]);

  const districtVillages = useMemo(() => {
    const matches = villages.filter((v) => v.districtName === selectedDistrictName);
    return matches.length > 0 ? matches : villages;
  }, [villages, selectedDistrictName]);

  const handleSelectDistrict = (districtName: string) => {
    setSelectedDistrictName(districtName);
    const matchingVillage = villages.find((v) => v.districtName === districtName);
    if (matchingVillage) {
      setSelectedVillageId(matchingVillage.id);
      const nextBaseline = getVillageLandslideBaseline(matchingVillage, districts);
      setForm(nextBaseline);
    } else {
      const distObj = districts.find((d) => d.name === districtName);
      setForm((prev) => ({
        ...prev,
        districtName,
        villageName: `${districtName} Hill Escarpment Sector`,
        lat: distObj?.lat ?? prev.lat,
        lng: distObj?.lng ?? prev.lng,
      }));
    }
  };

  const handleSelectVillage = (villageId: string) => {
    setSelectedVillageId(villageId);
    const found = villages.find((v) => v.id === villageId);
    if (found) {
      setSelectedDistrictName(found.districtName);
      const baseline = getVillageLandslideBaseline(found, districts);
      setForm(baseline);
    }
  };

  const handleScenarioPreset = (
    scenario: 'CLOUDBURST_CUT_SLOPE' | 'MODERATE_HILL_RAIN' | 'DRY_STABLE_SLOPE'
  ) => {
    setOpenMeteoBanner(null);
    const updated = applyLandslideScenarioModifier(form, scenario);
    setForm(updated);
    setResult(runLandslidePredictionHeuristic(updated));
  };

  // Pull verified Open-Meteo Historical/Current Observed Rainfall (never treating forecast as observed)
  const handlePullOpenMeteoObserved = async () => {
    const vil = villages.find((v) => v.id === selectedVillageId);
    const dist = districts.find((d) => d.name === selectedDistrictName);
    const lat = form.lat ?? vil?.lat ?? dist?.lat ?? 25.128;
    const lng = form.lng ?? vil?.lng ?? dist?.lng ?? 93.035;

    setPullingOpenMeteo(true);
    setError(null);
    try {
      const telemetry = await fetchOpenMeteoWeather(
        {
          lat,
          lng,
          locationName: `${form.villageName} (${form.districtName})`,
          districtId: dist?.id || 'DIST-DIMA-HASAO',
          districtName: form.districtName,
          pastDays: 7,
          forecastDays: 3,
          persist: true,
        },
        token
      );

      const obsPeakIntensity =
        telemetry.historicalObservations.peakHourlyObservedRainMm ??
        telemetry.currentConditions.currentHourObservedRainMm ??
        form.rainfallIntensityMmHr;
      const obs72 =
        telemetry.historicalObservations.observedRainfallLast72hMm ??
        form.antecedentRainfall72hMm;
      const obsSoil =
        telemetry.currentConditions.soilMoisturePct ??
        telemetry.historicalObservations.meanSoilMoisturePast24hPct ??
        form.soilMoisturePct;

      const updated: LandslidePredictionInput = {
        ...form,
        rainfallIntensityMmHr: obsPeakIntensity,
        antecedentRainfall72hMm: obs72,
        soilMoisturePct: obsSoil,
      };
      setForm(updated);
      setResult(runLandslidePredictionHeuristic(updated));
      setOpenMeteoBanner({
        source: telemetry.sourceMetadata.providerName,
        observedAtIst: telemetry.sourceMetadata.synopticObservationTimeIst,
        peakHourlyMm: obsPeakIntensity,
        obs72hMm: telemetry.historicalObservations.observedRainfallLast72hMm,
        forecast24hMm:
          telemetry.weatherForecasts.forecastPrecipitationNext24hMm,
      });
    } catch (err: any) {
      setError(
        err.message || 'Could not retrieve Open-Meteo observed slope rainfall.'
      );
    } finally {
      setPullingOpenMeteo(false);
    }
  };

  const handleRunSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const simResult = await executeSimulatedLandslidePrediction(form, token);
      setResult(simResult);
      onPredictionSaved();
    } catch (err: any) {
      setError(err.message || 'Landslide prediction simulation failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setResult((prev) => prev || runLandslidePredictionHeuristic(form));
  }, [form]);

  const landslideHistory = useMemo(() => {
    return recentPredictions
      .filter((p) => p.hazardType === 'LANDSLIDE')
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
    () => buildFastApiLandslideRequestPayload(form),
    [form]
  );

  return (
    <div className="space-y-6">
      {/* Module Header & Explicit Demo Prediction Disclosure */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 font-display flex items-center gap-2 tracking-tight">
            <Mountain className="w-6 h-6 text-amber-600 shrink-0" />
            <span>Assam Landslide Susceptibility &amp; Slope Failure Prediction Engine</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowFastApiSpec(!showFastApiSpec)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Code2 className="w-4 h-4 text-amber-600" />
            <span>
              {showFastApiSpec
                ? 'Hide FastAPI Landslide Spec'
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
                External Python FastAPI Scikit-learn Landslide Model Integration Contract
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Current Status: <strong className="text-amber-700">External FastAPI Endpoint Not Connected</strong> (Using `landslidePredictionService.ts` Simulated Geotechnical Service). Set `EXTERNAL_ML_SERVICE_URL` on the server to forward this 7-feature geotechnical vector to your Python service.
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              POST /api/v1/predict/landslide
            </span>
          </div>
          <pre className="p-3.5 bg-slate-950 text-slate-100 rounded-lg font-mono text-[11px] overflow-x-auto leading-relaxed">
            {JSON.stringify(fastApiPayloadPreview, null, 2)}
          </pre>
        </div>
      )}

      {/* Main Split: Geotechnical Inputs (Left) + Susceptibility Score, Risk Factors & Actions (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Column: Location Selection & 7 Geotechnical Input Parameters */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                <Sliders className="w-4 h-4 text-amber-600" />
                <span>Landslide Model Input Parameters</span>
              </h2>
              <p className="text-xs text-slate-500">
                Select an Assam hill/urban slope location or adjust geotechnical variables
              </p>
            </div>
          </div>

          {/* Geotechnical Stress-Test Scenario Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-500">
              Geotechnical Stress-Test Scenarios:
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleScenarioPreset('CLOUDBURST_CUT_SLOPE')}
                className="px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors whitespace-nowrap"
              >
                Cloudburst on Cut-Slope
              </button>
              <button
                type="button"
                onClick={() => handleScenarioPreset('MODERATE_HILL_RAIN')}
                className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors whitespace-nowrap"
              >
                Moderate Hill Monsoon
              </button>
              <button
                type="button"
                onClick={() => handleScenarioPreset('DRY_STABLE_SLOPE')}
                className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors whitespace-nowrap"
              >
                Forested Stable Slope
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
                  Applied Verified Observed Rain: Peak Intensity ={' '}
                  <strong>{openMeteoBanner.peakHourlyMm ?? 0} mm/hr</strong>, 72h
                  Cumulative ={' '}
                  <strong>{openMeteoBanner.obs72hMm ?? 0} mm</strong>. (24h NWP
                  Forecast{' '}
                  <strong>{openMeteoBanner.forecast24hMm ?? 0} mm</strong>{' '}
                  excluded from observed rainfall.)
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleRunSimulation} className="space-y-4 text-xs">
            {/* 1. Location Selection (District & Slope/Village Sector) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div>
                <label
                  htmlFor="ls-district-select"
                  className="block font-semibold text-slate-800 mb-1"
                >
                  1. Assam District
                </label>
                <select
                  id="ls-district-select"
                  value={selectedDistrictName}
                  onChange={(e) => handleSelectDistrict(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {uniqueDistrictNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="ls-village-select"
                  className="block font-semibold text-slate-800 mb-1"
                >
                  2. Slope / Village Location
                </label>
                <select
                  id="ls-village-select"
                  value={selectedVillageId}
                  onChange={(e) => handleSelectVillage(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {districtVillages.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.slopeDeg}° slope)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 2. Rainfall Intensity & Cumulative Rainfall */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="ls-rain-intensity"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Rainfall Intensity (mm / hr)
                </label>
                <input
                  id="ls-rain-intensity"
                  type="number"
                  step="0.5"
                  min="0"
                  max="200"
                  value={form.rainfallIntensityMmHr}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      rainfallIntensityMmHr: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="ls-cum-rain"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Cumulative Rainfall (72h mm)
                </label>
                <input
                  id="ls-cum-rain"
                  type="number"
                  step="1"
                  min="0"
                  max="1500"
                  value={form.antecedentRainfall72hMm}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      antecedentRainfall72hMm: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
            </div>

            {/* 3. Soil Moisture, Elevation & Slope Angle */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="ls-soil-moisture"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Soil Moisture (%)
                </label>
                <input
                  id="ls-soil-moisture"
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={form.soilMoisturePct}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      soilMoisturePct: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="ls-elevation"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Elevation (m MSL)
                </label>
                <input
                  id="ls-elevation"
                  type="number"
                  step="1"
                  min="1"
                  max="3000"
                  value={form.elevationM ?? 680}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      elevationM: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="ls-slope-angle"
                  className="block font-medium text-slate-700 mb-1"
                >
                  Slope Angle (° deg)
                </label>
                <input
                  id="ls-slope-angle"
                  type="number"
                  step="0.1"
                  min="0"
                  max="85"
                  value={form.slopeAngleDeg}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      slopeAngleDeg: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  required
                />
              </div>
            </div>

            {/* 4. Land-Use Category */}
            <div>
              <label
                htmlFor="ls-land-use"
                className="block font-medium text-slate-700 mb-1"
              >
                Land-Use &amp; Slope Modification Category
              </label>
              <select
                id="ls-land-use"
                value={form.landUseCategory || 'ROAD_RAIL_CUT_SLOPE'}
                onChange={(e) =>
                  setForm({
                    ...form,
                    landUseCategory: e.target.value as LandUseCategory,
                  })
                }
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {LAND_USE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* 5. Historical Landslide Information */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="ls-hist-count"
                  className="font-semibold text-slate-800 flex items-center gap-1.5"
                >
                  <History className="w-3.5 h-3.5 text-amber-600" />
                  <span>Historical Landslide Information (Past Events)</span>
                </label>
                <input
                  id="ls-hist-count"
                  type="number"
                  min="0"
                  max="25"
                  value={form.historicalSlideCount ?? 3}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      historicalSlideCount: parseInt(e.target.value, 10) || 0,
                    })
                  }
                  className="w-20 px-2.5 py-1 bg-white border border-slate-200 rounded-md font-mono tabular-nums text-right text-slate-900"
                />
              </div>
              <div>
                <label
                  htmlFor="ls-hist-summary"
                  className="block text-[11px] text-slate-500 mb-1"
                >
                  Recorded Geotechnical History Note
                </label>
                <input
                  id="ls-hist-summary"
                  type="text"
                  value={form.historicalSlideSummary || ''}
                  onChange={(e) =>
                    setForm({ ...form, historicalSlideSummary: e.target.value })
                  }
                  className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-md text-slate-800"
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
                    ? 'Evaluating Landslide Susceptibility...'
                    : 'Run Simulated Landslide Prediction'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectVillage(selectedVillageId)}
                className="px-3 py-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                title="Reset to Slope Baseline"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Landslide Susceptibility Score, Risk Category, Geographical Location, Risk Factors & Preventive Actions */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {/* Top Output Header: Score, Risk Category, Geographical Location & Timestamp */}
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
                  <MapPin className="w-5 h-5 text-amber-600 shrink-0" />
                  <span>
                    {result.villageName}, {result.districtName}
                  </span>
                </h2>
                {result.geographicalLocation && (
                  <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Compass className="w-3.5 h-3.5 text-blue-600" />
                      {result.geographicalLocation.lat.toFixed(4)}°N,{' '}
                      {result.geographicalLocation.lng.toFixed(4)}°E
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Elevation: {result.geographicalLocation.elevationM}m MSL
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{result.geographicalLocation.landUseLabel}</span>
                  </div>
                )}
                <div className="text-xs text-slate-500">
                  Engine Classification:{' '}
                  <strong className="font-mono text-slate-800">{result.modelSource}</strong>{' '}
                  (Simulated Geotechnical Service · Not a Trained ML Model)
                </div>
              </div>

              <div className="text-right">
                <div className="text-xs text-slate-500">Landslide Susceptibility Score</div>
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

            {/* Susceptibility Threshold Bar */}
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

            {/* Geotechnical Input & Risk Factors Summary */}
            {result.inputFeatureSummary && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2.5">
                  Geotechnical Risk Factors &amp; Input Summary
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                  {result.inputFeatureSummary.map((item) => (
                    <div
                      key={item.key}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-0.5"
                    >
                      <div className="text-slate-500 text-[11px]">{item.label}</div>
                      <div className="font-mono tabular-nums font-bold text-slate-900 text-sm truncate">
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

            {/* Risk Factor Contribution Chart & Explanations */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center pt-1">
              <div className="lg:col-span-6 space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Risk Factor Severity Profile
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
                        width={135}
                        tick={{ fontSize: 10, fill: '#334155' }}
                      />
                      <Tooltip
                        formatter={(val: any) => [`${val}% sub-score`, 'Normalized Factor Intensity']}
                        contentStyle={{ fontSize: '11px', borderRadius: '8px' }}
                      />
                      <Bar dataKey="normalizedScore" radius={[0, 4, 4, 0]}>
                        {result.featureContributions.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={
                              entry.impactDirection === 'INCREASES_RISK'
                                ? '#d97706'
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
                  Geotechnical Shear &amp; Pore-Pressure Drivers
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
                      <div className="font-mono text-[11px] text-amber-800">{fc.valueDisplay}</div>
                      <div className="text-[11px] text-slate-600">{fc.explanation}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Recommended Preventive Actions */}
            <div className="pt-2 border-t border-slate-200">
              <h3 className="text-xs font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-amber-600" />
                <span>Recommended Preventive &amp; Geotechnical Stabilization Actions</span>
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

      {/* Landslide Prediction History Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Landslide Prediction History Log ({landslideHistory.length} Records)</span>
            </h2>
            <p className="text-xs text-slate-500">
              Historical &amp; current-session simulated landslide susceptibility runs stored in the platform database
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <select
              aria-label="Filter landslide history by district"
              value={historyDistrictFilter}
              onChange={(e) => setHistoryDistrictFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="ALL">All Assam Districts</option>
              {uniqueDistrictNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter landslide history by risk category"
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
                <th className="py-2.5 px-3">Geographical Location</th>
                <th className="py-2.5 px-3 text-right">Susceptibility Score</th>
                <th className="py-2.5 px-3">Risk Category</th>
                <th className="py-2.5 px-3">Primary Risk Factors</th>
                <th className="py-2.5 px-3">Recommended Preventive Action</th>
                <th className="py-2.5 pl-3">Service Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {landslideHistory.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 pr-3 font-mono tabular-nums text-slate-700">
                    <div className="font-semibold text-slate-900">{item.id}</div>
                    <div className="text-[11px] text-slate-500">{item.predictedAt}</div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">{item.villageName}</div>
                    <div className="text-[11px] text-slate-500">{item.districtName}, Assam</div>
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
