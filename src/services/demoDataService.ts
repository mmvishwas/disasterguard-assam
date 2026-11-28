import {
  AlertRecord,
  DashboardSummaryResponse,
  DisasterEventRecord,
  DistrictRecord,
  PredictionRecord,
  ReliefCentreRecord,
  ResourceRecord,
  RiskLevel,
  VillageRecord,
} from '../types/disaster.ts';

export interface DashboardFilterState {
  districtName: string; // 'ALL' or specific district name
  hazardType: 'ALL' | 'FLOOD' | 'LANDSLIDE' | 'EROSION';
  dateFilter: 'ALL_DATES' | '2026-11-04' | '2026-11-03' | '2026-11-02';
}

export interface RiskDistributionItem {
  name: string;
  districtName: string;
  score: number;
  riskCategory: RiskLevel;
  thresholdRef: number;
}

export interface RiskTierSummary {
  tier: RiskLevel;
  label: string;
  floodCount: number;
  landslideCount: number;
}

export interface FilteredDashboardViewModel {
  kpis: {
    totalMonitoredDistricts: number;
    totalMonitoredVillages: number;
    activeAlertsCount: number;
    highRiskLocationsCount: number;
    estimatedAffectedPopulation: number;
    availableReliefResourcesPct: number;
    totalAvailableUnits: number;
    criticalShortageCount: number;
  };
  filteredDistricts: DistrictRecord[];
  filteredVillages: VillageRecord[];
  filteredAlerts: AlertRecord[];
  filteredEvents: DisasterEventRecord[];
  filteredPredictions: PredictionRecord[];
  filteredReliefCentres: ReliefCentreRecord[];
  filteredResources: ResourceRecord[];
  rainfallTrendData: {
    day: string;
    dateIso: string;
    brahmaputraUpperMm: number;
    barakValleyMm: number;
    hillDistrictsMm: number;
    selectedDistrictMm?: number;
    historicalAvgMm: number;
  }[];
  floodDistributionData: RiskDistributionItem[];
  landslideDistributionData: RiskDistributionItem[];
  riskTierBreakdown: RiskTierSummary[];
  filterMetadata: {
    activeFilterCount: number;
    dataClassificationLabel: string;
    dateWindowLabel: string;
  };
}

export const AVAILABLE_DATE_FILTERS: {
  id: DashboardFilterState['dateFilter'];
  label: string;
}[] = [
  { id: 'ALL_DATES', label: '7-Day Monsoon Window (Oct 29 – Nov 04)' },
  { id: '2026-11-04', label: 'Nov 04, 2026 (Current 24h Peak)' },
  { id: '2026-11-03', label: 'Nov 03, 2026 (Yesterday)' },
  { id: '2026-11-02', label: 'Nov 02, 2026 (48h Prior)' },
];

export const AVAILABLE_HAZARD_FILTERS: {
  id: DashboardFilterState['hazardType'];
  label: string;
}[] = [
  { id: 'ALL', label: 'All Hazard Types' },
  { id: 'FLOOD', label: 'Flood Risk' },
  { id: 'LANDSLIDE', label: 'Landslide Risk' },
  { id: 'EROSION', label: 'Bank Erosion' },
];

const RAINFALL_DATE_MAP: Record<string, string> = {
  'Oct 29': '2026-10-29',
  'Oct 30': '2026-10-30',
  'Oct 31': '2026-10-31',
  'Nov 01': '2026-11-01',
  'Nov 02': '2026-11-02',
  'Nov 03': '2026-11-03',
  'Nov 04': '2026-11-04',
};

function classifyScore(score: number): RiskLevel {
  if (score >= 85) return 'CRITICAL';
  if (score >= 68) return 'HIGH';
  if (score >= 42) return 'MODERATE';
  return 'LOW';
}

/**
 * Dedicated Demo Data Service for the Overview Dashboard.
 * Transforms, filters, and aggregates platform data for all KPI cards,
 * GIS map layers, rainfall trends, flood & landslide risk distributions,
 * disaster events, alerts, and relief resource availability.
 */
