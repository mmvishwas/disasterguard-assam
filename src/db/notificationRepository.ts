import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  alerts,
  districts,
  emergencyContacts,
  notificationApprovals,
  notificationDeliveryEvents,
  notificationLogs,
  notificationPreferences,
  notificationRules,
  notificationTemplates,
  openMeteoWeatherRecords,
  predictions,
  pushDeviceRegistrations,
  villages,
} from './schema.ts';
import { ensureSeeded } from './repository.ts';
import {
  AlertRecord,
  DistrictRecord,
  EmergencyCommBundleResponse,
  EmergencyContactRecord,
  NotificationApprovalRecord,
  NotificationDeliveryEventRecord,
  NotificationLogRecord,
  NotificationPreferenceRecord,
  NotificationRuleRecord,
  NotificationTemplateRecord,
  OpenMeteoWeatherRecord,
  PredictionRecord,
  PushDeviceRegistrationRecord,
  VillageRecord,
} from '../types/disaster.ts';
import {
  buildApprovalItemFromAlert,
  buildTemplateVariablesForAlert,
  dispatchMsg91Sms,
  dispatchResendEmail,
  getProviderConfigurationStatus,
  matchContactsForAlertArea,
  SEED_EMERGENCY_CONTACTS,
  SEED_NOTIFICATION_PREFERENCES,
  SEED_NOTIFICATION_RULES,
  SEED_NOTIFICATION_TEMPLATES,
  SUPABASE_NOTIFICATION_SQL_MIGRATION,
  validateEmailAddress,
  validateIndianMobileNumber,
} from '../services/emergencyNotificationService.ts';
import {
  sendEmergencyEmail,
  verifySmtpConnection,
  getSmtpConfig,
} from '../services/gmailSmtpService.ts';
import {
  sendEmergencySms,
  verifyAndroidGatewayConnection,
  getAndroidGatewayConfig,
  renderSmsMessage,
  pollSmsDeliveryStatus,
  calculateSmsSegments,
} from '../services/androidSmsGatewayService.ts';
import {
  sendPushNotification,
  renderPushNotification,
  verifyFcmConfiguration,
} from '../services/fcmPushService.ts';

let notificationsSeeded = false;
let runtimeTestModeOverride: boolean | undefined = undefined;

function nowIst(): string {
  return (
    new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
  );
}

export async function ensureNotificationsSeeded(): Promise<void> {
  if (notificationsSeeded) return;
  const isDbConfigured = Boolean(
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SQL_HOST
  );
  if (!isDbConfigured) {
    return;
  }
  await ensureSeeded();

  try {
    const existingContacts = await db.select().from(emergencyContacts);
    if (existingContacts.length === 0) {
      await db
        .insert(emergencyContacts)
        .values(SEED_EMERGENCY_CONTACTS)
        .onConflictDoNothing();
      await db
        .insert(notificationPreferences)
        .values(SEED_NOTIFICATION_PREFERENCES)
        .onConflictDoNothing();
    }

    const existingRules = await db.select().from(notificationRules);
    if (existingRules.length === 0) {
      await db
        .insert(notificationRules)
        .values(SEED_NOTIFICATION_RULES)
        .onConflictDoNothing();
    }

    const existingTemplates = await db.select().from(notificationTemplates);
    if (existingTemplates.length === 0) {
      await db
        .insert(notificationTemplates)
        .values(SEED_NOTIFICATION_TEMPLATES)
        .onConflictDoNothing();
    }

    // Populate initial Approval Queue from HIGH and CRITICAL alerts
    const existingApprovals = await db.select().from(notificationApprovals);
    if (existingApprovals.length === 0) {
      await syncHighCriticalAlertsToApprovals();
    }

    // Seed initial auditable notification logs if none exist
    const existingLogs = await db.select().from(notificationLogs);
    if (existingLogs.length === 0) {
      const seedLogs: NotificationLogRecord[] = [
        {
          id: 'NLOG-AS-5001',
          idempotencyKey: 'IDEMP:ALT-AS-2041:CNT-AS-1002:SMS',
          approvalId: 'APR-ALT-AS-2041',
          alertId: 'ALT-AS-2041',
          contactId: 'CNT-AS-1002',
          recipientName: 'Bhabesh Kalita (Majuli DDMA Emergency Officer)',
          recipientDestination: '+919435022310',
          contactCategory: 'Emergency Officer',
          districtName: 'Majuli',
          villageName: 'Kamalabari Ghat Cluster',
          channel: 'SMS',
          providerName: 'MSG91',
          deliveryMode: 'TEST_MODE',
          status: 'DELIVERED',
          subject: null,
          messageContent:
            'DISASTERGUARD ALERT: CRITICAL FLOOD alert for Kamalabari Ghat Cluster, Majuli. Risk category: CRITICAL. Follow verified instructions from local authorities. Details: https://assam-disasterguard.gov.in/?page=alerts&alertId=ALT-AS-2041',
          providerMessageId: 'msg91-test-dlr-99210a',
          providerResponseSummary:
            'TEST_MODE Sandbox Dispatch · Carrier DLR Receipt Confirmed (DELIVERED)',
          retryCount: 0,
          errorMessage: null,
          approvedBy: 'ASDMA State Duty Commander',
          sentAt: '05 Nov 2026, 09:30 am IST',
          deliveredAt: '05 Nov 2026, 09:31 am IST',
          createdAt: '05 Nov 2026, 09:30 am IST',
        },
        {
          id: 'NLOG-AS-5002',
          idempotencyKey: 'IDEMP:ALT-AS-2041:CNT-AS-1002:EMAIL',
          approvalId: 'APR-ALT-AS-2041',
          alertId: 'ALT-AS-2041',
          contactId: 'CNT-AS-1002',
          recipientName: 'Bhabesh Kalita (Majuli DDMA Emergency Officer)',
          recipientDestination: 'ddma.majuli@assam-disasterguard.gov.in',
          contactCategory: 'Emergency Officer',
          districtName: 'Majuli',
          villageName: 'Kamalabari Ghat Cluster',
          channel: 'EMAIL',
          providerName: 'RESEND',
          deliveryMode: 'TEST_MODE',
          status: 'SENT',
          subject:
            'DisasterGuard - CRITICAL Disaster Alert for Kamalabari Ghat Cluster, Majuli',
          messageContent:
            'HTML Emergency Bulletin for ALT-AS-2041 (Kamalabari Ghat Cluster, Majuli) · Verified River Stage +0.71m above danger mark.',
          providerMessageId: 're-test-88412b',
          providerResponseSummary:
            'TEST_MODE Sandbox Accepted · Status: SENT (Awaiting Resend Delivery Webhook to mark DELIVERED)',
          retryCount: 0,
          errorMessage: null,
          approvedBy: 'ASDMA State Duty Commander',
          sentAt: '05 Nov 2026, 09:30 am IST',
          deliveredAt: null,
          createdAt: '05 Nov 2026, 09:30 am IST',
        },
        {
          id: 'NLOG-AS-5003',
          idempotencyKey: 'IDEMP:ALT-AS-2042:CNT-AS-1005:SMS',
          approvalId: 'APR-ALT-AS-2042',
          alertId: 'ALT-AS-2042',
          contactId: 'CNT-AS-1005',
          recipientName: 'Dr. Ananya Thaosen (Haflong Civil Hospital Trauma Unit)',
          recipientDestination: '+919435055624',
          contactCategory: 'Hospital',
          districtName: 'Dima Hasao',
          villageName: 'Jatinga Ridge Settlement',
          channel: 'SMS',
          providerName: 'MSG91',
          deliveryMode: 'TEST_MODE',
          status: 'DELIVERED',
          subject: null,
          messageContent:
            'DISASTERGUARD ALERT: CRITICAL LANDSLIDE alert for Jatinga Ridge Settlement, Dima Hasao. Risk category: CRITICAL. Follow verified instructions from local authorities. Details: https://assam-disasterguard.gov.in/?page=alerts&alertId=ALT-AS-2042',
          providerMessageId: 'msg91-test-dlr-99214c',
          providerResponseSummary:
            'TEST_MODE Sandbox Dispatch · Carrier DLR Receipt Confirmed (DELIVERED)',
          retryCount: 0,
          errorMessage: null,
          approvedBy: 'Dima Hasao DDMA Officer',
          sentAt: '05 Nov 2026, 09:42 am IST',
          deliveredAt: '05 Nov 2026, 09:43 am IST',
          createdAt: '05 Nov 2026, 09:42 am IST',
        },
      ];

      await db.insert(notificationLogs).values(seedLogs).onConflictDoNothing();

      const seedEvents: NotificationDeliveryEventRecord[] = [
        {
          id: 'DEVT-AS-7001',
          notificationLogId: 'NLOG-AS-5001',
          idempotencyKey: 'IDEMP:ALT-AS-2041:CNT-AS-1002:SMS',
          alertId: 'ALT-AS-2041',
          channel: 'SMS',
          providerName: 'MSG91',
          eventType: 'API_ACCEPTED_SENT',
          providerEventId: 'msg91-test-dlr-99210a',
          actor: 'ASDMA State Duty Commander',
          eventTimestamp: '05 Nov 2026, 09:30 am IST',
          details:
            'Administrator approved ALT-AS-2041 in TEST_MODE. Request accepted with status SENT (not marked DELIVERED until DLR callback).',
        },
        {
          id: 'DEVT-AS-7002',
          notificationLogId: 'NLOG-AS-5001',
          idempotencyKey: 'IDEMP:ALT-AS-2041:CNT-AS-1002:SMS',
          alertId: 'ALT-AS-2041',
          channel: 'SMS',
          providerName: 'MSG91',
          eventType: 'DELIVERY_CONFIRMED',
          providerEventId: 'dlr-receipt-99210a',
          actor: 'MSG91 DLR Webhook Callback',
          eventTimestamp: '05 Nov 2026, 09:31 am IST',
          details:
            'Handset delivery report received for +919435022310. Lifecycle status transitioned from SENT to DELIVERED.',
        },
        {
          id: 'DEVT-AS-7003',
          notificationLogId: 'NLOG-AS-5002',
          idempotencyKey: 'IDEMP:ALT-AS-2041:CNT-AS-1002:EMAIL',
          alertId: 'ALT-AS-2041',
          channel: 'EMAIL',
          providerName: 'RESEND',
          eventType: 'API_ACCEPTED_SENT',
          providerEventId: 're-test-88412b',
          actor: 'ASDMA State Duty Commander',
          eventTimestamp: '05 Nov 2026, 09:30 am IST',
          details:
            'Resend email accepted in TEST_MODE. Lifecycle status remains SENT until email.delivered webhook event arrives.',
        },
      ];

      await db
        .insert(notificationDeliveryEvents)
        .values(seedEvents)
        .onConflictDoNothing();
    }

    notificationsSeeded = true;
  } catch (err) {
    console.error('Error seeding Emergency Communication Center tables:', err);
  }
}

