import {
  DistrictRecord,
  ReliefCentreRecord,
  RiskLevel,
  VillageRecord,
} from '../types/disaster.ts';
import {
  DEMO_DISTRICT_BOUNDARIES,
  DEMO_EMERGENCY_FACILITIES,
  DEMO_FLOOD_RISK_ZONES,
  DEMO_LANDSLIDE_RISK_ZONES,
  DEMO_VILLAGE_EXTENDED_GIS,
  EmergencyFacilityRecord,
  GisPolygonFeature,
  VillageExtendedGisMetadata,
} from '../data/assamGisBoundaries.ts';

export type GisDisasterTypeFilter = 'ALL' | 'FLOOD' | 'LANDSLIDE' | 'EROSION';
export type GisRiskLevelFilter = 'ALL' | 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';

export interface GisLayerVisibilityState {
  districtBoundaries: boolean;
  floodRiskZones: boolean;
  landslideRiskZones: boolean;
  villageMarkers: boolean;
  villageSectors: boolean;
  reliefCentres: boolean;
  emergencyFacilities: boolean;
}

export interface GisFilterCriteria {
  districtName: string; // 'ALL' or district name
  disasterType: GisDisasterTypeFilter;
  riskLevel: GisRiskLevelFilter;
  searchQuery: string;
}

export interface EnrichedVillageGisProfile {
  village: VillageRecord;
  district?: DistrictRecord;
  extendedGis: VillageExtendedGisMetadata;
  nearestReliefCentre?: ReliefCentreRecord;
}

export interface FilteredGisWorkspaceModel {
  districtBoundaries: GisPolygonFeature[];
  floodZones: GisPolygonFeature[];
  landslideZones: GisPolygonFeature[];
  villages: EnrichedVillageGisProfile[];
  reliefCentres: ReliefCentreRecord[];
  emergencyFacilities: EmergencyFacilityRecord[];
  customUploadedPolygons: GisPolygonFeature[];
  summaryCounts: {
    districtsInView: number;
    villagesInView: number;
    floodZonesInView: number;
    landslideZonesInView: number;
    reliefCentresInView: number;
    facilitiesInView: number;
    criticalVillagesCount: number;
  };
}

/**
 * Color specification for Low, Moderate, High, and Critical risk levels
 * across all GIS polygons, village nodes, and legend items.
 */
export const GIS_RISK_PALETTE: Record<
  RiskLevel,
  {
    hex: string;
    fillHex: string;
    borderHex: string;
    badgeBg: string;
    badgeText: string;
    label: string;
    scoreRange: string;
  }
> = {
  CRITICAL: {
    hex: '#dc2626',
    fillHex: '#ef4444',
    borderHex: '#b91c1c',
    badgeBg: 'bg-red-50',
    badgeText: 'text-red-700',
    label: 'Critical Risk',
    scoreRange: '85–100',
  },
  HIGH: {
    hex: '#d97706',
    fillHex: '#f59e0b',
    borderHex: '#b45309',
    badgeBg: 'bg-amber-50',
    badgeText: 'text-amber-700',
    label: 'High Risk',
    scoreRange: '68–84',
  },
  MODERATE: {
    hex: '#2563eb',
    fillHex: '#3b82f6',
    borderHex: '#1d4ed8',
    badgeBg: 'bg-blue-50',
    badgeText: 'text-blue-700',
    label: 'Moderate Risk',
    scoreRange: '42–67',
  },
  LOW: {
    hex: '#16a34a',
    fillHex: '#22c55e',
    borderHex: '#15803d',
    badgeBg: 'bg-emerald-50',
    badgeText: 'text-emerald-700',
    label: 'Low Risk',
    scoreRange: '0–41',
  },
};

export function classifyCompositeRisk(score: number): RiskLevel {
  if (score >= 85) return 'CRITICAL';
  if (score >= 68) return 'HIGH';
  if (score >= 42) return 'MODERATE';
  return 'LOW';
}

/**
 * Builds the enriched village GIS profile by combining core village telemetry
 * with extended cadastral polygons, rainfall observations, and disaster history.
 */
