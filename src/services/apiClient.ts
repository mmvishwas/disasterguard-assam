import {
  AlertRecord,
  AllocationRecord,
  DashboardSummaryResponse,
  EmergencyCommBundleResponse,
  EmergencyContactRecord,
  EmergencyReportRecord,
  FloodPredictionInput,
  LandslidePredictionInput,
  NotificationApprovalRecord,
  NotificationDeliveryEventRecord,
  NotificationLogRecord,
  NotificationRuleRecord,
  NotificationTemplateRecord,
  OpenMeteoTelemetryResponse,
  OpenMeteoWeatherRecord,
  PredictionSimulationResult,
  ProviderConfigurationStatus,
  PushDeviceRegistrationRecord,
  ResourceOptimizationResponseDto,
} from '../types/disaster.ts';
import {
  SEED_DISTRICTS,
  SEED_VILLAGES,
  SEED_PREDICTIONS,
  SEED_ALERTS,
  SEED_RELIEF_CENTRES,
  SEED_RESOURCES,
  SEED_ALLOCATIONS,
  SEED_DISASTER_EVENTS,
  SEED_EMERGENCY_REPORTS,
  SEED_RAINFALL_SERIES,
} from '../data/assamSeedData.ts';

export function getOfflineDemoDashboardData(): DashboardSummaryResponse {
  const totalStockSum = SEED_RESOURCES.reduce((acc, r) => acc + r.totalStock, 0);
  const availableStockSum = SEED_RESOURCES.reduce((acc, r) => acc + r.availableStock, 0);

  return {
    kpis: {
      totalMonitoredDistricts: SEED_DISTRICTS.length,
      totalMonitoredVillages: SEED_DISTRICTS.reduce((a, d) => a + d.monitoredVillagesCount, 0),
      highRiskAreasCount: SEED_VILLAGES.filter(
        (v) =>
          v.floodRisk === 'CRITICAL' ||
          v.floodRisk === 'HIGH' ||
          v.landslideRisk === 'CRITICAL' ||
          v.landslideRisk === 'HIGH'
      ).length,
      activeAlertsCount: SEED_ALERTS.filter(
        (a) => a.status === 'ACTIVE_VERIFIED' || a.status === 'PENDING_APPROVAL'
      ).length,
      estimatedAffectedPopulation: SEED_DISASTER_EVENTS.reduce(
        (a, e) => a + e.estimatedAffectedPop,
        0
      ),
      availableReliefResourcesPct: Math.round((availableStockSum / totalStockSum) * 100),
      totalReliefCentres: SEED_RELIEF_CENTRES.length,
    },
    districts: SEED_DISTRICTS,
    villages: SEED_VILLAGES,
    recentPredictions: SEED_PREDICTIONS,
    recentAlerts: SEED_ALERTS,
    reliefCentres: SEED_RELIEF_CENTRES,
    resources: SEED_RESOURCES,
    allocations: SEED_ALLOCATIONS,
    disasterEvents: SEED_DISASTER_EVENTS,
    reports: SEED_EMERGENCY_REPORTS,
    rainfallSeries: SEED_RAINFALL_SERIES,
    systemMeta: {
      databaseConnected: false,
      mlFastApiConnected: false,
      weatherFeedMode: 'SIMULATED_ASSAM_MONSOON',
      persistenceEngine: 'OFFLINE_DEMO_PREVIEW',
      lastSyncedAt: new Date().toISOString(),
    },
  };
}

const API_BASE_URL =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_API_BASE_URL) || '';

function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const url =
    input.startsWith('http://') || input.startsWith('https://')
      ? input
      : `${API_BASE_URL}${input.startsWith('/') ? input : `/${input}`}`;
  return fetch(url, init);
}

function buildHeaders(token?: string | null): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchDashboardData(
  token?: string | null
): Promise<DashboardSummaryResponse> {
  try {
    const res = await apiFetch('/api/dashboard', {
      headers: buildHeaders(token),
    });
    if (!res.ok) {
      throw new Error(`API responded with status ${res.status}`);
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('API returned non-JSON response');
    }
    return await res.json();
  } catch (err: any) {
    console.warn(
      '[DisasterGuard Frontend] Backend API unavailable or pending deployment. Loading baseline academic telemetry:',
      err?.message
    );
    return getOfflineDemoDashboardData();
  }
}