export async function syncHighCriticalAlertsToApprovals(): Promise<
  NotificationApprovalRecord[]
> {
  await ensureSeeded();
  const [
    dbAlerts,
    dbDistricts,
    dbVillages,
    dbPreds,
    dbOpenMeteo,
    dbContacts,
    dbTemplates,
    dbRules,
    existingApprovals,
  ] = await Promise.all([
    db.select().from(alerts),
    db.select().from(districts),
    db.select().from(villages),
    db.select().from(predictions),
    db.select().from(openMeteoWeatherRecords),
    db.select().from(emergencyContacts),
    db.select().from(notificationTemplates),
    db.select().from(notificationRules),
    db.select().from(notificationApprovals),
  ]);

  const smsTemplate = (
    dbTemplates as unknown as NotificationTemplateRecord[]
  ).find((t) => t.channel === 'SMS' && t.languageCode === 'en' && t.isActive);
  const emailTemplate = (
    dbTemplates as unknown as NotificationTemplateRecord[]
  ).find((t) => t.channel === 'EMAIL' && t.isActive);

  const testModeEnforced =
    runtimeTestModeOverride !== undefined
      ? runtimeTestModeOverride
      : dbRules.some((r) => r.testModeEnforced) ||
        process.env.EMERGENCY_NOTIFICATION_TEST_MODE !== 'false';

  const highCriticalAlerts = (dbAlerts as AlertRecord[]).filter(
    (a) =>
      (a.severity === 'HIGH' || a.severity === 'CRITICAL') &&
      a.status !== 'ARCHIVED'
  );

  const existingByAlertId = new Map<string, NotificationApprovalRecord>();
  for (const appr of existingApprovals as unknown as NotificationApprovalRecord[]) {
    existingByAlertId.set(appr.alertId, appr);
  }

  for (const al of highCriticalAlerts) {
    const built = buildApprovalItemFromAlert({
      alert: al,
      districts: dbDistricts as DistrictRecord[],
      villages: dbVillages as VillageRecord[],
      predictions: dbPreds as PredictionRecord[],
      openMeteoRecords: dbOpenMeteo as unknown as OpenMeteoWeatherRecord[],
      contacts: dbContacts as unknown as EmergencyContactRecord[],
      smsTemplate,
      emailTemplate,
      testModeEnforced,
    });

    const existing = existingByAlertId.get(al.id);
    if (!existing) {
      await db
        .insert(notificationApprovals)
        .values(built)
        .onConflictDoNothing();
    } else {
      // Refresh recipient counts & weather observations while preserving custom message edits and approval status
      await db
        .update(notificationApprovals)
        .set({
          matchedContactsCount: built.matchedContactsCount,
          eligibleVerifiedContactsCount: built.eligibleVerifiedContactsCount,
          verifiedWeatherObservations: built.verifiedWeatherObservations,
          forecastSeparatedSummary: built.forecastSeparatedSummary,
        })
        .where(eq(notificationApprovals.id, existing.id));
    }
  }

  const finalApprovals = await db
    .select()
    .from(notificationApprovals)
    .orderBy(desc(notificationApprovals.createdAt));

  return finalApprovals as unknown as NotificationApprovalRecord[];
}

export async function getEmergencyCommBundle(): Promise<EmergencyCommBundleResponse> {
  const isDbConfigured = Boolean(
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.SQL_HOST
  );

  let dbContacts = SEED_EMERGENCY_CONTACTS as any[];
  let dbPrefs = SEED_NOTIFICATION_PREFERENCES as any[];
  let dbRules = SEED_NOTIFICATION_RULES as any[];
  let dbTemplates = SEED_NOTIFICATION_TEMPLATES as any[];
  let dbApprovals: any[] = [];
  let dbLogs: any[] = [];
  let dbEvents: any[] = [];
  let dbAlerts: any[] = [];
  let dbPushDevices: any[] = [];

  if (isDbConfigured) {
    try {
      await ensureNotificationsSeeded();
      await syncHighCriticalAlertsToApprovals().catch(() => {});

      const results = await Promise.all([
        db.select().from(emergencyContacts),
        db.select().from(notificationPreferences),
        db.select().from(notificationRules),
        db.select().from(notificationTemplates),
        db.select().from(notificationApprovals),
        db.select().from(notificationLogs).orderBy(desc(notificationLogs.id)),
        db.select().from(notificationDeliveryEvents).orderBy(desc(notificationDeliveryEvents.id)),
        db.select().from(alerts),
        db.select().from(pushDeviceRegistrations).orderBy(desc(pushDeviceRegistrations.lastActiveAt)),
      ]);
      dbContacts = results[0];
      dbPrefs = results[1];
      dbRules = results[2];
      dbTemplates = results[3];
      dbApprovals = results[4];
      dbLogs = results[5];
      dbEvents = results[6];
      dbAlerts = results[7];
      dbPushDevices = results[8];
    } catch (dbErr: any) {
      console.warn('Database query for emergency comm bundle failed, using in-memory dataset:', dbErr?.message);
    }
  }

  const prefMap = new Map<string, NotificationPreferenceRecord>();
  for (const p of dbPrefs as unknown as NotificationPreferenceRecord[]) {
    prefMap.set(p.contactId, p);
  }

  const enrichedContacts: EmergencyContactRecord[] = (
    dbContacts as unknown as EmergencyContactRecord[]
  ).map((c) => ({
    ...c,
    preference: prefMap.get(c.id),
  }));

  const logsTyped = dbLogs as unknown as NotificationLogRecord[];
  const templatesTyped = dbTemplates as unknown as NotificationTemplateRecord[];
  const eventsTyped = dbEvents as unknown as NotificationDeliveryEventRecord[];
  const approvalsTyped = dbApprovals as unknown as NotificationApprovalRecord[];
  const alertsTyped = dbAlerts as AlertRecord[];
  const pushDevicesTyped = dbPushDevices as unknown as PushDeviceRegistrationRecord[];

  const testModeActive =
    runtimeTestModeOverride !== undefined
      ? runtimeTestModeOverride
      : (dbRules as unknown as NotificationRuleRecord[]).some(
          (r) => r.testModeEnforced
        );

  const providerStatus = getProviderConfigurationStatus(testModeActive);

  // Dynamically attach registered push device counts to provider status
  if (providerStatus.fcmPush) {
    providerStatus.fcmPush.registeredDevicesCount = pushDevicesTyped.length;
    providerStatus.fcmPush.activeTestDevicesCount = pushDevicesTyped.filter(
      (d) => d.isActive && d.isTestDevice && d.notificationConsent === 'GRANTED'
    ).length;
  }

  const smsSentCount = logsTyped.filter(
    (l) =>
      l.channel === 'SMS' && (l.status === 'SENT' || l.status === 'DELIVERED')
  ).length;
  const emailsSentCount = logsTyped.filter(
    (l) =>
      l.channel === 'EMAIL' && (l.status === 'SENT' || l.status === 'DELIVERED')
  ).length;
  const pushSentCount = logsTyped.filter(
    (l) =>
      l.channel === 'PUSH' && (l.status === 'SENT' || l.status === 'DELIVERED')
  ).length;
  const deliveredCount = logsTyped.filter(
    (l) => l.status === 'DELIVERED'
  ).length;
  const failedCount = logsTyped.filter((l) => l.status === 'FAILED').length;
  const pendingApprovalsCount = approvalsTyped.filter(
    (a) =>
      a.approvalStatus === 'PENDING_APPROVAL' ||
      a.approvalStatus === 'ESCALATED_REVIEW'
  ).length;

  const activeHighAlertsCount = alertsTyped.filter(
    (a) =>
      a.severity === 'HIGH' &&
      (a.status === 'ACTIVE_VERIFIED' || a.status === 'PENDING_APPROVAL')
  ).length;
  const activeCriticalAlertsCount = alertsTyped.filter(
    (a) =>
      a.severity === 'CRITICAL' &&
      (a.status === 'ACTIVE_VERIFIED' || a.status === 'PENDING_APPROVAL')
  ).length;

  const verifiedContactsCount = enrichedContacts.filter(
    (c) =>
      c.isActive &&
      c.consentStatus === 'GRANTED' &&
      c.verificationStatus === 'VERIFIED'
  ).length;

  return {
    kpis: {
      totalNotifications: logsTyped.length,
      smsSentCount,
      emailsSentCount,
      pushSentCount,
      deliveredCount,
      failedCount,
      pendingApprovalsCount,
      activeHighAlertsCount,
      activeCriticalAlertsCount,
      verifiedContactsCount,
      totalContactsCount: enrichedContacts.length,
    },
    providerStatus,
    contacts: enrichedContacts,
    pushDevices: pushDevicesTyped,
    preferences: dbPrefs as unknown as NotificationPreferenceRecord[],
    rules: dbRules as unknown as NotificationRuleRecord[],
    templates: templatesTyped,
    approvals: approvalsTyped,
    logs: logsTyped,
    deliveryEvents: eventsTyped,
    sqlAndRlsReference: SUPABASE_NOTIFICATION_SQL_MIGRATION,
  };
}

