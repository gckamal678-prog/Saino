
/* =========================================================
   SAINO — VERSION CONTROLLED SERVICE WORKER
   Version: 5.4.7

   FEATURES:
   - Version-based app cache
   - User-approved app updates
   - Old cache cleanup
   - Offline app shell
   - Push notifications
   - Background message delivery acknowledgement
   - Notification click navigation
========================================================= */

"use strict";

const SAINO_APP_VERSION = "5.4.7";

const APP_NAME = "Saino";
const CACHE_PREFIX = "saino-app-shell-";
const CACHE_NAME = CACHE_PREFIX + SAINO_APP_VERSION;

const APP_SCOPE_URL = new URL(self.registration.scope);
const APP_INDEX_URL = new URL(
  "index.html",
  self.registration.scope
).href;

const DEFAULT_ICON = new URL(
  "assets/images/saino-icon-192.png",
  self.registration.scope
).href;

const DEFAULT_BADGE = DEFAULT_ICON;

const PUSH_ACK_URL =
  "https://sacyjxnobzunrwzxhwjs.supabase.co/functions/v1/push-send";

/* =========================================================
   URL HELPERS
========================================================= */

function isInsideAppScope(url) {
  return (
    url.origin === APP_SCOPE_URL.origin &&
    url.pathname.startsWith(APP_SCOPE_URL.pathname)
  );
}

function safeAppUrl(value) {
  try {
    const url = new URL(
      value || APP_SCOPE_URL.href,
      APP_SCOPE_URL.origin
    );

    return isInsideAppScope(url)
      ? url.href
      : APP_SCOPE_URL.href;
  } catch (_) {
    return APP_SCOPE_URL.href;
  }
}

function safeAppAsset(value, fallback) {
  try {
    const url = new URL(
      value || fallback,
      APP_SCOPE_URL.origin
    );

    return isInsideAppScope(url)
      ? url.href
      : fallback;
  } catch (_) {
    return fallback;
  }
}

/* =========================================================
   APP SHELL DISCOVERY
========================================================= */

function getShellUrls(html) {
  const urls = new Set([
    APP_SCOPE_URL.href,
    APP_INDEX_URL,
    new URL(
      "manifest.json",
      self.registration.scope
    ).href
  ]);

  const pattern =
    /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi;

  let match;

  while ((match = pattern.exec(html))) {
    const value = match[1].trim();

    if (
      !value ||
      value.startsWith("#") ||
      value.startsWith("data:") ||
      value.startsWith("javascript:")
    ) {
      continue;
    }

    try {
      const url = new URL(value, APP_INDEX_URL);
      url.hash = "";

      if (
        (url.protocol === "http:" ||
          url.protocol === "https:") &&
        isInsideAppScope(url)
      ) {
        urls.add(url.href);
      }
    } catch (_) {
      // Invalid optional URL skip.
    }
  }

  return [...urls];
}

/* =========================================================
   CACHE NEW APP VERSION
========================================================= */

async function cacheShellForThisVersion() {
  const cache = await caches.open(CACHE_NAME);

  if (await cache.match(APP_INDEX_URL)) {
    return;
  }

  const indexResponse = await fetch(APP_INDEX_URL, {
    cache: "reload"
  });

  if (!indexResponse.ok) {
    throw new Error(
      "Saino index download failed: " +
      indexResponse.status
    );
  }

  const html = await indexResponse.clone().text();
  const urls = getShellUrls(html);

  for (const url of urls) {
    if (
      url === APP_INDEX_URL ||
      url === APP_SCOPE_URL.href
    ) {
      continue;
    }

    const response = await fetch(url, {
      cache: "reload"
    });

    if (!response.ok) {
      const pathname = new URL(url).pathname;

      if (
        /\.(?:js|css)$/i.test(pathname) ||
        pathname.endsWith("manifest.json")
      ) {
        throw new Error(
          "Required Saino file failed: " +
          pathname +
          " (" +
          response.status +
          ")"
        );
      }

      continue;
    }

    await cache.put(url, response);
  }

  await cache.put(
    APP_INDEX_URL,
    indexResponse.clone()
  );

  await cache.put(
    APP_SCOPE_URL.href,
    indexResponse.clone()
  );
}

/* =========================================================
   NOTIFY OPEN APP ABOUT UPDATE
========================================================= */

async function notifyClientsUpdateReady() {
  const windows = await self.clients.matchAll({
    type: "window",
    includeUncontrolled: true
  });

  for (const client of windows) {
    client.postMessage({
      type: "SAINO_UPDATE_READY",
      version: SAINO_APP_VERSION
    });
  }
}

/* =========================================================
   INSTALL
========================================================= */

self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      await cacheShellForThisVersion();
      await notifyClientsUpdateReady();
    })()
  );
});

/* =========================================================
   USER APPROVES UPDATE
========================================================= */

self.addEventListener("message", event => {
  if (
    event.data?.type === "SAINO_SKIP_WAITING"
  ) {
    event.waitUntil(
      self.skipWaiting()
    );
  }
});

/* =========================================================
   ACTIVATE NEW VERSION
========================================================= */

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter(name =>
            name.startsWith(CACHE_PREFIX) &&
            name !== CACHE_NAME
          )
          .map(name => caches.delete(name))
      );

      await self.clients.claim();
    })()
  );
});