export async function submitFloodPrediction(
  input: FloodPredictionInput,
  token?: string | null
): Promise<PredictionSimulationResult> {
  const res = await apiFetch('/api/predict/flood', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to execute flood prediction.');
  }
  return res.json();
}

export async function submitLandslidePrediction(
  input: LandslidePredictionInput,
  token?: string | null
): Promise<PredictionSimulationResult> {
  const res = await apiFetch('/api/predict/landslide', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to execute landslide prediction.');
  }
  return res.json();
}

export async function changeAlertStatus(
  id: string,
  status: 'PENDING_APPROVAL' | 'ACTIVE_VERIFIED' | 'RESOLVED' | 'ARCHIVED',
  approvedBy?: string,
  token?: string | null
): Promise<AlertRecord> {
  const res = await apiFetch(`/api/alerts/${id}/status`, {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ status, approvedBy }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update alert status.');
  }
  const data = await res.json();
  return data.alert;
}

export async function createSimulatedAlert(
  payload: {
    title: string;
    hazardType: string;
    severity: string;
    districtName: string;
    villageName: string;
    reason: string;
    status?: 'PENDING_APPROVAL' | 'ACTIVE_VERIFIED';
    approvedBy?: string | null;
  },
  token?: string | null
): Promise<AlertRecord> {
  const res = await apiFetch('/api/alerts', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to issue simulated alert.');
  }
  const data = await res.json();
  return data.alert;
}

export async function stageAlertNotification(
  alertId: string,
  channels: ('SMS' | 'EMAIL')[],
  token?: string | null
): Promise<{
  alertId: string;
  smsGatewayConfigured: boolean;
  emailGatewayConfigured: boolean;
  liveMessagesSent: boolean;
  deliveryMode: string;
  stagedAt: string;
  message: string;
}> {
  const res = await apiFetch(`/api/alerts/${alertId}/stage-notification`, {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ channels }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to stage notification payload.');
  }
  return res.json();
}

export async function dispatchResourceAllocation(
  payload: {
    resourceId: string;
    resourceName: string;
    category: string;
    quantity: number;
    unit: string;
    targetVillage: string;
    targetDistrict: string;
    priorityScore: number;
    rationale: string;
    status?: 'RECOMMENDED' | 'DISPATCHED';
  },
  token?: string | null
): Promise<AllocationRecord> {
  const res = await apiFetch('/api/allocations', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to record relief allocation.');
  }
  const data = await res.json();
  return data.allocation;
}

export async function changeAllocationStatus(
  id: string,
  status: 'RECOMMENDED' | 'DISPATCHED' | 'DELIVERED',
  token?: string | null
): Promise<AllocationRecord> {
  const res = await apiFetch(`/api/allocations/${id}/status`, {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ status }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update allocation status.');
  }
  const data = await res.json();
  return data.allocation;
}

export async function optimizeResourcesWithOrTools(
  parameters?: {
    solverTimeoutSeconds?: number;
    solverBackend?: string;
  },
  token?: string | null
): Promise<ResourceOptimizationResponseDto> {
  const res = await apiFetch('/api/allocations/optimize', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ parameters }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to execute relief resource optimization.');
  }
  return res.json();
}

export async function publishEmergencyReport(
  payload: {
    title: string;
    reportType: string;
    districtName: string;
    author: string;
    summary: string;
  },
  token?: string | null
): Promise<EmergencyReportRecord> {
  const res = await apiFetch('/api/reports', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to publish emergency report.');
  }
  const data = await res.json();
  return data.report;
}