export function buildEnrichedVillageProfile(
  village: VillageRecord,
  districts: DistrictRecord[],
  reliefCentres: ReliefCentreRecord[]
): EnrichedVillageGisProfile {
  const district = districts.find(
    (d) => d.id === village.districtId || d.name === village.districtName
  );

  const fallbackMeta: VillageExtendedGisMetadata = {
    villageId: village.id,
    cadastralCode: `AS-${village.id}`,
    revenueCircle: `${village.districtName} Revenue Circle`,
    householdsCount: Math.round(village.population / 5),
    rainfall24hMm: district ? district.currentRainfallMm : 125.0,
    rainfall72hMm: district ? Math.round(district.currentRainfallMm * 2.35) : 295.0,
    soilSaturationPct: village.overallRiskScore >= 85 ? 92.0 : 83.0,
    nearestGaugeStation: district
      ? `${district.riverBasin} Gauge (${district.riverLevelM}m / Danger ${district.dangerLevelM}m)`
      : 'Assam Basin Telemetry Station',
    nearestReliefCentreId: reliefCentres[0]?.id || 'RC-MAJ-01',
    distanceToReliefKm: 3.2,
    sectorPolygon: [
      [village.lat + 0.014, village.lng - 0.016],
      [village.lat + 0.015, village.lng + 0.016],
      [village.lat - 0.014, village.lng + 0.017],
      [village.lat - 0.015, village.lng - 0.015],
    ],
    disasterHistory: [
      {
        eventId: `HIST-${village.id}-2026`,
        date: 'Nov 2026',
        year: 2026,
        hazardType: village.landslideRisk === 'CRITICAL' ? 'LANDSLIDE' : 'FLOOD',
        severity: classifyCompositeRisk(village.overallRiskScore),
        peakRainfallMm: district ? district.currentRainfallMm : 130.0,
        riverStageOrSlopeNote: 'Simulated monsoon threshold exceedance.',
        affectedPopulation: village.population,
        damageSummary: 'Under active monitoring by District Disaster Management Authority.',
      },
    ],
  };

  const extendedGis = DEMO_VILLAGE_EXTENDED_GIS[village.id] || fallbackMeta;
  const nearestReliefCentre =
    reliefCentres.find((rc) => rc.id === extendedGis.nearestReliefCentreId) ||
    reliefCentres.find((rc) => rc.districtName === village.districtName) ||
    reliefCentres[0];

  return {
    village,
    district,
    extendedGis,
    nearestReliefCentre,
  };
}

/**
 * Filters all GIS layers (District Boundaries, Flood Risk Zones, Landslide Risk Zones,
 * Villages, Relief Centres, and Emergency Facilities) according to selected criteria.
 */
export function buildFilteredGisWorkspace(
  districts: DistrictRecord[],
  villages: VillageRecord[],
  reliefCentres: ReliefCentreRecord[],
  criteria: GisFilterCriteria,
  customPolygons: GisPolygonFeature[] = []
): FilteredGisWorkspaceModel {
  const { districtName, disasterType, riskLevel, searchQuery } = criteria;
  const normalizedQuery = searchQuery.trim().toLowerCase();

  // 1. District Boundaries merged with live district risk levels
  const districtBoundaries = DEMO_DISTRICT_BOUNDARIES.map((poly) => {
    const liveDist = districts.find(
      (d) => d.id === poly.districtId || d.name === poly.districtName
    );
    if (!liveDist) return poly;
    return {
      ...poly,
      riskLevel: liveDist.riskLevel,
      riskScore: Math.max(liveDist.floodRiskScore, liveDist.landslideRiskScore),
    };
  }).filter((poly) => {
    if (districtName !== 'ALL' && poly.districtName !== districtName) return false;
    if (riskLevel !== 'ALL' && poly.riskLevel !== riskLevel) return false;
    return true;
  });

  // 2. Flood-Risk Zones
  const floodZones = DEMO_FLOOD_RISK_ZONES.filter((fz) => {
    if (disasterType === 'LANDSLIDE') return false;
    if (districtName !== 'ALL' && fz.districtName !== districtName) return false;
    if (riskLevel !== 'ALL' && fz.riskLevel !== riskLevel) return false;
    return true;
  });

  // 3. Landslide-Risk Zones
  const landslideZones = DEMO_LANDSLIDE_RISK_ZONES.filter((lz) => {
    if (disasterType === 'FLOOD' || disasterType === 'EROSION') return false;
    if (districtName !== 'ALL' && lz.districtName !== districtName) return false;
    if (riskLevel !== 'ALL' && lz.riskLevel !== riskLevel) return false;
    return true;
  });

  // 4. Enriched Villages
  const enrichedVillages = villages
    .map((v) => buildEnrichedVillageProfile(v, districts, reliefCentres))
    .filter(({ village, extendedGis }) => {
      if (districtName !== 'ALL' && village.districtName !== districtName) return false;

      const effectiveRisk: RiskLevel =
        disasterType === 'FLOOD'
          ? village.floodRisk
          : disasterType === 'LANDSLIDE'
          ? village.landslideRisk
          : classifyCompositeRisk(village.overallRiskScore);

      if (disasterType === 'FLOOD' && village.floodRisk === 'LOW') return false;
      if (disasterType === 'LANDSLIDE' && village.landslideRisk === 'LOW') return false;
      if (
        disasterType === 'EROSION' &&
        village.distanceToRiverKm > 0.7 &&
        !extendedGis.disasterHistory.some((h) => h.hazardType === 'EROSION')
      ) {
        return false;
      }

      if (riskLevel !== 'ALL' && effectiveRisk !== riskLevel) return false;

      if (
        normalizedQuery &&
        !village.name.toLowerCase().includes(normalizedQuery) &&
        !village.districtName.toLowerCase().includes(normalizedQuery) &&
        !extendedGis.cadastralCode.toLowerCase().includes(normalizedQuery)
      ) {
        return false;
      }

      return true;
    });

  // 5. Relief Centres
  const filteredReliefCentres = reliefCentres.filter((rc) => {
    if (districtName !== 'ALL' && rc.districtName !== districtName) return false;
    if (
      normalizedQuery &&
      !rc.name.toLowerCase().includes(normalizedQuery) &&
      !rc.villageName.toLowerCase().includes(normalizedQuery)
    ) {
      return false;
    }
    return true;
  });

  // 6. Emergency Response Facilities
  const filteredFacilities = DEMO_EMERGENCY_FACILITIES.filter((fac) => {
    if (districtName !== 'ALL' && fac.districtName !== districtName) return false;
    return true;
  });

  const criticalVillagesCount = enrichedVillages.filter(
    (ev) => classifyCompositeRisk(ev.village.overallRiskScore) === 'CRITICAL'
  ).length;

  return {
    districtBoundaries,
    floodZones,
    landslideZones,
    villages: enrichedVillages,
    reliefCentres: filteredReliefCentres,
    emergencyFacilities: filteredFacilities,
    customUploadedPolygons: customPolygons,
    summaryCounts: {
      districtsInView: districtBoundaries.length,
      villagesInView: enrichedVillages.length,
      floodZonesInView: floodZones.length,
      landslideZonesInView: landslideZones.length,
      reliefCentresInView: filteredReliefCentres.length,
      facilitiesInView: filteredFacilities.length,
      criticalVillagesCount,
    },
  };
}

