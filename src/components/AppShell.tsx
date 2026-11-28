import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BellRing,
  Bot,
  Building2,
  CloudRain,
  Compass,
  FileText,
  LogIn,
  LogOut,
  MapPin,
  Menu,
  Mountain,
  PackageCheck,
  PanelLeft,
  PanelLeftClose,
  RefreshCw,
  Settings,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { NavigationPage } from '../types/disaster.ts';
import { useAuth } from '../context/AuthContext.tsx';

interface AppShellProps {
  activePage: NavigationPage;
  onNavigate: (page: NavigationPage) => void;
  onRefreshData: () => void;
  isRefreshing: boolean;
  activeAlertsCount: number;
  children: React.ReactNode;
}

interface NavItemConfig {
  id: NavigationPage;
  label: string;
  group: 'Command & GIS' | 'Prediction Models' | 'Response & Relief' | 'Intelligence & Admin';
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: 'overview', label: 'Overview Dashboard', group: 'Command & GIS', icon: Activity },
  { id: 'weather-telemetry', label: 'Weather Monitoring', group: 'Command & GIS', icon: CloudRain },
  { id: 'gis-map', label: 'GIS Disaster Risk Map', group: 'Command & GIS', icon: Compass },
  { id: 'alerts', label: 'Early Warnings & Alerts', group: 'Command & GIS', icon: ShieldAlert },
  { id: 'emergency-comm', label: 'Emergency Communication Center', group: 'Command & GIS', icon: BellRing },
  { id: 'flood-prediction', label: 'Flood Prediction', group: 'Prediction Models', icon: CloudRain },
  { id: 'landslide-prediction', label: 'Landslide Prediction', group: 'Prediction Models', icon: Mountain },
  { id: 'resource-allocation', label: 'Relief Resource Allocation', group: 'Response & Relief', icon: PackageCheck },
  { id: 'affected-population', label: 'Affected Population', group: 'Response & Relief', icon: Users },
  { id: 'relief-centres', label: 'Relief Centre Management', group: 'Response & Relief', icon: Building2 },
  { id: 'disaster-events', label: 'Disaster Events', group: 'Response & Relief', icon: AlertTriangle },
  { id: 'reports', label: 'Reports & Analytics', group: 'Intelligence & Admin', icon: FileText },
  { id: 'ai-assistant', label: 'DisasterGaurd AI Assitant', group: 'Intelligence & Admin', icon: Bot },
  { id: 'settings', label: 'Settings & Users', group: 'Intelligence & Admin', icon: Settings },
];

const PAGE_TITLES: Record<NavigationPage, string> = {
  overview: 'Assam State Emergency Operations Overview',
  'weather-telemetry': 'Weather Monitoring Dashboard (Open-Meteo Observations & Forecasts)',
  'flood-prediction': 'Hydrological Flood Risk Prediction Engine',
  'landslide-prediction': 'Geotechnical Landslide Susceptibility Engine',
  'gis-map': 'Assam GIS Multi-Hazard Risk & Shelter Map',
  alerts: 'Early Warnings, Advisories & Officer Approval',
  'emergency-comm': 'Emergency Communication Center (MSG91 Email API v5 & Approval Queue)',
  'resource-allocation': 'Relief Resource Inventory & Priority Dispatch',
  'affected-population': 'Vulnerable Villages & Demographic Exposure',
  'relief-centres': 'Relief Camp Shelters & Capacity Management',
  'disaster-events': 'Monsoon Disaster Event Registry',
  reports: 'Situation Reports (SITREP) & Multi-Basin Analytics',
  'ai-assistant': 'DisasterGaurd AI Assitant',
  settings: 'Platform Architecture, ML Interface & Officer Access',
};