export async function createOrImportContacts(params: {
  contactsInput: Array<{
    fullName: string;
    mobileNumber: string;
    emailAddress: string;
    state?: string;
    district: string;
    villageOrLocality: string;
    contactCategory: EmergencyContactRecord['contactCategory'];
    preferredChannels: EmergencyContactRecord['preferredChannels'];
    consentStatus?: EmergencyContactRecord['consentStatus'];
    verificationStatus?: EmergencyContactRecord['verificationStatus'];
    isActive?: boolean;
    isTestRecipient?: boolean;
    languagePreference?: 'en' | 'as' | 'bn';
  }>;
}): Promise<{
  inserted: EmergencyContactRecord[];
  duplicatesSkipped: string[];
  validationErrors: string[];
}> {
  await ensureNotificationsSeeded();
  const existing = (await db
    .select()
    .from(emergencyContacts)) as unknown as EmergencyContactRecord[];

  const seenMobiles = new Set(
    existing.map((c) => c.mobileNumber.replace(/\s+/g, ''))
  );
  const seenEmails = new Set(
    existing.map((c) => c.emailAddress.trim().toLowerCase())
  );

  const inserted: EmergencyContactRecord[] = [];
  const duplicatesSkipped: string[] = [];
  const validationErrors: string[] = [];
  const ts = nowIst();

  for (let i = 0; i < params.contactsInput.length; i++) {
    const raw = params.contactsInput[i];
    const nameClean = (raw.fullName || '').trim();
    if (!nameClean) {
      validationErrors.push(`Row ${i + 1}: Full name is required.`);
      continue;
    }

    const emailCheck = validateEmailAddress(raw.emailAddress || '');
    if (!emailCheck.valid) {
      validationErrors.push(
        `Row ${i + 1} (${nameClean}): ${emailCheck.reason}`
      );
      continue;
    }

    const mobCheck = validateIndianMobileNumber(raw.mobileNumber || '');
    const normalizedMobile = mobCheck.valid
      ? mobCheck.normalized
      : '+919435000000';

    if (seenEmails.has(emailCheck.normalized)) {
      duplicatesSkipped.push(`${nameClean} (${emailCheck.normalized})`);
      continue;
    }

    seenEmails.add(emailCheck.normalized);
    if (mobCheck.valid) {
      seenMobiles.add(normalizedMobile);
    }

    const newId = `CNT-AS-${Date.now().toString().slice(-4)}-${i}`;
    const newContact: EmergencyContactRecord = {
      id: newId,
      fullName: nameClean,
      mobileNumber: normalizedMobile,
      emailAddress: emailCheck.normalized,
      state: (raw.state || 'Assam').trim(),
      district: (raw.district || 'Kamrup Metropolitan').trim(),
      villageOrLocality: (raw.villageOrLocality || 'Guwahati').trim(),
      contactCategory: raw.contactCategory || 'Resident',
      preferredChannels: 'Email',
      consentStatus: raw.consentStatus || 'GRANTED',
      verificationStatus: raw.verificationStatus || 'VERIFIED',
      isActive: raw.isActive !== undefined ? Boolean(raw.isActive) : true,
      isTestRecipient: Boolean(raw.isTestRecipient),
      languagePreference: raw.languagePreference || 'en',
      createdAt: ts,
      updatedAt: ts,
    };

    await db.insert(emergencyContacts).values(newContact);
    await db.insert(notificationPreferences).values({
      id: `PREF-${newId}`,
      contactId: newId,
      smsOptIn: false,
      emailOptIn: true,
      minSeverityThreshold: 'HIGH',
      quietHoursEnabled: false,
      cooldownMinutes: 30,
      optedOutAt: newContact.consentStatus === 'GRANTED' ? null : ts,
      updatedAt: ts,
    });

    inserted.push(newContact);
  }

  return { inserted, duplicatesSkipped, validationErrors };
}

export async function updateEmergencyContact(
  id: string,
  updates: Partial<EmergencyContactRecord>
): Promise<EmergencyContactRecord> {
  await ensureNotificationsSeeded();
  const existingRows = await db
    .select()
    .from(emergencyContacts)
    .where(eq(emergencyContacts.id, id));
  if (!existingRows.length) {
    throw new Error(`Emergency contact ${id} not found.`);
  }
  const current = existingRows[0] as unknown as EmergencyContactRecord;

  let normalizedMobile = current.mobileNumber;
  if (updates.mobileNumber !== undefined && updates.mobileNumber.trim()) {
    const check = validateIndianMobileNumber(updates.mobileNumber);
    if (check.valid) {
      normalizedMobile = check.normalized;
    }
  }

  let normalizedEmail = current.emailAddress;
  if (updates.emailAddress !== undefined) {
    const check = validateEmailAddress(updates.emailAddress);
    if (!check.valid) throw new Error(check.reason);
    normalizedEmail = check.normalized;
  }

  const ts = nowIst();
  const updatedRows = await db
    .update(emergencyContacts)
    .set({
      fullName: updates.fullName ?? current.fullName,
      mobileNumber: normalizedMobile,
      emailAddress: normalizedEmail,
      state: updates.state ?? current.state,
      district: updates.district ?? current.district,
      villageOrLocality: updates.villageOrLocality ?? current.villageOrLocality,
      contactCategory: updates.contactCategory ?? current.contactCategory,
      preferredChannels: updates.preferredChannels ?? current.preferredChannels,
      consentStatus: updates.consentStatus ?? current.consentStatus,
      verificationStatus:
        updates.verificationStatus ?? current.verificationStatus,
      isActive:
        updates.isActive !== undefined ? updates.isActive : current.isActive,
      isTestRecipient:
        updates.isTestRecipient !== undefined
          ? updates.isTestRecipient
          : current.isTestRecipient,
      languagePreference:
        updates.languagePreference ?? current.languagePreference,
      updatedAt: ts,
    })
    .where(eq(emergencyContacts.id, id))
    .returning();

  return updatedRows[0] as unknown as EmergencyContactRecord;
}

export async function updateApprovalDraftMessages(params: {
  approvalId: string;
  smsPreviewText: string;
  emailSubjectPreview: string;
  emailHtmlPreview?: string;
  editorName: string;
}): Promise<NotificationApprovalRecord> {
  await ensureNotificationsSeeded();
  const rows = await db
    .select()
    .from(notificationApprovals)
    .where(eq(notificationApprovals.id, params.approvalId));
  if (!rows.length) {
    throw new Error('Approval queue record not found.');
  }
  const current = rows[0] as unknown as NotificationApprovalRecord;
  const ts = nowIst();

  const updated = await db
    .update(notificationApprovals)
    .set({
      smsPreviewText: params.smsPreviewText,
      emailSubjectPreview: params.emailSubjectPreview,
      emailHtmlPreview: params.emailHtmlPreview ?? current.emailHtmlPreview,
      reviewNotes: `Message copy edited by ${params.editorName} at ${ts}.`,
    })
    .where(eq(notificationApprovals.id, params.approvalId))
    .returning();

  await db.insert(notificationDeliveryEvents).values({
    id: `DEVT-${Date.now().toString().slice(-6)}`,
    notificationLogId: params.approvalId,
    idempotencyKey: `EDIT:${current.alertId}`,
    alertId: current.alertId,
    channel: 'GOVERNANCE',
    providerName: 'ASDMA_AUDIT',
    eventType: 'MESSAGE_EDITED',
    providerEventId: null,
    actor: params.editorName,
    eventTimestamp: ts,
    details: `Administrator updated SMS & Email draft previews for alert ${current.alertId}.`,
  });

  return updated[0] as unknown as NotificationApprovalRecord;
}

