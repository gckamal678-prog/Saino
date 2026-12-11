
/* Saino Application View
 * Presentation and HTML construction only.
 */
(function (global) {
  "use strict";

  if (global.SainoAppView) return;

  function renderAuth(ctx, errorMessage = "") {
    const {
      root,
      mode,
      isEnglish,
      escapeHTML,
      statusType,
      statusMessage,
      busy,
      setBusy,
      t
    } = ctx;

    const host = root();
    if (!host) return;

    const english = isEnglish();

    const title = mode === "signup"
      ? (english
          ? "Create your Saino account"
          : "आफ्नो Saino खाता बनाउनुहोस्")
      : (english
          ? "Welcome back"
          : "फेरि स्वागत छ");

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

  function renderWelcomePanel(ctx) {
    const { isEnglish, escapeHTML, t } = ctx;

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

  function renderConversationPanel(conversation, ctx) {
    const { escapeHTML, t } = ctx;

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

  function formatMessageTime(value, language) {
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

  function renderMessages(messages, conversationId, scrollState, ctx) {
    const { root, escapeHTML, t, language } = ctx;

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
              <time>${escapeHTML(formatMessageTime(message.createdAt, language))}</time>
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

  function renderAuthenticated(user, ctx) {
    const {
      root,
      dashboardUnlocked,
      isAuthenticated,
      renderAuth: showAuth,
      dismissWelcome,
      loadChatWallpaper,
      escapeHTML,
      activeConversation,
      renderConversationPanel: makeConversationPanel,
      renderWelcomePanel: makeWelcomePanel,
      t,
      applyChatWallpaper,
      chatWallpaper,
      dispatchAppReady,
      loadMessages
    } = ctx;

    const host = root();
    if (!host) return;

    if (!dashboardUnlocked || !isAuthenticated()) {
      showAuth();
      return;
    }

    dismissWelcome();
    loadChatWallpaper(user);

    const email = escapeHTML(user?.email || "");

    const activeView = activeConversation
      ? makeConversationPanel(activeConversation)
      : makeWelcomePanel();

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

    applyChatWallpaper(chatWallpaper);

    dispatchAppReady({
      user,
      conversation: activeConversation
    });

    if (activeConversation?.id) {
      loadMessages(activeConversation.id);
    }
  }

  global.SainoAppView = Object.freeze({
    renderAuth,
    safeImageURL,
    renderWelcomePanel,
    renderConversationPanel,
    renderMessages,
    renderAuthenticated
  });

})(window);
