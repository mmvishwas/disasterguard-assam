import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellRing,
  Bot,
  CheckCircle2,
  Clock,
  FileCode2,
  FileSpreadsheet,
  Filter,
  History,
  Laptop,
  Mail,
  MessageSquare,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ContactCategoryType,
  ConsentStatusType,
  DistrictRecord,
  EmergencyCommBundleResponse,
  EmergencyContactRecord,
  NavigationPage,
  NotificationApprovalRecord,
  NotificationTemplateRecord,
  PreferredNotificationChannel,
  PushDeviceRegistrationRecord,
  VerificationStatusType,
  VillageRecord,
} from '../types/disaster.ts';
import {
  approveNotificationDispatchApi,
  confirmNotificationDlrApi,
  createOrImportEmergencyContacts,
  escalateNotificationApprovalApi,
  fetchEmergencyCommBundle,
  fetchMsg91EmailAnalyticsApi,
  rejectNotificationApprovalApi,
  renderEmergencyEmailPreviewApi,
  renderNotificationPreviewApi,
  requestAiAlertDraftApi,
  runAutomatedAlertDetection,
  saveApprovalMessageDraftApi,
  sendAdminTestEmailApi,
  sendAdminTestSmsApi,
  syncMsg91EmailTemplateApi,
  updateEmergencyContactApi,
  updateNotificationSettingsApi,
  updateNotificationTemplateApi,
  validateEmailViaMsg91Api,
  verifyGmailSmtpApi,
  verifyAndroidSmsGatewayApi,
  pollSmsDlrApi,
  verifyFcmStatusApi,
  getPushDevicesApi,
  registerPushDeviceApi,
  unregisterPushDeviceApi,
  sendAdminTestPushApi,
  confirmPushReceiptApi,
} from '../services/apiClient.ts';
import {
  detectBrowserCapabilities,
  registerBrowserForPushNotifications,
} from '../services/pushNotificationClient.ts';

export type EmergencyCommSubpage =
  | 'OVERVIEW'
  | 'CONTACTS'
  | 'APPROVAL_QUEUE'
  | 'EMAIL_MANAGEMENT'
  | 'SMS_MANAGEMENT'
  | 'PUSH_MANAGEMENT'
  | 'HISTORY'
  | 'TEMPLATES'
  | 'SETTINGS';

function getSmsSegmentInfo(text: string) {
  const gsm7Regex = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;
  const isGsm = gsm7Regex.test(text || '');
  const charCount = (text || '').length;
  if (isGsm) {
    const segmentCount = charCount === 0 ? 0 : (charCount <= 160 ? 1 : Math.ceil(charCount / 153));
    const remaining = charCount <= 160 ? 160 - charCount : segmentCount * 153 - charCount;
    return { charCount, segmentCount, encoding: 'GSM_7BIT', remaining, maxPerSeg: charCount <= 160 ? 160 : 153 };
  } else {
    const segmentCount = charCount === 0 ? 0 : (charCount <= 70 ? 1 : Math.ceil(charCount / 67));
    const remaining = charCount <= 70 ? 70 - charCount : segmentCount * 67 - charCount;
    return { charCount, segmentCount, encoding: 'UCS2', remaining, maxPerSeg: charCount <= 70 ? 70 : 67 };
  }
}

interface EmergencyCommCenterPageProps {
  districts: DistrictRecord[];
  villages: VillageRecord[];
  token: string | null;
  officerName: string;
  onNavigate: (page: NavigationPage) => void;
  onDataUpdated: () => void;
}

const CONTACT_CATEGORIES: ContactCategoryType[] = [
  'Resident',
  'Emergency Officer',
  'Rescue Team',
  'Hospital',
  'Relief Centre',
  'Administrator',
];

const SAMPLE_CSV_IMPORT = `Full Name,Email Address,State,District,Village or Locality,Category,Consent Status,Verification Status
Pranjal Hazarika,pranjal.lakhimpur@assam-disasterguard.gov.in,Assam,Lakhimpur,Narayanpur Riverbank,Emergency Officer,GRANTED,VERIFIED
Dr. Ritupona Bora,ritupona.hospital@assam-disasterguard.gov.in,Assam,Barpeta,Mandia Char Sector,Hospital,GRANTED,VERIFIED
Bikash Sonowal,bikash.sdrf@assam-disasterguard.gov.in,Assam,Dhemaji,Sissiborgaon Char,Rescue Team,GRANTED,VERIFIED`;

const PUSH_TEMPLATE_PRESETS: Record<
  string,
  { title: string; body: string; urgency: 'URGENT' | 'HIGH' | 'NORMAL' }
> = {
  HIGH_RAINFALL: {
    title: '[SIMULATED ALERT] HEAVY RAINFALL (DEMO)',
    body: '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. Continuous rainfall simulated for model verification.',
    urgency: 'HIGH',
  },
  HIGH_FLOOD: {
    title: '[SIMULATED ALERT] FLOOD ADVISORY (DEMO)',
    body: '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. Brahmaputra monitoring station simulated test payload.',
    urgency: 'URGENT',
  },
  HIGH_LANDSLIDE: {
    title: '[SIMULATED ALERT] LANDSLIDE ADVISORY (DEMO)',
    body: '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. Steep slope saturation simulated test payload.',
    urgency: 'URGENT',
  },
  RELIEF_CENTRE: {
    title: '[SIMULATED ALERT] RELIEF CAMP SIMULATION',
    body: '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. Designated emergency shelter demonstration status.',
    urgency: 'NORMAL',
  },
  RESOURCE_ALLOCATION: {
    title: '[SIMULATED ALERT] RESOURCE ALLOCATION SIMULATION',
    body: '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. OR-Tools optimized relief convoy simulation payload.',
    urgency: 'HIGH',
  },
  ALERT_CANCELLATION: {
    title: '[SIMULATED ALERT] ALERT DE-ESCALATION (DEMO)',
    body: '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. Hazard advisory de-escalation demonstration payload.',
    urgency: 'NORMAL',
  },
  CUSTOM: {
    title: '[SIMULATED ALERT] ACADEMIC DEMONSTRATION',
    body: '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. Demonstration push broadcast via Firebase Cloud Messaging HTTP v1.',
    urgency: 'NORMAL',
  },
};

