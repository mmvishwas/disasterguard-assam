/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AppShell } from './components/AppShell.tsx';
import {
  DashboardSummaryResponse,
  NavigationPage,
} from './types/disaster.ts';
import {
  changeAlertStatus,
  fetchDashboardData,
} from './services/apiClient.ts';
import { OverviewDashboard } from './pages/OverviewDashboard.tsx';
import { WeatherTelemetryPage } from './pages/WeatherTelemetryPage.tsx';
import { FloodPredictionPage } from './pages/FloodPredictionPage.tsx';
import { LandslidePredictionPage } from './pages/LandslidePredictionPage.tsx';
import { GisRiskMapPage } from './pages/GisRiskMapPage.tsx';
import { AlertsPage } from './pages/AlertsPage.tsx';
import { EmergencyCommCenterPage } from './pages/EmergencyCommCenterPage.tsx';
import { ResourceAllocationPage } from './pages/ResourceAllocationPage.tsx';
import { GeminiAssistantPage } from './pages/GeminiAssistantPage.tsx';
import {
  AffectedPopulationPage,
  DisasterEventsPage,
  ReliefCentresPage,
  ReportsAnalyticsPage,
  SettingsUsersPage,
} from './pages/OperationsModulesPages.tsx';

const DisasterGuardCommandApp: React.FC = () => {
  const { user, idToken } = useAuth();
  const getInitialPage = (): NavigationPage => {
    if (typeof window !== 'undefined') {
      const pageParam = new URLSearchParams(window.location.search).get('page');
      const validPages: NavigationPage[] = [
        'overview',
        'weather-telemetry',
        'flood-prediction',
        'landslide-prediction',
        'gis-map',
        'alerts',
        'emergency-comm',
        'resource-allocation',
        'affected-population',
        'relief-centres',
        'disaster-events',
        'reports',
        'ai-assistant',
        'settings',
      ];
      const aliasMap: Record<string, NavigationPage> = {
        'weather': 'weather-telemetry',
        'flood': 'flood-prediction',
        'landslide': 'landslide-prediction',
        'gis': 'gis-map',
        'resources': 'resource-allocation',
        'assistant': 'ai-assistant',
        'population': 'affected-population',
        'events': 'disaster-events',
      };
      if (pageParam) {
        if (validPages.includes(pageParam as NavigationPage)) return pageParam as NavigationPage;
        if (aliasMap[pageParam]) return aliasMap[pageParam];
      }
    }
    return 'overview';
  };
  const [activePage, setActivePage] = useState<NavigationPage>(getInitialPage());
  const [data, setData] = useState<DashboardSummaryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetchDashboardData(idToken);
      setData(response);
    } catch (err: any) {
      setError(err.message || 'Unable to fetch DisasterGuard telemetry.');
    } finally {
      setLoading(false);
    }
  }, [idToken]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleQuickApproveAlert = async (alertId: string) => {
    const officerLabel =
      user?.displayName || user?.email || 'ASDMA Command Officer';
    await changeAlertStatus(alertId, 'ACTIVE_VERIFIED', officerLabel, idToken);
    await loadData();
  };

  return (
    <AppShell
      activePage={activePage}
      onNavigate={setActivePage}
      onRefreshData={loadData}
      isRefreshing={loading}
      activeAlertsCount={data?.kpis.activeAlertsCount ?? 0}
    >
      {data?.systemMeta?.persistenceEngine === 'OFFLINE_DEMO_PREVIEW' && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5 flex items-center justify-between text-xs text-sky-900 shadow-xs">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-sky-500 animate-pulse shrink-0"></span>
            <span>
              <strong>Frontend Preview Mode:</strong> Backend APIs (Node.js & FastAPI ML) are pending deployment. Baseline Assam hydrological and geospatial telemetry is active. All 14 command modules and interactive views are fully accessible.
            </span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="px-2.5 py-1 text-xs font-semibold bg-white border border-sky-300 rounded-lg hover:bg-sky-100 text-sky-800 shrink-0 cursor-pointer ml-3"
          >
            Refresh Telemetry
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center justify-between text-xs text-red-800">
          <span>Error loading command data: {error}</span>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1.5 font-semibold bg-white border border-red-200 rounded-lg hover:bg-red-100"
          >
            Retry Connection
          </button>
        </div>
      )}

      {!data && loading ? (
        <div className="space-y-6">
          <div className="h-28 bg-white border border-slate-200 rounded-xl p-5 animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse"
              />
            ))}
          </div>
          <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
        </div>
      ) : data ? (
        <>
          {activePage === 'overview' && (
            <OverviewDashboard
              data={data}
              onNavigate={setActivePage}
              onApproveAlert={handleQuickApproveAlert}
            />
          )}
          {activePage === 'weather-telemetry' && (
            <WeatherTelemetryPage
              districts={data.districts}
              villages={data.villages}
              token={idToken}
              onNavigate={setActivePage}
              onWeatherSynced={loadData}
            />
          )}
          {activePage === 'flood-prediction' && (
            <FloodPredictionPage
              districts={data.districts}
              villages={data.villages}
              recentPredictions={data.recentPredictions}
              token={idToken}
              onPredictionSaved={loadData}
            />
          )}
          {activePage === 'landslide-prediction' && (
            <LandslidePredictionPage
              districts={data.districts}
              villages={data.villages}
              recentPredictions={data.recentPredictions}
              token={idToken}
              onPredictionSaved={loadData}
            />
          )}
          {activePage === 'gis-map' && (
            <GisRiskMapPage
              districts={data.districts}
              villages={data.villages}
              reliefCentres={data.reliefCentres}
              onNavigate={setActivePage}
            />
          )}
          {activePage === 'alerts' && (
            <AlertsPage
              alerts={data.recentAlerts}
              districts={data.districts}
              villages={data.villages}
              token={idToken}
              officerName={
                user?.displayName || user?.email || 'ASDMA Duty Officer'
              }
              onAlertsUpdated={loadData}
            />
          )}
          {activePage === 'emergency-comm' && (
            <EmergencyCommCenterPage
              districts={data.districts}
              villages={data.villages}
              token={idToken}
              officerName={
                user?.displayName || user?.email || 'ASDMA Duty Administrator'
              }
              onNavigate={setActivePage}
              onDataUpdated={loadData}
            />
          )}
          {activePage === 'resource-allocation' && (
            <ResourceAllocationPage
              resources={data.resources}
              allocations={data.allocations}
              villages={data.villages}
              reliefCentres={data.reliefCentres}
              token={idToken}
              onAllocationSaved={loadData}
            />
          )}
          {activePage === 'affected-population' && (
            <AffectedPopulationPage data={data} onNavigate={setActivePage} />
          )}
          {activePage === 'relief-centres' && <ReliefCentresPage data={data} />}
          {activePage === 'disaster-events' && <DisasterEventsPage data={data} />}
          {activePage === 'reports' && (
            <ReportsAnalyticsPage
              data={data}
              token={idToken}
              onReportPublished={loadData}
            />
          )}
          {activePage === 'ai-assistant' && (
            <GeminiAssistantPage
              data={data}
              token={idToken}
              onReportPublished={loadData}
              onNavigate={setActivePage}
              initialRole={(user as any)?.role === 'ADMIN' ? 'ADMIN' : 'PUBLIC_USER'}
            />
          )}
          {activePage === 'settings' && <SettingsUsersPage data={data} />}
        </>
      ) : null}
    </AppShell>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <DisasterGuardCommandApp />
    </AuthProvider>
  );
}
