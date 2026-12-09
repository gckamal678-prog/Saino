
"use strict";

/* SAINO — WEB PUSH RELIABILITY FIX */

(function (global) {
  if (global.KSKSupabasePush) return;

  const TABLE = "push_subscriptions";

  const VAPID_PUBLIC_KEY =
    "BH8_CZJ7EiWAqxzxo6-ZI0PpLYT6d57-NyGWimqPekKCFwJHjXO9kcCgEynDea2Lvo9ylYMgidUDmqcFwG7cPDQ";

  function ok(code, data = null, message = "") {
    return { ok: true, code, data, message };
  }

  function fail(code, message) {
    return { ok: false, code, data: null, message };
  }

  function base64UrlToUint8Array(value) {
    const padding = "=".repeat((4 - value.length % 4) % 4);
    const base64 = (value + padding)
      .replace(/-/g, "+")
      .replace(/_/g, "/");

    const raw = global.atob(base64);
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  }

  function hasCurrentVapidKey(subscription) {
    try {
      const existingKey =
        subscription?.options?.applicationServerKey;

      if (!existingKey) return false;

      const actual = new Uint8Array(existingKey);
      const expected =
        base64UrlToUint8Array(VAPID_PUBLIC_KEY);

      if (actual.length !== expected.length) return false;

      for (let i = 0; i < expected.length; i++) {
        if (actual[i] !== expected[i]) return false;
      }

      return true;
    } catch (error) {
      console.warn("Could not compare Push VAPID key:", error);
      return false;
    }
  }

  function supported() {
    return Boolean(
      global.isSecureContext &&
      global.Notification &&
      global.navigator?.serviceWorker &&
      global.PushManager
    );
  }

  async function getSession() {
    const auth = global.KSKSupabaseAuth;

    if (!auth) {
      throw new Error("Supabase Auth Module उपलब्ध छैन।");
    }

    try {
      await auth.initialize();
    } catch (error) {
      console.warn("Auth initialization warning:", error);
    }

    const client = auth.getClient?.();

    if (!client?.auth) {
      throw new Error(
        "Supabase Client उपलब्ध छैन। पेज Reload गरेर Login गर्नुहोस्।"
      );
    }

    const result = await client.auth.getSession();

    if (!result || typeof result !== "object") {
      throw new Error(
        "Supabase Session बाट खाली उत्तर आयो। फेरि प्रयास गर्नुहोस्।"
      );
    }

    if (result.error) throw result.error;

    const session = result.data?.session || null;
    const user = session?.user || null;

    if (!user?.id) {
      throw new Error("पहिले आफ्नो खातामा Login गर्नुहोस्।");
    }

    if (!(user.email_confirmed_at || user.confirmed_at)) {
      throw new Error("कृपया आफ्नो Email Verify गर्नुहोस्।");
    }

    return { client, user, session };
  }

  async function getRegistration() {
    if (!supported()) {
      throw new Error("यो ब्राउजरमा Web Push उपलब्ध छैन।");
    }

    const registration =
      await global.navigator.serviceWorker.ready;

    if (!registration?.pushManager) {
      throw new Error("Service Worker Push Manager उपलब्ध छैन।");
    }

    return registration;
  }

  function makePayload(subscription, userId) {
    const json = subscription.toJSON();

    if (!json?.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      throw new Error("Push Subscription विवरण अपूर्ण छ।");
    }

    return {
      user_id: userId,
      endpoint: json.endpoint,
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
      expiration_time: subscription.expirationTime
        ? Math.floor(subscription.expirationTime)
        : null,
      updated_at: new Date().toISOString()
    };
  }

  
  async function getStatus() {
    try {
      if (!supported()) {
        return fail(
          "UNSUPPORTED",
          "यो ब्राउजरमा Push उपलब्ध छैन।"
        );
      }

      const { client, user } = await getSession();
      const registration = await getRegistration();

      const subscription =
        await registration.pushManager.getSubscription();

      if (!subscription) {
        return ok("PUSH_STATUS", {
          permission: global.Notification.permission,
          subscribed: false,
          staleSubscription: false,
          databaseRegistered: false,
          endpoint: "",
          userId: user.id
        });
      }

      const keyMatches = hasCurrentVapidKey(subscription);

      if (!keyMatches) {
        return ok("PUSH_STATUS", {
          permission: global.Notification.permission,
          subscribed: false,
          staleSubscription: true,
          databaseRegistered: false,
          endpoint: subscription.endpoint || "",
          userId: user.id
        });
      }

      // Browser subscription must also exist in Supabase.
      const { data, error } = await client
        .from(TABLE)
        .select("endpoint")
        .eq("user_id", user.id)
        .eq("endpoint", subscription.endpoint)
        .maybeSingle();

      if (error) throw error;

      const databaseRegistered = Boolean(
        data?.endpoint &&
        data.endpoint === subscription.endpoint
      );

      return ok("PUSH_STATUS", {
        permission: global.Notification.permission,
        subscribed: databaseRegistered,
        staleSubscription: !databaseRegistered,
        databaseRegistered,
        endpoint: subscription.endpoint,
        userId: user.id
      });

    } catch (error) {
      return fail(
        "STATUS_ERROR",
        error?.message ||
          "Push स्थिति जाँच गर्न सकिएन।"
      );
    }
  }


  async function enable() {
    let stage = "permission";

    try {
      if (!supported()) {
        return fail("UNSUPPORTED", "यो ब्राउजरमा Push उपलब्ध छैन।");
      }

      let permission = global.Notification.permission;

      if (permission === "default") {
        permission =
          await global.Notification.requestPermission();
      }

      if (permission !== "granted") {
        return fail(
          "PERMISSION_DENIED",
          "Notification अनुमति प्राप्त भएन।"
        );
      }

      stage = "authentication";

      const { client, user } = await getSession();

      stage = "service-worker";

      const registration = await getRegistration();

      stage = "subscription";

      let subscription =
        await registration.pushManager.getSubscription();

      /*
       * पुरानो VAPID Key बाट बनेको Subscription हटाउने।
       * त्यसपछि मात्र नयाँ Key बाट पुनः Subscribe गर्ने।
       */
      if (subscription && !hasCurrentVapidKey(subscription)) {
        const oldEndpoint = subscription.endpoint;

        stage = "old-subscription-database-cleanup";

        const deleteResult = await client
          .from(TABLE)
          .delete()
          .eq("user_id", user.id)
          .eq("endpoint", oldEndpoint);

        if (!deleteResult || deleteResult.error) {
          throw deleteResult?.error ||
            new Error("पुरानो Subscription Database बाट हटाउन सकिएन।");
        }

        stage = "old-subscription-unsubscribe";

        const removed = await subscription.unsubscribe();

        if (!removed) {
          const stillExists =
            await registration.pushManager.getSubscription();

          if (stillExists) {
            throw new Error(
              "पुरानो Push Subscription हटाउन सकिएन।"
            );
          }
        }

        subscription = null;
      }

      if (!subscription) {
        stage = "new-subscription";

        subscription =
          await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey:
              base64UrlToUint8Array(VAPID_PUBLIC_KEY)
          });
      }

      if (!hasCurrentVapidKey(subscription)) {
        throw new Error(
          "नयाँ VAPID Key बाट Subscription पुष्टि हुन सकेन।"
        );
      }

      stage = "database-save";

      const payload = makePayload(subscription, user.id);

      const saveResult = await client
        .from(TABLE)
        .upsert(payload, { onConflict: "endpoint" });

      if (!saveResult || typeof saveResult !== "object") {
        throw new Error("Database बाट खाली उत्तर आयो।");
      }

      if (saveResult.error) throw saveResult.error;

      global.dispatchEvent(new CustomEvent(
        "ksk:push-subscription-change",
        { detail: { subscribed: true } }
      ));

      return ok("PUSH_ENABLED", {
        subscribed: true,
        endpoint: subscription.endpoint
      });

    } catch (error) {
      console.error("Push enable failed at:", stage, error);

      return fail(
        "PUSH_ENABLE_FAILED",
        "[" + stage + "] " +
        (error?.message || "Push सक्रिय गर्न सकिएन।")
      );
    }
  }

  async function disable() {
    let stage = "authentication";

    try {
      const { client, user } = await getSession();

      stage = "service-worker";

      const registration = await getRegistration();

      const subscription =
        await registration.pushManager.getSubscription();

      if (!subscription) {
        return ok("ALREADY_DISABLED", {
          subscribed: false
        });
      }

      stage = "database-delete";

      const deleteResult = await client
        .from(TABLE)
        .delete()
        .eq("user_id", user.id)
        .eq("endpoint", subscription.endpoint);

      if (!deleteResult || deleteResult.error) {
        throw deleteResult?.error ||
          new Error("Database बाट Subscription हटाउन सकिएन।");
      }

      stage = "browser-unsubscribe";

      const removed = await subscription.unsubscribe();

      if (!removed) {
        throw new Error(
          "Browser बाट Push Subscription हटाउन सकिएन।"
        );
      }

      global.dispatchEvent(new CustomEvent(
        "ksk:push-subscription-change",
        { detail: { subscribed: false } }
      ));

      return ok("PUSH_DISABLED", {
        subscribed: false
      });

    } catch (error) {
      console.error("Push disable failed at:", stage, error);

      return fail(
        "PUSH_DISABLE_FAILED",
        "[" + stage + "] " +
        (error?.message || "Push बन्द गर्न सकिएन।")
      );
    }
  }

  global.KSKSupabasePush = Object.freeze({
    getStatus,
    enable,
    disable
  });

})(window);
