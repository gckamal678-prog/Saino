
"use strict";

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
      "messages_enabled", "friend_requests_enabled", "followers_enabled",
      "reactions_enabled", "comments_enabled", "group_notifications_enabled",
      "birthday_reminders_enabled", "email_notifications_enabled",
      "in_app_sound_enabled", "in_app_vibration_enabled",
      "notification_previews_enabled", "quiet_hours_enabled",
      "quiet_hours_start", "quiet_hours_end", "quiet_hours_timezone"
    ],
    privacy: [
      "profile_photo_visibility", "about_visibility",
      "friends_list_visibility", "friend_requests_from",
      "messages_from", "tags_from", "default_post_visibility",
      "story_visibility", "online_status_visibility",
      "last_seen_visibility", "read_receipts_enabled",
      "typing_indicator_enabled", "discoverable_by_email",
      "discoverable_by_phone", "search_engine_indexing",
      "tag_review_required"
    ],
    chat: [
      "wallpaper", "media_visibility_in_gallery",
      "disappearing_messages_seconds",
      "media_auto_download_photos",
      "media_auto_download_videos",
      "media_auto_download_documents",
      "emoji_shortcuts_enabled"
    ]
  });

  const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  const BOOLEAN_FIELDS = new Set([
    "messages_enabled", "friend_requests_enabled",
    "followers_enabled", "reactions_enabled", "comments_enabled",
    "group_notifications_enabled", "birthday_reminders_enabled",
    "email_notifications_enabled", "in_app_sound_enabled",
    "in_app_vibration_enabled", "notification_previews_enabled",
    "quiet_hours_enabled", "read_receipts_enabled",
    "typing_indicator_enabled", "discoverable_by_email",
    "discoverable_by_phone", "search_engine_indexing",
    "tag_review_required", "media_visibility_in_gallery",
    "emoji_shortcuts_enabled"
  ]);

  const VISIBILITY_FIELDS = new Set([
    "profile_photo_visibility", "about_visibility",
    "friends_list_visibility", "default_post_visibility",
    "story_visibility"
  ]);

  const DOWNLOAD_FIELDS = new Set([
    "media_auto_download_photos",
    "media_auto_download_videos",
    "media_auto_download_documents"
  ]);

  const DISAPPEARING_DURATIONS = new Set([
    0, 86400, 604800, 7776000
  ]);

  const MAX_PROFILE_LOOKUPS = 200;

  let initialized = false;

  function isObject(value) {
    return value !== null &&
      typeof value === "object" &&
      !Array.isArray(value);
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

  function validateClock(value, field) {
    const time = String(value || "").trim();

    if (!/^\d{2}:\d{2}(:\d{2})?$/.test(time)) {
      throw new TypeError(`${field} must be a valid time.`);
    }

    const [hours, minutes, seconds = "00"] =
      time.split(":").map(Number);

    if (hours > 23 || minutes > 59 || seconds > 59) {
      throw new TypeError(
        `${field} is outside the valid time range.`
      );
    }

    return [
      String(hours).padStart(2, "0"),
      String(minutes).padStart(2, "0"),
      String(seconds).padStart(2, "0")
    ].join(":");
  }

  function validateTimezone(value) {
    const timezone = String(value || "").trim();

    if (!timezone || timezone.length > 80) {
      throw new TypeError("A valid timezone is required.");
    }

    try {
      new Intl.DateTimeFormat("en", {
        timeZone: timezone
      });
    } catch (_) {
      throw new TypeError("Invalid IANA timezone.");
    }

    return timezone;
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

    for (const key of Object.keys(values)) {
      if (!allowed.includes(key)) {
        throw new TypeError(
          `Unsupported ${section} preference: ${key}`
        );
      }

      let value = values[key];

      if (
        BOOLEAN_FIELDS.has(key) &&
        typeof value !== "boolean"
      ) {
        throw new TypeError(`${key} must be true or false.`);
      }

      if (
        key === "quiet_hours_start" ||
        key === "quiet_hours_end"
      ) {
        value = validateClock(value, key);
      }

      if (key === "quiet_hours_timezone") {
        value = validateTimezone(value);
      }

      if (
        VISIBILITY_FIELDS.has(key) &&
        !["public", "friends", "only_me"].includes(value)
      ) {
        throw new TypeError(
          `Invalid visibility value for ${key}.`
        );
      }

      if (
        key === "friend_requests_from" &&
        !["everyone", "friends_of_friends", "nobody"].includes(value)
      ) {
        throw new TypeError("Invalid friend request audience.");
      }

      if (
        key === "messages_from" &&
        !["friends", "nobody"].includes(value)
      ) {
        throw new TypeError("Invalid message audience.");
      }

      if (
        key === "tags_from" &&
        !["everyone", "friends", "nobody"].includes(value)
      ) {
        throw new TypeError("Invalid tag audience.");
      }

      if (
        (key === "online_status_visibility" ||
          key === "last_seen_visibility") &&
        !["everyone", "friends", "nobody"].includes(value)
      ) {
        throw new TypeError(
          `Invalid privacy value for ${key}.`
        );
      }

      if (
        DOWNLOAD_FIELDS.has(key) &&
        !["never", "wifi", "always"].includes(value)
      ) {
        throw new TypeError(
          `Invalid download setting for ${key}.`
        );
      }

      if (key === "disappearing_messages_seconds") {
        value = Number(value);

        if (!DISAPPEARING_DURATIONS.has(value)) {
          throw new TypeError(
            "Unsupported disappearing message duration."
          );
        }
      }

      if (key === "wallpaper") {
        if (value === null || value === "") {
          value = "default";
        }

        if (
          typeof value !== "string" ||
          value.length > 500
        ) {
          throw new TypeError("Wallpaper value is invalid.");
        }
      }

      result[key] = value;
    }

    if (!Object.keys(result).length) {
      throw new Error("No valid preference fields supplied.");
    }

    // Database constraint requires both times to be null
    // or both times to have values.
    if (
      section === "notifications" &&
      (
        Object.prototype.hasOwnProperty.call(
          result, "quiet_hours_start"
        ) ||
        Object.prototype.hasOwnProperty.call(
          result, "quiet_hours_end"
        )
      )
    ) {
      const hasStart =
        Object.prototype.hasOwnProperty.call(
          result, "quiet_hours_start"
        );

      const hasEnd =
        Object.prototype.hasOwnProperty.call(
          result, "quiet_hours_end"
        );

      if (hasStart !== hasEnd) {
        throw new Error(
          "Quiet hours start and end must be saved together."
        );
      }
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
      throw new Error(
        "Please sign in to access your settings."
      );
    }

    return { client, user };
  }

  async function initialize() {
    await getContext();
    initialized = true;
    return true;
  }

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

    // Ensure the object can safely be stored as JSON.
    let safeSettings;

    try {
      safeSettings = JSON.parse(JSON.stringify(settings));
    } catch (_) {
      throw new TypeError("Settings contain invalid JSON data.");
    }

    if (!isObject(safeSettings)) {
      throw new TypeError("Settings must be a JSON object.");
    }

    const { client, user } = await getContext();

    const payload = {
      settings: safeSettings,
      updated_at: new Date().toISOString()
    };

    let result = await client
      .from(TABLES.settings)
      .update(payload)
      .eq("user_id", user.id)
      .select("settings, updated_at")
      .maybeSingle();

    if (result.error) throw result.error;

    if (!result.data) {
      result = await client
        .from(TABLES.settings)
        .insert({
          user_id: user.id,
          ...payload
        })
        .select("settings, updated_at")
        .maybeSingle();

      if (result.error?.code === "23505") {
        result = await client
          .from(TABLES.settings)
          .update(payload)
          .eq("user_id", user.id)
          .select("settings, updated_at")
          .maybeSingle();
      }

      if (result.error) throw result.error;
    }

    if (!result.data) {
      throw new Error(
        "Settings could not be saved. Please reload and try again."
      );
    }

    return {
      settings: normalizeSettings(result.data.settings),
      updatedAt: result.data.updated_at || null,
      exists: true
    };
  }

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
      ...fields,
      updated_at: new Date().toISOString()
    };

    let result = await client
      .from(table)
      .update(payload)
      .eq("user_id", user.id)
      .select("*")
      .maybeSingle();

    if (result.error) throw result.error;

    if (result.data) {
      return {
        data: result.data,
        exists: true
      };
    }

    result = await client
      .from(table)
      .insert({
        user_id: user.id,
        ...payload
      })
      .select("*")
      .maybeSingle();

    if (result.error?.code === "23505") {
      result = await client
        .from(table)
        .update(payload)
        .eq("user_id", user.id)
        .select("*")
        .maybeSingle();
    }

    if (result.error) throw result.error;

    if (!result.data) {
      throw new Error(
        "Preference could not be saved. Reload settings and try again."
      );
    }

    return {
      data: result.data,
      exists: true
    };
  }

  const loadNotificationPreferences =
    () => loadPreference("notifications");

  const saveNotificationPreferences =
    values => savePreference("notifications", values);

  const loadPrivacyPreferences =
    () => loadPreference("privacy");

  const savePrivacyPreferences =
    values => savePreference("privacy", values);

  const loadChatSettings =
    () => loadPreference("chat");

  const saveChatSettings =
    values => savePreference("chat", values);

  async function loadUserProfiles(client, userIds) {
    const ids = [...new Set(
      (Array.isArray(userIds) ? userIds : [])
        .map(id => String(id || "").trim())
        .filter(id => UUID_PATTERN.test(id))
    )];

    if (!ids.length) return [];

    if (ids.length > MAX_PROFILE_LOOKUPS) {
      throw new Error(
        `A maximum of ${MAX_PROFILE_LOOKUPS} profiles can be loaded at once.`
      );
    }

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
      profiles.map(profile => [
        profile.id,
        profile
      ])
    );

    return rows.map(row => ({
      ...row,
      profile: profileMap.get(row[idField]) || null
    }));
  }

  async function loadHiddenStories() {
    const { client, user } = await getContext();

    const { data, error } = await client
      .from(TABLES.hiddenStories)
      .select("hidden_user_id, created_at")
      .eq("owner_id", user.id)
      .order("created_at", {
        ascending: false
      });

    if (error) throw error;

    const rows = Array.isArray(data) ? data : [];

    const profiles = await loadUserProfiles(
      client,
      rows.map(row => row.hidden_user_id)
    );

    return attachProfiles(
      rows,
      profiles,
      "hidden_user_id"
    );
  }

  async function hideStoryFromUser(hiddenUserId) {
    const targetId = validateUserId(hiddenUserId);
    const { client, user } = await getContext();

    if (targetId === user.id) {
      throw new Error("You cannot hide your own stories.");
    }

    const { data, error } = await client
      .from(TABLES.hiddenStories)
      .upsert({
        owner_id: user.id,
        hidden_user_id: targetId
      }, {
        onConflict: "owner_id,hidden_user_id"
      })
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

  async function loadBlockedUsers() {
    const { client, user } = await getContext();

    const { data, error } = await client
      .from(TABLES.blocks)
      .select("blocked_id, created_at")
      .eq("blocker_id", user.id)
      .order("created_at", {
        ascending: false
      });

    if (error) throw error;

    const rows = Array.isArray(data) ? data : [];

    const profiles = await loadUserProfiles(
      client,
      rows.map(row => row.blocked_id)
    );

    return attachProfiles(
      rows,
      profiles,
      "blocked_id"
    );
  }

  async function blockUser(blockedUserId) {
    const targetId = validateUserId(blockedUserId);
    const { client, user } = await getContext();

    if (targetId === user.id) {
      throw new Error("You cannot block your own account.");
    }

    const { data, error } = await client
      .from(TABLES.blocks)
      .upsert({
        blocker_id: user.id,
        blocked_id: targetId
      }, {
        onConflict: "blocker_id,blocked_id"
      })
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

  console.info(
    "Saino Supabase Settings Adapter initialized."
  );

})(window);
