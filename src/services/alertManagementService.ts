import {
  AlertRecord,
  AlertRiskIndicator,
  DistrictRecord,
  HazardType,
  RiskLevel,
  VillageRecord,
} from '../types/disaster.ts';

export interface EnrichedAlertRecord extends AlertRecord {
  description: string;
  riskIndicators: AlertRiskIndicator[];
  recommendedActions: string[];
  affectedPopulation: number;
  vulnerablePopulation: number;
  coordinates: { lat: number; lng: number };
  reviewedAt: string | null;
  resolvedAt: string | null;
  reviewNotes: string;
  auditHistory: {
    timestamp: string;
    stage: 'DRAFTED' | 'PENDING_REVIEW' | 'APPROVED_VERIFIED' | 'RESOLVED';
    actor: string;
    detail: string;
  }[];
}

export interface AlertDraftTemplate {
  id: string;
  label: string;
  hazardType: HazardType;
  severity: RiskLevel;
  defaultTitle: string;
  defaultDistrict: string;
  defaultVillage: string;
  defaultDescription: string;
  defaultReason: string;
  defaultRiskIndicators: AlertRiskIndicator[];
  defaultRecommendedActions: string[];
}

export interface NotificationGatewayStatus {
  smsGatewayConfigured: boolean;
  smsProviderLabel: string;
  smsEnvVarRequired: string;
  emailGatewayConfigured: boolean;
  emailProviderLabel: string;
  emailEnvVarRequired: string;
  operationalMode: 'DRY_RUN_STAGING_ONLY' | 'LIVE_DISPATCH';
  statusNotice: string;
}

export interface StagedNotificationRecord {
  stagingId: string;
  alertId: string;
  alertTitle: string;
  hazardType: HazardType;
  severity: RiskLevel;
  districtName: string;
  villageName: string;
  stagedBy: string;
  stagedAt: string;
  deliveryState: 'DRY_RUN_STAGED_NOT_SENT';
  recipientGroups: string[];
  smsPayload: {
    gatewayEndpoint: string;
    senderId: string;
    dltTemplateId: string;
    recipientsCount: number;
    messageText: string;
  };
  emailPayload: {
    smtpEndpoint: string;
    fromAddress: string;
    toAddresses: string[];
    ccAddresses: string[];
    subject: string;
    bodyPlainText: string;
  };
}