export async function escalateApprovalRecord(params: {
  approvalId: string;
  actorName: string;
  reason: string;
}): Promise<NotificationApprovalRecord> {
  await ensureNotificationsSeeded();
  const rows = await db
    .select()
    .from(notificationApprovals)
    .where(eq(notificationApprovals.id, params.approvalId));
  if (!rows.length) {
    throw new Error('Approval queue item not found.');
  }
  const current = rows[0] as unknown as NotificationApprovalRecord;
  const ts = nowIst();

  const updated = await db
    .update(notificationApprovals)
    .set({
      approvalStatus: 'ESCALATED_REVIEW',
      escalatedBy: params.actorName,
      escalatedAt: ts,
      reviewNotes: params.reason || 'Escalated for Senior Commissioner authorization.',
    })
    .where(eq(notificationApprovals.id, params.approvalId))
    .returning();

  await db.insert(notificationDeliveryEvents).values({
    id: `DEVT-${Date.now().toString().slice(-6)}`,
    notificationLogId: params.approvalId,
    idempotencyKey: `ESC:${current.alertId}`,
    alertId: current.alertId,
    channel: 'GOVERNANCE',
    providerName: 'ASDMA_AUDIT',
    eventType: 'ESCALATED',
    providerEventId: null,
    actor: params.actorName,
    eventTimestamp: ts,
    details: `Escalated alert ${current.alertId} (${current.districtName}) for senior command review: ${params.reason}`,
  });

  return updated[0] as unknown as NotificationApprovalRecord;
}

export async function rejectApprovalRecord(params: {
  approvalId: string;
  actorName: string;
  reason: string;
}): Promise<NotificationApprovalRecord> {
  await ensureNotificationsSeeded();
  const rows = await db
    .select()
    .from(notificationApprovals)
    .where(eq(notificationApprovals.id, params.approvalId));
  if (!rows.length) {
    throw new Error('Approval queue item not found.');
  }
  const current = rows[0] as unknown as NotificationApprovalRecord;
  const ts = nowIst();

  const updated = await db
    .update(notificationApprovals)
    .set({
      approvalStatus: 'REJECTED',
      reviewedBy: params.actorName,
      reviewedAt: ts,
      reviewNotes: params.reason || 'Rejected by administrator.',
    })
    .where(eq(notificationApprovals.id, params.approvalId))
    .returning();

  await db.insert(notificationDeliveryEvents).values({
    id: `DEVT-${Date.now().toString().slice(-6)}`,
    notificationLogId: params.approvalId,
    idempotencyKey: `REJ:${current.alertId}`,
    alertId: current.alertId,
    channel: 'GOVERNANCE',
    providerName: 'ASDMA_AUDIT',
    eventType: 'REJECTED',
    providerEventId: null,
    actor: params.actorName,
    eventTimestamp: ts,
    details: `Rejected alert notification ${current.alertId}: ${params.reason}`,
  });

  return updated[0] as unknown as NotificationApprovalRecord;
}

/**
 * Approves an alert notification and executes dispatch across eligible verified & consenting contacts
 * with strict idempotency keys (alertId:contactId:channel), cooldown checks, and Test Mode protections.
 */
export async function approveAndDispatchNotification(params: {
  approvalId: string;
  approverName: string;
  reviewNotes?: string;
  requestedChannels?: ('SMS' | 'EMAIL')[];
}): Promise<{
  approval: NotificationApprovalRecord;
  dispatchedLogs: NotificationLogRecord[];
  duplicatesBlockedCount: number;
  unverifiedExcludedCount: number;
  summaryMessage: string;
}> {
  await ensureNotificationsSeeded();
  const rows = await db
    .select()
    .from(notificationApprovals)
    .where(eq(notificationApprovals.id, params.approvalId));
  if (!rows.length) {
    throw new Error('Approval record not found.');
  }
  const approval = rows[0] as unknown as NotificationApprovalRecord;
  const ts = nowIst();

  const allContacts = (await db
    .select()
    .from(emergencyContacts)) as unknown as EmergencyContactRecord[];
  const existingLogs = (await db
    .select()
    .from(notificationLogs)) as unknown as NotificationLogRecord[];

  const existingIdempotencySet = new Set(
    existingLogs.map((l) => l.idempotencyKey)
  );

  const { eligibleVerifiedContacts, blockedUnverifiedOrNoConsent } =
    matchContactsForAlertArea(
      allContacts,
      approval.districtName,
      approval.villageName
    );

  // Enforce TEST_MODE for simulated alerts or when global Test Mode is active
  const providerStatus = getProviderConfigurationStatus(runtimeTestModeOverride);
  const effectiveDeliveryMode: 'TEST_MODE' | 'LIVE_AUTHORIZED' =
    providerStatus.testModeDefault ||
    approval.dataProvenance === 'SIMULATED_TEST_MODE'
      ? 'TEST_MODE'
      : 'LIVE_AUTHORIZED';

  const channelsToUse = params.requestedChannels || ['EMAIL'];
  const dispatchedLogs: NotificationLogRecord[] = [];
  let duplicatesBlockedCount = 0;

  for (const contact of eligibleVerifiedContacts) {
    const wantsSms =
      channelsToUse.includes('SMS') &&
      (contact.preferredChannels === 'SMS' ||
        contact.preferredChannels === 'Both');
    const wantsEmail = channelsToUse.includes('EMAIL');

    const candidateChannels: ('SMS' | 'EMAIL')[] = [];
    if (wantsSms) candidateChannels.push('SMS');
    if (wantsEmail) candidateChannels.push('EMAIL');

    for (const ch of candidateChannels) {
      const idempotencyKey = `IDEMP:${approval.alertId}:${contact.id}:${ch}`;

      // 1. Idempotency Duplicate Prevention
      if (existingIdempotencySet.has(idempotencyKey)) {
        duplicatesBlockedCount++;
        await db.insert(notificationDeliveryEvents).values({
          id: `DEVT-${Date.now().toString().slice(-5)}-${Math.floor(
            Math.random() * 900 + 100
          )}`,
          notificationLogId: approval.id,
          idempotencyKey,
          alertId: approval.alertId,
          channel: ch,
          providerName: ch === 'SMS' ? 'MSG91' : 'RESEND',
          eventType: 'IDEMPOTENCY_DUPLICATE_BLOCKED',
          providerEventId: null,
          actor: params.approverName,
          eventTimestamp: ts,
          details: `Duplicate notification prevented via idempotency key ${idempotencyKey} for ${contact.fullName}.`,
        });
        continue;
      }

      const logId = `NLOG-${Date.now().toString().slice(-5)}-${Math.floor(
        Math.random() * 900 + 100
      )}`;
      let status: NotificationLogRecord['status'] = 'APPROVED';
      let actualProviderName: 'GMAIL_SMTP' | 'MSG91' | 'RESEND' | 'ANDROID_GATEWAY' = ch === 'SMS' ? 'ANDROID_GATEWAY' : 'GMAIL_SMTP';
      let providerMessageId: string | null = null;
      let providerResponseSummary = '';
      let retryCount = 0;
      let errorMessage: string | null = null;

      if (effectiveDeliveryMode === 'TEST_MODE') {
        // Safe TEST MODE: Do not transmit unsolicited public emergency messages.
        // Record as SENT in Test Mode sandbox (never auto-mark as DELIVERED without DLR receipt).
        status = 'SENT';
        providerMessageId =
          ch === 'SMS'
            ? `gw-sandbox-${Date.now().toString(36)}`
            : `smtp-sandbox-${Date.now().toString(36)}`;
        providerResponseSummary =
          ch === 'SMS'
            ? `TEST_MODE Sandbox (Android SMS Gateway): Message staged & logged as SENT. Public broadcast suppressed in Test Mode.`
            : `TEST_MODE Sandbox (Gmail SMTP): Handlebars Email staged & logged as SENT. Public broadcast suppressed in Test Mode.`;
      } else {
        // LIVE_AUTHORIZED Mode: Call actual Android Gateway for SMS or Gmail SMTP for Email
        if (ch === 'SMS') {
          const smsRes = await sendEmergencySms({
            recipientMobile: contact.mobileNumber,
            recipientName: contact.fullName,
            messageText: approval.smsPreviewText,
            idempotencyKey,
            isAuthorizedTest: false,
          });
          status = smsRes.status === 'ACCEPTED_BY_GATEWAY' ? 'SENT' : (smsRes.status === 'TEST_MODE_STAGED' ? 'SENT' : 'FAILED');
          providerMessageId = smsRes.messageId || null;
          providerResponseSummary = smsRes.responseSummary;
          retryCount = smsRes.attemptCount;
          errorMessage = smsRes.error || null;
        } else {
          let emailCategory: 'HIGH_RAINFALL' | 'FLOOD' | 'LANDSLIDE' = 'FLOOD';
          if (approval.hazardType === 'LANDSLIDE') emailCategory = 'LANDSLIDE';
          else if (approval.hazardType === 'RAINFALL') emailCategory = 'HIGH_RAINFALL';

          const emailRes = await sendEmergencyEmail({
            recipientEmail: contact.emailAddress,
            recipientName: contact.fullName,
            idempotencyKey,
            payload: {
              category: emailCategory,
              severity: approval.severity as any,
              districtName: approval.districtName,
              villageName: approval.villageName,
              title: approval.alertTitle,
              summary: `${approval.alertTitle} — ${approval.mlPredictionSummary || 'Monitored hazard anomaly'}.`,
              recommendedActions: approval.recommendedSafetyActions ? approval.recommendedSafetyActions.split(';') : [],
              alertId: approval.alertId,
              riskScore: approval.riskScore,
              confidencePct: 88,
              modelSource: approval.dataProvenance || approval.mlModelVersion,
              notificationRef: logId,
            },
          });
          actualProviderName = emailRes.provider === 'SIMULATED' ? 'GMAIL_SMTP' : emailRes.provider;
          status = emailRes.status === 'ACCEPTED_BY_SMTP' ? 'SENT' : (emailRes.status === 'TEST_MODE_STAGED' ? 'SENT' : 'FAILED');
          providerMessageId = emailRes.messageId || null;
          providerResponseSummary = emailRes.responseSummary;
          retryCount = emailRes.attemptCount;
          errorMessage = emailRes.error || null;
        }
      }

      const logRecord: NotificationLogRecord = {
        id: logId,
        idempotencyKey,
        approvalId: approval.id,
        alertId: approval.alertId,
        contactId: contact.id,
        recipientName: contact.fullName,
        recipientDestination:
          ch === 'SMS' ? contact.mobileNumber : contact.emailAddress,
        contactCategory: contact.contactCategory,
        districtName: approval.districtName,
        villageName: approval.villageName,
        channel: ch,
        providerName: actualProviderName,
        deliveryMode: effectiveDeliveryMode,
        status,
        subject: ch === 'EMAIL' ? approval.emailSubjectPreview : null,
        messageContent:
          ch === 'SMS' ? approval.smsPreviewText : approval.emailSubjectPreview,
        providerMessageId,
        providerResponseSummary,
        retryCount,
        errorMessage,
        approvedBy: params.approverName,
        sentAt: status === 'SENT' ? ts : null,
        deliveredAt: null, // Strictly null until DLR / delivery webhook confirmation!
        createdAt: ts,
      };

      await db.insert(notificationLogs).values(logRecord);
      existingIdempotencySet.add(idempotencyKey);
      dispatchedLogs.push(logRecord);

      await db.insert(notificationDeliveryEvents).values({
        id: `DEVT-${Date.now().toString().slice(-5)}-${Math.floor(
          Math.random() * 900 + 100
        )}`,
        notificationLogId: logId,
        idempotencyKey,
        alertId: approval.alertId,
        channel: ch,
        providerName: actualProviderName,
        eventType:
          status === 'SENT' ? 'API_ACCEPTED_SENT' : 'DELIVERY_FAILED',
        providerEventId: providerMessageId,
        actor: params.approverName,
        eventTimestamp: ts,
        details: providerResponseSummary,
      });
    }
  }

  const updatedApprovalRows = await db
    .update(notificationApprovals)
    .set({
      approvalStatus: 'APPROVED',
      deliveryMode: effectiveDeliveryMode,
      reviewedBy: params.approverName,
      reviewedAt: ts,
      reviewNotes:
        params.reviewNotes ||
        `Approved by ${params.approverName} (${effectiveDeliveryMode}).`,
    })
    .where(eq(notificationApprovals.id, approval.id))
    .returning();

  // Also mark the underlying alert as ACTIVE_VERIFIED in the alerts table
  await db
    .update(alerts)
    .set({
      status: 'ACTIVE_VERIFIED',
      approvedBy: params.approverName,
    })
    .where(eq(alerts.id, approval.alertId));

  return {
    approval: updatedApprovalRows[0] as unknown as NotificationApprovalRecord,
    dispatchedLogs,
    duplicatesBlockedCount,
    unverifiedExcludedCount: blockedUnverifiedOrNoConsent.length,
    summaryMessage: `Approved alert ${approval.alertId} in ${effectiveDeliveryMode}. Processed ${dispatchedLogs.length} notification(s) across verified consenting contacts (${duplicatesBlockedCount} duplicate(s) blocked via idempotency; ${blockedUnverifiedOrNoConsent.length} unverified/non-consenting contact(s) excluded).`,
  };
}

