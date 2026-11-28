import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  Legend,
  Cell,
  ReferenceLine,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  CloudRain,
  Compass,
  MapPin,
  Mountain,
  PackageCheck,
  ShieldAlert,
  Users,
} from 'lucide-react';
import {
  DashboardSummaryResponse,
  NavigationPage,
  RiskLevel,
} from '../types/disaster.ts';
import {
  buildFilteredDashboardModel,
  DashboardFilterState,
} from '../services/demoDataService.ts';
import { AssamLeafletMap } from '../components/AssamLeafletMap.tsx';
import { WeatherMonitoringSection } from '../components/WeatherMonitoringSection.tsx';

interface OverviewDashboardProps {
  data: DashboardSummaryResponse;
  onNavigate: (page: NavigationPage) => void;
  onApproveAlert: (alertId: string) => Promise<void>;
}

function getRiskTextStyle(level: RiskLevel): string {
  switch (level) {
    case 'CRITICAL':
      return 'text-red-700 font-semibold';
    case 'HIGH':
      return 'text-amber-700 font-semibold';
    case 'MODERATE':
      return 'text-blue-700 font-medium';
    case 'LOW':
    default:
      return 'text-emerald-700 font-medium';
  }
}

function getRiskBarColor(level: RiskLevel): string {
  switch (level) {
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

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  data,
  onNavigate,
  onApproveAlert,
}) => {
  const [filters, setFilters] = useState<DashboardFilterState>({
    districtName: 'ALL',
    hazardType: 'ALL',
    dateFilter: 'ALL_DATES',
  });
  const [approvingId, setApprovingId] = useState<string | null>(null);

  // Retrieve all filtered dashboard metrics, charts, events, alerts, and resources from the dedicated demo data service
  const viewModel = useMemo(
    () => buildFilteredDashboardModel(data, filters),
    [data, filters]
  );

  const {
    kpis,
    filteredDistricts,
    filteredVillages,
    filteredAlerts,
    filteredEvents,
    filteredReliefCentres,
    filteredResources,
    rainfallTrendData,
    floodDistributionData,
    landslideDistributionData,
    riskTierBreakdown,
    filterMetadata,
  } = viewModel;

  const handleResetFilters = () => {
    setFilters({
      districtName: 'ALL',
      hazardType: 'ALL',
      dateFilter: 'ALL_DATES',
    });
  };

  const handleQuickApprove = async (id: string) => {
    setApprovingId(id);
    try {
      await onApproveAlert(id);
    } finally {
      setApprovingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Operational Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 font-display tracking-tight">
            Assam Emergency Operations Command Dashboard
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('weather-telemetry')}
            className="px-4 py-2 text-xs font-medium text-teal-900 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Weather Monitoring
          </button>
          <button
            type="button"
            onClick={() => onNavigate('flood-prediction')}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Flood Prediction
          </button>
          <button
            type="button"
            onClick={() => onNavigate('landslide-prediction')}
            className="px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Landslide Model
          </button>
          <button
            type="button"
            onClick={() => onNavigate('resource-allocation')}
            className="px-4 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Allocate Relief
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ai-assistant')}
            className="px-4 py-2 text-xs font-medium text-blue-700 border border-blue-200 bg-blue-50/60 hover:bg-blue-100/70 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Gemini AI Brief
          </button>
        </div>
      </div>



      {/* Live Open-Meteo Weather Monitoring Section (Starts with Guwahati 26.1445°N, 91.7362°E) */}
      <WeatherMonitoringSection
        districts={data.districts}
        villages={data.villages}
        compactMode={true}
        onOpenFullWeatherPage={() => onNavigate('weather-telemetry')}
      />

      {/* Assam Disaster Monitoring Map + Latest Alerts Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Interactive Assam GIS Monitoring Map */}
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display">
                  Assam Disaster Monitoring Map (Districts, Villages &amp; Relief Shelters)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('gis-map')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap"
              >
                <span>Expand GIS Workspace</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <AssamLeafletMap
              districts={filteredDistricts.length > 0 ? filteredDistricts : data.districts}
              villages={filteredVillages}
              reliefCentres={filteredReliefCentres}
              heightClass="h-[430px]"
              showControls={true}
            />
          </div>
        </div>

        {/* Latest Alerts Panel */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display">
                  Latest Early Warnings &amp; Alerts
                </h2>
                <p className="text-xs text-slate-500">
                  Simulated warning feed · Officer approval workflow
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('alerts')}
                className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                All Alerts ({filteredAlerts.length})
              </button>
            </div>

            {filteredAlerts.length > 0 ? (
              <div className="divide-y divide-slate-200 mt-2">
                {filteredAlerts.slice(0, 4).map((alert) => (
                  <div key={alert.id} className="py-3.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>
                        <strong className={getRiskTextStyle(alert.severity)}>
                          {alert.severity}
                        </strong>{' '}
                        · {alert.hazardType} · {alert.dataSource}
                      </span>
                      <span className="font-mono tabular-nums">{alert.issuedAt}</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 leading-snug">
                      {alert.title}
                    </div>
                    <div className="text-xs text-slate-600 line-clamp-2">{alert.reason}</div>
                    <div className="flex items-center justify-between pt-1 text-xs text-slate-500">
                      <span>
                        {alert.villageName}, {alert.districtName} ·{' '}
                        {alert.status === 'ACTIVE_VERIFIED' ? (
                          <span className="text-emerald-700 font-medium">Verified Broadcast</span>
                        ) : (
                          <span className="text-amber-700 font-medium">Pending Approval</span>
                        )}
                      </span>
                      {alert.status === 'PENDING_APPROVAL' && (
                        <button
                          type="button"
                          disabled={approvingId === alert.id}
                          onClick={() => handleQuickApprove(alert.id)}
                          className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          {approvingId === alert.id ? 'Approving...' : 'Approve'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center space-y-2">
                <ShieldAlert className="w-7 h-7 text-slate-400 mx-auto" />
                <div className="text-xs font-semibold text-slate-700">
                  No Simulated Alerts Match Current Filter
                </div>
                <p className="text-xs text-slate-500">
                  Try selecting &ldquo;All Assam Districts&rdquo; or &ldquo;7-Day Monsoon Window&rdquo;.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                >
                  Reset Filters
                </button>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span>Classification: SIMULATED PROTOTYPE</span>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-blue-600 font-medium hover:underline"
            >
              Draft Simulated Warning →
            </button>
          </div>
        </div>
      </div>

      {/* Three Dedicated Analytics Charts: Rainfall Trend, Flood Risk Distribution & Landslide Risk Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 1. Rainfall Trend Chart */}
        <div className="lg:col-span-12 xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <CloudRain className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Assam Rainfall Trend (mm)</span>
                </h2>
                <p className="text-xs text-slate-500">
                  {filters.districtName === 'ALL'
                    ? 'Sub-basin 24h accumulation vs historical norm'
                    : `Simulated progression for ${filters.districtName}`}
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-500">SIMULATED</span>
            </div>

            <div className="h-72 min-h-[288px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={260}>
                <AreaChart
                  data={rainfallTrendData}
                  margin={{ top: 10, right: 12, left: -10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} unit="mm" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  {filters.districtName !== 'ALL' ? (
                    <Area
                      type="monotone"
                      dataKey="selectedDistrictMm"
                      name={`${filters.districtName} Rain (mm)`}
                      stroke="#2563eb"
                      fill="#dbeafe"
                      strokeWidth={2.5}
                    />
                  ) : (
                    <>
                      <Area
                        type="monotone"
                        dataKey="hillDistrictsMm"
                        name="Barail Hills (mm)"
                        stroke="#dc2626"
                        fill="#fee2e2"
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="brahmaputraUpperMm"
                        name="Upper Brahmaputra (mm)"
                        stroke="#2563eb"
                        fill="#dbeafe"
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="barakValleyMm"
                        name="Barak Valley (mm)"
                        stroke="#d97706"
                        fill="#fef3c7"
                        strokeWidth={2}
                      />
                    </>
                  )}
                  <Area
                    type="monotone"
                    dataKey="historicalAvgMm"
                    name="Historical Avg (mm)"
                    stroke="#64748b"
                    fill="none"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="pt-3 mt-2 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span>Window: { rainfallTrendData.length } days</span>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-blue-600 font-medium hover:underline"
            >
              Full Hydromet Analytics →
            </button>
          </div>
        </div>

        {/* 2. Flood Risk Distribution Chart */}
        <div className="lg:col-span-6 xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <CloudRain className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>Flood Risk Distribution (0–100)</span>
                </h2>
                <p className="text-xs text-slate-500">
                  District riverine inundation scores vs. High-Risk threshold (68)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('flood-prediction')}
                className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                Simulate →
              </button>
            </div>

            <div className="h-72 min-h-[288px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={260}>
                <BarChart
                  data={floodDistributionData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    formatter={(value: any, _name: any, props: any) => [
                      `${value}/100 (${props?.payload?.riskCategory})`,
                      'Flood Risk Score',
                    ]}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine
                    y={68}
                    stroke="#dc2626"
                    strokeDasharray="3 3"
                    label={{
                      value: 'High Risk (68)',
                      position: 'insideTopRight',
                      fill: '#dc2626',
                      fontSize: 10,
                    }}
                  />
                  <Bar dataKey="score" name="Flood Risk Score" radius={[4, 4, 0, 0]}>
                    {floodDistributionData.map((entry, idx) => (
                      <Cell key={`flood-cell-${idx}`} fill={getRiskBarColor(entry.riskCategory)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="pt-3 mt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 font-mono tabular-nums">
            {riskTierBreakdown.map((t) => (
              <span key={`fl-${t.tier}`}>
                {t.tier}: <strong>{t.floodCount}</strong>
              </span>
            ))}
          </div>
        </div>

        {/* 3. Landslide Risk Distribution Chart */}
        <div className="lg:col-span-6 xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <Mountain className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Landslide Risk Distribution (0–100)</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Hill-slope &amp; cut-slope susceptibility scores across Assam districts
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('landslide-prediction')}
                className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                Simulate →
              </button>
            </div>

            <div className="h-72 min-h-[288px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={260}>
                <BarChart
                  data={landslideDistributionData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    formatter={(value: any, _name: any, props: any) => [
                      `${value}/100 (${props?.payload?.riskCategory})`,
                      'Landslide Risk Score',
                    ]}
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#e2e8f0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine
                    y={68}
                    stroke="#d97706"
                    strokeDasharray="3 3"
                    label={{
                      value: 'High Slope Risk (68)',
                      position: 'insideTopRight',
                      fill: '#d97706',
                      fontSize: 10,
                    }}
                  />
                  <Bar dataKey="score" name="Landslide Risk Score" radius={[4, 4, 0, 0]}>
                    {landslideDistributionData.map((entry, idx) => (
                      <Cell
                        key={`landslide-cell-${idx}`}
                        fill={getRiskBarColor(entry.riskCategory)}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="pt-3 mt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 font-mono tabular-nums">
            {riskTierBreakdown.map((t) => (
              <span key={`ls-${t.tier}`}>
                {t.tier}: <strong>{t.landslideCount}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Disaster Events Table + Resource Availability Overview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Recent Disaster Events Table */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Recent Disaster Events Table</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Active and monitored monsoon incidents across Assam river &amp; hill basins (Simulated)
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('disaster-events')}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                <span>Open Event Registry</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {filteredEvents.length > 0 ? (
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 pr-3">Event ID &amp; Title</th>
                      <th className="py-2.5 px-3">Hazard &amp; Severity</th>
                      <th className="py-2.5 px-3">Affected Districts</th>
                      <th className="py-2.5 px-3 text-right">Villages</th>
                      <th className="py-2.5 px-3 text-right">Est. Affected Pop.</th>
                      <th className="py-2.5 pl-3">Status &amp; Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {filteredEvents.map((ev) => (
                      <tr key={ev.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-slate-900">{ev.title}</div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {ev.id} · {ev.startedAt}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className={getRiskTextStyle(ev.severity)}>{ev.severity}</span>
                          <div className="text-[11px] text-slate-500">{ev.hazardType}</div>
                        </td>
                        <td className="py-3 px-3 text-slate-700">{ev.districtsAffected}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                          {ev.villagesAffected}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {ev.estimatedAffectedPop.toLocaleString()}
                        </td>
                        <td className="py-3 pl-3">
                          <div className="font-medium text-slate-800">
                            {ev.status.replace(/_/g, ' ')}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {ev.dataSource}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-12 text-center space-y-2">
                <AlertTriangle className="w-7 h-7 text-slate-400 mx-auto" />
                <div className="text-xs font-semibold text-slate-700">
                  No Disaster Events Match Selected Filter Criteria
                </div>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg"
                >
                  Reset Filters
                </button>
              </div>
            )}
          </div>

          <div className="pt-3 mt-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing {filteredEvents.length} of {data.disasterEvents.length} simulated events
            </span>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-blue-600 font-medium hover:underline"
            >
              View Official SITREPs →
            </button>
          </div>
        </div>

        {/* Resource Availability Overview */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <PackageCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Relief Resource Availability Overview</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Assam zonal depot inventory, deployment progress &amp; shortage alerts
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('resource-allocation')}
                className="text-xs font-medium text-blue-600 hover:underline whitespace-nowrap"
              >
                Dispatch Stock →
              </button>
            </div>

            <div className="divide-y divide-slate-200 mt-2">
              {filteredResources.map((res) => {
                const availPct = Math.round((res.availableStock / res.totalStock) * 100);
                return (
                  <div key={res.id} className="py-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">{res.name}</span>
                      <span
                        className={
                          res.status === 'CRITICAL_SHORTAGE'
                            ? 'text-red-700 font-semibold'
                            : res.status === 'LOW_STOCK'
                            ? 'text-amber-700 font-semibold'
                            : 'text-emerald-700 font-medium'
                        }
                      >
                        {res.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-slate-600">
                      <span className="truncate max-w-[230px]">{res.depotLocation}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {res.availableStock.toLocaleString()} / {res.totalStock.toLocaleString()}{' '}
                        {res.unit} ({availPct}%)
                      </span>
                    </div>

                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${
                          res.status === 'CRITICAL_SHORTAGE'
                            ? 'bg-red-600'
                            : res.status === 'LOW_STOCK'
                            ? 'bg-amber-500'
                            : 'bg-blue-600'
                        }`}
                        style={{ width: `${Math.min(100, availPct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-3 mt-2 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
            <span>Engine: Rule-Based Priority Dispatch (Demo)</span>
            <button
              type="button"
              onClick={() => onNavigate('relief-centres')}
              className="text-blue-600 font-medium hover:underline"
            >
              Inspect {filteredReliefCentres.length} Relief Camps →
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
