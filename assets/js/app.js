/* Saino Application Shell + Messaging */
(function (global) {
  "use strict";

  if (global.SainoApp) return;

  const ROOT_ID = "saino-app";

  let mode = "login";
  let initialized = false;
  let dashboardUnlocked = false;
  let busy = false;
  let statusMessage = "";
  let statusType = "info";
  let lastAuthError = "";
  let languageUnsubscribe = null;
  let activeConversation = null; 
  let messageLoadToken = 0;
  let sending = false;

  const root = () => document.getElementById(ROOT_ID);
  const language = () => global.KSKLanguage;
  const auth = () => global.KSKSupabaseAuth;
  const messenger = () => global.KSKSupabaseMessages;
  let chatWallpaper = "default";
  let wallpaperLoadUserId = "";

  function applyChatWallpaper(value) {
    const allowed = ["default", "soft", "nature", "dusk"];
    chatWallpaper = allowed.includes(value) ? value : "default";

    document.querySelectorAll(".saino-messages").forEach(node => {
      node.dataset.wallpaper = chatWallpaper;
    });

    document.querySelectorAll(".saino-conversation").forEach(node => {
      node.dataset.wallpaper = chatWallpaper;
    });
  }

  async function loadChatWallpaper(user) {
    const userId = String(user?.id || "");
    if (!userId || wallpaperLoadUserId === userId) return;

    wallpaperLoadUserId = userId;
    applyChatWallpaper("default");

    try {
      const service = global.KSKSupabaseSettings;

      if (typeof service?.loadChatSettings !== "function") {
        throw new Error("Chat settings service unavailable.");
      }

      const result = await service.loadChatSettings();

      if (
        wallpaperLoadUserId !== userId ||
        String(auth()?.getUser?.()?.id || "") !== userId
      ) return;

      applyChatWallpaper(result?.data?.wallpaper || "default");
    } catch (error) {
      console.warn("Saino chat wallpaper could not be loaded:", error);

      if (wallpaperLoadUserId === userId) {
        applyChatWallpaper("default");
      }
    }
  }

  const isEnglish = () =>
    language()?.getLanguage?.() === "en";

  const t = (key, en, ne) => {
    const service = language();
    if (service?.t) return service.t(key);
    return isEnglish() ? en : ne;
  };

  const escapeHTML = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  function showToast(message, type = "success") {
    const text = String(message || "").trim();
    if (!text) return;

    let host = document.querySelector(
      ".saino-toast-container"
    );

    if (!host) {
      host = document.createElement("div");
      host.className = "saino-toast-container";
      host.setAttribute("aria-live", "polite");
      host.setAttribute("aria-atomic", "true");
      document.body.appendChild(host);
    }

    const toast = document.createElement("div");
    toast.className =
      `saino-toast ${type === "error" ? "error" : "success"}`;
    toast.textContent = text;

    host.appendChild(toast);

    global.setTimeout(() => {
      toast.remove();
      if (!host.childElementCount) host.remove();
    }, 3200);
  }

  /* AUTH STATUS */

  function setStatus(message, type = "info") {
    statusMessage = String(message || "");
    statusType = type;

    const node = root()?.querySelector(
      "[data-saino-auth-status]"
    );

    if (!node) return;

    node.textContent = statusMessage;
    node.dataset.type = statusType;
    node.hidden = !statusMessage;
  }

  function setBusy(value) {
    busy = Boolean(value);

    const form = root()?.querySelector(
      "[data-saino-auth-form]"
    );

    if (!form) return;

    form.querySelectorAll("button,input,select").forEach(el => {
      el.disabled = busy;
    });

    const submit = form.querySelector('[type="submit"]');

    if (submit) {
      submit.textContent = busy
        ? t("loading", "Loading…", "लोड हुँदैछ…")
        : mode === "signup"
          ? t("signUp", "Create account", "खाता बनाउनुहोस्")
          : t("login", "Log in", "लगइन");
    }
  }

  /* AUTH SCREEN */

  function renderAuth(errorMessage = "") {
    const host = root();
    if (!host) return;

    const english = isEnglish();

    const title = mode === "signup"
      ? (
          english
            ? "Create your Saino account"
            : "आफ्नो Saino खाता बनाउनुहोस्"
        )
      : (
          english
            ? "Welcome back"
            : "फेरि स्वागत छ"
        );

    const intro = english
      ? "Connect with friends through simple, private conversations."
      : "सजिलो र सुरक्षित कुराकानीमार्फत साथीहरूसँग जोडिनुहोस्।";

    const today = new Date();
    const maxBirthDate = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, "0"),
      String(today.getDate()).padStart(2, "0")
    ].join("-");

    host.className = "saino-app";

    host.innerHTML = `
      <section class="saino-auth-page">
        <div class="saino-auth-card">

          <div class="saino-brand" style="margin-bottom:22px">
            <span class="saino-brand-mark" aria-hidden="true">S</span>
            <span>Saino</span>
          </div>

          <h1>${escapeHTML(title)}</h1>
          <p>${escapeHTML(intro)}</p>

          <form data-saino-auth-form novalidate>
            ${mode === "signup" ? `
              <div class="saino-form-group">
                <label for="saino-first-name">
                  ${english ? "First name" : "नाम"}
                </label>
                <input
                  id="saino-first-name"
                  name="first_name"
                  type="text"
                  autocomplete="given-name"
                  maxlength="60"
                  required
                >
              </div>

              <div class="saino-form-group">
                <label for="saino-last-name">
                  ${english ? "Last name" : "थर"}
                </label>
                <input
                  id="saino-last-name"
                  name="last_name"
                  type="text"
                  autocomplete="family-name"
                  maxlength="60"
                  required
                >
              </div>

              <div class="saino-form-group">
                <label for="saino-birth-date">
                  ${english ? "Date of birth" : "जन्ममिति"}
                </label>
                <input
                  id="saino-birth-date"
                  name="birth_date"
                  type="date"
                  autocomplete="bday"
                  max="${maxBirthDate}"
                  required
                >
              </div>

              <div class="saino-form-group">
                <label for="saino-gender">
                  ${english ? "Gender (optional)" : "लिङ्ग (ऐच्छिक)"}
                </label>
                <select
                  id="saino-gender"
                  name="gender"
                  style="width:100%;min-height:48px;padding:11px 14px;border:1px solid var(--saino-border);border-radius:11px;background:var(--saino-surface-muted);color:var(--saino-text);outline:none"
                >
                  <option value="" selected disabled>${english ? "Select gender" : "लिङ्ग छान्नुहोस्"}</option>
                  <option value="पुरुष">${english ? "Male" : "पुरुष"}</option>
                  <option value="महिला">${english ? "Female" : "महिला"}</option>
                  <option value="अन्य">${english ? "Other" : "अन्य"}</option>
                </select>
              </div>

              <div class="saino-form-group">
                <label for="saino-location">
                  ${english ? "Location (optional)" : "ठेगाना (ऐच्छिक)"}
                </label>
                <input
                  id="saino-location"
                  name="location"
                  type="text"
                  autocomplete="address-level2"
                  maxlength="100"
                >
              </div>
            ` : ""}

            <div class="saino-form-group">
              <label for="saino-email">
                ${english ? "Email address" : "इमेल ठेगाना"}
              </label>
              <input
                id="saino-email"
                name="email"
                type="email"
                autocomplete="email"
                maxlength="254"
                required
              >
            </div>

            <div class="saino-form-group">
              <label for="saino-password">
                ${english ? "Password" : "पासवर्ड"}
              </label>

              <div style="position:relative;width:100%">
                <input
                  id="saino-password"
                  name="password"
                  type="password"
                  autocomplete="${mode === "signup" ? "new-password" : "current-password"}"
                  minlength="6"
                  maxlength="128"
                  required
                  style="width:100%;padding-right:58px"
                >

                <button
                  type="button"
                  data-action="toggle-password"
                  aria-label="${english ? "Show password" : "पासवर्ड देखाउनुहोस्"}"
                  title="${english ? "Show password" : "पासवर्ड देखाउनुहोस्"}"
                  style="position:absolute;top:50%;right:8px;transform:translateY(-50%);display:grid;width:40px;height:40px;place-items:center;border:0;border-radius:8px;background:transparent;color:var(--saino-text-muted);padding:0"
                >
                  <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                </button>
              </div>
            </div>

            <button class="saino-button" type="submit">
              ${
                mode === "signup"
                  ? (english ? "Create account" : "खाता बनाउनुहोस्")
                  : (english ? "Log in" : "लगइन")
              }
            </button>
          </form>

          <p
            class="saino-auth-status"
            data-saino-auth-status
            role="status"
            aria-live="polite"
            data-type="${escapeHTML(statusType)}"
            ${statusMessage || errorMessage ? "" : "hidden"}
          >${escapeHTML(errorMessage || statusMessage)}</p>

          <button
            class="saino-auth-link"
            type="button"
            data-action="toggle-auth"
            style="margin-top:14px;background:none;border:0;color:var(--saino-primary);padding:8px 0"
          >
            ${
              mode === "signup"
                ? (
                    english
                      ? "Already have an account? Log in"
                      : "पहिल्यै खाता छ? लगइन गर्नुहोस्"
                  )
                : (
                    english
                      ? "New to Saino? Create an account"
                      : "नयाँ प्रयोगकर्ता? खाता बनाउनुहोस्"
                  )
            }
          </button>

          ${
            mode === "login"
              ? `
                <button
                  type="button"
                  data-action="forgot-password"
                  style="display:block;background:none;border:0;color:var(--saino-text-muted);padding:7px 0"
                >
                  ${english ? "Forgot password?" : "पासवर्ड बिर्सनुभयो?"}
                </button>
              `
              : ""
          }
        </div>
      </section>
    `;

    if (busy) setBusy(true);
  }

  /* IMAGE VALIDATION */

  function safeImageURL(value) {
    try {
      const url = new URL(
        String(value || ""),
        global.location.href
      );

      return url.protocol === "https:" ||
        url.protocol === "http:"
          ? url.href
          : "";
    } catch (_) {
      return "";
    }
  }

  /* WELCOME PANEL */

  function renderWelcomePanel() {
    return `
      <section
        class="saino-conversation saino-welcome-panel"
        aria-label="${isEnglish() ? "Welcome" : "स्वागत"}"
      >
        <div class="saino-empty-state">
          <div class="saino-empty-icon" aria-hidden="true">S</div>

          <h2>
            ${escapeHTML(t(
              "welcomeTitle",
              "Welcome to Saino",
              "Saino मा स्वागत छ"
            ))}
          </h2>

          <p>
            ${escapeHTML(t(
              "welcomeBody",
              "Start a simple and secure conversation with your friends.",
              "आफ्ना साथीहरूसँग सुरक्षित र सजिलो कुराकानी सुरु गर्नुहोस्।"
            ))}
          </p>
        </div>
      </section>
    `;
  }

  /* CONVERSATION PANEL */

  function renderConversationPanel(conversation) {
    const name = conversation?.name ||
      t("conversation", "Conversation", "कुराकानी");

    const avatar =
      conversation?.avatar ||
      conversation?.avatarUrl ||
      "";

    const initial =
      Array.from(String(name).trim())[0] || "S";

    const safeAvatar = safeImageURL(avatar);

    const avatarMarkup = safeAvatar
      ? `<img src="${escapeHTML(safeAvatar)}" alt="" referrerpolicy="no-referrer">`
      : escapeHTML(initial);

    const timerSeconds = Number(
      conversation?.disappearingMessagesSeconds || 0
    );

    const timerLabel = timerSeconds === 86400
      ? "24 hours"
      : timerSeconds === 604800
        ? "7 days"
        : timerSeconds === 7776000
          ? "90 days"
          : "Off";

    return `
      <section class="saino-conversation" aria-label="${escapeHTML(name)}">

        <header class="saino-conversation-header">
          <div class="saino-contact">

            <button
              class="saino-icon-button saino-back-button"
              type="button"
              data-action="back-to-chats"
              aria-label="${escapeHTML(t("back", "Back", "पछाडि"))}"
            >‹</button>

            <div class="saino-avatar">${avatarMarkup}</div>

            <div class="saino-contact-info">
              <div class="saino-contact-name">
                ${escapeHTML(name)}
              </div>
              <div class="saino-contact-status">
                ${escapeHTML(t("messages", "Messages", "सन्देशहरू"))}
              </div>
            </div>
          </div>

          <div class="saino-conversation-actions">
            <div class="saino-chat-menu-wrap" style="position:relative">

              <button
                class="saino-icon-button"
                type="button"
                data-action="chat-menu-toggle"
                aria-label="${escapeHTML(t("Chat options", "च्याट विकल्पहरू"))}"
                aria-haspopup="true"
                aria-expanded="false"
                aria-controls="saino-chat-options-menu"
              >⋮</button>

              <div
                class="saino-chat-options-menu"
                id="saino-chat-options-menu"
                role="menu"
                hidden
                style="
                  position:absolute;
                  top:calc(100% + 8px);
                  right:0;
                  z-index:100;
                  width:min(260px, calc(100vw - 40px));
                  padding:7px;
                  border:1px solid var(--saino-border);
                  border-radius:13px;
                  background:var(--saino-surface);
                  color:var(--saino-text);
                  box-shadow:0 8px 28px rgba(0,0,0,.18);
                "
              >

                <button
                  type="button"
                  role="menuitem"
                  data-saino-search-toggle
                  aria-expanded="false"
                  style="
                    display:flex;
                    align-items:center;
                    gap:12px;
                    width:100%;
                    min-height:46px;
                    padding:10px 12px;
                    border:0;
                    border-radius:9px;
                    background:transparent;
                    color:inherit;
                    text-align:left;
                    cursor:pointer;
                  "
                >
                  <span aria-hidden="true">⌕</span>
                  ${escapeHTML(t("Search messages", "सन्देश खोज्नुहोस्"))}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-action="disappearing-timer"
                  data-current-timer="${timerSeconds}"
                  style="
                    display:flex;
                    align-items:center;
                    justify-content:space-between;
                    gap:12px;
                    width:100%;
                    min-height:46px;
                    padding:10px 12px;
                    border:0;
                    border-radius:9px;
                    background:transparent;
                    color:inherit;
                    text-align:left;
                    cursor:pointer;
                  "
                >
                  <span style="display:flex;align-items:center;gap:12px">
                    <span aria-hidden="true">⏱</span>
                    ${escapeHTML(t("Disappearing messages", "हराउने सन्देश"))}
                  </span>
                  <span
                    data-timer-label
                    style="color:var(--saino-text-muted);font-size:12px"
                  >${escapeHTML(timerLabel)}</span>
                </button>

              </div>
            </div>
          </div>
        </header>

        <div
          class="saino-messages"
          data-saino-messages="${escapeHTML(conversation?.id || "")}"
          aria-live="polite"
          aria-label="${escapeHTML(t("messages", "Messages", "सन्देशहरू"))}"
        >
          <div class="saino-empty-state">
            <p>${escapeHTML(t("loading", "Loading…", "लोड हुँदैछ…"))}</p>
          </div>
        </div>

        <form class="saino-composer" data-saino-message-form>
          <div class="saino-composer-field">
            <textarea
              name="message"
              rows="1"
              maxlength="5000"
              placeholder="${escapeHTML(t(
                "messagePlaceholder",
                "Type a message",
                "सन्देश लेख्नुहोस्"
              ))}"
              aria-label="${escapeHTML(t(
                "messagePlaceholder",
                "Type a message",
                "सन्देश लेख्नुहोस्"
              ))}"
              required
            ></textarea>
          </div>

          <button
            class="saino-send-button"
            type="submit"
            aria-label="${escapeHTML(t("send", "Send", "पठाउनुहोस्"))}"
            title="${escapeHTML(t("send", "Send", "पठाउनुहोस्"))}"
          >➤</button>
        </form>

      </section>
    `;
  }

  
  async function handleDisappearingTimerClick(event) {
    const button = event.target.closest(
      '[data-action="disappearing-timer"]'
    );

    if (!button || !root()?.contains(button)) return;

    const menu = button.closest(".saino-chat-menu-wrap")
      ?.querySelector(".saino-chat-options-menu");

    const menuToggle = button.closest(".saino-chat-menu-wrap")
      ?.querySelector('[data-action="chat-menu-toggle"]');

    if (menu) menu.hidden = true;
    menuToggle?.setAttribute("aria-expanded", "false");

    if (!activeConversation?.id) {
      showToast(
        isEnglish()
          ? "Conversation is not available."
          : "कुराकानी उपलब्ध छैन।",
        "error"
      );
      return;
    }

    if (typeof global.SainoDialog?.select !== "function") {
      showToast(
        isEnglish()
          ? "Dialog service is not available."
          : "Dialog सेवा उपलब्ध छैन।",
        "error"
      );
      return;
    }

    const conversationId = String(activeConversation.id);
    const currentSeconds = Number(
      activeConversation.disappearingMessagesSeconds || 0
    );

    const currentValue = ({
      86400: "1",
      604800: "7",
      7776000: "90"
    })[currentSeconds] || "0";

    const english = isEnglish();

    const answer = await global.SainoDialog.select(
      english
        ? "Choose when messages in this conversation should disappear."
        : "यस कुराकानीका सन्देश कति समयपछि हराउने भनेर छान्नुहोस्।",
      {
        title: english
          ? "Disappearing messages"
          : "हराउने सन्देश",
        selectedValue: currentValue,
        confirmText: english ? "Save" : "सेभ गर्नुहोस्",
        cancelText: english ? "Cancel" : "रद्द गर्नुहोस्",
        options: [
          {
            value: "0",
            label: english ? "Off" : "बन्द"
          },
          {
            value: "1",
            label: english ? "24 hours" : "२४ घण्टा"
          },
          {
            value: "7",
            label: english ? "7 days" : "७ दिन"
          },
          {
            value: "90",
            label: english ? "90 days" : "९० दिन"
          }
        ]
      }
    );

    if (answer === null || answer === undefined) return;

    const durations = {
      "0": 0,
      "1": 86400,
      "7": 604800,
      "90": 7776000
    };

    if (!Object.prototype.hasOwnProperty.call(durations, answer)) {
      showToast(
        english
          ? "Invalid timer selection."
          : "गलत समय चयन भयो।",
        "error"
      );
      return;
    }

    const seconds = durations[answer];

    button.disabled = true;

    try {
      const service = messenger();

      if (
        typeof service?.setConversationDisappearingTimer !== "function"
      ) {
        throw new Error(
          english
            ? "Message timer service is not available."
            : "Message Timer सेवा उपलब्ध छैन।"
        );
      }

      const response =
        await service.setConversationDisappearingTimer(
          conversationId,
          seconds
        );

      if (!response?.ok) {
        throw new Error(
          response?.message ||
          (
            english
              ? "Could not update message timer."
              : "Message Timer परिवर्तन हुन सकेन।"
          )
        );
      }

      if (
        String(activeConversation?.id || "") !== conversationId
      ) {
        return;
      }

      activeConversation = {
        ...activeConversation,
        disappearingMessagesSeconds: seconds
      };

      const label = seconds === 86400
        ? (english ? "24 hours" : "२४ घण्टा")
        : seconds === 604800
          ? (english ? "7 days" : "७ दिन")
          : seconds === 7776000
            ? (english ? "90 days" : "९० दिन")
            : (english ? "Off" : "बन्द");

      const labelElement = button.querySelector("[data-timer-label]");

      if (labelElement) {
        labelElement.textContent = label;
      }

      button.dataset.currentTimer = String(seconds);

      showToast(
        english
          ? `Message timer updated: ${label}`
          : `Message Timer परिवर्तन भयो: ${label}`,
        "success"
      );

    } catch (error) {
      console.error("Disappearing message timer:", error);

      showToast(
        error?.message ||
        (
          english
            ? "Could not update message timer."
            : "Message Timer परिवर्तन हुन सकेन।"
        ),
        "error"
      );

    } finally {
      if (button.isConnected) {
        button.disabled = false;
      }
    }
  }


  /* MESSAGE DISPLAY */

  function formatMessageTime(value) {
    if (!value) return "";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";

    return language()?.formatTime
      ? language().formatTime(date)
      : date.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit"
        });
  }

  function renderMessages(messages, conversationId, scrollState = null) {
    const host = root()?.querySelector(
      `[data-saino-messages="${CSS.escape(conversationId)}"]`
    );

    if (!host) return;

    if (!Array.isArray(messages) || !messages.length) {
      host.innerHTML = `
        <div class="saino-empty-state">
          <p>${escapeHTML(t(
            "noMessages",
            "No messages yet.",
            "अहिलेसम्म कुनै सन्देश छैन।"
          ))}</p>
        </div>
      `;
      return;
    }

    host.innerHTML = messages.map(message => {
      const outgoing = Boolean(message.fromMe);
      const deleted = Boolean(
        message.deletedAt || message.deletedForEveryone
      );

      const content = deleted
        ? t("messageDeleted", "Message deleted", "सन्देश हटाइयो")
        : message.text || "";

      const edited = message.editedAt && !deleted
        ? `<span>${escapeHTML(t("edited", "edited", "सम्पादन गरिएको"))}</span>`
        : "";

      const profile = message.senderProfile || {};
      const senderId = String(message.senderId || profile.id || "");
      const senderName = String(profile.name || "Saino User");
      const avatarUrl = String(profile.avatar || "").trim();

      const initial = escapeHTML(
        senderName.trim().charAt(0).toUpperCase() || "S"
      );

      const avatarContent = avatarUrl
        ? `<img src="${escapeHTML(avatarUrl)}" alt="${escapeHTML(senderName)}" loading="lazy">`
        : `<span>${initial}</span>`;

      const avatar = senderId
        ? `
          <button
            type="button"
            class="saino-message-avatar"
            data-message-profile
            data-user-id="${escapeHTML(senderId)}"
            aria-label="${escapeHTML(senderName)}"
            title="${escapeHTML(senderName)}"
          >${avatarContent}</button>
        `
        : `
          <span class="saino-message-avatar" aria-hidden="true">
            ${avatarContent}
          </span>
        `;

      let mediaContent = "";

      if (!deleted && message.mediaUrl) {
        const url = escapeHTML(message.mediaUrl);
        const name = escapeHTML(message.mediaName || "Download file");

        if (message.type === "image") {
          mediaContent = `
            <div class="saino-message-media">
              <a href="${url}" target="_blank" rel="noopener noreferrer">
                <img
                  src="${url}"
                  alt="${name}"
                  loading="lazy"
                  style="display:block;max-width:100%;max-height:320px;border-radius:10px;object-fit:contain"
                >
              </a>
            </div>
          `;
        } else if (message.type === "video") {
          mediaContent = `
            <div class="saino-message-media">
              <video
                controls
                playsinline
                preload="metadata"
                style="display:block;width:100%;max-width:320px;max-height:320px;border-radius:10px"
              >
                <source src="${url}" type="${escapeHTML(message.mediaMime || "video/mp4")}">
              </video>
            </div>
          `;
        } else if (message.type === "file") {
          mediaContent = `
            <a
              class="saino-message-file"
              href="${url}"
              target="_blank"
              rel="noopener noreferrer"
              download="${name}"
            >
              <span aria-hidden="true">📎</span>
              <span>${name}</span>
            </a>
          `;
        }
      }

      return `
        <div
          class="saino-message-row ${outgoing ? "outgoing" : "incoming"}"
          data-message-id="${escapeHTML(message.id || "")}"
          data-saino-message-id="${escapeHTML(message.id || "")}"
          data-message-from-me="${String(outgoing)}"
          data-message-type="${escapeHTML(message.type || "text")}"
        >
          ${outgoing ? "" : avatar}

          <article class="saino-message">
            ${mediaContent}
            <div class="saino-message-text">${escapeHTML(content)}</div>

            <div class="saino-message-meta">
              ${edited}
              <time>${escapeHTML(formatMessageTime(message.createdAt))}</time>
            </div>
          </article>

          ${outgoing ? avatar : ""}
        </div>
      `;
    }).join("");

    if (!scrollState?.preserve || scrollState.wasNearBottom) {
      host.scrollTop = host.scrollHeight;
    } else {
      host.scrollTop = scrollState.scrollTop;
    }
  }

  /* LOAD MESSAGE HISTORY */

  async function loadMessages(conversationId) {
    const id = String(conversationId || "");
    const service = messenger();

    const host = root()?.querySelector(
      `[data-saino-messages="${CSS.escape(id)}"]`
    );

    if (!host || !service?.getMessages) return;

    const token = ++messageLoadToken;

    const existingRows = host.querySelectorAll(
      ":scope > .saino-message-row"
    );

    const hasExistingMessages = existingRows.length > 0;

    const scrollState = hasExistingMessages
      ? {
          preserve: true,
          scrollTop: host.scrollTop,
          wasNearBottom:
            host.scrollHeight - host.scrollTop - host.clientHeight <= 80
        }
      : { preserve: false };

    if (!hasExistingMessages) {
      host.innerHTML = `
        <div class="saino-empty-state">
          <p>${escapeHTML(t("loading", "Loading…", "लोड हुँदैछ…"))}</p>
        </div>
      `;
    }

    try {
      const result = await service.getMessages(
        id,
        { limit: 50 }
      );

      if (
        token !== messageLoadToken ||
        String(activeConversation?.id || "") !== id ||
        !host.isConnected
      ) return;

      if (!result?.ok) {
        if (!hasExistingMessages) {
          host.innerHTML = `
            <div class="saino-empty-state">
              <p>${escapeHTML(result?.message || t(
                "genericError",
                "Could not load messages.",
                "सन्देश लोड गर्न सकिएन।"
              ))}</p>

              <button
                class="saino-button-secondary"
                type="button"
                data-action="retry-messages"
              >
                ${escapeHTML(t("retry", "Try again", "फेरि प्रयास गर्नुहोस्"))}
              </button>
            </div>
          `;
        } else {
          showToast(
            result?.message || t(
              "genericError",
              "Could not refresh messages.",
              "सन्देश अपडेट गर्न सकिएन।"
            ),
            "error"
          );
        }
        return;
      }

      const messages = Array.isArray(result.data)
        ? result.data
        : [];

      if (typeof service.getMediaUrl === "function") {
        await Promise.all(messages.map(async message => {
          if (
            message.deletedAt ||
            message.deletedForEveryone ||
            !message.mediaPath ||
            !["image", "video", "file"].includes(message.type)
          ) {
            return;
          }

          try {
            const mediaResult = await service.getMediaUrl(
              message.mediaPath
            );

            if (mediaResult?.ok && mediaResult.data) {
              message.mediaUrl = mediaResult.data;
            }
          } catch (mediaError) {
            console.warn(
              "Messenger media URL:",
              mediaError
            );
          }
        }));
      }

      if (
        token !== messageLoadToken ||
        String(activeConversation?.id || "") !== id ||
        !host.isConnected
      ) return;

      renderMessages(
        messages,
        id,
        scrollState
      );

      if (service.markRead) {
        service.markRead(id).catch(() => {});
      }

    } catch (error) {
      if (
        token !== messageLoadToken ||
        String(activeConversation?.id || "") !== id ||
        !host.isConnected
      ) return;

      if (!hasExistingMessages) {
        host.innerHTML = `
          <div class="saino-empty-state">
            <p>${escapeHTML(error?.message || t(
              "genericError",
              "Could not load messages.",
              "सन्देश लोड गर्न सकिएन।"
            ))}</p>

            <button
              class="saino-button-secondary"
              type="button"
              data-action="retry-messages"
            >
              ${escapeHTML(t("retry", "Try again", "फेरि प्रयास गर्नुहोस्"))}
            </button>
          </div>
        `;
      } else {
        showToast(
          error?.message || t(
            "genericError",
            "Could not refresh messages.",
            "सन्देश अपडेट गर्न सकिएन।"
          ),
          "error"
        );
      }
    }
  }

  /* MAIN APPLICATION */

  function renderAuthenticated(user) {
    const host = root();
    if (!host) return;

    if (
      !dashboardUnlocked ||
      !auth()?.isAuthenticated?.()
    ) {
      renderAuth();
      return;
    }

    global.SainoWelcome?.dismiss?.();
    loadChatWallpaper(user);

    const english = isEnglish();
    const email = escapeHTML(user?.email || "");

    const activeView = activeConversation
      ? renderConversationPanel(activeConversation)
      : renderWelcomePanel();

    host.className =
      `saino-app${activeConversation ? " chat-open" : ""}`;

    host.innerHTML = `
      <aside class="saino-sidebar">

        <header class="saino-sidebar-header">
          <div class="saino-brand">
            <img
              class="saino-brand-mark saino-brand-logo"
              src="assets/images/saino-icon-192.png"
              alt="Saino"
              title="Saino"
            >
            <span>Saino</span>
          </div>

          <div class="saino-header-actions">
          </div>
        </header>

        <div class="saino-search">
          <span class="saino-search-icon" aria-hidden="true">⌕</span>
          <input
            type="search"
            placeholder="${escapeHTML(t("search", "Search", "खोज्नुहोस्"))}"
            aria-label="${escapeHTML(t("search", "Search chats", "च्याट खोज्नुहोस्"))}"
            autocomplete="off"
          >
        </div>

        <div
          class="saino-chat-list"
          aria-label="${escapeHTML(t("chats", "Chats", "च्याट"))}"
        ></div>

        <footer class="saino-sidebar-footer" title="${email}">
          <span class="saino-user-dot" aria-hidden="true"></span>
          <span class="saino-user-email">${email}</span>
        </footer>

      </aside>

            ${activeView}
    `;

    // Apply the saved wallpaper to newly rendered chat elements.
    applyChatWallpaper(chatWallpaper);

    global.dispatchEvent(new CustomEvent("saino:app-ready", {
      detail: {
        user,
        conversation: activeConversation
      }
    }));

    if (activeConversation?.id) {
      loadMessages(activeConversation.id);
    }
  }

  /* AUTH FORM SUBMIT */

  async function handleSubmit(event) {
    const form = event.target.closest(
      "[data-saino-auth-form]"
    );

    if (!form) return;

    event.preventDefault();
    if (busy) return;

    const data = new FormData(form);

    const email = String(
      data.get("email") || ""
    ).trim().toLowerCase();

    const password = String(
      data.get("password") || ""
    );

    if (
      !email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      password.length < 6
    ) {
      setStatus(
        isEnglish()
          ? "Enter a valid email and password (at least 6 characters)."
          : "सही इमेल र कम्तीमा ६ अक्षरको पासवर्ड राख्नुहोस्।",
        "error"
      );
      return;
    }

    const service = auth();

    if (!service) {
      setStatus(
        isEnglish()
          ? "Authentication service is unavailable."
          : "लगइन सेवा उपलब्ध छैन।",
        "error"
      );
      return;
    }

    setBusy(true);

    setStatus(
      t("loading", "Please wait…", "कृपया पर्खनुहोस्…")
    );

    try {
      if (mode === "signup") {
        const profile = {
          first_name: String(data.get("first_name") || "").trim(),
          last_name: String(data.get("last_name") || "").trim(),
          birth_date: String(data.get("birth_date") || "").trim(),
          gender: String(data.get("gender") || "").trim(),
          location: String(data.get("location") || "").trim()
        };

        const result = await service.signUp(
          email,
          password,
          profile
        );

        if (result?.confirmationRequired) {
          mode = "login";

          statusMessage = isEnglish()
            ? "Account created. Check your email for the confirmation link."
            : "खाता अनुरोध सफल भयो। इमेलमा आएको पुष्टि Link खोल्नुहोस्।";

          statusType = "success";
          renderAuth();
          return;
        }
      } else {
        dashboardUnlocked = true;
        await service.signIn(email, password);

        const signedInUser = service.getUser?.();
        if (signedInUser && service.isAuthenticated?.()) {
          renderAuthenticated(signedInUser);
        }
      }

    } catch (error) {
      dashboardUnlocked = false;
      setStatus(
        error?.message ||
          (
            isEnglish()
              ? "Could not complete the request."
              : "अनुरोध पूरा हुन सकेन।"
          ),
        "error"
      );

    } finally {
      setBusy(false);
    }
  }

  /* SEND MESSAGE */

  async function handleMessageSubmit(event) {
    const form = event.target.closest(
      "[data-saino-message-form]"
    );

    if (!form) return;

    event.preventDefault();

    if (sending || !activeConversation?.id) return;

    const conversationId = String(activeConversation.id);
    const textarea = form.querySelector(
      '[name="message"]'
    );

    const text = String(textarea?.value || "").trim();

    if (!text) return;

    const service = messenger();

    if (!service?.sendMessage) {
      showToast(
        isEnglish()
          ? "Messaging service is unavailable."
          : "सन्देश सेवा उपलब्ध छैन।",
        "error"
      );
      return;
    }

    sending = true;

    const button = form.querySelector(
      '[type="submit"]'
    );

    if (button) button.disabled = true;

    try {
      const result = await service.sendMessage(
        conversationId,
        text
      );

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          (isEnglish()
            ? "Message could not be sent."
            : "सन्देश पठाउन सकिएन।")
        );
      }

      textarea.value = "";
      textarea.focus();

      // Do not refresh a different chat if the user switched while sending.
      if (String(activeConversation?.id || "") === conversationId) {
        await loadMessages(conversationId);
      }

    } catch (error) {
      showToast(
        error?.message ||
          (
            isEnglish()
              ? "Message could not be sent."
              : "सन्देश पठाउन सकिएन।"
          ),
        "error"
      );

    } finally {
      sending = false;

      if (button?.isConnected) {
        button.disabled = false;
      }
    }
  }

  /* BUTTON ACTIONS */

  async function handleClick(event) {
    const menuWrap = event.target.closest(".saino-chat-menu-wrap");
    const menu = root()?.querySelector("#saino-chat-options-menu");
    const menuToggle = root()?.querySelector(
      '[data-action="chat-menu-toggle"]'
    );

    const clickedMenuToggle = event.target.closest(
      '[data-action="chat-menu-toggle"]'
    );

    if (menu && menuToggle) {
      if (clickedMenuToggle && root()?.contains(clickedMenuToggle)) {
        const shouldOpen = menu.hidden;

        menu.hidden = !shouldOpen;
        menuToggle.setAttribute(
          "aria-expanded",
          String(shouldOpen)
        );

        return;
      }

      if (!menuWrap || !menuWrap.contains(event.target)) {
        menu.hidden = true;
        menuToggle.setAttribute("aria-expanded", "false");
      } else if (
        event.target.closest(
          '[data-saino-search-toggle], [data-action="disappearing-timer"]'
        )
      ) {
        menu.hidden = true;
        menuToggle.setAttribute("aria-expanded", "false");
      }
    }

    const profileButton = event.target.closest("[data-message-profile]");

    if (profileButton && root()?.contains(profileButton)) {
      const userId = String(
        profileButton.dataset.userId || ""
      ).trim();

      if (!userId) return;

      const profileUI = global.SainoPublicProfileUI;

      if (typeof profileUI?.open === "function") {
        await profileUI.open(userId);
      } else {
        showToast(
          isEnglish()
            ? "Profile service is not ready. Please try again."
            : "प्रोफाइल सेवा तयार छैन। फेरि प्रयास गर्नुहोस्।",
          "error"
        );
      }

      return;
    }

    const button = event.target.closest("[data-action]");
    if (!button) return;

    const action = button.dataset.action;

    /* PASSWORD SHOW / HIDE */

    if (action === "toggle-password") {
      const password = root()?.querySelector("#saino-password");
      if (!password) return;

      const showPassword = password.type === "password";
      password.type = showPassword ? "text" : "password";

      button.setAttribute(
        "aria-label",
        showPassword
          ? (isEnglish() ? "Hide password" : "पासवर्ड लुकाउनुहोस्")
          : (isEnglish() ? "Show password" : "पासवर्ड देखाउनुहोस्")
      );

      button.setAttribute(
        "title",
        showPassword
          ? (isEnglish() ? "Hide password" : "पासवर्ड लुकाउनुहोस्")
          : (isEnglish() ? "Show password" : "पासवर्ड देखाउनुहोस्")
      );

      button.innerHTML = showPassword
        ? `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
             <path d="M3 3l18 18"></path>
             <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"></path>
             <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16.7 16.7 0 0 1-4 4.8"></path>
             <path d="M6.2 6.2A16.5 16.5 0 0 0 2 12s3.6 7 10 7c1.2 0 2.3-.2 3.3-.6"></path>
           </svg>`
        : `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
             <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"></path>
             <circle cx="12" cy="12" r="3"></circle>
           </svg>`;

      return;
    }

    if (action === "toggle-auth") {
      mode = mode === "login" ? "signup" : "login";
      statusMessage = "";
      statusType = "info";
      renderAuth();
      return;
    }

    if (action === "back-to-chats") {
      activeConversation = null;
      messageLoadToken++;

      const user = auth()?.getUser?.();
      if (user) renderAuthenticated(user);
      return;
    }

    if (action === "retry-messages") {
      if (activeConversation?.id) {
        loadMessages(activeConversation.id);
      }
      return;
    }

    if (action === "forgot-password") {
      const email = String(
        root()?.querySelector('[name="email"]')?.value || ""
      ).trim().toLowerCase();

      if (!email) {
        setStatus(
          isEnglish()
            ? "Enter your email address first."
            : "पहिले इमेल ठेगाना लेख्नुहोस्।",
          "error"
        );

        root()?.querySelector('[name="email"]')?.focus();
        return;
      }

      button.disabled = true;

      try {
        await auth().resetPassword(email);

        setStatus(
          isEnglish()
            ? "Password reset link sent."
            : "पासवर्ड परिवर्तन Link इमेलमा पठाइयो।",
          "success"
        );

      } catch (error) {
        setStatus(
          error?.message ||
            (
              isEnglish()
                ? "Could not send reset link."
                : "Reset Link पठाउन सकिएन।"
            ),
          "error"
        );

      } finally {
        button.disabled = false;
      }

      return;
    }

    if (action === "logout") {
      button.disabled = true;

      try {
        dashboardUnlocked = false;
        await auth().signOut();
        activeConversation = null;
        messageLoadToken++;

      } catch (error) {
        dashboardUnlocked = true;
        const currentUser = auth()?.getUser?.();
        if (currentUser) renderAuthenticated(currentUser);

        showToast(
          error?.message ||
            (
              isEnglish()
                ? "Could not log out."
                : "लगआउट हुन सकेन।"
            ),
          "error"
        );

        button.disabled = false;
      }
    }
  }

  /* APPLICATION BOOT */

  async function boot() {
    if (initialized) return;

    initialized = true;

    const host = root();
    if (!host) return;

    host.setAttribute("aria-busy", "true");

    try {
      const service = auth();

      if (!service) {
        throw new Error(
          "Authentication module did not load."
        );
      }

      const ready = await service.initialize();

      if (ready === false) {
        dashboardUnlocked = false;

        renderAuth(
          lastAuthError ||
            (
              isEnglish()
                ? "Could not connect to the server. Check your internet and reload."
                : "सर्भरमा जडान हुन सकेन। इन्टरनेट जाँचेर Reload गर्नुहोस्।"
            )
        );

        return;
      }

      const savedUser = service.getUser?.();

      if (
        savedUser &&
        service.isAuthenticated?.()
      ) {
        dashboardUnlocked = true;
        renderAuthenticated(savedUser);
      } else {
        dashboardUnlocked = false;
        renderAuth();

        /* Recovery अवस्थामा Welcome Screen नदेखाउने। */
        if (service.isPasswordRecovery?.()) {
          global.SainoWelcome?.dismiss?.();
        } else {
          global.SainoWelcome?.show?.();
        }
      }

    } catch (error) {
      console.error("Saino initialization failed:", error);

      dashboardUnlocked = false;

      renderAuth(
        error?.message ||
          (
            isEnglish()
              ? "Could not connect. Reload and try again."
              : "जडान हुन सकेन। Reload गरेर फेरि प्रयास गर्नुहोस्।"
          )
      );

    } finally {
      host.removeAttribute("aria-busy");
    }
  }

  /* GLOBAL EVENTS */

  document.addEventListener("submit", event => {
    if (event.target.closest("[data-saino-auth-form]")) {
      handleSubmit(event);
      return;
    }

    if (event.target.closest("[data-saino-message-form]")) {
      handleMessageSubmit(event);
    }
  });

  document.addEventListener("click", handleClick);
  document.addEventListener(
    "click",
    handleDisappearingTimerClick
  );
  global.addEventListener("saino:chat-wallpaper-change", event => {
    applyChatWallpaper(event.detail?.wallpaper || "default");
  });

  global.addEventListener(
    "saino:conversation-select",
    event => {
      const conversation = event.detail?.conversation;
      if (!conversation) return;

      activeConversation = conversation;

      const user = auth()?.getUser?.();
      if (user && dashboardUnlocked) renderAuthenticated(user);
      else renderAuth();
    }
  );

  global.addEventListener(
    "saino:chat-list-updated",
    event => {
      if (!activeConversation) return;

      const updated = (
        event.detail?.conversations || []
      ).find(item => item.id === activeConversation.id);

      if (updated) activeConversation = updated;
    }
  );

  /* AUTH CHANGE */

  global.addEventListener("ksk:auth-change", event => {
    const service = auth();
    const user =
      event.detail?.user ||
      service?.getUser?.();

    if (user && service?.isAuthenticated?.()) {
      dashboardUnlocked = true;
      renderAuthenticated(user);
    } else if (initialized) {
      dashboardUnlocked = false;
      activeConversation = null;
      messageLoadToken++;
      renderAuth();

      if (
        event.detail?.recoveryMode ||
        service?.isPasswordRecovery?.()
      ) {
        global.SainoWelcome?.dismiss?.();
      } else {
        global.SainoWelcome?.show?.();
      }
    }
  });

  /* AUTH READY */

  global.addEventListener("ksk:auth-ready", event => {
    lastAuthError = event.detail?.error || "";

    if (!initialized) return;

    const service = auth();
    const user =
      event.detail?.user ||
      service?.getUser?.();

    if (user && service?.isAuthenticated?.()) {
      dashboardUnlocked = true;
      renderAuthenticated(user);
    } else if (event.detail?.error) {
      dashboardUnlocked = false;
      global.SainoWelcome?.dismiss?.();
      renderAuth(event.detail.error);
    } else {
      dashboardUnlocked = false;
      renderAuth();

      if (
        event.detail?.recoveryMode ||
        service?.isPasswordRecovery?.()
      ) {
        global.SainoWelcome?.dismiss?.();
      } else {
        global.SainoWelcome?.show?.();
      }
    }
  });

  global.addEventListener(
    "ksk:messages-cloud-change",
    event => {
      const detail = event.detail || {};
      const action = detail.action;
      const actions = [
        "message-sent",
        "message-edited",
        "message-deleted",
        "realtime-message"
      ];

      if (
        !activeConversation?.id ||
        !actions.includes(action)
      ) {
        return;
      }

      const changedMessage =
        detail.message ||
        detail.messageData ||
        null;

      const changedConversationId = String(
        detail.conversationId ||
        changedMessage?.conversation_id ||
        changedMessage?.conversationId ||
        ""
      );

      // Ignore events belonging to another conversation.
      if (
        changedConversationId &&
        changedConversationId !== String(activeConversation.id)
      ) {
        return;
      }

      loadMessages(activeConversation.id);
    }
  );

  global.addEventListener("saino:language-change", () => {
    const user = auth()?.getUser?.();

    if (user && dashboardUnlocked) renderAuthenticated(user);
    else if (initialized) renderAuth();
  });

  /* START */

  function start() {
    if (
      language()?.subscribe &&
      !languageUnsubscribe
    ) {
      languageUnsubscribe = language().subscribe(() => {
        const user = auth()?.getUser?.();

        if (user && dashboardUnlocked) renderAuthenticated(user);
        else if (initialized) renderAuth();
      });
    }

    boot();
  }

  /* PUBLIC API */

  global.SainoApp = Object.freeze({
    initialize: start,

    render: () => {
      const user = auth()?.getUser?.();

      if (user && dashboardUnlocked) renderAuthenticated(user);
      else renderAuth();
    },

    showLogin: () => {
      global.SainoWelcome?.dismiss?.();

      const service = auth();
      const user = service?.getUser?.();

      if (
        user &&
        service?.isAuthenticated?.()
      ) {
        dashboardUnlocked = true;
        renderAuthenticated(user);
        return;
      }

      dashboardUnlocked = false;
      activeConversation = null;
      messageLoadToken++;
      mode = "login";
      statusMessage = "";
      statusType = "info";

      renderAuth();
    },

    getActiveConversation: () => activeConversation,

    refreshMessages: () => {
      if (activeConversation?.id) {
        return loadMessages(activeConversation.id);
      }
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      start,
      { once: true }
    );
  } else {
    start();
  }

})(window);