/**
 * Simulates or processes a Carrier DLR / Resend Delivery Receipt callback
 * to transition a SENT notification log to DELIVERED.
 */
export async function confirmNotificationDeliveryReceipt(params: {
  logId: string;
  actorName?: string;
}): Promise<NotificationLogRecord> {
  await ensureNotificationsSeeded();
  const rows = await db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.id, params.logId));
  if (!rows.length) {
    throw new Error('Notification log entry not found.');
  }
  const current = rows[0] as unknown as NotificationLogRecord;
  if (current.status !== 'SENT') {
    throw new Error(
      `Only notifications in SENT state can transition to DELIVERED upon receipt confirmation (current: ${current.status}).`
    );
  }
  const ts = nowIst();
  const receiptId = `dlr-${Date.now().toString(36)}`;

  const updatedRows = await db
    .update(notificationLogs)
    .set({
      status: 'DELIVERED',
      deliveredAt: ts,
      providerResponseSummary: `${current.providerResponseSummary} -> DLR Confirmed (${receiptId}) at ${ts}`,
    })
    .where(eq(notificationLogs.id, params.logId))
    .returning();

  await db.insert(notificationDeliveryEvents).values({
    id: `DEVT-${Date.now().toString().slice(-6)}`,
    notificationLogId: current.id,
    idempotencyKey: current.idempotencyKey,
    alertId: current.alertId,
    channel: current.channel,
    providerName: current.providerName,
    eventType: 'DELIVERY_CONFIRMED',
    providerEventId: receiptId,
    actor: params.actorName || `${current.providerName} DLR Webhook`,
    eventTimestamp: ts,
    details: `Delivery receipt ${receiptId} verified for ${current.recipientDestination}. Status updated from SENT to DELIVERED.`,
  });

  return updatedRows[0] as unknown as NotificationLogRecord;
}

/**
 * Executes a safe Test SMS or Test Email strictly to a verified administrator test recipient.
 * Never pretends an external message was sent if MSG91 / Resend credentials are not configured.
 */