export async function requestGeminiDisasterAnalysis(
  prompt: string,
  token?: string | null,
  options?: {
    taskCategory?: string;
    focusDistrict?: string;
  }
): Promise<{
  analysisMarkdown: string;
  taskCategory?: string;
  focusDistrict?: string;
  modelUsed: string;
  generatedAt: string;
  provenanceAudit?: {
    environmentalObservationsMode: string;
    predictionEngineMode: string;
    externalMlConnected: boolean;
    alertWorkflowMode: string;
    resourceAllocationEngineMode: string;
    guardrailPolicy: string;
  };
  contextSnapshot?: {
    districtsCount: number;
    villagesCount: number;
    predictionsCount: number;
    activeAlertsCount: number;
    shortageCategoriesCount: number;
    recommendationsCount: number;
    eventsCount: number;
  };
  suggestedSitrepDraft?: {
    title: string;
    reportType: 'SITREP' | 'DAMAGE_ASSESSMENT' | 'RESOURCE_AUDIT';
    districtName: string;
    summary: string;
  };
}> {
  const res = await apiFetch('/api/ai/analyze', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({
      prompt,
      taskCategory: options?.taskCategory,
      focusDistrict: options?.focusDistrict,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.error || 'Gemini AI Assistant could not complete the request.'
    );
  }
  return res.json();
}

export async function sendAssistantChatMessage(
  payload: {
    messages: Array<{ role: 'user' | 'assistant'; content: string }>;
    userRole?: 'ADMIN' | 'PUBLIC_USER';
    focusDistrict?: string;
  },
  token?: string | null
): Promise<{
  message: {
    role: 'assistant';
    content: string;
    toolCallsExecuted?: Array<{
      name: string;
      args: Record<string, any>;
      result: any;
      summary: string;
    }>;
    modelUsed: string;
    generatedAt: string;
    provenanceAudit?: any;
    suggestedSitrepDraft?: {
      title: string;
      reportType: 'SITREP' | 'DAMAGE_ASSESSMENT' | 'RESOURCE_AUDIT';
      districtName: string;
      summary: string;
    };
  };
}> {
  const res = await apiFetch('/api/ai/chat', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.error ||
        'DisasterGuard Intelligence AI could not complete your request.'
    );
  }
  return res.json();
}

