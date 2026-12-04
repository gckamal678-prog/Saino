
/* Saino Service Worker — Web Push notifications */
"use strict";

const APP_NAME = "Saino";
const DEFAULT_ICON = "/assets/images/saino-icon-192.png";
const DEFAULT_BADGE = "/assets/images/saino-icon-192.png";

self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

function parsePushPayload(event) {
  if (!event.data) return {};

  try {
    return event.data.json();
  } catch (_) {
    try {
      return { body: event.data.text() };
    } catch (_) {
      return {};
    }
  }
}

function safeNotificationUrl(value) {
  try {
    const url = new URL(value || "/", self.location.origin);

    return url.origin === self.location.origin
      ? url.href
      : self.location.origin + "/";
  } catch (_) {
    return self.location.origin + "/";
  }
}

async function hasVisibleAppWindow() {
  try {
    const windows = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    });

    return windows.some(client => {
      try {
        return (
          new URL(client.url).origin === self.location.origin &&
          client.visibilityState === "visible"
        );
      } catch (_) {
        return false;
      }
    });
  } catch (error) {
    console.warn("Saino: Could not check visible app windows:", error);
    return false;
  }
}

self.addEventListener("push", event => {
  event.waitUntil((async () => {
    // एप खुला र देखिइरहेको छ भने Realtime ले foreground alert सम्हाल्छ।
    // System notification थप्दा दोहोरो आवाज आउन सक्छ।
    if (await hasVisibleAppWindow()) {
      return;
    }

    const payload = parsePushPayload(event);

    const title = String(
      payload.title ||
      payload.notification?.title ||
      APP_NAME
    ).slice(0, 100);

    const body = String(
      payload.body ||
      payload.text ||
      payload.notification?.body ||
      "तपाईंलाई नयाँ सूचना आएको छ।"
    ).slice(0, 240);

    const targetUrl = safeNotificationUrl(
      payload.url ||
      payload.data?.url ||
      payload.notification?.data?.url ||
      "/"
    );

    const tag = String(
      payload.tag ||
      payload.data?.tag ||
      payload.notification?.tag ||
      "saino-notification"
    ).slice(0, 120);

    const options = {
      body,
      icon: payload.icon || DEFAULT_ICON,
      badge: payload.badge || DEFAULT_BADGE,
      tag,
      renotify: false,
      timestamp: Date.now(),
      data: {
        url: targetUrl,
        notificationId:
          payload.notificationId ||
          payload.data?.notificationId ||
          null
      }
    };

    if (Array.isArray(payload.vibrate)) {
      options.vibrate = payload.vibrate
        .slice(0, 8)
        .map(value =>
          Math.max(0, Math.min(1000, Number(value) || 0))
        );
    } else {
      options.vibrate = [180, 80, 180];
    }

    if (payload.requireInteraction === true) {
      options.requireInteraction = true;
    }

    await self.registration.showNotification(title, options);
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();

  if (event.action === "dismiss") return;

  const targetUrl = safeNotificationUrl(
    event.notification.data?.url || "/"
  );

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    });

    for (const client of windows) {
      if (
        new URL(client.url).origin !== self.location.origin
      ) {
        continue;
      }

      try {
        if (
          "navigate" in client &&
          client.url !== targetUrl
        ) {
          await client.navigate(targetUrl);
        }

        await client.focus();

        if ("postMessage" in client) {
          client.postMessage({
            type: "SAINO_NOTIFICATION_CLICK",
            notificationId:
              event.notification.data?.notificationId || null,
            url: targetUrl
          });
        }

        return;
      } catch (_) {
        // Try opening a new same-origin app window.
      }
    }

    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});

self.addEventListener("notificationclose", () => {
  // Reserved for future notification analytics.
});