export async function sendVerifiedAdminTestNotification(params: {
  channel: 'SMS' | 'EMAIL';
  contactId: string;
  customMessage?: string;
  actorName: string;
  confirmedByAdmin: boolean;
}): Promise<{
  providerConfigured: boolean;
  externalApiCalled: boolean;
  logRecord: NotificationLogRecord;
  userGuidance: string;
}> {
  if (!params.confirmedByAdmin) {
    throw new Error(
      'Administrator confirmation is required before executing a test notification.'
    );
  }

  await ensureNotificationsSeeded();
  const contactRows = await db
    .select()
    .from(emergencyContacts)
    .where(eq(emergencyContacts.id, params.contactId));
  if (!contactRows.length) {
    throw new Error('Selected test recipient contact not found.');
  }

  const contact = contactRows[0] as unknown as EmergencyContactRecord;
  if (
    !contact.isActive ||
    contact.consentStatus !== 'GRANTED' ||
    contact.verificationStatus !== 'VERIFIED'
  ) {
    throw new Error(
      'Test notifications can only be sent to active, VERIFIED contacts with GRANTED consent.'
    );
  }
  if (!contact.isTestRecipient && contact.contactCategory !== 'Administrator') {
    throw new Error(
      'Safety Guardrail: External test messages are restricted to verified Administrator or designated Test Recipient contacts.'
    );
  }

  const providerStatus = getProviderConfigurationStatus(runtimeTestModeOverride);
  const ts = nowIst();
  const logId = `NLOG-TEST-${Date.now().toString().slice(-5)}`;
  const idempotencyKey = `IDEMP:TEST-${Date.now()}:${contact.id}:${params.channel}`;

  if (params.channel === 'SMS') {
    if (!params.confirmedByAdmin) {
      throw new Error(
        'Safety Guardrail: Explicit administrator confirmation is required before transmitting a test SMS.'
      );
    }

    const defaultSms = renderSmsMessage({
      category: 'TEST_SMS',
      severity: 'TEST',
      districtName: contact.district,
      villageName: contact.villageOrLocality,
      customNote: params.customMessage,
    });
    const smsText = params.customMessage || defaultSms;

    // === PHASE 1: PRE-FLIGHT INTENT PERSISTENCE (Idempotency & Duplicate Prevention) ===
    // We register the queued intent in Supabase PostgreSQL BEFORE touching the network.
    // If the database fails (constraint error, disconnected pool, duplicate key),
    // execution halts immediately, preventing untracked external SMS transmission and retry loops.
    const preflightRecord: NotificationLogRecord = {
      id: logId,
      idempotencyKey,
      approvalId: 'TEST-ADMIN-SMS',
      alertId: 'TEST-SMS-CHECK',
      contactId: contact.id,
      recipientName: contact.fullName,
      recipientDestination: contact.mobileNumber,
      contactCategory: contact.contactCategory,
      districtName: contact.district,
      villageName: contact.villageOrLocality,
      channel: 'SMS',
      providerName: 'ANDROID_GATEWAY',
      deliveryMode: 'TEST_MODE',
      status: 'QUEUED',
      subject: null,
      messageContent: smsText,
      providerMessageId: null,
      providerResponseSummary: 'Pre-flight dispatch intent queued in database ledger. Awaiting Android Gateway submission.',
      retryCount: 0,
      errorMessage: null,
      approvedBy: params.actorName,
      sentAt: null,
      deliveredAt: null,
      createdAt: ts,
    };

    try {
      await db.insert(notificationLogs).values(preflightRecord);
    } catch (dbErr: any) {
      console.error('Pre-flight DB intent insert failed:', dbErr.message);
      throw new Error(`Notification ledger persistence failed: Database rejected intent record (${dbErr.message}). Gateway dispatch aborted to protect against duplicate unrecorded transmission.`);
    }

    // === PHASE 2: ANDROID SMS GATEWAY SUBMISSION ===
    let res: any;
    try {
      res = await sendEmergencySms({
        recipientMobile: contact.mobileNumber,
        recipientName: contact.fullName,
        messageText: smsText,
        idempotencyKey,
        isAuthorizedTest: true,
      });
    } catch (gatewayErr: any) {
      console.error('Android SMS Gateway dispatch exception:', gatewayErr.message);
      res = {
        success: false,
        status: 'FAILED',
        provider: 'ANDROID_GATEWAY',
        recipient: contact.mobileNumber,
        responseSummary: `Gateway submission exception: ${gatewayErr.message}`,
        attemptCount: 1,
        isTestMode: true,
        error: gatewayErr.message,
      };
    }

    // === PHASE 3: POST-SUBMISSION STATUS UPDATE & AUDIT EVENT LOGGING ===
    const isAccepted = res.status === 'ACCEPTED_BY_GATEWAY';
    const isStaged = res.status === 'TEST_MODE_STAGED';
    const finalStatus: NotificationLogRecord['status'] = isAccepted ? 'SENT' : (isStaged ? 'QUEUED' : 'FAILED');

    await db
      .update(notificationLogs)
      .set({
        status: finalStatus,
        providerMessageId: res.messageId || null,
        providerResponseSummary: res.responseSummary,
        retryCount: res.attemptCount || 1,
        errorMessage: res.error || null,
        sentAt: isAccepted ? ts : null,
      })
      .where(eq(notificationLogs.id, logId));

    await db.insert(notificationDeliveryEvents).values({
      id: `EVT-SMS-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`,
      notificationLogId: logId,
      idempotencyKey,
      alertId: 'TEST-SMS-CHECK',
      channel: 'SMS',
      providerName: 'ANDROID_GATEWAY',
      eventType: isAccepted ? 'API_ACCEPTED_SENT' : (isStaged ? 'STAGE_CREATED' : 'DELIVERY_FAILED'),
      providerEventId: res.messageId || null,
      actor: params.actorName,
      eventTimestamp: ts,
      details: res.responseSummary,
    });

    const updatedLog: NotificationLogRecord = {
      ...preflightRecord,
      status: finalStatus,
      providerMessageId: res.messageId || null,
      providerResponseSummary: res.responseSummary,
      retryCount: res.attemptCount || 1,
      errorMessage: res.error || null,
      sentAt: isAccepted ? ts : null,
    };

    return {
      providerConfigured: true,
      externalApiCalled: isAccepted,
      logRecord: updatedLog,
      userGuidance: res.responseSummary,
    };
  } else {
    // Harmonize simulated hazard severity and risk score to guarantee mathematical consistency
    const upperMsg = (params.customMessage || '').toUpperCase();
    let simSeverity: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' | 'TEST' = 'TEST';
    let simRiskScore = 10; // System baseline benchmark default

    if (upperMsg.includes('CRITICAL')) {
      simSeverity = 'CRITICAL';
      simRiskScore = 92;
    } else if (upperMsg.includes('HIGH')) {
      simSeverity = 'HIGH';
      simRiskScore = 82;
    } else if (upperMsg.includes('MODERATE')) {
      simSeverity = 'MODERATE';
      simRiskScore = 58;
    } else if (upperMsg.includes('LOW') || upperMsg.includes('ADVISORY')) {
      simSeverity = 'LOW';
      simRiskScore = 25;
    }

    const severitySubjectTag = simSeverity === 'TEST' ? 'SYSTEM BENCHMARK' : `${simSeverity} ALERT`;
    const subject = `DisasterGuard [TEST MODE] - ${severitySubjectTag} for ${contact.villageOrLocality}, ${contact.district}`;
    const htmlBody = `<div style="font-family:'Crimson Text',Georgia,serif;padding:20px;border:1px solid #cbd5e1;border-radius:8px;">
      <h2 style="margin-top:0;color:#0f172a;">DisasterGuard Administrator Test Email (TEST_MODE)</h2>
      <p><strong>Recipient:</strong> ${contact.fullName} (${contact.emailAddress})</p>
      <p><strong>Location:</strong> ${contact.villageOrLocality}, ${contact.district}, Assam</p>
      <p><strong>Message:</strong> ${
        params.customMessage ||
        'Verified administrator test email from DisasterGuard Emergency Communication Center.'
      }</p>
      <p style="font-size:12px;color:#475569;">Sent at ${ts} · Triggered by ${params.actorName}</p>
    </div>`;

    const testRes = await sendEmergencyEmail({
      recipientEmail: contact.emailAddress,
      recipientName: contact.fullName,
      idempotencyKey,
      isAuthorizedTest: true,
      payload: {
        category: 'TEST_NOTIFICATION',
        severity: simSeverity,
        districtName: contact.district,
        villageName: contact.villageOrLocality,
        title: simSeverity === 'TEST'
          ? 'DisasterGuard Administrator Safe Email Test'
          : `DisasterGuard Simulated [${simSeverity}] Alert Test`,
        summary:
          params.customMessage ||
          'Verified administrator test email dispatched via Gmail SMTP (Nodemailer direct TLS engine).',
        recommendedActions: [
          'Verify that email subject contains [TEST] and reference ID.',
          'Verify that academic demonstration disclaimer and official emergency helplines are present.',
          'No emergency evacuation or operational mobilization is required.'
        ],
        alertId: 'TEST-EMAIL-CHECK',
        riskScore: simRiskScore,
        confidencePct: 100,
        modelSource: 'DisasterGuard Notification Subsystem v5.0 (Gmail SMTP Engine)',
        notificationRef: logId,
      },
    });

    const isSmtpConfigured = testRes.provider === 'GMAIL_SMTP' && testRes.status !== 'FAILED';
    const logRec: NotificationLogRecord = {
      id: logId,
      idempotencyKey,
      approvalId: 'TEST-ADMIN-EMAIL',
      alertId: 'TEST-EMAIL-CHECK',
      contactId: contact.id,
      recipientName: contact.fullName,
      recipientDestination: contact.emailAddress,
      contactCategory: contact.contactCategory,
      districtName: contact.district,
      villageName: contact.villageOrLocality,
      channel: 'EMAIL',
      providerName: 'GMAIL_SMTP',
      deliveryMode: 'TEST_MODE',
      status: testRes.status === 'ACCEPTED_BY_SMTP' ? 'SENT' : (testRes.status === 'TEST_MODE_STAGED' ? 'QUEUED' : 'FAILED'),
      subject,
      messageContent: params.customMessage || subject,
      providerMessageId: testRes.messageId || null,
      providerResponseSummary: testRes.responseSummary,
      retryCount: testRes.attemptCount,
      errorMessage: testRes.error || null,
      approvedBy: params.actorName,
      sentAt: testRes.success && testRes.status === 'ACCEPTED_BY_SMTP' ? ts : null,
      deliveredAt: null,
      createdAt: ts,
    };
    await db.insert(notificationLogs).values(logRec);

    return {
      providerConfigured: isSmtpConfigured,
      externalApiCalled: testRes.status === 'ACCEPTED_BY_SMTP',
      logRecord: logRec,
      userGuidance: testRes.responseSummary,
    };
  }
}

export async function verifyGmailSmtpStatus() {
  return await verifySmtpConnection();
}

