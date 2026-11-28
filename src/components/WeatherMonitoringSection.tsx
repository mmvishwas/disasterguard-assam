import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  Calendar,
  CheckCircle2,
  Clock,
  CloudRain,
  Compass,
  Cpu,
  Droplets,
  Gauge,
  MapPin,
  RefreshCw,
  ShieldAlert,
  Thermometer,
  Wind,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DistrictRecord,
  OpenMeteoTelemetryResponse,
  VillageRecord,
} from '../types/disaster.ts';
import { fetchOpenMeteoWeather } from '../services/apiClient.ts';

interface WeatherMonitoringSectionProps {
  districts: DistrictRecord[];
  villages: VillageRecord[];
  token?: string | null;
  compactMode?: boolean;
  onTelemetryLoaded?: (telemetry: OpenMeteoTelemetryResponse) => void;
  onOpenFullWeatherPage?: () => void;
}

interface DistrictStationOption {
  key: string;
  districtId: string;
  districtName: string;
  locationName: string;
  riverBasin: string;
  latitude: number;
  longitude: number;
}

export const WeatherMonitoringSection: React.FC<WeatherMonitoringSectionProps> = ({
  districts,
  villages,
  token,
  compactMode = false,
  onTelemetryLoaded,
  onOpenFullWeatherPage,
}) => {
  // Build dynamic Assam district station options using actual district coordinates
  // Starting with Guwahati (Kamrup Metropolitan: 26.1445°N, 91.7362°E) and all monitored Assam districts
  const districtOptions = useMemo<DistrictStationOption[]>(() => {
    const guwahatiEntry: DistrictStationOption = {
      key: 'GUWAHATI_KAMRUP_M',
      districtId: 'DIST-KAMRUP-M',
      districtName: 'Kamrup Metropolitan (Guwahati)',
      locationName: 'Guwahati (Kamrup Metropolitan, Assam)',
      riverBasin: 'Brahmaputra South Bank & Hill Belt',
      latitude: 26.1445,
      longitude: 91.7362,
    };

    const otherDistricts = districts
      .filter((d) => d.id !== 'DIST-KAMRUP-M')
      .map((d) => ({
        key: d.id,
        districtId: d.id,
        districtName: d.name,
        locationName: `${d.name} District (${d.riverBasin})`,
        riverBasin: d.riverBasin,
        latitude: d.lat,
        longitude: d.lng,
      }));

    return [guwahatiEntry, ...otherDistricts];
  }, [districts]);

  const [selectedDistrictKey, setSelectedDistrictKey] = useState<string>(
    'GUWAHATI_KAMRUP_M'
  );
  const [selectedVillageId, setSelectedVillageId] = useState<string>('DISTRICT_HQ');
  const [activeLat, setActiveLat] = useState<number>(26.1445);
  const [activeLng, setActiveLng] = useState<number>(91.7362);
  const [activeLocationName, setActiveLocationName] = useState<string>(
    'Guwahati (Kamrup Metropolitan, Assam)'
  );
  const [activeDistrictId, setActiveDistrictId] = useState<string>('DIST-KAMRUP-M');
  const [activeDistrictName, setActiveDistrictName] = useState<string>(
    'Kamrup Metropolitan'
  );

  const [telemetry, setTelemetry] = useState<OpenMeteoTelemetryResponse | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isStaleByAge, setIsStaleByAge] = useState<boolean>(false);
  const [showMlFeatures, setShowMlFeatures] = useState<boolean>(!compactMode);

  // Filter villages belonging to the active district
  const districtVillages = useMemo(
    () => villages.filter((v) => v.districtId === activeDistrictId),
    [villages, activeDistrictId]
  );

  const executeBackendFetch = useCallback(
    async (params: {
      lat: number;
      lng: number;
      locationName: string;
      districtId: string;
      districtName: string;
      forceRefresh: boolean;
    }) => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetchOpenMeteoWeather(
          {
            lat: params.lat,
            lng: params.lng,
            locationName: params.locationName,
            districtId: params.districtId,
            districtName: params.districtName,
            pastDays: 3,
            forecastDays: 7,
            persist: true,
            refresh: params.forceRefresh,
          },
          token
        );
        setTelemetry(response);
        setIsStaleByAge(false);
        if (onTelemetryLoaded) {
          onTelemetryLoaded(response);
        }
      } catch (err: any) {
        setError(
          err.message ||
            'Unable to fetch weather data from /api/weather. Please check network connectivity and retry.'
        );
      } finally {
        setLoading(false);
      }
    },
    [token, onTelemetryLoaded]
  );

  // Initial fetch on mount
  useEffect(() => {
    executeBackendFetch({
      lat: activeLat,
      lng: activeLng,
      locationName: activeLocationName,
      districtId: activeDistrictId,
      districtName: activeDistrictName,
      forceRefresh: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Monitor age of fetched data to surface a stale-data state if older than 5 minutes
  useEffect(() => {
    if (!telemetry?.sourceMetadata?.fetchedAtIso) return;
    const timer = setInterval(() => {
      const fetchedMs = Date.parse(telemetry.sourceMetadata.fetchedAtIso);
      if (Number.isFinite(fetchedMs) && Date.now() - fetchedMs > 5 * 60 * 1000) {
        setIsStaleByAge(true);
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [telemetry?.sourceMetadata?.fetchedAtIso]);

  // Handle changing Assam District selector -> updates actual coordinates and calls backend API
  const handleDistrictChange = (newDistrictKey: string) => {
    setSelectedDistrictKey(newDistrictKey);
    setSelectedVillageId('DISTRICT_HQ');

    const chosen = districtOptions.find((d) => d.key === newDistrictKey);
    if (!chosen) return;

    setActiveLat(chosen.latitude);
    setActiveLng(chosen.longitude);
    setActiveLocationName(chosen.locationName);
    setActiveDistrictId(chosen.districtId);
    setActiveDistrictName(chosen.districtName);

    executeBackendFetch({
      lat: chosen.latitude,
      lng: chosen.longitude,
      locationName: chosen.locationName,
      districtId: chosen.districtId,
      districtName: chosen.districtName,
      forceRefresh: false,
    });
  };

  // Handle changing Sentinel Village selector within the district -> updates actual coordinates and calls backend API
  const handleVillageChange = (newVillageId: string) => {
    setSelectedVillageId(newVillageId);
    if (newVillageId === 'DISTRICT_HQ') {
      const chosen = districtOptions.find((d) => d.key === selectedDistrictKey);
      if (!chosen) return;
      setActiveLat(chosen.latitude);
      setActiveLng(chosen.longitude);
      setActiveLocationName(chosen.locationName);
      executeBackendFetch({
        lat: chosen.latitude,
        lng: chosen.longitude,
        locationName: chosen.locationName,
        districtId: chosen.districtId,
        districtName: chosen.districtName,
        forceRefresh: false,
      });
      return;
    }

    const vil = villages.find((v) => v.id === newVillageId);
    if (vil) {
      const nextLocName = `${vil.name} (${vil.districtName})`;
      setActiveLat(vil.lat);
      setActiveLng(vil.lng);
      setActiveLocationName(nextLocName);
      setActiveDistrictId(vil.districtId);
      setActiveDistrictName(vil.districtName);
      executeBackendFetch({
        lat: vil.lat,
        lng: vil.lng,
        locationName: nextLocName,
        districtId: vil.districtId,
        districtName: vil.districtName,
        forceRefresh: false,
      });
    }
  };

  const handleRefreshClick = () => {
    executeBackendFetch({
      lat: activeLat,
      lng: activeLng,
      locationName: activeLocationName,
      districtId: activeDistrictId,
      districtName: activeDistrictName,
      forceRefresh: true,
    });
  };

  // 1. Hourly Rainfall Chart Data (-24h Observed to +24h Forecast around cutoff)
  const hourlyChartData = useMemo(() => {
    if (!telemetry?.hourlyTimeline?.length) return [];
    const list = telemetry.hourlyTimeline;
    const cutoffIdx = list.findIndex(
      (pt) => pt.temporalClassification === 'CURRENT_CONDITION'
    );
    const sliced =
      cutoffIdx === -1
        ? list.slice(0, 48)
        : list.slice(
            Math.max(0, cutoffIdx - 24),
            Math.min(list.length, cutoffIdx + 24)
          );
    return sliced.map((pt) => ({
      ...pt,
      shortHour: pt.timeIso.slice(5, 16).replace('T', ' '),
    }));
  }, [telemetry]);

  const cutoffShortLabel = useMemo(() => {
    const pt = hourlyChartData.find(
      (p) => p.temporalClassification === 'CURRENT_CONDITION'
    );
    return pt?.shortHour;
  }, [hourlyChartData]);

  // 2. Seven-Day Forecast Chart Data (Current Day + Next 6 Forecast Days)
  const sevenDayForecastData = useMemo(() => {
    if (!telemetry?.dailyTimeline?.length) return [];
    const forecastDays = telemetry.dailyTimeline.filter(
      (d) => d.temporalClassification !== 'HISTORICAL_OBSERVATION'
    );
    return (forecastDays.length > 0
      ? forecastDays.slice(0, 7)
      : telemetry.dailyTimeline.slice(-7)
    ).map((d) => ({
      ...d,
      shortDate: d.dateIso.slice(5),
      forecastRainDisplay: d.forecastPrecipitationSumMm ?? 0,
    }));
  }, [telemetry]);

  // 3. Historical vs. Forecast Rainfall Comparison Data (24h Window & 72h Window)
  const historicalVsForecastComparison = useMemo(() => {
    if (!telemetry) return [];
    const obs24 =
      telemetry.historicalObservations.observedRainfallLast24hMm ?? 0;
    const fcst24 =
      telemetry.weatherForecasts.forecastPrecipitationNext24hMm ?? 0;
    const obs72 =
      telemetry.historicalObservations.observedRainfallLast72hMm ?? 0;
    const fcst72 =
      telemetry.weatherForecasts.forecastPrecipitationNext72hMm ?? 0;

    return [
      {
        windowLabel: '24-Hour Window (Past 24h vs Next 24h)',
        historicalObservedMm: obs24,
        weatherForecastMm: fcst24,
      },
      {
        windowLabel: '72-Hour Window (Past 72h vs Next 72h)',
        historicalObservedMm: obs72,
        weatherForecastMm: fcst72,
      },
    ];
  }, [telemetry]);

  const isStaleState =
    isStaleByAge ||
    telemetry?.sourceMetadata?.cacheStatus === 'STALE_REAL_CACHE_ON_ERROR' ||
    telemetry?.sourceMetadata?.apiStatus === 'DEGRADED_FALLBACK';

  const formatMetric = (
    val: number | null | undefined,
    unit: string,
    missingText = 'N/A (null)'
  ) => {
    if (val === null || val === undefined || !Number.isFinite(val)) {
      return missingText;
    }
    return `${val} ${unit}`;
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-6">
      {/* Header Bar: Title, Data Source Attribution, Observation/Forecast Timestamp & Refresh Button */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-bold text-slate-900 font-display flex items-center gap-2">
              <CloudRain className="w-5 h-5 text-blue-600 shrink-0" />
              <span>
                Assam Real-Time Weather &amp; Rainfall Monitoring Dashboard
              </span>
            </h2>
            {telemetry && (
              <span
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${
                  !isStaleState
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-900 border-amber-300'
                }`}
              >
                {!isStaleState ? 'LIVE OPEN-METEO API' : 'STALE / CACHED DATA'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            <span>
              Data Source:{' '}
              <strong className="text-slate-700">
                {telemetry?.sourceMetadata?.providerName ||
                  'Open-Meteo Weather Forecast API (https://api.open-meteo.com/v1/forecast)'}
              </strong>
            </span>
            {telemetry && (
              <>
                <span>·</span>
                <span className="font-mono">
                  Observation Cutoff:{' '}
                  <strong className="text-teal-800">
                    {telemetry.sourceMetadata.synopticObservationTimeIst}
                  </strong>
                </span>
                <span>·</span>
                <span className="font-mono">
                  Last Updated:{' '}
                  <strong className="text-slate-800">
                    {telemetry.sourceMetadata.fetchedAtIst}
                  </strong>
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {compactMode && onOpenFullWeatherPage && (
            <button
              type="button"
              onClick={onOpenFullWeatherPage}
              className="px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
            >
              Open Full Weather Workspace
            </button>
          )}

          <button
            type="button"
            onClick={handleRefreshClick}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            <span>{loading ? 'Refreshing...' : 'Refresh Weather'}</span>
          </button>
        </div>
      </div>

      {/* 1. Location Selector for Assam Districts & Villages + Active Coordinates */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs items-end">
        <div className="md:col-span-4">
          <label
            htmlFor="weather-district-selector"
            className="block font-semibold text-slate-700 mb-1"
          >
            1. Select Assam District (Changes API Coordinates)
          </label>
          <select
            id="weather-district-selector"
            value={selectedDistrictKey}
            onChange={(e) => handleDistrictChange(e.target.value)}
            disabled={loading}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {districtOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.districtName} — ({opt.latitude.toFixed(4)}°N,{' '}
                {opt.longitude.toFixed(4)}°E)
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4">
          <label
            htmlFor="weather-village-selector"
            className="block font-semibold text-slate-700 mb-1"
          >
            Sentinel Village / Sub-Basin Station
          </label>
          <select
            id="weather-village-selector"
            value={selectedVillageId}
            onChange={(e) => handleVillageChange(e.target.value)}
            disabled={loading}
            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            <option value="DISTRICT_HQ">
              District Headquarters ({activeLat.toFixed(4)}°N,{' '}
              {activeLng.toFixed(4)}°E)
            </option>
            {districtVillages.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.lat.toFixed(4)}°N, {v.lng.toFixed(4)}°E)
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4 p-2.5 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
              <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate font-semibold text-slate-800">
                {telemetry?.location?.locationName || activeLocationName}
              </span>
            </div>
            <div className="font-mono text-[11px] text-blue-700 mt-0.5">
              Req: {activeLat.toFixed(4)}°N, {activeLng.toFixed(4)}°E
              {telemetry
                ? ` → Grid: ${telemetry.location.resolvedLat.toFixed(2)}°N, ${telemetry.location.resolvedLng.toFixed(2)}°E (${telemetry.location.elevationM ?? '—'}m)`
                : ''}
            </div>
          </div>
          {loading && (
            <span className="px-2 py-1 rounded bg-blue-50 text-blue-700 font-semibold text-[10px] shrink-0">
              Loading...
            </span>
          )}
        </div>
      </div>

      {/* Stale-Data State Warning Banner */}
      {isStaleState && telemetry && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              <strong>Stale Weather Telemetry Notice:</strong>{' '}
              {telemetry.sourceMetadata.fallbackReason ||
                `This weather snapshot was fetched at ${telemetry.sourceMetadata.fetchedAtIst} (> 5 minutes ago). Click Refresh Weather to query live Open-Meteo readings.`}
            </span>
          </div>
          <button
            type="button"
            onClick={handleRefreshClick}
            disabled={loading}
            className="px-3 py-1.5 font-semibold bg-white border border-amber-300 rounded-lg hover:bg-amber-100 cursor-pointer shrink-0"
          >
            Refresh Now
          </button>
        </div>
      )}

      {/* Error State Banner */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs text-red-900">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <div>
              <div className="font-bold">
                Backend Weather API Error (No Fabricated Values Displayed)
              </div>
              <div className="text-red-700 mt-0.5">{error}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRefreshClick}
            className="px-3.5 py-1.5 font-semibold bg-white border border-red-200 rounded-lg hover:bg-red-100 shrink-0 cursor-pointer"
          >
            Retry Request
          </button>
        </div>
      )}

      {/* Loading State Skeleton */}
      {loading && !telemetry && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 bg-slate-100 border border-slate-200 rounded-xl animate-pulse"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <div className="h-72 bg-slate-100 border border-slate-200 rounded-xl animate-pulse" />
            <div className="h-72 bg-slate-100 border border-slate-200 rounded-xl animate-pulse" />
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && !telemetry && !error && (
        <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-xl space-y-2">
          <CloudRain className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-slate-800">
            No Weather Telemetry Loaded
          </div>
          <p className="text-xs text-slate-500">
            Select an Assam district above or click Refresh Weather to query the
            Open-Meteo backend service.
          </p>
        </div>
      )}

      {/* Dynamic Weather Dashboard Content */}
      {telemetry && (
        <>
          {/* 2, 3 & 4: Current Weather Metrics + Historical 24h & 72h Observed Rainfall (6 Cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            {/* Card 1: Current Temperature & Weather Condition */}
            <div className="p-4 bg-blue-50/40 border border-blue-200 rounded-xl flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">
                  CURRENT OBSERVED
                </span>
                <Thermometer className="w-4 h-4 text-blue-600" />
              </div>
              <div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {formatMetric(telemetry.currentConditions.temperatureC, '°C')}
                </div>
                <div className="text-xs font-semibold text-blue-900 mt-0.5 truncate">
                  {telemetry.currentConditions.weatherSummary}
                </div>
              </div>
              <div className="text-[11px] text-slate-500 border-t border-blue-200/60 pt-1.5 flex justify-between">
                <span>Feels like:</span>
                <span className="font-mono font-semibold text-slate-700">
                  {formatMetric(
                    telemetry.currentConditions.apparentTemperatureC,
                    '°C'
                  )}
                </span>
              </div>
            </div>

            {/* Card 2: Relative Humidity & Wind Speed */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 font-bold text-[10px]">
                  CURRENT OBSERVED
                </span>
                <Droplets className="w-4 h-4 text-cyan-600" />
              </div>
              <div>
                <div className="text-xs text-slate-500">
                  Relative Humidity (2m)
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {formatMetric(
                    telemetry.currentConditions.relativeHumidityPct,
                    '%'
                  )}
                </div>
              </div>
              <div className="text-[11px] text-slate-600 border-t border-slate-200 pt-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1">
                  <Wind className="w-3 h-3 text-slate-500" />
                  <span>Wind (10m):</span>
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {formatMetric(
                    telemetry.currentConditions.windSpeedKmh,
                    'km/h'
                  )}
                </span>
              </div>
            </div>

            {/* Card 3: Current Precipitation & Surface Soil Moisture */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 font-bold text-[10px]">
                  CURRENT OBSERVED
                </span>
                <Gauge className="w-4 h-4 text-indigo-600" />
              </div>
              <div>
                <div className="text-xs text-slate-500">
                  Current Precipitation
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {formatMetric(
                    telemetry.currentConditions.currentHourPrecipitationMm,
                    'mm'
                  )}
                </div>
              </div>
              <div className="text-[11px] text-slate-600 border-t border-slate-200 pt-1.5 flex justify-between">
                <span>Soil Moisture (0–7cm):</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatMetric(
                    telemetry.currentConditions.soilMoisturePct,
                    '%'
                  )}
                </span>
              </div>
            </div>

            {/* Card 4: Historical Observed Rainfall (Last 24 Hours) */}
            <div className="p-4 bg-teal-50/60 border border-teal-300 rounded-xl flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-900 font-bold text-[10px]">
                  HISTORICAL OBSERVED
                </span>
                <Clock className="w-4 h-4 text-teal-700" />
              </div>
              <div>
                <div className="text-xs font-medium text-teal-900">
                  Observed Rain (Last 24h)
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-teal-950">
                  {formatMetric(
                    telemetry.historicalObservations.observedRainfallLast24hMm,
                    'mm'
                  )}
                </div>
              </div>
              <div className="text-[11px] text-teal-800 border-t border-teal-200 pt-1.5 flex justify-between">
                <span>Peak 1h Intensity:</span>
                <span className="font-mono font-bold">
                  {formatMetric(
                    telemetry.historicalObservations.peakHourlyObservedRainMm,
                    'mm/hr'
                  )}
                </span>
              </div>
            </div>

            {/* Card 5: Historical Observed Rainfall (Last 72 Hours) */}
            <div className="p-4 bg-teal-50/60 border border-teal-300 rounded-xl flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-900 font-bold text-[10px]">
                  HISTORICAL OBSERVED
                </span>
                <CheckCircle2 className="w-4 h-4 text-teal-700" />
              </div>
              <div>
                <div className="text-xs font-medium text-teal-900">
                  Observed Rain (Last 72h)
                </div>
                <div className="text-2xl font-bold font-mono tabular-nums text-teal-950">
                  {formatMetric(
                    telemetry.historicalObservations.observedRainfallLast72hMm,
                    'mm'
                  )}
                </div>
              </div>
              <div className="text-[11px] text-teal-800 border-t border-teal-200 pt-1.5 flex justify-between">
                <span>Mean Past Soil Sat:</span>
                <span className="font-mono font-bold">
                  {formatMetric(
                    telemetry.historicalObservations
                      .meanSoilMoisturePast24hPct,
                    '%'
                  )}
                </span>
              </div>
            </div>

            {/* Card 6: Forecast Precipitation Summary (Strictly Labelled Forecast) */}
            <div className="p-4 bg-amber-50/60 border border-amber-300 rounded-xl flex flex-col justify-between space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-amber-200/80 text-amber-950 font-bold text-[10px]">
                  NWP FORECAST ONLY
                </span>
                <Compass className="w-4 h-4 text-amber-700" />
              </div>
              <div>
                <div className="text-xs font-medium text-amber-950">
                  Forecast Next 24h / 72h
                </div>
                <div className="text-lg font-bold font-mono tabular-nums text-amber-950 mt-0.5">
                  24h:{' '}
                  {formatMetric(
                    telemetry.weatherForecasts.forecastPrecipitationNext24hMm,
                    'mm'
                  )}{' '}
                  · 72h:{' '}
                  {formatMetric(
                    telemetry.weatherForecasts.forecastPrecipitationNext72hMm,
                    'mm'
                  )}
                </div>
              </div>
              <div className="text-[10px] text-amber-900 border-t border-amber-200 pt-1.5 font-semibold">
                Never counted as observed rainfall
              </div>
            </div>
          </div>

          {/* 5 & 6: Hourly Rainfall Chart + Seven-Day Forecast Chart */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {/* 5. Hourly Rainfall Chart (Observed vs Forecast Split) */}
            <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 font-display">
                    5. Hourly Rainfall &amp; Temperature Chart (Observed vs.
                    Forecast)
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px]">
                  Cutoff: {telemetry.sourceMetadata.synopticObservationTimeIso}
                </span>
              </div>

              {hourlyChartData.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  No hourly data points available for this coordinate.
                </div>
              ) : (
                <div className="h-64 min-h-[256px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                    <ComposedChart
                      data={hourlyChartData}
                      margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="shortHour"
                        tick={{ fontSize: 10, fill: '#64748b' }}
                        interval={5}
                      />
                      <YAxis
                        yAxisId="rain"
                        orientation="left"
                        tick={{ fontSize: 11, fill: '#0f766e' }}
                        label={{
                          value: 'Rain (mm/hr)',
                          angle: -90,
                          position: 'insideLeft',
                          style: { fontSize: 10, fill: '#0f766e' },
                        }}
                      />
                      <YAxis
                        yAxisId="temp"
                        orientation="right"
                        tick={{ fontSize: 11, fill: '#2563eb' }}
                        domain={['auto', 'auto']}
                        label={{
                          value: 'Temp (°C)',
                          angle: 90,
                          position: 'insideRight',
                          style: { fontSize: 10, fill: '#2563eb' },
                        }}
                      />
                      <Tooltip
                        contentStyle={{
                          fontSize: '12px',
                          borderRadius: '8px',
                          borderColor: '#cbd5e1',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      {cutoffShortLabel && (
                        <ReferenceLine
                          x={cutoffShortLabel}
                          yAxisId="rain"
                          stroke="#dc2626"
                          strokeDasharray="4 4"
                          label={{
                            value: 'Observation Cutoff',
                            position: 'top',
                            fill: '#dc2626',
                            fontSize: 10,
                          }}
                        />
                      )}
                      <Bar
                        yAxisId="rain"
                        dataKey="observedRainMm"
                        name="Historical Observed Rain (mm)"
                        fill="#0d9488"
                        radius={[2, 2, 0, 0]}
                      />
                      <Bar
                        yAxisId="rain"
                        dataKey="forecastPrecipitationMm"
                        name="Forecast Precip (mm) [Not Observed]"
                        fill="#f59e0b"
                        radius={[2, 2, 0, 0]}
                      />
                      <Line
                        yAxisId="temp"
                        type="monotone"
                        dataKey="temperatureC"
                        name="Temperature (°C)"
                        stroke="#2563eb"
                        strokeWidth={2}
                        dot={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* 6. Seven-Day Forecast Chart */}
            <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 font-display">
                    6. Seven-Day Weather Forecast Chart (Precipitation, Prob %
                    &amp; Temp)
                  </h3>
                </div>
                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 text-[10px] font-bold">
                  7-DAY FORECAST PROJECTION
                </span>
              </div>

              {sevenDayForecastData.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-xs text-slate-400">
                  No 7-day forecast summary available.
                </div>
              ) : (
                <div className="h-64 min-h-[256px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={220}>
                    <ComposedChart
                      data={sevenDayForecastData}
                      margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis
                        dataKey="shortDate"
                        tick={{ fontSize: 11, fill: '#475569' }}
                      />
                      <YAxis
                        yAxisId="rain"
                        orientation="left"
                        tick={{ fontSize: 11, fill: '#d97706' }}
                        label={{
                          value: 'Forecast mm',
                          angle: -90,
                          position: 'insideLeft',
                          style: { fontSize: 10, fill: '#d97706' },
                        }}
                      />
                      <YAxis
                        yAxisId="temp"
                        orientation="right"
                        tick={{ fontSize: 11, fill: '#1d4ed8' }}
                        domain={[0, 100]}
                        label={{
                          value: 'Temp (°C) / Prob (%)',
                          angle: 90,
                          position: 'insideRight',
                          style: { fontSize: 10, fill: '#1d4ed8' },
                        }}
                      />
                      <Tooltip
                        contentStyle={{
                          fontSize: '12px',
                          borderRadius: '8px',
                          borderColor: '#cbd5e1',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        yAxisId="rain"
                        dataKey="forecastRainDisplay"
                        name="Daily Forecast Precipitation (mm)"
                        fill="#f59e0b"
                        radius={[4, 4, 0, 0]}
                      />
                      <Line
                        yAxisId="temp"
                        type="monotone"
                        dataKey="precipitationProbabilityMaxPct"
                        name="Max Precip Probability (%)"
                        stroke="#6366f1"
                        strokeDasharray="3 3"
                        strokeWidth={2}
                      />
                      <Line
                        yAxisId="temp"
                        type="monotone"
                        dataKey="temperatureMaxC"
                        name="Max Temp (°C)"
                        stroke="#dc2626"
                        strokeWidth={2}
                      />
                      <Line
                        yAxisId="temp"
                        type="monotone"
                        dataKey="temperatureMinC"
                        name="Min Temp (°C)"
                        stroke="#2563eb"
                        strokeWidth={2}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* 7. Historical Versus Forecast Rainfall Comparison Section */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 font-display flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-teal-700" />
                  <span>
                    7. Historical Observed vs. Forecast Rainfall Comparison (
                    {telemetry.location.locationName})
                  </span>
                </h3>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="px-2.5 py-0.5 rounded bg-teal-100 text-teal-900 font-semibold">
                  Teal = Historical Observed
                </span>
                <span className="px-2.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                  Amber = Weather Forecast
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              {/* Comparison Bar Chart */}
              <div className="lg:col-span-6 h-52 min-h-[208px] min-w-0 bg-white border border-slate-200 rounded-xl p-3">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={180}>
                  <BarChart
                    data={historicalVsForecastComparison}
                    margin={{ top: 8, right: 16, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="windowLabel"
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#475569' }}
                      label={{
                        value: 'mm',
                        angle: -90,
                        position: 'insideLeft',
                        style: { fontSize: 10, fill: '#475569' },
                      }}
                    />
                    <Tooltip
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '8px',
                        borderColor: '#cbd5e1',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="historicalObservedMm"
                      name="Historical Observed Rainfall (mm)"
                      fill="#0d9488"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="weatherForecastMm"
                      name="Projected Forecast Precip (mm) [Not Observed]"
                      fill="#f59e0b"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Side-by-Side Comparison Ledger Cards */}
              <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 bg-white border border-teal-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-teal-900">
                      24-Hour Comparison
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      -24h Obs vs +24h Fcst
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline border-b border-slate-100 pb-1.5">
                    <span className="text-slate-600">
                      Past 24h Observed Rain:
                    </span>
                    <span className="text-base font-bold font-mono text-teal-800">
                      {formatMetric(
                        telemetry.historicalObservations
                          .observedRainfallLast24hMm,
                        'mm'
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline">
                    <span className="text-slate-600">
                      Next 24h Forecast Precip:
                    </span>
                    <span className="text-base font-bold font-mono text-amber-800">
                      {formatMetric(
                        telemetry.weatherForecasts
                          .forecastPrecipitationNext24hMm,
                        'mm'
                      )}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 bg-white border border-amber-200 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">
                      72-Hour Comparison
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      -72h Obs vs +72h Fcst
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline border-b border-slate-100 pb-1.5">
                    <span className="text-slate-600">
                      Past 72h Observed Rain:
                    </span>
                    <span className="text-base font-bold font-mono text-teal-800">
                      {formatMetric(
                        telemetry.historicalObservations
                          .observedRainfallLast72hMm,
                        'mm'
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline">
                    <span className="text-slate-600">
                      Next 72h Forecast Precip:
                    </span>
                    <span className="text-base font-bold font-mono text-amber-800">
                      {formatMetric(
                        telemetry.weatherForecasts
                          .forecastPrecipitationNext72hMm,
                        'mm'
                      )}
                    </span>
                  </div>
                </div>

                <div className="sm:col-span-2 p-2.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-600 flex items-center justify-between">
                  <span>
                    <strong>Observation Window:</strong>{' '}
                    {telemetry.historicalObservations.observationStartIso.replace(
                      'T',
                      ' '
                    )}{' '}
                    to{' '}
                    {telemetry.historicalObservations.observationEndIso.replace(
                      'T',
                      ' '
                    )}
                  </span>
                  <span>
                    <strong>Forecast Window:</strong>{' '}
                    {telemetry.weatherForecasts.forecastStartIso.replace(
                      'T',
                      ' '
                    )}{' '}
                    to{' '}
                    {telemetry.weatherForecasts.forecastEndIso.replace('T', ' ')}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Seven-Day Weather Forecast Day-by-Day Strip */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 font-display flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-600" />
                <span>
                  Seven-Day Daily Weather Forecast Breakdown (
                  {telemetry.location.locationName})
                </span>
              </h3>
              <span className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded font-medium">
                Explicitly labeled: Today (Observed + Forecast) vs. Future NWP
                Forecast Days
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {sevenDayForecastData.map((day, idx) => {
                const isToday =
                  day.temporalClassification === 'CURRENT_CONDITION';
                return (
                  <div
                    key={day.dateIso}
                    className={`p-3 rounded-xl border text-xs flex flex-col justify-between space-y-2 ${
                      isToday
                        ? 'bg-blue-50/40 border-blue-300'
                        : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono font-bold text-slate-900">
                          {day.shortDate}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            isToday
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {isToday ? 'TODAY' : `FORECAST +${idx}D`}
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-slate-700 mt-1 truncate">
                        {day.weatherLabel}
                      </div>
                    </div>

                    <div className="space-y-1 pt-1 border-t border-slate-200/80 font-mono text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Temp:</span>
                        <span className="font-bold text-slate-900">
                          {day.temperatureMinC ?? '—'}° /{' '}
                          {day.temperatureMaxC ?? '—'}°C
                        </span>
                      </div>
                      {day.observedRainfallSumMm !== null && (
                        <div className="flex justify-between text-teal-800">
                          <span>Obs Rain:</span>
                          <span className="font-bold">
                            {day.observedRainfallSumMm} mm
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-amber-900">
                        <span>Fcst Rain:</span>
                        <span className="font-bold">
                          {day.forecastPrecipitationSumMm ?? 0} mm
                        </span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Prob / Wind:</span>
                        <span>
                          {day.precipitationProbabilityMaxPct ?? '—'}% ·{' '}
                          {day.windSpeedMaxKmh ?? '—'}km/h
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>


        </>
      )}
    </section>
  );
};