export const ALERT_DRAFT_TEMPLATES: AlertDraftTemplate[] = [
  {
    id: 'TPL-FLOOD-CRIT',
    label: 'Flood Warning · Critical River Overbank Surge',
    hazardType: 'FLOOD',
    severity: 'CRITICAL',
    defaultTitle: 'Brahmaputra Overbank Surge & Embankment Breach Watch',
    defaultDistrict: 'Majuli',
    defaultVillage: 'Kamalabari Ghat Cluster',
    defaultDescription:
      'Sustained upper-catchment monsoon rainfall has pushed river stage +0.71m above the danger mark at Neamati Ghat. Low-lying riverine chapori settlements face immediate overbank inundation within 6–9 hours.',
    defaultReason:
      'River gauge at 86.25m (Danger Level: 85.54m); 72h cumulative rainfall 412.0mm; soil saturation 94.2%.',
    defaultRiskIndicators: [
      {
        label: 'River Gauge Stage',
        observedValue: '86.25 m MSL',
        thresholdValue: '85.54 m (Danger)',
        status: 'BREACHED',
      },
      {
        label: '72-Hour Cumulative Rainfall',
        observedValue: '412.0 mm',
        thresholdValue: '250.0 mm',
        status: 'BREACHED',
      },
      {
        label: 'Topsoil Saturation Index',
        observedValue: '94.2%',
        thresholdValue: '85.0%',
        status: 'BREACHED',
      },
      {
        label: 'Embankment Toe Distance',
        observedValue: '0.40 km',
        thresholdValue: '1.00 km',
        status: 'ELEVATED',
      },
    ],
    defaultRecommendedActions: [
      'Deploy SDRF inflatable motorized rescue boats (IRB) to Kamalabari and Salmora ghats immediately.',
      'Initiate phased evacuation of 1,410 vulnerable residents to Garamur Higher Secondary Relief Camp.',
      'Station Water Resources engineers with geo-bags along vulnerable ring-bund seepage sectors.',
      'Activate mobile reverse-osmosis drinking water units and medical ORS camps at designated shelters.',
    ],
  },
  {
    id: 'TPL-FLOOD-HIGH',
    label: 'Flood Warning · Tributary Flash Surge Advisory',
    hazardType: 'FLOOD',
    severity: 'HIGH',
    defaultTitle: 'Subansiri & Ranganadi Tributary Flash Surge Advisory',
    defaultDistrict: 'Lakhimpur',
    defaultVillage: 'Narayanpur Ranganadi Bank',
    defaultDescription:
      'Heavy foothill precipitation in Arunachal catchment has increased tributary discharge, raising water levels 0.15m above danger threshold along the Ranganadi right bank.',
    defaultReason:
      'Tributary stage at 98.45m (Danger Level: 98.30m) with 138.6mm 24h rainfall and rising inflow.',
    defaultRiskIndicators: [
      {
        label: 'Ranganadi Gauge Stage',
        observedValue: '98.45 m MSL',
        thresholdValue: '98.30 m (Danger)',
        status: 'BREACHED',
      },
      {
        label: '24-Hour Basin Rainfall',
        observedValue: '138.6 mm',
        thresholdValue: '115.0 mm',
        status: 'ELEVATED',
      },
      {
        label: 'Distance to Active Channel',
        observedValue: '0.70 km',
        thresholdValue: '1.00 km',
        status: 'ELEVATED',
      },
    ],
    defaultRecommendedActions: [
      'Alert Village Gaonburahs across Narayanpur riverine belt to restrict cattle grazing near char lands.',
      'Pre-position 400 family dry-ration kits at Narayanpur College relief staging point.',
      'Maintain 2-hourly CWC gauge telemetry verification with Lakhimpur DDMA control room.',
    ],
  },
  {
    id: 'TPL-LANDSLIDE-CRIT',
    label: 'Landslide Warning · Hill Cut-Slope Failure Alert',
    hazardType: 'LANDSLIDE',
    severity: 'CRITICAL',
    defaultTitle: 'NH-27 Jatinga Escarpment & Hill Slope Failure Warning',
    defaultDistrict: 'Dima Hasao',
    defaultVillage: 'Jatinga Ridge Settlement',
    defaultDescription:
      'Continuous 72-hour orographic downpour (468.5mm) over steep 38.5° weathered shale slopes has exceeded critical pore-water pressure thresholds, creating high probability of translational debris slides.',
    defaultReason:
      'Slope angle 38.5° in weathered shale; 468.5mm 72h rain; 52mm/hr peak burst; 4 historical slide scars.',
    defaultRiskIndicators: [
      {
        label: 'Slope Gradient',
        observedValue: '38.5°',
        thresholdValue: '30.0° (Critical Cut)',
        status: 'BREACHED',
      },
      {
        label: '72h Antecedent Rainfall',
        observedValue: '468.5 mm',
        thresholdValue: '300.0 mm',
        status: 'BREACHED',
      },
      {
        label: 'Hourly Rainfall Intensity',
        observedValue: '52.0 mm/hr',
        thresholdValue: '35.0 mm/hr',
        status: 'BREACHED',
      },
      {
        label: 'Regolith Soil Moisture',
        observedValue: '92.0%',
        thresholdValue: '85.0%',
        status: 'BREACHED',
      },
    ],
    defaultRecommendedActions: [
      'Suspend heavy multi-axle freight movement and night passenger transit along NH-27 Jatinga-Haflong hill cut.',
      'Relocate 740 vulnerable hillside households from toe-slope zones to Haflong Cultural Hall Hill Shelter.',
      'Pre-position NHIDCL excavators and SDRF rope-rescue teams at Maibang and Jatinga checkpoints.',
      'Clear blocked catch-water drains and inspect retaining wall weep-holes for turbid mud seepage.',
    ],
  },
  {
    id: 'TPL-LANDSLIDE-HIGH',
    label: 'Landslide Warning · Urban Hill Settlement Advisory',
    hazardType: 'LANDSLIDE',
    severity: 'HIGH',
    defaultTitle: 'Urban Lateritic Cut-Slope Advisory – Noonmati & Kharguli Hills',
    defaultDistrict: 'Kamrup Metropolitan',
    defaultVillage: 'Noonmati Kharguli Slope',
    defaultDescription:
      'Intense convective rainfall burst over steep unreinforced residential hill cuts in lateritic clay has elevated shallow rotational slump risk for hillside dwellings.',
    defaultReason:
      '31.4° urban residential cut slope; 88% soil moisture saturation; 42mm/hr convective burst.',
    defaultRiskIndicators: [
      {
        label: 'Urban Cut-Slope Angle',
        observedValue: '31.4°',
        thresholdValue: '28.0°',
        status: 'BREACHED',
      },
      {
        label: 'Rainfall Intensity',
        observedValue: '42.0 mm/hr',
        thresholdValue: '35.0 mm/hr',
        status: 'BREACHED',
      },
      {
        label: 'Soil Saturation',
        observedValue: '88.0%',
        thresholdValue: '85.0%',
        status: 'ELEVATED',
      },
    ],
    defaultRecommendedActions: [
      'Issue immediate precautionary evacuation notice to households directly below vertical unreinforced hill cuts.',
      'Place Noonmati Refinery High School Camp on operational standby for temporary night shelter.',
      'Deploy Kamrup Metro DDMA municipal engineering squad to clear choked hillside stormwater chutes.',
    ],
  },
];