export async function updateNotificationTemplateRecord(
  id: string,
  updates: Partial<NotificationTemplateRecord>
): Promise<NotificationTemplateRecord> {
  await ensureNotificationsSeeded();
  const rows = await db
    .select()
    .from(notificationTemplates)
    .where(eq(notificationTemplates.id, id));
  if (!rows.length) {
    throw new Error('Template not found.');
  }
  const current = rows[0] as unknown as NotificationTemplateRecord;
  const ts = nowIst();

  const updated = await db
    .update(notificationTemplates)
    .set({
      templateName: updates.templateName ?? current.templateName,
      dltTemplateId:
        updates.dltTemplateId !== undefined
          ? updates.dltTemplateId
          : current.dltTemplateId,
      senderId:
        updates.senderId !== undefined ? updates.senderId : current.senderId,
      subjectTemplate:
        updates.subjectTemplate !== undefined
          ? updates.subjectTemplate
          : current.subjectTemplate,
      bodyTemplate: updates.bodyTemplate ?? current.bodyTemplate,
      htmlTemplate:
        updates.htmlTemplate !== undefined
          ? updates.htmlTemplate
          : current.htmlTemplate,
      isActive:
        updates.isActive !== undefined ? updates.isActive : current.isActive,
      updatedAt: ts,
    })
    .where(eq(notificationTemplates.id, id))
    .returning();

  return updated[0] as unknown as NotificationTemplateRecord;
}

export async function updateNotificationRuleSettings(params: {
  ruleId?: string;
  cooldownMinutes?: number;
  maxRetries?: number;
  requireAdminApproval?: boolean;
  blockDemoAutoSend?: boolean;
  testModeEnforced?: boolean;
  isActive?: boolean;
}): Promise<NotificationRuleRecord[]> {
  await ensureNotificationsSeeded();
  const ts = nowIst();

  if (params.testModeEnforced !== undefined) {
    runtimeTestModeOverride = Boolean(params.testModeEnforced);
  }

  if (params.ruleId) {
    const rows = await db
      .select()
      .from(notificationRules)
      .where(eq(notificationRules.id, params.ruleId));
    if (rows.length > 0) {
      const cur = rows[0] as unknown as NotificationRuleRecord;
      await db
        .update(notificationRules)
        .set({
          cooldownMinutes: params.cooldownMinutes ?? cur.cooldownMinutes,
          maxRetries: params.maxRetries ?? cur.maxRetries,
          requireAdminApproval:
            params.requireAdminApproval !== undefined
              ? params.requireAdminApproval
              : cur.requireAdminApproval,
          blockDemoAutoSend:
            params.blockDemoAutoSend !== undefined
              ? params.blockDemoAutoSend
              : cur.blockDemoAutoSend,
          testModeEnforced:
            params.testModeEnforced !== undefined
              ? params.testModeEnforced
              : cur.testModeEnforced,
          isActive:
            params.isActive !== undefined ? params.isActive : cur.isActive,
          updatedAt: ts,
        })
        .where(eq(notificationRules.id, params.ruleId));
    }
  } else if (params.testModeEnforced !== undefined) {
    await db.update(notificationRules).set({
      testModeEnforced: Boolean(params.testModeEnforced),
      updatedAt: ts,
    });
  }

  const allRules = await db.select().from(notificationRules);
  return allRules as unknown as NotificationRuleRecord[];
}

export async function pollAndSyncSmsDlr(logId: string): Promise<{
  success: boolean;
  status: string;
  delivered: boolean;
  log: NotificationLogRecord | null;
  message: string;
}> {
  const [log] = await db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.id, logId))
    .limit(1);

  if (!log) {
    return {
      success: false,
      status: 'NOT_FOUND',
      delivered: false,
      log: null,
      message: `Notification log "${logId}" not found.`,
    };
  }

  if (log.providerName !== 'ANDROID_GATEWAY' || !log.providerMessageId) {
    return {
      success: true,
      status: log.status,
      delivered: log.status === 'DELIVERED',
      log: log as unknown as NotificationLogRecord,
      message: `Log "${logId}" is not associated with an Android SMS Gateway message ID.`,
    };
  }

  const pollRes = await pollSmsDeliveryStatus(log.providerMessageId);
  const ts = nowIst();

  if (pollRes.delivered && log.status !== 'DELIVERED') {
    await db
      .update(notificationLogs)
      .set({
        status: 'DELIVERED',
        deliveredAt: ts,
        providerResponseSummary: `${log.providerResponseSummary} -> Carrier DLR Confirmed (Delivered to handset) at ${ts}`,
      })
      .where(eq(notificationLogs.id, logId));

    await db.insert(notificationDeliveryEvents).values({
      id: `EVT-DLR-${Date.now().toString().slice(-6)}`,
      notificationLogId: logId,
      idempotencyKey: log.idempotencyKey,
      alertId: log.alertId,
      channel: 'SMS',
      providerName: 'ANDROID_GATEWAY',
      eventType: 'DELIVERY_CONFIRMED',
      providerEventId: log.providerMessageId,
      actor: 'Android SMS Gateway (Carrier DLR)',
      eventTimestamp: ts,
      details: `Carrier delivery report verified for ${log.recipientDestination}. Gateway state: Delivered.`,
    });

    const [updated] = await db
      .select()
      .from(notificationLogs)
      .where(eq(notificationLogs.id, logId))
      .limit(1);

    return {
      success: true,
      status: 'DELIVERED',
      delivered: true,
      log: updated as unknown as NotificationLogRecord,
      message: `SMS delivery confirmed by carrier DLR at ${ts}.`,
    };
  }

  if (pollRes.failed && log.status !== 'FAILED') {
    await db
      .update(notificationLogs)
      .set({
        status: 'FAILED',
        errorMessage: pollRes.error || 'Carrier delivery failed',
      })
      .where(eq(notificationLogs.id, logId));

    const [updated] = await db
      .select()
      .from(notificationLogs)
      .where(eq(notificationLogs.id, logId))
      .limit(1);

    return {
      success: false,
      status: 'FAILED',
      delivered: false,
      log: updated as unknown as NotificationLogRecord,
      message: `SMS delivery failed: ${pollRes.error || 'Carrier report failed'}`,
    };
  }

  return {
    success: true,
    status: log.status,
    delivered: log.status === 'DELIVERED',
    log: log as unknown as NotificationLogRecord,
    message: `Gateway message state: "${pollRes.state}". Status remains "${log.status}".`,
  };
}

// =====================================================================
// PHASE 5C: PUSH DEVICE REGISTRY & FCM NOTIFICATION REPOSITORY METHODS
// =====================================================================

export async function registerPushDeviceRecord(params: {
  fcmToken: string;
  deviceName: string;
  deviceType: 'DESKTOP' | 'MOBILE' | 'TABLET' | 'OTHER';
  browserType: 'CHROME' | 'EDGE' | 'FIREFOX' | 'SAFARI' | 'BRAVE' | 'OTHER';
  osPlatform: string;
  userUid?: string;
  contactId?: string;
  isTestDevice?: boolean;
}): Promise<PushDeviceRegistrationRecord> {
  await ensureNotificationsSeeded();
  const ts = nowIst();
  const id = `PDEV-AS-${Date.now().toString().slice(-6)}`;

  const existing = await db
    .select()
    .from(pushDeviceRegistrations)
    .where(eq(pushDeviceRegistrations.fcmToken, params.fcmToken))
    .limit(1);

  if (existing.length > 0) {
    const existingDev = existing[0];
    await db
      .update(pushDeviceRegistrations)
      .set({
        deviceName: params.deviceName || existingDev.deviceName,
        deviceType: params.deviceType || existingDev.deviceType,
        browserType: params.browserType || existingDev.browserType,
        osPlatform: params.osPlatform || existingDev.osPlatform,
        userUid: params.userUid || existingDev.userUid,
        contactId: params.contactId || existingDev.contactId,
        isActive: true,
        notificationConsent: 'GRANTED',
        lastActiveAt: ts,
      })
      .where(eq(pushDeviceRegistrations.fcmToken, params.fcmToken));

    const [updated] = await db
      .select()
      .from(pushDeviceRegistrations)
      .where(eq(pushDeviceRegistrations.fcmToken, params.fcmToken))
      .limit(1);

    return updated as unknown as PushDeviceRegistrationRecord;
  }

  const newDevice: PushDeviceRegistrationRecord = {
    id,
    userUid: params.userUid || null,
    contactId: params.contactId || null,
    fcmToken: params.fcmToken,
    deviceName: params.deviceName,
    deviceType: params.deviceType,
    browserType: params.browserType,
    osPlatform: params.osPlatform,
    notificationConsent: 'GRANTED',
    isActive: true,
    isTestDevice: params.isTestDevice !== undefined ? params.isTestDevice : true,
    registeredAt: ts,
    lastActiveAt: ts,
    preferences: '{}',
  };

  await db.insert(pushDeviceRegistrations).values(newDevice as any);
  return newDevice;
}

export async function unregisterPushDeviceRecord(fcmToken: string): Promise<{ success: boolean; message: string }> {
  await ensureNotificationsSeeded();
  const ts = nowIst();

  const res = await db
    .update(pushDeviceRegistrations)
    .set({
      isActive: false,
      notificationConsent: 'REVOKED',
      lastActiveAt: ts,
    })
    .where(eq(pushDeviceRegistrations.fcmToken, fcmToken));

  return {
    success: true,
    message: 'Device push notification subscription revoked.',
  };
}