export async function fetchOpenMeteoWeather(
  params: {
    lat: number;
    lng: number;
    locationName?: string;
    districtId?: string;
    districtName?: string;
    pastDays?: number;
    forecastDays?: number;
    persist?: boolean;
    refresh?: boolean;
  },
  token?: string | null
): Promise<OpenMeteoTelemetryResponse> {
  const qs = new URLSearchParams({
    latitude: String(params.lat),
    longitude: String(params.lng),
    pastDays: String(params.pastDays ?? 3),
    forecastDays: String(params.forecastDays ?? 7),
    persist: String(params.persist ?? true),
  });
  if (params.locationName) qs.set('locationName', params.locationName);
  if (params.districtId) qs.set('districtId', params.districtId);
  if (params.districtName) qs.set('districtName', params.districtName);
  if (params.refresh) qs.set('refresh', 'true');

  const res = await apiFetch(`/api/weather?${qs.toString()}`, {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to retrieve Open-Meteo weather telemetry.');
  }
  return res.json();
}

export async function syncAllAssamOpenMeteoWeather(
  token?: string | null
): Promise<{
  syncedDistrictsCount: number;
  liveSuccessCount: number;
  fallbackCount: number;
  syncedAt: string;
  records: OpenMeteoWeatherRecord[];
}> {
  const res = await apiFetch('/api/weather/open-meteo/sync-assam', {
    method: 'POST',
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to synchronize Assam Open-Meteo telemetry.');
  }
  return res.json();
}

export async function fetchStoredWeatherRecords(
  token?: string | null
): Promise<OpenMeteoWeatherRecord[]> {
  const res = await apiFetch('/api/weather/records', {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to load stored weather records.');
  }
  const data = await res.json();
  return data.records || [];
}

// Emergency Communication Center Client Functions
export async function fetchEmergencyCommBundle(
  token?: string | null
): Promise<EmergencyCommBundleResponse> {
  const res = await apiFetch('/api/notifications', {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.error || 'Failed to load Emergency Communication Center data.'
    );
  }
  return res.json();
}

export async function fetchNotificationHistory(
  token?: string | null
): Promise<{
  logs: NotificationLogRecord[];
  deliveryEvents: NotificationDeliveryEventRecord[];
}> {
  const res = await apiFetch('/api/notifications/history', {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to load notification history.');
  }
  return res.json();
}

export async function fetchProviderStatus(
  token?: string | null
): Promise<ProviderConfigurationStatus> {
  const res = await apiFetch('/api/notifications/provider-status', {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to fetch provider status.');
  }
  return res.json();
}

export async function createOrImportEmergencyContacts(
  contacts: Array<Partial<EmergencyContactRecord>>,
  token?: string | null
): Promise<{
  inserted: EmergencyContactRecord[];
  duplicatesSkipped: string[];
  validationErrors: string[];
}> {
  const res = await apiFetch('/api/contacts', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ contacts }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to save emergency contacts.');
  }
  return res.json();
}

export async function updateEmergencyContactApi(
  id: string,
  updates: Partial<EmergencyContactRecord>,
  token?: string | null
): Promise<EmergencyContactRecord> {
  const res = await apiFetch(`/api/contacts/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: buildHeaders(token),
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update emergency contact.');
  }
  const data = await res.json();
  return data.contact;
}

export async function runAutomatedAlertDetection(
  token?: string | null
): Promise<{
  detectedCount: number;
  approvals: NotificationApprovalRecord[];
}> {
  const res = await apiFetch('/api/notifications/detect', {
    method: 'POST',
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to run automated alert detection.');
  }
  return res.json();
}

export async function renderNotificationPreviewApi(
  payload: Record<string, any>,
  token?: string | null
): Promise<{
  smsPreview: string;
  emailSubjectPreview: string;
  emailHtmlPreview: string;
  variablesUsed: Record<string, string>;
}> {
  const res = await apiFetch('/api/notifications/preview', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to generate preview.');
  }
  return res.json();
}

export async function saveApprovalMessageDraftApi(
  approvalId: string,
  payload: {
    smsPreviewText: string;
    emailSubjectPreview: string;
    emailHtmlPreview?: string;
    editorName: string;
  },
  token?: string | null
): Promise<NotificationApprovalRecord> {
  const res = await apiFetch(
    `/api/notifications/approvals/${encodeURIComponent(approvalId)}/message`,
    {
      method: 'PUT',
      headers: buildHeaders(token),
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to save message draft.');
  }
  const data = await res.json();
  return data.approval;
}

export async function approveNotificationDispatchApi(
  payload: {
    approvalId: string;
    approverName: string;
    reviewNotes?: string;
    channels?: ('SMS' | 'EMAIL')[];
  },
  token?: string | null
): Promise<{
  approval: NotificationApprovalRecord;
  dispatchedLogs: NotificationLogRecord[];
  duplicatesBlockedCount: number;
  unverifiedExcludedCount: number;
  summaryMessage: string;
}> {
  const res = await apiFetch('/api/notifications/approve', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to approve and dispatch notifications.');
  }
  return res.json();
}

export async function rejectNotificationApprovalApi(
  payload: {
    approvalId: string;
    actorName: string;
    reason: string;
  },
  token?: string | null
): Promise<NotificationApprovalRecord> {
  const res = await apiFetch('/api/notifications/reject', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to reject approval item.');
  }
  const data = await res.json();
  return data.approval;
}

export async function escalateNotificationApprovalApi(
  payload: {
    approvalId: string;
    actorName: string;
    reason: string;
  },
  token?: string | null
): Promise<NotificationApprovalRecord> {
  const res = await apiFetch('/api/notifications/escalate', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to escalate approval item.');
  }
  const data = await res.json();
  return data.approval;
}

export async function confirmNotificationDlrApi(
  logId: string,
  actorName?: string,
  token?: string | null
): Promise<NotificationLogRecord> {
  const res = await apiFetch('/api/notifications/confirm-dlr', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ logId, actorName }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to confirm delivery receipt.');
  }
  const data = await res.json();
  return data.log;
}

export async function sendAdminTestSmsApi(
  payload: {
    contactId: string;
    customMessage?: string;
    actorName: string;
    confirmedByAdmin: boolean;
  },
  token?: string | null
): Promise<{
  providerConfigured: boolean;
  externalApiCalled: boolean;
  logRecord: NotificationLogRecord;
  userGuidance: string;
}> {
  const res = await apiFetch('/api/notifications/test-sms', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to execute test SMS.');
  }
  return res.json();
}

export async function sendAdminTestEmailApi(
  payload: {
    contactId: string;
    customMessage?: string;
    actorName: string;
    confirmedByAdmin: boolean;
  },
  token?: string | null
): Promise<{
  providerConfigured: boolean;
  externalApiCalled: boolean;
  logRecord: NotificationLogRecord;
  userGuidance: string;
}> {
  const res = await apiFetch('/api/notifications/test-email', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to execute test Email.');
  }
  return res.json();
}

export async function updateNotificationTemplateApi(
  id: string,
  updates: Partial<NotificationTemplateRecord>,
  token?: string | null
): Promise<NotificationTemplateRecord> {
  const res = await apiFetch(
    `/api/notifications/templates/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      headers: buildHeaders(token),
      body: JSON.stringify(updates),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update notification template.');
  }
  const data = await res.json();
  return data.template;
}

export async function updateNotificationSettingsApi(
  payload: {
    ruleId?: string;
    cooldownMinutes?: number;
    maxRetries?: number;
    requireAdminApproval?: boolean;
    blockDemoAutoSend?: boolean;
    testModeEnforced?: boolean;
    isActive?: boolean;
  },
  token?: string | null
): Promise<{
  rules: NotificationRuleRecord[];
  providerStatus: ProviderConfigurationStatus;
}> {
  const res = await apiFetch('/api/notifications/settings', {
    method: 'PUT',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to update notification settings.');
  }
  return res.json();
}

export async function requestAiAlertDraftApi(
  payload: {
    approvalId: string;
    customInstruction?: string;
  },
  token?: string | null
): Promise<{
  suggestedSmsText: string;
  suggestedEmailSubject: string;
  executiveEvidenceSummary: string;
  modelUsed: string;
  governanceNote: string;
}> {
  const res = await apiFetch('/api/notifications/ai-draft', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to generate AI message draft.');
  }
  return res.json();
}

export async function validateEmailViaMsg91Api(
  email: string,
  token?: string | null
): Promise<{
  email: string;
  providerConfigured: boolean;
  valid: boolean;
  deliverabilityResult: string;
  reason: string;
  isDisposable: boolean;
  isFree: boolean;
  isRole: boolean;
  checkedAt: string;
}> {
  const res = await apiFetch('/api/notifications/msg91/validate-email', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ email }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to validate email via MSG91 API.');
  }
  return res.json();
}

export async function syncMsg91EmailTemplateApi(
  payload: {
    name: string;
    slug: string;
    subject: string;
    htmlBody: string;
  },
  token?: string | null
): Promise<{
  providerConfigured: boolean;
  syncedToMsg91: boolean;
  templateIdOrSlug: string;
  endpoint: string;
  message: string;
}> {
  const res = await apiFetch('/api/notifications/msg91/email-templates', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.error || 'Failed to synchronize template with MSG91 Email API.'
    );
  }
  return res.json();
}

export async function verifyGmailSmtpApi(
  token?: string | null
): Promise<{
  configured: boolean;
  connected: boolean;
  provider: string;
  host: string;
  port: number;
  user: string;
  secure: boolean;
  message: string;
  testMode: boolean;
  error?: string;
  lastCheckedAt: string;
}> {
  const res = await apiFetch('/api/notifications/verify-smtp', {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to verify Gmail SMTP connectivity.');
  }
  return res.json();
}

export async function renderEmergencyEmailPreviewApi(
  payload: {
    category: string;
    severity: string;
    districtName: string;
    villageName?: string;
    title: string;
    summary: string;
    recommendedActions?: string[];
  },
  token?: string | null
): Promise<{
  subject: string;
  html: string;
  text: string;
}> {
  const res = await apiFetch('/api/notifications/preview-email', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to render emergency email preview.');
  }
  return res.json();
}

export async function fetchMsg91EmailAnalyticsApi(
  params?: { startDate?: string; endDate?: string },
  token?: string | null
): Promise<{
  providerConfigured: boolean;
  startDate: string;
  endDate: string;
  endpointUrl: string;
  metrics: {
    total: number;
    sent: number;
    delivered: number;
    opened: number;
    clicked: number;
    bounced: number;
    failed: number;
    deliveryRatePct: number;
  };
  sourceNote: string;
}> {
  const qs = new URLSearchParams();
  if (params?.startDate) qs.set('startDate', params.startDate);
  if (params?.endDate) qs.set('endDate', params.endDate);
  const url = qs.toString()
    ? `/api/notifications/msg91/email-analytics?${qs.toString()}`
    : '/api/notifications/msg91/email-analytics';
  const res = await apiFetch(url, {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to fetch MSG91 Email Analytics.');
  }
  return res.json();
}

export async function verifyAndroidSmsGatewayApi(
  token?: string | null
): Promise<{
  configured: boolean;
  connected: boolean;
  provider: 'ANDROID_GATEWAY';
  gatewayUrl: string;
  model?: string;
  deviceId?: string;
  simCarrier?: string;
  simNumber?: number;
  message: string;
  testMode: boolean;
  error?: string;
  lastCheckedAt: string;
}> {
  const res = await apiFetch('/api/notifications/verify-sms-gateway', {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to verify Android SMS Gateway connectivity.');
  }
  return res.json();
}

export async function calculateSmsSegmentsApi(
  text: string,
  token?: string | null
): Promise<{
  charCount: number;
  segmentCount: number;
  encoding: 'GSM_7BIT' | 'UCS2';
  maxCharsPerSegment: number;
  remainingInSegment: number;
}> {
  const res = await apiFetch('/api/notifications/sms-segments', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ text }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to calculate SMS segments.');
  }
  return res.json();
}

export async function pollSmsDlrApi(
  logId: string,
  token?: string | null
): Promise<{
  success: boolean;
  status: string;
  delivered: boolean;
  log: NotificationLogRecord | null;
  message: string;
}> {
  const res = await apiFetch(`/api/notifications/poll-sms-dlr/${encodeURIComponent(logId)}`, {
    method: 'POST',
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to poll SMS DLR status.');
  }
  return res.json();
}

// =====================================================================
// PHASE 5C: FCM WEB & MOBILE PUSH API CLIENTS
// =====================================================================

export async function verifyFcmStatusApi(token?: string | null): Promise<{
  configured: boolean;
  ready: boolean;
  provider: 'FIREBASE_FCM';
  projectId: string;
  messagingSenderId: string;
  hasServiceAccount: boolean;
  hasVapidKey: boolean;
  serviceAccountSource: string;
  message: string;
  testMode: boolean;
  setupInstructions: string[];
}> {
  const res = await apiFetch('/api/notifications/verify-fcm', {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to verify Firebase Cloud Messaging status.');
  }
  return res.json();
}

export async function getPushDevicesApi(token?: string | null): Promise<PushDeviceRegistrationRecord[]> {
  const res = await apiFetch('/api/notifications/push/devices', {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to fetch registered push devices.');
  }
  const data = await res.json();
  return data.devices || [];
}

export async function registerPushDeviceApi(
  payload: {
    fcmToken: string;
    deviceName: string;
    deviceType: string;
    browserType: string;
    osPlatform: string;
    userUid?: string;
    contactId?: string;
    isTestDevice?: boolean;
  },
  token?: string | null
): Promise<{ success: boolean; device: PushDeviceRegistrationRecord }> {
  const res = await apiFetch('/api/notifications/push/register', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to register push device.');
  }
  return res.json();
}

export async function unregisterPushDeviceApi(
  fcmToken: string,
  token?: string | null
): Promise<{ success: boolean; message: string }> {
  const res = await apiFetch('/api/notifications/push/unregister', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify({ fcmToken }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to unregister push device.');
  }
  return res.json();
}

export async function sendAdminTestPushApi(
  payload: {
    deviceId: string;
    templateCategory?: string;
    customMessage?: string;
    actorName: string;
    confirmedByAdmin: boolean;
  },
  token?: string | null
): Promise<{
  providerConfigured: boolean;
  externalApiCalled: boolean;
  logRecord: NotificationLogRecord;
  userGuidance: string;
}> {
  const res = await apiFetch('/api/notifications/test-push', {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to dispatch test push notification.');
  }
  return res.json();
}

export async function confirmPushReceiptApi(
  logId: string,
  payload?: { actor?: string; details?: string },
  token?: string | null
): Promise<{ success: boolean; log: NotificationLogRecord }> {
  const res = await apiFetch(`/api/notifications/push/confirm-receipt/${encodeURIComponent(logId)}`, {
    method: 'POST',
    headers: buildHeaders(token),
    body: JSON.stringify(payload || {}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Failed to record push delivery confirmation.');
  }
  return res.json();
}



