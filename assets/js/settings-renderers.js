
"use strict";

/* =========================================================
   SAINO — SETTINGS RENDERERS
   Overlay | Account | General | Notifications | Chat
   Privacy | Security | About
   Presentation only — no database operations or events.
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoSettingsRenderers) return;

  const OVERLAY_ID = "saino-settings-overlay";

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

  function ensureOverlay() {
    let overlay = document.getElementById(OVERLAY_ID);
    if (overlay) return overlay;

    overlay = document.createElement("div");
    overlay.id = OVERLAY_ID;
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

        <nav
          class="saino-settings-tabs"
          aria-label="${tr("Settings sections", "सेटिङका भागहरू")}"
        >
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
    return `
      <div class="saino-settings-loading">
        ${tr("Loading settings…", "सेटिङ लोड हुँदैछ…")}
      </div>
    `;
  }

  function renderAccount(ctx) {
    const user = ctx.user || {};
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

    return `
      <section class="saino-settings-section">
        <h3>${tr("Account information", "खाता विवरण")}</h3>

        <div class="saino-settings-row">
          <div>
            <strong>${tr("Email address", "इमेल ठेगाना")}</strong>
            <p>${esc(email === "—"
              ? tr("Not available", "उपलब्ध छैन")
              : email)}</p>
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

  function renderGeneral(ctx) {
    const settings = ctx.settings || {};
    const general = settings.general || {};
    const language = general.language || "ne";
    const theme = general.theme || "light";

    return `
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

  function renderNotifications(ctx) {
    const preferences = ctx.preferences || {};
    const p = preferences.notifications || {};
    const soundApi = ctx.soundApiAvailable;
    const soundSettings = ctx.soundSettings || {
      mode: "sound",
      message: { sound: "water-drop", customSoundAvailable: false },
      other: { sound: "water-drop", customSoundAvailable: false },
      soundOptions: []
    };

    const options = Array.isArray(soundSettings.soundOptions)
      ? soundSettings.soundOptions
      : [];

    const pushStatus = ctx.pushStatus;
    const busy = Boolean(ctx.busy);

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
                <option value="custom"
                  ${selected === "custom" ? "selected" : ""}>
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

    return `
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

        ${soundCategory("message",
          tr("Message sound", "सन्देशको आवाज"),
          soundSettings.message)}

        ${soundCategory("other",
          tr("Other notification sound", "अन्य सूचनाको आवाज"),
          soundSettings.other)}
      </section>
    `;
  }

  function renderChat(ctx) {
    const settings = ctx.settings || {};
    const old = settings.chat || {};
    const preferences = ctx.preferences || {};
    const p = preferences.chat || {};

    return `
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
          "", old.enterToSend)}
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

  function renderPrivacyLists(ctx) {
    const blockedUsers = Array.isArray(ctx.blockedUsers)
      ? ctx.blockedUsers : [];

    const hiddenStories = Array.isArray(ctx.hiddenStories)
      ? ctx.hiddenStories : [];

    const loading = Boolean(ctx.privacyListsLoading);
    const error = ctx.privacyListsError || "";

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

    if (loading) {
      return `
        <section class="saino-settings-section">
          <h3>${tr("Blocked users", "Block गरिएका प्रयोगकर्ता")}</h3>
          <p class="saino-settings-description">
            ${tr("Loading…", "लोड हुँदैछ…")}
          </p>
        </section>
      `;
    }

    if (error) {
      return `
        <section class="saino-settings-section">
          <p class="saino-settings-notice">${esc(error)}</p>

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

  function renderPrivacy(ctx) {
    const birthdaySettings = ctx.birthdaySettings;
    const birthdayLoadError = ctx.birthdayLoadError || "";
    const preferences = ctx.preferences || {};
    const p = preferences.privacy || {};

    const renderLists = () => renderPrivacyLists(ctx);

    if (birthdayLoadError) {
      return `
        <section class="saino-settings-section">
          <h3>${tr("Birthday privacy", "जन्ममिति गोपनीयता")}</h3>
          <p class="saino-settings-notice">${esc(birthdayLoadError)}</p>
        </section>

        ${renderLists()}
      `;
    }

    if (!birthdaySettings) {
      return `
        <div class="saino-settings-loading">
          ${tr("Loading privacy settings…", "गोपनीयता सेटिङ लोड हुँदैछ…")}
        </div>

        ${renderLists()}
      `;
    }

    const hasBirthday = Boolean(birthdaySettings.dateOfBirth);
    const today = ctx.localDateString
      ? ctx.localDateString()
      : new Date().toISOString().slice(0, 10);

    const visibility = ["public", "friends", "only_me"];
    const requestOptions = ["everyone", "friends_of_friends", "nobody"];
    const interactionOptions = ["everyone", "friends", "nobody"];

    const storyValue = visibility.includes(p.story_visibility)
      ? p.story_visibility
      : "friends";

    const messageValue = ["friends", "nobody"].includes(p.messages_from)
      ? p.messages_from
      : "friends";

    return `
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

        ${selectField("privacy", "profile_photo_visibility",
          tr("Profile photo", "प्रोफाइल फोटो"),
          visibility, p.profile_photo_visibility)}

        ${selectField("privacy", "about_visibility",
          tr("About information", "About विवरण"),
          visibility, p.about_visibility)}

        ${selectField("privacy", "friends_list_visibility",
          tr("Friends list", "साथी सूची"),
          visibility, p.friends_list_visibility)}

        ${selectField("privacy", "default_post_visibility",
          tr("Default post audience", "पोस्टको Default दर्शक"),
          visibility, p.default_post_visibility)}

        ${selectField("privacy", "story_visibility",
          tr("Story audience", "Story दर्शक"),
          visibility, storyValue)}
      </section>

      <section class="saino-settings-section">
        <h3>${tr("Connections and interactions", "सम्पर्क र अन्तरक्रिया")}</h3>

        ${selectField("privacy", "friend_requests_from",
          tr("Friend requests from", "मित्र अनुरोध कसबाट"),
          requestOptions, p.friend_requests_from)}

        ${selectField("privacy", "messages_from",
          tr("Messages from", "सन्देश कसबाट"),
          ["friends", "nobody"], messageValue)}

        ${selectField("privacy", "tags_from",
          tr("Tags and mentions from", "Tag र Mention कसबाट"),
          interactionOptions, p.tags_from)}
      </section>

      <section class="saino-settings-section">
        <h3>${tr("Activity and visibility", "गतिविधि र दृश्यता")}</h3>

        ${selectField("privacy", "online_status_visibility",
          tr("Online status", "Online स्थिति"),
          interactionOptions, p.online_status_visibility)}

        ${selectField("privacy", "last_seen_visibility",
          tr("Last seen", "Last Seen"),
          interactionOptions, p.last_seen_visibility)}

        ${toggleField("privacy", "read_receipts_enabled",
          tr("Read receipts", "Read Receipt"),
          "", p.read_receipts_enabled)}

        ${toggleField("privacy", "typing_indicator_enabled",
          tr("Typing indicator", "Typing संकेत"),
          "", p.typing_indicator_enabled)}
      </section>

      <section class="saino-settings-section">
        <h3>${tr("Discovery and review", "खोज र समीक्षा")}</h3>

        ${toggleField("privacy", "discoverable_by_email",
          tr("Find me by email", "इमेलबाट मलाई खोज्न मिल्ने"),
          "", p.discoverable_by_email)}

        ${toggleField("privacy", "discoverable_by_phone",
          tr("Find me by phone", "फोनबाट मलाई खोज्न मिल्ने"),
          "", p.discoverable_by_phone)}

        ${toggleField("privacy", "search_engine_indexing",
          tr("Search engine visibility", "Search Engine मा देखिने"),
          "", p.search_engine_indexing)}

        ${toggleField("privacy", "tag_review_required",
          tr("Review tags before appearing", "Tag देखिनुअघि समीक्षा गर्ने"),
          "", p.tag_review_required)}
      </section>

      ${renderLists()}

      <p class="saino-settings-hint">
        ${tr(
          "These options are stored in your account. Related database policies and application services must enforce them for complete privacy.",
          "यी विकल्प खातामा सुरक्षित हुन्छन्। पूर्ण गोपनीयताका लागि सम्बन्धित Database Policy र App सेवाले पनि लागू गर्नुपर्छ।"
        )}
      </p>
    `;
  }

  function renderSecurity(ctx) {
    return `
      <section class="saino-settings-section saino-settings-logout-section">
        <h3>${tr("Log out", "लगआउट")}</h3>

        <button
          type="button"
          class="saino-settings-logout"
          data-settings-action="logout"
          ${ctx.busy ? "disabled" : ""}
        >
          ${tr("Log out", "लगआउट गर्नुहोस्")}
        </button>
      </section>
    `;
  }

  function renderAbout(ctx) {
    const settings = ctx.settings || {};
    const general = settings.general || {};

    return `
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
            <p>${general.language === "en" ? "English" : "नेपाली"}</p>
          </div>
        </div>

        <div class="saino-settings-row">
          <div>
            <strong>${tr("Theme", "थिम")}</strong>
            <p>${general.theme === "dark"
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
  }

  function render(tab, ctx = {}) {
    switch (tab) {
      case "account":
        return renderAccount(ctx);

      case "general":
        return renderGeneral(ctx);

      case "notifications":
        return renderNotifications(ctx);

      case "chat":
        return renderChat(ctx);

      case "privacy":
        return renderPrivacy(ctx);

      case "security":
        return renderSecurity(ctx);

      case "about":
        return renderAbout(ctx);

      default:
        return renderAccount(ctx);
    }
  }

  const renderers = {
    ensureOverlay,
    renderLoading,
    render,
    renderAccount,
    renderGeneral,
    renderNotifications,
    renderChat,
    renderPrivacy,
    renderPrivacyLists,
    renderSecurity,
    renderAbout
  };

  global.SainoSettingsRenderers = Object.freeze(renderers);

})(window);
