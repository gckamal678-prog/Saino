"use strict";

/* =========================================================
   SAINO — SETTINGS UI
   Account | General | Notifications | Chat | Privacy
   Security | About

   Existing features preserved:
   Theme, Language, Push, Sound, Birthday Privacy,
   Logout, Password Reset, Chat Font and Enter-to-send.

   New Supabase-backed preferences:
   user_notification_preferences
   user_privacy_preferences
   user_chat_settings
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoSettingsUI) return;

  const api = () => global.KSKSupabaseSettings;
  const push = () => global.KSKSupabasePush;
  const auth = () => global.KSKSupabaseAuth;
  const profile = () => global.KSKSupabaseProfile;

  const overlayId = "saino-settings-overlay";
  const THEME_KEY = "saino.theme";

  const DEFAULTS = {
    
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
  };

  let settings = {};
  let preferences = {
    notifications: { ...DEFAULTS.notifications },
    privacy: { ...DEFAULTS.privacy },
    chat: { ...DEFAULTS.chatPreferences }
  };

  let activeTab = "account";
  let userId = "";
  let busy = false;
  let pushStatus = null;
  let birthdaySettings = null;
  let birthdayLoadError = "";
  let blockedUsers = [];
  let hiddenStories = [];
  let privacyListsLoading = false;
  let privacyListsError = "";
  let privacyListsRequestId = 0;

  let saveQueue = Promise.resolve();
  let settingsRevision = 0;
  let pushRequestId = 0;
  let birthdayRequestId = 0;
  let preferenceLoadRequestId = 0;

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const tr = (en, ne) => english() ? en : ne;

  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  function currentUserId() {
    return String(auth()?.getUser?.()?.id || "");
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

  function applyTheme(value, persist = true) {
    const theme = validTheme(value);
    const html = document.documentElement;

    html.setAttribute("data-theme", theme);
    html.style.colorScheme = theme;

    const meta = document.querySelector('meta[name="theme-color"]');

    if (meta) {
      meta.setAttribute(
        "content",
        theme === "dark" ? "#111b21" : "#f4f6f3"
      );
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

  function notify(message, type = "success") {
    let host = document.querySelector(".saino-toast-container");

    if (!host) {
      host = document.createElement("div");
      host.className = "saino-toast-container";
      host.setAttribute("aria-live", "polite");
      document.body.appendChild(host);
    }

    const item = document.createElement("div");

    item.className =
      `saino-toast ${type === "error" ? "error" : "success"}`;

    item.textContent = String(message || "");
    host.appendChild(item);

    global.setTimeout(() => {
      item.remove();
      if (!host.childElementCount) host.remove();
    }, 3200);
  }

  function root() {
    return document.getElementById(overlayId);
  }

  function content() {
    return root()?.querySelector("[data-settings-content]");
  }

  function ensureOverlay() {
    if (root()) return root();

    const overlay = document.createElement("div");

    overlay.id = overlayId;
    overlay.className = "saino-settings-overlay";
    overlay.hidden = true;

    overlay.innerHTML = `
      <section
        class="saino-settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="saino-settings-title"
      >
        <header class="saino-settings-header">
          <div>
            <p class="saino-settings-eyebrow">SAINO</p>
            <h2 id="saino-settings-title">
              ${tr("Settings", "सेटिङ्स")}
            </h2>
          </div>

          <button
            type="button"
            class="saino-settings-close"
            data-settings-action="close"
            aria-label="${tr("Close", "बन्द गर्नुहोस्")}"
          >×</button>
        </header>

        <nav class="saino-settings-tabs"
          aria-label="${tr("Settings sections", "सेटिङका भागहरू")}">
          <button type="button" data-settings-tab="account">
            ${tr("Account", "खाता")}
          </button>
          <button type="button" data-settings-tab="general">
            ${tr("General", "सामान्य")}
          </button>
          <button type="button" data-settings-tab="notifications">
            ${tr("Notifications", "सूचनाहरू")}
          </button>
          <button type="button" data-settings-tab="chat">
            ${tr("Chat", "च्याट")}
          </button>
          <button type="button" data-settings-tab="privacy">
            ${tr("Privacy", "गोपनीयता")}
          </button>
          <button type="button" data-settings-tab="security">
            ${tr("Security", "सुरक्षा")}
          </button>
          <button type="button" data-settings-tab="about">
            ${tr("About", "बारेमा")}
          </button>
        </nav>

        <div
          class="saino-settings-content"
          data-settings-content
          aria-live="polite"
        ></div>
      </section>
    `;

    document.body.appendChild(overlay);
    return overlay;
  }

  function renderLoading() {
    const node = content();
    if (!node) return;

    node.innerHTML = `
      <div class="saino-settings-loading">
        ${tr("Loading settings…", "सेटिङ लोड हुँदैछ…")}
      </div>
    `;
  }

  async function loadSettings(expectedUserId = currentUserId()) {
    if (!expectedUserId) {
      throw new Error(
        tr("Please sign in first.", "पहिले आफ्नो खातामा लगइन गर्नुहोस्।")
      );
    }

    if (!api()?.loadMySettings) {
      throw new Error(
        tr("Settings service is unavailable.", "सेटिङ सेवा उपलब्ध छैन।")
      );
    }

    const result = await api().loadMySettings();

    if (currentUserId() !== expectedUserId) return false;

    userId = expectedUserId;
    settings = normalize(result?.settings);

    applyTheme(settings.general.theme);
    applyChatPreferences(settings.chat.fontSize);

    return true;
  }

  function savePatch(section, patch) {
    if (!["general", "chat"].includes(section)) {
      return Promise.reject(new Error("Invalid settings section."));
    }

    const expectedUserId = currentUserId();

    if (!expectedUserId || (userId && userId !== expectedUserId)) {
      return Promise.reject(new Error(
        tr("Account changed. Reload settings.", "खाता परिवर्तन भयो। सेटिङ फेरि खोल्नुहोस्।")
      ));
    }

    settings = normalize(settings);

    settings[section] = {
      ...settings[section],
      ...patch
    };

    const revision = ++settingsRevision;
    const snapshot = JSON.parse(JSON.stringify(settings));

    const task = saveQueue.catch(() => {}).then(async () => {
      if (currentUserId() !== expectedUserId) {
        throw new Error("Account changed before saving.");
      }

      const result = await api().saveMySettings(snapshot);

      if (currentUserId() !== expectedUserId) {
        throw new Error("Account changed while saving.");
      }

      if (settingsRevision === revision) {
        settings = normalize(result?.settings || snapshot);
      }

      return result;
    });

    saveQueue = task;
    return task;
  }

  async function loadPreferences(expectedUserId = currentUserId()) {
    const requestId = ++preferenceLoadRequestId;

    if (!expectedUserId) return;

    const tasks = [
      ["notifications", api()?.loadNotificationPreferences],
      ["privacy", api()?.loadPrivacyPreferences],
      ["chat", api()?.loadChatSettings]
    ];

    const results = await Promise.allSettled(
      tasks.map(async ([key, loader]) => {
        if (typeof loader !== "function") {
          throw new Error(`${key} settings service is unavailable.`);
        }
        return loader.call(api());
      })
    );

    if (
      requestId !== preferenceLoadRequestId ||
      currentUserId() !== expectedUserId
    ) return;

    results.forEach((result, index) => {
      const key = tasks[index][0];

      if (result.status === "fulfilled") {
        const data = result.value?.data || {};

        if (key === "notifications") {
          preferences.notifications = {
            ...DEFAULTS.notifications,
            ...data
          };
        } else if (key === "privacy") {
          preferences.privacy = {
            ...DEFAULTS.privacy,
            ...data
          };
        } else {
          preferences.chat = {
            ...DEFAULTS.chatPreferences,
            ...data
          };
        }
      } else {
        console.warn(
          `Saino ${key} preferences could not be loaded:`,
          result.reason
        );
      }
    });

    render();
  }

  const PREFERENCE_METHODS = {
    notifications: "saveNotificationPreferences",
    privacy: "savePrivacyPreferences",
    chat: "saveChatSettings"
  };

    
async function savePreference(section, key, value, control) {
  const method = PREFERENCE_METHODS[section];
  const expectedUserId = currentUserId();

  if (!method || !expectedUserId || expectedUserId !== userId) {
    notify(
      tr(
        "Please reload your settings and try again.",
        "सेटिङ फेरि खोलेर प्रयास गर्नुहोस्।"
      ),
      "error"
    );
    return;
  }

  const previous = preferences[section][key];

  preferences[section] = {
    ...preferences[section],
    [key]: value
  };

  if (control) control.disabled = true;

  try {
    const settingsApi = api();
    const saver = settingsApi?.[method];

    if (typeof saver !== "function") {
      throw new Error("Settings save service is unavailable.");
    }

    const payload = { [key]: value };

    // Quiet-hours start and end must be saved together.
    if (
      section === "notifications" &&
      (key === "quiet_hours_start" ||
        key === "quiet_hours_end")
    ) {
      const start = preferences.notifications.quiet_hours_start;
      const end = preferences.notifications.quiet_hours_end;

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

    if (currentUserId() !== expectedUserId) return;

    if (section === "notifications") {
      const saved = result?.data || {};

      preferences.notifications = {
        ...preferences.notifications,
        ...saved,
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

    notify(
      tr("Setting saved.", "सेटिङ सुरक्षित भयो।")
    );

    if (
      section === "notifications" &&
      (
        key === "quiet_hours_enabled" ||
        key === "in_app_sound_enabled" ||
        key === "in_app_vibration_enabled"
      )
    ) {
      render();
    }
  } catch (error) {
    if (currentUserId() === expectedUserId) {
      preferences[section][key] = previous;

      notify(
        error?.message ||
          tr(
            "Could not save setting.",
            "सेटिङ सुरक्षित भएन।"
          ),
        "error"
      );

      render();
    }
  } finally {
    if (control?.isConnected) {
      control.disabled = false;
    }
  }
}


  function optionLabel(value) {
    const labels = {
      public: tr("Everyone", "सबैले"),
      friends: tr("Friends", "साथीहरू"),
      only_me: tr("Only me", "मात्र म"),
      everyone: tr("Everyone", "सबैले"),
      friends_of_friends: tr("Friends of friends", "साथीका साथी"),
      nobody: tr("Nobody", "कसैले पनि होइन"),
      close_friends: tr("Close friends", "नजिकका साथी"),
      custom: tr("Custom", "आफैँ छान्ने")
    };

    return labels[value] || value;
  }

  function selectField(section, key, title, values, selected) {
    return `
      <label class="saino-settings-field">
        <span>${title}</span>
        <select
          data-pref-section="${section}"
          data-pref-key="${key}"
        >
          ${values.map(value => `
            <option value="${esc(value)}"
              ${selected === value ? "selected" : ""}>
              ${esc(optionLabel(value))}
            </option>
          `).join("")}
        </select>
      </label>
    `;
  }

  function toggleField(section, key, title, description, checked) {
    return `
      <div class="saino-settings-row">
        <div>
          <strong>${title}</strong>
          ${description ? `<p>${description}</p>` : ""}
        </div>

        <label class="saino-settings-switch">
          <input
            type="checkbox"
            data-pref-section="${section}"
            data-pref-key="${key}"
            ${checked ? "checked" : ""}
          >
          <span aria-hidden="true"></span>
        </label>
      </div>
    `;
  }

  
function render() {
  // Load account deletion UI once.
  if (
    !global.SainoAccountDeletionUI &&
    !document.querySelector(
      'script[data-saino-account-deletion-ui]'
    )
  ) {
    const script = document.createElement("script");

    script.src = "assets/js/account-deletion-ui.js";
    script.dataset.sainoAccountDeletionUi = "true";
    script.async = true;

    document.head.appendChild(script);
  }

  const overlay = root();
  if (!overlay || overlay.hidden) return;

  overlay.querySelectorAll("[data-settings-tab]").forEach(button => {
    const active = button.dataset.settingsTab === activeTab;

    button.classList.toggle("active", active);
    button.setAttribute("aria-current", active ? "page" : "false");
  });

  const node = content();
  if (!node) return;

  if (activeTab === "account") renderAccount(node);
  else if (activeTab === "general") renderGeneral(node);
  else if (activeTab === "notifications") renderNotifications(node);
  else if (activeTab === "chat") renderChat(node);
  else if (activeTab === "security") renderSecurity(node);
  else if (activeTab === "about") renderAbout(node);
  else renderPrivacy(node);
}


  
function renderAccount(node) {
  const user = auth()?.getUser?.() || {};

  const email = user.email || "—";
  const isVerified = Boolean(
    user.email_confirmed_at || user.confirmed_at
  );

  const createdAt = user.created_at
    ? new Date(user.created_at).toLocaleDateString(
        english() ? "en-US" : "ne-NP",
        {
          year: "numeric",
          month: "long",
          day: "numeric"
        }
      )
    : "—";

  const accountId = user.id || "—";

  node.innerHTML = `
    <section class="saino-settings-section">
      <h3>${tr("Account information", "खाता विवरण")}</h3>

      <div class="saino-settings-row">
        <div>
          <strong>${tr("Email address", "इमेल ठेगाना")}</strong>
          <p>${esc(email === "—" ? tr("Not available", "उपलब्ध छैन") : email)}</p>
        </div>
        <span class="saino-settings-readonly">
          ${tr("Signed in", "लगइन भएको")}
        </span>
      </div>

      <div class="saino-settings-row">
        <div>
          <strong>Email verification</strong>
          <p>${isVerified ? "Verified" : "Not verified"}</p>
        </div>
      </div>

      <div class="saino-settings-row">
        <div>
          <strong>Account created</strong>
          <p>${esc(createdAt)}</p>
        </div>
      </div>

      <div class="saino-settings-row">
        <div>
          <strong>Account ID</strong>
          <p>${esc(accountId)}</p>
        </div>
      </div>
    </section>

    <form data-settings-password-form>
      <section class="saino-settings-section">
        <h3>${tr("Change password", "पासवर्ड परिवर्तन")}</h3>

        <div class="saino-settings-field">
          <label for="settings-current-password">
            ${tr("Current password", "हालको पासवर्ड")}
          </label>
          <div class="saino-password-input">
            <input
              id="settings-current-password"
              name="currentPassword"
              type="password"
              autocomplete="current-password"
              required
            />
            <button type="button"
              data-password-toggle="settings-current-password"
              aria-label="Show password">👁</button>
          </div>
        </div>

        <div class="saino-settings-field">
          <label for="settings-new-password">
            ${tr("New password", "नयाँ पासवर्ड")}
          </label>
          <div class="saino-password-input">
            <input
              id="settings-new-password"
              name="newPassword"
              type="password"
              autocomplete="new-password"
              minlength="8"
              required
            />
            <button type="button"
              data-password-toggle="settings-new-password"
              aria-label="Show password">👁</button>
          </div>
        </div>

        <div class="saino-settings-field">
          <label for="settings-confirm-password">
            ${tr("Confirm new password", "नयाँ पासवर्ड पुनः लेख्नुहोस्")}
          </label>
          <div class="saino-password-input">
            <input
              id="settings-confirm-password"
              name="confirmPassword"
              type="password"
              autocomplete="new-password"
              minlength="8"
              required
            />
            <button type="button"
              data-password-toggle="settings-confirm-password"
              aria-label="Show password">👁</button>
          </div>
        </div>

        <button type="submit" class="saino-settings-primary">
          ${tr("Update password", "पासवर्ड परिवर्तन गर्नुहोस्")}
        </button>
      </section>
    </form>
  `;
}


  function renderGeneral(node) {
    const language = settings.general.language || "ne";
    const theme = settings.general.theme || readTheme();

    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Language", "भाषा")}</h3>

        <label class="saino-settings-field">
          <span>${tr("App language", "एपको भाषा")}</span>

          <select name="settings-language" data-settings-language>
            <option value="ne" ${language === "ne" ? "selected" : ""}>नेपाली</option>
            <option value="en" ${language === "en" ? "selected" : ""}>English</option>
          </select>
        </label>
      </section>

      <section class="saino-settings-section">
        <h3>${tr("Appearance", "देखावट")}</h3>

        <label class="saino-settings-field">
          <span>${tr("Theme", "थिम")}</span>

          <select name="settings-theme" data-settings-theme>
            <option value="light" ${theme === "light" ? "selected" : ""}>
              ${tr("Light", "लाइट")}
            </option>
            <option value="dark" ${theme === "dark" ? "selected" : ""}>
              ${tr("Dark", "डार्क")}
            </option>
          </select>
        </label>
      </section>
    `;
  }

  
function renderNotifications(node) {
  const p = preferences.notifications;
  const soundApi = global.SainoNotificationSound;

  const soundSettings = soundApi?.getSettings?.() || {
    mode: "sound",
    message: { sound: "water-drop", customSoundAvailable: false },
    other: { sound: "water-drop", customSoundAvailable: false },
    soundOptions: []
  };

  const options = Array.isArray(soundSettings.soundOptions)
    ? soundSettings.soundOptions
    : [];

  const supported = Boolean(
    pushStatus?.ok &&
    pushStatus.data &&
    pushStatus.data.subscribed !== undefined
  );

  const subscribed = Boolean(pushStatus?.data?.subscribed);

  const soundCategory = (category, title, item) => {
    const selected = item?.sound || "water-drop";
    const custom = Boolean(item?.customSoundAvailable);

    return `
      <section class="saino-settings-sound-category">
        <h4>${title}</h4>

        <label class="saino-settings-field">
          <span>${tr("Choose sound", "आवाज छान्नुहोस्")}</span>

          <select
            data-settings-sound
            data-sound-category="${category}"
            ${soundApi ? "" : "disabled"}
          >
            ${options.map(option => `
              <option value="${esc(option.id)}"
                ${selected === option.id ? "selected" : ""}>
                ${esc(option.label)}
              </option>
            `).join("")}

            ${custom || selected === "custom" ? `
              <option value="custom" ${selected === "custom" ? "selected" : ""}>
                ${tr("My custom sound", "मेरो आफ्नै आवाज")}
              </option>
            ` : ""}
          </select>
        </label>

        <input
          type="file"
          accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm,.flac"
          data-settings-custom-sound
          data-sound-category="${category}"
          hidden
          ${soundApi ? "" : "disabled"}
        >

        <div class="saino-settings-row">
          <button
            type="button"
            class="saino-settings-primary"
            data-settings-action="choose-custom-sound"
            data-sound-category="${category}"
            ${soundApi ? "" : "disabled"}
          >
            ${tr("Choose audio file", "आवाजको फाइल छान्नुहोस्")}
          </button>

          ${custom ? `
            <button
              type="button"
              data-settings-action="remove-custom-sound"
              data-sound-category="${category}"
            >
              ${tr("Remove", "हटाउनुहोस्")}
            </button>
          ` : ""}
        </div>
      </section>
    `;
  };

  node.innerHTML = `
    <section class="saino-settings-section">
      <h3>${tr("Push notifications", "Push सूचनाहरू")}</h3>

      ${!supported ? `
        <div class="saino-settings-notice">
          ${esc(pushStatus?.message || tr(
            "Push status is not available.",
            "Push को अवस्था उपलब्ध छैन।"
          ))}
        </div>
      ` : `
        <div class="saino-settings-row">
          <div>
            <strong>${tr("Browser notifications", "ब्राउजर सूचना")}</strong>
            <p>${subscribed
              ? tr("Enabled", "चालु छ")
              : tr("Disabled", "बन्द छ")}</p>
          </div>

          <button
            type="button"
            class="saino-settings-primary"
            data-settings-action="toggle-push"
            ${busy ? "disabled" : ""}
          >
            ${subscribed
              ? tr("Turn off", "बन्द गर्नुहोस्")
              : tr("Turn on", "चालु गर्नुहोस्")}
          </button>
        </div>
      `}
    </section>

    <section class="saino-settings-section">
      <h3>${tr("Notification types", "सूचनाका प्रकार")}</h3>

      ${toggleField("notifications", "messages_enabled",
        tr("Messages", "सन्देश"), "", p.messages_enabled)}

      ${toggleField("notifications", "friend_requests_enabled",
        tr("Friend requests", "मित्र अनुरोध"), "", p.friend_requests_enabled)}

      ${toggleField("notifications", "followers_enabled",
        tr("New followers", "नयाँ फलोअर"), "", p.followers_enabled)}

      ${toggleField("notifications", "reactions_enabled",
        tr("Reactions", "प्रतिक्रिया"), "", p.reactions_enabled)}

      ${toggleField("notifications", "comments_enabled",
        tr("Comments", "टिप्पणी"), "", p.comments_enabled)}

      ${toggleField("notifications", "group_notifications_enabled",
        tr("Groups", "समूह"), "", p.group_notifications_enabled)}

      ${toggleField("notifications", "birthday_reminders_enabled",
        tr("Birthday reminders", "जन्मदिन सम्झना"), "", p.birthday_reminders_enabled)}

      ${toggleField("notifications", "email_notifications_enabled",
        tr("Email notifications", "इमेल सूचना"), "", p.email_notifications_enabled)}
    </section>

    <section class="saino-settings-section">
      <h3>${tr("Notification preferences", "सूचना प्राथमिकता")}</h3>

      ${toggleField("notifications", "notification_previews_enabled",
        tr("Show message previews", "सन्देशको Preview देखाउने"),
        "", p.notification_previews_enabled)}

      ${toggleField("notifications", "in_app_sound_enabled",
        tr("In-app sound", "एपभित्र आवाज"),
        "", p.in_app_sound_enabled)}

      ${toggleField("notifications", "in_app_vibration_enabled",
        tr("Vibration", "कम्पन"),
        "", p.in_app_vibration_enabled)}

      ${toggleField("notifications", "quiet_hours_enabled",
        tr("Quiet hours", "शान्त समय"),
        tr("Pause eligible push notifications during selected hours.",
          "छानिएको समयमा लागू हुने Push सूचनाहरू रोक्ने।"),
        p.quiet_hours_enabled)}

      <div class="saino-settings-quiet-hours">
        <div class="saino-settings-quiet-hours-heading">
          <strong>${tr("Quiet hours schedule", "शान्त समय तालिका")}</strong>
          <span>${p.quiet_hours_enabled
            ? tr("Enabled", "चालु")
            : tr("Disabled", "बन्द")}</span>
        </div>

        <div class="saino-settings-quiet-hours-times">
          <label class="saino-settings-field">
            <span>${tr("Start time", "सुरु हुने समय")}</span>
            <input
              type="time"
              data-pref-section="notifications"
              data-pref-key="quiet_hours_start"
              value="${esc((p.quiet_hours_start || "22:00").slice(0, 5))}"
              ${p.quiet_hours_enabled ? "" : "disabled"}
            >
          </label>

          <label class="saino-settings-field">
            <span>${tr("End time", "समाप्त हुने समय")}</span>
            <input
              type="time"
              data-pref-section="notifications"
              data-pref-key="quiet_hours_end"
              value="${esc((p.quiet_hours_end || "07:00").slice(0, 5))}"
              ${p.quiet_hours_enabled ? "" : "disabled"}
            >
          </label>
        </div>

        <label class="saino-settings-field">
          <span>${tr("Timezone", "समय क्षेत्र")}</span>
          <input
            type="text"
            maxlength="80"
            data-pref-section="notifications"
            data-pref-key="quiet_hours_timezone"
            value="${esc(p.quiet_hours_timezone || "UTC")}"
            ${p.quiet_hours_enabled ? "" : "disabled"}
          >
        </label>

        <p class="saino-settings-hint">
          ${tr(
            "Push delivery uses this saved schedule and timezone.",
            "Push सूचना पठाउँदा सुरक्षित गरिएको समय तालिका र समय क्षेत्र लागू हुन्छ।"
          )}
        </p>
      </div>
    </section>

    <section class="saino-settings-section">
      <h3>${tr("Notification sound", "सूचनाको आवाज")}</h3>

      <label class="saino-settings-field">
        <span>${tr("Alert style", "सूचनाको शैली")}</span>

        <select data-settings-sound-mode ${soundApi ? "" : "disabled"}>
          <option value="sound" ${soundSettings.mode === "sound" ? "selected" : ""}>
            ${tr("Sound", "आवाज")}
          </option>
          <option value="vibration" ${soundSettings.mode === "vibration" ? "selected" : ""}>
            ${tr("Vibration", "कम्पन")}
          </option>
          <option value="silent" ${soundSettings.mode === "silent" ? "selected" : ""}>
            ${tr("Silent", "मौन")}
          </option>
        </select>
      </label>

      ${soundCategory("message", tr("Message sound", "सन्देशको आवाज"), soundSettings.message)}
      ${soundCategory("other", tr("Other notification sound", "अन्य सूचनाको आवाज"), soundSettings.other)}
    </section>
  `;
}

  
function renderChat(node) {
  const old = settings.chat;
  const p = preferences.chat;

  node.innerHTML = `
    <section class="saino-settings-section">
      <h3>${tr("Chat preferences", "च्याट प्राथमिकता")}</h3>

      ${toggleField("chat", "emoji_shortcuts_enabled",
        tr("Emoji shortcuts", "इमोजी Shortcut"),
        "", p.emoji_shortcuts_enabled)}

      ${toggleField("chat", "media_visibility_in_gallery",
        tr("Show downloaded media in gallery", "डाउनलोड भएका Media Gallery मा देखाउने"),
        "", p.media_visibility_in_gallery)}

      <label class="saino-settings-field">
        <span>${tr("Message text size", "सन्देशको अक्षर")}</span>

        <select data-settings-chat-font-size>
          <option value="small" ${old.fontSize === "small" ? "selected" : ""}>${tr("Small", "सानो")}</option>
          <option value="normal" ${old.fontSize === "normal" ? "selected" : ""}>${tr("Normal", "सामान्य")}</option>
          <option value="large" ${old.fontSize === "large" ? "selected" : ""}>${tr("Large", "ठूलो")}</option>
        </select>
      </label>

      <label class="saino-settings-field">
        <span>${tr("Chat wallpaper", "च्याट पृष्ठभूमि")}</span>

        <select
          data-pref-section="chat"
          data-pref-key="wallpaper"
        >
          <option value="default" ${p.wallpaper === "default" ? "selected" : ""}>
            ${tr("Default", "पूर्वनिर्धारित")}
          </option>
          <option value="soft" ${p.wallpaper === "soft" ? "selected" : ""}>
            ${tr("Soft", "हल्का")}
          </option>
          <option value="nature" ${p.wallpaper === "nature" ? "selected" : ""}>
            ${tr("Nature", "प्रकृति")}
          </option>
          <option value="dusk" ${p.wallpaper === "dusk" ? "selected" : ""}>
            ${tr("Dusk", "साँझ")}
          </option>
        </select>
      </label>

      ${toggleField("legacy-chat", "enterToSend",
        tr("Enter to send", "Enter थिचेर पठाउने"),
        "",
        old.enterToSend)}
    </section>

    <section class="saino-settings-section">
      <h3>${tr("Media and downloads", "Media र Download")}</h3>

      ${selectField("chat", "media_auto_download_photos",
        tr("Photos", "फोटो"),
        ["wifi", "always", "never"],
        p.media_auto_download_photos)}

      ${selectField("chat", "media_auto_download_videos",
        tr("Videos", "भिडियो"),
        ["wifi", "always", "never"],
        p.media_auto_download_videos)}

      ${selectField("chat", "media_auto_download_documents",
        tr("Documents", "कागजात"),
        ["wifi", "always", "never"],
        p.media_auto_download_documents)}
    </section>

    <section class="saino-settings-section">
      <h3>${tr("Disappearing messages", "आफैँ हराउने सन्देश")}</h3>

      <label class="saino-settings-field">
        <span>${tr("Default message timer", "सन्देश रहने समय")}</span>

        <select
          data-pref-section="chat"
          data-pref-key="disappearing_messages_seconds"
        >
          <option value="0" ${Number(p.disappearing_messages_seconds) === 0 ? "selected" : ""}>${tr("Off", "बन्द")}</option>
          <option value="86400" ${Number(p.disappearing_messages_seconds) === 86400 ? "selected" : ""}>24 ${tr("hours", "घण्टा")}</option>
          <option value="604800" ${Number(p.disappearing_messages_seconds) === 604800 ? "selected" : ""}>7 ${tr("days", "दिन")}</option>
          <option value="7776000" ${Number(p.disappearing_messages_seconds) === 7776000 ? "selected" : ""}>90 ${tr("days", "दिन")}</option>
        </select>
      </label>

      <p class="saino-settings-hint">
        ${tr(
          "This default applies to new conversations you create. Existing conversations keep their current timer until changed in that conversation.",
          "यो Default तपाईंले नयाँ बनाउने कुराकानीमा लागू हुन्छ। पुराना कुराकानीमा अहिलेको Timer नै रहन्छ, त्यसलाई सम्बन्धित कुराकानीबाट परिवर्तन गर्न सकिन्छ।"
        )}
      </p>
    </section>
  `;
}


function renderPrivacy(node) {
  if (birthdayLoadError) {
    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Birthday privacy", "जन्ममिति गोपनीयता")}</h3>
        <p class="saino-settings-notice">${esc(birthdayLoadError)}</p>
      </section>

      ${renderPrivacyLists()}
    `;
    return;
  }

  if (!birthdaySettings) {
    node.innerHTML = `
      <div class="saino-settings-loading">
        ${tr("Loading privacy settings…", "गोपनीयता सेटिङ लोड हुँदैछ…")}
      </div>

      ${renderPrivacyLists()}
    `;
    return;
  }

  const p = preferences.privacy;
  const hasBirthday = Boolean(birthdaySettings.dateOfBirth);
  const today = localDateString();

  // Only values accepted by the current Supabase constraints.
  const visibility = ["public", "friends", "only_me"];
  const requestOptions = ["everyone", "friends_of_friends", "nobody"];
  const interactionOptions = ["everyone", "friends", "nobody"];

  // Normalize legacy/invalid values for display.
  const storyValue = visibility.includes(p.story_visibility)
    ? p.story_visibility
    : "friends";

  const messageValue = ["friends", "nobody"].includes(p.messages_from)
    ? p.messages_from
    : "friends";

  node.innerHTML = `
    <section class="saino-settings-section">
      <h3>${tr("Birthday privacy", "जन्ममिति गोपनीयता")}</h3>

      <label class="saino-settings-field">
        <span>${tr("Date of birth", "जन्ममिति")}</span>
        <input
          type="date"
          data-settings-birthday-date
          value="${esc(birthdaySettings.dateOfBirth || "")}"
          max="${today}"
          autocomplete="bday"
        >
      </label>

      <label class="saino-settings-field">
        <span>${tr("Who can see your birthday?", "जन्मदिन कसले देख्न पाउने?")}</span>
        <select data-settings-birthday-visibility
          ${hasBirthday ? "" : "disabled"}>
          <option value="only_me"
            ${birthdaySettings.birthdayVisibility === "only_me" ? "selected" : ""}>
            ${tr("Only me", "मात्र म")}
          </option>
          <option value="friends"
            ${birthdaySettings.birthdayVisibility === "friends" ? "selected" : ""}>
            ${tr("Friends", "साथीहरू")}
          </option>
          <option value="public"
            ${birthdaySettings.birthdayVisibility === "public" ? "selected" : ""}>
            ${tr("Everyone", "सबैले")}
          </option>
        </select>
      </label>

      ${toggleField(
        "legacy-birthday",
        "showBirthYear",
        tr("Show birth year", "जन्म वर्ष देखाउने"),
        "",
        birthdaySettings.showBirthYear
      )}
    </section>

    <section class="saino-settings-section">
      <h3>${tr("Profile visibility", "प्रोफाइल कसले देख्ने")}</h3>

      ${selectField(
        "privacy",
        "profile_photo_visibility",
        tr("Profile photo", "प्रोफाइल फोटो"),
        visibility,
        p.profile_photo_visibility
      )}

      ${selectField(
        "privacy",
        "about_visibility",
        tr("About information", "About विवरण"),
        visibility,
        p.about_visibility
      )}

      ${selectField(
        "privacy",
        "friends_list_visibility",
        tr("Friends list", "साथी सूची"),
        visibility,
        p.friends_list_visibility
      )}

      ${selectField(
        "privacy",
        "default_post_visibility",
        tr("Default post audience", "पोस्टको Default दर्शक"),
        visibility,
        p.default_post_visibility
      )}

      ${selectField(
        "privacy",
        "story_visibility",
        tr("Story audience", "Story दर्शक"),
        visibility,
        storyValue
      )}
    </section>

    <section class="saino-settings-section">
      <h3>${tr("Connections and interactions", "सम्पर्क र अन्तरक्रिया")}</h3>

      ${selectField(
        "privacy",
        "friend_requests_from",
        tr("Friend requests from", "मित्र अनुरोध कसबाट"),
        requestOptions,
        p.friend_requests_from
      )}

      ${selectField(
        "privacy",
        "messages_from",
        tr("Messages from", "सन्देश कसबाट"),
        ["friends", "nobody"],
        messageValue
      )}

      ${selectField(
        "privacy",
        "tags_from",
        tr("Tags and mentions from", "Tag र Mention कसबाट"),
        interactionOptions,
        p.tags_from
      )}
    </section>

    <section class="saino-settings-section">
      <h3>${tr("Activity and visibility", "गतिविधि र दृश्यता")}</h3>

      ${selectField(
        "privacy",
        "online_status_visibility",
        tr("Online status", "Online स्थिति"),
        interactionOptions,
        p.online_status_visibility
      )}

      ${selectField(
        "privacy",
        "last_seen_visibility",
        tr("Last seen", "Last Seen"),
        interactionOptions,
        p.last_seen_visibility
      )}

      ${toggleField(
        "privacy",
        "read_receipts_enabled",
        tr("Read receipts", "Read Receipt"),
        "",
        p.read_receipts_enabled
      )}

      ${toggleField(
        "privacy",
        "typing_indicator_enabled",
        tr("Typing indicator", "Typing संकेत"),
        "",
        p.typing_indicator_enabled
      )}
    </section>

    <section class="saino-settings-section">
      <h3>${tr("Discovery and review", "खोज र समीक्षा")}</h3>

      ${toggleField(
        "privacy",
        "discoverable_by_email",
        tr("Find me by email", "इमेलबाट मलाई खोज्न मिल्ने"),
        "",
        p.discoverable_by_email
      )}

      ${toggleField(
        "privacy",
        "discoverable_by_phone",
        tr("Find me by phone", "फोनबाट मलाई खोज्न मिल्ने"),
        "",
        p.discoverable_by_phone
      )}

      ${toggleField(
        "privacy",
        "search_engine_indexing",
        tr("Search engine visibility", "Search Engine मा देखिने"),
        "",
        p.search_engine_indexing
      )}

      ${toggleField(
        "privacy",
        "tag_review_required",
        tr("Review tags before appearing", "Tag देखिनुअघि समीक्षा गर्ने"),
        "",
        p.tag_review_required
      )}
    </section>

    ${renderPrivacyLists()}

    <p class="saino-settings-hint">
      ${tr(
        "These options are stored in your account. Related database policies and application services must enforce them for complete privacy.",
        "यी विकल्प खातामा सुरक्षित हुन्छन्। पूर्ण गोपनीयताका लागि सम्बन्धित Database Policy र App सेवाले पनि लागू गर्नुपर्छ।"
      )}
    </p>
  `;
}

  function privacyProfileName(profile, fallback) {
    const fullName = [
      profile?.first_name,
      profile?.last_name
    ].filter(Boolean).join(" ").trim();

    return String(
      profile?.name ||
      fullName ||
      fallback ||
      tr("Saino user", "Saino प्रयोगकर्ता")
    );
  }

  function renderPrivacyLists() {
    const renderRows = (rows, kind) => {
      if (!rows.length) {
        return `<p class="saino-settings-description">${
          kind === "blocked"
            ? tr("No blocked users.", "कुनै Block गरिएको प्रयोगकर्ता छैन।")
            : tr("No hidden stories.", "लुकाइएको Story छैन।")
        }</p>`;
      }

      return rows.map(row => {
        const isBlocked = kind === "blocked";
        const profileData = row.profile || {};
        const targetId = isBlocked
          ? row.blocked_id
          : row.hidden_user_id;

        const name = privacyProfileName(profileData, targetId);

        return `
          <div class="saino-settings-row">
            <div>
              <strong>${esc(name)}</strong>
            </div>

            <button
              type="button"
              class="saino-settings-primary"
              data-settings-action="${isBlocked ? "unblock-user" : "unhide-story"}"
              data-target-user-id="${esc(targetId)}"
            >
              ${isBlocked
                ? tr("Unblock", "Unblock")
                : tr("Unhide", "फेरि देखाउने")}
            </button>
          </div>
        `;
      }).join("");
    };

    if (privacyListsLoading) {
      return `
        <section class="saino-settings-section">
          <h3>${tr("Blocked users", "Block गरिएका प्रयोगकर्ता")}</h3>
          <p class="saino-settings-description">
            ${tr("Loading…", "लोड हुँदैछ…")}
          </p>
        </section>
      `;
    }

    if (privacyListsError) {
      return `
        <section class="saino-settings-section">
          <p class="saino-settings-notice">${esc(privacyListsError)}</p>

          <button
            type="button"
            class="saino-settings-primary"
            data-settings-action="reload-privacy-lists"
          >
            ${tr("Try again", "फेरि प्रयास गर्नुहोस्")}
          </button>
        </section>
      `;
    }

    return `
      <section class="saino-settings-section">
        <h3>${tr("Blocked users", "Block गरिएका प्रयोगकर्ता")}</h3>
        ${renderRows(blockedUsers, "blocked")}
      </section>

      <section class="saino-settings-section">
        <h3>${tr("Hidden stories", "लुकाइएका Story")}</h3>
        ${renderRows(hiddenStories, "hidden")}
      </section>
    `;
  }

  async function refreshPrivacyLists() {
    const requestId = ++privacyListsRequestId;
    const expectedUserId = currentUserId();

    privacyListsLoading = true;
    privacyListsError = "";
    render();

    try {
      const settingsApi = api();

      if (
        !settingsApi?.loadBlockedUsers ||
        !settingsApi?.loadHiddenStories
      ) {
        throw new Error(
          tr(
            "Privacy management service is unavailable.",
            "गोपनीयता व्यवस्थापन सेवा उपलब्ध छैन।"
          )
        );
      }

      const [blocked, hidden] = await Promise.all([
        settingsApi.loadBlockedUsers(),
        settingsApi.loadHiddenStories()
      ]);

      if (
        requestId !== privacyListsRequestId ||
        currentUserId() !== expectedUserId
      ) return;

      blockedUsers = Array.isArray(blocked) ? blocked : [];
      hiddenStories = Array.isArray(hidden) ? hidden : [];

    } catch (error) {
      if (
        requestId !== privacyListsRequestId ||
        currentUserId() !== expectedUserId
      ) return;

      privacyListsError = error?.message || tr(
        "Could not load privacy lists.",
        "गोपनीयता सूची लोड गर्न सकिएन।"
      );

    } finally {
      if (
        requestId === privacyListsRequestId &&
        currentUserId() === expectedUserId
      ) {
        privacyListsLoading = false;
        render();
      }
    }
  }

  
function renderSecurity(node) {
  node.innerHTML = `
    <section class="saino-settings-section saino-settings-logout-section">
      <h3>${tr("Log out", "लगआउट")}</h3>

      <button
        type="button"
        class="saino-settings-logout"
        data-settings-action="logout"
        ${busy ? "disabled" : ""}
      >
        ${tr("Log out", "लगआउट गर्नुहोस्")}
      </button>
    </section>
  `;
}

  

function renderAbout(node) {
  node.innerHTML = `
    <section class="saino-settings-section saino-settings-about">
      <div
        class="saino-settings-about-emblem"
        style="
          width: 132px;
          height: 132px;
          margin: 0 auto 16px;
          padding: 6px;
          box-sizing: border-box;
          border-radius: 50%;
          background: #003893;
          display: grid;
          place-items: center;
        "
      >
        <div
          style="
            width: 100%;
            height: 100%;
            padding: 5px;
            box-sizing: border-box;
            border-radius: 50%;
            background: #DC143C;
            display: grid;
            place-items: center;
          "
        >
          <div
            style="
              width: 100%;
              height: 100%;
              border-radius: 50%;
              background: #FFFFFF;
              display: grid;
              place-items: center;
            "
          >
            <img
              class="saino-settings-about-logo"
              src="assets/images/saino-logo-512.png"
              alt="Saino"
              width="88"
              height="88"
              loading="eager"
              decoding="async"
              style="
                width: 88px;
                height: 88px;
                object-fit: contain;
                display: block;
              "
            >
          </div>
        </div>
      </div>

      <h3>Saino</h3>
      <p>${tr("नेपाली मन, नेपाली संग", "नेपाली मन, नेपाली संग")}</p>

      <p class="saino-settings-description">
        ${tr(
          "A place to chat and stay connected with friends.",
          "साथीहरूसँग जोडिने र कुराकानी गर्ने ठाउँ।"
        )}
      </p>
    </section>

    <section class="saino-settings-section">
      <h3>${tr("App information", "एपको जानकारी")}</h3>

      <div class="saino-settings-row">
        <div>
          <strong>${tr("Language", "भाषा")}</strong>
          <p>${settings.general.language === "en" ? "English" : "नेपाली"}</p>
        </div>
      </div>

      <div class="saino-settings-row">
        <div>
          <strong>${tr("Theme", "थिम")}</strong>
          <p>${settings.general.theme === "dark"
            ? tr("Dark", "डार्क")
            : tr("Light", "लाइट")}</p>
        </div>
      </div>

      <div class="saino-settings-row">
        <div>
          <strong>${tr("App version", "एप संस्करण")}</strong>
          <p data-saino-app-version>
            ${tr("Loading…", "लोड हुँदैछ…")}
          </p>
        </div>
      </div>
    </section>
  `;

  const versionNode = node.querySelector("[data-saino-app-version]");
  if (!versionNode) return;

  fetch(new URL("sw.js", document.baseURI), {
    cache: "no-store"
  })
    .then(response => {
      if (!response.ok) {
        throw new Error("Could not load app version.");
      }
      return response.text();
    })
    .then(source => {
      const match = source.match(
        /const\s+SAINO_APP_VERSION\s*=\s*["']([^"']+)["']/
      );

      if (!match) {
        throw new Error("App version was not found in sw.js.");
      }

      if (versionNode.isConnected) {
        versionNode.textContent = match[1];
      }
    })
    .catch(() => {
      if (versionNode.isConnected) {
        versionNode.textContent = tr(
          "Unavailable",
          "उपलब्ध छैन"
        );
      }
    });
}



  async function refreshBirthdaySettings() {
    const requestId = ++birthdayRequestId;
    const expectedUserId = currentUserId();

    birthdaySettings = null;
    birthdayLoadError = "";
    render();

    if (!profile()?.getMyBirthdaySettings ||
        !profile()?.updateMyBirthdaySettings) {
      birthdayLoadError = tr(
        "Profile privacy service is unavailable.",
        "प्रोफाइल गोपनीयता सेवा उपलब्ध छैन।"
      );
      render();
      return;
    }

    try {
      const result = await profile().getMyBirthdaySettings();

      if (
        requestId !== birthdayRequestId ||
        currentUserId() !== expectedUserId
      ) return;

      birthdaySettings = result || {
        dateOfBirth: "",
        birthdayVisibility: "only_me",
        showBirthYear: false
      };
    } catch (error) {
      if (
        requestId !== birthdayRequestId ||
        currentUserId() !== expectedUserId
      ) return;

      birthdayLoadError = error?.message || tr(
        "Could not load birthday privacy.",
        "जन्मदिन गोपनीयता लोड गर्न सकिएन।"
      );
    }

    render();
  }

  async function saveBirthdayPatch(patch, control) {
    if (!birthdaySettings) return;

    const expectedUserId = currentUserId();
    const previous = { ...birthdaySettings };
    const next = { ...birthdaySettings, ...patch };

    if (control) control.disabled = true;

    try {
      const result = await profile().updateMyBirthdaySettings(next);

      if (currentUserId() !== expectedUserId) return;

      birthdaySettings = result || next;
      notify(tr("Privacy saved.", "गोपनीयता सुरक्षित भयो।"));
      render();
    } catch (error) {
      if (currentUserId() !== expectedUserId) return;

      birthdaySettings = previous;

      notify(
        error?.message || tr("Could not save privacy.", "गोपनीयता सुरक्षित भएन।"),
        "error"
      );

      render();
    }
  }


  async function refreshPushStatus() {
    const requestId = ++pushRequestId;
    const expectedUserId = currentUserId();

    const isCurrentRequest = () =>
      requestId === pushRequestId &&
      currentUserId() === expectedUserId;

    try {
      if (
        !global.isSecureContext ||
        !global.navigator?.serviceWorker ||
        !global.PushManager
      ) {
        if (!isCurrentRequest()) return;

        pushStatus = {
          ok: false,
          message: tr(
            "Web Push requires a secure browser connection.",
            "Web Push का लागि सुरक्षित ब्राउजर कनेक्सन आवश्यक छ।"
          )
        };

        render();
        return;
      }

      const registration =
        await global.navigator.serviceWorker.getRegistration();

      if (!isCurrentRequest()) return;

      if (!registration) {
        pushStatus = {
          ok: false,
          message: tr(
            "Push is not configured yet: this app has no registered Service Worker.",
            "Push सुविधा अझै जडान गरिएको छैन।"
          )
        };

        render();
        return;
      }

      const status = await push()?.getStatus?.();

      if (!isCurrentRequest()) return;

      pushStatus = status || {
        ok: false,
        message: tr(
          "Push notification service is unavailable.",
          "Push सूचना सेवा उपलब्ध छैन।"
        )
      };

    } catch (error) {
      if (!isCurrentRequest()) return;

      pushStatus = {
        ok: false,
        message: error?.message || tr(
          "Could not check notification status.",
          "सूचनाको अवस्था जाँच गर्न सकिएन।"
        )
      };
    }

    if (isCurrentRequest()) render();
  }


  
  async function open(requestedTab = "account") {
    const overlay = ensureOverlay();
    const expectedUserId = currentUserId();

    if (!expectedUserId) {
      notify(tr("Please sign in first.", "पहिले लगइन गर्नुहोस्।"), "error");
      return;
    }

    const allowedTabs = [
      "account",
      "general",
      "notifications",
      "chat",
      "privacy",
      "security",
      "about"
    ];

    activeTab = allowedTabs.includes(requestedTab)
      ? requestedTab
      : "account";

    overlay.hidden = false;
    document.body.classList.add("saino-settings-open");

    pushStatus = null;
    userId = expectedUserId;

    renderLoading();

    try {
      const loaded = await loadSettings(expectedUserId);

      if (!loaded || currentUserId() !== expectedUserId) return;

      render();

      await loadPreferences(expectedUserId);

      if (currentUserId() !== expectedUserId) return;

      if (activeTab === "notifications") {
        refreshPushStatus();
      } else if (activeTab === "privacy") {
        refreshBirthdaySettings();
        refreshPrivacyLists();
      }

    } catch (error) {
      if (currentUserId() !== expectedUserId) return;

      const node = content();

      if (node) {
        node.innerHTML = `
          <div class="saino-settings-error">
            ${esc(error.message || tr(
              "Could not load settings.",
              "सेटिङ लोड गर्न सकिएन।"
            ))}
          </div>
        `;
      }
    }
  }


  function close() {
    const overlay = root();

    if (overlay) overlay.hidden = true;

    document.body.classList.remove("saino-settings-open");
  }

  async function togglePush() {
    if (busy || !pushStatus?.ok) return;

    busy = true;
    render();

    try {
      const subscribed = Boolean(pushStatus.data?.subscribed);

      const result = subscribed
        ? await push()?.disable?.()
        : await push()?.enable?.();

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          tr("Could not update push notifications.", "Push सूचना परिवर्तन भएन।")
        );
      }

      notify(
        subscribed
          ? tr("Push notifications disabled.", "Push सूचना बन्द भयो।")
          : tr("Push notifications enabled.", "Push सूचना चालु भयो।")
      );

      await refreshPushStatus();
    } catch (error) {
      notify(
        error?.message || tr("Something went wrong.", "केही समस्या भयो।"),
        "error"
      );
    } finally {
      busy = false;
      render();
    }
  }

  async function handlePasswordSubmit(event) {
    const form = event.target.closest(
      "[data-settings-password-form]"
    );

    if (!form) return;

    event.preventDefault();

    const currentPassword =
      form.elements.currentPassword.value;

    const newPassword =
      form.elements.newPassword.value;

    const confirmPassword =
      form.elements.confirmPassword.value;

    const submitButton =
      form.querySelector('[type="submit"]');

    if (newPassword.length < 8) {
      notify("New password must be at least 8 characters.", "error");
      return;
    }

    if (newPassword !== confirmPassword) {
      notify("New passwords do not match.", "error");
      return;
    }

    if (currentPassword === newPassword) {
      notify("New password must be different.", "error");
      return;
    }

    if (!auth()?.changePassword) {
      notify("Password service is unavailable.", "error");
      return;
    }

    if (submitButton) submitButton.disabled = true;

    try {
      await auth().changePassword(
        currentPassword,
        newPassword
      );

      notify("Password updated successfully.");

      form.reset();
    } catch (error) {
      console.error(
        "[Saino Settings] Password update failed:",
        error
      );

      notify(
        error?.message || "Unable to update password.",
        "error"
      );
    } finally {
      if (submitButton?.isConnected) {
        submitButton.disabled = false;
      }
    }
  }

  async function handleChange(event) {
    const target = event.target;
    if (!target?.closest) return;

    const pref = target.closest("[data-pref-section]");

    if (pref) {
      const section = pref.dataset.prefSection;
      const key = pref.dataset.prefKey;

      if (section === "legacy-chat") {
        const previous = settings.chat.enterToSend;

        try {
          await savePatch("chat", { enterToSend: pref.checked });
          notify(tr("Chat preference saved.", "च्याट प्राथमिकता सुरक्षित भयो।"));
        } catch (error) {
          settings.chat.enterToSend = previous;
          render();
          notify(error.message, "error");
        }
        return;
      }

      if (section === "legacy-birthday") {
        await saveBirthdayPatch({ showBirthYear: pref.checked }, pref);
        return;
      }

      if (!PREFERENCE_METHODS[section] || !key) return;

      let value;

      if (pref.type === "checkbox") {
        value = pref.checked;
      } else if (key === "disappearing_messages_seconds") {
        value = Number(pref.value);

        if (![0, 86400, 604800, 7776000].includes(value)) return;
      } else if (key === "quiet_hours_start" ||
                 key === "quiet_hours_end") {
        if (!/^\d{2}:\d{2}$/.test(pref.value)) return;
        value = `${pref.value}:00`;
      } else if (key === "quiet_hours_timezone") {
        value = pref.value.trim();

        if (!value || value.length > 80) {
          notify(tr("Enter a valid timezone.", "सही समय क्षेत्र लेख्नुहोस्।"), "error");
          return;
        }
      } else {
        value = pref.value;
      }

      await savePreference(section, key, value, pref);
      return;
    }

    const themeInput = target.closest("[data-settings-theme]");

    if (themeInput) {
      const previous = settings.general.theme;
      const next = validTheme(themeInput.value);

      settings.general.theme = next;
      applyTheme(next);

      try {
        await savePatch("general", { theme: next });
        notify(tr("Theme saved.", "थिम सुरक्षित भयो।"));
      } catch (error) {
        settings.general.theme = previous;
        applyTheme(previous);

        notify(error.message || tr("Could not save theme.", "थिम सुरक्षित भएन।"), "error");
        render();
      }
      return;
    }

    const birthdayDate = target.closest("[data-settings-birthday-date]");

    if (birthdayDate) {
      const value = birthdayDate.value;
      if (!value) return;

      if (value > localDateString()) {
        notify(
          tr("Date of birth cannot be in the future.", "जन्ममिति भविष्यको हुन मिल्दैन।"),
          "error"
        );

        birthdayDate.value = birthdaySettings?.dateOfBirth || "";
        return;
      }

      await saveBirthdayPatch({ dateOfBirth: value }, birthdayDate);
      return;
    }

    const birthdayVisibility =
      target.closest("[data-settings-birthday-visibility]");

    if (birthdayVisibility) {
      if (!["only_me", "friends", "public"].includes(birthdayVisibility.value)) return;

      await saveBirthdayPatch(
        { birthdayVisibility: birthdayVisibility.value },
        birthdayVisibility
      );
      return;
    }

    const languageInput = target.closest("[data-settings-language]");

    if (languageInput) {
      const value = languageInput.value;

      if (!["ne", "en"].includes(value)) return;

      const previous = settings.general.language;

      global.KSKLanguage?.setLanguage?.(value);

      try {
        await savePatch("general", { language: value });
        notify(tr("Language saved.", "भाषा सुरक्षित भयो।"));
      } catch (error) {
        settings.general.language = previous;

        if (previous) global.KSKLanguage?.setLanguage?.(previous);

        notify(error.message || tr("Could not save language.", "भाषा सुरक्षित भएन।"), "error");
      }

      render();
      return;
    }

    const chatFontSize =
      target.closest("[data-settings-chat-font-size]");

    if (chatFontSize) {
      const previous = settings.chat.fontSize;
      const next = ["small", "normal", "large"].includes(chatFontSize.value)
        ? chatFontSize.value
        : "normal";

      settings.chat.fontSize = next;
      applyChatPreferences(next);

      try {
        await savePatch("chat", { fontSize: next });
        notify(tr("Text size saved.", "अक्षरको आकार सुरक्षित भयो।"));
      } catch (error) {
        settings.chat.fontSize = previous;
        applyChatPreferences(previous);
        notify(error.message, "error");
        render();
      }
    }
  }

  async function handleSoundSettingsChange(event) {
    const target = event.target;
    const soundApi = global.SainoNotificationSound;

    const modeInput = target.closest?.("[data-settings-sound-mode]");

    if (modeInput) {
      try {
        if (!soundApi?.setMode) throw new Error("Sound service unavailable.");

        soundApi.setMode(modeInput.value);
        render();

        notify(tr("Notification preference saved.", "सूचना प्राथमिकता सुरक्षित भयो।"));
      } catch (error) {
        notify(error.message, "error");
        render();
      }
      return;
    }

    const soundInput = target.closest?.("[data-settings-sound]");

    if (soundInput) {
      const category =
        soundInput.dataset.soundCategory === "message" ? "message" : "other";

      try {
        if (!soundApi?.setSound) throw new Error("Sound service unavailable.");

        soundApi.setSound(soundInput.value, category);
        render();

        if (soundApi.getSettings?.().mode === "sound") {
          const played = await soundApi.preview(category);

          if (!played) {
            notify(
              tr("Sound saved, but preview could not play.", "आवाज सुरक्षित भयो, तर Preview बजेन।"),
              "error"
            );
            return;
          }
        }

        notify(tr("Sound saved.", "आवाज सुरक्षित भयो।"));
      } catch (error) {
        notify(error.message || tr("Could not save sound.", "आवाज सुरक्षित भएन।"), "error");
        render();
      }
      return;
    }

    const fileInput = target.closest?.("[data-settings-custom-sound]");
    if (!fileInput) return;

    const file = fileInput.files?.[0];
    if (!file) return;

    const category =
      fileInput.dataset.soundCategory === "message" ? "message" : "other";

    if (!soundApi?.setCustomSound) {
      notify(tr("Sound service is unavailable.", "आवाज सेवा उपलब्ध छैन।"), "error");
      fileInput.value = "";
      return;
    }

    fileInput.disabled = true;

    try {
      await soundApi.setCustomSound(file, category);

      const played = await soundApi.preview(category);

      notify(
        played
          ? tr("Your custom sound was saved.", "आफ्नो आवाज सुरक्षित भयो।")
          : tr("Your sound was saved, but preview could not play.", "आवाज सुरक्षित भयो, तर Preview बजेन।"),
        played ? "success" : "error"
      );

      render();
    } catch (error) {
      notify(error.message || tr("Could not save custom sound.", "आफ्नो आवाज सुरक्षित भएन।"), "error");

      if (fileInput.isConnected) {
        fileInput.disabled = false;
        fileInput.value = "";
      }
    }
  }

  async function handleClick(event) {
    const passwordToggle = event.target.closest(
      "[data-password-toggle]"
    );

    if (passwordToggle) {
      const inputId = passwordToggle.dataset.passwordToggle;
      const input = document.getElementById(inputId);

      if (input) {
        const show = input.type === "password";

        input.type = show ? "text" : "password";

        passwordToggle.setAttribute(
          "aria-label",
          show ? "Hide password" : "Show password"
        );
      }

      return;
    }

    const tabButton = event.target.closest("[data-settings-tab]");

    if (tabButton) {
      activeTab = tabButton.dataset.settingsTab;

      render();

      if (activeTab === "notifications") {
        pushStatus = null;
        render();
        refreshPushStatus();
      } else if (activeTab === "privacy") {
        refreshBirthdaySettings();
        refreshPrivacyLists();
      }

      return;
    }

    const actionButton = event.target.closest("[data-settings-action]");
    if (!actionButton) return;

    const action = actionButton.dataset.settingsAction;

    if (action === "reload-privacy-lists") {
      refreshPrivacyLists();
      return;
    }

    if (
      action === "unblock-user" ||
      action === "unhide-story"
    ) {
      if (busy) return;

      const targetId = actionButton.dataset.targetUserId;
      if (!targetId) return;

      busy = true;
      actionButton.disabled = true;

      try {
        if (action === "unblock-user") {
          await api().unblockUser(targetId);

          notify(
            tr("User unblocked.", "प्रयोगकर्ता Unblock भयो।")
          );
        } else {
          await api().unhideStoryFromUser(targetId);

          notify(
            tr("Story is visible again.", "Story फेरि देखिने भयो।")
          );
        }

        await refreshPrivacyLists();

      } catch (error) {
        notify(
          error?.message || tr(
            "Could not update privacy list.",
            "गोपनीयता सूची परिवर्तन गर्न सकिएन।"
          ),
          "error"
        );

      } finally {
        busy = false;

        if (actionButton.isConnected) {
          actionButton.disabled = false;
        }
      }

      return;
    }

    if (action === "close") {
      close();
      return;
    }

    if (action === "logout") {
      if (busy) return;

      const confirmed = await global.SainoDialog.confirm(
        tr(
          "Are you sure you want to log out?",
          "के तपाईं लगआउट गर्न निश्चित हुनुहुन्छ?"
        ),
        {
          danger: true,
          confirmText: tr("Log out", "लगआउट"),
          cancelText: tr("Cancel", "रद्द गर्नुहोस्")
        }
      );

      if (!confirmed) return;

      if (!auth()?.signOut) {
        notify(
          tr(
            "Sign-out service is unavailable.",
            "लगआउट सेवा उपलब्ध छैन।"
          ),
          "error"
        );
        return;
      }

      busy = true;
      actionButton.disabled = true;

      try {
        await auth().signOut();
        close();
      } catch (error) {
        notify(
          error.message || tr(
            "Could not log out.",
            "लगआउट हुन सकेन।"
          ),
          "error"
        );
      } finally {
        busy = false;
      }

      return;
    }

    if (action === "logout-everywhere") {
      if (busy) return;

      const confirmed = await global.SainoDialog.confirm(
        tr(
          "This will sign out your account from all devices. Continue?",
          "यसले तपाईंको खाता सबै डिभाइसबाट लगआउट गर्नेछ। अगाडि बढ्ने?"
        ),
        {
          danger: true,
          confirmText: tr("Log out everywhere", "सबैबाट लगआउट"),
          cancelText: tr("Cancel", "रद्द गर्नुहोस्")
        }
      );

      if (!confirmed) return;

      if (!auth()?.signOutEverywhere) {
        notify(
          tr(
            "Global sign-out service is unavailable.",
            "सबै डिभाइसबाट लगआउट गर्ने सेवा उपलब्ध छैन।"
          ),
          "error"
        );
        return;
      }

      busy = true;
      actionButton.disabled = true;

      try {
        await auth().signOutEverywhere();
        close();
      } catch (error) {
        notify(
          error.message || tr(
            "Could not sign out from all devices.",
            "सबै डिभाइसबाट लगआउट गर्न सकिएन।"
          ),
          "error"
        );
      } finally {
        busy = false;
      }

      return;
    }

    if (action === "choose-custom-sound") {
      const category =
        actionButton.dataset.soundCategory === "message" ? "message" : "other";

      const input = root()?.querySelector(
        `[data-settings-custom-sound][data-sound-category="${category}"]`
      );

      if (input && !input.disabled) {
        input.value = "";
        input.click();
      }
      return;
    }

    if (action === "remove-custom-sound") {
      const category =
        actionButton.dataset.soundCategory === "message" ? "message" : "other";

      const soundApi = global.SainoNotificationSound;

      try {
        if (!soundApi?.removeCustomSound) {
          throw new Error("Custom sound service unavailable.");
        }

        await soundApi.removeCustomSound(category);
        notify(tr("Custom sound removed.", "आफ्नो आवाज हटाइयो।"));
        render();
      } catch (error) {
        notify(error.message || tr("Could not remove sound.", "आवाज हटाउन सकिएन।"), "error");
      }
      return;
    }

    if (action === "preview-sound") {
      const category =
        actionButton.dataset.soundCategory === "message" ? "message" : "other";

      try {
        const played = await global.SainoNotificationSound?.preview?.(category);

        if (!played) {
          notify(tr("Preview could not play.", "Preview बज्न सकेन।"), "error");
        }
      } catch (error) {
        notify(error.message || tr("Preview failed.", "Preview असफल भयो।"), "error");
      }
      return;
    }

    if (action === "toggle-push") {
      togglePush();
      return;
    }

    if (action === "open-profile") {
      close();
      global.SainoProfileUI?.open?.();
      return;
    }

    if (action === "reset-password") {
      const email = auth()?.getUser?.()?.email || "";

      if (!email || !auth()?.resetPassword) {
        notify(tr("Account email is unavailable.", "खाताको इमेल उपलब्ध छैन।"), "error");
        return;
      }

      actionButton.disabled = true;

      try {
        await auth().resetPassword(email);
        notify(tr("Password reset link sent to your email.", "पासवर्ड परिवर्तन लिंक इमेलमा पठाइयो।"));
      } catch (error) {
        notify(error.message || tr("Could not send password reset link.", "पासवर्ड परिवर्तन लिंक पठाउन सकिएन।"), "error");
      } finally {
        if (actionButton.isConnected) actionButton.disabled = false;
      }
    }
  }

  function handleKeydown(event) {
    if (event.key === "Escape" && root() && !root().hidden) {
      close();
      return;
    }

    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.isComposing
    ) return;

    const target = event.target;

    if (
      !target?.matches?.("textarea[name='message']") ||
      !target.closest("[data-saino-message-form]") ||
      settings.chat.enterToSend !== true
    ) return;

    event.preventDefault();

    const form = target.closest("form");
    const submitButton = form?.querySelector('button[type="submit"]');

    if (form && !submitButton?.disabled) {
      if (typeof form.requestSubmit === "function") {
        form.requestSubmit();
      } else {
        submitButton?.click();
      }
    }
  }

  function handleDocumentClick(event) {
    const overlay = root();

    if (overlay && event.target === overlay) close();
  }

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("click", handleClick);
  document.addEventListener("change", handleChange);
  document.addEventListener("change", handleSoundSettingsChange);
  document.addEventListener("submit", handlePasswordSubmit);
  document.addEventListener("keydown", handleKeydown);

  global.addEventListener("saino:app-ready", () => {
    const nextUserId = currentUserId();

    if (nextUserId !== userId) {
      userId = nextUserId;

      settingsRevision++;
      pushRequestId++;
      birthdayRequestId++;
      preferenceLoadRequestId++;

      settings = {};
      preferences = {
        notifications: { ...DEFAULTS.notifications },
        privacy: { ...DEFAULTS.privacy },
        chat: { ...DEFAULTS.chatPreferences }
      };

      pushStatus = null;
      birthdaySettings = null;
      birthdayLoadError = "";

      if (nextUserId) {
        loadSettings(nextUserId)
          .then(ok => ok && loadPreferences(nextUserId))
          .catch(error => {
            console.warn("Saino settings could not be loaded:", error);
          });
      }
    }
  });

  global.addEventListener("ksk:theme-change", event => {
    const theme = event.detail?.theme;

    if (theme && settings.general) {
      settings.general.theme = validTheme(theme);
    }

    if (root() && !root().hidden && activeTab === "general") {
      render();
    }
  });

  global.addEventListener("saino:language-change", () => {
    const navButton = document.querySelector("[data-saino-settings-open]");

    if (navButton) {
      navButton.textContent = tr("Settings", "सेटिङ्स");
      navButton.setAttribute(
        "aria-label",
        tr("Open settings", "सेटिङ्स खोल्नुहोस्")
      );
    }

    if (root() && !root().hidden) render();
  });

  global.SainoSettingsUI = Object.freeze({
    open,
    close,

    getSettings: () => JSON.parse(JSON.stringify(settings)),

    getPreferences: () =>
      JSON.parse(JSON.stringify(preferences))
  });

})(window);