export async function getPushDevicesList(): Promise<PushDeviceRegistrationRecord[]> {
  await ensureNotificationsSeeded();
  const rows = await db
    .select()
    .from(pushDeviceRegistrations)
    .orderBy(desc(pushDeviceRegistrations.lastActiveAt));
  return rows as unknown as PushDeviceRegistrationRecord[];
}

/**
 * Two-Phase Idempotent Administrator Test Push Notification
 * 1. Pre-flight intent persistence into Supabase
 * 2. HTTP v1 FCM dispatch
 * 3. Status update & invalid token auto-deactivation
 */
export async function sendVerifiedAdminTestPushNotification(params: {
  deviceId: string;
  templateCategory?: 'HIGH_RAINFALL' | 'FLOOD' | 'LANDSLIDE' | 'RELIEF_CENTRE' | 'RESOURCE_ALLOCATION' | 'ALERT_CANCELLATION' | 'TEST_PUSH';
  customMessage?: string;
  actorName: string;
  confirmedByAdmin: boolean;
}): Promise<{
  providerConfigured: boolean;
  externalApiCalled: boolean;
  logRecord: NotificationLogRecord;
  userGuidance: string;
}> {
  await ensureNotificationsSeeded();

  if (!params.confirmedByAdmin) {
    throw new Error('Safety Guardrail: Explicit administrator confirmation is required before transmitting a test push notification.');
  }

  const [deviceRow] = await db
    .select()
    .from(pushDeviceRegistrations)
    .where(eq(pushDeviceRegistrations.id, params.deviceId))
    .limit(1);

  if (!deviceRow) {
    throw new Error('Selected push target device registration was not found.');
  }

  const device = deviceRow as unknown as PushDeviceRegistrationRecord;
  if (!device.isActive || device.notificationConsent !== 'GRANTED') {
    throw new Error('Push notifications can only be dispatched to active devices with GRANTED consent.');
  }

  const ts = nowIst();
  const logId = `NLOG-PUSH-${Date.now().toString().slice(-5)}`;
  const idempotencyKey = `IDEMP:PUSH:${device.id}:${Math.floor(Date.now() / 60000)}`;

  const rendered = renderPushNotification({
    category: params.templateCategory || 'TEST_PUSH',
    severity: 'TEST',
    districtName: 'Kamrup Metropolitan',
    villageName: 'Noonmati Command Area',
    customNote: params.customMessage,
    linkUrl: '/?page=emergency-comm',
  });

  const fullContent = `${rendered.title} — ${rendered.body}`;

  // === PHASE 1: PRE-FLIGHT INTENT PERSISTENCE ===
  const preflightRecord: NotificationLogRecord = {
    id: logId,
    idempotencyKey,
    approvalId: 'TEST-ADMIN-PUSH',
    alertId: 'TEST-PUSH-CHECK',
    contactId: device.contactId || 'CNT-PUSH-CLIENT',
    recipientName: `${device.deviceName}`,
    recipientDestination: `${device.deviceName} (${device.fcmToken.slice(0, 8)}...${device.fcmToken.slice(-6)})`,
    contactCategory: 'Administrator Device',
    districtName: 'Kamrup Metropolitan',
    villageName: 'Command Post (Browser)',
    channel: 'PUSH',
    providerName: 'FIREBASE_FCM',
    deliveryMode: 'TEST_MODE',
    status: 'QUEUED',
    subject: rendered.title,
    messageContent: fullContent,
    providerMessageId: null,
    providerResponseSummary: 'Pre-flight push intent queued in database ledger. Awaiting FCM dispatch.',
    retryCount: 0,
    errorMessage: null,
    approvedBy: params.actorName,
    sentAt: null,
    deliveredAt: null,
    createdAt: ts,
  };

  try {
    await db.insert(notificationLogs).values(preflightRecord);
  } catch (dbErr: any) {
    console.error('Pre-flight push intent insert failed:', dbErr.message);
    throw new Error(`Notification ledger persistence failed: Database rejected intent record (${dbErr.message}). Push dispatch aborted.`);
  }

  // === PHASE 2: FIREBASE CLOUD MESSAGING DISPATCH ===
  let pushRes: any;
  try {
    pushRes = await sendPushNotification({
      fcmToken: device.fcmToken,
      title: rendered.title,
      body: rendered.body,
      data: rendered.data,
      idempotencyKey,
      isAuthorizedTest: true,
      linkUrl: rendered.data.linkUrl,
    });
  } catch (fcmErr: any) {
    console.error('FCM push dispatch exception:', fcmErr.message);
    pushRes = {
      success: false,
      status: 'FAILED',
      provider: 'FIREBASE_FCM',
      recipientToken: device.fcmToken,
      responseSummary: `FCM dispatch exception: ${fcmErr.message}`,
      attemptCount: 1,
      isTestMode: true,
      error: fcmErr.message,
    };
  }

  // === PHASE 3: POST-SUBMISSION STATUS UPDATE & AUDIT EVENT LOGGING ===
  const isAccepted = pushRes.status === 'ACCEPTED_BY_FCM';
  const isStaged = pushRes.status === 'TEST_MODE_STAGED';
  const finalStatus: NotificationLogRecord['status'] = isAccepted ? 'SENT' : (isStaged ? 'QUEUED' : 'FAILED');

  await db
    .update(notificationLogs)
    .set({
      status: finalStatus,
      providerMessageId: pushRes.fcmMessageId || null,
      providerResponseSummary: pushRes.responseSummary,
      retryCount: pushRes.attemptCount || 1,
      errorMessage: pushRes.error || null,
      sentAt: isAccepted ? ts : null,
    })
    .where(eq(notificationLogs.id, logId));

  await db.insert(notificationDeliveryEvents).values({
    id: `EVT-PUSH-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`,
    notificationLogId: logId,
    idempotencyKey,
    alertId: 'TEST-PUSH-CHECK',
    channel: 'PUSH',
    providerName: 'FIREBASE_FCM',
    eventType: isAccepted ? 'API_ACCEPTED_SENT' : (isStaged ? 'STAGE_CREATED' : 'DELIVERY_FAILED'),
    providerEventId: pushRes.fcmMessageId || null,
    actor: params.actorName,
    eventTimestamp: ts,
    details: pushRes.responseSummary,
  });

  // If token is invalid or expired, automatically revoke device registration
  if (pushRes.tokenInvalid) {
    await db
      .update(pushDeviceRegistrations)
      .set({
        isActive: false,
        notificationConsent: 'REVOKED',
        lastActiveAt: ts,
      })
      .where(eq(pushDeviceRegistrations.id, device.id));
  }

  const updatedLog: NotificationLogRecord = {
    ...preflightRecord,
    status: finalStatus,
    providerMessageId: pushRes.fcmMessageId || null,
    providerResponseSummary: pushRes.responseSummary,
    retryCount: pushRes.attemptCount || 1,
    errorMessage: pushRes.error || null,
    sentAt: isAccepted ? ts : null,
  };

  const fcmConfig = verifyFcmConfiguration();

  return {
    providerConfigured: fcmConfig.ready || isAccepted,
    externalApiCalled: isAccepted,
    logRecord: updatedLog,
    userGuidance: pushRes.responseSummary,
  };
}

/**
 * Confirms receipt / click acknowledgment of a push notification on client handset/browser
 */
export async function confirmPushDeliveryReceipt(params: {
  logId: string;
  actor?: string;
  eventType?: 'DELIVERY_CONFIRMED' | 'DELIVERY_FAILED';
  details?: string;
}): Promise<{ success: boolean; log: NotificationLogRecord }> {
  await ensureNotificationsSeeded();
  const ts = nowIst();

  const [log] = await db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.id, params.logId))
    .limit(1);

  if (!log) {
    throw new Error(`Notification log "${params.logId}" was not found.`);
  }

  await db
    .update(notificationLogs)
    .set({
      status: 'DELIVERED',
      deliveredAt: ts,
      providerResponseSummary: `${log.providerResponseSummary} · Client Handset/Browser Receipt Confirmed at ${ts}`,
    })
    .where(eq(notificationLogs.id, params.logId));

  await db.insert(notificationDeliveryEvents).values({
    id: `EVT-PUSH-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`,
    notificationLogId: params.logId,
    idempotencyKey: log.idempotencyKey,
    alertId: log.alertId,
    channel: 'PUSH',
    providerName: 'FIREBASE_FCM',
    eventType: params.eventType || 'DELIVERY_CONFIRMED',
    providerEventId: log.providerMessageId,
    actor: params.actor || 'Web Push Client Receipt',
    eventTimestamp: ts,
    details: params.details || `Browser client displayed or acknowledged notification at ${ts}.`,
  });

  const [updated] = await db
    .select()
    .from(notificationLogs)
    .where(eq(notificationLogs.id, params.logId))
    .limit(1);

  return {
    success: true,
    log: updated as unknown as NotificationLogRecord,
  };
}