/* =========================================================
   FETCH — CACHE FIRST
========================================================= */

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  if (!isInsideAppScope(url)) {
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);

      if (cached) {
        return cached;
      }

      if (request.mode === "navigate") {
        const shell =
          await cache.match(APP_INDEX_URL) ||
          await cache.match(APP_SCOPE_URL.href);

        if (shell) {
          return shell;
        }
      }

      try {
        return await fetch(request);
      } catch (_) {
        return new Response(
          "Saino is offline. Please reconnect and try again.",
          {
            status: 503,
            statusText: "Offline",
            headers: {
              "Content-Type": "text/plain; charset=utf-8"
            }
          }
        );
      }
    })()
  );
});

/* =========================================================
   PUSH PAYLOAD
========================================================= */

async function parsePushPayload(event) {
  if (!event.data) {
    return {};
  }

  try {
    const raw = await event.data.text();

    if (!raw) {
      return {};
    }

    try {
      return JSON.parse(raw);
    } catch (_) {
      return {
        body: raw
      };
    }
  } catch (_) {
    return {};
  }
}

/* =========================================================
   BACKGROUND MESSAGE DELIVERY ACKNOWLEDGEMENT

   Push payload मा deliveryToken भएमा मात्र
   Supabase endpoint मा पठाइन्छ।

   Message ID वा user ID लाई सिधै विश्वास
   गरेर Receipt लेखिँदैन। अर्को Commit मा
   Edge Function ले token प्रमाणित गर्नेछ।
========================================================= */

async function acknowledgeMessageDelivery(payload) {
  const deliveryToken = String(
    payload?.deliveryToken ||
    payload?.data?.deliveryToken ||
    ""
  ).trim();

  if (!deliveryToken) {
    return false;
  }

  try {
    const response = await fetch(PUSH_ACK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "ack_delivery",
        delivery_token: deliveryToken
      }),
      cache: "no-store",
      credentials: "omit"
    });

    if (!response.ok) {
      console.warn(
        "Saino delivery acknowledgement failed:",
        response.status
      );

      return false;
    }

    const result = await response.json().catch(() => ({}));

    return result?.ok === true;
  } catch (error) {
    console.warn(
      "Saino delivery acknowledgement error:",
      error
    );

    return false;
  }
}

/* =========================================================
   CHECK VISIBLE APP WINDOW
========================================================= */

async function hasVisibleAppWindow() {
  try {
    const windows = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    });

    return windows.some(client => {
      try {
        return (
          isInsideAppScope(new URL(client.url)) &&
          client.visibilityState === "visible"
        );
      } catch (_) {
        return false;
      }
    });
  } catch (error) {
    console.warn(
      "Saino visibility check failed:",
      error
    );

    return false;
  }
}

/* =========================================================
   PUSH NOTIFICATIONS
========================================================= */

self.addEventListener("push", event => {
  event.waitUntil(
    (async () => {
      const payload = await parsePushPayload(event);

      /*
        Push प्राप्त भएपछि पहिले Delivery
        Acknowledgement प्रयास गर्ने।

        App visible भए पनि Push बाट आएको
        प्रमाणित token भए Receipt पठाइन्छ।
      */

      await acknowledgeMessageDelivery(payload);

      /*
        App खुला र visible छ भने system
        notification नदेखाउने।
      */

      if (await hasVisibleAppWindow()) {
        return;
      }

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

      const targetUrl = safeAppUrl(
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

        icon: safeAppAsset(
          payload.icon,
          DEFAULT_ICON
        ),

        badge: safeAppAsset(
          payload.badge,
          DEFAULT_BADGE
        ),

        tag,
        renotify: false,
        timestamp: Date.now(),

        data: {
          url: targetUrl,

          notificationId:
            payload.notificationId ||
            payload.data?.notificationId ||
            null
        },

        vibrate: Array.isArray(payload.vibrate)
          ? payload.vibrate
              .slice(0, 8)
              .map(value =>
                Math.max(
                  0,
                  Math.min(1000, Number(value) || 0)
                )
              )
          : [180, 80, 180]
      };

      if (payload.requireInteraction === true) {
        options.requireInteraction = true;
      }

      await self.registration.showNotification(
        title,
        options
      );
    })()
  );
});

/* =========================================================
   NOTIFICATION CLICK
========================================================= */

self.addEventListener("notificationclick", event => {
  event.notification.close();

  if (event.action === "dismiss") {
    return;
  }

  const targetUrl = safeAppUrl(
    event.notification.data?.url || "/"
  );

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true
      });

      for (const client of windows) {
        try {
          if (!isInsideAppScope(new URL(client.url))) {
            continue;
          }

          if (
            "navigate" in client &&
            client.url !== targetUrl
          ) {
            await client.navigate(targetUrl);
          }

          await client.focus();

          client.postMessage({
            type: "SAINO_NOTIFICATION_CLICK",

            notificationId:
              event.notification.data?.notificationId ||
              null,

            url: targetUrl
          });

          return;
        } catch (_) {
          // अर्को खुला window प्रयास गर्ने।
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});

/* =========================================================
   NOTIFICATION CLOSE
========================================================= */

self.addEventListener("notificationclose", () => {
  // भविष्यको notification analytics का लागि।
});