export function buildFilteredDashboardModel(
  rawData: DashboardSummaryResponse,
  filters: DashboardFilterState
): FilteredDashboardViewModel {
  const { districtName, hazardType, dateFilter } = filters;

  // 1. Filter Districts
  const filteredDistricts = rawData.districts.filter((d) => {
    if (districtName !== 'ALL' && d.name !== districtName) return false;
    if (hazardType === 'FLOOD') return d.floodRiskScore >= 40;
    if (hazardType === 'LANDSLIDE') return d.landslideRiskScore >= 20;
    return true;
  });

  // 2. Filter Villages
  const filteredVillages = rawData.villages.filter((v) => {
    if (districtName !== 'ALL' && v.districtName !== districtName) return false;
    if (hazardType === 'FLOOD') {
      return v.floodRisk === 'CRITICAL' || v.floodRisk === 'HIGH' || v.floodRisk === 'MODERATE';
    }
    if (hazardType === 'LANDSLIDE') {
      return (
        v.landslideRisk === 'CRITICAL' ||
        v.landslideRisk === 'HIGH' ||
        v.landslideRisk === 'MODERATE'
      );
    }
    if (hazardType === 'EROSION') {
      return v.distanceToRiverKm <= 0.7;
    }
    return true;
  });

  // 3. Filter Alerts by District, Hazard Type, and Date
  const filteredAlerts = rawData.recentAlerts.filter((a) => {
    if (districtName !== 'ALL' && a.districtName !== districtName) return false;
    if (hazardType !== 'ALL' && a.hazardType !== hazardType) return false;
    if (dateFilter !== 'ALL_DATES' && !a.issuedAt.startsWith(dateFilter)) {
      return false;
    }
    return true;
  });

  // 4. Filter Disaster Events by District, Hazard Type, and Date
  const filteredEvents = rawData.disasterEvents.filter((ev) => {
    if (
      districtName !== 'ALL' &&
      !ev.districtsAffected.toLowerCase().includes(districtName.split(' ')[0].toLowerCase())
    ) {
      return false;
    }
    if (hazardType !== 'ALL' && ev.hazardType !== hazardType) return false;
    if (dateFilter !== 'ALL_DATES' && !ev.startedAt.startsWith(dateFilter)) {
      // Include active ongoing events started on or before the selected date
      const eventDate = ev.startedAt.slice(0, 10);
      if (eventDate > dateFilter) return false;
    }
    return true;
  });

  // 5. Filter Predictions
  const filteredPredictions = rawData.recentPredictions.filter((p) => {
    if (districtName !== 'ALL' && p.districtName !== districtName) return false;
    if (hazardType === 'FLOOD' && p.hazardType !== 'FLOOD') return false;
    if (hazardType === 'LANDSLIDE' && p.hazardType !== 'LANDSLIDE') return false;
    if (dateFilter !== 'ALL_DATES' && !p.predictedAt.startsWith(dateFilter)) return false;
    return true;
  });

  // 6. Filter Relief Centres
  const filteredReliefCentres = rawData.reliefCentres.filter((rc) => {
    if (districtName !== 'ALL' && rc.districtName !== districtName) return false;
    return true;
  });

  // 7. Filter Resources (by depot relevance or hazard category)
  const filteredResources = rawData.resources.filter((res) => {
    if (hazardType === 'FLOOD' && res.category === 'SHELTER_KITS') return true;
    return true;
  });

  // 8. Compute Rainfall Trend Series
  const selectedDistObj =
    districtName !== 'ALL'
      ? rawData.districts.find((d) => d.name === districtName)
      : undefined;

  const rainfallTrendData = rawData.rainfallSeries
    .map((point, index, arr) => {
      const dateIso = RAINFALL_DATE_MAP[point.day] || '2026-11-04';
      const ratio = (index + 3) / (arr.length + 2);
      const selectedDistrictMm = selectedDistObj
        ? Math.round(selectedDistObj.currentRainfallMm * ratio * 10) / 10
        : undefined;
      return {
        ...point,
        dateIso,
        selectedDistrictMm,
      };
    })
    .filter((pt) => {
      if (dateFilter === 'ALL_DATES') return true;
      return pt.dateIso <= dateFilter;
    });

  // 9. Compute Flood Risk Distribution Chart Data
  const floodDistributionData: RiskDistributionItem[] = (
    filteredDistricts.length > 0 ? filteredDistricts : rawData.districts
  )
    .map((d) => ({
      name: d.name.split(' ')[0],
      districtName: d.name,
      score: d.floodRiskScore,
      riskCategory: classifyScore(d.floodRiskScore),
      thresholdRef: 70,
    }))
    .sort((a, b) => b.score - a.score);

  // 10. Compute Landslide Risk Distribution Chart Data
  const landslideDistributionData: RiskDistributionItem[] = (
    filteredDistricts.length > 0 ? filteredDistricts : rawData.districts
  )
    .map((d) => ({
      name: d.name.split(' ')[0],
      districtName: d.name,
      score: d.landslideRiskScore,
      riskCategory: classifyScore(d.landslideRiskScore),
      thresholdRef: 65,
    }))
    .sort((a, b) => b.score - a.score);

  // 11. Compute Risk Tier Breakdown across filtered districts
  const tiers: { tier: RiskLevel; label: string }[] = [
    { tier: 'CRITICAL', label: 'Critical (85–100)' },
    { tier: 'HIGH', label: 'High (68–84)' },
    { tier: 'MODERATE', label: 'Moderate (42–67)' },
    { tier: 'LOW', label: 'Low (0–41)' },
  ];

  const riskTierBreakdown: RiskTierSummary[] = tiers.map((t) => ({
    tier: t.tier,
    label: t.label,
    floodCount: floodDistributionData.filter((item) => item.riskCategory === t.tier).length,
    landslideCount: landslideDistributionData.filter((item) => item.riskCategory === t.tier)
      .length,
  }));

  // 12. Compute Dynamic KPIs from filtered sets
  const totalMonitoredDistricts = filteredDistricts.length;
  const totalMonitoredVillages = filteredDistricts.reduce(
    (sum, d) => sum + d.monitoredVillagesCount,
    0
  );

  const activeAlertsCount = filteredAlerts.filter(
    (a) => a.status === 'ACTIVE_VERIFIED' || a.status === 'PENDING_APPROVAL'
  ).length;

  const highRiskLocationsCount = filteredVillages.filter((v) => {
    if (hazardType === 'FLOOD') {
      return v.floodRisk === 'CRITICAL' || v.floodRisk === 'HIGH';
    }
    if (hazardType === 'LANDSLIDE') {
      return v.landslideRisk === 'CRITICAL' || v.landslideRisk === 'HIGH';
    }
    return (
      v.floodRisk === 'CRITICAL' ||
      v.floodRisk === 'HIGH' ||
      v.landslideRisk === 'CRITICAL' ||
      v.landslideRisk === 'HIGH'
    );
  }).length;

  const estimatedAffectedPopulation =
    districtName === 'ALL' && hazardType === 'ALL'
      ? filteredEvents.reduce((sum, e) => sum + e.estimatedAffectedPop, 0)
      : filteredVillages.reduce((sum, v) => sum + v.population, 0);

  const totalStockSum = filteredResources.reduce((acc, r) => acc + r.totalStock, 0);
  const availableStockSum = filteredResources.reduce((acc, r) => acc + r.availableStock, 0);
  const availableReliefResourcesPct =
    totalStockSum > 0 ? Math.round((availableStockSum / totalStockSum) * 100) : 0;

  const criticalShortageCount = filteredResources.filter(
    (r) => r.status === 'CRITICAL_SHORTAGE' || r.status === 'LOW_STOCK'
  ).length;

  const activeFilterCount =
    (districtName !== 'ALL' ? 1 : 0) +
    (hazardType !== 'ALL' ? 1 : 0) +
    (dateFilter !== 'ALL_DATES' ? 1 : 0);

  const dateWindowLabel =
    AVAILABLE_DATE_FILTERS.find((d) => d.id === dateFilter)?.label ||
    '7-Day Monsoon Window';

  return {
    kpis: {
      totalMonitoredDistricts,
      totalMonitoredVillages,
      activeAlertsCount,
      highRiskLocationsCount,
      estimatedAffectedPopulation,
      availableReliefResourcesPct,
      totalAvailableUnits: availableStockSum,
      criticalShortageCount,
    },
    filteredDistricts,
    filteredVillages,
    filteredAlerts,
    filteredEvents,
    filteredPredictions,
    filteredReliefCentres,
    filteredResources,
    rainfallTrendData,
    floodDistributionData,
    landslideDistributionData,
    riskTierBreakdown,
    filterMetadata: {
      activeFilterCount,
      dataClassificationLabel: 'SIMULATED PROTOTYPE DATASET · DEMO SERVICE',
      dateWindowLabel,
    },
  };
}
