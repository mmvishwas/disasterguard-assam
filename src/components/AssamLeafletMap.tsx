import React, { useEffect, useMemo, useState } from 'react';
import {
  MapContainer,
  TileLayer,
  Polygon,
  CircleMarker,
  Popup,
  Tooltip,
  useMap,
} from 'react-leaflet';
import {
  DistrictRecord,
  ReliefCentreRecord,
  RiskLevel,
  VillageRecord,
} from '../types/disaster.ts';
import {
  buildFilteredGisWorkspace,
  classifyCompositeRisk,
  FilteredGisWorkspaceModel,
  GIS_RISK_PALETTE,
  GisLayerVisibilityState,
} from '../services/gisDataService.ts';

interface AssamLeafletMapProps {
  districts: DistrictRecord[];
  villages: VillageRecord[];
  reliefCentres: ReliefCentreRecord[];
  heightClass?: string;
  showControls?: boolean;
  workspaceModel?: FilteredGisWorkspaceModel;
  externalLayers?: GisLayerVisibilityState;
  selectedVillageId?: string;
  focusedCoordinates?: [number, number] | null;
  focusedZoom?: number;
  onSelectVillage?: (village: VillageRecord) => void;
}

const MapViewportController: React.FC<{
  targetCenter: [number, number] | null;
  targetZoom: number;
}> = ({ targetCenter, targetZoom }) => {
  const map = useMap();

  useEffect(() => {
    if (!targetCenter) return;
    map.flyTo(targetCenter, targetZoom, { duration: 0.75 });
  }, [map, targetCenter, targetZoom]);

  return null;
};

