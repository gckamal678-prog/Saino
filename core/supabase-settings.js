
"use strict";

/* =========================================================
   SAINO — SUPABASE SETTINGS ADAPTER

   Responsibilities:
   - User settings
   - Notification preferences
   - Privacy preferences
   - Chat preferences
   - Hidden stories management
   - Blocked users management
   - Authenticated-user ownership
========================================================= */

(function (global) {
  "use strict";

  if (global.KSKSupabaseSettings) return;

  const TABLES = Object.freeze({
    settings: "user_settings",
    notifications: "user_notification_preferences",
    privacy: "user_privacy_preferences",
    chat: "user_chat_settings",
    hiddenStories: "user_hidden_stories",
    blocks: "user_blocks"
  });

  const ALLOWED_FIELDS = Object.freeze({
    notifications: [
      "messages_enabled",
      "friend_requests_enabled",
      "reactions_enabled",
      "comments_enabled",
      "group_notifications_enabled",
      "birthday_reminders_enabled",
      "email_notifications_enabled",
      "in_app_sound_enabled",
      "in_app_vibration_enabled",
      "notification_previews_enabled",
      "quiet_hours_enabled",
      "quiet_hours_start",
      "quiet_hours_end",
      "quiet_hours_timezone"
    ],

    privacy: [
      "profile_photo_visibility",
      "about_visibility",
      "friends_list_visibility",
      "friend_requests_from",
      "messages_from",
      "tags_from",
      "default_post_visibility",
      "story_visibility",
      "online_status_visibility",
      "last_seen_visibility",
      "read_receipts_enabled",
      "typing_indicator_enabled",
      "discoverable_by_email",
      "discoverable_by_phone",
      "search_engine_indexing",
      "tag_review_required"
    ],

    chat: [
      "wallpaper",
      "media_visibility_in_gallery",
      "disappearing_messages_seconds",
      "media_auto_download_photos",
      "media_auto_download_videos",
      "media_auto_download_documents",
      "emoji_shortcuts_enabled"
    ]
  });

  const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  let initialized = false;

  function isObject(value) {
    return (
      value !== null &&
      typeof value === "object" &&
      !Array.isArray(value)
    );
  }

  function normalizeSettings(value) {
    return isObject(value) ? value : {};
  }

  function validateUserId(value) {
    const id = String(value || "").trim();

    if (!UUID_PATTERN.test(id)) {
      throw new TypeError("A valid user ID is required.");
    }

    return id;
  }

  function filterFields(section, values) {
    if (!isObject(values)) {
      throw new TypeError("Preferences must be a valid object.");
    }

    const allowed = ALLOWED_FIELDS[section];

    if (!allowed) {
      throw new Error("Invalid settings category.");
    }

    const result = {};

    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(values, key)) {
        result[key] = values[key];
      }
    }

    if (!Object.keys(result).length) {
      throw new Error("No valid preference fields supplied.");
    }

    return result;
  }

  async function getContext() {
    const auth = global.KSKSupabaseAuth;

    if (!auth) {
      throw new Error("Supabase Auth module is not loaded.");
    }

    await auth.initialize();

    const client = auth.getClient();
    const user = auth.getUser();

    if (!client) {
      throw new Error("Supabase client is unavailable.");
    }

    if (!user?.id) {
      throw new Error("Please sign in to access your settings.");
    }

    return { client, user };
  }

  async function initialize() {
    await getContext();
    initialized = true;
    return true;
  }

  /* =======================================================
     LEGACY USER SETTINGS
  ======================================================= */

  async function loadMySettings() {
    const { client, user } = await getContext();

    const { data, error } = await client
      .from(TABLES.settings)
      .select("settings, updated_at")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return {
        settings: null,
        updatedAt: null,
        exists: false
      };
    }

    return {
      settings: normalizeSettings(data.settings),
      updatedAt: data.updated_at || null,
      exists: true
    };
  }

  async function saveMySettings(settings) {
    if (!isObject(settings)) {
      throw new TypeError("Settings must be a valid object.");
    }

    const { client, user } = await getContext();

    const payload = {
      user_id: user.id,
      settings: normalizeSettings(settings),
      updated_at: new Date().toISOString()
    };

    const { data, error } = await client
      .from(TABLES.settings)
      .upsert(payload, { onConflict: "user_id" })
      .select("settings, updated_at")
      .single();

    if (error) throw error;

    return {
      settings: normalizeSettings(data.settings),
      updatedAt: data.updated_at || null,
      exists: true
    };
  }

  /* =======================================================
     NOTIFICATION / PRIVACY / CHAT PREFERENCES
  ======================================================= */

  async function loadPreference(section) {
    const table = TABLES[section];

    if (!table || !ALLOWED_FIELDS[section]) {
      throw new Error("Invalid settings category.");
    }

    const { client, user } = await getContext();

    const { data, error } = await client
      .from(table)
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) throw error;

    return {
      data: data || null,
      exists: Boolean(data)
    };
  }

  async function savePreference(section, values) {
    const table = TABLES[section];

    if (!table || !ALLOWED_FIELDS[section]) {
      throw new Error("Invalid settings category.");
    }

    const fields = filterFields(section, values);
    const { client, user } = await getContext();

    const payload = {
      user_id: user.id,
      ...fields,
      updated_at: new Date().toISOString()
    };

    const { data, error } = await client
      .from(table)
      .upsert(payload, { onConflict: "user_id" })
      .select("*")
      .single();

    if (error) throw error;

    return {
      data,
      exists: true
    };
  }

  async function loadNotificationPreferences() {
    return loadPreference("notifications");
  }

  async function saveNotificationPreferences(values) {
    return savePreference("notifications", values);
  }

  async function loadPrivacyPreferences() {
    return loadPreference("privacy");
  }

  async function savePrivacyPreferences(values) {
    return savePreference("privacy", values);
  }

  async function loadChatSettings() {
    return loadPreference("chat");
  }

  async function saveChatSettings(values) {
    return savePreference("chat", values);
  }

  /* =======================================================
     PRIVACY-SAFE RELATED PROFILE LOOKUP
  ======================================================= */

  async function loadUserProfiles(client, userIds) {
    const ids = [...new Set(
      (Array.isArray(userIds) ? userIds : [])
        .map(id => String(id || "").trim())
        .filter(id => UUID_PATTERN.test(id))
    )];

    if (!ids.length) return [];

    const { data, error } = await client.rpc(
      "get_settings_related_profiles",
      { p_user_ids: ids }
    );

    if (error) throw error;

    return Array.isArray(data)
      ? data.map(profile => ({
          ...profile,
          avatar_url: ""
        }))
      : [];
  }

  function attachProfiles(rows, profiles, idField) {
    const profileMap = new Map(
      profiles.map(profile => [profile.id, profile])
    );

    return rows.map(row => ({
      ...row,
      profile: profileMap.get(row[idField]) || null
    }));
  }

  /* =======================================================
     HIDDEN STORIES
  ======================================================= */

  async function loadHiddenStories() {
    const { client, user } = await getContext();

    const { data, error } = await client
      .from(TABLES.hiddenStories)
      .select("hidden_user_id, created_at")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    const rows = Array.isArray(data) ? data : [];

    const profiles = await loadUserProfiles(
      client,
      rows.map(row => row.hidden_user_id)
    );

    return attachProfiles(rows, profiles, "hidden_user_id");
  }

  async function hideStoryFromUser(hiddenUserId) {
    const targetId = validateUserId(hiddenUserId);
    const { client, user } = await getContext();

    if (targetId === user.id) {
      throw new Error("You cannot hide your own stories.");
    }

    const { data, error } = await client
      .from(TABLES.hiddenStories)
      .upsert(
        {
          owner_id: user.id,
          hidden_user_id: targetId
        },
        { onConflict: "owner_id,hidden_user_id" }
      )
      .select("owner_id, hidden_user_id, created_at")
      .single();

    if (error) throw error;

    return data;
  }

  async function unhideStoryFromUser(hiddenUserId) {
    const targetId = validateUserId(hiddenUserId);
    const { client, user } = await getContext();

    if (targetId === user.id) {
      throw new Error("Invalid hidden story target.");
    }

    const { error } = await client
      .from(TABLES.hiddenStories)
      .delete()
      .eq("owner_id", user.id)
      .eq("hidden_user_id", targetId);

    if (error) throw error;

    return true;
  }

  /* =======================================================
     BLOCKED USERS
  ======================================================= */

  async function loadBlockedUsers() {
    const { client, user } = await getContext();

    const { data, error } = await client
      .from(TABLES.blocks)
      .select("blocked_id, created_at")
      .eq("blocker_id", user.id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    const rows = Array.isArray(data) ? data : [];

    const profiles = await loadUserProfiles(
      client,
      rows.map(row => row.blocked_id)
    );

    return attachProfiles(rows, profiles, "blocked_id");
  }

  async function blockUser(blockedUserId) {
    const targetId = validateUserId(blockedUserId);
    const { client, user } = await getContext();

    if (targetId === user.id) {
      throw new Error("You cannot block your own account.");
    }

    const { data, error } = await client
      .from(TABLES.blocks)
      .upsert(
        {
          blocker_id: user.id,
          blocked_id: targetId
        },
        { onConflict: "blocker_id,blocked_id" }
      )
      .select("blocker_id, blocked_id, created_at")
      .single();

    if (error) throw error;

    return data;
  }

  async function unblockUser(blockedUserId) {
    const targetId = validateUserId(blockedUserId);
    const { client, user } = await getContext();

    if (targetId === user.id) {
      throw new Error("Invalid blocked user.");
    }

    const { error } = await client
      .from(TABLES.blocks)
      .delete()
      .eq("blocker_id", user.id)
      .eq("blocked_id", targetId);

    if (error) throw error;

    return true;
  }

  /* =======================================================
     PUBLIC API
  ======================================================= */

  global.KSKSupabaseSettings = Object.freeze({
    initialize,

    loadMySettings,
    saveMySettings,

    loadNotificationPreferences,
    saveNotificationPreferences,

    loadPrivacyPreferences,
    savePrivacyPreferences,

    loadChatSettings,
    saveChatSettings,

    loadHiddenStories,
    hideStoryFromUser,
    unhideStoryFromUser,

    loadBlockedUsers,
    blockUser,
    unblockUser,

    isInitialized() {
      return initialized;
    }
  });

  console.info("Saino Supabase Settings Adapter initialized.");

})(window);