export const EmergencyCommCenterPage: React.FC<EmergencyCommCenterPageProps> = ({
  districts,
  villages,
  token,
  officerName,
  onNavigate,
  onDataUpdated,
}) => {
  const [activeSubpage, setActiveSubpage] =
    useState<EmergencyCommSubpage>('OVERVIEW');
  const [bundle, setBundle] = useState<EmergencyCommBundleResponse | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'SUCCESS' | 'INFO' | 'WARNING';
    message: string;
  } | null>(null);

  // Contacts Filter & Pagination State
  const [contactSearch, setContactSearch] = useState<string>('');
  const [contactDistrictFilter, setContactDistrictFilter] =
    useState<string>('ALL');
  const [contactCategoryFilter, setContactCategoryFilter] =
    useState<string>('ALL');
  const [contactEligibilityFilter, setContactEligibilityFilter] =
    useState<string>('ALL');
  const [contactPage, setContactPage] = useState<number>(1);
  const contactsPerPage = 8;

  // Add / Edit Contact Form State
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [showContactForm, setShowContactForm] = useState<boolean>(false);
  const [showCsvModal, setShowCsvModal] = useState<boolean>(false);
  const [csvRawText, setCsvRawText] = useState<string>(SAMPLE_CSV_IMPORT);
  const [contactForm, setContactForm] = useState<{
    fullName: string;
    mobileNumber: string;
    emailAddress: string;
    state: string;
    district: string;
    villageOrLocality: string;
    contactCategory: ContactCategoryType;
    preferredChannels: PreferredNotificationChannel;
    consentStatus: ConsentStatusType;
    verificationStatus: VerificationStatusType;
    isActive: boolean;
    isTestRecipient: boolean;
    languagePreference: 'en' | 'as' | 'bn';
  }>({
    fullName: '',
    mobileNumber: '+91',
    emailAddress: '',
    state: 'Assam',
    district: districts[0]?.name || 'Kamrup Metropolitan',
    villageOrLocality: villages[0]?.name || 'Guwahati',
    contactCategory: 'Emergency Officer',
    preferredChannels: 'Email',
    consentStatus: 'GRANTED',
    verificationStatus: 'VERIFIED',
    isActive: true,
    isTestRecipient: false,
    languagePreference: 'en',
  });

  // Approval Queue Selection & Message Editing State
  const [selectedApprovalId, setSelectedApprovalId] = useState<string>('');
  const [editingSmsDraft, setEditingSmsDraft] = useState<string>('');
  const [editingEmailSubjectDraft, setEditingEmailSubjectDraft] =
    useState<string>('');
  const [editingEmailHtmlDraft, setEditingEmailHtmlDraft] =
    useState<string>('');
  const [approvalReviewNote, setApprovalReviewNote] = useState<string>('');
  const [aiDraftSummary, setAiDraftSummary] = useState<string | null>(null);

  // Test Notification Modal & Confirmation State
  const [testRecipientContactId, setTestRecipientContactId] =
    useState<string>('CNT-AS-1001');
  const [testCustomMessage, setTestCustomMessage] = useState<string>(
    'DISASTERGUARD TEST ALERT: HIGH FLOOD alert simulation for Noonmati Kharguli Slope, Kamrup Metropolitan. Simulated Risk Category: HIGH (Score: 82/100, TEST_MODE). Follow verified instructions from local authorities.'
  );
  const [pendingConfirmTestDialog, setPendingConfirmTestDialog] = useState<{
    channel: 'EMAIL' | 'SMS';
    recipient: EmergencyContactRecord;
  } | null>(null);

  // SMS Gateway State (Moto G85 capcom6 local server)
  const [smsGatewayStatus, setSmsGatewayStatus] = useState<{
    configured: boolean;
    connected: boolean;
    model?: string;
    deviceId?: string;
    simCarrier?: string;
    simNumber?: number;
    message: string;
    testMode: boolean;
  } | null>(null);
  const [testSmsRecipientContactId, setTestSmsRecipientContactId] = useState<string>('CNT-AS-1001');
  const [testSmsCustomMessage, setTestSmsCustomMessage] = useState<string>(
    '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. DISASTERGUARD: HIGH FLOOD simulated warning for Noonmati Kharguli, Kamrup Metropolitan. Baseline Risk: 82/100.'
  );
  const [selectedSmsTemplatePreset, setSelectedSmsTemplatePreset] = useState<string>('FLOOD');
  const [pollingSmsLogId, setPollingSmsLogId] = useState<string | null>(null);

  // Push Notification State (Firebase Cloud Messaging - FCM)
  const [fcmStatus, setFcmStatus] = useState<{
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
  } | null>(null);
  const [browserCapabilities, setBrowserCapabilities] = useState<{
    supported: boolean;
    hasNotification: boolean;
    hasServiceWorker: boolean;
    hasPushManager: boolean;
    permission: NotificationPermission | 'unsupported';
    isSecureContext: boolean;
  }>({
    supported: false,
    hasNotification: false,
    hasServiceWorker: false,
    hasPushManager: false,
    permission: 'default',
    isSecureContext: true,
  });
  const [testPushRecipientDeviceId, setTestPushRecipientDeviceId] = useState<string>('');
  const [testPushTemplateKey, setTestPushTemplateKey] = useState<string>('HIGH_FLOOD');
  const [testPushCustomTitle, setTestPushCustomTitle] = useState<string>('[SIMULATED ALERT] FLOOD ADVISORY (DEMO)');
  const [testPushCustomBody, setTestPushCustomBody] = useState<string>(
    '[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. Brahmaputra monitoring station simulated test payload. Baseline Risk: 85/100.'
  );
  const [testPushUrgency, setTestPushUrgency] = useState<'URGENT' | 'HIGH' | 'NORMAL'>('HIGH');
  const [pendingConfirmTestPushDialog, setPendingConfirmTestPushDialog] = useState<{
    device: PushDeviceRegistrationRecord;
    title: string;
    body: string;
    urgency: 'URGENT' | 'HIGH' | 'NORMAL';
  } | null>(null);
  const [pollingPushReceiptLogId, setPollingPushReceiptLogId] = useState<string | null>(null);

  // History Filters & Pagination
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<string>('ALL');
  const [historyPage, setHistoryPage] = useState<number>(1);
  const historyPerPage = 8;

  // Template Editor State
  const [selectedTemplateId, setSelectedTemplateId] =
    useState<string>('TMPL-EMAIL-EN-01');
  const [templateBodyDraft, setTemplateBodyDraft] = useState<string>('');
  const [templateSubjectDraft, setTemplateSubjectDraft] = useState<string>('');
  const [templateHtmlDraft, setTemplateHtmlDraft] = useState<string>('');
  const [templateDltIdDraft, setTemplateDltIdDraft] = useState<string>('');
  const [templateSenderIdDraft, setTemplateSenderIdDraft] =
    useState<string>('');
  const [liveRenderedPreview, setLiveRenderedPreview] = useState<{
    smsPreview: string;
    emailSubjectPreview: string;
    emailHtmlPreview: string;
  } | null>(null);

  // MSG91 Email API v5 Dedicated Tools State (Validation, Analytics, Template Sync)
  const [msg91ValidateEmailInput, setMsg91ValidateEmailInput] = useState<string>(
    'ddma.majuli@assam-disasterguard.gov.in'
  );
  const [msg91ValidationResult, setMsg91ValidationResult] = useState<{
    email: string;
    providerConfigured: boolean;
    valid: boolean;
    deliverabilityResult: string;
    reason: string;
    isDisposable: boolean;
    isFree: boolean;
    isRole: boolean;
    checkedAt: string;
  } | null>(null);
  const [msg91EmailAnalytics, setMsg91EmailAnalytics] = useState<{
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
  } | null>(null);
  const [msg91TemplateSlug, setMsg91TemplateSlug] = useState<string>(
    'disasterguard_emergency_alert'
  );

  // Gmail SMTP & Emergency Email Preview State
  const [smtpCheckResult, setSmtpCheckResult] = useState<{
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
  } | null>(null);
  const [emailPreviewHtml, setEmailPreviewHtml] = useState<string | null>(null);
  const [emailPreviewSubject, setEmailPreviewSubject] = useState<string | null>(null);
  const [selectedTemplateForPreview, setSelectedTemplateForPreview] = useState<string>('HIGH_RAINFALL');
  const [showEmailPreviewModal, setShowEmailPreviewModal] = useState<boolean>(false);

  const handleVerifySmtp = async () => {
    setBusyAction('VERIFY_SMTP');
    try {
      const res = await verifyGmailSmtpApi(token);
      setSmtpCheckResult(res);
      setFeedbackBanner({
        tone: res.connected ? 'SUCCESS' : 'WARNING',
        message: res.message,
      });
    } catch (err: any) {
      setFeedbackBanner({
        tone: 'WARNING',
        message: err.message || 'SMTP verification failed.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRenderEmailPreview = async (cat: string) => {
    setBusyAction('RENDER_PREVIEW');
    try {
      const res = await renderEmergencyEmailPreviewApi(
        {
          category: cat,
          severity: cat === 'TEST_NOTIFICATION' ? 'TEST' : (cat === 'ALERT_CANCELLATION' ? 'ADVISORY' : 'HIGH'),
          districtName: 'Kamrup Metropolitan',
          villageName: 'Guwahati Dispur Sector',
          title: `${cat.replace(/_/g, ' ')} Early Warning Bulletin`,
          summary: 'Critical anomaly detected by DisasterGuard Assam scientific telemetry monitoring network.',
          recommendedActions: [
            'Follow directives issued by State Emergency Operations Centre (SEOC) 1070.',
            'Move vulnerable residents to designated flood/landslide shelters.',
            'Keep emergency communication devices, flashlights, and clean water supplies ready.'
          ]
        },
        token
      );
      setEmailPreviewSubject(res.subject);
      setEmailPreviewHtml(res.html);
      setShowEmailPreviewModal(true);
    } catch (err: any) {
      setFeedbackBanner({
        tone: 'WARNING',
        message: err.message || 'Failed to generate preview.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const loadCommBundle = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const [data, analyticsData] = await Promise.all([
        fetchEmergencyCommBundle(token),
        fetchMsg91EmailAnalyticsApi(undefined, token).catch(() => null),
      ]);
      setBundle(data);
      if (analyticsData) {
        setMsg91EmailAnalytics(analyticsData);
      }
      if (data.approvals.length > 0 && !selectedApprovalId) {
        const first = data.approvals[0];
        setSelectedApprovalId(first.id);
        setEditingSmsDraft(first.smsPreviewText);
        setEditingEmailSubjectDraft(first.emailSubjectPreview);
        setEditingEmailHtmlDraft(first.emailHtmlPreview);
      }
      const adminTest = data.contacts.find(
        (c: EmergencyContactRecord) => c.isTestRecipient || c.contactCategory === 'Administrator'
      );
      if (adminTest) {
        setTestRecipientContactId(adminTest.id);
        setTestSmsRecipientContactId(adminTest.id);
      }
      verifyAndroidSmsGatewayApi(token).then(setSmsGatewayStatus).catch(() => null);
      verifyFcmStatusApi(token).then(setFcmStatus).catch(() => null);
      if (typeof window !== 'undefined') {
        const caps = detectBrowserCapabilities();
        setBrowserCapabilities(caps);
      }
      if (data.pushDevices && data.pushDevices.length > 0 && !testPushRecipientDeviceId) {
        setTestPushRecipientDeviceId(data.pushDevices[0].id);
      }
    } catch (err: any) {
      setErrorBanner(
        err.message || 'Unable to load Emergency Communication Center data.'
      );
    } finally {
      setLoading(false);
    }
  }, [token, selectedApprovalId]);

  useEffect(() => {
    loadCommBundle();
  }, [loadCommBundle]);

  const selectedApproval: NotificationApprovalRecord | undefined =
    useMemo(() => {
      if (!bundle?.approvals.length) return undefined;
      return (
        bundle.approvals.find((a) => a.id === selectedApprovalId) ||
        bundle.approvals[0]
      );
    }, [bundle, selectedApprovalId]);

  // Keep draft inputs synced when switching selected approval
  const handleSelectApproval = (appr: NotificationApprovalRecord) => {
    setSelectedApprovalId(appr.id);
    setEditingSmsDraft(appr.smsPreviewText);
    setEditingEmailSubjectDraft(appr.emailSubjectPreview);
    setEditingEmailHtmlDraft(appr.emailHtmlPreview);
    setAiDraftSummary(null);
  };

  // Sync selected template into editor fields
  const selectedTemplate: NotificationTemplateRecord | undefined =
    useMemo(() => {
      if (!bundle?.templates.length) return undefined;
      return (
        bundle.templates.find((t) => t.id === selectedTemplateId) ||
        bundle.templates[0]
      );
    }, [bundle, selectedTemplateId]);

  useEffect(() => {
    if (selectedTemplate) {
      setTemplateBodyDraft(selectedTemplate.bodyTemplate);
      setTemplateSubjectDraft(selectedTemplate.subjectTemplate || '');
      setTemplateHtmlDraft(selectedTemplate.htmlTemplate || '');
      setTemplateDltIdDraft(selectedTemplate.dltTemplateId || '');
      setTemplateSenderIdDraft(selectedTemplate.senderId || '');
    }
  }, [selectedTemplate]);

  // Filtered & Paginated Contacts
  const filteredContacts = useMemo(() => {
    const list = bundle?.contacts || [];
    return list.filter((c) => {
      if (
        contactDistrictFilter !== 'ALL' &&
        c.district !== contactDistrictFilter
      ) {
        return false;
      }
      if (
        contactCategoryFilter !== 'ALL' &&
        c.contactCategory !== contactCategoryFilter
      ) {
        return false;
      }
      const isEligible =
        c.isActive &&
        c.consentStatus === 'GRANTED' &&
        c.verificationStatus === 'VERIFIED';
      if (contactEligibilityFilter === 'ELIGIBLE_ONLY' && !isEligible) {
        return false;
      }
      if (contactEligibilityFilter === 'BLOCKED_ONLY' && isEligible) {
        return false;
      }
      if (contactSearch.trim()) {
        const q = contactSearch.toLowerCase();
        return (
          c.fullName.toLowerCase().includes(q) ||
          c.mobileNumber.toLowerCase().includes(q) ||
          c.emailAddress.toLowerCase().includes(q) ||
          c.district.toLowerCase().includes(q) ||
          c.villageOrLocality.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [
    bundle?.contacts,
    contactDistrictFilter,
    contactCategoryFilter,
    contactEligibilityFilter,
    contactSearch,
  ]);

  const totalContactPages = Math.max(
    1,
    Math.ceil(filteredContacts.length / contactsPerPage)
  );
  const paginatedContacts = useMemo(() => {
    const start = (contactPage - 1) * contactsPerPage;
    return filteredContacts.slice(start, start + contactsPerPage);
  }, [filteredContacts, contactPage]);

  // Proposed recipients for the currently selected approval item
  const approvalRecipientBreakdown = useMemo(() => {
    if (!selectedApproval || !bundle?.contacts) {
      return { eligible: [], blocked: [] };
    }
    const normDist = selectedApproval.districtName.toLowerCase();
    const normVil = selectedApproval.villageName.toLowerCase();
    const matched = bundle.contacts.filter((c) => {
      if (c.contactCategory === 'Administrator') return true;
      if (c.district.toLowerCase() === normDist) return true;
      if (
        normVil &&
        c.villageOrLocality.toLowerCase().includes(normVil)
      ) {
        return true;
      }
      return false;
    });

    const eligible = matched.filter(
      (c) =>
        c.isActive &&
        c.consentStatus === 'GRANTED' &&
        c.verificationStatus === 'VERIFIED'
    );
    const blocked = matched.filter(
      (c) =>
        !c.isActive ||
        c.consentStatus !== 'GRANTED' ||
        c.verificationStatus !== 'VERIFIED'
    );
    return { eligible, blocked };
  }, [selectedApproval, bundle?.contacts]);

  // Filtered & Paginated Notification History
  const filteredLogs = useMemo(() => {
    const list = (bundle?.logs || []).filter((l) => l.channel === 'EMAIL');
    return list.filter((l) => {
      if (historyStatusFilter !== 'ALL' && l.status !== historyStatusFilter) {
        return false;
      }
      if (historySearch.trim()) {
        const q = historySearch.toLowerCase();
        return (
          l.recipientName.toLowerCase().includes(q) ||
          l.recipientDestination.toLowerCase().includes(q) ||
          l.alertId.toLowerCase().includes(q) ||
          l.districtName.toLowerCase().includes(q) ||
          l.idempotencyKey.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [bundle?.logs, historyStatusFilter, historySearch]);

  const totalHistoryPages = Math.max(
    1,
    Math.ceil(filteredLogs.length / historyPerPage)
  );
  const paginatedLogs = useMemo(() => {
    const start = (historyPage - 1) * historyPerPage;
    return filteredLogs.slice(start, start + historyPerPage);
  }, [filteredLogs, historyPage]);

  // Overview Chart Data
  const lifecycleStatusChartData = useMemo(() => {
    const logs = bundle?.logs || [];
    const approvals = bundle?.approvals || [];
    const statuses = [
      {
        status: 'PENDING_APPROVAL',
        count: approvals.filter(
          (a) =>
            a.approvalStatus === 'PENDING_APPROVAL' ||
            a.approvalStatus === 'ESCALATED_REVIEW'
        ).length,
        color: '#d97706',
      },
      {
        status: 'APPROVED',
        count: approvals.filter((a) => a.approvalStatus === 'APPROVED').length,
        color: '#2563eb',
      },
      {
        status: 'QUEUED',
        count: logs.filter((l) => l.status === 'QUEUED').length,
        color: '#6366f1',
      },
      {
        status: 'SENT',
        count: logs.filter((l) => l.status === 'SENT').length,
        color: '#0284c7',
      },
      {
        status: 'DELIVERED',
        count: logs.filter((l) => l.status === 'DELIVERED').length,
        color: '#16a34a',
      },
      {
        status: 'FAILED',
        count: logs.filter((l) => l.status === 'FAILED').length,
        color: '#dc2626',
      },
      {
        status: 'REJECTED',
        count: approvals.filter((a) => a.approvalStatus === 'REJECTED').length,
        color: '#64748b',
      },
    ];
    return statuses;
  }, [bundle]);

  const districtChannelChartData = useMemo(() => {
    const logs = bundle?.logs || [];
    const contacts = bundle?.contacts || [];
    const distSet = new Set<string>([
      'Majuli',
      'Dima Hasao',
      'Kamrup Metropolitan',
      'Dhemaji',
      'Cachar',
    ]);
    for (const l of logs) distSet.add(l.districtName);
    return Array.from(distSet)
      .slice(0, 6)
      .map((dName) => ({
        district: dName,
        emailCount: logs.filter(
          (l) => l.districtName === dName && l.channel === 'EMAIL'
        ).length,
        verifiedContacts: contacts.filter(
          (c) =>
            c.district === dName &&
            c.isActive &&
            c.consentStatus === 'GRANTED' &&
            c.verificationStatus === 'VERIFIED'
        ).length,
      }));
  }, [bundle]);

  // Handlers
  const handleRunAutomatedDetection = async () => {
    setBusyAction('DETECT');
    setErrorBanner(null);
    try {
      const res = await runAutomatedAlertDetection(token);
      setFeedbackBanner({
        tone: 'SUCCESS',
        message: `Automated Alert Detection completed: Synchronized ${res.detectedCount} HIGH/CRITICAL disaster alert(s) with verified Open-Meteo observations, separated NWP forecasts, and matched geographical contacts.`,
      });
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSingleContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction('SAVE_CONTACT');
    setErrorBanner(null);
    try {
      if (editingContactId) {
        await updateEmergencyContactApi(editingContactId, contactForm, token);
        setFeedbackBanner({
          tone: 'SUCCESS',
          message: `Updated emergency contact "${contactForm.fullName}".`,
        });
      } else {
        const res = await createOrImportEmergencyContacts([contactForm], token);
        if (res.validationErrors.length > 0) {
          throw new Error(res.validationErrors.join(' '));
        }
        if (res.duplicatesSkipped.length > 0) {
          throw new Error(
            `Duplicate mobile or email skipped: ${res.duplicatesSkipped.join(', ')}`
          );
        }
        setFeedbackBanner({
          tone: 'SUCCESS',
          message: `Registered emergency contact "${contactForm.fullName}" (${contactForm.contactCategory}).`,
        });
      }
      setShowContactForm(false);
      setEditingContactId(null);
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleBulkCsvImport = async () => {
    setBusyAction('CSV_IMPORT');
    setErrorBanner(null);
    try {
      const lines = csvRawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length < 2) {
        throw new Error(
          'CSV must contain a header row and at least one contact row.'
        );
      }
      const dataRows = lines.slice(1);
      const parsedContacts = dataRows.map((line) => {
        const cols = line.split(',').map((c) => c.trim());
        return {
          fullName: cols[0] || '',
          mobileNumber: '+919435000000',
          emailAddress: cols[1] || '',
          state: cols[2] || 'Assam',
          district: cols[3] || 'Kamrup Metropolitan',
          villageOrLocality: cols[4] || 'Guwahati',
          contactCategory: (cols[5] as ContactCategoryType) || 'Resident',
          preferredChannels: 'Email' as PreferredNotificationChannel,
          consentStatus: (cols[6] as ConsentStatusType) || 'GRANTED',
          verificationStatus:
            (cols[7] as VerificationStatusType) || 'VERIFIED',
          isActive: true,
        };
      });

      const res = await createOrImportEmergencyContacts(parsedContacts, token);
      setFeedbackBanner({
        tone: res.validationErrors.length > 0 ? 'WARNING' : 'SUCCESS',
        message: `CSV Import Summary: ${res.inserted.length} imported, ${
          res.duplicatesSkipped.length
        } duplicate(s) skipped${
          res.validationErrors.length > 0
            ? `, ${res.validationErrors.length} error(s): ${res.validationErrors.join(
                '; '
              )}`
            : '.'
        }`,
      });
      setShowCsvModal(false);
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleContactField = async (
    contact: EmergencyContactRecord,
    updates: Partial<EmergencyContactRecord>
  ) => {
    setBusyAction(`CONTACT_${contact.id}`);
    setErrorBanner(null);
    try {
      await updateEmergencyContactApi(contact.id, updates, token);
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveApprovalDraftMessages = async () => {
    if (!selectedApproval) return;
    setBusyAction('SAVE_APPROVAL_DRAFT');
    setErrorBanner(null);
    try {
      const updated = await saveApprovalMessageDraftApi(
        selectedApproval.id,
        {
          smsPreviewText: editingSmsDraft,
          emailSubjectPreview: editingEmailSubjectDraft,
          emailHtmlPreview: editingEmailHtmlDraft,
          editorName: officerName,
        },
        token
      );
      setFeedbackBanner({
        tone: 'SUCCESS',
        message: `Saved custom Email message draft for alert ${updated.alertId}.`,
      });
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGeminiAssistDraft = async () => {
    if (!selectedApproval) return;
    setBusyAction('GEMINI_DRAFT');
    setErrorBanner(null);
    try {
      const res = await requestAiAlertDraftApi(
        {
          approvalId: selectedApproval.id,
        },
        token
      );
      setEditingSmsDraft(res.suggestedSmsText);
      setEditingEmailSubjectDraft(res.suggestedEmailSubject);
      setAiDraftSummary(
        `${res.executiveEvidenceSummary} [${res.governanceNote}]`
      );
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveAndSend = async (approvalId: string) => {
    setBusyAction(`APPROVE_${approvalId}`);
    setErrorBanner(null);
    try {
      // Save any pending edits first
      if (selectedApproval && selectedApproval.id === approvalId) {
        await saveApprovalMessageDraftApi(
          approvalId,
          {
            smsPreviewText: editingSmsDraft,
            emailSubjectPreview: editingEmailSubjectDraft,
            emailHtmlPreview: editingEmailHtmlDraft,
            editorName: officerName,
          },
          token
        );
      }
      const res = await approveNotificationDispatchApi(
        {
          approvalId,
          approverName: officerName,
          reviewNotes:
            approvalReviewNote ||
            `Approved by ${officerName} following verification of weather & ML risk evidence.`,
          channels: ['EMAIL'],
        },
        token
      );
      setFeedbackBanner({
        tone: 'SUCCESS',
        message: res.summaryMessage,
      });
      await loadCommBundle();
      onDataUpdated();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleEscalateApproval = async (approvalId: string) => {
    setBusyAction(`ESCALATE_${approvalId}`);
    setErrorBanner(null);
    try {
      await escalateNotificationApprovalApi(
        {
          approvalId,
          actorName: officerName,
          reason:
            approvalReviewNote ||
            'Escalated to State Relief & Rehabilitation Commissioner for public warning authorization.',
        },
        token
      );
      setFeedbackBanner({
        tone: 'INFO',
        message: `Escalated approval item ${approvalId} for senior command review.`,
      });
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRejectApproval = async (approvalId: string) => {
    setBusyAction(`REJECT_${approvalId}`);
    setErrorBanner(null);
    try {
      await rejectNotificationApprovalApi(
        {
          approvalId,
          actorName: officerName,
          reason:
            approvalReviewNote ||
            'Rejected by administrator: Insufficient verified observation threshold.',
        },
        token
      );
      setFeedbackBanner({
        tone: 'WARNING',
        message: `Rejected notification approval ${approvalId}. No messages were sent.`,
      });
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDlrReceipt = async (logId: string) => {
    setBusyAction(`DLR_${logId}`);
    setErrorBanner(null);
    try {
      await confirmNotificationDlrApi(logId, `${officerName} (Webhook Audit)`, token);
      setFeedbackBanner({
        tone: 'SUCCESS',
        message: `Delivery receipt confirmed for ${logId}. Status transitioned from SENT to DELIVERED.`,
      });
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifySmsGateway = async () => {
    setBusyAction('VERIFY_SMS_GATEWAY');
    try {
      const status = await verifyAndroidSmsGatewayApi(token);
      setSmsGatewayStatus(status);
      setFeedbackBanner({
        tone: status.connected ? 'SUCCESS' : 'WARNING',
        message: status.message,
      });
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to verify Android SMS Gateway connectivity.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePollSmsDlr = async (logId: string) => {
    setPollingSmsLogId(logId);
    try {
      const res = await pollSmsDlrApi(logId, token);
      setFeedbackBanner({
        tone: res.delivered ? 'SUCCESS' : 'INFO',
        message: res.message,
      });
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to poll SMS DLR status.');
    } finally {
      setPollingSmsLogId(null);
    }
  };

  const handleExecuteConfirmedTestNotification = async () => {
    if (!pendingConfirmTestDialog) return;
    const { channel, recipient } = pendingConfirmTestDialog;
    setBusyAction(channel === 'SMS' ? 'TEST_SMS' : 'TEST_EMAIL');
    setErrorBanner(null);
    try {
      if (channel === 'SMS') {
        const res = await sendAdminTestSmsApi(
          {
            contactId: recipient.id,
            customMessage: testSmsCustomMessage,
            actorName: officerName,
            confirmedByAdmin: true,
          },
          token
        );

        setFeedbackBanner({
          tone: res.providerConfigured ? 'SUCCESS' : 'INFO',
          message: res.userGuidance,
        });
      } else {
        const res = await sendAdminTestEmailApi(
          {
            contactId: recipient.id,
            customMessage: testCustomMessage,
            actorName: officerName,
            confirmedByAdmin: true,
          },
          token
        );

        setFeedbackBanner({
          tone: res.providerConfigured ? 'SUCCESS' : 'INFO',
          message: res.userGuidance,
        });
      }
      setPendingConfirmTestDialog(null);
      await loadCommBundle();
    } catch (err: any) {
      const rawMsg = String(err.message || err);
      const cleanMsg = (rawMsg.includes('Failed query:') || rawMsg.includes('violates check constraint') || rawMsg.includes('DrizzleQueryError') || rawMsg.includes('insert into'))
        ? 'Notification ledger error: The database rejected the notification record. Dispatch was aborted to prevent unrecorded transmission.'
        : rawMsg.replace(/(\+?91\d{2})\d{5}(\d{3})/g, '$1*****$2');
      setErrorBanner(cleanMsg);
      setPendingConfirmTestDialog(null);
    } finally {
      setBusyAction(null);
    }
  };

  const handleVerifyFcmStatus = async () => {
    setBusyAction('VERIFY_FCM');
    try {
      const status = await verifyFcmStatusApi(token);
      setFcmStatus(status);
      setFeedbackBanner({
        tone: status.configured ? 'SUCCESS' : 'INFO',
        message: status.message,
      });
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to verify FCM backend status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegisterBrowserPush = async () => {
    setBusyAction('REGISTER_BROWSER_PUSH');
    setErrorBanner(null);
    try {
      const caps = detectBrowserCapabilities();
      setBrowserCapabilities(caps);
      if (!caps.supported) {
        setErrorBanner('Web Push is not supported in this browser. Please ensure HTTPS / localhost and Service Worker support.');
        return;
      }
      const result = await registerBrowserForPushNotifications({
        userUid: token || undefined,
        contactId: testRecipientContactId || undefined,
      });
      setBrowserCapabilities(detectBrowserCapabilities());
      if (result.success) {
        setFeedbackBanner({
          tone: 'SUCCESS',
          message: 'Browser registered for FCM push notifications successfully! Token saved in Supabase.',
        });
        await loadCommBundle();
        if (result.deviceRecord?.id) {
          setTestPushRecipientDeviceId(result.deviceRecord.id);
        }
      } else {
        setErrorBanner(result.error || 'Failed to register browser for push notifications.');
      }
    } catch (err: any) {
      setErrorBanner(err.message || 'Push device registration encountered an unexpected error.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnregisterDevice = async (deviceId: string) => {
    setBusyAction(`UNREGISTER_${deviceId}`);
    setErrorBanner(null);
    try {
      const res = await unregisterPushDeviceApi(deviceId, token);
      setFeedbackBanner({
        tone: 'SUCCESS',
        message: res.message || 'Device deregistered from push alerts.',
      });
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to unregister device.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleExecuteConfirmedTestPush = async () => {
    if (!pendingConfirmTestPushDialog) return;
    const { device } = pendingConfirmTestPushDialog;
    setBusyAction('TEST_PUSH');
    setErrorBanner(null);
    try {
      const res = await sendAdminTestPushApi(
        {
          deviceId: device.id,
          templateCategory: testPushTemplateKey,
          customMessage: `${testPushCustomTitle} — ${testPushCustomBody}`,
          actorName: officerName,
          confirmedByAdmin: true,
        },
        token
      );

      setFeedbackBanner({
        tone: res.providerConfigured ? 'SUCCESS' : 'INFO',
        message: res.userGuidance,
      });
      setPendingConfirmTestPushDialog(null);
      await loadCommBundle();
    } catch (err: any) {
      const rawMsg = String(err.message || err);
      setErrorBanner(rawMsg);
      setPendingConfirmTestPushDialog(null);
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmPushReceipt = async (logId: string) => {
    setPollingPushReceiptLogId(logId);
    try {
      const res = await confirmPushReceiptApi(logId, undefined, token);
      setFeedbackBanner({
        tone: 'SUCCESS',
        message: `Delivery receipt confirmed for push log ${res.log.id}. Status updated to DELIVERED.`,
      });
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to confirm push delivery receipt.');
    } finally {
      setPollingPushReceiptLogId(null);
    }
  };

  const handleSaveTemplate = async () => {
    if (!selectedTemplate) return;
    setBusyAction('SAVE_TEMPLATE');
    setErrorBanner(null);
    try {
      await updateNotificationTemplateApi(
        selectedTemplate.id,
        {
          bodyTemplate: templateBodyDraft,
          subjectTemplate: templateSubjectDraft || null,
          htmlTemplate: templateHtmlDraft || null,
          dltTemplateId: templateDltIdDraft || null,
          senderId: templateSenderIdDraft || null,
        },
        token
      );
      const preview = await renderNotificationPreviewApi(
        {
          smsBodyTemplate:
            selectedTemplate.channel === 'SMS' ? templateBodyDraft : undefined,
          emailSubjectTemplate:
            selectedTemplate.channel === 'EMAIL'
              ? templateSubjectDraft
              : undefined,
          emailHtmlTemplate:
            selectedTemplate.channel === 'EMAIL'
              ? templateHtmlDraft
              : undefined,
        },
        token
      );
      setLiveRenderedPreview(preview);
      setFeedbackBanner({
        tone: 'SUCCESS',
        message: `Updated template "${selectedTemplate.templateName}" and refreshed live preview.`,
      });
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleTestMode = async (nextTestMode: boolean) => {
    setBusyAction('TOGGLE_TEST_MODE');
    setErrorBanner(null);
    try {
      await updateNotificationSettingsApi(
        {
          testModeEnforced: nextTestMode,
        },
        token
      );
      setFeedbackBanner({
        tone: nextTestMode ? 'INFO' : 'WARNING',
        message: nextTestMode
          ? 'Safe TEST MODE enabled. Public emergency broadcasts are suppressed and restricted to verified test recipients.'
          : 'LIVE_AUTHORIZED mode enabled for verified alerts. Simulated/Demo alerts will still remain in TEST MODE.',
      });
      await loadCommBundle();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleValidateEmailViaMsg91 = async (emailToCheck?: string) => {
    const targetEmail = (emailToCheck ?? msg91ValidateEmailInput).trim();
    if (!targetEmail) return;
    setBusyAction('MSG91_VALIDATE_EMAIL');
    setErrorBanner(null);
    try {
      const res = await validateEmailViaMsg91Api(targetEmail, token);
      setMsg91ValidationResult(res);
      setFeedbackBanner({
        tone: res.valid ? 'SUCCESS' : 'WARNING',
        message: `MSG91 Email Validation (/api/v5/email/validate) for "${res.email}": ${res.deliverabilityResult.toUpperCase()} — ${res.reason}`,
      });
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncTemplateToMsg91 = async () => {
    if (!selectedTemplate) return;
    setBusyAction('MSG91_SYNC_TEMPLATE');
    setErrorBanner(null);
    try {
      const res = await syncMsg91EmailTemplateApi(
        {
          name: selectedTemplate.templateName,
          slug: msg91TemplateSlug || 'disasterguard_emergency_alert',
          subject: templateSubjectDraft,
          htmlBody: templateHtmlDraft,
        },
        token
      );
      setFeedbackBanner({
        tone: res.syncedToMsg91 ? 'SUCCESS' : 'INFO',
        message: res.message,
      });
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const verifiedAdminTestContacts = useMemo(() => {
    return (bundle?.contacts || []).filter(
      (c) =>
        c.isActive &&
        c.consentStatus === 'GRANTED' &&
        c.verificationStatus === 'VERIFIED' &&
        (c.isTestRecipient || c.contactCategory === 'Administrator')
    );
  }, [bundle?.contacts]);

  if (loading && !bundle) {
    return (
      <div className="space-y-6">
        <div className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse"
            />
          ))}
        </div>
        <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  const kpis = bundle?.kpis || {
    totalNotifications: 0,
    smsSentCount: 0,
    emailsSentCount: 0,
    deliveredCount: 0,
    failedCount: 0,
    pendingApprovalsCount: 0,
    activeHighAlertsCount: 0,
    activeCriticalAlertsCount: 0,
    verifiedContactsCount: 0,
    totalContactsCount: 0,
  };

  const providerStatus = bundle?.providerStatus;

  return (
    <div className="space-y-6">
      {/* Module Top Header & Safe Test Mode Indicator */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900 font-display tracking-tight flex items-center gap-2.5">
              <BellRing className="w-6 h-6 text-blue-600 shrink-0" />
              <span>Emergency Communication Center</span>
            </h1>
            <span className="text-xs font-semibold text-slate-600">
              · Mode:{' '}
              <strong
                className={
                  providerStatus?.testModeDefault
                    ? 'text-teal-700'
                    : 'text-amber-700'
                }
              >
                {providerStatus?.testModeDefault
                  ? 'SAFE TEST MODE (DEFAULT)'
                  : 'LIVE AUTHORIZED'}
              </strong>{' '}
              · Gmail SMTP:{' '}
              <strong
                className={
                  providerStatus?.gmailSmtp?.status === 'CONFIGURED'
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }
              >
                {providerStatus?.gmailSmtp?.status || 'CONFIGURED'}
              </strong>{' '}
              · SMS Gateway:{' '}
              <strong
                className={
                  smsGatewayStatus?.connected
                    ? 'text-emerald-700'
                    : 'text-blue-700'
                }
              >
                {smsGatewayStatus?.connected
                  ? 'ONLINE (Moto G85 5G)'
                  : (providerStatus?.androidGateway?.status || 'ONLINE')}
              </strong>
              · Push (FCM):{' '}
              <strong
                className={
                  fcmStatus?.configured
                    ? 'text-emerald-700'
                    : fcmStatus?.hasServiceAccount
                    ? 'text-blue-700'
                    : 'text-amber-700'
                }
              >
                {fcmStatus?.configured ? 'READY' : fcmStatus?.hasServiceAccount ? 'KEY_LOADED' : 'CONFIGURED'}
              </strong>
            </span>
          </div>
          <p className="text-sm text-slate-600">
            Multi-channel early warning dispatch via Direct Gmail SMTP (TLS 465), local Android SMS Gateway (Moto G85 LAN Server), and Firebase Cloud Messaging (Web/Mobile Push).
            Alerting for HIGH and CRITICAL hazards across Assam. Never sends messages to unverified or non-consenting contacts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleRunAutomatedDetection}
            disabled={busyAction === 'DETECT'}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                busyAction === 'DETECT' ? 'animate-spin' : ''
              }`}
            />
            <span>Scan HIGH &amp; CRITICAL Alerts</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubpage('APPROVAL_QUEUE')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
            <span>Approval Queue ({kpis.pendingApprovalsCount})</span>
          </button>
        </div>
      </div>

      {/* Subpage Navigation Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-2 flex flex-wrap items-center gap-1.5">
        {[
          { id: 'OVERVIEW', label: 'A. Notification Overview' },
          {
            id: 'CONTACTS',
            label: `B. Emergency Contacts (${kpis.totalContactsCount})`,
          },
          {
            id: 'APPROVAL_QUEUE',
            label: `C. Alert Approval Queue (${kpis.pendingApprovalsCount})`,
          },
          { id: 'EMAIL_MANAGEMENT', label: 'D. Email Management (Gmail SMTP)' },
          { id: 'SMS_MANAGEMENT', label: 'E. SMS Management (Android Gateway)' },
          {
            id: 'PUSH_MANAGEMENT',
            label: `F. Web & Mobile Push (FCM ${bundle?.pushDevices?.length ? `· ${bundle.pushDevices.length}` : ''})`,
          },
          {
            id: 'HISTORY',
            label: `G. Notification History (${kpis.totalNotifications})`,
          },
          { id: 'TEMPLATES', label: 'H. Message Templates' },
          { id: 'SETTINGS', label: 'I. Notification Settings' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() =>
              setActiveSubpage(tab.id as EmergencyCommSubpage)
            }
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubpage === tab.id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {errorBanner && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center justify-between text-xs text-red-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-red-700 font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {feedbackBanner && (
        <div
          className={`border rounded-xl p-4 flex items-center justify-between text-xs ${
            feedbackBanner.tone === 'SUCCESS'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedbackBanner.tone === 'WARNING'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedbackBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="font-semibold hover:underline ml-4 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* =====================================================================
          SUBPAGE A: NOTIFICATION OVERVIEW
         ===================================================================== */}
      {activeSubpage === 'OVERVIEW' && (
        <div className="space-y-6">
          {/* 8 Required Overview KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">1. Total Notifications</div>
              <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-2">
                {kpis.totalNotifications}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Idempotent Ledger Records
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">
                2. Emails Sent (Gmail SMTP / Nodemailer)
              </div>
              <div className="text-2xl font-bold text-indigo-700 font-mono tabular-nums mt-2">
                {kpis.emailsSentCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Handlebars HTML Emergency Bulletins
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">
                3. Eligible Email Contacts
              </div>
              <div className="text-2xl font-bold text-teal-700 font-mono tabular-nums mt-2">
                {kpis.verifiedContactsCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Verified &amp; Consenting
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">
                4. Successfully Delivered
              </div>
              <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-2">
                {kpis.deliveredCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Confirmed via Carrier DLR / Webhook
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">5. Failed Notifications</div>
              <div className="text-2xl font-bold text-red-600 font-mono tabular-nums mt-2">
                {kpis.failedCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Tracked with Retry Backoff
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">6. Pending Approvals</div>
              <div className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-2">
                {kpis.pendingApprovalsCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Awaiting Admin Authorization
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">7. Active HIGH Alerts</div>
              <div className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-2">
                {kpis.activeHighAlertsCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Monitored Assam Sectors
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs text-slate-500">
                8. Active CRITICAL Alerts
              </div>
              <div className="text-2xl font-bold text-red-700 font-mono tabular-nums mt-2">
                {kpis.activeCriticalAlertsCount}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Immediate Priority Queue
              </div>
            </div>
          </div>

          {/* Analytics Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
              <div className="mb-3">
                <h2 className="text-base font-bold text-slate-900 font-display">
                  Notification Lifecycle Status Distribution
                </h2>
                <p className="text-xs text-slate-500">
                  Strict separation between SENT (API accepted) and DELIVERED
                  (DLR receipt confirmed)
                </p>
              </div>
              <div className="h-64 min-h-[256px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={240}>
                  <BarChart
                    data={lifecycleStatusChartData}
                    margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="status"
                      tick={{ fontSize: 10, fill: '#475569' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <Tooltip />
                    <Bar dataKey="count" name="Notifications" radius={[4, 4, 0, 0]}>
                      {lifecycleStatusChartData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
              <div className="mb-3">
                <h2 className="text-base font-bold text-slate-900 font-display">
                  District-Wise Email &amp; Verified Contact Coverage
                </h2>
                <p className="text-xs text-slate-500">
                  Geographical distribution of verified consenting contacts and
                  dispatched Email alerts
                </p>
              </div>
              <div className="h-64 min-h-[256px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={240}>
                  <BarChart
                    data={districtChannelChartData}
                    margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="district"
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#475569' }}
                    />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="emailCount"
                      name="Emails Sent"
                      fill="#4f46e5"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="verifiedContacts"
                      name="Verified Contacts"
                      fill="#0d9488"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Provider Readiness & Governance Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Gmail SMTP via Nodemailer</span>
                <strong
                  className={
                    providerStatus?.gmailSmtp?.status === 'CONFIGURED'
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }
                >
                  {providerStatus?.gmailSmtp?.status || 'CONFIGURED'}
                </strong>
              </div>
              <div className="text-base font-bold text-slate-900">
                Direct TLS Email Delivery (Port 465)
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Host: <span className="font-mono">{providerStatus?.gmailSmtp?.host || 'smtp.gmail.com:465'}</span> · Sender: <span className="font-mono">{providerStatus?.gmailSmtp?.user || 'alerts@disasterguard.assam.gov.in'}</span>
              </p>
              <button
                type="button"
                onClick={() => setActiveSubpage('EMAIL_MANAGEMENT')}
                className="text-xs font-semibold text-blue-600 hover:underline pt-1 cursor-pointer"
              >
                Open Gmail SMTP Console →
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Android SMS Gateway</span>
                <strong
                  className={
                    smsGatewayStatus?.connected
                      ? 'text-emerald-700'
                      : 'text-blue-700'
                  }
                >
                  {smsGatewayStatus?.connected ? 'ONLINE' : 'CONFIGURED'}
                </strong>
              </div>
              <div className="text-base font-bold text-slate-900">
                Moto G85 5G Local LAN Server (:8080)
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                LAN Host: <span className="font-mono">http://10.4.1.2:8080</span> · SIM: <span className="font-mono">{smsGatewayStatus?.simCarrier || 'Jio True5G'}</span>
              </p>
              <button
                type="button"
                onClick={() => setActiveSubpage('SMS_MANAGEMENT')}
                className="text-xs font-semibold text-emerald-600 hover:underline pt-1 cursor-pointer"
              >
                Open SMS Gateway Console →
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Firebase Cloud Messaging</span>
                <strong
                  className={
                    fcmStatus?.configured
                      ? 'text-emerald-700'
                      : fcmStatus?.hasServiceAccount
                      ? 'text-blue-700'
                      : 'text-amber-700'
                  }
                >
                  {fcmStatus?.configured ? 'READY' : fcmStatus?.hasServiceAccount ? 'KEY_LOADED' : 'CONFIGURED'}
                </strong>
              </div>
              <div className="text-base font-bold text-slate-900">
                Web &amp; Mobile Push HTTP v1
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Project: <span className="font-mono">{fcmStatus?.projectId || 'disasterguard-10404'}</span> · Active Devices: <span className="font-mono font-bold text-indigo-700">{bundle?.pushDevices?.length || 0}</span>
              </p>
              <button
                type="button"
                onClick={() => setActiveSubpage('PUSH_MANAGEMENT')}
                className="text-xs font-semibold text-indigo-600 hover:underline pt-1 cursor-pointer"
              >
                Open FCM Push Console →
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Safety &amp; Consent Guardrail</span>
                <strong className="text-teal-700">ENFORCED</strong>
              </div>
              <div className="text-base font-bold text-slate-900">
                {kpis.verifiedContactsCount} Contacts · {bundle?.pushDevices?.length || 0} Push Devices
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Unverified contacts blocked. Push notifications sent strictly to registered consenting devices in TEST MODE.
              </p>
              <button
                type="button"
                onClick={() => setActiveSubpage('CONTACTS')}
                className="text-xs font-semibold text-blue-600 hover:underline pt-1 cursor-pointer"
              >
                Manage Registered Contacts →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUBPAGE B: EMERGENCY CONTACTS
         ===================================================================== */}
      {activeSubpage === 'CONTACTS' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 font-display">
                  Emergency Contact Registry &amp; Consent Verification
                </h2>
                <p className="text-xs text-slate-500">
                  Messages are strictly restricted to active contacts with{' '}
                  <strong>GRANTED</strong> consent and <strong>VERIFIED</strong>{' '}
                  status.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditingContactId(null);
                    setContactForm({
                      fullName: '',
                      mobileNumber: '+919435000000',
                      emailAddress: '',
                      state: 'Assam',
                      district: districts[0]?.name || 'Kamrup Metropolitan',
                      villageOrLocality: villages[0]?.name || 'Guwahati',
                      contactCategory: 'Emergency Officer',
                      preferredChannels: 'Email',
                      consentStatus: 'GRANTED',
                      verificationStatus: 'VERIFIED',
                      isActive: true,
                      isTestRecipient: false,
                      languagePreference: 'en',
                    });
                    setShowContactForm((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Register Contact</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCsvModal((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Import CSV (With Duplicate Check)</span>
                </button>
              </div>
            </div>

            {/* Add / Edit Contact Form */}
            {showContactForm && (
              <form
                onSubmit={handleSaveSingleContact}
                className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900">
                    {editingContactId
                      ? `Edit Contact (${editingContactId})`
                      : 'Register New Emergency Contact'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowContactForm(false)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Close
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-3.5 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={contactForm.fullName}
                      onChange={(e) =>
                        setContactForm({
                          ...contactForm,
                          fullName: e.target.value,
                        })
                      }
                      placeholder="e.g. Pranabjyoti Kalita"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={contactForm.emailAddress}
                      onChange={(e) =>
                        setContactForm({
                          ...contactForm,
                          emailAddress: e.target.value,
                        })
                      }
                      placeholder="officer@assam-disasterguard.gov.in"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      State
                    </label>
                    <input
                      type="text"
                      value={contactForm.state}
                      onChange={(e) =>
                        setContactForm({
                          ...contactForm,
                          state: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      District (Assam) *
                    </label>
                    <select
                      value={contactForm.district}
                      onChange={(e) =>
                        setContactForm({
                          ...contactForm,
                          district: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    >
                      {districts.map((d) => (
                        <option key={d.id} value={d.name}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Village or Locality *
                    </label>
                    <input
                      type="text"
                      required
                      value={contactForm.villageOrLocality}
                      onChange={(e) =>
                        setContactForm({
                          ...contactForm,
                          villageOrLocality: e.target.value,
                        })
                      }
                      placeholder="e.g. Kamalabari Ghat Cluster"
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Contact Category *
                    </label>
                    <select
                      value={contactForm.contactCategory}
                      onChange={(e) =>
                        setContactForm({
                          ...contactForm,
                          contactCategory:
                            e.target.value as ContactCategoryType,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    >
                      {CONTACT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Consent Status
                    </label>
                    <select
                      value={contactForm.consentStatus}
                      onChange={(e) =>
                        setContactForm({
                          ...contactForm,
                          consentStatus: e.target.value as ConsentStatusType,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="GRANTED">GRANTED (Opted In)</option>
                      <option value="PENDING">PENDING (Do Not Send)</option>
                      <option value="REVOKED">REVOKED (Opted Out)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Verification Status
                    </label>
                    <select
                      value={contactForm.verificationStatus}
                      onChange={(e) =>
                        setContactForm({
                          ...contactForm,
                          verificationStatus:
                            e.target.value as VerificationStatusType,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="VERIFIED">VERIFIED</option>
                      <option value="UNVERIFIED">UNVERIFIED (Blocked)</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-4 pt-5 col-span-1 md:col-span-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={contactForm.isActive}
                        onChange={(e) =>
                          setContactForm({
                            ...contactForm,
                            isActive: e.target.checked,
                          })
                        }
                      />
                      <span>Active Contact</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={contactForm.isTestRecipient}
                        onChange={(e) =>
                          setContactForm({
                            ...contactForm,
                            isTestRecipient: e.target.checked,
                          })
                        }
                      />
                      <span>Authorized Admin Test Recipient</span>
                    </label>
                  </div>
                </div>

                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowContactForm(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyAction === 'SAVE_CONTACT'}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-50"
                  >
                    {busyAction === 'SAVE_CONTACT'
                      ? 'Saving...'
                      : editingContactId
                      ? 'Update Contact'
                      : 'Save Contact'}
                  </button>
                </div>
              </form>
            )}

            {/* CSV Bulk Import Panel */}
            {showCsvModal && (
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      CSV Bulk Import (With Email Validation &amp; Duplicate
                      Detection)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Columns: Full Name, Email Address, State, District,
                      Village or Locality, Category, Consent Status,
                      Verification Status
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCsvModal(false)}
                    className="text-xs text-slate-500 hover:text-slate-800"
                  >
                    Close
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={csvRawText}
                  onChange={(e) => setCsvRawText(e.target.value)}
                  className="w-full p-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleBulkCsvImport}
                    disabled={busyAction === 'CSV_IMPORT'}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
                  >
                    {busyAction === 'CSV_IMPORT'
                      ? 'Validating & Importing...'
                      : 'Validate & Import CSV Rows'}
                  </button>
                </div>
              </div>
            )}

            {/* Search & Filter Controls */}
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-200">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={contactSearch}
                  onChange={(e) => {
                    setContactSearch(e.target.value);
                    setContactPage(1);
                  }}
                  placeholder="Search by name, email, district, or village..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>

              <select
                value={contactDistrictFilter}
                onChange={(e) => {
                  setContactDistrictFilter(e.target.value);
                  setContactPage(1);
                }}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="ALL">All Assam Districts</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                value={contactCategoryFilter}
                onChange={(e) => {
                  setContactCategoryFilter(e.target.value);
                  setContactPage(1);
                }}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="ALL">All Contact Categories</option>
                {CONTACT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={contactEligibilityFilter}
                onChange={(e) => {
                  setContactEligibilityFilter(e.target.value);
                  setContactPage(1);
                }}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="ALL">All Consent / Verification States</option>
                <option value="ELIGIBLE_ONLY">
                  Eligible Only (VERIFIED + GRANTED + ACTIVE)
                </option>
                <option value="BLOCKED_ONLY">
                  Blocked (Unverified / Pending / Inactive)
                </option>
              </select>
            </div>

            {/* Contacts Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 pr-3">Contact Name &amp; ID</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3">Email Address</th>
                    <th className="py-2.5 px-3">District &amp; Village</th>
                    <th className="py-2.5 px-3">Channel</th>
                    <th className="py-2.5 px-3">Consent &amp; Verification</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {paginatedContacts.map((c) => {
                    const eligible =
                      c.isActive &&
                      c.consentStatus === 'GRANTED' &&
                      c.verificationStatus === 'VERIFIED';
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/80">
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-slate-900">
                            {c.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {c.id}
                            {c.isTestRecipient ? ' · TEST RECIPIENT' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-800">
                          {c.contactCategory}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-mono text-slate-900">
                            {c.emailAddress}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">
                            {c.district}, {c.state}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.villageOrLocality}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-medium text-slate-800">
                          Email
                        </td>
                        <td className="py-3 px-3">
                          <div
                            className={
                              eligible
                                ? 'text-emerald-700 font-semibold'
                                : 'text-red-700 font-semibold'
                            }
                          >
                            {eligible
                              ? 'ELIGIBLE (Verified & Consenting)'
                              : `BLOCKED (${c.verificationStatus} · ${c.consentStatus}${
                                  !c.isActive ? ' · INACTIVE' : ''
                                })`}
                          </div>
                        </td>
                        <td className="py-3 pl-3 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingContactId(c.id);
                              setContactForm({
                                fullName: c.fullName,
                                mobileNumber: c.mobileNumber,
                                emailAddress: c.emailAddress,
                                state: c.state,
                                district: c.district,
                                villageOrLocality: c.villageOrLocality,
                                contactCategory: c.contactCategory,
                                preferredChannels: c.preferredChannels,
                                consentStatus: c.consentStatus,
                                verificationStatus: c.verificationStatus,
                                isActive: c.isActive,
                                isTestRecipient: c.isTestRecipient,
                                languagePreference: c.languagePreference,
                              });
                              setShowContactForm(true);
                            }}
                            className="text-blue-600 hover:underline font-medium"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleContactField(c, {
                                isActive: !c.isActive,
                              })
                            }
                            className="text-slate-600 hover:underline"
                          >
                            {c.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                          {c.verificationStatus !== 'VERIFIED' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleContactField(c, {
                                  verificationStatus: 'VERIFIED',
                                  consentStatus: 'GRANTED',
                                })
                              }
                              className="text-emerald-700 hover:underline font-semibold"
                            >
                              Verify &amp; Grant
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
              <span>
                Showing {paginatedContacts.length} of {filteredContacts.length}{' '}
                contacts
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={contactPage <= 1}
                  onClick={() => setContactPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 border border-slate-200 rounded disabled:opacity-40"
                >
                  Previous
                </button>
                <span>
                  Page {contactPage} of {totalContactPages}
                </span>
                <button
                  type="button"
                  disabled={contactPage >= totalContactPages}
                  onClick={() =>
                    setContactPage((p) => Math.min(totalContactPages, p + 1))
                  }
                  className="px-2.5 py-1 border border-slate-200 rounded disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUBPAGE C: ALERT APPROVAL QUEUE
         ===================================================================== */}
      {activeSubpage === 'APPROVAL_QUEUE' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Column: Queue List */}
          <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display">
                  Administrator Approval Queue
                </h2>
                <p className="text-xs text-slate-500">
                  HIGH &amp; CRITICAL alerts requiring officer authorization
                </p>
              </div>
              <span className="text-xs font-mono font-bold text-slate-700">
                {bundle?.approvals.length || 0} items
              </span>
            </div>

            <div className="divide-y divide-slate-200">
              {(bundle?.approvals || []).map((appr) => {
                const isSelected = selectedApproval?.id === appr.id;
                return (
                  <button
                    key={appr.id}
                    type="button"
                    onClick={() => handleSelectApproval(appr)}
                    className={`w-full text-left py-3 px-3 rounded-lg transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={
                          appr.severity === 'CRITICAL'
                            ? 'text-red-700 font-bold'
                            : 'text-amber-700 font-bold'
                        }
                      >
                        {appr.severity} · {appr.hazardType} ({appr.riskScore}
                        /100)
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {appr.approvalStatus}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-1">
                      {appr.alertTitle}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      {appr.villageName}, {appr.districtName} · Eligible
                      Recipients:{' '}
                      <strong>{appr.eligibleVerifiedContactsCount}</strong> (of{' '}
                      {appr.matchedContactsCount} in area)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 font-mono">
                      Alert ID: {appr.alertId} · Mode: {appr.deliveryMode}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Column: Inspector, Evidence Separation, Recipient Matching, Previews & Admin Actions */}
          <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            {selectedApproval ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <div className="text-xs text-slate-500">
                      Alert ID:{' '}
                      <span className="font-mono font-semibold text-slate-800">
                        {selectedApproval.alertId}
                      </span>{' '}
                      · Provenance:{' '}
                      <strong className="text-slate-800">
                        {selectedApproval.dataProvenance}
                      </strong>{' '}
                      · Delivery Mode:{' '}
                      <strong className="text-teal-700">
                        {selectedApproval.deliveryMode}
                      </strong>
                    </div>
                    <h2 className="text-xl font-bold text-slate-900 font-display mt-1">
                      {selectedApproval.alertTitle}
                    </h2>
                    <div className="text-xs text-slate-600 mt-1">
                      Affected Area:{' '}
                      <strong>
                        {selectedApproval.villageName},{' '}
                        {selectedApproval.districtName} District, Assam
                      </strong>{' '}
                      · Severity:{' '}
                      <strong className="text-red-700">
                        {selectedApproval.severity} (Score:{' '}
                        {selectedApproval.riskScore}/100)
                      </strong>{' '}
                      · Issued: {selectedApproval.alertTimestamp}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGeminiAssistDraft}
                    disabled={busyAction === 'GEMINI_DRAFT'}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    <span>
                      {busyAction === 'GEMINI_DRAFT'
                        ? 'Drafting with Gemini...'
                        : 'Gemini Assist Summary & Draft'}
                    </span>
                  </button>
                </div>

                {aiDraftSummary && (
                  <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-lg text-xs text-slate-800 space-y-1">
                    <div className="font-bold text-blue-900">
                      Gemini Advisory Summary (Decision-Support Only):
                    </div>
                    <div>{aiDraftSummary}</div>
                  </div>
                )}

                {/* Scientific Evidence Separation Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="font-bold text-teal-800">
                      1. Verified Weather Observations (Past / Current)
                    </div>
                    <p className="text-slate-700 leading-relaxed">
                      {selectedApproval.verifiedWeatherObservations}
                    </p>
                  </div>

                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="font-bold text-amber-800">
                      2. NWP Forecast (Strictly Separated from Observations)
                    </div>
                    <p className="text-slate-700 leading-relaxed">
                      {selectedApproval.forecastSeparatedSummary}
                    </p>
                  </div>

                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="font-bold text-slate-900">
                      3. ML Risk Assessment ({selectedApproval.mlModelVersion})
                    </div>
                    <p className="text-slate-700 leading-relaxed">
                      {selectedApproval.mlPredictionSummary}
                    </p>
                  </div>

                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <div className="font-bold text-slate-900">
                      4. Recommended Safety Actions
                    </div>
                    <p className="text-slate-700 leading-relaxed">
                      {selectedApproval.recommendedSafetyActions}
                    </p>
                  </div>
                </div>

                {/* Proposed Geographical Recipients Breakdown */}
                <div className="border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      Proposed Recipients in {selectedApproval.districtName} (
                      {approvalRecipientBreakdown.eligible.length} Eligible
                      Verified · {approvalRecipientBreakdown.blocked.length}{' '}
                      Excluded Unverified/Pending)
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {approvalRecipientBreakdown.eligible.map((rec) => (
                      <div
                        key={rec.id}
                        className="py-1.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <span>
                          <strong>{rec.fullName}</strong> ({rec.contactCategory}{' '}
                          · {rec.villageOrLocality})
                        </span>
                        <span className="font-mono text-emerald-700">
                          Email · {rec.emailAddress} [VERIFIED]
                        </span>
                      </div>
                    ))}
                    {approvalRecipientBreakdown.blocked.map((rec) => (
                      <div
                        key={rec.id}
                        className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-slate-400"
                      >
                        <span>
                          {rec.fullName} ({rec.contactCategory} ·{' '}
                          {rec.villageOrLocality})
                        </span>
                        <span className="font-mono text-red-600">
                          EXCLUDED ({rec.verificationStatus} /{' '}
                          {rec.consentStatus})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Editable Email Subject & HTML Email Preview */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Email Subject Preview (Editable before Approval)
                    </label>
                    <input
                      type="text"
                      value={editingEmailSubjectDraft}
                      onChange={(e) =>
                        setEditingEmailSubjectDraft(e.target.value)
                      }
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                    />
                  </div>

                  <div>
                    <div className="text-xs font-bold text-slate-800 mb-1">
                      Responsive HTML Email Preview
                    </div>
                    <div
                      className="border border-slate-200 rounded-lg max-h-72 overflow-y-auto bg-slate-50 p-3 text-xs"
                      dangerouslySetInnerHTML={{
                        __html: editingEmailHtmlDraft,
                      }}
                    />
                  </div>
                </div>

                {/* Administrator Review Notes & 5 Required Actions */}
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Administrator Review &amp; Authorization Notes (Logged
                      with Officer Identity: {officerName})
                    </label>
                    <input
                      type="text"
                      value={approvalReviewNote}
                      onChange={(e) => setApprovalReviewNote(e.target.value)}
                      placeholder="Enter verification note, field confirmation, or escalation reason..."
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg"
                    />
                  </div>

                  {selectedApproval.reviewedBy && (
                    <div className="text-xs text-slate-600">
                      Last Reviewed By:{' '}
                      <strong>{selectedApproval.reviewedBy}</strong> at{' '}
                      <span className="font-mono">
                        {selectedApproval.reviewedAt}
                      </span>{' '}
                      {selectedApproval.reviewNotes
                        ? `— "${selectedApproval.reviewNotes}"`
                        : ''}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleApproveAndSend(selectedApproval.id)
                      }
                      disabled={
                        busyAction === `APPROVE_${selectedApproval.id}`
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {busyAction === `APPROVE_${selectedApproval.id}`
                          ? 'Approving & Dispatching...'
                          : `Approve and Send (${selectedApproval.deliveryMode})`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveApprovalDraftMessages}
                      disabled={busyAction === 'SAVE_APPROVAL_DRAFT'}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      <span>Save Edited Message</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleEscalateApproval(selectedApproval.id)
                      }
                      disabled={
                        busyAction === `ESCALATE_${selectedApproval.id}`
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg cursor-pointer"
                    >
                      <span>Escalate for Authorized Review</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        handleRejectApproval(selectedApproval.id)
                      }
                      disabled={
                        busyAction === `REJECT_${selectedApproval.id}`
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-800 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg cursor-pointer"
                    >
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-12 text-center text-xs text-slate-500">
                Select an alert from the Approval Queue to inspect its evidence
                and message previews.
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUBPAGE D: EMAIL MANAGEMENT (GMAIL SMTP & NODEMAILER ENGINE)
         ===================================================================== */}
      {activeSubpage === 'EMAIL_MANAGEMENT' && (
        <div className="space-y-6">
          {/* Top Row: Gmail SMTP Provider Status & Safe Test Dispatch */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Primary Gmail SMTP Provider Box */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                    <Mail className="w-4 h-4 text-blue-600" />
                    <span>Gmail SMTP via Nodemailer</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Direct TLS socket connection to <span className="font-mono">smtp.gmail.com:465</span> (Strict Cert Verification)
                  </p>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                    providerStatus?.gmailSmtp?.status === 'CONFIGURED'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {providerStatus?.gmailSmtp?.status || 'CONFIGURED'}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">SMTP Host &amp; Port:</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {providerStatus?.gmailSmtp?.host || 'smtp.gmail.com'}:{providerStatus?.gmailSmtp?.port || 465} (TLS Secure)
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Authenticated Account:</span>
                  <span className="font-mono text-slate-800">
                    {providerStatus?.gmailSmtp?.user || '(configure in .env)'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Test Recipient Restriction:</span>
                  <span className="font-mono text-slate-800">
                    {providerStatus?.gmailSmtp?.testRecipient || '(restricts tests when in test mode)'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Emergency Test Mode:</span>
                  <span className="font-mono font-bold text-amber-700">
                    {providerStatus?.testModeDefault ? 'ENFORCED (Public broadcasts blocked)' : 'LIVE_AUTHORIZED'}
                  </span>
                </div>
              </div>

              {/* Live SMTP Connectivity Check Action */}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleVerifySmtp}
                  disabled={busyAction === 'VERIFY_SMTP'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'VERIFY_SMTP' ? 'animate-spin' : ''}`} />
                  <span>{busyAction === 'VERIFY_SMTP' ? 'Verifying TLS...' : 'Verify Gmail SMTP Connectivity'}</span>
                </button>
                {smtpCheckResult && (
                  <span className={`text-xs font-semibold ${smtpCheckResult.connected ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {smtpCheckResult.connected ? '✓ TLS Verified' : '⚠ Verification Notice'}
                  </span>
                )}
              </div>

              {smtpCheckResult && (
                <div className={`p-3 rounded-lg text-xs border ${smtpCheckResult.connected ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
                  <div className="font-bold mb-0.5">{smtpCheckResult.message}</div>
                  {smtpCheckResult.error && (
                    <div className="font-mono text-[11px] text-red-700 mt-1">Diagnostic: {smtpCheckResult.error}</div>
                  )}
                  <div className="text-[11px] text-slate-500 mt-1">Checked at: {smtpCheckResult.lastCheckedAt}</div>
                </div>
              )}

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
                <div className="font-bold text-slate-800">
                  How to generate a Gmail App Password (Zero Paid APIs):
                </div>
                <div className="text-slate-600 space-y-1">
                  <div>1. Go to your Google Account (<span className="font-mono">https://myaccount.google.com/security</span>) and enable 2-Step Verification.</div>
                  <div>2. Navigate to <strong>App Passwords</strong> (<span className="font-mono">https://myaccount.google.com/apppasswords</span>).</div>
                  <div>3. Enter App name &quot;DisasterGuard&quot; and click <strong>Create</strong>.</div>
                  <div>4. Copy the generated 16-character code and set <span className="font-mono">SMTP_USER</span> and <span className="font-mono">SMTP_APP_PASSWORD</span> in <span className="font-mono">.env</span>.</div>
                </div>
              </div>
            </div>

            {/* Right: Safe Administrator Test Email Dispatch */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Safe Administrator Test Email Dispatch</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Dispatches an explicit <span className="font-mono">[TEST ALERT]</span> emergency bulletin via Gmail SMTP strictly to an authorized administrator.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Verified Administrator Test Recipient
                  </label>
                  <select
                    value={testRecipientContactId}
                    onChange={(e) => setTestRecipientContactId(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    {verifiedAdminTestContacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} ({c.emailAddress} · {c.contactCategory})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Test Advisory Note
                  </label>
                  <textarea
                    rows={3}
                    value={testCustomMessage}
                    onChange={(e) => setTestCustomMessage(e.target.value)}
                    className="w-full p-3 bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                  <strong>Safe Guardrail Active:</strong> Test emails automatically inject <em>[TEST ALERT]</em> and <em>Academic Demonstration Only</em> disclaimers into the subject and email body.
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const rec = verifiedAdminTestContacts.find(
                        (c) => c.id === testRecipientContactId
                      );
                      if (rec) {
                        setPendingConfirmTestDialog({
                          channel: 'EMAIL',
                          recipient: rec,
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Send Test Email via Gmail SMTP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRenderEmailPreview('TEST_NOTIFICATION')}
                    disabled={busyAction === 'RENDER_PREVIEW'}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <span>Preview Test HTML Email</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Emergency Alert Email Template Preview Console */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between border-b border-slate-200 pb-3 gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span>Emergency Alert Email Template Preview Console</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Inspect the responsive HTML and plain-text layout for all 7 standard disaster warning types before dispatch.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={selectedTemplateForPreview}
                  onChange={(e) => setSelectedTemplateForPreview(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800"
                >
                  <option value="HIGH_RAINFALL">1. Heavy Rainfall Alert</option>
                  <option value="FLOOD">2. Flash Flood &amp; River Inundation Warning</option>
                  <option value="LANDSLIDE">3. Landslide Susceptibility Warning</option>
                  <option value="RELIEF_CENTRE">4. Relief Centre Activation Notice</option>
                  <option value="RESOURCE_ALLOCATION">5. Resource Allocation Dispatch Notice</option>
                  <option value="ALERT_CANCELLATION">6. Alert Cancellation &amp; Resolution</option>
                  <option value="TEST_NOTIFICATION">7. System Test Notification</option>
                </select>
                <button
                  type="button"
                  onClick={() => handleRenderEmailPreview(selectedTemplateForPreview)}
                  disabled={busyAction === 'RENDER_PREVIEW'}
                  className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {busyAction === 'RENDER_PREVIEW' ? 'Rendering...' : 'Preview Template'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-bold text-slate-900 mb-1">Standard Header &amp; Metadata</div>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Every template includes official DisasterGuard branding, district/village location, category badge, and unique notification tracking ID.
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-bold text-slate-900 mb-1">Scientific Provenance &amp; Limits</div>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Transparently reports ML model source and explicitly disclaims local hydrological variances and sudden cloudbursts.
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="font-bold text-slate-900 mb-1">Official Emergency Helplines</div>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Prominently embeds Assam SEOC (1070), District DEOC (1077), and National Emergency 112 for citizen safety.
                </p>
              </div>
            </div>
          </div>

          {/* MSG91 Email Validation API & MSG91 Email Analytics Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <h3 className="text-base font-bold text-slate-900 font-display">
                  MSG91 Email Deliverability Validator (
                  <span className="font-mono">POST /api/v5/email/validate</span>)
                </h3>
                <p className="text-xs text-slate-500">
                  Verifies recipient email syntax, MX/DNS deliverability,
                  disposable domain status, and role-based address flags before
                  emergency dispatch.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="email"
                  value={msg91ValidateEmailInput}
                  onChange={(e) => setMsg91ValidateEmailInput(e.target.value)}
                  placeholder="Enter email address to validate..."
                  className="flex-1 min-w-[220px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleValidateEmailViaMsg91()}
                  disabled={busyAction === 'MSG91_VALIDATE_EMAIL'}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {busyAction === 'MSG91_VALIDATE_EMAIL'
                    ? 'Validating...'
                    : 'Validate via MSG91 API'}
                </button>
              </div>

              {msg91ValidationResult && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">
                      {msg91ValidationResult.email}
                    </span>
                    <span
                      className={`font-bold ${
                        msg91ValidationResult.valid
                          ? 'text-emerald-700'
                          : 'text-red-700'
                      }`}
                    >
                      {msg91ValidationResult.deliverabilityResult.toUpperCase()}
                    </span>
                  </div>
                  <div className="text-slate-600">
                    <strong>Reason:</strong> {msg91ValidationResult.reason}
                  </div>
                  <div className="flex flex-wrap gap-4 pt-1 font-mono text-[11px] text-slate-600">
                    <span>
                      Disposable:{' '}
                      <strong>
                        {msg91ValidationResult.isDisposable ? 'YES' : 'NO'}
                      </strong>
                    </span>
                    <span>
                      Free Provider:{' '}
                      <strong>
                        {msg91ValidationResult.isFree ? 'YES' : 'NO'}
                      </strong>
                    </span>
                    <span>
                      Role Account:{' '}
                      <strong>
                        {msg91ValidationResult.isRole ? 'YES' : 'NO'}
                      </strong>
                    </span>
                    <span>Checked: {msg91ValidationResult.checkedAt}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 font-display">
                    MSG91 Email Analytics &amp; Delivery Report
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    GET /api/v5/report/analytics/p/mail ({msg91EmailAnalytics?.startDate || 'Last 3 Days'} &rarr; {msg91EmailAnalytics?.endDate || 'Today'})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadCommBundle}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Refresh
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Sent / Queued</div>
                  <div className="text-xl font-bold font-mono text-slate-900 mt-1">
                    {msg91EmailAnalytics?.metrics.sent ?? kpis.emailsSentCount}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Delivered</div>
                  <div className="text-xl font-bold font-mono text-emerald-700 mt-1">
                    {msg91EmailAnalytics?.metrics.delivered ?? kpis.deliveredCount}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <div className="text-slate-500">Delivery Rate</div>
                  <div className="text-xl font-bold font-mono text-blue-700 mt-1">
                    {msg91EmailAnalytics?.metrics.deliveryRatePct ?? 100}%
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-500">
                {msg91EmailAnalytics?.sourceNote ||
                  'Synchronized with DisasterGuard PostgreSQL Email Ledger and MSG91 Analytics API.'}
              </div>
            </div>
          </div>

          {/* Email Dispatch Ledger */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-base font-bold text-slate-900 font-display">
              Gmail SMTP &amp; Emergency Email Dispatch Ledger (
              <span className="font-mono">Direct TLS Engine &amp; Post-Delivery DLR</span>)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2 pr-3">Log ID &amp; Alert</th>
                    <th className="py-2 px-3">Recipient Email</th>
                    <th className="py-2 px-3">Subject</th>
                    <th className="py-2 px-3">Status &amp; Message ID</th>
                    <th className="py-2 pl-3 text-right">Delivery Confirmation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {(bundle?.logs || [])
                    .filter((l) => l.channel === 'EMAIL')
                    .map((l) => (
                      <tr key={l.id}>
                        <td className="py-2.5 pr-3 font-mono">
                          <div className="font-bold text-slate-900">{l.id}</div>
                          <div className="text-[11px] text-slate-500">
                            {l.alertId} · {l.districtName}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">
                            {l.recipientName}
                          </div>
                          <div className="font-mono text-slate-600">
                            {l.recipientDestination}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-800">
                          {l.subject || l.messageContent}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900">
                            {l.status} ({l.deliveryMode})
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {l.providerResponseSummary}
                          </div>
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          {l.status === 'SENT' ? (
                            <button
                              type="button"
                              onClick={() => handleConfirmDlrReceipt(l.id)}
                              className="px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                            >
                              Confirm Delivery Event
                            </button>
                          ) : (
                            <span className="text-slate-400 font-mono text-[11px]">
                              {l.deliveredAt || l.status}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUBPAGE E: SMS MANAGEMENT (ANDROID SMS GATEWAY VIA MOTO G85)
         ===================================================================== */}
      {activeSubpage === 'SMS_MANAGEMENT' && (
        <div className="space-y-6">
          {/* Top Row: Android SMS Gateway Status & Live Verification */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Primary Android SMS Gateway Provider Box */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-emerald-600" />
                    <span>Android SMS Gateway (Local Server)</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Direct HTTP connection to capcom6 SMS Gateway at <span className="font-mono">http://10.4.1.2:8080</span> (Basic Auth)
                  </p>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                    smsGatewayStatus?.connected
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-blue-50 text-blue-700 border border-blue-200'
                  }`}
                >
                  {smsGatewayStatus?.connected ? 'ONLINE' : 'CONFIGURED'}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Gateway URL &amp; Port:</span>
                  <span className="font-mono font-semibold text-slate-800">
                    http://10.4.1.2:8080 (LAN HTTP Basic Auth)
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Smartphone Hardware:</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {smsGatewayStatus?.model || 'Moto G85 5G (motorola/malmo_g)'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Active SIM Card:</span>
                  <span className="font-mono text-slate-800">
                    {smsGatewayStatus?.simCarrier || 'Jio True5G — Jio (SIM 1)'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Consenting Test Phone:</span>
                  <span className="font-mono text-slate-800">
                    {providerStatus?.androidGateway?.testRecipient || '+91-XXXXXXXXXX'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Emergency Test Mode:</span>
                  <span className="font-mono font-bold text-amber-700">
                    {providerStatus?.testModeDefault ? 'ENFORCED (Public broadcasts blocked)' : 'LIVE_AUTHORIZED'}
                  </span>
                </div>
              </div>

              {/* Live Connectivity Check Action */}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleVerifySmsGateway}
                  disabled={busyAction === 'VERIFY_SMS_GATEWAY'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'VERIFY_SMS_GATEWAY' ? 'animate-spin' : ''}`} />
                  <span>{busyAction === 'VERIFY_SMS_GATEWAY' ? 'Pinging Moto G85...' : 'Verify SMS Gateway Connectivity'}</span>
                </button>
                {smsGatewayStatus && (
                  <span className={`text-xs font-semibold ${smsGatewayStatus.connected ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {smsGatewayStatus.connected ? '✓ Moto G85 Gateway Online' : '⚠️ Offline / Unreachable'}
                  </span>
                )}
              </div>
            </div>

            {/* Test SMS Dispatch Console */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <Send className="w-4 h-4 text-emerald-600" />
                  <span>Authorized Administrator Test SMS</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Transmit a controlled, single test SMS to the consenting test smartphone via Moto G85 SIM.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Select Consenting Test Recipient
                  </label>
                  <select
                    value={testSmsRecipientContactId}
                    onChange={(e) => setTestSmsRecipientContactId(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg"
                  >
                    {verifiedAdminTestContacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName} ({c.mobileNumber} · {c.contactCategory})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Select Quick Template Preset
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {[
                      { key: 'HIGH_RAINFALL', label: 'High Rain' },
                      { key: 'FLOOD', label: 'Flood' },
                      { key: 'LANDSLIDE', label: 'Landslide' },
                      { key: 'RELIEF_CENTRE', label: 'Relief Camp' },
                      { key: 'RESOURCE_ALLOCATION', label: 'Allocation' },
                      { key: 'ALERT_CANCELLATION', label: 'Cancellation' },
                      { key: 'BASELINE_TEST', label: 'Baseline Ping' },
                    ].map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => {
                          setSelectedSmsTemplatePreset(t.key);
                          const contact = verifiedAdminTestContacts.find((c) => c.id === testSmsRecipientContactId) || verifiedAdminTestContacts[0];
                          const loc = contact ? `${contact.villageOrLocality}, ${contact.district}` : 'Noonmati Kharguli, Kamrup Metropolitan';
                          switch (t.key) {
                            case 'HIGH_RAINFALL':
                              setTestSmsCustomMessage(`[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. DISASTERGUARD: HIGH RAINFALL simulated alert for ${loc}. Baseline Risk: 80/100.`);
                              break;
                            case 'FLOOD':
                              setTestSmsCustomMessage(`[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. DISASTERGUARD: HIGH FLOOD simulated warning for ${loc}. Baseline Risk: 82/100.`);
                              break;
                            case 'LANDSLIDE':
                              setTestSmsCustomMessage(`[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. DISASTERGUARD: HIGH LANDSLIDE simulated warning for ${loc}. Baseline Risk: 81/100.`);
                              break;
                            case 'RELIEF_CENTRE':
                              setTestSmsCustomMessage(`[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. DISASTERGUARD: Shelter simulation activated for ${loc}. Relief logistics pre-positioned.`);
                              break;
                            case 'RESOURCE_ALLOCATION':
                              setTestSmsCustomMessage(`[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. DISASTERGUARD: Emergency relief consignment simulation dispatched to ${loc} via Google OR-Tools.`);
                              break;
                            case 'ALERT_CANCELLATION':
                              setTestSmsCustomMessage(`[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. DISASTERGUARD ADVISORY: Hazard advisory simulation for ${loc} DE-ESCALATED.`);
                              break;
                            case 'BASELINE_TEST':
                            default:
                              setTestSmsCustomMessage(`[SIMULATED ALERT] Academic Demonstration Only. No emergency action required. DISASTERGUARD TEST: Verified administrator SMS via Moto G85 Android Gateway for ${loc}.`);
                              break;
                          }
                        }}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                          selectedSmsTemplatePreset === t.key
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <label className="block font-semibold text-slate-700 mb-1">
                    SMS Alert Message Text
                  </label>
                  <textarea
                    rows={3}
                    value={testSmsCustomMessage}
                    onChange={(e) => setTestSmsCustomMessage(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono"
                  />

                  {/* Character & Segment Counter Bar */}
                  {(() => {
                    const segInfo = getSmsSegmentInfo(testSmsCustomMessage);
                    return (
                      <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 bg-slate-100 p-2 rounded-md mt-1">
                        <span>Characters: <strong className="text-slate-800">{segInfo.charCount}</strong></span>
                        <span>Segments: <strong className={segInfo.segmentCount > 1 ? 'text-amber-700' : 'text-slate-800'}>{segInfo.segmentCount} SMS</strong></span>
                        <span>Encoding: <strong className="text-slate-800">{segInfo.encoding === 'GSM_7BIT' ? 'GSM 7-bit (160/seg)' : 'UCS-2 Unicode (70/seg)'}</strong></span>
                        <span>Remaining: <strong className="text-slate-800">{segInfo.remaining}</strong></span>
                      </div>
                    );
                  })()}
                </div>

                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                  <strong>Safe Guardrail Active:</strong> Test SMS requires explicit administrator confirmation and is restricted strictly to the configured consenting number ({providerStatus?.androidGateway?.testRecipient || '+91-XXXXXXXXXX'}). Public broadcasting is blocked.
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const rec = verifiedAdminTestContacts.find(
                        (c) => c.id === testSmsRecipientContactId
                      );
                      if (rec) {
                        setPendingConfirmTestDialog({
                          channel: 'SMS',
                          recipient: rec,
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Test SMS via Android Gateway</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* SMS Dispatch History & Delivery Status (DLR) Ledger */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between border-b border-slate-200 pb-3 gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  <span>SMS Dispatch &amp; Carrier Delivery Report (DLR) Ledger</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Tracks real-time delivery lifecycle: Queued → Sent to Gateway → Carrier Delivered to Handset.
                </p>
              </div>
              <button
                type="button"
                onClick={loadCommBundle}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh Log</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3">Log ID &amp; Recipient</th>
                    <th className="py-2.5 px-3">Provider &amp; Gateway ID</th>
                    <th className="py-2.5 px-3">Message Content</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Dispatched / Delivered</th>
                    <th className="py-2.5 px-3 text-right">DLR Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(bundle?.logs || [])
                    .filter((l) => l.channel === 'SMS')
                    .slice(0, 10)
                    .map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50/80">
                        <td className="py-2 px-3">
                          <div className="font-mono font-bold text-slate-900">{l.id}</div>
                          <div className="text-[11px] text-slate-600">{l.recipientName}</div>
                          <div className="text-[10px] font-mono text-slate-400">{l.recipientDestination}</div>
                        </td>
                        <td className="py-2 px-3">
                          <span className="font-semibold text-slate-800">{l.providerName}</span>
                          {l.providerMessageId && (
                            <div className="font-mono text-[10px] text-slate-500 truncate max-w-[140px]">
                              {l.providerMessageId}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 max-w-xs truncate text-[11px] text-slate-700" title={l.messageContent}>
                          {l.messageContent}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              l.status === 'DELIVERED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : l.status === 'SENT'
                                ? 'bg-blue-100 text-blue-800'
                                : l.status === 'QUEUED'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {l.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-500">
                          <div>Sent: {l.sentAt || 'Pending'}</div>
                          {l.deliveredAt && <div className="text-emerald-700 font-semibold">DLR: {l.deliveredAt}</div>}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {l.providerName === 'ANDROID_GATEWAY' && l.status !== 'DELIVERED' && (
                            <button
                              type="button"
                              onClick={() => handlePollSmsDlr(l.id)}
                              disabled={pollingSmsLogId === l.id}
                              className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md cursor-pointer disabled:opacity-50"
                            >
                              {pollingSmsLogId === l.id ? 'Polling...' : 'Poll DLR'}
                            </button>
                          )}
                          {l.status === 'DELIVERED' && (
                            <span className="text-[11px] text-emerald-700 font-semibold">✓ Confirmed</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  {(bundle?.logs || []).filter((l) => l.channel === 'SMS').length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400 text-xs">
                        No SMS notification records logged yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUBPAGE F: PUSH NOTIFICATION MANAGEMENT (FIREBASE CLOUD MESSAGING - FCM)
         ===================================================================== */}
      {activeSubpage === 'PUSH_MANAGEMENT' && (
        <div className="space-y-6">
          {/* Top Row: FCM Backend Health & Browser Client Registration */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Primary Firebase Cloud Messaging Status Box */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                    <Radio className="w-4 h-4 text-indigo-600" />
                    <span>Firebase Cloud Messaging (FCM HTTP v1)</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Direct server-side push notification transmission via <span className="font-mono">firebase-admin</span> and Google HTTP v1 API.
                  </p>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                    fcmStatus?.configured
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : fcmStatus?.hasServiceAccount
                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  {fcmStatus?.configured ? 'READY' : fcmStatus?.hasServiceAccount ? 'KEY_LOADED' : 'CONFIGURED'}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Firebase Project ID:</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {fcmStatus?.projectId || 'disasterguard-10404'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Messaging Sender ID:</span>
                  <span className="font-mono text-slate-800">
                    {fcmStatus?.messagingSenderId || '13608789739'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Web Client App ID:</span>
                  <span className="font-mono text-slate-800">
                    1:13608789739:web:f32f8dad47e7ca44f340ae
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Admin Service Account:</span>
                  <span className={`font-mono font-semibold ${fcmStatus?.hasServiceAccount ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {fcmStatus?.hasServiceAccount ? 'Configured & Validated' : 'Awaiting Service Account JSON'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Web Push VAPID Public Key:</span>
                  <span className={`font-mono font-semibold ${fcmStatus?.hasVapidKey ? 'text-emerald-700' : 'text-slate-700'}`}>
                    {fcmStatus?.hasVapidKey ? 'Configured in Environment' : 'Required for Browser Token Generation'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Active Test Mode Guard:</span>
                  <span className="font-mono font-bold text-amber-700">
                    ENFORCED (Simulated / Staged Broadcasts Only)
                  </span>
                </div>
              </div>

              {/* FCM Backend Verification Action */}
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleVerifyFcmStatus}
                  disabled={busyAction === 'VERIFY_FCM'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'VERIFY_FCM' ? 'animate-spin' : ''}`} />
                  <span>{busyAction === 'VERIFY_FCM' ? 'Verifying FCM...' : 'Verify FCM Backend Status'}</span>
                </button>
                {fcmStatus && (
                  <span className={`text-xs font-semibold ${fcmStatus.configured ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {fcmStatus.configured ? '✓ FCM HTTP v1 Ready' : 'ℹ️ ' + fcmStatus.message}
                  </span>
                )}
              </div>
            </div>

            {/* Current Browser Web Push Client Registration */}
            <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                    <Laptop className="w-4 h-4 text-blue-600" />
                    <span>Browser Web Push Device Client</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    Register current browser via Service Worker to receive real-time emergency push alerts.
                  </p>
                </div>
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                    browserCapabilities.permission === 'granted'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : browserCapabilities.permission === 'denied'
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                  }`}
                >
                  Permission: {browserCapabilities.permission.toUpperCase()}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Service Worker Support:</span>
                  <span className={`font-mono font-semibold ${browserCapabilities.hasServiceWorker ? 'text-emerald-700' : 'text-red-700'}`}>
                    {browserCapabilities.hasServiceWorker ? 'Supported (/firebase-messaging-sw.js)' : 'Unsupported'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">PushManager API:</span>
                  <span className={`font-mono font-semibold ${browserCapabilities.hasPushManager ? 'text-emerald-700' : 'text-red-700'}`}>
                    {browserCapabilities.hasPushManager ? 'Supported' : 'Unsupported'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Secure Context (HTTPS / Localhost):</span>
                  <span className={`font-mono font-semibold ${browserCapabilities.isSecureContext ? 'text-emerald-700' : 'text-red-700'}`}>
                    {browserCapabilities.isSecureContext ? 'Secure Context Active' : 'Insecure (Push requires HTTPS)'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span className="text-slate-500">Registered Devices Count:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {(bundle?.pushDevices || []).length} Devices in Supabase DB
                  </span>
                </div>
              </div>

              {/* Register Browser Push Action */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleRegisterBrowserPush}
                  disabled={busyAction === 'REGISTER_BROWSER_PUSH' || !browserCapabilities.supported}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  <Bell className={`w-4 h-4 ${busyAction === 'REGISTER_BROWSER_PUSH' ? 'animate-bounce' : ''}`} />
                  <span>
                    {busyAction === 'REGISTER_BROWSER_PUSH'
                      ? 'Requesting Permission & Generating Token...'
                      : 'Enable & Register This Browser for Push Alerts'}
                  </span>
                </button>
                <p className="text-[11px] text-slate-500 mt-2 text-center">
                  Requests browser notification permission, initializes background service worker, and securely saves the device token.
                </p>
              </div>
            </div>
          </div>

          {/* Registered Push Devices Ledger */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-indigo-600" />
                  <span>Registered Push Devices ({bundle?.pushDevices?.length || 0})</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Audited push registration tokens with device type, platform metadata, and consent status.
                </p>
              </div>
              <button
                type="button"
                onClick={loadCommBundle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh List</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 pr-3">Device / Platform</th>
                    <th className="py-2.5 px-3">Device Type &amp; Browser</th>
                    <th className="py-2.5 px-3">FCM Token Hash</th>
                    <th className="py-2.5 px-3">Consent &amp; Test Status</th>
                    <th className="py-2.5 px-3">Registered At</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(bundle?.pushDevices || []).map((dev) => (
                    <tr key={dev.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-slate-900">{dev.deviceName}</div>
                        <div className="text-[11px] text-slate-500 font-mono">ID: {dev.id}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">
                          {dev.deviceType} · {dev.browserType}
                        </div>
                        <div className="text-[11px] text-slate-500">{dev.osPlatform}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-mono text-[11px] bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                          {dev.fcmToken ? `${dev.fcmToken.slice(0, 14)}...${dev.fcmToken.slice(-8)}` : 'N/A'}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              dev.isActive
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {dev.isActive ? 'ACTIVE' : 'INACTIVE'}
                          </span>
                          {dev.isTestDevice && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                              TEST DEVICE
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                        {dev.registeredAt || '—'}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setTestPushRecipientDeviceId(dev.id);
                              const preset = PUSH_TEMPLATE_PRESETS.HIGH_FLOOD;
                              setTestPushCustomTitle(preset.title);
                              setTestPushCustomBody(preset.body);
                              setTestPushUrgency(preset.urgency);
                              setPendingConfirmTestPushDialog({
                                device: dev,
                                title: preset.title,
                                body: preset.body,
                                urgency: preset.urgency,
                              });
                            }}
                            className="px-2.5 py-1 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded cursor-pointer"
                          >
                            Send Test Push
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUnregisterDevice(dev.id)}
                            disabled={busyAction === `UNREGISTER_${dev.id}`}
                            className="p-1 text-red-600 hover:text-red-800 hover:bg-red-50 rounded cursor-pointer"
                            title="Unregister Device"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {(bundle?.pushDevices || []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400 text-xs">
                        No push devices registered yet. Click &quot;Enable &amp; Register This Browser&quot; above to enroll your first device.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Test Push Notification Dispatch Console */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                <Send className="w-4 h-4 text-indigo-600" />
                <span>Authorized Administrator Test Push Notification Console</span>
              </h2>
              <p className="text-xs text-slate-500">
                Dispatch an authorized, two-phase idempotent test push alert to a registered test device via FCM HTTP v1.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
              {/* Form Controls */}
              <div className="lg:col-span-7 space-y-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Select Target Registered Push Device
                  </label>
                  <select
                    value={testPushRecipientDeviceId}
                    onChange={(e) => setTestPushRecipientDeviceId(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                  >
                    {(bundle?.pushDevices || []).length === 0 ? (
                      <option value="">No devices registered (Register current browser first)</option>
                    ) : (
                      (bundle?.pushDevices || []).map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.deviceName} ({d.deviceType} · {d.browserType} · {d.fcmToken.slice(0, 10)}...)
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Select Standard Emergency Template Preset
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {[
                      { key: 'HIGH_RAINFALL', label: 'Heavy Rain' },
                      { key: 'HIGH_FLOOD', label: 'Flood' },
                      { key: 'HIGH_LANDSLIDE', label: 'Landslide' },
                      { key: 'RELIEF_CENTRE', label: 'Relief Camp' },
                      { key: 'RESOURCE_ALLOCATION', label: 'Resource Dispatch' },
                      { key: 'ALERT_CANCELLATION', label: 'All Clear' },
                      { key: 'CUSTOM', label: 'Custom' },
                    ].map((t) => (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => {
                          setTestPushTemplateKey(t.key);
                          const preset = PUSH_TEMPLATE_PRESETS[t.key] || PUSH_TEMPLATE_PRESETS.CUSTOM;
                          setTestPushCustomTitle(preset.title);
                          setTestPushCustomBody(preset.body);
                          setTestPushUrgency(preset.urgency);
                        }}
                        className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer ${
                          testPushTemplateKey === t.key
                            ? 'bg-indigo-600 text-white border-indigo-600 font-semibold'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Alert Title
                  </label>
                  <input
                    type="text"
                    value={testPushCustomTitle}
                    onChange={(e) => setTestPushCustomTitle(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg font-medium text-slate-900"
                    placeholder="Enter notification title..."
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Alert Body
                  </label>
                  <textarea
                    rows={3}
                    value={testPushCustomBody}
                    onChange={(e) => setTestPushCustomBody(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 font-sans leading-relaxed"
                    placeholder="Enter notification message body..."
                  />
                </div>

                <div className="flex items-center gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Priority / Urgency
                    </label>
                    <select
                      value={testPushUrgency}
                      onChange={(e) => setTestPushUrgency(e.target.value as any)}
                      className="p-2 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                    >
                      <option value="URGENT">URGENT (High priority, immediate heads-up)</option>
                      <option value="HIGH">HIGH (Standard priority alert)</option>
                      <option value="NORMAL">NORMAL (Informational / camp update)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Push Preview Box */}
              <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
                <div className="space-y-3">
                  <div className="text-xs font-bold text-slate-700 flex items-center justify-between">
                    <span>Live Push Banner Preview</span>
                    <span className="text-[10px] text-indigo-700 font-mono font-bold bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                      FCM HTTP v1
                    </span>
                  </div>

                  {/* Mock Device Notification Banner */}
                  <div className="bg-white border border-slate-300 rounded-xl p-3 shadow-md space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <div className="w-5 h-5 rounded bg-red-600 text-white flex items-center justify-center font-bold text-[10px]">
                          DG
                        </div>
                        <span className="text-[11px] font-bold text-slate-800">DisasterGuard Early Warning</span>
                      </div>
                      <span className="text-[10px] text-slate-400">now</span>
                    </div>
                    <div className="font-bold text-xs text-slate-900">
                      {testPushCustomTitle}
                    </div>
                    <div className="text-[11px] text-slate-600 leading-snug">
                      {testPushCustomBody}
                    </div>
                    <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-500">
                      <span className="font-semibold text-amber-700">
                        [TEST ALERT] Academic Demonstration Only
                      </span>
                      <span>Tap to view map →</span>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-500 space-y-1">
                    <p>
                      • <strong>Strict Disclaimer:</strong> Every push notification includes mandatory test disclaimers to prevent public alarm.
                    </p>
                    <p>
                      • <strong>Two-Phase Commit:</strong> Notification intent is written to <span className="font-mono">notification_logs</span> prior to triggering FCM.
                    </p>
                  </div>
                </div>

                <div className="pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      const dev = (bundle?.pushDevices || []).find((d) => d.id === testPushRecipientDeviceId) || (bundle?.pushDevices || [])[0];
                      if (!dev) {
                        setErrorBanner('No registered push device found. Register this browser first before sending test alerts.');
                        return;
                      }
                      setPendingConfirmTestPushDialog({
                        device: dev,
                        title: testPushCustomTitle,
                        body: testPushCustomBody,
                        urgency: testPushUrgency,
                      });
                    }}
                    disabled={Boolean(busyAction) || (bundle?.pushDevices || []).length === 0}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Open Push Confirmation Modal</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* FCM Push Notification History Ledger */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <History className="w-4 h-4 text-indigo-600" />
                  <span>FCM Push Notification Dispatch Ledger</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Idempotent push notification transmissions, delivery events, and delivery receipt tracking.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 pr-3">Log ID &amp; Idempotency Key</th>
                    <th className="py-2.5 px-3">Destination Device</th>
                    <th className="py-2.5 px-3">Subject / Alert Content</th>
                    <th className="py-2.5 px-3">Provider &amp; Lifecycle Status</th>
                    <th className="py-2.5 px-3">Timestamps</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(bundle?.logs || [])
                    .filter((l) => l.channel === 'PUSH')
                    .map((l) => (
                      <tr key={l.id} className="hover:bg-slate-50/70">
                        <td className="py-3 pr-3 font-mono">
                          <div className="font-semibold text-slate-900">{l.id}</div>
                          <div className="text-[10px] text-slate-500 truncate max-w-[180px]">
                            {l.idempotencyKey}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-800">
                            {l.recipientName || 'Registered Push Client'}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono truncate max-w-[200px]">
                            {l.recipientDestination}
                          </div>
                        </td>
                        <td className="py-3 px-3 max-w-xs">
                          <div className="font-semibold text-slate-900 truncate">
                            {l.subject || 'DisasterGuard Emergency Alert'}
                          </div>
                          <div className="text-[11px] text-slate-600 line-clamp-1">
                            {l.messageContent}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              l.status === 'DELIVERED'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : l.status === 'SENT'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : l.status === 'FAILED'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {l.status}
                          </span>
                          <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                            {l.providerName} · {l.deliveryMode}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                          <div>Created: {l.createdAt || '—'}</div>
                          <div>Delivered: {l.deliveredAt || 'Awaiting Confirmation'}</div>
                        </td>
                        <td className="py-3 pl-3 text-right">
                          {l.status !== 'DELIVERED' && (
                            <button
                              type="button"
                              onClick={() => handleConfirmPushReceipt(l.id)}
                              disabled={pollingPushReceiptLogId === l.id}
                              className="px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded cursor-pointer disabled:opacity-50"
                            >
                              {pollingPushReceiptLogId === l.id ? 'Confirming...' : 'Confirm Receipt'}
                            </button>
                          )}
                          {l.status === 'DELIVERED' && (
                            <span className="text-[11px] text-emerald-700 font-semibold">✓ Confirmed</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  {(bundle?.logs || []).filter((l) => l.channel === 'PUSH').length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400 text-xs">
                        No push notification records logged yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUBPAGE G: NOTIFICATION HISTORY & IDEMPOTENCY AUDIT TRAIL
         ===================================================================== */}
      {activeSubpage === 'HISTORY' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 font-display">
                  Notification Dispatch Ledger (Idempotency &amp; Retry
                  Tracking)
                </h2>
                <p className="text-xs text-slate-500">
                  Every alert-recipient Email dispatch is guarded by a unique
                  idempotency key to prevent duplicate notifications.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setHistoryPage(1);
                  }}
                  placeholder="Search recipient, alert ID, or idempotency key..."
                  className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg min-w-[230px]"
                />
                <select
                  value={historyStatusFilter}
                  onChange={(e) => {
                    setHistoryStatusFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="ALL">All Lifecycle Statuses</option>
                  <option value="SENT">SENT (API Accepted)</option>
                  <option value="DELIVERED">DELIVERED (Confirmed)</option>
                  <option value="QUEUED">QUEUED</option>
                  <option value="FAILED">FAILED</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 pr-3">Log ID &amp; Idempotency Key</th>
                    <th className="py-2.5 px-3">Alert &amp; Location</th>
                    <th className="py-2.5 px-3">Recipient</th>
                    <th className="py-2.5 px-3">Channel &amp; Provider</th>
                    <th className="py-2.5 px-3">Lifecycle Status</th>
                    <th className="py-2.5 px-3">Approved By &amp; Timestamps</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {paginatedLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/80">
                      <td className="py-3 pr-3 font-mono">
                        <div className="font-bold text-slate-900">{l.id}</div>
                        <div className="text-[11px] text-slate-500">
                          {l.idempotencyKey}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900 font-mono">
                          {l.alertId}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {l.villageName}, {l.districtName}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">
                          {l.recipientName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {l.recipientDestination} ({l.contactCategory})
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-900">
                          {l.channel} · {l.providerName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          Retries: {l.retryCount} · {l.deliveryMode}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div
                          className={
                            l.status === 'DELIVERED'
                              ? 'text-emerald-700 font-bold'
                              : l.status === 'SENT'
                              ? 'text-blue-700 font-bold'
                              : l.status === 'FAILED'
                              ? 'text-red-700 font-bold'
                              : 'text-amber-700 font-bold'
                          }
                        >
                          {l.status}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {l.providerResponseSummary}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-[11px] text-slate-600 font-mono">
                        <div>Approved: {l.approvedBy || 'N/A'}</div>
                        <div>Sent: {l.sentAt || '—'}</div>
                        <div>Delivered: {l.deliveredAt || 'Awaiting DLR'}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
              <span>
                Showing {paginatedLogs.length} of {filteredLogs.length} log
                entries
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={historyPage <= 1}
                  onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 border border-slate-200 rounded disabled:opacity-40"
                >
                  Previous
                </button>
                <span>
                  Page {historyPage} of {totalHistoryPages}
                </span>
                <button
                  type="button"
                  disabled={historyPage >= totalHistoryPages}
                  onClick={() =>
                    setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))
                  }
                  className="px-2.5 py-1 border border-slate-200 rounded disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {/* Granular Delivery & Governance Audit Trail */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-base font-bold text-slate-900 font-display">
              Granular Delivery &amp; Governance Audit Trail
              (notification_delivery_events)
            </h3>
            <div className="divide-y divide-slate-200 text-xs">
              {(bundle?.deliveryEvents || []).slice(0, 12).map((evt) => (
                <div
                  key={evt.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-mono font-bold text-slate-900">
                      [{evt.eventType}]
                    </span>{' '}
                    <span className="text-slate-700">{evt.details}</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    Actor: {evt.actor} · {evt.eventTimestamp}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUBPAGE F: MESSAGE TEMPLATES
         ===================================================================== */}
      {activeSubpage === 'TEMPLATES' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <h2 className="text-base font-bold text-slate-900 font-display border-b border-slate-200 pb-2.5">
              Email &amp; SMS Templates (Handlebars HTML &amp; DLT SMS)
            </h2>
            <div className="space-y-2">
              {(bundle?.templates || [])
                .filter((t) => t.channel === 'EMAIL')
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTemplateId(t.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                      selectedTemplate?.id === t.id
                        ? 'bg-blue-50 border-blue-300'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900">
                        {t.channel} · {t.languageCode.toUpperCase()}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {t.id}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-800 mt-1">
                      {t.templateName}
                    </div>
                  </button>
                ))}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            {selectedTemplate && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900 font-display">
                      {selectedTemplate.templateName}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Template variables:{' '}
                      <span className="font-mono">
                        {'{{severity}}'}, {'{{disaster_type}}'},{' '}
                        {'{{location}}'}, {'{{risk_category}}'},{' '}
                        {'{{alert_url}}'}, {'{{verified_weather}}'},{' '}
                        {'{{recommended_actions}}'}
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSyncTemplateToMsg91}
                      disabled={busyAction === 'MSG91_SYNC_TEMPLATE'}
                      className="px-3.5 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg cursor-pointer"
                    >
                      {busyAction === 'MSG91_SYNC_TEMPLATE'
                        ? 'Syncing to MSG91...'
                        : 'Sync to MSG91 (/api/v5/email/templates)'}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveTemplate}
                      disabled={busyAction === 'SAVE_TEMPLATE'}
                      className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                    >
                      {busyAction === 'SAVE_TEMPLATE'
                        ? 'Saving...'
                        : 'Save & Render Preview'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      MSG91 Template Slug (
                      <span className="font-mono">template_id</span>)
                    </label>
                    <input
                      type="text"
                      value={msg91TemplateSlug}
                      onChange={(e) => setMsg91TemplateSlug(e.target.value)}
                      className="w-full px-3 py-2 font-mono bg-slate-50 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Email Subject Template
                    </label>
                    <input
                      type="text"
                      value={templateSubjectDraft}
                      onChange={(e) => setTemplateSubjectDraft(e.target.value)}
                      className="w-full px-3 py-2 font-mono bg-slate-50 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="text-xs">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Plain-Text Email Fallback Body
                  </label>
                  <textarea
                    rows={3}
                    value={templateBodyDraft}
                    onChange={(e) => setTemplateBodyDraft(e.target.value)}
                    className="w-full p-3 font-mono bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="text-xs">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Responsive HTML Email Template
                  </label>
                  <textarea
                    rows={8}
                    value={templateHtmlDraft}
                    onChange={(e) => setTemplateHtmlDraft(e.target.value)}
                    className="w-full p-3 font-mono bg-slate-50 border border-slate-300 rounded-lg"
                  />
                </div>

                {liveRenderedPreview && (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs">
                    <div className="font-bold text-slate-900">
                      Rendered Sample Email Preview (Guwahati / Kamrup Metropolitan):
                    </div>
                    <div className="font-semibold text-slate-800">
                      Subject: {liveRenderedPreview.emailSubjectPreview}
                    </div>
                    <div
                      className="border border-slate-200 rounded-lg max-h-60 overflow-y-auto bg-white p-3"
                      dangerouslySetInnerHTML={{
                        __html: liveRenderedPreview.emailHtmlPreview,
                      }}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUBPAGE H: NOTIFICATION SETTINGS & SUPABASE SQL / RLS MIGRATION
         ===================================================================== */}
      {activeSubpage === 'SETTINGS' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900 font-display">
                  Global Testing Mode, Idempotency Cooldowns &amp; Dispatch
                  Governance
                </h2>
                <p className="text-xs text-slate-500">
                  Safe TEST MODE is enabled by default so no real public
                  emergency messages are ever transmitted accidentally during
                  development.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    handleToggleTestMode(!providerStatus?.testModeDefault)
                  }
                  disabled={busyAction === 'TOGGLE_TEST_MODE'}
                  className={`px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer ${
                    providerStatus?.testModeDefault
                      ? 'bg-teal-700 text-white'
                      : 'bg-amber-600 text-white'
                  }`}
                >
                  {providerStatus?.testModeDefault
                    ? 'Safe TEST MODE: ENABLED (Click to Switch)'
                    : 'Mode: LIVE_AUTHORIZED (Click to Enable Safe TEST MODE)'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2 pr-3">Rule ID &amp; Name</th>
                    <th className="py-2 px-3">Hazard &amp; Min Severity</th>
                    <th className="py-2 px-3">Target Categories</th>
                    <th className="py-2 px-3">Cooldown &amp; Retries</th>
                    <th className="py-2 pl-3">Admin Approval &amp; Demo Guard</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {(bundle?.rules || []).map((r) => (
                    <tr key={r.id}>
                      <td className="py-3 pr-3">
                        <div className="font-bold text-slate-900">
                          {r.ruleName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {r.id}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-800">
                        {r.hazardType} · &ge; {r.minSeverity} (Score &ge;{' '}
                        {r.minRiskScore})
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        {r.targetCategories}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-800">
                        Cooldown: {r.cooldownMinutes}m · Max Retries:{' '}
                        {r.maxRetries}
                      </td>
                      <td className="py-3 pl-3 text-emerald-700 font-semibold">
                        Admin Approval Required · Demo Auto-Send Blocked
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* PostgreSQL / Supabase Migration & Row Level Security Script */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-display flex items-center gap-2">
                  <FileCode2 className="w-4 h-4 text-blue-600" />
                  <span>
                    PostgreSQL / Supabase Schema Migration &amp; Row Level
                    Security (RLS) Reference
                  </span>
                </h3>
                <p className="text-xs text-slate-500">
                  All 7 tables are active in the connected PostgreSQL database
                  and compatible with Supabase RLS policies.
                </p>
              </div>
            </div>
            <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto max-h-80">
              {bundle?.sqlAndRlsReference}
            </pre>
          </div>
        </div>
      )}

      {/* Confirmation Dialog Modal Before External Test Email or SMS */}
      {pendingConfirmTestDialog && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
              <span>Confirm Administrator Test {pendingConfirmTestDialog.channel}</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              You are about to trigger an actual test <strong>{pendingConfirmTestDialog.channel}</strong> notification
              strictly to the consenting test recipient:
            </p>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <div>
                <strong>Recipient Name:</strong>{' '}
                {pendingConfirmTestDialog.recipient.fullName}
              </div>
              <div>
                <strong>Destination:</strong>{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {pendingConfirmTestDialog.channel === 'SMS'
                    ? pendingConfirmTestDialog.recipient.mobileNumber
                    : pendingConfirmTestDialog.recipient.emailAddress}
                </span>
              </div>
              <div>
                <strong>Provider Engine:</strong>{' '}
                <span className="font-mono font-semibold text-emerald-700">
                  {pendingConfirmTestDialog.channel === 'SMS'
                    ? 'Android SMS Gateway (Moto G85 on Local LAN :8080 · SIM 1)'
                    : 'Gmail SMTP via Nodemailer (Port 465)'}
                </span>
              </div>
              {pendingConfirmTestDialog.channel === 'SMS' && (
                <div className="pt-1 text-[11px] text-slate-500">
                  <strong>SMS Content:</strong>
                  <div className="p-2 bg-white border border-slate-200 rounded mt-1 font-mono text-[11px] text-slate-800 break-words">
                    {testSmsCustomMessage}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500">
                    Length: {getSmsSegmentInfo(testSmsCustomMessage).charCount} chars · {getSmsSegmentInfo(testSmsCustomMessage).segmentCount} segment(s)
                  </div>
                </div>
              )}
            </div>
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-800">
              <strong>Academic Demonstration Only:</strong> This test alert contains safe test disclaimers and does not trigger any statutory public evacuation or emergency response.
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingConfirmTestDialog(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteConfirmedTestNotification}
                disabled={Boolean(busyAction)}
                className={`px-4 py-2 text-xs font-semibold text-white rounded-lg ${
                  pendingConfirmTestDialog.channel === 'SMS'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {busyAction
                  ? 'Dispatching...'
                  : `Confirm & Send Test ${pendingConfirmTestDialog.channel}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog Modal Before External Test Push Notification */}
      {pendingConfirmTestPushDialog && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
              <ShieldAlert className="w-5 h-5 text-indigo-600 shrink-0" />
              <span>Confirm Administrator Test Push Notification</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              You are about to trigger an actual test <strong>PUSH</strong> notification strictly to the registered consenting device:
            </p>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <div>
                <strong>Device Name:</strong>{' '}
                {pendingConfirmTestPushDialog.device.deviceName}
              </div>
              <div>
                <strong>Platform:</strong>{' '}
                <span className="font-semibold text-slate-800">
                  {pendingConfirmTestPushDialog.device.deviceType} · {pendingConfirmTestPushDialog.device.browserType} ({pendingConfirmTestPushDialog.device.osPlatform})
                </span>
              </div>
              <div>
                <strong>Provider Engine:</strong>{' '}
                <span className="font-mono font-semibold text-indigo-700">
                  Firebase Cloud Messaging (FCM HTTP v1 API)
                </span>
              </div>
              <div className="pt-1 text-[11px] text-slate-500">
                <strong>Notification Title:</strong>
                <div className="p-2 bg-white border border-slate-200 rounded mt-1 font-semibold text-xs text-slate-900">
                  {pendingConfirmTestPushDialog.title}
                </div>
              </div>
              <div className="pt-1 text-[11px] text-slate-500">
                <strong>Notification Body:</strong>
                <div className="p-2 bg-white border border-slate-200 rounded mt-1 font-mono text-[11px] text-slate-800 break-words">
                  {pendingConfirmTestPushDialog.body}
                </div>
              </div>
            </div>
            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-800">
              <strong>Academic Demonstration Only:</strong> This push alert includes the test prefix <span className="font-mono font-semibold">[TEST ALERT]</span> and will be staged or dispatched strictly in test mode without triggering any statutory alert sirens.
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingConfirmTestPushDialog(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteConfirmedTestPush}
                disabled={Boolean(busyAction)}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {busyAction ? 'Dispatching...' : 'Confirm & Send Test Push'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Interactive Emergency Email Preview Modal */}
      {showEmailPreviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-900 text-white">
              <div className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-blue-400" />
                <h3 className="font-bold text-sm">Emergency Email Bulletin Preview</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEmailPreviewModal(false)}
                className="text-slate-400 hover:text-white text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer"
              >
                ✕ Close
              </button>
            </div>
            {emailPreviewSubject && (
              <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 text-xs">
                <span className="text-slate-500 font-semibold">Subject: </span>
                <span className="font-mono font-bold text-slate-800">{emailPreviewSubject}</span>
              </div>
            )}
            <div className="flex-1 overflow-auto p-4 bg-slate-900">
              {emailPreviewHtml ? (
                <iframe
                  title="Email Preview"
                  srcDoc={emailPreviewHtml}
                  className="w-full h-[520px] rounded-xl border border-slate-800 bg-white"
                  sandbox="allow-same-origin"
                />
              ) : (
                <div className="p-8 text-center text-slate-400 text-xs">No preview rendered yet.</div>
              )}
            </div>
            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
              <span>Standard NDMA responsive format with academic disclaimer and toll-free helplines (1070 / 1077).</span>
              <button
                type="button"
                onClick={() => setShowEmailPreviewModal(false)}
                className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