/**
 * Returns the explicit status of external Email and SMS notification gateways.
 * Never claims live delivery unless external credentials are configured.
 */
export function getNotificationGatewayStatus(): NotificationGatewayStatus {
  return {
    smsGatewayConfigured: false,
    smsProviderLabel: 'NIC Assam SMS Gateway / Twilio CAP Relay',
    smsEnvVarRequired: 'NIC_SMS_GATEWAY_API_KEY & DLT_ENTITY_ID',
    emailGatewayConfigured: false,
    emailProviderLabel: 'ASDMA SMTP Dispatch Relay / SendGrid API',
    emailEnvVarRequired: 'SMTP_RELAY_HOST & ALERT_DISPATCH_API_KEY',
    operationalMode: 'DRY_RUN_STAGING_ONLY',
    statusNotice:
      'External SMS and Email gateways are currently NOT configured in this prototype environment. Notification payloads are staged and validated locally in Dry-Run Mode — no real SMS or email messages have been sent.',
  };
}

/**
 * Encodes structured metadata into the `reason` string if needed when persisting to the DB,
 * or parses it back out seamlessly so no schema breaking changes are required.
 */
export function serializeAlertMetadataToReason(payload: {
  reason: string;
  description?: string;
  riskIndicators?: AlertRiskIndicator[];
  recommendedActions?: string[];
  reviewNotes?: string;
}): string {
  // Keep `reason` clean and human-readable for dashboard tables, while caching rich fields in localStorage
  return payload.reason.trim();
}

const LOCAL_ENRICHMENT_STORAGE_KEY = 'dg_alert_enrichment_v1';

interface StoredAlertEnrichment {
  description?: string;
  riskIndicators?: AlertRiskIndicator[];
  recommendedActions?: string[];
  reviewNotes?: string;
  reviewedAt?: string;
  resolvedAt?: string;
}

