/* Saino Settings UI — account, language, theme, notifications and chat preferences. */
(function (global) {
  "use strict";

  if (global.SainoSettingsUI) return;

  const api = () => global.KSKSupabaseSettings;
  const push = () => global.KSKSupabasePush;
  const auth = () => global.KSKSupabaseAuth;
  const overlayId = "saino-settings-overlay";

  let settings = {};
  let activeTab = "account";
  let userId = "";
  let busy = false;
  let pushStatus = null;
  let saveQueue = Promise.resolve();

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
        theme: ["light", "dark", "system"].includes(source.general?.theme)
          ? source.general.theme
          : "system"
      },
      chat: {
        ...(source.chat || {}),
        enterToSend: source.chat?.enterToSend === true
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

  /* =========================================
     THEME SYSTEM
  ========================================= */

  function applyTheme(theme) {
    const selected = ["light", "dark", "system"].includes(theme)
      ? theme
      : "system";

    document.documentElement.dataset.sainoTheme = selected;

    let style = document.getElementById("saino-theme-overrides");

    if (!style) {
      style = document.createElement("style");
      style.id = "saino-theme-overrides";
      document.head.appendChild(style);
    }

    style.textContent = `
      :root[data-saino-theme="light"] {
        color-scheme: light;

        --saino-primary: #008f72;
        --saino-primary-dark: #006e59;
        --saino-primary-soft: #e5f5ef;

        --saino-bg: #f0f2f5;
        --saino-surface: #ffffff;
        --saino-surface-muted: #f6f8f7;

        --saino-text: #172b27;
        --saino-text-muted: #71817c;

        --saino-border: #e8eeeb;

        --saino-message-out: #d9fdd3;
        --saino-message-in: #ffffff;
      }

      :root[data-saino-theme="dark"] {
        color-scheme: dark;

        --saino-primary: #20c875;
        --saino-primary-dark: #16a765;
        --saino-primary-soft: rgba(32,200,117,.14);

        --saino-bg: #0b141a;
        --saino-surface: #111b21;
        --saino-surface-muted: #202c33;

        --saino-text: #e9edef;
        --saino-text-muted: #aebac1;

        --saino-border: rgba(134,150,160,.14);

        --saino-message-out: #005c4b;
        --saino-message-in: #202c33;
      }

      @media (max-width: 640px) {

        :root[data-saino-theme="light"] {
          color-scheme: light;
        }

        :root[data-saino-theme="light"] body,
        :root[data-saino-theme="light"] #saino-app,
        :root[data-saino-theme="light"] .saino-app,
        :root[data-saino-theme="light"] .saino-sidebar,
        :root[data-saino-theme="light"] .saino-sidebar-header,
        :root[data-saino-theme="light"] .saino-search,
        :root[data-saino-theme="light"] .saino-chat-list,
        :root[data-saino-theme="light"] .saino-conversation,
        :root[data-saino-theme="light"] .saino-messages {
          background: var(--saino-bg) !important;
          color: var(--saino-text) !important;
        }

        :root[data-saino-theme="light"] .saino-chat-item,
        :root[data-saino-theme="light"] .saino-message,
        :root[data-saino-theme="light"] .saino-message-row.incoming .saino-message {
          background: var(--saino-message-in) !important;
          color: var(--saino-text) !important;
        }

        :root[data-saino-theme="light"] .saino-message-row.outgoing .saino-message {
          background: var(--saino-message-out) !important;
          color: var(--saino-text) !important;
        }

        :root[data-saino-theme="light"] .saino-conversation-header,
        :root[data-saino-theme="light"] .saino-composer,
        :root[data-saino-theme="light"] .saino-composer input,
        :root[data-saino-theme="light"] .saino-composer textarea,
        :root[data-saino-theme="light"] .saino-search input {
          background: var(--saino-surface) !important;
          color: var(--saino-text) !important;
          border-color: var(--saino-border) !important;
        }

        :root[data-saino-theme="light"] .saino-chat-name,
        :root[data-saino-theme="light"] .saino-contact-name,
        :root[data-saino-theme="light"] .saino-empty-state h2 {
          color: var(--saino-text) !important;
        }

        :root[data-saino-theme="light"] .saino-chat-preview,
        :root[data-saino-theme="light"] .saino-chat-time,
        :root[data-saino-theme="light"] .saino-contact-status,
        :root[data-saino-theme="light"] .saino-empty-state {
          color: var(--saino-text-muted) !important;
        }

        :root[data-saino-theme="light"] .saino-back-button,
        :root[data-saino-theme="light"] .saino-header-actions .saino-icon-button {
          color: var(--saino-text-muted) !important;
        }

        :root[data-saino-theme="light"] .saino-date-label {
          background: var(--saino-surface-muted) !important;
          color: var(--saino-text-muted) !important;
        }

        :root[data-saino-theme="light"] .saino-auth-page {
          background: var(--saino-bg) !important;
        }

        :root[data-saino-theme="light"] .saino-auth-card {
          background: var(--saino-surface) !important;
          color: var(--saino-text) !important;
        }

        :root[data-saino-theme="light"] .saino-auth-card h1,
        :root[data-saino-theme="light"] .saino-form-group label {
          color: var(--saino-text) !important;
        }

        :root[data-saino-theme="light"] .saino-auth-card p {
          color: var(--saino-text-muted) !important;
        }

        :root[data-saino-theme="light"] .saino-form-group input {
          background: var(--saino-surface) !important;
          color: var(--saino-text) !important;
          border-color: var(--saino-border) !important;
        }
      }
    `;
  }

  /* =========================================
     LOAD AND SAVE SETTINGS
  ========================================= */

  async function loadSettings() {
    if (!api()?.loadMySettings) {
      throw new Error(
        tr("Settings service is unavailable.", "सेटिङ सेवा उपलब्ध छैन।")
      );
    }

    const result = await api().loadMySettings();

    settings = normalize(result?.settings);

    applyTheme(settings.general.theme);
  }

  function savePatch(section, patch) {
    settings = normalize(settings);

    settings[section] = {
      ...settings[section],
      ...patch
    };

    const snapshot = JSON.parse(JSON.stringify(settings));

    saveQueue = saveQueue
      .catch(() => {})
      .then(async () => {
        const result = await api().saveMySettings(snapshot);
        settings = normalize(result?.settings || snapshot);
        return result;
      });

    return saveQueue;
  }

  /* =========================================
     RENDER
  ========================================= */

  function renderLoading() {
    const node = content();
    if (!node) return;

    node.innerHTML = `
      <div class="saino-settings-loading">
        ${tr("Loading settings…", "सेटिङ लोड हुँदैछ…")}
      </div>
    `;
  }

  function render() {
    const overlay = root();

    if (!overlay || overlay.hidden) return;

    overlay.querySelectorAll("[data-settings-tab]").forEach(button => {
      const active = button.dataset.settingsTab === activeTab;

      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });

    const node = content();
    if (!node) return;

    if (activeTab === "account") {
      renderAccount(node);
    } else if (activeTab === "general") {
      renderGeneral(node);
    } else if (activeTab === "notifications") {
      renderNotifications(node);
    } else if (activeTab === "chat") {
      renderChat(node);
    } else if (activeTab === "security") {
      renderSecurity(node);
    } else {
      renderPrivacy(node);
    }
  }

  /* =========================================
     ACCOUNT
  ========================================= */

  function renderAccount(node) {
    const user = auth()?.getUser?.();
    const email = user?.email || "";

    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Account information", "खाता विवरण")}</h3>

        <div class="saino-settings-row">
          <div>
            <strong>${tr("Email address", "इमेल ठेगाना")}</strong>
            <p>${esc(email || tr("Not available", "उपलब्ध छैन"))}</p>
          </div>

          <span class="saino-settings-readonly">
            ${tr("Signed in", "लगइन भएको")}
          </span>
        </div>

        <p class="saino-settings-hint">
          ${tr(
            "Your account is managed securely through Saino authentication.",
            "तपाईंको खाता Saino को सुरक्षित प्रमाणीकरण प्रणालीबाट व्यवस्थापन हुन्छ।"
          )}
        </p>
      </section>

      <section class="saino-settings-section saino-settings-logout-section">
        <h3>${tr("Log out", "लगआउट")}</h3>

        <p class="saino-settings-description">
          ${tr(
            "Sign out of your Saino account on this device.",
            "यो डिभाइसबाट आफ्नो Saino खाताबाट लगआउट गर्नुहोस्।"
          )}
        </p>

        <button
          type="button"
          class="saino-settings-logout"
          data-settings-action="logout"
        >
          ${tr("Log out", "लगआउट गर्नुहोस्")}
        </button>
      </section>
    `;
  }

  /* =========================================
     GENERAL — LANGUAGE AND THEME
  ========================================= */

  function renderGeneral(node) {
    const language = settings.general.language || "ne";
    const theme = settings.general.theme || "system";

    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Language", "भाषा")}</h3>

        <p class="saino-settings-description">
          ${tr(
            "Choose the language used throughout Saino.",
            "Saino मा प्रयोग हुने भाषा छान्नुहोस्।"
          )}
        </p>

        <label class="saino-settings-field">
          <span>${tr("App language", "एपको भाषा")}</span>

          <select name="settings-language" data-settings-language>
            <option value="ne" ${language === "ne" ? "selected" : ""}>
              नेपाली
            </option>
            <option value="en" ${language === "en" ? "selected" : ""}>
              English
            </option>
          </select>
        </label>

        <p class="saino-settings-hint">
          ${tr(
            "Your language choice is saved to your account.",
            "तपाईंको भाषा छनोट खातामा सुरक्षित हुन्छ।"
          )}
        </p>
      </section>

      <section class="saino-settings-section">
        <h3>${tr("Appearance", "देखावट")}</h3>

        <p class="saino-settings-description">
          ${tr(
            "Choose how Saino looks on this device.",
            "यो डिभाइसमा Saino कस्तो देखिने भन्ने छान्नुहोस्।"
          )}
        </p>

        <label class="saino-settings-field">
          <span>${tr("Theme", "थिम")}</span>

          <select name="settings-theme" data-settings-theme>
            <option value="system" ${theme === "system" ? "selected" : ""}>
              ${tr("System default", "सिस्टम अनुसार")}
            </option>

            <option value="light" ${theme === "light" ? "selected" : ""}>
              ${tr("Light", "लाइट")}
            </option>

            <option value="dark" ${theme === "dark" ? "selected" : ""}>
              ${tr("Dark", "डार्क")}
            </option>
          </select>
        </label>

        <p class="saino-settings-hint">
          ${tr(
            "Your theme choice is saved to your account and used when you sign in again.",
            "तपाईंको थिम छनोट खातामा सुरक्षित हुन्छ र फेरि लगइन गर्दा पनि लागू हुन्छ।"
          )}
        </p>
      </section>
    `;
  }

  /* =========================================
     NOTIFICATIONS
  ========================================= */

  function renderNotifications(node) {
    const supported = Boolean(
      pushStatus?.ok &&
      pushStatus.data &&
      pushStatus.data.subscribed !== undefined
    );

    const subscribed = Boolean(pushStatus?.data?.subscribed);
    const permission = pushStatus?.data?.permission || "unknown";

    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Push notifications", "Push सूचनाहरू")}</h3>

        <p class="saino-settings-description">
          ${tr(
            "Receive notifications from Saino when browser Push is configured.",
            "ब्राउजर Push सुविधा जडान भएको अवस्थामा Saino का सूचनाहरू प्राप्त गर्नुहोस्।"
          )}
        </p>

        ${
          !supported
            ? `
              <div class="saino-settings-notice">
                ${esc(
                  pushStatus?.message ||
                  tr(
                    "Push notifications are not available.",
                    "Push सूचना अहिले उपलब्ध छैन।"
                  )
                )}
              </div>
            `
            : `
              <div class="saino-settings-row">
                <div>
                  <strong>
                    ${tr("Browser notifications", "ब्राउजर सूचना")}
                  </strong>

                  <p>
                    ${
                      subscribed
                        ? tr("Enabled", "चालु छ")
                        : tr("Disabled", "बन्द छ")
                    }
                  </p>
                </div>

                <button
                  type="button"
                  class="saino-settings-primary"
                  data-settings-action="toggle-push"
                  ${busy ? "disabled" : ""}
                >
                  ${
                    subscribed
                      ? tr("Turn off", "बन्द गर्नुहोस्")
                      : tr("Turn on", "चालु गर्नुहोस्")
                  }
                </button>
              </div>

              <p class="saino-settings-hint">
                ${tr("Browser permission:", "ब्राउजर अनुमति:")}
                ${esc(permission)}
              </p>
            `
        }
      </section>

      <section class="saino-settings-section">
        <h3>${tr("In-app notifications", "एपभित्रका सूचनाहरू")}</h3>

        <p class="saino-settings-description">
          ${tr(
            "Saino's notification panel remains available inside the app.",
            "Saino भित्रको सूचना प्यानल एपमा उपलब्ध रहन्छ।"
          )}
        </p>
      </section>
    `;
  }

  /* =========================================
     CHAT
  ========================================= */

  function renderChat(node) {
    const enabled = settings.chat.enterToSend === true;

    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Chat preferences", "च्याट प्राथमिकता")}</h3>

        <div class="saino-settings-row">
          <div>
            <strong>${tr("Enter to send", "Enter थिचेर पठाउने")}</strong>

            <p>
              ${tr(
                "Press Enter to send. Use Shift + Enter for a new line.",
                "Enter थिच्दा सन्देश पठिन्छ। नयाँ लाइनका लागि Shift + Enter थिच्नुहोस्।"
              )}
            </p>
          </div>

          <label class="saino-settings-switch">
            <input
              type="checkbox"
              data-settings-enter-send
              ${enabled ? "checked" : ""}
            >
            <span aria-hidden="true"></span>
          </label>
        </div>

        <p class="saino-settings-hint">
          ${tr(
            "This preference is saved to your account.",
            "यो प्राथमिकता तपाईंको खातामा सुरक्षित हुन्छ।"
          )}
        </p>
      </section>
    `;
  }

  /* =========================================
     PRIVACY
  ========================================= */

  function renderPrivacy(node) {
    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Profile privacy", "प्रोफाइल गोपनीयता")}</h3>

        <p class="saino-settings-description">
          ${tr(
            "Birthday visibility and work or study details are managed in Profile settings.",
            "जन्मदिन र काम वा अध्ययन विवरणको गोपनीयता Profile सेटिङमा व्यवस्थापन हुन्छ।"
          )}
        </p>

        <button
          type="button"
          class="saino-settings-primary"
          data-settings-action="open-profile"
        >
          ${tr("Open Profile", "प्रोफाइल खोल्नुहोस्")}
        </button>
      </section>

      <section class="saino-settings-section">
        <h3>${tr("Privacy controls", "गोपनीयता नियन्त्रण")}</h3>

        <p class="saino-settings-hint">
          ${tr(
            "Online visibility, last seen and read receipt controls are not connected yet.",
            "अनलाइन स्थिति, अन्तिम पटक देखिएको समय र Read Receipt नियन्त्रण अझै जोडिएका छैनन्।"
          )}
        </p>
      </section>
    `;
  }

  /* =========================================
     SECURITY
  ========================================= */

  function renderSecurity(node) {
    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Password and security", "पासवर्ड र सुरक्षा")}</h3>

        <p class="saino-settings-description">
          ${tr(
            "Send a password reset link to your registered email address.",
            "दर्ता गरिएको इमेलमा पासवर्ड परिवर्तन गर्ने लिंक पठाउनुहोस्।"
          )}
        </p>

        <button
          type="button"
          class="saino-settings-primary"
          data-settings-action="reset-password"
        >
          ${tr(
            "Send password reset link",
            "पासवर्ड परिवर्तन लिंक पठाउनुहोस्"
          )}
        </button>

        <p class="saino-settings-hint">
          ${tr(
            "Never share your password or reset link with anyone.",
            "आफ्नो पासवर्ड वा परिवर्तन लिंक कसैसँग साझा नगर्नुहोस्।"
          )}
        </p>
      </section>
    `;
  }

  /* =========================================
     PUSH STATUS
  ========================================= */

  async function refreshPushStatus() {
    try {
      if (
        !global.isSecureContext ||
        !global.navigator?.serviceWorker ||
        !global.PushManager
      ) {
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

      if (!registration) {
        pushStatus = {
          ok: false,
          message: tr(
            "Push is not configured yet: this app has no registered Service Worker.",
            "Push सुविधा अझै जडान भएको छैन: यो एपमा Service Worker दर्ता गरिएको छैन।"
          )
        };

        render();
        return;
      }

      pushStatus = await push()?.getStatus?.() || {
        ok: false,
        message: tr(
          "Push notification service is unavailable.",
          "Push सूचना सेवा उपलब्ध छैन।"
        )
      };
    } catch (error) {
      pushStatus = {
        ok: false,
        message: error?.message || tr(
          "Could not check notification status.",
          "सूचनाको अवस्था जाँच गर्न सकिएन।"
        )
      };
    }

    render();
  }

  /* =========================================
     OPEN AND CLOSE
  ========================================= */

  async function open() {
    const overlay = ensureOverlay();

    overlay.hidden = false;
    document.body.classList.add("saino-settings-open");

    activeTab = "account";
    pushStatus = null;

    renderLoading();

    try {
      await loadSettings();
      render();
    } catch (error) {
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

  /* =========================================
     PUSH TOGGLE
  ========================================= */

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
          tr(
            "Could not update push notifications.",
            "Push सूचना परिवर्तन भएन।"
          )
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
        error.message || tr("Something went wrong.", "केही समस्या भयो।"),
        "error"
      );
    } finally {
      busy = false;
      render();
    }
  }

  /* =========================================
     CHANGE HANDLER
  ========================================= */

  async function handleChange(event) {
    const languageInput = event.target.closest(
      "[data-settings-language]"
    );

    if (languageInput) {
      const value = languageInput.value;

      if (!["ne", "en"].includes(value)) return;

      const previous = settings.general.language;

      global.KSKLanguage?.setLanguage?.(value);

      try {
        await savePatch("general", { language: value });

        notify(tr("Language saved.", "भाषा सुरक्षित भयो।"));
      } catch (error) {
        if (previous) {
          global.KSKLanguage?.setLanguage?.(previous);
        }

        notify(
          error.message || tr(
            "Could not save language.",
            "भाषा सुरक्षित भएन।"
          ),
          "error"
        );
      }

      render();
      return;
    }

    const themeInput = event.target.closest("[data-settings-theme]");

    if (themeInput) {
      const value = themeInput.value;

      if (!["system", "light", "dark"].includes(value)) return;

      const previous = settings.general.theme || "system";

      applyTheme(value);

      try {
        await savePatch("general", { theme: value });

        notify(tr("Theme saved.", "थिम सुरक्षित भयो।"));
      } catch (error) {
        applyTheme(previous);

        notify(
          error.message || tr("Could not save theme.", "थिम सुरक्षित भएन।"),
          "error"
        );

        render();
      }

      return;
    }

    const enterSend = event.target.closest(
      "[data-settings-enter-send]"
    );

    if (enterSend) {
      try {
        await savePatch("chat", {
          enterToSend: enterSend.checked
        });

        notify(
          tr("Chat preference saved.", "च्याट प्राथमिकता सुरक्षित भयो।")
        );
      } catch (error) {
        enterSend.checked = !enterSend.checked;

        notify(
          error.message || tr(
            "Could not save preference.",
            "प्राथमिकता सुरक्षित भएन।"
          ),
          "error"
        );
      }
    }
  }

  /* =========================================
     CLICK HANDLER
  ========================================= */

  async function handleClick(event) {
    const tabButton = event.target.closest("[data-settings-tab]");

    if (tabButton) {
      activeTab = tabButton.dataset.settingsTab;

      if (activeTab === "notifications") {
        pushStatus = null;
        render();
        refreshPushStatus();
      } else {
        render();
      }

      return;
    }

    const actionButton = event.target.closest("[data-settings-action]");

    if (!actionButton) return;

    const action = actionButton.dataset.settingsAction;

    if (action === "close") {
      close();
      return;
    }

    /* LOG OUT — Settings > Account */

    if (action === "logout") {
      if (busy) return;

      const confirmed = global.confirm(
        tr(
          "Are you sure you want to log out?",
          "के तपाईं लगआउट गर्न निश्चित हुनुहुन्छ?"
        )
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
      actionButton.textContent = tr("Logging out…", "लगआउट हुँदैछ…");

      try {
        await auth().signOut();
        close();
      } catch (error) {
        notify(
          error?.message || tr("Could not log out.", "लगआउट हुन सकेन।"),
          "error"
        );

        if (actionButton.isConnected) {
          actionButton.disabled = false;
          actionButton.textContent = tr("Log out", "लगआउट गर्नुहोस्");
        }
      } finally {
        busy = false;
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
        notify(
          tr(
            "Account email is unavailable.",
            "खाताको इमेल उपलब्ध छैन।"
          ),
          "error"
        );
        return;
      }

      actionButton.disabled = true;

      auth().resetPassword(email).then(() => {
        notify(
          tr(
            "Password reset link sent to your email.",
            "पासवर्ड परिवर्तन लिंक इमेलमा पठाइयो।"
          )
        );
      }).catch(error => {
        notify(
          error?.message || tr(
            "Could not send password reset link.",
            "पासवर्ड परिवर्तन लिंक पठाउन सकिएन।"
          ),
          "error"
        );
      }).finally(() => {
        if (actionButton.isConnected) {
          actionButton.disabled = false;
        }
      });
    }
  }

  /* =========================================
     KEYBOARD HANDLER
  ========================================= */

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
    ) {
      return;
    }

    const target = event.target;

    if (
      !target?.matches?.("textarea[name='message']") ||
      !target.closest("[data-saino-message-form]") ||
      settings.chat.enterToSend !== true
    ) {
      return;
    }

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

  /* =========================================
     OVERLAY CLICK
  ========================================= */

  function handleDocumentClick(event) {
    const overlay = root();

    if (overlay && event.target === overlay) {
      close();
    }
  }

  /* =========================================
     EVENT LISTENERS
  ========================================= */

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("click", handleClick);
  document.addEventListener("change", handleChange);
  document.addEventListener("keydown", handleKeydown);

  global.addEventListener("saino:app-ready", () => {
    const nextUserId = auth()?.getUser?.()?.id || "";

    if (nextUserId !== userId) {
      userId = nextUserId;
      settings = {};
      pushStatus = null;
    }
  });

  global.addEventListener("saino:language-change", () => {
    const navButton = document.querySelector(
      "[data-saino-settings-open]"
    );

    if (navButton) {
      navButton.textContent = tr("Settings", "सेटिङ्स");

      navButton.setAttribute(
        "aria-label",
        tr("Open settings", "सेटिङ्स खोल्नुहोस्")
      );
    }

    const overlay = root();

    if (overlay && !overlay.hidden) {
      render();
    }
  });

  /* =========================================
     PUBLIC API
  ========================================= */

  global.SainoSettingsUI = Object.freeze({
    open,
    close,
    getSettings: () => JSON.parse(JSON.stringify(settings))
  });

})(window);
