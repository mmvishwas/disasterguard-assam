/**
 * DisasterGuard Service Worker for Firebase Cloud Messaging (Web Push)
 * Handles background push notifications, badge/icon displays, and deep link navigation on click.
 */

/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/10.14.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.0/firebase-messaging-compat.js');

// Firebase Project Credentials for Service Worker (DisasterGuard Push Project: disasterguard-10404)
const firebaseConfig = {
  projectId: "disasterguard-10404",
  appId: "1:13608789739:web:f32f8dad47e7ca44f340ae",
  apiKey: "AIzaSyDcARwy1MGgSmeam-lSRaKNrZQ42qDsAzw",
  authDomain: "disasterguard-10404.firebaseapp.com",
  storageBucket: "disasterguard-10404.firebasestorage.app",
  messagingSenderId: "13608789739",
};

firebase.initializeApp(firebaseConfig);

let messaging = null;
try {
  messaging = firebase.messaging();
} catch (e) {
  console.warn('[DisasterGuard SW] Firebase messaging compat init error:', e);
}

// Background message handler via Firebase SDK
if (messaging) {
  messaging.onBackgroundMessage((payload) => {
    console.log('[DisasterGuard SW] Received background FCM message:', payload);
    const notificationTitle = payload.notification?.title || payload.data?.title || 'DisasterGuard Emergency Alert';
    const notificationOptions = {
      body: payload.notification?.body || payload.data?.body || 'Important disaster alert update received.',
      icon: payload.notification?.icon || '/favicon.ico',
      badge: '/favicon.ico',
      tag: payload.data?.tag || `dg-alert-${Date.now()}`,
      data: {
        linkUrl: payload.data?.linkUrl || payload.fcmOptions?.link || '/?page=emergency-comm',
        alertId: payload.data?.alertId,
      },
      requireInteraction: false,
    };

    return self.registration.showNotification(notificationTitle, notificationOptions);
  });
}

// Native Web Push Event Fallback
self.addEventListener('push', (event) => {
  if (!event.data) return;

  try {
    const raw = event.data.json();
    console.log('[DisasterGuard SW] Native push payload:', raw);

    const title = raw.notification?.title || raw.data?.title || 'DisasterGuard Early Warning';
    const body = raw.notification?.body || raw.data?.body || 'New alert bulletin received.';
    const options = {
      body,
      icon: '/favicon.ico',
      badge: '/favicon.ico',
      tag: raw.data?.tag || 'dg-notification',
      data: {
        linkUrl: raw.data?.linkUrl || raw.fcmOptions?.link || '/?page=emergency-comm',
        alertId: raw.data?.alertId,
      },
    };

    event.waitUntil(self.registration.showNotification(title, options));
  } catch (err) {
    // If text payload
    const text = event.data.text();
    event.waitUntil(
      self.registration.showNotification('DisasterGuard Early Warning', {
        body: text,
        icon: '/favicon.ico',
      })
    );
  }
});

// Notification Click Handler - Focuses existing tab or navigates to target link
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.linkUrl || '/?page=emergency-comm';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