export const AppShell: React.FC<AppShellProps> = ({
  activePage,
  onNavigate,
  onRefreshData,
  isRefreshing,
  activeAlertsCount,
  children,
}) => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { user, signInWithGoogle, logout } = useAuth();

  const groups: NavItemConfig['group'][] = [
    'Command & GIS',
    'Prediction Models',
    'Response & Relief',
    'Intelligence & Admin',
  ];

  const handleSelectPage = (page: NavigationPage) => {
    onNavigate(page);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Dark Navy Collapsible Command Sidebar (Expanded w-68 / Collapsed w-16 Icon Rail) */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 bg-[#0B1120] text-slate-200 border-r border-slate-800 select-none transition-[width] duration-300 ease-in-out ${
          sidebarCollapsed ? 'lg:w-16' : 'lg:w-68'
        }`}
      >
        {/* Top-Left Sidebar Header with App Logo & Toggle Button */}
        <div
          className={`h-16 border-b border-slate-800/80 flex items-center transition-all duration-300 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3.5'
          }`}
        >
          {sidebarCollapsed ? (
            <div className="relative group flex items-center justify-center">
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Open sidebar"
                className="p-1 rounded-xl hover:bg-slate-800/90 transition-colors focus:outline-none cursor-pointer flex items-center justify-center"
              >
                <img
                  src="/assets/aistudio/image_c7e1deb2.png"
                  alt="DisasterGuard Logo"
                  className="w-8 h-8 object-contain rounded-full shadow-sm hover:scale-105 transition-transform"
                />
              </button>
              <div
                role="tooltip"
                className="pointer-events-none absolute left-full ml-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-md bg-black text-white text-xs font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-lg z-50"
              >
                DisasterGuard · Open sidebar
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleSelectPage('overview')}
                className="flex items-center gap-2.5 text-left focus:outline-none overflow-hidden cursor-pointer group/brand min-w-0 flex-1"
              >
                <img
                  src="/assets/aistudio/image_c7e1deb2.png"
                  alt="DisasterGuard Logo"
                  className="w-8 h-8 object-contain rounded-full shrink-0 shadow-sm group-hover/brand:scale-105 transition-transform"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold tracking-tight text-white font-display truncate">
                    DisasterGuard
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    Assam Early Warning System
                  </div>
                </div>
              </button>

              <div className="relative group flex items-center shrink-0">
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(true)}
                  aria-label="Close sidebar"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/90 transition-colors focus:outline-none cursor-pointer"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
                <div
                  role="tooltip"
                  className="pointer-events-none absolute right-0 top-full mt-1.5 px-2.5 py-1 rounded-md bg-black text-white text-xs font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-lg z-50"
                >
                  Close sidebar
                </div>
              </div>
            </>
          )}
        </div>

        {/* Sidebar Navigation Items */}
        <nav
          className={`flex-1 overflow-y-auto overflow-x-hidden py-4 ${
            sidebarCollapsed ? 'px-2 space-y-2' : 'px-3 space-y-5'
          }`}
        >
          {groups.map((groupName) => (
            <div key={groupName}>
              {!sidebarCollapsed ? (
                <div className="px-3 mb-1.5 text-[11px] font-semibold tracking-wider text-slate-400 truncate">
                  {groupName}
                </div>
              ) : (
                <div className="my-1.5 border-t border-slate-800/70 mx-2" />
              )}
              <div className="space-y-1">
                {NAV_ITEMS.filter((item) => item.group === groupName).map((item) => {
                  const Icon = item.icon;
                  const isActive = activePage === item.id;
                  return (
                    <div key={item.id} className="relative group">
                      <button
                        type="button"
                        onClick={() => handleSelectPage(item.id)}
                        aria-label={item.label}
                        className={`w-full flex items-center rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                          sidebarCollapsed
                            ? 'justify-center p-2.5'
                            : 'justify-between px-3 py-2.5'
                        } ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                        }`}
                      >
                        <span
                          className={`flex items-center ${
                            sidebarCollapsed ? 'justify-center' : 'gap-2.5 truncate'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-white' : 'text-slate-400'
                            }`}
                          />
                          {!sidebarCollapsed && (
                            <span className="truncate">{item.label}</span>
                          )}
                        </span>

                        {!sidebarCollapsed &&
                          item.id === 'alerts' &&
                          activeAlertsCount > 0 && (
                            <span
                              className={`font-mono text-[11px] tabular-nums ${
                                isActive ? 'text-blue-100' : 'text-amber-400'
                              }`}
                            >
                              {activeAlertsCount}
                            </span>
                          )}

                        {sidebarCollapsed &&
                          item.id === 'alerts' &&
                          activeAlertsCount > 0 && (
                            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400" />
                          )}
                      </button>

                      {/* Black Hover Tooltip when Collapsed in Icon-Only Rail */}
                      {sidebarCollapsed && (
                        <div
                          role="tooltip"
                          className="pointer-events-none absolute left-full ml-2.5 top-1/2 -translate-y-1/2 px-2.5 py-1.5 rounded-md bg-black text-white text-xs font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-lg z-50"
                        >
                          {item.label}
                          {item.id === 'alerts' && activeAlertsCount > 0
                            ? ` (${activeAlertsCount})`
                            : ''}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer */}
        <div
          className={`border-t border-slate-800/80 text-xs text-slate-400 transition-all duration-300 ${
            sidebarCollapsed ? 'p-3 flex justify-center' : 'p-4 space-y-2'
          }`}
        >
          {sidebarCollapsed ? (
            <div className="relative group">
              <div className="p-1.5 rounded-lg text-blue-400 hover:bg-slate-800/80">
                <MapPin className="w-4 h-4" />
              </div>
              <div
                role="tooltip"
                className="pointer-events-none absolute left-full ml-2.5 bottom-0 px-2.5 py-1.5 rounded-md bg-black text-white text-xs font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-lg z-50"
              >
                Sector: Assam (10 Districts)
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5 text-slate-300 font-medium truncate">
                <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="truncate">Sector: Assam (10 Districts)</span>
              </div>
              <div className="text-[11px] text-slate-400 leading-relaxed">
                Mode: Demonstration Telemetry &amp; Heuristic Engine · Ready for FastAPI ML Hook
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Responsive Mobile Sidebar Drawer */}
      <div
        className={`fixed inset-0 z-50 lg:hidden transition-opacity duration-300 ${
          mobileMenuOpen
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          onClick={() => setMobileMenuOpen(false)}
        />
        <aside
          className={`relative w-72 max-w-[85vw] h-full bg-[#0B1120] text-slate-200 flex flex-col z-10 transition-transform duration-300 ease-in-out ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img
                src="/assets/aistudio/image_c7e1deb2.png"
                alt="DisasterGuard Logo"
                className="w-7 h-7 object-contain rounded-full shrink-0 shadow-sm"
              />
              <span className="text-base font-bold text-white font-display">
                DisasterGuard
              </span>
            </div>
            <div className="relative group">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg"
                aria-label="Close sidebar"
              >
                <X className="w-5 h-5" />
              </button>
              <div
                role="tooltip"
                className="pointer-events-none absolute right-0 top-full mt-1.5 px-2.5 py-1 rounded-md bg-black text-white text-xs font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-lg z-50"
              >
                Close sidebar
              </div>
            </div>
          </div>
          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectPage(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'alerts' && activeAlertsCount > 0 && (
                    <span className="font-mono text-[11px] tabular-nums text-amber-400">
                      {activeAlertsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: 3 Zones separated by gap-8 */}
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8 sticky top-0 z-30">
          {/* Zone 1: Single-line Contextual Breadcrumb / Title + Mobile Sidebar Toggle */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative group lg:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="p-2 text-slate-600 hover:text-slate-900 rounded-lg border border-slate-200"
                aria-label="Open sidebar"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div
                role="tooltip"
                className="pointer-events-none absolute left-0 top-full mt-1.5 px-2.5 py-1.5 rounded-md bg-black text-white text-xs font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity duration-150 shadow-lg z-50"
              >
                Open sidebar
              </div>
            </div>
            <div className="text-sm font-semibold text-slate-900 truncate whitespace-nowrap">
              <span>{PAGE_TITLES[activePage]}</span>
            </div>
          </div>

          {/* Zone 2: Quick Top-Level Module Switchers */}
          <nav className="hidden xl:flex items-center gap-6 text-xs font-medium text-slate-600">
            <button
              type="button"
              onClick={() => handleSelectPage('overview')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'overview' ? 'text-blue-600 font-semibold' : ''
              }`}
            >
              Command Overview
            </button>
            <button
              type="button"
              onClick={() => handleSelectPage('weather-telemetry')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'weather-telemetry' ? 'text-blue-600 font-semibold' : ''
              }`}
            >
              Weather Monitoring
            </button>
            <button
              type="button"
              onClick={() => handleSelectPage('gis-map')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'gis-map' ? 'text-blue-600 font-semibold' : ''
              }`}
            >
              Assam GIS Map
            </button>
            <button
              type="button"
              onClick={() => handleSelectPage('flood-prediction')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'flood-prediction' ? 'text-blue-600 font-semibold' : ''
              }`}
            >
              Flood Model
            </button>
            <button
              type="button"
              onClick={() => handleSelectPage('resource-allocation')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'resource-allocation' ? 'text-blue-600 font-semibold' : ''
              }`}
            >
              Relief Dispatch
            </button>
            <button
              type="button"
              onClick={() => handleSelectPage('ai-assistant')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                activePage === 'ai-assistant' ? 'text-blue-600 font-semibold' : ''
              }`}
            >
              Gemini Assistant
            </button>
          </nav>

          {/* Zone 3: Primary Action & Officer Session */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onRefreshData}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Sync Data</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 text-slate-500" />
                <span className="max-w-[130px] truncate">
                  {user.displayName || user.email || 'Officer'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Officer Sign In</span>
              </button>
            )}
          </div>
        </header>

        {/* Workspace Viewport */}
        <main className="flex-1 p-6 max-w-[1600px] w-full mx-auto space-y-6">
          {children}
        </main>

        {/* Quiet Institutional Footer */}
        <footer className="px-6 py-2.5 border-t border-slate-200 bg-white text-xs text-slate-500 flex items-center justify-end">
          <button
            type="button"
            onClick={() => handleSelectPage('settings')}
            className="text-blue-600 hover:underline whitespace-nowrap"
          >
            External FastAPI ML Spec
          </button>
        </footer>
      </div>
    </div>
  );
};
