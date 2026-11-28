import { getMessaging, getToken, onMessage, isSupported, deleteToken } from 'firebase/messaging';
import { initializeApp, getApps } from 'firebase/app';
import pushFirebaseConfig from '../../firebase-push-config.json';
import { PushDeviceRegistrationRecord, DeviceType, BrowserType, PushConsentStatus } from '../types/disaster.ts';

export const PUSH_CLIENT_APP_NAME = 'disasterguard-push';

export function getPushClientApp() {
  const existing = getApps().find((a) => a.name === PUSH_CLIENT_APP_NAME);
  if (existing) return existing;
  return initializeApp(pushFirebaseConfig, PUSH_CLIENT_APP_NAME);
}

export interface BrowserPushSupportInfo {
  supported: boolean;
  hasNotification: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  permission: NotificationPermission | 'unsupported';
  isSecureContext: boolean;
}

export function detectBrowserCapabilities(): BrowserPushSupportInfo {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      hasNotification: false,
      hasServiceWorker: false,
      hasPushManager: false,
      permission: 'unsupported',
      isSecureContext: false,
    };
  }

  const hasNotification = 'Notification' in window;
  const hasServiceWorker = 'serviceWorker' in navigator;
  const hasPushManager = 'PushManager' in window;
  const isSecureContext = window.isSecureContext || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  const supported = hasNotification && hasServiceWorker && hasPushManager && isSecureContext;

  return {
    supported,
    hasNotification,
    hasServiceWorker,
    hasPushManager,
    permission: hasNotification ? Notification.permission : 'unsupported',
    isSecureContext,
  };
}

export function detectDeviceAndBrowserMetadata(): {
  deviceType: DeviceType;
  browserType: BrowserType;
  osPlatform: string;
  deviceName: string;
} {
  if (typeof window === 'undefined') {
    return {
      deviceType: 'DESKTOP',
      browserType: 'CHROME',
      osPlatform: 'Unknown OS',
      deviceName: 'Unknown Device',
    };
  }

  const ua = navigator.userAgent;
  let deviceType: DeviceType = 'DESKTOP';
  if (/iPad|Tablet|PlayBook/i.test(ua)) {
    deviceType = 'TABLET';
  } else if (/Mobi|Android|iPhone|iPod/i.test(ua)) {
    deviceType = 'MOBILE';
  }

  let browserType: BrowserType = 'OTHER';
  if (/Edg/i.test(ua)) {
    browserType = 'EDGE';
  } else if (/Chrome|CriOS/i.test(ua)) {
    browserType = 'CHROME';
  } else if (/Firefox|FxiOS/i.test(ua)) {
    browserType = 'FIREFOX';
  } else if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) {
    browserType = 'SAFARI';
  }

  let osPlatform = 'Unknown OS';
  if (/Windows NT 10.0/i.test(ua)) osPlatform = 'Windows 10/11';
  else if (/Windows/i.test(ua)) osPlatform = 'Windows';
  else if (/Android (\d+(\.\d+)?)/i.test(ua)) {
    const match = ua.match(/Android (\d+(\.\d+)?)/i);
    osPlatform = match ? `Android ${match[1]}` : 'Android';
  } else if (/Macintosh|Mac OS X/i.test(ua)) osPlatform = 'macOS';
  else if (/Linux/i.test(ua)) osPlatform = 'Linux';
  else if (/iPhone|iPad|iPod/i.test(ua)) osPlatform = 'iOS';

  const deviceName = `${osPlatform} · ${browserType.charAt(0) + browserType.slice(1).toLowerCase()} (${deviceType})`;

  return {
    deviceType,
    browserType,
    osPlatform,
    deviceName,
  };
}

/**
 * Registers the service worker and retrieves an FCM registration token
 */
