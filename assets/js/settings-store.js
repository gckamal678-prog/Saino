
"use strict";

/* =========================================================
   SAINO — SETTINGS STORE
   Offline Cache | State | Load/Save | Preferences | Theme
   Shared Design System — No duplicate color palette

   Offline:
   - IndexedDB cache through SainoOfflineStore
   - User-specific settings isolation
   - Cache-first, network-refresh loading
   - Safe settings and preference persistence
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoSettingsStore) return;

  const api = () => global.KSKSupabaseSettings;
  const auth = () => global.KSKSupabaseAuth;
  const profile = () => global.KSKSupabaseProfile;
  const offline = () => global.SainoOfflineStore;

  const THEME_KEY = "saino.theme";
  const OFFLINE_FEATURE = "settings";
  const OFFLINE_RECORD = "settings-snapshot";

  const DEFAULTS = Object.freeze({
    notifications: {
      messages_enabled: true,
      friend_requests_enabled: true,
      followers_enabled: true,
      reactions_enabled: true,
      comments_enabled: true,
      group_notifications_enabled: true,
      birthday_reminders_enabled: true,
      email_notifications_enabled: false,
      in_app_sound_enabled: true,
      in_app_vibration_enabled: true,
      notification_previews_enabled: true,
      quiet_hours_enabled: false,
      quiet_hours_start: "22:00:00",
      quiet_hours_end: "07:00:00",
      quiet_hours_timezone: (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        } catch (_) {
          return "UTC";
        }
      })()
    },

    privacy: {
      profile_photo_visibility: "public",
      about_visibility: "public",
      friends_list_visibility: "friends",
      friend_requests_from: "everyone",
      messages_from: "friends",
      tags_from: "friends",
      default_post_visibility: "public",
      story_visibility: "friends",
      online_status_visibility: "friends",
      last_seen_visibility: "friends",
      read_receipts_enabled: true,
      typing_indicator_enabled: true,
      discoverable_by_email: false,
      discoverable_by_phone: false,
      search_engine_indexing: false,
      tag_review_required: true
    },

    chatPreferences: {
      wallpaper: "default",
      media_visibility_in_gallery: true,
      disappearing_messages_seconds: 0,
      media_auto_download_photos: "wifi",
      media_auto_download_videos: "never",
      media_auto_download_documents: "wifi",
      emoji_shortcuts_enabled: true
    }
  });

  const PREFERENCE_METHODS = Object.freeze({
    notifications: "saveNotificationPreferences",
    privacy: "savePrivacyPreferences",
    chat: "saveChatSettings"
  });

  const state = {
    settings: {},

    preferences: {
      notifications: { ...DEFAULTS.notifications },
      privacy: { ...DEFAULTS.privacy },
      chat: { ...DEFAULTS.chatPreferences }
    },

    activeTab: "account",
    userId: "",
    busy: false,
    pushStatus: null,

    birthdaySettings: null,
    birthdayLoadError: "",

    blockedUsers: [],
    hiddenStories: [],
    privacyListsLoading: false,
    privacyListsError: "",

    saveQueue: Promise.resolve(),
    settingsRevision: 0,
    pushRequestId: 0,
    birthdayRequestId: 0,
    preferenceLoadRequestId: 0,
    privacyListsRequestId: 0
  };

  /* =========================================================
     USER AND BASIC HELPERS
  ========================================================= */

  function currentUserId() {
    return String(auth()?.getUser?.()?.id || "");
  }

  function isOnline() {
    return global.navigator?.onLine !== false;
  }

  function localDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  }

  function validTheme(value) {
    return value === "dark" ? "dark" : "light";
  }

  function readTheme() {
    try {
      return validTheme(global.localStorage.getItem(THEME_KEY));
    } catch (_) {
      return "light";
    }
  }

  function clone(value) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (_) {
      return null;
    }
  }

  function hasObject(value) {
    return Boolean(
      value &&
      typeof value === "object" &&
      !Array.isArray(value)
    );
  }

  /* =========================================================
     OFFLINE CACHE

     Only the current user's own settings are stored.

     Never store:
     - Passwords
     - Access tokens
     - Refresh tokens
     - Session objects
     - Push subscription credentials
     - Authentication secrets
  ========================================================= */

  function safeSettingsSnapshot() {
    const settings = normalize(state.settings);

    return {
      general: {
        language: settings.general.language,
        theme: settings.general.theme
      },

      chat: {
        enterToSend: settings.chat.enterToSend,
        fontSize: settings.chat.fontSize
      }
    };
  }

  function safePreferencesSnapshot() {
    return {
      notifications: {
        ...DEFAULTS.notifications,
        ...(state.preferences.notifications || {})
      },

      privacy: {
        ...DEFAULTS.privacy,
        ...(state.preferences.privacy || {})
      },

      chat: {
        ...DEFAULTS.chatPreferences,
        ...(state.preferences.chat || {})
      }
    };
  }

  function safePrivacyRows(rows, kind) {
    if (!Array.isArray(rows)) return [];

    const idField = kind === "blocked"
      ? "blocked_id"
      : "hidden_user_id";

    return rows
      .filter(row =>
        row &&
        typeof row === "object" &&
        row[idField]
      )
      .map(row => {
        const source = row.profile || {};

        return {
          [idField]: String(row[idField]),
          created_at: row.created_at || null,

          profile: {
            id: String(source.id || row[idField]),
            name: String(source.name || ""),
            first_name: String(source.first_name || ""),
            last_name: String(source.last_name || ""),
            avatar_url: ""
          }
        };
      });
  }

  function buildOfflineSnapshot(expectedUserId = currentUserId()) {
    if (!expectedUserId) return null;

    return {
      userId: String(expectedUserId),

      settings: safeSettingsSnapshot(),
      preferences: safePreferencesSnapshot(),

      birthdaySettings: state.birthdaySettings
        ? {
            dateOfBirth: String(
              state.birthdaySettings.dateOfBirth || ""
            ),
            birthdayVisibility: String(
              state.birthdaySettings.birthdayVisibility || "only_me"
            ),
            showBirthYear:
              state.birthdaySettings.showBirthYear === true
          }
        : null,

      blockedUsers: safePrivacyRows(
        state.blockedUsers,
        "blocked"
      ),

      hiddenStories: safePrivacyRows(
        state.hiddenStories,
        "hidden"
      ),

      cachedAt: new Date().toISOString()
    };
  }

  async function saveOfflineSnapshot(
    expectedUserId = currentUserId()
  ) {
    const store = offline();

    if (
      !store?.isAvailable?.() ||
      !expectedUserId ||
      currentUserId() !== expectedUserId
    ) {
      return false;
    }

    const snapshot = buildOfflineSnapshot(expectedUserId);

    if (!snapshot) return false;

    try {
      const saved = await store.put(
        OFFLINE_FEATURE,
        OFFLINE_RECORD,
        snapshot
      );

      if (currentUserId() !== expectedUserId) {
        return false;
      }

      return saved === true;
    } catch (error) {
      console.warn(
        "[Saino Settings] Offline cache save failed:",
        error
      );

      return false;
    }
  }

  async function readOfflineSnapshot(
    expectedUserId = currentUserId()
  ) {
    const store = offline();

    if (
      !store?.isAvailable?.() ||
      !expectedUserId
    ) {
      return null;
    }

    try {
      const cached = await store.get(
        OFFLINE_FEATURE,
        OFFLINE_RECORD
      );

      if (
        currentUserId() !== expectedUserId ||
        !hasObject(cached) ||
        String(cached.userId || "") !== String(expectedUserId)
      ) {
        return null;
      }

      return cached;
    } catch (error) {
      console.warn(
        "[Saino Settings] Offline cache read failed:",
        error
      );

      return null;
    }
  }

  function restoreSettingsFromSnapshot(snapshot) {
    if (!hasObject(snapshot?.settings)) return false;

    state.settings = normalize(snapshot.settings);

    applyTheme(state.settings.general.theme, false);
    applyChatPreferences(state.settings.chat.fontSize);

    return true;
  }

  function restorePreferencesFromSnapshot(snapshot) {
    if (!hasObject(snapshot?.preferences)) return false;

    const cached = snapshot.preferences;

    state.preferences = {
      notifications: {
        ...DEFAULTS.notifications,
        ...(cached.notifications || {})
      },

      privacy: {
        ...DEFAULTS.privacy,
        ...(cached.privacy || {})
      },

      chat: {
        ...DEFAULTS.chatPreferences,
        ...(cached.chat || {})
      }
    };

    return true;
  }

  function restoreBirthdayFromSnapshot(snapshot) {
    if (!hasObject(snapshot)) return false;

    if (!hasObject(snapshot.birthdaySettings)) {
      return false;
    }

    state.birthdaySettings = {
      dateOfBirth: String(
        snapshot.birthdaySettings.dateOfBirth || ""
      ),
      birthdayVisibility: String(
        snapshot.birthdaySettings.birthdayVisibility || "only_me"
      ),
      showBirthYear:
        snapshot.birthdaySettings.showBirthYear === true
    };

    state.birthdayLoadError = "";

    return true;
  }

  function restorePrivacyListsFromSnapshot(snapshot) {
    if (!hasObject(snapshot)) return false;

    if (
      !Array.isArray(snapshot.blockedUsers) &&
      !Array.isArray(snapshot.hiddenStories)
    ) {
      return false;
    }

    state.blockedUsers = Array.isArray(snapshot.blockedUsers)
      ? snapshot.blockedUsers
      : [];

    state.hiddenStories = Array.isArray(snapshot.hiddenStories)
      ? snapshot.hiddenStories
      : [];

    state.privacyListsError = "";
    state.privacyListsLoading = false;

    return true;
  }

  /* =========================================================
     THEME — DESIGN SYSTEM IS THE SINGLE SOURCE OF COLORS
  ========================================================= */

  function applyTheme(value, persist = true) {
    const theme = validTheme(value);
    const html = document.documentElement;

    html.setAttribute("data-theme", theme);
    html.style.colorScheme = theme;

    const meta = document.querySelector('meta[name="theme-color"]');

    if (meta) {
      const surface = global.getComputedStyle(html)
        .getPropertyValue("--saino-bg")
        .trim();

      if (surface) {
        meta.setAttribute("content", surface);
      }
    }

    if (persist) {
      try {
        global.localStorage.setItem(THEME_KEY, theme);
      } catch (_) {}
    }

    global.dispatchEvent(new CustomEvent("ksk:theme-change", {
      detail: { theme }
    }));

    global.dispatchEvent(new CustomEvent("saino:theme-change", {
      detail: { theme }
    }));

    return theme;
  }

  if (!global.KSKTheme) {
    global.KSKTheme = Object.freeze({
      getTheme: () =>
        document.documentElement.getAttribute("data-theme") || readTheme(),

      setTheme: value => applyTheme(value),
      apply: value => applyTheme(value)
    });
  }

  applyTheme(readTheme(), false);

  function applyChatPreferences(value) {
    const size = value === "small" ? "13px" :
      value === "large" ? "17px" : "15px";

    document.documentElement.style.setProperty(
      "--saino-chat-font-size",
      size
    );
  }

  function normalize(value) {
    const source =
      value && typeof value === "object" && !Array.isArray(value)
        ? value
        : {};

    return {
      ...source,

      general: {
        ...(source.general || {}),

        language: ["ne", "en"].includes(source.general?.language)
          ? source.general.language
          : global.KSKLanguage?.getLanguage?.() || "ne",

        theme: validTheme(source.general?.theme || readTheme())
      },

      chat: {
        ...(source.chat || {}),

        enterToSend: source.chat?.enterToSend === true,

        fontSize: ["small", "normal", "large"].includes(
          source.chat?.fontSize
        ) ? source.chat.fontSize : "normal"
      }
    };
  }

  /* =========================================================
     STATE RESET
  ========================================================= */

  function resetForUser(nextUserId = currentUserId()) {
    state.settingsRevision++;
    state.pushRequestId++;
    state.birthdayRequestId++;
    state.preferenceLoadRequestId++;
    state.privacyListsRequestId++;

    state.userId = String(nextUserId || "");
    state.settings = {};

    state.preferences = {
      notifications: { ...DEFAULTS.notifications },
      privacy: { ...DEFAULTS.privacy },
      chat: { ...DEFAULTS.chatPreferences }
    };

    state.pushStatus = null;
    state.birthdaySettings = null;
    state.birthdayLoadError = "";

    state.blockedUsers = [];
    state.hiddenStories = [];
    state.privacyListsLoading = false;
    state.privacyListsError = "";

    state.saveQueue = Promise.resolve();

    return state.userId;
  }

  /* =========================================================
     GENERAL SETTINGS — CACHE FIRST
  ========================================================= */

  async function loadSettings(expectedUserId = currentUserId()) {
    if (!expectedUserId) {
      throw new Error("Please sign in first.");
    }

    state.userId = expectedUserId;

    const snapshot = await readOfflineSnapshot(expectedUserId);

    if (currentUserId() !== expectedUserId) return false;

    const hasCache = restoreSettingsFromSnapshot(snapshot);

    if (hasCache) {
      await Promise.resolve();
    }

    if (!isOnline()) {
      if (hasCache) return true;

      throw new Error(
        "No saved settings are available offline. Connect to the internet once to load your settings."
      );
    }

    const settingsApi = api();

    if (typeof settingsApi?.loadMySettings !== "function") {
      if (hasCache) return true;

      throw new Error("Settings service is unavailable.");
    }

    try {
      const result = await settingsApi.loadMySettings();

      if (currentUserId() !== expectedUserId) return false;

      state.userId = expectedUserId;
      state.settings = normalize(result?.settings);

      applyTheme(state.settings.general.theme);
      applyChatPreferences(state.settings.chat.fontSize);

      await saveOfflineSnapshot(expectedUserId);

      return true;
    } catch (error) {
      if (currentUserId() !== expectedUserId) return false;

      if (hasCache) {
        console.warn(
          "[Saino Settings] Online refresh failed. Using saved settings.",
          error
        );

        return true;
      }

      throw error;
    }
  }

  /* =========================================================
     SAVE GENERAL SETTINGS
  ========================================================= */

  function savePatch(section, patch) {
    if (!["general", "chat"].includes(section)) {
      return Promise.reject(
        new Error("Invalid settings section.")
      );
    }

    const expectedUserId = currentUserId();

    if (
      !expectedUserId ||
      (state.userId && state.userId !== expectedUserId)
    ) {
      return Promise.reject(
        new Error("Account changed. Reload settings.")
      );
    }

    state.settings = normalize(state.settings);

    state.settings[section] = {
      ...state.settings[section],
      ...patch
    };

    const revision = ++state.settingsRevision;
    const snapshot = clone(state.settings);

    const task = state.saveQueue.catch(() => {}).then(async () => {
      if (currentUserId() !== expectedUserId) {
        throw new Error("Account changed before saving.");
      }

      const settingsApi = api();

      if (typeof settingsApi?.saveMySettings !== "function") {
        throw new Error("Settings save service is unavailable.");
      }

      const result = await settingsApi.saveMySettings(snapshot);

      if (currentUserId() !== expectedUserId) {
        throw new Error("Account changed while saving.");
      }

      if (state.settingsRevision === revision) {
        state.settings = normalize(result?.settings || snapshot);
      }

      await saveOfflineSnapshot(expectedUserId);

      return result;
    });

    state.saveQueue = task;

    return task;
  }

  /* =========================================================
     NOTIFICATION / PRIVACY / CHAT PREFERENCES
     CACHE FIRST, THEN NETWORK REFRESH
  ========================================================= */

  async function loadPreferences(expectedUserId = currentUserId()) {
    const requestId = ++state.preferenceLoadRequestId;

    if (!expectedUserId) return false;

    const snapshot = await readOfflineSnapshot(expectedUserId);

    if (
      requestId !== state.preferenceLoadRequestId ||
      currentUserId() !== expectedUserId
    ) {
      return false;
    }

    const hasCache = restorePreferencesFromSnapshot(snapshot);

    if (!isOnline()) {
      return hasCache;
    }

    const settingsApi = api();

    const tasks = [
      ["notifications", settingsApi?.loadNotificationPreferences],
      ["privacy", settingsApi?.loadPrivacyPreferences],
      ["chat", settingsApi?.loadChatSettings]
    ];

    const results = await Promise.allSettled(
      tasks.map(async ([key, loader]) => {
        if (typeof loader !== "function") {
          throw new Error(`${key} settings service is unavailable.`);
        }

        return loader.call(settingsApi);
      })
    );

    if (
      requestId !== state.preferenceLoadRequestId ||
      currentUserId() !== expectedUserId
    ) {
      return false;
    }

    let refreshedAny = false;

    results.forEach((result, index) => {
      const key = tasks[index][0];

      if (result.status === "fulfilled") {
        const data = result.value?.data || {};

        if (key === "notifications") {
          state.preferences.notifications = {
            ...DEFAULTS.notifications,
            ...data
          };
        } else if (key === "privacy") {
          state.preferences.privacy = {
            ...DEFAULTS.privacy,
            ...data
          };
        } else {
          state.preferences.chat = {
            ...DEFAULTS.chatPreferences,
            ...data
          };
        }

        refreshedAny = true;
      } else {
        console.warn(
          `[Saino Settings] ${key} preferences could not be refreshed:`,
          result.reason
        );
      }
    });

    if (refreshedAny) {
      await saveOfflineSnapshot(expectedUserId);
    }

    return true;
  }

  /* =========================================================
     SAVE INDIVIDUAL PREFERENCES
  ========================================================= */

  async function savePreference(section, key, value) {
    const method = PREFERENCE_METHODS[section];
    const expectedUserId = currentUserId();

    if (
      !method ||
      !expectedUserId ||
      expectedUserId !== state.userId
    ) {
      throw new Error("Please reload your settings and try again.");
    }

    const previous = state.preferences[section][key];

    state.preferences[section] = {
      ...state.preferences[section],
      [key]: value
    };

    try {
      const settingsApi = api();
      const saver = settingsApi?.[method];

      if (typeof saver !== "function") {
        throw new Error("Settings save service is unavailable.");
      }

      const payload = { [key]: value };

      if (
        section === "notifications" &&
        (key === "quiet_hours_start" || key === "quiet_hours_end")
      ) {
        const start = state.preferences.notifications.quiet_hours_start;
        const end = state.preferences.notifications.quiet_hours_end;

        if (
          !/^\d{2}:\d{2}:\d{2}$/.test(String(start || "")) ||
          !/^\d{2}:\d{2}:\d{2}$/.test(String(end || ""))
        ) {
          throw new Error(
            "Both quiet-hours start and end times are required."
          );
        }

        payload.quiet_hours_start = start;
        payload.quiet_hours_end = end;
      }

      const result = await saver.call(settingsApi, payload);

      if (currentUserId() !== expectedUserId) return false;

      if (section === "notifications") {
        state.preferences.notifications = {
          ...state.preferences.notifications,
          ...(result?.data || {}),
          [key]: value
        };

        global.dispatchEvent(
          new CustomEvent(
            "saino:cloud-notification-preferences-saved",
            {
              detail: {
                userId: expectedUserId,
                key,
                value
              }
            }
          )
        );
      }

      if (section === "chat" && key === "wallpaper") {
        global.dispatchEvent(
          new CustomEvent("saino:chat-wallpaper-change", {
            detail: { wallpaper: value }
          })
        );
      }

      await saveOfflineSnapshot(expectedUserId);

      return result;
    } catch (error) {
      if (currentUserId() === expectedUserId) {
        state.preferences[section][key] = previous;
        await saveOfflineSnapshot(expectedUserId);
      }

      throw error;
    }
  }

  /* =========================================================
     BIRTHDAY PRIVACY — CACHE FIRST
  ========================================================= */

  async function refreshBirthdaySettings() {
    const requestId = ++state.birthdayRequestId;
    const expectedUserId = currentUserId();

    if (!expectedUserId) return false;

    state.birthdayLoadError = "";

    const snapshot = await readOfflineSnapshot(expectedUserId);

    if (
      requestId !== state.birthdayRequestId ||
      currentUserId() !== expectedUserId
    ) {
      return false;
    }

    const hasCache = restoreBirthdayFromSnapshot(snapshot);

    if (!isOnline()) {
      if (!hasCache) {
        state.birthdayLoadError =
          "No saved birthday privacy settings are available offline.";
      }

      return hasCache;
    }

    const profileApi = profile();

    if (!profileApi?.getMyBirthdaySettings) {
      if (hasCache) return true;

      state.birthdayLoadError =
        "Profile privacy service is unavailable.";

      return false;
    }

    try {
      const result = await profileApi.getMyBirthdaySettings();

      if (
        requestId !== state.birthdayRequestId ||
        currentUserId() !== expectedUserId
      ) {
        return false;
      }

      state.birthdaySettings = result || {
        dateOfBirth: "",
        birthdayVisibility: "only_me",
        showBirthYear: false
      };

      state.birthdayLoadError = "";

      await saveOfflineSnapshot(expectedUserId);

      return true;
    } catch (error) {
      if (
        requestId !== state.birthdayRequestId ||
        currentUserId() !== expectedUserId
      ) {
        return false;
      }

      if (hasCache) {
        state.birthdayLoadError = "";
        console.warn(
          "[Saino Settings] Birthday refresh failed. Using saved settings.",
          error
        );

        return true;
      }

      state.birthdayLoadError = error?.message ||
        "Could not load birthday privacy.";

      return false;
    }
  }

  /* =========================================================
     SAVE BIRTHDAY PRIVACY
  ========================================================= */

  async function saveBirthdayPatch(patch) {
    if (!state.birthdaySettings) return false;

    const expectedUserId = currentUserId();
    const previous = { ...state.birthdaySettings };
    const next = { ...state.birthdaySettings, ...patch };

    try {
      const profileApi = profile();

      if (typeof profileApi?.updateMyBirthdaySettings !== "function") {
        throw new Error("Profile privacy service is unavailable.");
      }

      const result = await profileApi.updateMyBirthdaySettings(next);

      if (currentUserId() !== expectedUserId) return false;

      state.birthdaySettings = result || next;

      await saveOfflineSnapshot(expectedUserId);

      return state.birthdaySettings;
    } catch (error) {
      if (currentUserId() === expectedUserId) {
        state.birthdaySettings = previous;
        await saveOfflineSnapshot(expectedUserId);
      }

      throw error;
    }
  }

  /* =========================================================
     BLOCKED USERS / HIDDEN STORIES — CACHE FIRST
  ========================================================= */

  async function refreshPrivacyLists() {
    const requestId = ++state.privacyListsRequestId;
    const expectedUserId = currentUserId();

    if (!expectedUserId) return false;

    state.privacyListsError = "";

    const snapshot = await readOfflineSnapshot(expectedUserId);

    if (
      requestId !== state.privacyListsRequestId ||
      currentUserId() !== expectedUserId
    ) {
      return false;
    }

    const hasCache = restorePrivacyListsFromSnapshot(snapshot);

    if (!isOnline()) {
      if (!hasCache) {
        state.privacyListsError =
          "No saved privacy lists are available offline.";
      }

      state.privacyListsLoading = false;
      return hasCache;
    }

    state.privacyListsLoading = true;

    try {
      const settingsApi = api();

      if (
        !settingsApi?.loadBlockedUsers ||
        !settingsApi?.loadHiddenStories
      ) {
        throw new Error(
          "Privacy management service is unavailable."
        );
      }

      const [blocked, hidden] = await Promise.all([
        settingsApi.loadBlockedUsers(),
        settingsApi.loadHiddenStories()
      ]);

      if (
        requestId !== state.privacyListsRequestId ||
        currentUserId() !== expectedUserId
      ) {
        return false;
      }

      state.blockedUsers = Array.isArray(blocked) ? blocked : [];
      state.hiddenStories = Array.isArray(hidden) ? hidden : [];

      state.privacyListsError = "";

      await saveOfflineSnapshot(expectedUserId);

      return true;
    } catch (error) {
      if (
        requestId !== state.privacyListsRequestId ||
        currentUserId() !== expectedUserId
      ) {
        return false;
      }

      if (hasCache) {
        state.privacyListsError = "";

        console.warn(
          "[Saino Settings] Privacy list refresh failed. Using saved lists.",
          error
        );

        return true;
      }

      state.privacyListsError = error?.message ||
        "Could not load privacy lists.";

      return false;
    } finally {
      if (
        requestId === state.privacyListsRequestId &&
        currentUserId() === expectedUserId
      ) {
        state.privacyListsLoading = false;
      }
    }
  }

  /* =========================================================
     PUBLIC STORE API
  ========================================================= */

  const store = {
    DEFAULTS,
    PREFERENCE_METHODS,

    getState: () => state,

    getSettings: () =>
      clone(state.settings) || {},

    getPreferences: () =>
      clone(state.preferences) || {},

    currentUserId,
    localDateString,
    validTheme,
    readTheme,
    applyTheme,
    applyChatPreferences,
    normalize,
    resetForUser,

    loadSettings,
    savePatch,
    loadPreferences,
    savePreference,

    refreshBirthdaySettings,
    saveBirthdayPatch,
    refreshPrivacyLists,

    saveOfflineSnapshot,
    readOfflineSnapshot
  };

  global.SainoSettingsStore = Object.freeze(store);

  console.info(
    "Saino Settings Store initialized with offline cache support."
  );

})(window);
