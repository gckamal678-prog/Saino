/* Saino Settings UI — account, language, notifications and chat preferences. */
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
  let birthdaySettings = null;
  let birthdayLoadError = "";
  let saveQueue = Promise.resolve();
  const THEME_KEY = "saino.theme";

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

  // KSK theme API: one theme state for Chat, Feed, Story and Settings.
  if (!global.KSKTheme) {
    global.KSKTheme = Object.freeze({
      getTheme: () => document.documentElement.getAttribute("data-theme") || readTheme(),
      setTheme: value => applyTheme(value),
      apply: value => applyTheme(value)
    });
  }

  // Apply the last selected theme before the app finishes loading.
  applyTheme(readTheme(), false);

  function applyChatPreferences(value) {
    const size = value === "small" ? "13px" :
      value === "large" ? "17px" : "15px";
    document.documentElement.style.setProperty("--saino-chat-font-size", size);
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
        fontSize: ["small", "normal", "large"].includes(source.chat?.fontSize)
          ? source.chat.fontSize
          : "normal"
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

  async function loadSettings() {
    if (!api()?.loadMySettings) {
      throw new Error(
        tr("Settings service is unavailable.", "सेटिङ सेवा उपलब्ध छैन।")
      );
    }

    const result = await api().loadMySettings();
    settings = normalize(result?.settings);
    applyTheme(settings.general.theme);
    applyChatPreferences(settings.chat.fontSize);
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
    } else if (activeTab === "about") {
      renderAbout(node);
    } else {
      renderPrivacy(node);
    }
  }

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

  function renderGeneral(node) {
    const language = settings.general.language || "ne";
    const theme = settings.general.theme || readTheme();

    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Language", "भाषा")}</h3>
        <p class="saino-settings-description">
          ${tr("Choose your app language.", "एपको भाषा छान्नुहोस्।")}
        </p>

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
        <p class="saino-settings-description">
          ${tr(
            "Choose a comfortable theme. It applies across the whole app.",
            "आँखालाई सहज हुने थिम छान्नुहोस्। यो पूरै एपमा लागू हुन्छ।"
          )}
        </p>

        <label class="saino-settings-field">
          <span>${tr("Theme", "थिम")}</span>
          <select name="settings-theme" data-settings-theme>
            <option value="light" ${theme === "light" ? "selected" : ""}>
              ${tr("Eye-care Light", "आँखामैत्री लाइट")}
            </option>
            <option value="dark" ${theme === "dark" ? "selected" : ""}>
              ${tr("Eye-care Dark", "आँखामैत्री डार्क")}
            </option>
          </select>
        </label>

        <p class="saino-settings-hint">
          ${tr(
            "Theme is shared by Chat, Feed, Story, Profile and Settings.",
            "एउटै थिम Chat, Feed, Story, Profile र Settings मा लागू हुन्छ।"
          )}
        </p>
      </section>
    `;
  }

  function renderNotifications(node) {
  const soundApi = global.SainoNotificationSound;
  const soundSettings = soundApi?.getSettings?.() || {
    mode: "sound",
    sound: "water-drop",
    customSoundAvailable: false
  };

  const soundOptions = [
    { id: "water-drop", label: "Water Drop" },
    { id: "whistle", label: "Whistle" },
    { id: "eagle", label: "Eagle" },
    { id: "oh-no", label: "Oh No" }
  ];

  const showCustom =
    soundSettings.customSoundAvailable ||
    soundSettings.sound === "custom";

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

      <label class="saino-settings-field">
        <span>${tr("Choose sound", "आवाज छान्नुहोस्")}</span>
        <select
          data-settings-sound
          ${soundApi && soundSettings.mode === "sound" ? "" : "disabled"}
        >
          ${soundOptions.map(option => `
            <option
              value="${option.id}"
              ${soundSettings.sound === option.id ? "selected" : ""}
            >
              ${esc(option.label)}
            </option>
          `).join("")}

          ${
            showCustom
              ? `
                <option value="custom" ${soundSettings.sound === "custom" ? "selected" : ""}>
                  ${tr("My custom sound", "मेरो आफ्नै आवाज")}
                </option>
              `
              : ""
          }
        </select>
      </label>

      <label class="saino-settings-field">
        <span>${tr("Upload your own sound", "आफ्नो आवाज राख्नुहोस्")}</span>
        <input
          type="file"
          accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.webm,.flac"
          data-settings-custom-sound
          ${soundApi ? "" : "disabled"}
        >
      </label>

      <div class="saino-settings-row">
        <div>
          <strong>${tr("Test selected sound", "छानिएको आवाज परीक्षण")}</strong>
          <p>${tr("Plays while Saino is open.", "Saino खुला हुँदा आवाज बज्छ।")}</p>
        </div>

        <button
          type="button"
          class="saino-settings-primary"
          data-settings-action="test-notification-sound"
          ${soundApi && soundSettings.mode !== "silent" ? "" : "disabled"}
        >
          ${tr("Test", "परीक्षण")}
        </button>
      </div>

      <p class="saino-settings-hint">
        ${tr(
          "Custom sound is saved on this device. When the app is closed, Android/browser controls the system notification sound.",
          "आफ्नो आवाज यही डिभाइसमा सुरक्षित हुन्छ। एप बन्द हुँदा सिस्टम सूचनाको आवाज Android/ब्राउजरले नियन्त्रण गर्छ।"
        )}
      </p>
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

  function renderChat(node) {
    const enabled = settings.chat.enterToSend === true;
    const fontSize = settings.chat.fontSize || "normal";

    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Chat preferences", "च्याट प्राथमिकता")}</h3>

        <div class="saino-settings-row">
          <div>
            <strong>${tr("Enter to send", "Enter थिचेर पठाउने")}</strong>
            <p>${tr(
              "Press Enter to send. Shift + Enter starts a new line.",
              "Enter थिच्दा पठिन्छ। Shift + Enter ले नयाँ लाइन बनाउँछ।"
            )}</p>
          </div>
          <label class="saino-settings-switch">
            <input type="checkbox" data-settings-enter-send ${enabled ? "checked" : ""}>
            <span aria-hidden="true"></span>
          </label>
        </div>

        <label class="saino-settings-field saino-settings-chat-size">
          <span>${tr("Message text size", "सन्देशको अक्षर")}</span>
          <select data-settings-chat-font-size>
            <option value="small" ${fontSize === "small" ? "selected" : ""}>
              ${tr("Small", "सानो")}
            </option>
            <option value="normal" ${fontSize === "normal" ? "selected" : ""}>
              ${tr("Normal", "सामान्य")}
            </option>
            <option value="large" ${fontSize === "large" ? "selected" : ""}>
              ${tr("Large", "ठूलो")}
            </option>
          </select>
        </label>

        <p class="saino-settings-hint">
          ${tr("These preferences are saved to your account.", "यी सेटिङ तपाईंको खातामा सुरक्षित हुन्छन्।")}
        </p>
      </section>
    `;
  }

  function renderPrivacy(node) {
    if (birthdayLoadError) {
      node.innerHTML = `
        <section class="saino-settings-section">
          <h3>${tr("Birthday and profile privacy", "जन्ममिति तथा प्रोफाइल गोपनीयता")}</h3>
          <p class="saino-settings-notice">${esc(birthdayLoadError)}</p>
        </section>
      `;
      return;
    }

    if (!birthdaySettings) {
      node.innerHTML = `
        <div class="saino-settings-loading">
          ${tr("Loading privacy settings…", "गोपनीयता सेटिङ लोड हुँदैछ…")}
        </div>
      `;
      return;
    }

    const hasBirthday = Boolean(birthdaySettings.dateOfBirth);

    node.innerHTML = `
      <section class="saino-settings-section">
        <h3>${tr("Birthday privacy", "जन्ममिति गोपनीयता")}</h3>
        <p class="saino-settings-description">
          ${tr(
            "Add your date of birth here, then choose who can see it.",
            "यहाँ आफ्नो जन्ममिति राख्नुहोस् र त्यसपछि कसले देख्ने छान्नुहोस्।"
          )}
        </p>

        <label class="saino-settings-field">
          <span>${tr("Date of birth", "जन्ममिति")}</span>
          <input
            type="date"
            data-settings-birthday-date
            value="${esc(birthdaySettings.dateOfBirth || "") }"
            max="${new Date().toISOString().slice(0, 10)}"
            autocomplete="bday"
          >
        </label>
        <p class="saino-settings-hint">
          ${tr("Your full date of birth is private unless you choose otherwise.", "तपाईंले अनुमति नदिएसम्म पूरा जन्ममिति निजी रहन्छ।")}
        </p>

        <label class="saino-settings-field saino-settings-privacy-row">
          <span>${tr("Who can see your birthday?", "तपाईंको जन्मदिन कसले देख्न पाउने?")}</span>
          <select data-settings-birthday-visibility ${hasBirthday ? "" : "disabled"}>
            <option value="only_me" ${birthdaySettings.birthdayVisibility === "only_me" ? "selected" : ""}>
              ${tr("Only me", "मात्र म")}
            </option>
            <option value="friends" ${birthdaySettings.birthdayVisibility === "friends" ? "selected" : ""}>
              ${tr("Friends", "साथीहरू")}
            </option>
            <option value="public" ${birthdaySettings.birthdayVisibility === "public" ? "selected" : ""}>
              ${tr("Everyone", "सबैले")}
            </option>
          </select>
        </label>

        <div class="saino-settings-row saino-settings-privacy-row">
          <div>
            <strong>${tr("Show birth year", "जन्म वर्ष देखाउने")}</strong>
            <p>${tr("When enabled, your birth year may also be shown to the audience selected above.", "चालु गर्दा माथि छानिएको दर्शकले जन्म वर्ष पनि देख्न सक्छन्।")}</p>
          </div>
          <label class="saino-settings-switch">
            <input type="checkbox" data-settings-birthday-year
              ${birthdaySettings.showBirthYear ? "checked" : ""}
              ${hasBirthday ? "" : "disabled"}>
            <span aria-hidden="true"></span>
          </label>
        </div>
        ${!hasBirthday ? `<p class="saino-settings-hint">${tr("Save your date of birth first to enable visibility options.", "गोपनीयता विकल्प खोल्न पहिले जन्ममिति राख्नुहोस्।")}</p>` : ""}
      </section>

      <section class="saino-settings-section">
        <h3>${tr("Other privacy", "अन्य गोपनीयता")}</h3>
        <p class="saino-settings-hint">
          ${tr(
            "Online status, last seen and read receipts still need their own privacy controls and backend integration.",
            "Online स्थिति, Last seen र Read receipt का लागि छुट्टै नियन्त्रण र Backend जडान अझै गर्न बाँकी छ।"
          )}
        </p>
      </section>
    `;
  }

  function renderAbout(node) {
    node.innerHTML = `
      <section class="saino-settings-section saino-settings-about">
        <div class="saino-settings-about-mark">S</div>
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
            <p>${settings.general.theme === "dark" ? tr("Eye-care Dark", "आँखामैत्री डार्क") : tr("Eye-care Light", "आँखामैत्री लाइट")}</p>
          </div>
        </div>
      </section>
    `;
  }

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

  async function refreshBirthdaySettings() {
    birthdaySettings = null;
    birthdayLoadError = "";
    render();

    const profile = global.KSKSupabaseProfile;

    if (!profile?.getMyBirthdaySettings || !profile?.updateMyBirthdaySettings) {
      birthdayLoadError = tr(
        "Profile privacy service is unavailable.",
        "प्रोफाइल गोपनीयता सेवा उपलब्ध छैन।"
      );
      render();
      return;
    }

    try {
      birthdaySettings = await profile.getMyBirthdaySettings() || {
        dateOfBirth: "",
        birthdayVisibility: "only_me",
        showBirthYear: false
      };
    } catch (error) {
      birthdayLoadError = error?.message || tr(
        "Could not load birthday privacy.",
        "जन्मदिन गोपनीयता लोड गर्न सकिएन।"
      );
    }

    render();
  }

  async function saveBirthdayPatch(patch, control) {
    if (!birthdaySettings) return;

    const previous = { ...birthdaySettings };
    const next = { ...birthdaySettings, ...patch };

    if (control) control.disabled = true;

    try {
      birthdaySettings = await global.KSKSupabaseProfile.updateMyBirthdaySettings(next);
      notify(tr("Privacy saved.", "गोपनीयता सुरक्षित भयो।"));
      render();
    } catch (error) {
      birthdaySettings = previous;
      notify(
        error?.message || tr("Could not save privacy.", "गोपनीयता सुरक्षित भएन।"),
        "error"
      );
      render();
    }
  }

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

  async function handleChange(event) {
    const themeInput = event.target.closest("[data-settings-theme]");

    if (themeInput) {
      const previous = settings.general.theme || readTheme();
      const next = validTheme(themeInput.value);

      settings.general.theme = next;
      applyTheme(next);

      try {
        await savePatch("general", { theme: next });
        notify(tr("Theme saved.", "थिम सुरक्षित भयो।"));
      } catch (error) {
        settings.general.theme = previous;
        applyTheme(previous);
        notify(
          error?.message || tr("Could not save theme.", "थिम सुरक्षित भएन।"),
          "error"
        );
        render();
      }
      return;
    }

    const birthdayDate = event.target.closest(
      "[data-settings-birthday-date]"
    );

    if (birthdayDate) {
      const value = birthdayDate.value;
      if (!value) return;
      if (value > new Date().toISOString().slice(0, 10)) {
        notify(tr("Date of birth cannot be in the future.", "जन्ममिति भविष्यको हुन मिल्दैन।"), "error");
        birthdayDate.value = birthdaySettings?.dateOfBirth || "";
        return;
      }
      await saveBirthdayPatch({ dateOfBirth: value }, birthdayDate);
      return;
    }

    const birthdayVisibility = event.target.closest(
      "[data-settings-birthday-visibility]"
    );

    if (birthdayVisibility) {
      if (!["only_me", "friends", "public"].includes(birthdayVisibility.value)) return;
      await saveBirthdayPatch(
        { birthdayVisibility: birthdayVisibility.value },
        birthdayVisibility
      );
      return;
    }

    const birthdayYear = event.target.closest(
      "[data-settings-birthday-year]"
    );

    if (birthdayYear) {
      await saveBirthdayPatch(
        { showBirthYear: birthdayYear.checked },
        birthdayYear
      );
      return;
    }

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
        settings.general.language = previous;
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

    const chatFontSize = event.target.closest(
      "[data-settings-chat-font-size]"
    );

    if (chatFontSize) {
      const previous = settings.chat.fontSize || "normal";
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
        notify(
          error?.message || tr("Could not save text size.", "अक्षरको आकार सुरक्षित भएन।"),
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
      const previous = settings.chat.enterToSend === true;

      try {
        await savePatch("chat", {
          enterToSend: enterSend.checked
        });

        notify(
          tr("Chat preference saved.", "च्याट प्राथमिकता सुरक्षित भयो।")
        );
      } catch (error) {
        settings.chat.enterToSend = previous;
        enterSend.checked = previous;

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

  async function handleClick(event) {
    const tabButton = event.target.closest("[data-settings-tab]");

    if (tabButton) {
      activeTab = tabButton.dataset.settingsTab;

      if (activeTab === "notifications") {
        pushStatus = null;
        render();
        refreshPushStatus();
      } else if (activeTab === "privacy") {
        render();
        refreshBirthdaySettings();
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

    /* LOG OUT — moved from app header to Settings > Account */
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

async function handleSoundSettingsChange(event) {
  const modeInput = event.target.closest(
    "[data-settings-sound-mode]"
  );

  if (modeInput) {
    try {
      global.SainoNotificationSound?.setMode(modeInput.value);
      notify(tr(
        "Notification preference saved.",
        "सूचना प्राथमिकता सुरक्षित भयो।"
      ));
      render();
    } catch (error) {
      notify(error?.message || "Could not save preference.", "error");
    }
    return;
  }

  const soundInput = event.target.closest(
    "[data-settings-sound]"
  );

  if (soundInput) {
    try {
      global.SainoNotificationSound?.setSound(soundInput.value);
      notify(tr(
        "Notification sound saved.",
        "सूचनाको आवाज सुरक्षित भयो।"
      ));
      render();
    } catch (error) {
      notify(error?.message || "Could not save sound.", "error");
      render();
    }
    return;
  }

  const fileInput = event.target.closest(
    "[data-settings-custom-sound]"
  );

  if (fileInput) {
    const file = fileInput.files?.[0];
    if (!file) return;

    fileInput.disabled = true;

    try {
      await global.SainoNotificationSound.setCustomSound(file);

      notify(tr(
        "Your custom sound was saved on this device.",
        "तपाईंको आफ्नै आवाज यही डिभाइसमा सुरक्षित भयो।"
      ));

      render();
    } catch (error) {
      notify(
        error?.message || tr(
          "Could not save custom sound.",
          "आफ्नो आवाज सुरक्षित भएन।"
        ),
        "error"
      );

      fileInput.disabled = false;
      fileInput.value = "";
    }
  }
}

function handleSoundTestClick(event) {
  const button = event.target.closest(
    '[data-settings-action="test-notification-sound"]'
  );

  if (!button) return;

  const soundApi = global.SainoNotificationSound;

  if (!soundApi?.test) {
    notify(tr(
      "Sound service is unavailable.",
      "आवाज सेवा उपलब्ध छैन।"
    ), "error");
    return;
  }

  button.disabled = true;

  Promise.resolve(soundApi.test())
    .then(played => {
      if (!played) {
        notify(tr(
          "Sound could not play. Check your sound mode and file.",
          "आवाज बजेन। आवाजको शैली र फाइल जाँच्नुहोस्।"
        ), "error");
      }
    })
    .catch(error => {
      notify(error?.message || "Sound test failed.", "error");
    })
    .finally(() => {
      if (button.isConnected) button.disabled = false;
    });
}
  
  function handleDocumentClick(event) {
    const overlay = root();

    if (overlay && event.target === overlay) {
      close();
    }
  }

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("click", handleClick);
  document.addEventListener("change", handleChange);
  document.addEventListener("keydown", handleKeydown);
  document.addEventListener("change", handleSoundSettingsChange);
  document.addEventListener("click", handleSoundTestClick);
  
  global.addEventListener("saino:app-ready", () => {
    const nextUserId = auth()?.getUser?.()?.id || "";

    if (nextUserId !== userId) {
      userId = nextUserId;
      settings = {};
      pushStatus = null;
      birthdaySettings = null;

      if (nextUserId) {
        loadSettings().catch(error => {
          console.warn("Saino settings could not be loaded:", error);
        });
      }
    }
  });

  global.addEventListener("ksk:theme-change", event => {
    const theme = event.detail?.theme;
    if (theme && settings.general) settings.general.theme = validTheme(theme);
    const overlay = root();
    if (overlay && !overlay.hidden && activeTab === "general") render();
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
    if (overlay && !overlay.hidden) render();
  });

  global.SainoSettingsUI = Object.freeze({
    open,
    close,
    getSettings: () => JSON.parse(JSON.stringify(settings))
  });

})(window);
