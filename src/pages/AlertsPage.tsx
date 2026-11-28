import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  FileCheck2,
  History,
  Mail,
  MapPin,
  MessageSquareWarning,
  Mountain,
  PlusCircle,
  RotateCcw,
  Send,
  ShieldAlert,
  Waves,
} from 'lucide-react';
import {
  AlertRecord,
  AlertRiskIndicator,
  DistrictRecord,
  HazardType,
  RiskLevel,
  VillageRecord,
} from '../types/disaster.ts';
import {
  changeAlertStatus,
  createSimulatedAlert,
  stageAlertNotification,
} from '../services/apiClient.ts';
import {
  ALERT_DRAFT_TEMPLATES,
  AlertDraftTemplate,
  buildStagedNotificationPreview,
  enrichAlertRecord,
  EnrichedAlertRecord,
  getNotificationGatewayStatus,
  saveLocalAlertEnrichment,
  StagedNotificationRecord,
} from '../services/alertManagementService.ts';

interface AlertsPageProps {
  alerts: AlertRecord[];
  districts: DistrictRecord[];
  villages: VillageRecord[];
  token: string | null;
  officerName: string;
  onAlertsUpdated: () => void;
}

export const AlertsPage: React.FC<AlertsPageProps> = ({
  alerts,
  districts,
  villages,
  token,
  officerName,
  onAlertsUpdated,
}) => {
  const gatewayStatus = useMemo(() => getNotificationGatewayStatus(), []);

  // Enrich all alerts with description, risk indicators, recommended actions, and audit trails
  const enrichedAlerts = useMemo(
    () => alerts.map((a) => enrichAlertRecord(a, districts, villages)),
    [alerts, districts, villages]
  );

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [hazardFilter, setHazardFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [districtFilter, setDistrictFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selected alert for Administrator Review & Notification panel
  const [selectedAlertId, setSelectedAlertId] = useState<string>(
    alerts[0]?.id || ''
  );
  const [activeInspectorTab, setActiveInspectorTab] = useState<
    'REVIEW' | 'NOTIFICATIONS' | 'AUDIT'
  >('REVIEW');

  // Administrator review inputs
  const [reviewerTitle, setReviewerTitle] = useState<string>(
    officerName || 'ASDMA Duty Commander'
  );
  const [reviewNotesInput, setReviewNotesInput] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    type: 'SUCCESS' | 'DRY_RUN_NOTICE';
    text: string;
  } | null>(null);

  // Notification dry-run staging state
  const [selectedRecipientGroups, setSelectedRecipientGroups] = useState<string[]>([
    'DDMA District Emergency Control Room',
    'Village Gaonburah & Ward Warden Network',
    'NDRF / SDRF Field Response Commander',
    'Designated Relief Camp Superintendent',
  ]);
  const [stagedNotifications, setStagedNotifications] = useState<
    StagedNotificationRecord[]
  >([]);

  // Create Alert Form State
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [draftTitle, setDraftTitle] = useState<string>(
    ALERT_DRAFT_TEMPLATES[0].defaultTitle
  );
  const [draftHazardType, setDraftHazardType] = useState<HazardType>(
    ALERT_DRAFT_TEMPLATES[0].hazardType
  );
  const [draftSeverity, setDraftSeverity] = useState<RiskLevel>(
    ALERT_DRAFT_TEMPLATES[0].severity
  );
  const [draftDistrict, setDraftDistrict] = useState<string>(
    ALERT_DRAFT_TEMPLATES[0].defaultDistrict
  );
  const [draftVillage, setDraftVillage] = useState<string>(
    ALERT_DRAFT_TEMPLATES[0].defaultVillage
  );
  const [draftDescription, setDraftDescription] = useState<string>(
    ALERT_DRAFT_TEMPLATES[0].defaultDescription
  );
  const [draftReason, setDraftReason] = useState<string>(
    ALERT_DRAFT_TEMPLATES[0].defaultReason
  );
  const [draftIndicators, setDraftIndicators] = useState<AlertRiskIndicator[]>(
    ALERT_DRAFT_TEMPLATES[0].defaultRiskIndicators
  );
  const [draftActionsText, setDraftActionsText] = useState<string>(
    ALERT_DRAFT_TEMPLATES[0].defaultRecommendedActions.join('\n')
  );
  const [draftInitialStatus, setDraftInitialStatus] = useState<
    'PENDING_APPROVAL' | 'ACTIVE_VERIFIED'
  >('PENDING_APPROVAL');

  const selectedAlert: EnrichedAlertRecord | undefined = useMemo(() => {
    return (
      enrichedAlerts.find((a) => a.id === selectedAlertId) || enrichedAlerts[0]
    );
  }, [enrichedAlerts, selectedAlertId]);

  // Summary KPIs
  const summaryStats = useMemo(() => {
    const pendingCount = enrichedAlerts.filter(
      (a) => a.status === 'PENDING_APPROVAL'
    ).length;
    const approvedCount = enrichedAlerts.filter(
      (a) => a.status === 'ACTIVE_VERIFIED'
    ).length;
    const resolvedCount = enrichedAlerts.filter(
      (a) => a.status === 'RESOLVED'
    ).length;
    const floodCount = enrichedAlerts.filter(
      (a) => a.hazardType === 'FLOOD'
    ).length;
    const landslideCount = enrichedAlerts.filter(
      (a) => a.hazardType === 'LANDSLIDE'
    ).length;
    const criticalCount = enrichedAlerts.filter(
      (a) => a.severity === 'CRITICAL' && a.status !== 'RESOLVED'
    ).length;

    return {
      total: enrichedAlerts.length,
      pendingCount,
      approvedCount,
      resolvedCount,
      floodCount,
      landslideCount,
      criticalCount,
    };
  }, [enrichedAlerts]);

  const filteredAlerts = useMemo(() => {
    return enrichedAlerts.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (hazardFilter !== 'ALL' && a.hazardType !== hazardFilter) return false;
      if (severityFilter !== 'ALL' && a.severity !== severityFilter) return false;
      if (districtFilter !== 'ALL' && a.districtName !== districtFilter)
        return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          a.id.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.villageName.toLowerCase().includes(q) ||
          a.districtName.toLowerCase().includes(q) ||
          a.reason.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [
    enrichedAlerts,
    statusFilter,
    hazardFilter,
    severityFilter,
    districtFilter,
    searchQuery,
  ]);

  const villagesForDraftDistrict = useMemo(() => {
    const matches = villages.filter((v) => v.districtName === draftDistrict);
    return matches.length > 0 ? matches : villages;
  }, [villages, draftDistrict]);

  const handleApplyDraftTemplate = (tpl: AlertDraftTemplate) => {
    setDraftTitle(tpl.defaultTitle);
    setDraftHazardType(tpl.hazardType);
    setDraftSeverity(tpl.severity);
    setDraftDistrict(tpl.defaultDistrict);
    setDraftVillage(tpl.defaultVillage);
    setDraftDescription(tpl.defaultDescription);
    setDraftReason(tpl.defaultReason);
    setDraftIndicators(tpl.defaultRiskIndicators);
    setDraftActionsText(tpl.defaultRecommendedActions.join('\n'));
  };

  const handleDistrictChangeInForm = (nextDistrict: string) => {
    setDraftDistrict(nextDistrict);
    const matchingVillages = villages.filter(
      (v) => v.districtName === nextDistrict
    );
    if (matchingVillages.length > 0) {
      setDraftVillage(matchingVillages[0].name);
    }
  };

  const handleUpdateDraftIndicator = (
    idx: number,
    field: keyof AlertRiskIndicator,
    value: string
  ) => {
    setDraftIndicators((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
  };

  const handleCreateAlertSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('NEW');
    setActionBanner(null);
    try {
      const actionsArray = draftActionsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      const created = await createSimulatedAlert(
        {
          title: draftTitle,
          hazardType: draftHazardType,
          severity: draftSeverity,
          districtName: draftDistrict,
          villageName: draftVillage,
          reason: draftReason,
          status: draftInitialStatus,
          approvedBy:
            draftInitialStatus === 'ACTIVE_VERIFIED' ? reviewerTitle : null,
        },
        token
      );

      const nowIst =
        new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) +
        ' IST';

      saveLocalAlertEnrichment(created.id, {
        description: draftDescription,
        riskIndicators: draftIndicators,
        recommendedActions: actionsArray,
        reviewNotes:
          draftInitialStatus === 'ACTIVE_VERIFIED'
            ? `Directly verified upon creation by ${reviewerTitle}.`
            : 'Submitted to Administrator Approval Queue.',
        reviewedAt:
          draftInitialStatus === 'ACTIVE_VERIFIED' ? nowIst : undefined,
      });

      setShowCreateForm(false);
      setSelectedAlertId(created.id);
      setActionBanner({
        type: 'SUCCESS',
        text: `Simulated ${draftHazardType} alert ${created.id} (${draftSeverity}) created with status ${draftInitialStatus}.`,
      });
      onAlertsUpdated();
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusTransition = async (
    alert: EnrichedAlertRecord,
    nextStatus: 'PENDING_APPROVAL' | 'ACTIVE_VERIFIED' | 'RESOLVED'
  ) => {
    setBusyId(alert.id);
    setActionBanner(null);
    try {
      const nowIst =
        new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) +
        ' IST';
      const effectiveOfficer = reviewerTitle.trim() || officerName;

      await changeAlertStatus(alert.id, nextStatus, effectiveOfficer, token);

      saveLocalAlertEnrichment(alert.id, {
        reviewNotes:
          reviewNotesInput.trim() ||
          (nextStatus === 'ACTIVE_VERIFIED'
            ? `Approved and verified by ${effectiveOfficer} after reviewing risk indicators.`
            : nextStatus === 'RESOLVED'
            ? `Marked RESOLVED by ${effectiveOfficer}; field hazard parameters stabilized.`
            : `Returned to PENDING_APPROVAL queue by ${effectiveOfficer}.`),
        reviewedAt:
          nextStatus === 'ACTIVE_VERIFIED'
            ? nowIst
            : alert.reviewedAt || undefined,
        resolvedAt: nextStatus === 'RESOLVED' ? nowIst : undefined,
      });

      setReviewNotesInput('');
      setActionBanner({
        type: 'SUCCESS',
        text: `Alert ${alert.id} status updated to ${nextStatus} by ${effectiveOfficer}.`,
      });
      onAlertsUpdated();
    } finally {
      setBusyId(null);
    }
  };

  const handleStageNotificationDryRun = async (alert: EnrichedAlertRecord) => {
    setBusyId(`NOTIFY-${alert.id}`);
    setActionBanner(null);
    try {
      const apiRes = await stageAlertNotification(
        alert.id,
        ['SMS', 'EMAIL'],
        token
      );
      const preview = buildStagedNotificationPreview(
        alert,
        reviewerTitle.trim() || officerName,
        selectedRecipientGroups
      );
      setStagedNotifications((prev) => [preview, ...prev]);
      setActiveInspectorTab('NOTIFICATIONS');
      setActionBanner({
        type: 'DRY_RUN_NOTICE',
        text: `${apiRes.message} (Staging ID: ${preview.stagingId})`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const toggleRecipientGroup = (group: string) => {
    setSelectedRecipientGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  };

  const currentStagedPreview = useMemo(() => {
    if (!selectedAlert) return null;
    const existing = stagedNotifications.find(
      (s) => s.alertId === selectedAlert.id
    );
    if (existing) return existing;
    return buildStagedNotificationPreview(
      selectedAlert,
      reviewerTitle.trim() || officerName,
      selectedRecipientGroups
    );
  }, [
    selectedAlert,
    stagedNotifications,
    reviewerTitle,
    officerName,
    selectedRecipientGroups,
  ]);

  return (
    <div className="space-y-6">
      {/* Top Module Command Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-bold text-slate-900 font-display flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
            <span>
              Early Warning, Alert Management &amp; Administrator Approval
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              handleApplyDraftTemplate(ALERT_DRAFT_TEMPLATES[0]);
              setShowCreateForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
          >
            <Waves className="w-3.5 h-3.5" />
            <span>+ Flood Warning</span>
          </button>
          <button
            type="button"
            onClick={() => {
              handleApplyDraftTemplate(ALERT_DRAFT_TEMPLATES[2]);
              setShowCreateForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer"
          >
            <Mountain className="w-3.5 h-3.5" />
            <span>+ Landslide Warning</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateForm(!showCreateForm)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>{showCreateForm ? 'Close Alert Form' : 'Create Disaster Alert'}</span>
          </button>
        </div>
      </div>

      {/* Explicit Notification Gateway Status Banner (Never claims live messages sent) */}
      <div className="bg-amber-50/90 border border-amber-200 rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-amber-950">
        <div className="flex items-start gap-2.5">
          <MessageSquareWarning className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">
              Notification Integration Status (Dry-Run Staging Mode):
            </span>{' '}
            {gatewayStatus.statusNotice}
          </div>
        </div>
        <div className="flex items-center gap-4 font-mono text-[11px] text-amber-900 shrink-0">
          <span>SMS Gateway: NOT_CONFIGURED</span>
          <span>·</span>
          <span>SMTP Relay: NOT_CONFIGURED</span>
        </div>
      </div>

      {actionBanner && (
        <div
          className={`rounded-xl px-4 py-3 border text-xs flex items-center justify-between gap-3 ${
            actionBanner.type === 'SUCCESS'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{actionBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-xs underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Simulated Alerts
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {summaryStats.total}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            All Assam monitored basins
          </div>
        </div>

        <div className="bg-white border border-amber-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
            Pending Approval
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {summaryStats.pendingCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Awaiting officer review
          </div>
        </div>

        <div className="bg-white border border-blue-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
            Approved &amp; Active
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {summaryStats.approvedCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Verified by Duty Commander
          </div>
        </div>

        <div className="bg-white border border-emerald-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Resolved Warnings
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {summaryStats.resolvedCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Stood down in history
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Flood Warnings
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {summaryStats.floodCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Riverine &amp; embankment
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Landslide Warnings
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {summaryStats.landslideCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            Hill cut &amp; escarpment
          </div>
        </div>
      </div>

      {/* Create Disaster Alert Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateAlertSubmit}
          className="bg-white border-2 border-blue-600/20 rounded-xl p-5 space-y-5 text-xs shadow-xs"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
                Create Simulated Early Warning Bulletin
              </div>
              <h2 className="text-base font-bold text-slate-900 font-display mt-0.5">
                Draft Flood or Landslide Warning with Risk Indicators &amp; Actions
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-slate-500 mr-1">Load Preset:</span>
              {ALERT_DRAFT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleApplyDraftTemplate(tpl)}
                  className="px-2.5 py-1.5 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md transition-colors cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Row 1: Title, Hazard Type, Severity, Initial Workflow Status */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Alert Headline / Warning Title
              </label>
              <input
                type="text"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Disaster / Warning Type
              </label>
              <select
                value={draftHazardType}
                onChange={(e) => setDraftHazardType(e.target.value as HazardType)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="FLOOD">FLOOD WARNING</option>
                <option value="LANDSLIDE">LANDSLIDE WARNING</option>
                <option value="EROSION">RIVERBANK EROSION WARNING</option>
                <option value="CYCLONIC_STORM">CYCLONIC STORM WARNING</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Alert Severity Level
              </label>
              <select
                value={draftSeverity}
                onChange={(e) => setDraftSeverity(e.target.value as RiskLevel)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold"
              >
                <option value="CRITICAL">CRITICAL (Red Evacuation)</option>
                <option value="HIGH">HIGH (Orange Preparedness)</option>
                <option value="MODERATE">MODERATE (Amber Watch)</option>
                <option value="LOW">LOW (Green Advisory)</option>
              </select>
            </div>
          </div>

          {/* Row 2: Affected District, Affected Village, Initial Status */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Affected District (Assam)
              </label>
              <select
                value={draftDistrict}
                onChange={(e) => handleDistrictChangeInForm(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {districts.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name} ({d.riverBasin})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Affected Village / Slope Sector
              </label>
              <select
                value={draftVillage}
                onChange={(e) => setDraftVillage(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {villagesForDraftDistrict.map((v) => (
                  <option key={v.id} value={v.name}>
                    {v.name} (Pop: {v.population.toLocaleString()} · Risk:{' '}
                    {v.overallRiskScore})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Submission Workflow State
              </label>
              <select
                value={draftInitialStatus}
                onChange={(e) =>
                  setDraftInitialStatus(
                    e.target.value as 'PENDING_APPROVAL' | 'ACTIVE_VERIFIED'
                  )
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="PENDING_APPROVAL">
                  Queue as PENDING_APPROVAL (Standard Review)
                </option>
                <option value="ACTIVE_VERIFIED">
                  Immediate Commander Approval (ACTIVE_VERIFIED)
                </option>
              </select>
            </div>
          </div>

          {/* Row 3: Alert Description & Technical Trigger Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Detailed Alert Description
              </label>
              <textarea
                rows={3}
                value={draftDescription}
                onChange={(e) => setDraftDescription(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Primary Technical Trigger Summary (Displayed in Tables)
              </label>
              <textarea
                rows={3}
                value={draftReason}
                onChange={(e) => setDraftReason(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                required
              />
            </div>
          </div>

          {/* Row 4: Structured Risk Indicators & Recommended Actions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60 space-y-2.5">
              <div className="font-semibold text-slate-800">
                Monitored Risk Indicators (Observed vs Threshold)
              </div>
              <div className="space-y-2">
                {draftIndicators.map((ind, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center"
                  >
                    <input
                      type="text"
                      value={ind.label}
                      onChange={(e) =>
                        handleUpdateDraftIndicator(idx, 'label', e.target.value)
                      }
                      placeholder="Indicator"
                      className="col-span-5 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                    />
                    <input
                      type="text"
                      value={ind.observedValue}
                      onChange={(e) =>
                        handleUpdateDraftIndicator(
                          idx,
                          'observedValue',
                          e.target.value
                        )
                      }
                      placeholder="Observed"
                      className="col-span-3 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md font-mono"
                    />
                    <input
                      type="text"
                      value={ind.thresholdValue}
                      onChange={(e) =>
                        handleUpdateDraftIndicator(
                          idx,
                          'thresholdValue',
                          e.target.value
                        )
                      }
                      placeholder="Threshold"
                      className="col-span-4 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md font-mono"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/60 space-y-2">
              <label className="block font-semibold text-slate-800">
                Recommended Preventive &amp; Field Actions (One action per line)
              </label>
              <textarea
                rows={5}
                value={draftActionsText}
                onChange={(e) => setDraftActionsText(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg font-sans"
                required
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-200">
            <span className="text-slate-500">
              All created alerts are tagged <strong className="font-mono">SIMULATED</strong> and enter the persistent alert log.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === 'NEW'}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
              >
                {busyId === 'NEW'
                  ? 'Creating Alert...'
                  : draftInitialStatus === 'PENDING_APPROVAL'
                  ? 'Submit Alert for Administrator Approval'
                  : 'Create & Approve Verified Alert'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Main Split Workspace: Left Alerts Queue & Filters | Right Administrator Review & Notification Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Filter Bar & Interactive Alerts Queue */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                <BellRing className="w-4 h-4 text-blue-600" />
                <span>Early Warning Queue &amp; Active Bulletins</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Select any warning record to open the Administrator Review &amp;
                Notification workflow.
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500">
              Showing {filteredAlerts.length} of {enrichedAlerts.length} alerts
            </div>
          </div>

          {/* Status Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'ALL', label: `All (${summaryStats.total})` },
                {
                  id: 'PENDING_APPROVAL',
                  label: `Pending Approval (${summaryStats.pendingCount})`,
                },
                {
                  id: 'ACTIVE_VERIFIED',
                  label: `Approved / Active (${summaryStats.approvedCount})`,
                },
                {
                  id: 'RESOLVED',
                  label: `Resolved (${summaryStats.resolvedCount})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Secondary Filters: Hazard Type, Severity, District, Search */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
            <select
              value={hazardFilter}
              onChange={(e) => setHazardFilter(e.target.value)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">All Hazard Types</option>
              <option value="FLOOD">Flood Warnings</option>
              <option value="LANDSLIDE">Landslide Warnings</option>
              <option value="EROSION">Erosion Warnings</option>
            </select>

            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">All Severity Levels</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MODERATE">MODERATE</option>
              <option value="LOW">LOW</option>
            </select>

            <select
              value={districtFilter}
              onChange={(e) => setDistrictFilter(e.target.value)}
              className="px-2.5 py-2 border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="ALL">All Districts</option>
              {districts.map((d) => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search village or ID..."
              className="px-2.5 py-2 border border-slate-200 rounded-lg text-slate-700"
            />
          </div>

          {/* Alert Cards Queue */}
          <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
            {filteredAlerts.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                No disaster alerts match the selected filter criteria.
              </div>
            ) : (
              filteredAlerts.map((alert) => {
                const isSelected = selectedAlert?.id === alert.id;
                const severityBorder =
                  alert.severity === 'CRITICAL'
                    ? 'border-l-4 border-l-red-600'
                    : alert.severity === 'HIGH'
                    ? 'border-l-4 border-l-amber-500'
                    : alert.severity === 'MODERATE'
                    ? 'border-l-4 border-l-blue-500'
                    : 'border-l-4 border-l-emerald-500';

                return (
                  <div
                    key={alert.id}
                    onClick={() => setSelectedAlertId(alert.id)}
                    className={`p-4 rounded-xl border transition-all cursor-pointer ${severityBorder} ${
                      isSelected
                        ? 'bg-blue-50/40 border-blue-400 shadow-xs'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5 text-slate-500">
                        <strong
                          className={
                            alert.severity === 'CRITICAL'
                              ? 'text-red-700'
                              : alert.severity === 'HIGH'
                              ? 'text-amber-700'
                              : 'text-blue-700'
                          }
                        >
                          {alert.severity}
                        </strong>
                        <span>·</span>
                        <span className="font-semibold text-slate-800">
                          {alert.hazardType} WARNING
                        </span>
                        <span>·</span>
                        <span className="font-mono">{alert.id}</span>
                        <span>·</span>
                        <span className="font-mono text-slate-500">
                          {alert.issuedAt}
                        </span>
                      </div>

                      <span
                        className={`text-[11px] font-mono font-semibold ${
                          alert.status === 'PENDING_APPROVAL'
                            ? 'text-amber-700'
                            : alert.status === 'ACTIVE_VERIFIED'
                            ? 'text-blue-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {alert.status}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-slate-900 mt-1.5">
                      {alert.title}
                    </h3>

                    <div className="flex items-center gap-1.5 text-xs text-slate-600 mt-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>
                        <strong>{alert.villageName}</strong>, {alert.districtName}{' '}
                        District
                      </span>
                      <span>·</span>
                      <span className="font-mono">
                        Vuln. Pop: {alert.vulnerablePopulation.toLocaleString()}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">
                      {alert.description}
                    </p>

                    {/* Compact Risk Indicators Summary */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 pt-2.5 border-t border-slate-100">
                      {alert.riskIndicators.slice(0, 4).map((ind, idx) => (
                        <div key={idx} className="text-[11px]">
                          <div className="text-slate-400 truncate">
                            {ind.label}
                          </div>
                          <div className="font-mono font-semibold text-slate-800">
                            {ind.observedValue}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Quick Action Bar */}
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="text-[11px] text-slate-500">
                        {alert.approvedBy ? (
                          <span>
                            Approved by:{' '}
                            <strong className="text-slate-700">
                              {alert.approvedBy}
                            </strong>
                          </span>
                        ) : (
                          <span className="text-amber-700 font-medium">
                            Requires Administrator Verification
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        {alert.status === 'PENDING_APPROVAL' && (
                          <button
                            type="button"
                            disabled={busyId === alert.id}
                            onClick={() =>
                              handleStatusTransition(alert, 'ACTIVE_VERIFIED')
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Approve</span>
                          </button>
                        )}
                        {alert.status !== 'RESOLVED' && (
                          <button
                            type="button"
                            disabled={busyId === alert.id}
                            onClick={() =>
                              handleStatusTransition(alert, 'RESOLVED')
                            }
                            className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                          >
                            Resolve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAlertId(alert.id);
                            setActiveInspectorTab('NOTIFICATIONS');
                          }}
                          className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
                        >
                          SMS/Email Setup
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right 5 Columns: Administrator Review, Risk Indicators & Notification Integration Inspector */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {selectedAlert ? (
            <>
              <div className="pb-3 border-b border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="font-mono font-semibold text-slate-700">
                    {selectedAlert.id} · {selectedAlert.hazardType} WARNING
                  </span>
                  <span className="font-mono">
                    Source: {selectedAlert.dataSource}
                  </span>
                </div>
                <h2 className="text-base font-bold text-slate-900 font-display">
                  {selectedAlert.title}
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <span>
                    Severity:{' '}
                    <strong
                      className={
                        selectedAlert.severity === 'CRITICAL'
                          ? 'text-red-700'
                          : selectedAlert.severity === 'HIGH'
                          ? 'text-amber-700'
                          : 'text-blue-700'
                      }
                    >
                      {selectedAlert.severity}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Status:{' '}
                    <strong className="font-mono text-slate-900">
                      {selectedAlert.status}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    Location: <strong>{selectedAlert.villageName}</strong>,{' '}
                    {selectedAlert.districtName}
                  </span>
                </div>
              </div>

              {/* Inspector Navigation Tabs */}
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setActiveInspectorTab('REVIEW')}
                  className={`flex-1 py-1.5 px-2.5 font-semibold rounded-md transition-colors cursor-pointer ${
                    activeInspectorTab === 'REVIEW'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Admin Review &amp; Indicators
                </button>
                <button
                  type="button"
                  onClick={() => setActiveInspectorTab('NOTIFICATIONS')}
                  className={`flex-1 py-1.5 px-2.5 font-semibold rounded-md transition-colors cursor-pointer ${
                    activeInspectorTab === 'NOTIFICATIONS'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Email &amp; SMS Dry-Run
                </button>
                <button
                  type="button"
                  onClick={() => setActiveInspectorTab('AUDIT')}
                  className={`flex-1 py-1.5 px-2.5 font-semibold rounded-md transition-colors cursor-pointer ${
                    activeInspectorTab === 'AUDIT'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Timestamps &amp; Log
                </button>
              </div>

              {activeInspectorTab === 'REVIEW' && (
                <div className="space-y-4 text-xs">
                  {/* Alert Timestamps & Location Metadata */}
                  <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Affected Village &amp; District
                      </div>
                      <div className="font-semibold text-slate-900 mt-0.5">
                        {selectedAlert.villageName}, {selectedAlert.districtName}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                        {selectedAlert.coordinates.lat.toFixed(4)}°N,{' '}
                        {selectedAlert.coordinates.lng.toFixed(4)}°E
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Alert Timestamps
                      </div>
                      <div className="font-mono text-slate-800 mt-0.5">
                        Issued: {selectedAlert.issuedAt}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                        {selectedAlert.resolvedAt
                          ? `Resolved: ${selectedAlert.resolvedAt}`
                          : selectedAlert.reviewedAt
                          ? `Approved: ${selectedAlert.reviewedAt}`
                          : 'Pending Officer Sign-off'}
                      </div>
                    </div>
                  </div>

                  {/* Alert Description & Technical Trigger */}
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-800">
                      Alert Description &amp; Technical Trigger
                    </div>
                    <p className="text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200">
                      {selectedAlert.description}
                    </p>
                    <div className="text-[11px] text-slate-500 font-mono">
                      Trigger Telemetry: {selectedAlert.reason}
                    </div>
                  </div>

                  {/* Monitored Risk Indicators Table */}
                  <div className="space-y-2">
                    <div className="font-semibold text-slate-800">
                      Monitored Risk Indicators
                    </div>
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                            <th className="py-2 px-3">Indicator</th>
                            <th className="py-2 px-3">Observed</th>
                            <th className="py-2 px-3">Threshold</th>
                            <th className="py-2 px-3 text-right">State</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {selectedAlert.riskIndicators.map((ind, i) => (
                            <tr key={i}>
                              <td className="py-2 px-3 font-medium text-slate-800">
                                {ind.label}
                              </td>
                              <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                                {ind.observedValue}
                              </td>
                              <td className="py-2 px-3 font-mono text-slate-500">
                                {ind.thresholdValue}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-semibold">
                                <span
                                  className={
                                    ind.status === 'BREACHED'
                                      ? 'text-red-700'
                                      : ind.status === 'ELEVATED'
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                  }
                                >
                                  {ind.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Recommended Preventive & Response Actions */}
                  <div className="space-y-2">
                    <div className="font-semibold text-slate-800">
                      Recommended Actions
                    </div>
                    <ul className="space-y-1.5 bg-slate-50 p-3 rounded-lg border border-slate-200">
                      {selectedAlert.recommendedActions.map((act, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-slate-700"
                        >
                          <span className="font-mono font-bold text-blue-600">
                            {i + 1}.
                          </span>
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Administrator Review & Approval Workflow Controls */}
                  <div className="border-t border-slate-200 pt-4 space-y-3">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4 text-blue-600" />
                      <span>Administrator Review &amp; Approval Workflow</span>
                    </div>

                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Approving Administrator / Duty Officer Name
                      </label>
                      <input
                        type="text"
                        value={reviewerTitle}
                        onChange={(e) => setReviewerTitle(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        Verification / Resolution Remarks
                      </label>
                      <textarea
                        rows={2}
                        value={reviewNotesInput}
                        onChange={(e) => setReviewNotesInput(e.target.value)}
                        placeholder="Enter sensor verification note or field clearance remarks..."
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {selectedAlert.status !== 'ACTIVE_VERIFIED' && (
                        <button
                          type="button"
                          disabled={busyId === selectedAlert.id}
                          onClick={() =>
                            handleStatusTransition(
                              selectedAlert,
                              'ACTIVE_VERIFIED'
                            )
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve &amp; Verify Warning</span>
                        </button>
                      )}

                      {selectedAlert.status !== 'RESOLVED' && (
                        <button
                          type="button"
                          disabled={busyId === selectedAlert.id}
                          onClick={() =>
                            handleStatusTransition(selectedAlert, 'RESOLVED')
                          }
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Mark Resolved</span>
                        </button>
                      )}

                      {selectedAlert.status !== 'PENDING_APPROVAL' && (
                        <button
                          type="button"
                          disabled={busyId === selectedAlert.id}
                          onClick={() =>
                            handleStatusTransition(
                              selectedAlert,
                              'PENDING_APPROVAL'
                            )
                          }
                          className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Re-queue as Pending</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeInspectorTab === 'NOTIFICATIONS' && currentStagedPreview && (
                <div className="space-y-4 text-xs">
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-950 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        Dry-Run Staging Mode — No Live SMS or Emails Sent
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      External telecom SMS (`NIC_SMS_GATEWAY_API_KEY`) and SMTP
                      (`SMTP_RELAY_HOST`) credentials are not configured yet.
                      Use this panel to configure recipient groups and stage
                      formatted payloads for integration verification.
                    </p>
                  </div>

                  {/* Recipient Groups Selection */}
                  <div className="space-y-2">
                    <div className="font-semibold text-slate-800">
                      Target Recipient Groups
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {[
                        'DDMA District Emergency Control Room',
                        'Village Gaonburah & Ward Warden Network',
                        'NDRF / SDRF Field Response Commander',
                        'Designated Relief Camp Superintendent',
                      ].map((group) => (
                        <label
                          key={group}
                          className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50/60 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selectedRecipientGroups.includes(group)}
                            onChange={() => toggleRecipientGroup(group)}
                            className="rounded border-slate-300"
                          />
                          <span className="text-slate-800 font-medium">
                            {group}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* SMS Payload Preview */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <Send className="w-3.5 h-3.5 text-blue-600" />
                        <span>Staged SMS Broadcast Payload (CAP / GSM)</span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {currentStagedPreview.smsPayload.messageText.length}{' '}
                        chars
                      </span>
                    </div>
                    <div className="p-3 bg-slate-900 text-slate-100 rounded-lg font-mono text-[11px] space-y-1.5">
                      <div className="text-slate-400">
                        Gateway: {currentStagedPreview.smsPayload.gatewayEndpoint}
                      </div>
                      <div className="text-slate-400">
                        Sender ID: {currentStagedPreview.smsPayload.senderId} ·
                        DLT Template:{' '}
                        {currentStagedPreview.smsPayload.dltTemplateId}
                      </div>
                      <div className="pt-1.5 border-t border-slate-700 text-emerald-300">
                        {currentStagedPreview.smsPayload.messageText}
                      </div>
                    </div>
                  </div>

                  {/* Email Bulletin Payload Preview */}
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-blue-600" />
                      <span>Staged Official Email Bulletin Payload</span>
                    </div>
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono text-[11px] space-y-1.5">
                      <div>
                        <span className="text-slate-400">To:</span>{' '}
                        {currentStagedPreview.emailPayload.toAddresses.join(', ')}
                      </div>
                      <div>
                        <span className="text-slate-400">Subject:</span>{' '}
                        <strong className="text-slate-900">
                          {currentStagedPreview.emailPayload.subject}
                        </strong>
                      </div>
                      <pre className="pt-2 border-t border-slate-200 whitespace-pre-wrap text-[10px] text-slate-700 max-h-48 overflow-y-auto">
                        {currentStagedPreview.emailPayload.bodyPlainText}
                      </pre>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === `NOTIFY-${selectedAlert.id}`}
                    onClick={() => handleStageNotificationDryRun(selectedAlert)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {busyId === `NOTIFY-${selectedAlert.id}`
                        ? 'Staging Dry-Run Payload...'
                        : 'Stage Dry-Run SMS & Email Payload (No Live Dispatch)'}
                    </span>
                  </button>
                </div>
              )}

              {activeInspectorTab === 'AUDIT' && (
                <div className="space-y-4 text-xs">
                  <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-blue-600" />
                    <span>Alert Timestamps &amp; Approval Audit Trail</span>
                  </div>

                  <div className="space-y-3">
                    {selectedAlert.auditHistory.map((entry, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1"
                      >
                        <div className="flex items-center justify-between font-mono text-[11px]">
                          <span className="font-bold text-blue-700">
                            {entry.stage}
                          </span>
                          <span className="text-slate-500">
                            {entry.timestamp}
                          </span>
                        </div>
                        <div className="font-semibold text-slate-800">
                          Officer / System: {entry.actor}
                        </div>
                        <p className="text-slate-600">{entry.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Complete Chronological Alert History Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              <span>
                Complete Alert History &amp; Administrator Review Ledger
              </span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Historical record of all Pending, Approved (`ACTIVE_VERIFIED`),
              and Resolved simulated disaster warnings across Assam.
            </p>
          </div>
          <div className="text-xs font-mono text-slate-500">
            Total Logged Records: {enrichedAlerts.length}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2.5 px-3">Alert ID &amp; Timestamp</th>
                <th className="py-2.5 px-3">Warning Type &amp; Severity</th>
                <th className="py-2.5 px-3">Affected Location</th>
                <th className="py-2.5 px-3">Alert Description &amp; Indicators</th>
                <th className="py-2.5 px-3">Status &amp; Approver</th>
                <th className="py-2.5 px-3 text-right">Workflow Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {enrichedAlerts.map((item) => (
                <tr
                  key={item.id}
                  className={`hover:bg-slate-50 transition-colors ${
                    selectedAlert?.id === item.id ? 'bg-blue-50/30' : ''
                  }`}
                >
                  <td className="py-3 px-3 font-mono whitespace-nowrap">
                    <div className="font-bold text-slate-900">{item.id}</div>
                    <div className="text-[11px] text-slate-500">
                      {item.issuedAt}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="font-semibold text-slate-900">
                      {item.hazardType} WARNING
                    </div>
                    <div
                      className={`font-mono font-bold text-[11px] ${
                        item.severity === 'CRITICAL'
                          ? 'text-red-700'
                          : item.severity === 'HIGH'
                          ? 'text-amber-700'
                          : 'text-blue-700'
                      }`}
                    >
                      {item.severity}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900">
                      {item.villageName}
                    </div>
                    <div className="text-slate-500">
                      {item.districtName} District
                    </div>
                  </td>
                  <td className="py-3 px-3 max-w-md">
                    <div className="font-semibold text-slate-900">
                      {item.title}
                    </div>
                    <div className="text-slate-600 line-clamp-1">
                      {item.reason}
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div
                      className={`font-mono font-semibold ${
                        item.status === 'PENDING_APPROVAL'
                          ? 'text-amber-700'
                          : item.status === 'ACTIVE_VERIFIED'
                          ? 'text-blue-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {item.status}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {item.approvedBy || 'Pending Review'}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAlertId(item.id);
                        setActiveInspectorTab('REVIEW');
                      }}
                      className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md cursor-pointer"
                    >
                      Inspect &amp; Review
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