export async function registerBrowserForPushNotifications(options?: {
  vapidKey?: string;
  userUid?: string;
  contactId?: string;
}): Promise<{
  success: boolean;
  fcmToken?: string;
  deviceRecord?: PushDeviceRegistrationRecord;
  permission: NotificationPermission;
  error?: string;
}> {
  const caps = detectBrowserCapabilities();
  if (!caps.supported) {
    return {
      success: false,
      permission: caps.permission === 'unsupported' ? 'denied' : caps.permission,
      error: 'Browser does not support Web Push notifications (requires Notification, ServiceWorker, and Secure Context).',
    };
  }

  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      return {
        success: false,
        permission: perm,
        error: `Notification permission was ${perm}. You must allow notifications in browser settings to receive alerts.`,
      };
    }

    const supported = await isSupported();
    if (!supported) {
      return {
        success: false,
        permission: perm,
        error: 'Firebase Messaging is not supported in this browser environment.',
      };
    }

    // Register service worker
    const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;

    const messaging = getMessaging(getPushClientApp());
    const vapidKey = (
      options?.vapidKey ||
      (import.meta as any).env?.VITE_FIREBASE_VAPID_PUBLIC_KEY ||
      ''
    ).trim();

    if (!vapidKey) {
      // VAPID key is required by Firebase SDK to generate valid web push subscription
      return {
        success: false,
        permission: perm,
        error: 'Missing VAPID Public Key: Please configure VITE_FIREBASE_VAPID_PUBLIC_KEY in .env to obtain FCM browser tokens.',
      };
    }

    const fcmToken = await getToken(messaging, {
      serviceWorkerRegistration: reg,
      vapidKey,
    });

    if (!fcmToken) {
      return {
        success: false,
        permission: perm,
        error: 'Failed to retrieve FCM registration token from Firebase servers.',
      };
    }

    const meta = detectDeviceAndBrowserMetadata();

    // Register with DisasterGuard backend
    const res = await fetch('/api/notifications/push/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fcmToken,
        deviceName: meta.deviceName,
        deviceType: meta.deviceType,
        browserType: meta.browserType,
        osPlatform: meta.osPlatform,
        userUid: options?.userUid,
        contactId: options?.contactId,
        isTestDevice: true,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      return {
        success: false,
        fcmToken,
        permission: perm,
        error: data.error || 'Server rejected push device registration.',
      };
    }

    return {
      success: true,
      fcmToken,
      deviceRecord: data.device,
      permission: perm,
    };
  } catch (err: any) {
    return {
      success: false,
      permission: Notification.permission,
      error: err.message || 'Push registration failed.',
    };
  }
}

/**
 * Unsubscribes current browser device from push notifications
 */
export async function unregisterBrowserPushDevice(fcmToken: string): Promise<{ success: boolean; error?: string }> {
  try {
    if ('serviceWorker' in navigator) {
      const messaging = getMessaging(getPushClientApp());
      await deleteToken(messaging).catch(() => {});
    }

    const res = await fetch('/api/notifications/push/unregister', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fcmToken }),
    });

    const data = await res.json();
    return { success: res.ok, error: data.error };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Subscribes to foreground push notifications
 */
export function subscribeToForegroundNotifications(
  onNotification: (payload: { title: string; body: string; alertId?: string; linkUrl?: string }) => void
): () => void {
  let unsubscribe = () => {};

  isSupported()
    .then((supported) => {
      if (!supported) return;
      const messaging = getMessaging(getPushClientApp());
      unsubscribe = onMessage(messaging, (payload) => {
        console.log('[DisasterGuard Client] Foreground push message received:', payload);
        const title = payload.notification?.title || payload.data?.title || 'DisasterGuard Early Warning';
        const body = payload.notification?.body || payload.data?.body || 'New alert bulletin received.';
        const alertId = payload.data?.alertId;
        const linkUrl = payload.data?.linkUrl || payload.fcmOptions?.link;

        onNotification({ title, body, alertId, linkUrl });
      });
    })
    .catch((err) => {
      console.warn('Foreground messaging subscription error:', err);
    });

  return () => unsubscribe();
}