/**
 * Adapter to parse an external GeoJSON FeatureCollection (e.g., from QGIS / ASDMA / Survey of India)
 * into `GisPolygonFeature[]` so actual GIS datasets can be loaded at runtime.
 */
export function parseExternalGeoJsonDataset(rawJsonText: string): GisPolygonFeature[] {
  const parsed = JSON.parse(rawJsonText);
  if (!parsed || parsed.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
    throw new Error('GeoJSON must be a valid FeatureCollection containing a features array.');
  }

  const results: GisPolygonFeature[] = [];
  parsed.features.forEach((feat: any, idx: number) => {
    const geom = feat?.geometry;
    const props = feat?.properties || {};
    if (!geom || (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon')) {
      return;
    }
    const rawRing: [number, number][] =
      geom.type === 'Polygon' ? geom.coordinates?.[0] : geom.coordinates?.[0]?.[0];
    if (!Array.isArray(rawRing) || rawRing.length < 3) return;

    // Convert GeoJSON [lng, lat] to Leaflet [lat, lng]
    const coords: [number, number][] = rawRing.map((pair: any) => [
      Number(pair[1]),
      Number(pair[0]),
    ]);

    const score = Number(props.riskScore ?? props.risk_score ?? 75);
    const level: RiskLevel =
      props.riskLevel || props.risk_level || classifyCompositeRisk(score);

    results.push({
      id: String(props.id || `EXT-GIS-${idx + 1}`),
      name: String(props.name || props.DISTRICT || `Imported GIS Zone #${idx + 1}`),
      districtId: String(props.districtId || 'DIST-EXT'),
      districtName: String(props.districtName || props.district || 'Assam Custom Sector'),
      layerType: props.layerType || 'FLOOD_RISK_ZONE',
      hazardType: props.hazardType || 'FLOOD',
      riskLevel: level,
      riskScore: score,
      areaSqKm: Number(props.areaSqKm || 120),
      description: String(
        props.description || 'User-imported GeoJSON polygon layer verified for Assam GIS.'
      ),
      dataSource: 'EXTERNAL_UPLOADED_GIS',
      coordinates: coords,
    });
  });

  if (results.length === 0) {
    throw new Error('No valid Polygon or MultiPolygon features found in the provided GeoJSON.');
  }

  return results;
}
