/* =========================================================
   SAINO — VERSION CONTROLLED PWA SERVICE WORKER
   - New version waits for user's approval
   - Old version remains active until Update Now
   - Old cache is removed only after activation
   - Preserves push notifications
========================================================= */
"use strict";

/* नयाँ एप संस्करण सार्वजनिक गर्दा मात्र यो नम्बर बढाउनुहोस्। */
const SAINO_APP_VERSION = "2026.12.05.10";

const APP_NAME = "Saino";
const CACHE_PREFIX = "saino-app-shell-";
const CACHE_NAME = CACHE_PREFIX + SAINO_APP_VERSION;

const APP_SCOPE_URL = new URL(self.registration.scope);
const APP_INDEX_URL = new URL("index.html", self.registration.scope).href;

const DEFAULT_ICON = new URL(
  "assets/images/saino-icon-192.png",
  self.registration.scope
).href;

const DEFAULT_BADGE = DEFAULT_ICON;

function isInsideAppScope(url) {
  return (
    url.origin === APP_SCOPE_URL.origin &&
    url.pathname.startsWith(APP_SCOPE_URL.pathname)
  );
}

/* index.html मा जोडिएका स्थानीय CSS, JS र अन्य फाइल खोज्ने */
function getShellUrls(html) {
  const urls = new Set([
    APP_SCOPE_URL.href,
    APP_INDEX_URL,
    new URL("manifest.json", self.registration.scope).href
  ]);

  const pattern = /\b(?:src|href)\s*=\s*["']([^"']+)["']/gi;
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
        (url.protocol === "http:" || url.protocol === "https:") &&
        isInsideAppScope(url)
      ) {
        urls.add(url.href);
      }
    } catch (_) {
      // Invalid optional URL छोड्ने।
    }
  }

  return [...urls];
}

/* यस संस्करणको App Shell cache तयार गर्ने */
async function cacheShellForThisVersion() {
  const cache = await caches.open(CACHE_NAME);

  // एउटै संस्करणको cache फेरि overwrite नगर्ने।
  if (await cache.match(APP_INDEX_URL)) {
    return;
  }

  const indexResponse = await fetch(APP_INDEX_URL, {
    cache: "reload"
  });

  if (!indexResponse.ok) {
    throw new Error(
      "Saino index download failed: " + indexResponse.status
    );
  }

  const html = await indexResponse.clone().text();
  const urls = getShellUrls(html);

  for (const url of urls) {
    if (url === APP_INDEX_URL || url === APP_SCOPE_URL.href) {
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
          " (" + response.status + ")"
        );
      }

      continue;
    }

    await cache.put(url, response);
  }

  // सबै आवश्यक फाइल सफल भएपछि मात्र index राख्ने।
  await cache.put(APP_INDEX_URL, indexResponse.clone());
  await cache.put(APP_SCOPE_URL.href, indexResponse.clone());
}

/* नयाँ संस्करण उपलब्ध भएको जानकारी खुला एपलाई दिने */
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

/* INSTALL — यहाँ skipWaiting() हुँदैन */
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    await cacheShellForThisVersion();
    await notifyClientsUpdateReady();
  })());
});

/* प्रयोगकर्ताले Update Now थिचेपछि मात्र नयाँ Worker सक्रिय */
self.addEventListener("message", event => {
  if (event.data?.type === "SAINO_SKIP_WAITING") {
    event.waitUntil(self.skipWaiting());
  }
});

/* ACTIVATE — नयाँ Worker सक्रिय भएपछि पुरानो cache हटाउने */
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();

    await Promise.all(
      names
        .filter(name =>
          name.startsWith(CACHE_PREFIX) &&
          name !== CACHE_NAME
        )
        .map(name => caches.delete(name))
    );

    await self.clients.claim();
  })());
});

/* APP REQUESTS */
self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (!isInsideAppScope(url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);

    if (cached) return cached;

    if (request.mode === "navigate") {
      const shell =
        await cache.match(APP_INDEX_URL) ||
        await cache.match(APP_SCOPE_URL.href);

      if (shell) return shell;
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
  })());
});

/* PUSH PAYLOAD */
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

/* सुरक्षित आन्तरिक URL */
function safeNotificationUrl(value) {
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

/* सुरक्षित आन्तरिक image */
function safeNotificationAsset(value, fallback) {
  try {
    const url = new URL(value || fallback, APP_SCOPE_URL.origin);

    return isInsideAppScope(url)
      ? url.href
      : fallback;
  } catch (_) {
    return fallback;
  }
}

/* खुला र देखिइरहेको एप जाँच */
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
    console.warn("Saino visibility check failed:", error);
    return false;
  }
}

/* PUSH NOTIFICATIONS */
self.addEventListener("push", event => {
  event.waitUntil((async () => {
    if (await hasVisibleAppWindow()) return;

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

      icon: safeNotificationAsset(
        payload.icon,
        DEFAULT_ICON
      ),

      badge: safeNotificationAsset(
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
              Math.max(0, Math.min(1000, Number(value) || 0))
            )
        : [180, 80, 180]
    };

    if (payload.requireInteraction === true) {
      options.requireInteraction = true;
    }

    await self.registration.showNotification(title, options);
  })());
});

/* NOTIFICATION CLICK */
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
            event.notification.data?.notificationId || null,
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
  })());
});

/* NOTIFICATION CLOSE */
self.addEventListener("notificationclose", () => {
  // भविष्यको notification analytics का लागि सुरक्षित।
});
