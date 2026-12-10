
import webpush from "npm:web-push@3.6.7";
import { createECDH } from "node:crypto";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://saino.kamalgc.com.np",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-push-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type DeliveryClaims = {
  v: 1;
  message_id: string;
  recipient_id: string;
  exp: number;
};

function decodeTokenPart(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid token encoding");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function signDeliveryPayload(payload: string, secret: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload),
  ));
}

async function createDeliveryToken(messageId: string, recipientId: string, secret: string): Promise<string> {
  const claims: DeliveryClaims = {
    v: 1,
    message_id: messageId,
    recipient_id: recipientId,
    exp: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
  };
  const payload = encodeBase64Url(new TextEncoder().encode(JSON.stringify(claims)));
  const signature = encodeBase64Url(await signDeliveryPayload(payload, secret));
  return payload + "." + signature;
}

async function verifyDeliveryToken(token: string, secret: string): Promise<DeliveryClaims | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      decodeTokenPart(parts[1]),
      new TextEncoder().encode(parts[0]),
    );
    if (!valid) return null;

    const claims = JSON.parse(new TextDecoder().decode(decodeTokenPart(parts[0]))) as DeliveryClaims;
    if (
      claims?.v !== 1 ||
      !UUID.test(claims.message_id) ||
      !UUID.test(claims.recipient_id) ||
      !Number.isFinite(claims.exp) ||
      claims.exp < Math.floor(Date.now() / 1000)
    ) return null;

    return claims;
  } catch {
    return null;
  }
}

