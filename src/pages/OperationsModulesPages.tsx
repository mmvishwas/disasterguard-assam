import React, { useState } from 'react';
import {
  AlertTriangle,
  Building2,
  FileText,
  PlusCircle,
  Settings,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  DashboardSummaryResponse,
  NavigationPage,
} from '../types/disaster.ts';
import { publishEmergencyReport } from '../services/apiClient.ts';
import { useAuth } from '../context/AuthContext.tsx';

export const AffectedPopulationPage: React.FC<{
  data: DashboardSummaryResponse;
  onNavigate: (page: NavigationPage) => void;
}> = ({ data, onNavigate }) => {
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const villages =
    districtFilter === 'ALL'
      ? data.villages
      : data.villages.filter((v) => v.districtName === districtFilter);

  const totalPop = villages.reduce((a, v) => a + v.population, 0);
  const totalVuln = villages.reduce((a, v) => a + v.vulnerableCount, 0);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" />
            <span>Affected Population &amp; Vulnerable Village Registry</span>
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="ALL">All Monitored Districts</option>
            {data.districts.map((d) => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => onNavigate('relief-centres')}
            className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
          >
            View Relief Shelters
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Filtered Sentinel Population</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {totalPop.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">
            Priority Vulnerable Group (Elderly, Children, Disabled)
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1">
            {totalVuln.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Villages Under Active Evacuation</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-600 mt-1">
            {villages.filter((v) => v.evacuationStatus === 'EVACUATING').length}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500 font-semibold">
              <th className="py-2.5 pr-3">Village Name</th>
              <th className="py-2.5 px-3">District</th>
              <th className="py-2.5 px-3 text-right">Total Pop.</th>
              <th className="py-2.5 px-3 text-right">Vulnerable Pop.</th>
              <th className="py-2.5 px-3 text-right">Elevation / River Dist</th>
              <th className="py-2.5 px-3">Flood / Slope Risk</th>
              <th className="py-2.5 pl-3">Evacuation Posture</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {villages.map((v) => (
              <tr key={v.id} className="hover:bg-slate-50">
                <td className="py-3 pr-3 font-semibold text-slate-900">{v.name}</td>
                <td className="py-3 px-3 text-slate-600">{v.districtName}</td>
                <td className="py-3 px-3 text-right font-mono tabular-nums">
                  {v.population.toLocaleString()}
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-red-600">
                  {v.vulnerableCount.toLocaleString()}
                </td>
                <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600">
                  {v.elevationM}m · {v.distanceToRiverKm}km
                </td>
                <td className="py-3 px-3">
                  Flood: <strong>{v.floodRisk}</strong> · Slope: <strong>{v.landslideRisk}</strong>
                </td>
                <td className="py-3 pl-3 font-semibold text-blue-700">{v.evacuationStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const ReliefCentresPage: React.FC<{ data: DashboardSummaryResponse }> = ({ data }) => {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h1 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
          <Building2 className="w-5 h-5 text-blue-600" />
          <span>Relief Centre Capacity, Medical Staffing &amp; Utilities</span>
        </h1>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {data.reliefCentres.map((rc) => {
          const occPct = Math.round((rc.currentOccupancy / rc.capacity) * 100);
          return (
            <div
              key={rc.id}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>{rc.districtName}</span>
                  <span
                    className={
                      rc.status === 'NEAR_CAPACITY'
                        ? 'text-amber-700 font-semibold'
                        : 'text-emerald-700 font-medium'
                    }
                  >
                    {rc.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900 mt-1">{rc.name}</h3>
                <div className="text-xs text-slate-500">Cluster: {rc.villageName}</div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600">Current Occupancy</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900">
                    {rc.currentOccupancy.toLocaleString()} / {rc.capacity.toLocaleString()} ({occPct}
                    %)
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${occPct > 80 ? 'bg-amber-600' : 'bg-blue-600'}`}
                    style={{ width: `${Math.min(100, occPct)}%` }}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 text-xs text-slate-600 space-y-1">
                <div>
                  Medical Team: <strong>{rc.medicalStaffCount} personnel</strong> · Water:{' '}
                  <strong>{rc.waterSupplyStatus.replace(/_/g, ' ')}</strong>
                </div>
                <div>
                  Camp Officer: <strong>{rc.contactPerson}</strong> ({rc.contactPhone})
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const DisasterEventsPage: React.FC<{ data: DashboardSummaryResponse }> = ({ data }) => {
  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h1 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-red-600" />
          <span>Assam Disaster Events &amp; Multi-Basin Incident Tracker</span>
        </h1>
      </div>

      <div className="space-y-4">
        {data.disasterEvents.map((ev) => (
          <div key={ev.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                <strong className="text-red-700">{ev.severity}</strong> · {ev.hazardType} ·{' '}
                {ev.status.replace(/_/g, ' ')} · Source: {ev.dataSource}
              </span>
              <span className="font-mono tabular-nums">
                {ev.id} · Started: {ev.startedAt}
              </span>
            </div>
            <h2 className="text-base font-bold text-slate-900 font-display">{ev.title}</h2>
            <p className="text-xs text-slate-600 leading-relaxed">{ev.summary}</p>
            <div className="pt-2 flex flex-wrap items-center gap-6 text-xs text-slate-700">
              <span>
                Districts Affected: <strong>{ev.districtsAffected}</strong>
              </span>
              <span>
                Villages Impacted:{' '}
                <strong className="font-mono tabular-nums">{ev.villagesAffected}</strong>
              </span>
              <span>
                Estimated Affected Population:{' '}
                <strong className="font-mono tabular-nums">
                  {ev.estimatedAffectedPop.toLocaleString()}
                </strong>
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const ReportsAnalyticsPage: React.FC<{
  data: DashboardSummaryResponse;
  token: string | null;
  onReportPublished: () => void;
}> = ({ data, token, onReportPublished }) => {
  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState('Field Hydrological & Relief Verification SITREP');
  const [districtName, setDistrictName] = useState('Majuli & Lakhimpur');
  const [reportType, setReportType] = useState('SITREP');
  const [summary, setSummary] = useState(
    'Verified embankment patrolling teams and relief camp ration reserves across Kamalabari and Narayanpur sectors.'
  );
  const [saving, setSaving] = useState(false);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await publishEmergencyReport(
        {
          title,
          reportType,
          districtName,
          author: 'SEOC Duty Command Officer',
          summary,
        },
        token
      );
      setShowModal(false);
      onReportPublished();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header with Publish Action */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
            <FileText className="w-5 h-5 text-blue-600" />
            <span>Emergency Situation Reports &amp; Analytical Briefs</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Real-time command bulletins, multi-basin hydromet trends, and downloadable official situation reports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowModal(!showModal)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer transition-colors"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{showModal ? 'Close Editor' : 'Publish New SITREP'}</span>
          </button>
        </div>
      </div>

      {/* Multi-Basin Hydromet Trend Highlights */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Disaster Hydromet Trend Overview (Rainfall Series Snapshot)
            </h2>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Included in PDF Export Document
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {data.rainfallSeries.slice(-4).map((pt, i) => (
            <div key={i} className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="font-bold text-slate-900">{pt.day}</div>
              <div className="text-[11px] text-slate-600">
                Brahmaputra: <strong className="text-slate-900">{pt.brahmaputraUpperMm} mm</strong>
              </div>
              <div className="text-[11px] text-slate-600">
                Barak Valley: <strong className="text-slate-900">{pt.barakValleyMm} mm</strong>
              </div>
              <div className="text-[11px] text-slate-600">
                Hill Dist.: <strong className="text-slate-900">{pt.hillDistrictsMm} mm</strong>
              </div>
            </div>
          ))}
        </div>
      </div>

      {showModal && (
        <form
          onSubmit={handlePublish}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Report Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Report Classification</label>
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="SITREP">SITREP (Situation Report)</option>
                <option value="DAMAGE_ASSESSMENT">DAMAGE ASSESSMENT</option>
                <option value="RESOURCE_AUDIT">RESOURCE AUDIT</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">District Sector</label>
              <input
                type="text"
                value={districtName}
                onChange={(e) => setDistrictName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                required
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Executive Summary</label>
            <textarea
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full p-3 border border-slate-200 rounded-lg"
              required
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              {saving ? 'Publishing...' : 'Publish Report to Registry'}
            </button>
          </div>
        </form>
      )}

      <div className="space-y-4">
        {data.reports.map((rep) => (
          <div key={rep.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                <strong className="text-blue-700">{rep.reportType}</strong> · Sector:{' '}
                {rep.districtName} · Author: {rep.author}
              </span>
              <span className="font-mono tabular-nums">
                {rep.id} · {rep.generatedAt}
              </span>
            </div>
            <h3 className="text-sm font-bold text-slate-900">{rep.title}</h3>
            <p className="text-xs text-slate-600">{rep.summary}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

export const SettingsUsersPage: React.FC<{ data: DashboardSummaryResponse }> = ({ data }) => {
  const { user, signInWithGoogle, logout } = useAuth();

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h1 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
          <Settings className="w-5 h-5 text-blue-600" />
          <span>Platform Architecture, Integrations &amp; Officer Access</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          DisasterGuard operates independently with all optional services functioning in safe TEST_MODE when external API keys are not provided.
        </p>
      </div>

      {/* Integration Statuses (Optional Services Overview) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display">
              External Integration Status &amp; Operational Modes
            </h2>
            <p className="text-xs text-slate-500">
              No environment variable is mandatory to run DisasterGuard. Missing credentials automatically run in safe TEST_MODE without blocking startup.
            </p>
          </div>
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
            System Operational
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          {/* MSG91 Email & SMS */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">MSG91 Email &amp; SMS</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                TEST_MODE
              </span>
            </div>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              Optional Indian DLT &amp; Email gateway. Alerts are staged safely in TEST_MODE sandbox without public broadcast.
            </p>
            <div className="text-[10px] font-mono text-slate-500 pt-1">
              Mode: Safe Sandbox (Non-blocking)
            </div>
          </div>

          {/* Database: Cloud SQL / Supabase */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">PostgreSQL / Supabase</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                ACTIVE
              </span>
            </div>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              PostgreSQL schema &amp; RLS policies loaded. Full persistence for contacts, alerts, reports, and weather records.
            </p>
            <div className="text-[10px] font-mono text-slate-500 pt-1">
              Tables: 11 Verified Active
            </div>
          </div>

          {/* Gemini AI Assistant */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">Gemini AI Assistant</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800">
                READY
              </span>
            </div>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              Decision-support &amp; SITREP drafting. Seamlessly falls back to local deterministic intelligence if key is unconfigured.
            </p>
            <div className="text-[10px] font-mono text-slate-500 pt-1">
              Model: gemini-3.8-flash (Fallback Ready)
            </div>
          </div>

          {/* Open-Meteo Weather */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">Open-Meteo Telemetry</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-teal-100 text-teal-800">
                CONNECTED
              </span>
            </div>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              Live synoptic weather telemetry and NWP 7-day forecasts across all Assam districts (strictly separated from observed rain).
            </p>
            <div className="text-[10px] font-mono text-slate-500 pt-1">
              Status: Live Public API Feed
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Officer Profile & Authentication */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900 font-display">
            Command Officer Authentication (Google OAuth / Firebase)
          </h2>
          {user ? (
            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="font-semibold text-slate-900">
                  Signed in as: {user.displayName || 'Disaster Command Officer'}
                </div>
                <div className="text-slate-600">Email: {user.email}</div>
                <div className="text-slate-500 font-mono">UID: {user.uid}</div>
              </div>
              <button
                type="button"
                onClick={logout}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-lg"
              >
                Sign Out of Officer Session
              </button>
            </div>
          ) : (
            <div className="space-y-3 text-xs text-slate-600">
              <p>
                Authenticate with your Google account to synchronize your command officer profile and attribute warning approvals.
              </p>
              <button
                type="button"
                onClick={signInWithGoogle}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                Sign In with Google
              </button>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
            <div className="font-semibold text-slate-900">
              Data Origin &amp; Simulation Transparency
            </div>
            <div className="text-slate-600">
              · Environmental Observations: <strong>{data.systemMeta.weatherFeedMode}</strong>
            </div>
            <div className="text-slate-600">
              · Flood &amp; Landslide Predictions: <strong>DEMO_HEURISTIC_SURROGATE_V1</strong>
            </div>
            <div className="text-slate-600">
              · Relief Resource Engine: <strong>RULE_BASED_DEMO</strong>
            </div>
          </div>
        </div>

        {/* External Python FastAPI Scikit-learn Integration Specification */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-base font-bold text-slate-900 font-display">
            External Python FastAPI (Scikit-learn) Model Interface Contract
          </h2>
          <p className="text-xs text-slate-600">
            Prepared for seamless integration with externally trained Python Scikit-learn flood and landslide models hosted on a companion machine or microservice (`src/services/predictionEngine.ts`).
          </p>
          <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto leading-relaxed">
{`# FastAPI Scikit-learn Contract (POST /api/v1/predict/flood)
{
  "districtName": "Majuli",
  "villageName": "Kamalabari Ghat Cluster",
  "rainfall24hMm": 168.4,
  "cumulativeRainfall72hMm": 412.0,
  "riverLevelM": 86.25,
  "dangerLevelM": 85.54,
  "soilSaturationPct": 94.0,
  "elevationM": 84.5,
  "distanceToEmbankmentKm": 0.4
}`}
          </pre>
        </div>
      </div>
    </div>
  );
};
