import React, { useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  CloudRain,
  Compass,
  FileCode2,
  Filter,
  Layers,
  MapPin,
  Mountain,
  PackageCheck,
  RotateCcw,
  Search,
  ShieldAlert,
  Upload,
  Users,
} from 'lucide-react';
import {
  DistrictRecord,
  NavigationPage,
  ReliefCentreRecord,
  RiskLevel,
  VillageRecord,
} from '../types/disaster.ts';
import {
  buildEnrichedVillageProfile,
  buildFilteredGisWorkspace,
  classifyCompositeRisk,
  GIS_RISK_PALETTE,
  GisDisasterTypeFilter,
  GisLayerVisibilityState,
  GisRiskLevelFilter,
  parseExternalGeoJsonDataset,
} from '../services/gisDataService.ts';
import { GisPolygonFeature } from '../data/assamGisBoundaries.ts';
import { AssamLeafletMap } from '../components/AssamLeafletMap.tsx';

interface GisRiskMapPageProps {
  districts: DistrictRecord[];
  villages: VillageRecord[];
  reliefCentres: ReliefCentreRecord[];
  onNavigate: (page: NavigationPage) => void;
}

const SAMPLE_EXTERNAL_GEOJSON = `{
  "type": "FeatureCollection",
  "features": [
    {
      "type": "Feature",
      "properties": {
        "id": "EXT-KAZ-01",
        "name": "Kaziranga Burapahar Flood Buffer Polygon",
        "districtName": "Golaghat (Kaziranga Corridor)",
        "layerType": "FLOOD_RISK_ZONE",
        "hazardType": "FLOOD",
        "riskLevel": "HIGH",
        "riskScore": 79,
        "areaSqKm": 145,
        "description": "Custom imported GeoJSON floodplain boundary along south bank corridor."
      },
      "geometry": {
        "type": "Polygon",
        "coordinates": [
          [
            [93.12, 26.64],
            [93.36, 26.66],
            [93.38, 26.51],
            [93.14, 26.49],
            [93.12, 26.64]
          ]
        ]
      }
    }
  ]
}`;