export const AssamLeafletMap: React.FC<AssamLeafletMapProps> = ({
  districts,
  villages,
  reliefCentres,
  heightClass = 'h-[440px]',
  showControls = true,
  workspaceModel,
  externalLayers,
  selectedVillageId,
  focusedCoordinates,
  focusedZoom = 7,
  onSelectVillage,
}) => {
  const [internalLayers, setInternalLayers] = useState<GisLayerVisibilityState>({
    districtBoundaries: true,
    floodRiskZones: true,
    landslideRiskZones: true,
    villageMarkers: true,
    villageSectors: true,
    reliefCentres: true,
    emergencyFacilities: true,
  });

  const [internalDistrictFilter, setInternalDistrictFilter] = useState<string>('ALL');
  const [internalHazardFilter, setInternalHazardFilter] = useState<
    'ALL' | 'FLOOD' | 'LANDSLIDE' | 'EROSION'
  >('ALL');
  const [internalTargetCenter, setInternalTargetCenter] = useState<[number, number] | null>(null);
  const [internalTargetZoom, setInternalTargetZoom] = useState<number>(7);
  const [baseTileMode, setBaseTileMode] = useState<'OSM_STANDARD' | 'OSM_TOPO'>('OSM_STANDARD');

  const activeLayers = externalLayers || internalLayers;

  const computedModel = useMemo(() => {
    if (workspaceModel) return workspaceModel;
    return buildFilteredGisWorkspace(districts, villages, reliefCentres, {
      districtName: internalDistrictFilter,
      disasterType: internalHazardFilter,
      riskLevel: 'ALL',
      searchQuery: '',
    });
  }, [
    workspaceModel,
    districts,
    villages,
    reliefCentres,
    internalDistrictFilter,
    internalHazardFilter,
  ]);

  const effectiveCenter = focusedCoordinates ?? internalTargetCenter;
  const effectiveZoom = focusedCoordinates ? focusedZoom : internalTargetZoom;

  const handleInternalDistrictSelect = (distName: string) => {
    setInternalDistrictFilter(distName);
    if (distName === 'ALL') {
      setInternalTargetCenter([26.35, 93.15]);
      setInternalTargetZoom(7);
      return;
    }
    const found = districts.find((d) => d.name === distName);
    if (found) {
      setInternalTargetCenter([found.lat, found.lng]);
      setInternalTargetZoom(9);
    }
  };

  const toggleInternalLayer = (key: keyof GisLayerVisibilityState) => {
    setInternalLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="flex flex-col">
      {showControls && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-200">
          {/* Layer Visibility Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'districtBoundaries', label: 'District Boundaries' },
                { key: 'floodRiskZones', label: 'Flood Zones' },
                { key: 'landslideRiskZones', label: 'Landslide Zones' },
                { key: 'villageMarkers', label: 'Villages' },
                { key: 'reliefCentres', label: 'Relief Camps' },
                { key: 'emergencyFacilities', label: 'SDRF / DEOC' },
              ] as { key: keyof GisLayerVisibilityState; label: string }[]
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleInternalLayer(item.key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  activeLayers[item.key]
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* District & Hazard Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter GIS map by disaster type"
              value={internalHazardFilter}
              onChange={(e) =>
                setInternalHazardFilter(
                  e.target.value as 'ALL' | 'FLOOD' | 'LANDSLIDE' | 'EROSION'
                )
              }
              className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="ALL">All Disasters</option>
              <option value="FLOOD">Flood Risk Only</option>
              <option value="LANDSLIDE">Landslide Risk Only</option>
              <option value="EROSION">Bank Erosion Only</option>
            </select>

            <select
              aria-label="Focus on Assam District"
              value={internalDistrictFilter}
              onChange={(e) => handleInternalDistrictSelect(e.target.value)}
              className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="ALL">All Assam Districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name} ({d.riskLevel})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
        {/* Top-Right Base Tile Switcher */}
        <div className="absolute top-3 right-3 z-[400] flex items-center gap-1 p-1 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg shadow-xs">
          <button
            type="button"
            onClick={() => setBaseTileMode('OSM_STANDARD')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
              baseTileMode === 'OSM_STANDARD'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            OpenStreetMap
          </button>
          <button
            type="button"
            onClick={() => setBaseTileMode('OSM_TOPO')}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
              baseTileMode === 'OSM_TOPO'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Terrain / Topo
          </button>
        </div>

        <MapContainer
          center={[26.35, 93.15]}
          zoom={7}
          scrollWheelZoom={true}
          className={`w-full ${heightClass}`}
        >
          <MapViewportController targetCenter={effectiveCenter} targetZoom={effectiveZoom} />

          {baseTileMode === 'OSM_STANDARD' ? (
            <TileLayer
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Assam Demo GIS'
            />
          ) : (
            <TileLayer
              url="https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png"
              attribution='Map data: &copy; OpenStreetMap contributors, SRTM | Map style: &copy; OpenTopoMap'
            />
          )}

          {/* 1. District-Level Geographical Boundaries */}
          {activeLayers.districtBoundaries &&
            computedModel.districtBoundaries.map((bnd) => {
              const palette = GIS_RISK_PALETTE[bnd.riskLevel];
              return (
                <Polygon
                  key={bnd.id}
                  positions={bnd.coordinates}
                  pathOptions={{
                    color: palette.borderHex,
                    weight: 2,
                    dashArray: '6 4',
                    fillColor: palette.fillHex,
                    fillOpacity: 0.08,
                  }}
                >
                  <Tooltip sticky direction="top">
                    <div className="text-xs">
                      <strong>{bnd.districtName} District Boundary</strong> · {bnd.riskLevel} (
                      {bnd.riskScore}/100)
                    </div>
                  </Tooltip>
                  <Popup>
                    <div className="text-xs space-y-1 min-w-[210px]">
                      <div className="text-[11px] text-slate-500 font-mono">
                        DISTRICT BOUNDARY · {bnd.dataSource}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{bnd.name}</div>
                      <div className="text-slate-600">{bnd.description}</div>
                      <div className="pt-1 border-t border-slate-200 text-slate-800">
                        Risk Tier: <strong style={{ color: palette.hex }}>{bnd.riskLevel}</strong> (
                        {bnd.riskScore}/100) · Area: <strong>{bnd.areaSqKm} sq km</strong>
                      </div>
                    </div>
                  </Popup>
                </Polygon>
              );
            })}

          {/* 2. Flood-Risk Zones */}
          {activeLayers.floodRiskZones &&
            computedModel.floodZones.map((fz) => {
              const palette = GIS_RISK_PALETTE[fz.riskLevel];
              return (
                <Polygon
                  key={fz.id}
                  positions={fz.coordinates}
                  pathOptions={{
                    color: '#1d4ed8',
                    weight: 2,
                    fillColor: palette.fillHex,
                    fillOpacity: 0.25,
                  }}
                >
                  <Tooltip sticky>
                    <div className="text-xs">
                      <strong>Flood Risk Zone:</strong> {fz.name} ({fz.riskLevel})
                    </div>
                  </Tooltip>
                  <Popup>
                    <div className="text-xs space-y-1 min-w-[215px]">
                      <div className="text-[11px] text-blue-700 font-semibold">
                        FLOOD INUNDATION ZONE · {fz.dataSource}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{fz.name}</div>
                      <div className="text-slate-600">{fz.description}</div>
                      <div className="pt-1 border-t border-slate-200">
                        Severity: <strong style={{ color: palette.hex }}>{fz.riskLevel}</strong> ·
                        Score: <strong>{fz.riskScore}/100</strong> · Area:{' '}
                        <strong>{fz.areaSqKm} sq km</strong>
                      </div>
                    </div>
                  </Popup>
                </Polygon>
              );
            })}

          {/* 3. Landslide-Risk Zones */}
          {activeLayers.landslideRiskZones &&
            computedModel.landslideZones.map((lz) => {
              const palette = GIS_RISK_PALETTE[lz.riskLevel];
              return (
                <Polygon
                  key={lz.id}
                  positions={lz.coordinates}
                  pathOptions={{
                    color: '#b45309',
                    weight: 2.5,
                    dashArray: '4 4',
                    fillColor: palette.fillHex,
                    fillOpacity: 0.28,
                  }}
                >
                  <Tooltip sticky>
                    <div className="text-xs">
                      <strong>Landslide Susceptibility Zone:</strong> {lz.name} ({lz.riskLevel})
                    </div>
                  </Tooltip>
                  <Popup>
                    <div className="text-xs space-y-1 min-w-[215px]">
                      <div className="text-[11px] text-amber-700 font-semibold">
                        LANDSLIDE SUSCEPTIBILITY ZONE · {lz.dataSource}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{lz.name}</div>
                      <div className="text-slate-600">{lz.description}</div>
                      <div className="pt-1 border-t border-slate-200">
                        Severity: <strong style={{ color: palette.hex }}>{lz.riskLevel}</strong> ·
                        Score: <strong>{lz.riskScore}/100</strong> · Area:{' '}
                        <strong>{lz.areaSqKm} sq km</strong>
                      </div>
                    </div>
                  </Popup>
                </Polygon>
              );
            })}

          {/* 4. Custom User-Uploaded GeoJSON Polygons */}
          {computedModel.customUploadedPolygons.map((customPoly) => {
            const palette = GIS_RISK_PALETTE[customPoly.riskLevel];
            return (
              <Polygon
                key={customPoly.id}
                positions={customPoly.coordinates}
                pathOptions={{
                  color: '#7c3aed',
                  weight: 3,
                  fillColor: palette.fillHex,
                  fillOpacity: 0.35,
                }}
              >
                <Tooltip sticky>
                  <div className="text-xs">
                    <strong>Imported GIS Feature:</strong> {customPoly.name} (
                    {customPoly.riskLevel})
                  </div>
                </Tooltip>
                <Popup>
                  <div className="text-xs space-y-1 min-w-[200px]">
                    <div className="text-[11px] font-mono text-purple-700">
                      EXTERNAL GEOJSON LAYER
                    </div>
                    <div className="font-bold text-slate-900">{customPoly.name}</div>
                    <div className="text-slate-600">{customPoly.description}</div>
                  </div>
                </Popup>
              </Polygon>
            );
          })}

          {/* 5. Village-Level Micro-Watershed / Cadastral Polygons */}
          {activeLayers.villageSectors &&
            computedModel.villages.map(({ village, extendedGis }) => {
              const riskTier: RiskLevel = classifyCompositeRisk(village.overallRiskScore);
              const palette = GIS_RISK_PALETTE[riskTier];
              const isSelected = selectedVillageId === village.id;
              return (
                <Polygon
                  key={`vil-poly-${village.id}`}
                  positions={extendedGis.sectorPolygon}
                  pathOptions={{
                    color: isSelected ? '#0f172a' : palette.hex,
                    weight: isSelected ? 2.5 : 1.5,
                    fillColor: palette.fillHex,
                    fillOpacity: isSelected ? 0.38 : 0.18,
                  }}
                  eventHandlers={{
                    click: () => {
                      if (onSelectVillage) onSelectVillage(village);
                    },
                  }}
                />
              );
            })}

          {/* 6. Village-Level Interactive Markers */}
          {activeLayers.villageMarkers &&
            computedModel.villages.map(({ village, extendedGis }) => {
              const riskTier: RiskLevel = classifyCompositeRisk(village.overallRiskScore);
              const palette = GIS_RISK_PALETTE[riskTier];
              const isSelected = selectedVillageId === village.id;

              return (
                <CircleMarker
                  key={village.id}
                  center={[village.lat, village.lng]}
                  radius={isSelected ? 11 : 8}
                  pathOptions={{
                    color: isSelected ? '#0f172a' : '#ffffff',
                    weight: isSelected ? 3 : 2,
                    fillColor: palette.hex,
                    fillOpacity: 0.96,
                  }}
                  eventHandlers={{
                    click: () => {
                      if (onSelectVillage) {
                        onSelectVillage(village);
                      }
                    },
                  }}
                >
                  <Tooltip direction="top" offset={[0, -6]}>
                    <div className="text-xs">
                      <strong>{village.name}</strong> ({village.districtName}) · Risk:{' '}
                      {village.overallRiskScore}/100 ({riskTier})
                    </div>
                  </Tooltip>
                  <Popup>
                    <div className="text-xs space-y-1.5 min-w-[230px]">
                      <div className="text-[11px] text-slate-500 font-mono">
                        VILLAGE NODE · {extendedGis.cadastralCode} · {village.dataSource}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{village.name}</div>
                      <div className="text-slate-600">
                        District: <strong>{village.districtName}</strong> ({extendedGis.revenueCircle})
                      </div>
                      <div className="pt-1 border-t border-slate-200 space-y-0.5 text-slate-800">
                        <div>
                          Composite Risk:{' '}
                          <strong style={{ color: palette.hex }}>
                            {village.overallRiskScore}/100 ({riskTier})
                          </strong>
                        </div>
                        <div>
                          Flood: <strong>{village.floodRisk}</strong> · Landslide:{' '}
                          <strong>{village.landslideRisk}</strong>
                        </div>
                        <div>
                          Population: <strong>{village.population.toLocaleString()}</strong> (Vuln:{' '}
                          {village.vulnerableCount.toLocaleString()})
                        </div>
                        <div>
                          24h / 72h Rain: <strong>{extendedGis.rainfall24hMm} mm</strong> /{' '}
                          <strong>{extendedGis.rainfall72hMm} mm</strong>
                        </div>
                        <div>
                          Disaster History:{' '}
                          <strong>{extendedGis.disasterHistory.length} recorded events</strong>
                        </div>
                      </div>
                      {onSelectVillage && (
                        <button
                          type="button"
                          onClick={() => onSelectVillage(village)}
                          className="w-full mt-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                        >
                          Inspect Full Village Detail Panel
                        </button>
                      )}
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}

          {/* 7. Relief Centres */}
          {activeLayers.reliefCentres &&
            computedModel.reliefCentres.map((rc) => {
              const occPct = Math.round((rc.currentOccupancy / rc.capacity) * 100);
              return (
                <CircleMarker
                  key={rc.id}
                  center={[rc.lat, rc.lng]}
                  radius={7}
                  pathOptions={{
                    color: '#0f172a',
                    weight: 2,
                    fillColor: '#0284c7',
                    fillOpacity: 0.95,
                  }}
                >
                  <Tooltip direction="top">
                    <div className="text-xs">
                      <strong>Relief Shelter:</strong> {rc.name} ({occPct}% full)
                    </div>
                  </Tooltip>
                  <Popup>
                    <div className="text-xs space-y-1 min-w-[215px]">
                      <div className="text-[11px] font-semibold text-sky-700">
                        RELIEF CAMP SHELTER · {rc.dataSource}
                      </div>
                      <div className="text-sm font-bold text-slate-900">{rc.name}</div>
                      <div className="text-slate-600">
                        {rc.villageName}, {rc.districtName}
                      </div>
                      <div className="pt-1 border-t border-slate-200 space-y-0.5 text-slate-800">
                        <div>
                          Occupancy:{' '}
                          <strong>
                            {rc.currentOccupancy.toLocaleString()} / {rc.capacity.toLocaleString()}{' '}
                            ({occPct}%)
                          </strong>
                        </div>
                        <div>
                          Medical Staff: <strong>{rc.medicalStaffCount} personnel</strong>
                        </div>
                        <div>
                          Water Supply: <strong>{rc.waterSupplyStatus}</strong>
                        </div>
                        <div>
                          Officer: <strong>{rc.contactPerson}</strong> ({rc.contactPhone})
                        </div>
                      </div>
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}

          {/* 8. Emergency Facilities (SDRF Bases, DEOCs, Trauma Hubs, Boat Stations) */}
          {activeLayers.emergencyFacilities &&
            computedModel.emergencyFacilities.map((fac) => (
              <CircleMarker
                key={fac.id}
                center={[fac.lat, fac.lng]}
                radius={7}
                pathOptions={{
                  color: '#ffffff',
                  weight: 2,
                  fillColor: '#0f172a',
                  fillOpacity: 0.95,
                }}
              >
                <Tooltip direction="top">
                  <div className="text-xs">
                    <strong>{fac.facilityType.replace(/_/g, ' ')}:</strong> {fac.name}
                  </div>
                </Tooltip>
                <Popup>
                  <div className="text-xs space-y-1 min-w-[225px]">
                    <div className="text-[11px] font-mono font-semibold text-slate-700">
                      EMERGENCY RESPONSE FACILITY · {fac.facilityType.replace(/_/g, ' ')}
                    </div>
                    <div className="text-sm font-bold text-slate-900">{fac.name}</div>
                    <div className="text-slate-600">
                      District: {fac.districtName} · Near {fac.nearestVillage}
                    </div>
                    <div className="pt-1 border-t border-slate-200 space-y-0.5 text-slate-800">
                      <div>
                        Status: <strong>{fac.operationalStatus.replace(/_/g, ' ')}</strong> ·
                        Personnel: <strong>{fac.personnelCount}</strong>
                      </div>
                      <div>
                        Equipment: <strong>{fac.equipmentSummary}</strong>
                      </div>
                      <div>
                        Comms: <strong>{fac.contactChannel}</strong>
                      </div>
                    </div>
                  </div>
                </Popup>
              </CircleMarker>
            ))}
        </MapContainer>

        {/* Bottom-Left Risk & Layer Color Legend */}
        <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700 shadow-xs max-w-[92%]">
          <div className="font-semibold text-slate-900 mb-1.5 flex items-center justify-between gap-4">
            <span>Assam GIS Risk &amp; Infrastructure Legend (Demonstration Data)</span>
            <span className="font-mono text-[11px] text-slate-500">CRS: EPSG:4326</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {(['CRITICAL', 'HIGH', 'MODERATE', 'LOW'] as RiskLevel[]).map((lvl) => {
              const p = GIS_RISK_PALETTE[lvl];
              return (
                <span key={lvl} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block"
                    style={{ backgroundColor: p.hex }}
                  />
                  <span>
                    {p.label} ({p.scoreRange})
                  </span>
                </span>
              );
            })}
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-600 ring-1 ring-slate-900 inline-block" />
              <span>Relief Centre</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-900 ring-1 ring-white inline-block" />
              <span>SDRF / DEOC Facility</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