function decodeBase64Url(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Private key is not base64url");
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function inspectVapidKeyPair(publicKey: string, privateKey: string) {
  try {
    const ecdh = createECDH("prime256v1");
    const privateBytes = decodeBase64Url(privateKey.trim());
    if (privateBytes.length !== 32) {
      return { valid: false, matches: false, reason: "private_key_wrong_length", privateKeyBytes: privateBytes.length };
    }
    ecdh.setPrivateKey(privateBytes);
    const derivedPublicKey = encodeBase64Url(ecdh.getPublicKey());
    return {
      valid: true,
      matches: derivedPublicKey === publicKey.trim(),
      privateKeyBytes: privateBytes.length,
      derivedPublicKeyLength: derivedPublicKey.length,
    };
  } catch {
    return { valid: false, matches: false, reason: "private_key_invalid_or_unreadable" };
  }
}

function notificationPreferenceEnabled(type: string, prefs: Record<string, unknown> | null): boolean {
  if (!prefs) return true;
  const value = String(type || "").toLowerCase();
  if (value === "message") return prefs.messages_enabled !== false;
  if (["friend_request", "friend_accepted"].includes(value)) return prefs.friend_requests_enabled !== false;
  if (value === "follower") return prefs.followers_enabled !== false;
  if (["post_like", "reaction", "comment_reaction"].includes(value)) return prefs.reactions_enabled !== false;
  if (["post_comment", "comment"].includes(value)) return prefs.comments_enabled !== false;
  if (value.startsWith("group")) return prefs.group_notifications_enabled !== false;
  if (value.startsWith("birthday")) return prefs.birthday_reminders_enabled !== false;
  return true;
}

function parseClock(value: unknown): number | null {
  const match = String(value || "").match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function isWithinQuietHours(prefs: Record<string, unknown> | null, now = new Date()): boolean {
  if (!prefs || prefs.quiet_hours_enabled !== true) return false;
  const start = parseClock(prefs.quiet_hours_start);
  const end = parseClock(prefs.quiet_hours_end);
  if (start === null || end === null || start === end) return false;

  let timeZone = String(prefs.quiet_hours_timezone || "UTC");
  try {
    new Intl.DateTimeFormat("en", { timeZone }).format(now);
  } catch {
    timeZone = "UTC";
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(now);
  const hour = Number(parts.find(part => part.type === "hour")?.value || 0);
  const minute = Number(parts.find(part => part.type === "minute")?.value || 0);
  const current = hour * 60 + minute;

  return start < end
    ? current >= start && current < end
    : current >= start || current < end;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY");
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY");
    const vapidSubject = Deno.env.get("VAPID_SUBJECT");
    const webhookSecret = (Deno.env.get("PUSH_WEBHOOK_SECRET") || "").trim();

    if (!supabaseUrl || !anonKey || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
      console.error("Push function environment is incomplete.");
      return json({ error: "Push service is not configured" }, 500);
    }

    const vapidPairCheck = inspectVapidKeyPair(vapidPublicKey, vapidPrivateKey);
    console.info("VAPID_KEY_PAIR_DIAGNOSTIC", JSON.stringify(vapidPairCheck));

    const suppliedSecret = (req.headers.get("x-push-webhook-secret") || "").trim();
    const internalCall = Boolean(webhookSecret) &&
      suppliedSecret.length === webhookSecret.length &&
      suppliedSecret === webhookSecret;

    console.info("PUSH_AUTH_DIAGNOSTIC", JSON.stringify({
      envSecretPresent: Boolean(webhookSecret),
      envSecretLength: webhookSecret.length,
      headerPresent: Boolean(suppliedSecret),
      headerLength: suppliedSecret.length,
      secretsMatch: Boolean(webhookSecret) && suppliedSecret === webhookSecret,
    }));

    const body = await req.json().catch(() => ({}));

    let callerId: string | null = null;

    if (!internalCall && body?.action !== "ack_delivery") {
      const authorization = req.headers.get("Authorization") || "";
      const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
      if (!token) return json({ error: "Authentication required" }, 401);

      const authClient = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await authClient.auth.getUser(token);
      if (error || !data.user) return json({ error: "Invalid user session" }, 401);
      callerId = data.user.id;
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (body?.action === "ack_delivery") {
      if (!webhookSecret) return json({ error: "Delivery acknowledgement is not configured" }, 503);

      const claims = await verifyDeliveryToken(
        String(body?.delivery_token || ""),
        webhookSecret,
      );
      if (!claims) return json({ error: "Invalid or expired delivery token" }, 401);

      const { data: message, error: messageError } = await admin
        .from("messages")
        .select("id, sender_id, conversation_id")
        .eq("id", claims.message_id)
        .maybeSingle();

      if (messageError) {
        console.error("Delivery message lookup failed:", messageError);
        return json({ error: "Could not verify message" }, 500);
      }
      if (!message || message.sender_id === claims.recipient_id) {
        return json({ error: "Message or recipient is invalid" }, 403);
      }

      const { data: membership, error: membershipError } = await admin
        .from("conversation_members")
        .select("user_id")
        .eq("conversation_id", message.conversation_id)
        .eq("user_id", claims.recipient_id)
        .maybeSingle();

      if (membershipError) {
        console.error("Delivery membership lookup failed:", membershipError);
        return json({ error: "Could not verify recipient" }, 500);
      }
      if (!membership) return json({ error: "Recipient is not a conversation member" }, 403);

      const { error: receiptError } = await admin
        .from("message_receipts")
        .upsert({
          message_id: claims.message_id,
          user_id: claims.recipient_id,
          delivered_at: new Date().toISOString(),
        }, {
          onConflict: "message_id,user_id",
          ignoreDuplicates: true,
        });

      if (receiptError) {
        console.error("Delivery receipt write failed:", receiptError);
        return json({ error: "Could not save delivery receipt" }, 500);
      }

      return json({ ok: true, delivered: true });
    }

    const notificationId = String(body?.notification_id || "").trim();
    if (!UUID.test(notificationId)) return json({ error: "Invalid notification_id" }, 400);

    let query = admin.from("user_notifications")
      .select("id, recipient_id, actor_id, type, text, entity_type, entity_id, message_id")
      .eq("id", notificationId);
    if (callerId) query = query.eq("actor_id", callerId);

    const { data: notification, error: notificationError } = await query.maybeSingle();
    if (notificationError) {
      console.error("Notification lookup failed:", notificationError);
      return json({ error: "Could not load notification" }, 500);
    }
    if (!notification) return json({ error: "Notification not found or not owned by caller" }, 404);

    const { data: preferences, error: preferencesError } = await admin
      .from("user_notification_preferences")
      .select("messages_enabled,friend_requests_enabled,followers_enabled,reactions_enabled,comments_enabled,group_notifications_enabled,birthday_reminders_enabled,notification_previews_enabled,quiet_hours_enabled,quiet_hours_start,quiet_hours_end,quiet_hours_timezone")
      .eq("user_id", notification.recipient_id)
      .maybeSingle();

    if (preferencesError) {
      console.error("Notification preferences lookup failed:", preferencesError);
      return json({ error: "Could not load notification preferences" }, 500);
    }

    if (!notificationPreferenceEnabled(notification.type, preferences)) {
      return json({ ok: true, sent: 0, failed: 0, skipped: true, reason: "notification_type_disabled" });
    }

    if (isWithinQuietHours(preferences)) {
      return json({ ok: true, sent: 0, failed: 0, skipped: true, reason: "quiet_hours" });
    }

    const { data: subscriptions, error: subscriptionError } = await admin
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", notification.recipient_id);

    if (subscriptionError) {
      console.error("Subscription lookup failed:", subscriptionError);
      return json({ error: "Could not load push subscriptions" }, 500);
    }
    if (!subscriptions?.length) return json({ ok: true, sent: 0, failed: 0, reason: "No active subscriptions" });

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const deliveryToken =
      notification.type === "message" && notification.message_id
        ? await createDeliveryToken(
          notification.message_id,
          notification.recipient_id,
          webhookSecret,
        )
        : null;

    const payload = JSON.stringify({
      title: "Saino",
      body: preferences?.notification_previews_enabled === false
        ? "You have a new notification."
        : String(notification.text || "तपाईंलाई नयाँ सूचना आएको छ।").slice(0, 250),
      notificationId: notification.id,
      type: notification.type,
      entityType: notification.entity_type || "",
      entityId: notification.entity_id || "",
      deliveryToken,
      url: "/",
    });

    let sent = 0, removed = 0, failed = 0;
    await Promise.all(subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        }, payload, { TTL: 3600, urgency: "high" });
        sent++;
      } catch (error) {
        const pushError = error as {
          statusCode?: number;
          body?: string;
          headers?: Record<string, string>;
        };
        const statusCode = Number(pushError?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          const { error: deleteError } = await admin.from("push_subscriptions").delete().eq("id", subscription.id);
          if (!deleteError) removed++;
          else failed++;
        } else {
          failed++;
          let endpointHost = "unknown";
          try { endpointHost = new URL(subscription.endpoint).host; } catch { /* keep unknown */ }
          console.error("PUSH_PROVIDER_REJECTION", JSON.stringify({
            statusCode,
            providerBody: String(pushError?.body || "").slice(0, 1000),
            endpointHost,
            vapidPublicKeyPresent: Boolean(vapidPublicKey),
            vapidPublicKeyLength: vapidPublicKey.length,
            vapidSubject,
          }));
        }
      }
    }));

    return json({ ok: true, sent, removed, failed });
  } catch (error) {
    console.error("Push send error:", error);
    return json({ error: "Internal push service error" }, 500);
  }
});