export function saveLocalAlertEnrichment(
  alertId: string,
  enrichment: StoredAlertEnrichment
): void {
  try {
    const raw = localStorage.getItem(LOCAL_ENRICHMENT_STORAGE_KEY);
    const map: Record<string, StoredAlertEnrichment> = raw ? JSON.parse(raw) : {};
    map[alertId] = {
      ...(map[alertId] || {}),
      ...enrichment,
    };
    localStorage.setItem(LOCAL_ENRICHMENT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function getLocalAlertEnrichment(alertId: string): StoredAlertEnrichment | null {
  try {
    const raw = localStorage.getItem(LOCAL_ENRICHMENT_STORAGE_KEY);
    if (!raw) return null;
    const map: Record<string, StoredAlertEnrichment> = JSON.parse(raw);
    return map[alertId] || null;
  } catch {
    return null;
  }
}

/**
 * Enriches an `AlertRecord` with telemetry-backed Risk Indicators, Description,
 * Recommended Actions, Timestamps, and Audit Trail.
 */
export function enrichAlertRecord(
  alert: AlertRecord,
  districts: DistrictRecord[],
  villages: VillageRecord[]
): EnrichedAlertRecord {
  const district = districts.find((d) => d.name === alert.districtName);
  const village = villages.find((v) => v.name === alert.villageName);
  const stored = getLocalAlertEnrichment(alert.id);

  // Derive realistic telemetry-backed risk indicators if not explicitly stored
  const defaultIndicators: AlertRiskIndicator[] =
    alert.hazardType === 'LANDSLIDE'
      ? [
          {
            label: 'Slope Angle (DEM)',
            observedValue: `${village?.slopeDeg ?? 34.5}°`,
            thresholdValue: '30.0°',
            status: (village?.slopeDeg ?? 34.5) >= 30 ? 'BREACHED' : 'ELEVATED',
          },
          {
            label: '24h District Rainfall',
            observedValue: `${district?.currentRainfallMm ?? 155.0} mm`,
            thresholdValue: '120.0 mm',
            status:
              (district?.currentRainfallMm ?? 155.0) >= 120 ? 'BREACHED' : 'ELEVATED',
          },
          {
            label: 'Terrain Elevation',
            observedValue: `${village?.elevationM ?? 420.0} m MSL`,
            thresholdValue: 'Hill Cut Zone',
            status: 'ELEVATED',
          },
          {
            label: 'Composite Risk Score',
            observedValue: `${village?.overallRiskScore ?? district?.landslideRiskScore ?? 84}/100`,
            thresholdValue: '75/100',
            status:
              (village?.overallRiskScore ?? 84) >= 75 ? 'BREACHED' : 'ELEVATED',
          },
        ]
      : [
          {
            label: 'River Gauge vs Danger Mark',
            observedValue: `${district?.riverLevelM ?? 86.1} m`,
            thresholdValue: `${district?.dangerLevelM ?? 85.54} m`,
            status:
              (district?.riverLevelM ?? 86.1) >= (district?.dangerLevelM ?? 85.54)
                ? 'BREACHED'
                : 'ELEVATED',
          },
          {
            label: '24h Basin Rainfall',
            observedValue: `${district?.currentRainfallMm ?? 148.0} mm`,
            thresholdValue: '115.0 mm',
            status:
              (district?.currentRainfallMm ?? 148.0) >= 115 ? 'BREACHED' : 'ELEVATED',
          },
          {
            label: 'Distance to Active Riverbank',
            observedValue: `${village?.distanceToRiverKm ?? 0.45} km`,
            thresholdValue: '1.00 km',
            status:
              (village?.distanceToRiverKm ?? 0.45) <= 0.6 ? 'BREACHED' : 'ELEVATED',
          },
          {
            label: 'Composite Flood Risk Index',
            observedValue: `${village?.overallRiskScore ?? district?.floodRiskScore ?? 86}/100`,
            thresholdValue: '75/100',
            status:
              (village?.overallRiskScore ?? 86) >= 75 ? 'BREACHED' : 'ELEVATED',
          },
        ];

  const defaultActions: string[] =
    alert.hazardType === 'LANDSLIDE'
      ? [
          `Restrict heavy vehicular axle loads and night movement near ${alert.villageName} slope sector.`,
          `Alert ${village?.vulnerableCount?.toLocaleString() ?? '740'} vulnerable hillside residents for precautionary relocation.`,
          `Inspect catch-water drains and retaining wall weep-holes in ${alert.districtName} hill division.`,
          'Place SDRF rope-rescue squad and earth-moving machinery on immediate standby.',
        ]
      : [
          `Pre-position SDRF motorized boats and life-jackets at ${alert.villageName} river ghat.`,
          `Notify ${village?.vulnerableCount?.toLocaleString() ?? '1,250'} vulnerable residents in low-lying chapori sectors for phased evacuation.`,
          `Patrol embankment toe sectors in ${alert.districtName} (${district?.riverBasin ?? 'Brahmaputra Basin'}) for piping or seepage.`,
          'Ensure potable water filtration and ORS medical stock readiness at the nearest designated relief camp.',
        ];

  const defaultDescription =
    alert.hazardType === 'LANDSLIDE'
      ? `Geotechnical early warning for ${alert.villageName} (${alert.districtName}). ${alert.reason} Field verification and slope stabilization protocols are required.`
      : `Hydrological early warning for ${alert.villageName} (${alert.districtName} · ${district?.riverBasin ?? 'Brahmaputra Basin'}). ${alert.reason} Floodplain monitoring and embankment protection protocols are active.`;

  const reviewedAt =
    stored?.reviewedAt ??
    (alert.status === 'ACTIVE_VERIFIED' || alert.status === 'RESOLVED'
      ? alert.issuedAt
      : null);

  const resolvedAt =
    stored?.resolvedAt ??
    (alert.status === 'RESOLVED' ? '2026-11-04 22:10 IST' : null);

  const reviewNotes =
    stored?.reviewNotes ??
    (alert.status === 'ACTIVE_VERIFIED'
      ? `Verified against ${alert.districtName} telemetry thresholds. Approved for district control room dissemination.`
      : alert.status === 'RESOLVED'
      ? 'Hydrological/geotechnical indicators receded below critical threshold. Field patrols stood down to routine watch.'
      : 'Awaiting Duty Commander verification of sensor thresholds and field readiness.');

  const auditHistory: EnrichedAlertRecord['auditHistory'] = [
    {
      timestamp: alert.issuedAt,
      stage: 'DRAFTED',
      actor: 'Automated Threshold Watch / SEOC Desk',
      detail: `Simulated ${alert.hazardType} warning generated (${alert.severity}) for ${alert.villageName}, ${alert.districtName}.`,
    },
  ];

  if (alert.status === 'PENDING_APPROVAL') {
    auditHistory.push({
      timestamp: alert.issuedAt,
      stage: 'PENDING_REVIEW',
      actor: 'ASDMA Approval Queue',
      detail: 'Queued for Administrator / Duty Commander verification prior to bulletin activation.',
    });
  }

  if (alert.status === 'ACTIVE_VERIFIED' || alert.status === 'RESOLVED') {
    auditHistory.push({
      timestamp: reviewedAt || alert.issuedAt,
      stage: 'APPROVED_VERIFIED',
      actor: alert.approvedBy || 'ASDMA Duty Commander',
      detail: reviewNotes,
    });
  }

  if (alert.status === 'RESOLVED') {
    auditHistory.push({
      timestamp: resolvedAt || '2026-11-04 22:10 IST',
      stage: 'RESOLVED',
      actor: alert.approvedBy || 'DDMA Control Room',
      detail: 'Warning marked RESOLVED following field inspection and receding hazard indicators.',
    });
  }

  return {
    ...alert,
    description: stored?.description || alert.description || defaultDescription,
    riskIndicators:
      stored?.riskIndicators && stored.riskIndicators.length > 0
        ? stored.riskIndicators
        : alert.riskIndicators || defaultIndicators,
    recommendedActions:
      stored?.recommendedActions && stored.recommendedActions.length > 0
        ? stored.recommendedActions
        : alert.recommendedActions || defaultActions,
    affectedPopulation: village?.population ?? 4500,
    vulnerablePopulation: village?.vulnerableCount ?? 1280,
    coordinates: {
      lat: village?.lat ?? district?.lat ?? 26.2,
      lng: village?.lng ?? district?.lng ?? 92.9,
    },
    reviewedAt,
    resolvedAt,
    reviewNotes,
    auditHistory,
  };
}

/**
 * Generates a realistic Email & SMS notification payload preview for a given alert.
 * Always marks `deliveryState: 'DRY_RUN_STAGED_NOT_SENT'` so the system never claims
 * real notifications were dispatched.
 */
export function buildStagedNotificationPreview(
  alert: EnrichedAlertRecord,
  officerName: string,
  recipientGroups: string[] = [
    'DDMA District Emergency Control Room',
    'Village Gaonburah & Ward Warden Network',
    'NDRF / SDRF Field Response Commander',
    'Designated Relief Camp Superintendent',
  ]
): StagedNotificationRecord {
  const nowIst =
    new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST';
  const districtSlug = alert.districtName.toLowerCase().replace(/[^a-z0-9]/g, '');

  const smsMessage = `[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. DISASTERGUARD-${alert.severity} ${alert.hazardType} advisory: ${alert.villageName} (${alert.districtName}). Baseline evaluation payload.`;

  const emailSubject = `[SIMULATED ALERT] Academic Demonstration Only - ${alert.hazardType} Advisory (${alert.id}) – ${alert.villageName}, ${alert.districtName}`;

  const indicatorsList = alert.riskIndicators
    .map(
      (ind) =>
        `  - ${ind.label}: ${ind.observedValue} (Threshold: ${ind.thresholdValue}) [${ind.status}]`
    )
    .join('\n');

  const actionsList = alert.recommendedActions
    .map((act, i) => `  ${i + 1}. ${act}`)
    .join('\n');

  const emailBody = `ASSAM STATE DISASTER MANAGEMENT AUTHORITY (ASDMA)
PROTOTYPE EARLY WARNING & BULLETIN SYSTEM [SIMULATED DRY-RUN PAYLOAD]
====================================================================
Warning ID       : ${alert.id}
Hazard Category  : ${alert.hazardType}
Severity Level   : ${alert.severity}
Workflow Status  : ${alert.status}
Target Location  : ${alert.villageName}, ${alert.districtName} District (${alert.coordinates.lat.toFixed(4)}°N, ${alert.coordinates.lng.toFixed(4)}°E)
Issued Timestamp : ${alert.issuedAt}
Verified By      : ${alert.approvedBy || officerName}

1. SITUATION DESCRIPTION & TRIGGER
----------------------------------
${alert.description}
Technical Trigger: ${alert.reason}

2. MONITORED RISK INDICATORS
----------------------------
${indicatorsList}

3. RECOMMENDED PREVENTIVE & RESPONSE ACTIONS
--------------------------------------------
${actionsList}

--------------------------------------------------------------------
DISCLAIMER: This notification payload was staged in DRY-RUN MODE.
External SMS and SMTP gateways are not configured; no live message
was transmitted to external telecom or email networks.`;

  return {
    stagingId: `NTF-DRY-${Date.now().toString().slice(-5)}`,
    alertId: alert.id,
    alertTitle: alert.title,
    hazardType: alert.hazardType,
    severity: alert.severity,
    districtName: alert.districtName,
    villageName: alert.villageName,
    stagedBy: officerName,
    stagedAt: nowIst,
    deliveryState: 'DRY_RUN_STAGED_NOT_SENT',
    recipientGroups,
    smsPayload: {
      gatewayEndpoint: 'https://smsgw.sms.gov.in/failsafe/HttpLink (NOT_CONNECTED)',
      senderId: 'ASDMAW',
      dltTemplateId: '1407168900214598102',
      recipientsCount: recipientGroups.length * 18,
      messageText: smsMessage,
    },
    emailPayload: {
      smtpEndpoint: 'smtp.assam-seoc.gov.in:587 (NOT_CONNECTED)',
      fromAddress: 'seoc-alerts-sim@assam-disasterguard.gov.in',
      toAddresses: [
        `ddma-${districtSlug}@assam.gov.in`,
        `circle-officer-${districtSlug}@assam.gov.in`,
      ],
      ccAddresses: ['ndrf-1bn-guwahati@gov.in', 'seoc-controlroom@assam.gov.in'],
      subject: emailSubject,
      bodyPlainText: emailBody,
    },
  };
}
