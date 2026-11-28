import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CloudRain,
  Database,
  Droplets,
  ShieldAlert,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  DistrictRecord,
  NavigationPage,
  OpenMeteoTelemetryResponse,
  OpenMeteoWeatherRecord,
  TemporalWeatherClassification,
  VillageRecord,
} from '../types/disaster.ts';
import { syncAllAssamOpenMeteoWeather } from '../services/apiClient.ts';
import { WeatherMonitoringSection } from '../components/WeatherMonitoringSection.tsx';

interface WeatherTelemetryPageProps {
  districts: DistrictRecord[];
  villages: VillageRecord[];
  token: string | null;
  onNavigate: (page: NavigationPage) => void;
  onWeatherSynced: () => void;
}

export const WeatherTelemetryPage: React.FC<WeatherTelemetryPageProps> = ({
  districts,
  villages,
  token,
  onNavigate,
  onWeatherSynced,
}) => {
  const [telemetry, setTelemetry] = useState<OpenMeteoTelemetryResponse | null>(
    null
  );
  const [syncingAll, setSyncingAll] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [batchSyncBanner, setBatchSyncBanner] = useState<string | null>(null);

  const [recordClassFilter, setRecordClassFilter] = useState<
    'ALL' | TemporalWeatherClassification
  >('ALL');
  const [recordDistrictFilter, setRecordDistrictFilter] =
    useState<string>('ALL');

  const handleSyncAllDistricts = async () => {
    setSyncingAll(true);
    setError(null);
    setBatchSyncBanner(null);
    try {
      const result = await syncAllAssamOpenMeteoWeather(token);
      setBatchSyncBanner(
        `Synchronized ${result.syncedDistrictsCount} Assam districts (${result.liveSuccessCount} live Open-Meteo feeds). Stored timestamped Historical Observations, Current Conditions, and Forecasts in PostgreSQL.`
      );
      if (telemetry) {
        setTelemetry({
          ...telemetry,
          persistedRecords: result.records,
        });
      }
      onWeatherSynced();
    } catch (err: any) {
      setError(
        err.message || 'Failed to batch-synchronize Assam Open-Meteo telemetry.'
      );
    } finally {
      setSyncingAll(false);
    }
  };

  const filteredPersistedRecords = useMemo(() => {
    const all: OpenMeteoWeatherRecord[] = telemetry?.persistedRecords || [];
    return all.filter((rec) => {
      if (
        recordClassFilter !== 'ALL' &&
        rec.temporalClassification !== recordClassFilter
      ) {
        return false;
      }
      if (
        recordDistrictFilter !== 'ALL' &&
        rec.districtName !== recordDistrictFilter
      ) {
        return false;
      }
      return true;
    });
  }, [telemetry, recordClassFilter, recordDistrictFilter]);

  const formatMetric = (
    val: number | null | undefined,
    unit: string,
    fallbackText = 'Missing (null)'
  ) => {
    if (val === null || val === undefined || !Number.isFinite(val)) {
      return fallbackText;
    }
    return `${val} ${unit}`;
  };

  return (
    <div className="space-y-6">
      {/* Clean Institutional Module Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2.5">
          <CloudRain className="w-5 h-5 text-blue-600 shrink-0" />
          <span>
            Open-Meteo Weather Monitoring, ML Feature Preparation &amp;
            Timestamped Registry
          </span>
        </h1>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSyncAllDistricts}
            disabled={syncingAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <Database
              className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`}
            />
            <span>
              {syncingAll
                ? 'Syncing 10 Assam Districts...'
                : 'Sync All 10 Assam Districts to DB'}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center justify-between text-xs text-red-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
        </div>
      )}

      {batchSyncBanner && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{batchSyncBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setBatchSyncBanner(null)}
            className="text-emerald-700 hover:underline font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Primary Weather Monitoring Section (Starts with Guwahati 26.1445°N, 91.7362°E) */}
      <WeatherMonitoringSection
        districts={districts}
        villages={villages}
        token={token}
        compactMode={false}
        onTelemetryLoaded={setTelemetry}
      />

      {telemetry && (
        <>
          {/* Strict Three-Column Partition: 1. Historical Observations | 2. Current Conditions | 3. Weather Forecasts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* 1. HISTORICAL OBSERVATIONS */}
            <div className="bg-white border-2 border-teal-600/80 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-teal-50 text-teal-800 border border-teal-200 text-[11px] font-bold tracking-wide">
                    1. HISTORICAL OBSERVATIONS (PAST)
                  </span>
                  <span className="text-[11px] font-mono text-teal-700 font-semibold">
                    VERIFIED OBSERVED RAIN
                  </span>
                </div>

                <div className="text-xs text-slate-600 leading-relaxed">
                  Past hourly &amp; daily observations strictly prior to or at
                  synoptic cutoff (
                  <span className="font-mono">
                    {telemetry.historicalObservations.observationEndIso.replace(
                      'T',
                      ' '
                    )}
                  </span>
                  ). Eligible for hydrological and geotechnical model inputs.
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="p-3 bg-teal-50/50 border border-teal-200/80 rounded-lg">
                    <div className="text-[11px] text-slate-600">
                      Observed 24h Rainfall
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-teal-900 mt-0.5">
                      {formatMetric(
                        telemetry.historicalObservations
                          .observedRainfallLast24hMm,
                        'mm'
                      )}
                    </div>
                  </div>
                  <div className="p-3 bg-teal-50/50 border border-teal-200/80 rounded-lg">
                    <div className="text-[11px] text-slate-600">
                      Observed 72h Cumulative
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-teal-900 mt-0.5">
                      {formatMetric(
                        telemetry.historicalObservations
                          .observedRainfallLast72hMm,
                        'mm'
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs pt-1 border-t border-slate-100">
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Peak Hourly Observed Rain:
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatMetric(
                        telemetry.historicalObservations
                          .peakHourlyObservedRainMm,
                        'mm/hr'
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Mean Temperature (Past 72h):
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatMetric(
                        telemetry.historicalObservations.meanTemperaturePast72hC,
                        '°C'
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Mean Volumetric Soil Moisture:
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatMetric(
                        telemetry.historicalObservations
                          .meanSoilMoisturePast24hPct,
                        '%'
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('flood-prediction')}
                  className="flex-1 px-3 py-2 text-[11px] font-semibold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer text-center"
                >
                  Open Flood Prediction
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('landslide-prediction')}
                  className="flex-1 px-3 py-2 text-[11px] font-semibold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer text-center"
                >
                  Open Landslide Model
                </button>
              </div>
            </div>

            {/* 2. CURRENT SYNOPTIC CONDITIONS */}
            <div className="bg-white border-2 border-blue-600/80 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-bold tracking-wide">
                    2. CURRENT CONDITIONS (NOW)
                  </span>
                  <span className="text-[11px] font-mono text-blue-700 font-semibold flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>
                      {telemetry.currentConditions.observationTimeIso.replace(
                        'T',
                        ' '
                      )}
                    </span>
                  </span>
                </div>

                <div className="text-xs text-slate-600 leading-relaxed">
                  Real-time synoptic atmospheric &amp; surface state at{' '}
                  <strong>{telemetry.currentConditions.observationTimeIst}</strong>{' '}
                  ({telemetry.currentConditions.weatherSummary}).
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="p-3 bg-blue-50/50 border border-blue-200/80 rounded-lg">
                    <div className="text-[11px] text-slate-600 flex items-center gap-1">
                      <Thermometer className="w-3.5 h-3.5 text-blue-600" />
                      <span>Current Temperature</span>
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-blue-950 mt-0.5">
                      {formatMetric(
                        telemetry.currentConditions.temperatureC,
                        '°C'
                      )}
                    </div>
                  </div>
                  <div className="p-3 bg-blue-50/50 border border-blue-200/80 rounded-lg">
                    <div className="text-[11px] text-slate-600 flex items-center gap-1">
                      <Droplets className="w-3.5 h-3.5 text-blue-600" />
                      <span>Current Hour Rain</span>
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-blue-950 mt-0.5">
                      {formatMetric(
                        telemetry.currentConditions.currentHourObservedRainMm,
                        'mm'
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs pt-1 border-t border-slate-100">
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Relative Humidity (2m):
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatMetric(
                        telemetry.currentConditions.relativeHumidityPct,
                        '%'
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Wind Speed (10m):</span>
                    <span className="font-mono font-semibold text-slate-900 flex items-center gap-1">
                      <Wind className="w-3 h-3 text-slate-500" />
                      <span>
                        {formatMetric(
                          telemetry.currentConditions.windSpeedKmh,
                          'km/h'
                        )}
                      </span>
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Surface Soil Moisture (0–7cm):
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatMetric(
                        telemetry.currentConditions.soilMoisturePct,
                        '%'
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between">
                <span>
                  WMO Code: {telemetry.currentConditions.weatherCode ?? 'N/A'}
                </span>
                <span className="font-semibold text-blue-700">
                  {telemetry.currentConditions.weatherSummary}
                </span>
              </div>
            </div>

            {/* 3. WEATHER FORECASTS */}
            <div className="bg-white border-2 border-amber-500/90 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded-md bg-amber-50 text-amber-900 border border-amber-300 text-[11px] font-bold tracking-wide">
                    3. WEATHER FORECAST (+{telemetry.weatherForecasts.horizonDays}D)
                  </span>
                  <span className="text-[11px] font-mono text-red-700 font-bold">
                    NOT OBSERVED RAIN
                  </span>
                </div>

                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-950 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Guardrail:</strong>{' '}
                    {telemetry.weatherForecasts.usageWarning}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="p-3 bg-amber-50/40 border border-amber-200 rounded-lg">
                    <div className="text-[11px] text-slate-600">
                      Forecast Next 24h Precip
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-amber-900 mt-0.5">
                      {formatMetric(
                        telemetry.weatherForecasts.forecastPrecipitationNext24hMm,
                        'mm'
                      )}
                    </div>
                  </div>
                  <div className="p-3 bg-amber-50/40 border border-amber-200 rounded-lg">
                    <div className="text-[11px] text-slate-600">
                      Forecast Next 72h Precip
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums text-amber-900 mt-0.5">
                      {formatMetric(
                        telemetry.weatherForecasts.forecastPrecipitationNext72hMm,
                        'mm'
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs pt-1 border-t border-slate-100">
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Total {telemetry.weatherForecasts.horizonDays}-Day Forecast
                      Precip:
                    </span>
                    <span className="font-mono font-semibold text-amber-900">
                      {formatMetric(
                        telemetry.weatherForecasts
                          .forecastPrecipitation7dTotalMm,
                        'mm'
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">
                      Max Precipitation Probability:
                    </span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatMetric(
                        telemetry.weatherForecasts
                          .maxPrecipitationProbabilityPct,
                        '%'
                      )}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 text-[11px] text-amber-900 font-medium">
                Stored in DB with{' '}
                <code className="font-mono">observed_rainfall_mm = NULL</code>
              </div>
            </div>
          </div>

          {/* Timestamped Weather Records Database Ledger */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <Database className="w-4 h-4 text-blue-600" />
                  <span>
                    Persisted Timestamped Weather Records (PostgreSQL{' '}
                    <code className="text-xs font-mono text-slate-600">
                      open_meteo_weather_records
                    </code>
                    )
                  </span>
                </h2>
                <p className="text-xs text-slate-500">
                  Every stored record explicitly separates Observed Rainfall
                  columns from Forecast Precipitation columns.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={recordDistrictFilter}
                  onChange={(e) => setRecordDistrictFilter(e.target.value)}
                  className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="ALL">All Districts</option>
                  {districts.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name}
                    </option>
                  ))}
                </select>

                {(
                  [
                    { id: 'ALL', label: 'All Record Types' },
                    {
                      id: 'HISTORICAL_OBSERVATION',
                      label: 'Historical Observations',
                    },
                    { id: 'CURRENT_CONDITION', label: 'Current Conditions' },
                    {
                      id: 'WEATHER_FORECAST',
                      label: 'Weather Forecasts (Not Observed)',
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRecordClassFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                      recordClassFilter === tab.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2.5 pr-3">Temporal Classification</th>
                    <th className="py-2.5 px-3">Location &amp; Coordinates</th>
                    <th className="py-2.5 px-3">Observation / Forecast Window</th>
                    <th className="py-2.5 px-3 text-right">Temp (°C)</th>
                    <th className="py-2.5 px-3 text-right text-teal-800">
                      Observed Rain (24h / 72h)
                    </th>
                    <th className="py-2.5 px-3 text-right text-amber-800">
                      Forecast Precip (24h / 72h)
                    </th>
                    <th className="py-2.5 px-3">Source &amp; Missing Fields</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredPersistedRecords.map((rec) => {
                    const isForecast =
                      rec.temporalClassification === 'WEATHER_FORECAST';
                    const isHistorical =
                      rec.temporalClassification === 'HISTORICAL_OBSERVATION';
                    return (
                      <tr key={rec.recordId} className="hover:bg-slate-50">
                        <td className="py-3 pr-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded font-bold text-[10px] ${
                              isHistorical
                                ? 'bg-teal-50 text-teal-800 border border-teal-200'
                                : isForecast
                                ? 'bg-amber-50 text-amber-900 border border-amber-300'
                                : 'bg-blue-50 text-blue-800 border border-blue-200'
                            }`}
                          >
                            {rec.temporalClassification.replace(/_/g, ' ')}
                          </span>
                          <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                            {rec.recordId}
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">
                            {rec.locationName}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {rec.latitude.toFixed(4)}°N,{' '}
                            {rec.longitude.toFixed(4)}°E
                            {rec.elevationM !== null
                              ? ` · ${rec.elevationM}m`
                              : ''}
                          </div>
                        </td>

                        <td className="py-3 px-3 font-mono text-[11px] text-slate-700">
                          <div>Window: {rec.observationTimeIso}</div>
                          <div className="text-slate-400">
                            Stored:{' '}
                            {rec.fetchedAtIso.slice(0, 19).replace('T', ' ')}Z
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {rec.temperatureC !== null ? (
                            <strong>{rec.temperatureC}°C</strong>
                          ) : rec.temperatureMinC !== null &&
                            rec.temperatureMaxC !== null ? (
                            <span>
                              {rec.temperatureMinC}°–{rec.temperatureMaxC}°C
                            </span>
                          ) : (
                            <span className="text-slate-400">null</span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {isForecast ? (
                            <span className="text-slate-400 italic">
                              — (NWP Forecast Only)
                            </span>
                          ) : (
                            <span className="text-teal-800 font-semibold">
                              24h: {rec.observedRainfall24hMm ?? 'null'} mm · 72h:{' '}
                              {rec.observedRainfall72hMm ?? 'null'} mm
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {!isForecast ? (
                            <span className="text-slate-400 italic">
                              — (Observed Record)
                            </span>
                          ) : (
                            <span className="text-amber-800 font-semibold">
                              24h: {rec.forecastPrecipitation24hMm ?? 'null'} mm
                              · 72h: {rec.forecastPrecipitation72hMm ?? 'null'}{' '}
                              mm
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3">
                          <div className="text-slate-800 font-medium">
                            {rec.weatherSource}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {rec.weatherSummary} · Missing:{' '}
                            <span className="font-mono">{rec.missingFields}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