export const GisRiskMapPage: React.FC<GisRiskMapPageProps> = ({
  districts,
  villages,
  reliefCentres,
  onNavigate,
}) => {
  // 1. District, Disaster Type, Risk Level & Search Filters
  const [districtFilter, setDistrictFilter] = useState<string>('ALL');
  const [disasterTypeFilter, setDisasterTypeFilter] =
    useState<GisDisasterTypeFilter>('ALL');
  const [riskLevelFilter, setRiskLevelFilter] = useState<GisRiskLevelFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // 2. Layer Visibility Toggles
  const [layers, setLayers] = useState<GisLayerVisibilityState>({
    districtBoundaries: true,
    floodRiskZones: true,
    landslideRiskZones: true,
    villageMarkers: true,
    villageSectors: true,
    reliefCentres: true,
    emergencyFacilities: true,
  });

  // 3. Selected Village for Detail Panel & Map Camera Focus
  const [selectedVillageId, setSelectedVillageId] = useState<string>(
    villages[0]?.id || 'VIL-MAJ-01'
  );
  const [focusedCoords, setFocusedCoords] = useState<[number, number] | null>(null);
  const [focusedZoom, setFocusedZoom] = useState<number>(7);

  // 4. External GeoJSON Dataset Importer Modal / Panel
  const [showGeoJsonDrawer, setShowGeoJsonDrawer] = useState<boolean>(false);
  const [geoJsonInputText, setGeoJsonInputText] = useState<string>(SAMPLE_EXTERNAL_GEOJSON);
  const [customPolygons, setCustomPolygons] = useState<GisPolygonFeature[]>([]);
  const [geoJsonError, setGeoJsonError] = useState<string | null>(null);

  // Compute filtered GIS Workspace Model from separate GIS service
  const workspaceModel = useMemo(
    () =>
      buildFilteredGisWorkspace(
        districts,
        villages,
        reliefCentres,
        {
          districtName: districtFilter,
          disasterType: disasterTypeFilter,
          riskLevel: riskLevelFilter,
          searchQuery,
        },
        customPolygons
      ),
    [
      districts,
      villages,
      reliefCentres,
      districtFilter,
      disasterTypeFilter,
      riskLevelFilter,
      searchQuery,
      customPolygons,
    ]
  );

  // Active village detail profile (always resolves even if filtered out)
  const selectedVillageProfile = useMemo(() => {
    const foundInFiltered = workspaceModel.villages.find(
      (v) => v.village.id === selectedVillageId
    );
    if (foundInFiltered) return foundInFiltered;

    const rawVillage =
      villages.find((v) => v.id === selectedVillageId) || villages[0];
    return buildEnrichedVillageProfile(rawVillage, districts, reliefCentres);
  }, [workspaceModel.villages, selectedVillageId, villages, districts, reliefCentres]);

  const handleSelectVillageOnMap = (village: VillageRecord) => {
    setSelectedVillageId(village.id);
    setFocusedCoords([village.lat, village.lng]);
    setFocusedZoom(11);
  };

  const handleDistrictChange = (nextDistrict: string) => {
    setDistrictFilter(nextDistrict);
    if (nextDistrict === 'ALL') {
      setFocusedCoords([26.35, 93.15]);
      setFocusedZoom(7);
      return;
    }
    const distObj = districts.find((d) => d.name === nextDistrict);
    if (distObj) {
      setFocusedCoords([distObj.lat, distObj.lng]);
      setFocusedZoom(9);
    }
    const firstDistrictVillage = villages.find((v) => v.districtName === nextDistrict);
    if (firstDistrictVillage) {
      setSelectedVillageId(firstDistrictVillage.id);
    }
  };

  const handleResetAllFilters = () => {
    setDistrictFilter('ALL');
    setDisasterTypeFilter('ALL');
    setRiskLevelFilter('ALL');
    setSearchQuery('');
    setFocusedCoords([26.35, 93.15]);
    setFocusedZoom(7);
  };

  const toggleLayer = (key: keyof GisLayerVisibilityState) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleImportGeoJson = (e: React.FormEvent) => {
    e.preventDefault();
    setGeoJsonError(null);
    try {
      const parsed = parseExternalGeoJsonDataset(geoJsonInputText);
      setCustomPolygons(parsed);
      if (parsed[0]?.coordinates?.[0]) {
        setFocusedCoords(parsed[0].coordinates[0]);
        setFocusedZoom(9);
      }
      setShowGeoJsonDrawer(false);
    } catch (err: any) {
      setGeoJsonError(err.message || 'Invalid GeoJSON structure.');
    }
  };

  const handleGeoJsonFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setGeoJsonInputText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const { village, district, extendedGis, nearestReliefCentre } = selectedVillageProfile;
  const compositeTier = classifyCompositeRisk(village.overallRiskScore);
  const riskPalette = GIS_RISK_PALETTE[compositeTier];

  return (
    <div className="space-y-6">
      {/* Header & External GeoJSON Dataset Readiness Control */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900 font-display flex items-center gap-2 tracking-tight">
            <Compass className="w-6 h-6 text-blue-600 shrink-0" />
            <span>Assam GIS Disaster Risk, Village Cadastral &amp; Relief Map</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowGeoJsonDrawer(!showGeoJsonDrawer)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5 text-blue-600" />
            <span>
              {showGeoJsonDrawer
                ? 'Close GIS Dataset Loader'
                : `Load External GeoJSON (${customPolygons.length} Loaded)`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('flood-prediction')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Run Hazard Simulation
          </button>
        </div>
      </div>

      {/* Collapsible External GeoJSON Importer (Ready for Actual GIS Datasets) */}
      {showGeoJsonDrawer && (
        <form
          onSubmit={handleImportGeoJson}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-bold text-slate-900 font-display flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-blue-600" />
                <span>External GIS Dataset Adapter (GeoJSON FeatureCollection)</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload a `.geojson` file exported from QGIS / Survey of India / ASDMA or test with the pre-loaded Kaziranga Polygon template below.
              </p>
            </div>
            <label className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer whitespace-nowrap">
              <span>Choose .geojson File</span>
              <input
                type="file"
                accept=".geojson,.json,application/geo+json,application/json"
                onChange={handleGeoJsonFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <textarea
            rows={7}
            value={geoJsonInputText}
            onChange={(e) => setGeoJsonInputText(e.target.value)}
            className="w-full p-3 font-mono text-[11px] bg-slate-950 text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          {geoJsonError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700">
              {geoJsonError}
            </div>
          )}

          <div className="flex items-center justify-between">
            <div className="text-slate-500">
              Supports standard WGS84 (`[longitude, latitude]`) Polygon &amp; MultiPolygon features.
            </div>
            <div className="flex items-center gap-2">
              {customPolygons.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCustomPolygons([])}
                  className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg"
                >
                  Clear Imported Layers
                </button>
              )}
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                Render GeoJSON Layer on Map
              </button>
            </div>
          </div>
        </form>
      )}

      {/* GIS Filter & Layer Control Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* District, Disaster Type, Severity & Village Search */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mr-1">
              <Filter className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>GIS Filters:</span>
            </div>

            {/* District Filter */}
            <select
              aria-label="Filter GIS by Assam District"
              value={districtFilter}
              onChange={(e) => handleDistrictChange(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            >
              <option value="ALL">All Assam Districts ({districts.length})</option>
              {districts.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name} ({d.riskLevel})
                </option>
              ))}
            </select>

            {/* Disaster Type Filter */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'ALL', label: 'All Hazards' },
                  { id: 'FLOOD', label: 'Flood Zones' },
                  { id: 'LANDSLIDE', label: 'Landslide Zones' },
                  { id: 'EROSION', label: 'Bank Erosion' },
                ] as { id: GisDisasterTypeFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDisasterTypeFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    disasterTypeFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Risk Severity Filter */}
            <select
              aria-label="Filter GIS by Risk Severity"
              value={riskLevelFilter}
              onChange={(e) => setRiskLevelFilter(e.target.value as GisRiskLevelFilter)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            >
              <option value="ALL">All Risk Levels</option>
              <option value="CRITICAL">Critical Risk (85–100)</option>
              <option value="HIGH">High Risk (68–84)</option>
              <option value="MODERATE">Moderate Risk (42–67)</option>
              <option value="LOW">Low Risk (0–41)</option>
            </select>

            {/* Village Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search village or cadastral code..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 w-52 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetAllFilters}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset View</span>
          </button>
        </div>

        {/* Map Layer Toggle Buttons */}
        <div className="pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 mr-1">
              <Layers className="w-3.5 h-3.5 text-blue-600" />
              <span>Map Layers:</span>
            </span>
            {(
              [
                {
                  key: 'districtBoundaries',
                  label: `District Boundaries (${workspaceModel.summaryCounts.districtsInView})`,
                },
                {
                  key: 'floodRiskZones',
                  label: `Flood-Risk Zones (${workspaceModel.summaryCounts.floodZonesInView})`,
                },
                {
                  key: 'landslideRiskZones',
                  label: `Landslide-Risk Zones (${workspaceModel.summaryCounts.landslideZonesInView})`,
                },
                {
                  key: 'villageMarkers',
                  label: `Village Markers (${workspaceModel.summaryCounts.villagesInView})`,
                },
                {
                  key: 'villageSectors',
                  label: 'Village Cadastral Polygons',
                },
                {
                  key: 'reliefCentres',
                  label: `Relief Centres (${workspaceModel.summaryCounts.reliefCentresInView})`,
                },
                {
                  key: 'emergencyFacilities',
                  label: `Emergency Facilities (${workspaceModel.summaryCounts.facilitiesInView})`,
                },
              ] as { key: keyof GisLayerVisibilityState; label: string }[]
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleLayer(item.key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  layers[item.key]
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main GIS Map Viewport + Selected Village Detail Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left/Center: Interactive React Leaflet Map + Village Selector Strip */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <AssamLeafletMap
              districts={districts}
              villages={villages}
              reliefCentres={reliefCentres}
              heightClass="h-[580px]"
              showControls={false}
              workspaceModel={workspaceModel}
              externalLayers={layers}
              selectedVillageId={selectedVillageId}
              focusedCoordinates={focusedCoords}
              focusedZoom={focusedZoom}
              onSelectVillage={handleSelectVillageOnMap}
            />
          </div>

          {/* Monitored Villages & Emergency Facilities Quick Directory */}
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display">
                  Filtered Assam Village Nodes ({workspaceModel.villages.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Click any row to pan map and inspect village population, risk score, rainfall &amp; disaster history
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500">
                Critical Nodes: {workspaceModel.summaryCounts.criticalVillagesCount}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2 pr-3">Village &amp; Cadastral ID</th>
                    <th className="py-2 px-3">District</th>
                    <th className="py-2 px-3 text-right">Population</th>
                    <th className="py-2 px-3 text-right">24h Rain</th>
                    <th className="py-2 px-3 text-right">Risk Score</th>
                    <th className="py-2 pl-3">Hazard Tier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {workspaceModel.villages.map(({ village: v, extendedGis: eg }) => {
                    const tier = classifyCompositeRisk(v.overallRiskScore);
                    const pal = GIS_RISK_PALETTE[tier];
                    const isSelected = v.id === selectedVillageId;
                    return (
                      <tr
                        key={v.id}
                        onClick={() => handleSelectVillageOnMap(v)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span>{v.name}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono pl-5">
                            {eg.cadastralCode}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{v.districtName}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                          {v.population.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                          {eg.rainfall24hMm.toFixed(1)} mm
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                          {v.overallRiskScore}/100
                        </td>
                        <td className="py-2.5 pl-3">
                          <span className="font-semibold" style={{ color: pal.hex }}>
                            {tier}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column: Comprehensive Village Detail Panel (Population, Risk Score, Rainfall & Disaster History) */}
        <div className="xl:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {/* Village Header */}
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <div className="text-xs text-slate-500 font-mono">
                  VILLAGE DETAIL PANEL · {extendedGis.cadastralCode} · {village.dataSource}
                </div>
                <h2 className="text-xl font-bold text-slate-900 font-display mt-0.5">
                  {village.name}
                </h2>
                <div className="text-xs text-slate-600 mt-0.5">
                  {extendedGis.revenueCircle}, <strong>{village.districtName}</strong> ·{' '}
                  <span className="font-mono tabular-nums">
                    {village.lat.toFixed(4)}°N, {village.lng.toFixed(4)}°E
                  </span>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-xs text-slate-500">Composite Risk Score</div>
                <div
                  className="text-2xl font-bold font-mono tabular-nums mt-0.5"
                  style={{ color: riskPalette.hex }}
                >
                  {village.overallRiskScore}/100
                </div>
                <div
                  className="text-xs font-semibold"
                  style={{ color: riskPalette.hex }}
                >
                  {riskPalette.label}
                </div>
              </div>
            </div>

            {/* 1. Population & Demographic Exposure */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-blue-600" />
                <span>1. Population &amp; Vulnerability Profile</span>
              </h3>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Total Population</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {village.population.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {extendedGis.householdsCount.toLocaleString()} households
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Vulnerable Residents</div>
                  <div className="text-base font-bold font-mono tabular-nums text-red-600 mt-0.5">
                    {village.vulnerableCount.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {Math.round((village.vulnerableCount / village.population) * 100)}% priority group
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-500">Evacuation Posture</div>
                  <div className="text-sm font-bold text-blue-700 mt-1">
                    {village.evacuationStatus}
                  </div>
                  <div className="text-[11px] text-slate-500">ASDMA Protocol</div>
                </div>
              </div>
            </div>

            {/* 2. Multi-Hazard Risk Breakdown (Flood, Landslide & Terrain) */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                <span>2. Multi-Hazard Risk Breakdown &amp; Topography</span>
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Flood Hazard Tier</span>
                    <strong
                      style={{ color: GIS_RISK_PALETTE[village.floodRisk].hex }}
                    >
                      {village.floodRisk}
                    </strong>
                  </div>
                  <div className="text-[11px] text-slate-600 font-mono tabular-nums">
                    Elevation: {village.elevationM}m MSL · River Dist: {village.distanceToRiverKm}km
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Landslide Hazard Tier</span>
                    <strong
                      style={{ color: GIS_RISK_PALETTE[village.landslideRisk].hex }}
                    >
                      {village.landslideRisk}
                    </strong>
                  </div>
                  <div className="text-[11px] text-slate-600 font-mono tabular-nums">
                    Slope Angle: {village.slopeDeg}° · Saturation: {extendedGis.soilSaturationPct}%
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Rainfall & River Basin Telemetry */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <CloudRain className="w-3.5 h-3.5 text-blue-600" />
                <span>3. Local Rainfall &amp; Hydrological Telemetry (Simulated)</span>
              </h3>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <div className="text-slate-500">24h Rainfall</div>
                    <div className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                      {extendedGis.rainfall24hMm.toFixed(1)} mm
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">72h Cumulative</div>
                    <div className="font-mono tabular-nums font-bold text-blue-700 text-sm">
                      {extendedGis.rainfall72hMm.toFixed(1)} mm
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500">Soil Moisture</div>
                    <div className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                      {extendedGis.soilSaturationPct}%
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-200 text-slate-700">
                  Reference Gauge: <strong className="font-mono">{extendedGis.nearestGaugeStation}</strong>
                </div>
                {nearestReliefCentre && (
                  <div className="text-slate-700">
                    Assigned Relief Shelter: <strong>{nearestReliefCentre.name}</strong> (
                    <span className="font-mono">{extendedGis.distanceToReliefKm} km</span> ·{' '}
                    {nearestReliefCentre.currentOccupancy}/{nearestReliefCentre.capacity} occupied)
                  </div>
                )}
              </div>
            </div>

            {/* 4. Village Disaster History Timeline */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-700" />
                  <span>4. Recorded Village Disaster History ({extendedGis.disasterHistory.length})</span>
                </h3>
                <span className="text-[11px] text-slate-500 font-mono">2022–2026 Archive</span>
              </div>

              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {extendedGis.disasterHistory.map((item) => {
                  const histPal = GIS_RISK_PALETTE[item.severity];
                  return (
                    <div
                      key={item.eventId}
                      className="p-3 rounded-lg border border-slate-200 bg-white space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between text-slate-500">
                        <span>
                          <strong style={{ color: histPal.hex }}>{item.severity}</strong> ·{' '}
                          {item.hazardType} · <span className="font-mono">{item.date}</span>
                        </span>
                        <span className="font-mono tabular-nums">
                          Peak Rain: {item.peakRainfallMm} mm
                        </span>
                      </div>
                      <div className="font-semibold text-slate-900">
                        {item.riverStageOrSlopeNote}
                      </div>
                      <div className="text-slate-600">{item.damageSummary}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        Affected Population: {item.affectedPopulation.toLocaleString()} · Event ID:{' '}
                        {item.eventId}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Action Buttons for Selected Village */}
            <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onNavigate('flood-prediction')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
              >
                <CloudRain className="w-3.5 h-3.5" />
                <span>Flood Model</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('landslide-prediction')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Mountain className="w-3.5 h-3.5" />
                <span>Slope Model</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('resource-allocation')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>Dispatch Relief</span>
              </button>
            </div>
          </div>

          {/* Emergency Facilities & Relief Centres in Active Sector */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 font-display flex items-center gap-2">
              <Building2 className="w-4 h-4 text-blue-600" />
              <span>
                Emergency Response Facilities &amp; Shelters in View (
                {workspaceModel.emergencyFacilities.length +
                  workspaceModel.reliefCentres.length}
                )
              </span>
            </h3>
            <div className="divide-y divide-slate-200 max-h-60 overflow-y-auto text-xs">
              {workspaceModel.emergencyFacilities.map((fac) => (
                <div
                  key={fac.id}
                  onClick={() => {
                    setFocusedCoords([fac.lat, fac.lng]);
                    setFocusedZoom(11);
                  }}
                  className="py-2.5 cursor-pointer hover:bg-slate-50 px-2 rounded-md transition-colors space-y-0.5"
                >
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="font-semibold text-slate-900">{fac.name}</span>
                    <span className="font-mono text-[11px]">
                      {fac.facilityType.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="text-slate-600">{fac.equipmentSummary}</div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    {fac.districtName} · {fac.contactChannel}
                  </div>
                </div>
              ))}
              {workspaceModel.reliefCentres.map((rc) => (
                <div
                  key={rc.id}
                  onClick={() => {
                    setFocusedCoords([rc.lat, rc.lng]);
                    setFocusedZoom(11);
                  }}
                  className="py-2.5 cursor-pointer hover:bg-slate-50 px-2 rounded-md transition-colors space-y-0.5"
                >
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="font-semibold text-sky-800">{rc.name}</span>
                    <span className="font-mono tabular-nums">
                      {rc.currentOccupancy}/{rc.capacity} cap
                    </span>
                  </div>
                  <div className="text-slate-600">
                    {rc.villageName}, {rc.districtName} · Medical Staff: {rc.medicalStaffCount} ·
                    Water: {rc.waterSupplyStatus}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
