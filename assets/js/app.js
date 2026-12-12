/* Saino Application Controller + Messaging */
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
  let chatWallpaper = "default";
  let wallpaperLoadUserId = "";

  const root = () => document.getElementById(ROOT_ID);
  const language = () => global.KSKLanguage;
  const auth = () => global.KSKSupabaseAuth;
  const messenger = () => global.KSKSupabaseMessages;
  const view = () => global.SainoAppView;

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

    let host = document.querySelector(".saino-toast-container");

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

  /* AUTH STATUS */

  function setStatus(message, type = "info") {
    statusMessage = String(message || "");
    statusType = type;

    const node = root()?.querySelector("[data-saino-auth-status]");
    if (!node) return;

    node.textContent = statusMessage;
    node.dataset.type = statusType;
    node.hidden = !statusMessage;
  }

  function setBusy(value) {
    busy = Boolean(value);

    const form = root()?.querySelector("[data-saino-auth-form]");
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

  /* VIEW DELEGATION */

  function renderAuth(errorMessage = "") {
    const renderer = view()?.renderAuth;
    if (typeof renderer !== "function") {
      console.error("SainoAppView.renderAuth is unavailable.");
      return;
    }

    renderer({
      root,
      mode,
      isEnglish,
      escapeHTML,
      statusType,
      statusMessage,
      busy,
      setBusy,
      t
    }, errorMessage);
  }

  function safeImageURL(value) {
    return view()?.safeImageURL?.(value) || "";
  }

  function renderWelcomePanel() {
    return view().renderWelcomePanel({
      isEnglish,
      escapeHTML,
      t
    });
  }

  function renderConversationPanel(conversation) {
    return view().renderConversationPanel(conversation, {
      escapeHTML,
      t
    });
  }

  function renderMessages(messages, conversationId, scrollState = null) {
    return view().renderMessages(
      messages,
      conversationId,
      scrollState,
      {
        root,
        escapeHTML,
        t,
        language
      }
    );
  }

  function renderAuthenticated(user) {
    const renderer = view()?.renderAuthenticated;

    if (typeof renderer !== "function") {
      console.error("SainoAppView.renderAuthenticated is unavailable.");
      return;
    }

    renderer(user, {
      root,
      dashboardUnlocked,
      isAuthenticated: () => auth()?.isAuthenticated?.(),
      renderAuth: () => renderAuth(),
      dismissWelcome: () => global.SainoWelcome?.dismiss?.(),
      loadChatWallpaper,
      escapeHTML,
      activeConversation,
      renderConversationPanel,
      renderWelcomePanel,
      t,
      applyChatWallpaper,
      chatWallpaper,
      dispatchAppReady: detail => {
        global.dispatchEvent(new CustomEvent("saino:app-ready", {
          detail
        }));
      },
      loadMessages
    });
  }

  /* DISAPPEARING MESSAGE TIMER */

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
          { value: "0", label: english ? "Off" : "बन्द" },
          { value: "1", label: english ? "24 hours" : "२४ घण्टा" },
          { value: "7", label: english ? "7 days" : "७ दिन" },
          { value: "90", label: english ? "90 days" : "९० दिन" }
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
        english ? "Invalid timer selection." : "गलत समय चयन भयो।",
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

      if (String(activeConversation?.id || "") !== conversationId) {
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

      if (labelElement) labelElement.textContent = label;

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
      if (button.isConnected) button.disabled = false;
    }
  }

  /* LOAD MESSAGE HISTORY — OFFLINE FIRST */

  async function loadMessages(conversationId) {
    const id = String(conversationId || "");
    const service = messenger();
    const offlineStore = global.SainoOfflineStore;

    const host = root()?.querySelector(
      `[data-saino-messages="${CSS.escape(id)}"]`
    );

    if (!host || !service?.getMessages) return;

    const token = ++messageLoadToken;

    const isCurrentRequest = () =>
      token === messageLoadToken &&
      String(activeConversation?.id || "") === id &&
      host.isConnected;

    function validMessages(items) {
      const now = Date.now();

      return (Array.isArray(items) ? items : [])
        .filter(message => {
          if (!message || !message.id) return false;

          if (
            message.expiresAt &&
            new Date(message.expiresAt).getTime() <= now
          ) {
            return false;
          }

          return true;
        });
    }

    function prepareOfflineMessages(items) {
      return validMessages(items).map(message => ({
        id: message.id,
        conversationId: message.conversationId || id,
        senderId: message.senderId || "",
        text: message.text || "",
        content: message.content || message.text || "",
        type: message.type || "text",

        mediaName: message.mediaName || null,
        mediaMime: message.mediaMime || null,
        mediaSize: message.mediaSize || null,

        replyToId: message.replyToId || null,
        forwardedFromId: message.forwardedFromId || null,

        deletedAt: message.deletedAt || null,
        deletedForEveryone: Boolean(
          message.deletedForEveryone
        ),

        fromMe: Boolean(message.fromMe),
        createdAt: message.createdAt || null,
        editedAt: message.editedAt || null,
        expiresAt: message.expiresAt || null,

        senderProfile: {
          id: message.senderProfile?.id || message.senderId || "",
          name: message.senderProfile?.name || "Saino User",
          avatar: ""
        }
      }));
    }

    async function saveOfflineMessages(items) {
      if (!offlineStore?.put) return false;

      const safeMessages = prepareOfflineMessages(items);

      return offlineStore.put(
        "chat",
        "messages:" + id,
        safeMessages
      );
    }

    async function restoreOfflineMessages() {
      if (!offlineStore?.get) return [];

      const cached = await offlineStore.get(
        "chat",
        "messages:" + id
      );

      return validMessages(cached);
    }

    function showMessageError(message) {
      host.innerHTML = `
        <div class="saino-empty-state">
          <p>${escapeHTML(message || t(
            "genericError",
            "Could not load messages.",
            "सन्देश लोड गर्न सकिएन।"
          ))}</p>

          <button
            class="saino-button-secondary"
            type="button"
            data-action="retry-messages"
          >
            ${escapeHTML(t(
              "retry",
              "Try again",
              "फेरि प्रयास गर्नुहोस्"
            ))}
          </button>
        </div>
      `;
    }

    const existingRows = host.querySelectorAll(
      ":scope > .saino-message-row"
    );

    let hasExistingMessages = existingRows.length > 0;

    let scrollState = hasExistingMessages
      ? {
          preserve: true,
          scrollTop: host.scrollTop,
          wasNearBottom:
            host.scrollHeight -
            host.scrollTop -
            host.clientHeight <= 80
        }
      : { preserve: false };

    /*
     * STEP 1:
     * Show previously saved messages immediately.
     */
    if (!hasExistingMessages) {
      const cachedMessages = await restoreOfflineMessages();

      if (!isCurrentRequest()) return;

      if (cachedMessages.length) {
        renderMessages(
          cachedMessages,
          id,
          { preserve: false }
        );

        hasExistingMessages = true;

        scrollState = {
          preserve: true,
          scrollTop: host.scrollTop,
          wasNearBottom: true
        };
      }
    }

    if (!isCurrentRequest()) return;

    /*
     * STEP 2:
     * If offline, keep the cached messages visible.
     * Do not attempt to fetch temporary media URLs.
     */
    if (global.navigator?.onLine === false) {
      if (!hasExistingMessages) {
        showMessageError(t(
          "genericError",
          "No saved messages are available offline.",
          "अफलाइन अवस्थामा सुरक्षित सन्देश उपलब्ध छैनन्।"
        ));
      }

      return;
    }

    /*
     * STEP 3:
     * Fetch fresh messages from Supabase.
     */
    if (!hasExistingMessages) {
      host.innerHTML = `
        <div class="saino-empty-state">
          <p>${escapeHTML(t(
            "loading",
            "Loading…",
            "लोड हुँदैछ…"
          ))}</p>
        </div>
      `;
    }

    try {
      const result = await service.getMessages(
        id,
        { limit: 50 }
      );

      if (!isCurrentRequest()) return;

      if (!result?.ok) {
        if (!hasExistingMessages) {
          showMessageError(result?.message || t(
            "genericError",
            "Could not load messages.",
            "सन्देश लोड गर्न सकिएन।"
          ));
        }

        return;
      }

      const messages = validMessages(result.data);

      /*
       * Save text and safe metadata before loading media URLs.
       * Temporary signed URLs are never saved in IndexedDB.
       */
      await saveOfflineMessages(messages);

      if (!isCurrentRequest()) return;

      /*
       * STEP 4:
       * Load media URLs only when online.
       */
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

      if (!isCurrentRequest()) return;

      /*
       * STEP 5:
       * Display fresh messages.
       */
      renderMessages(
        messages,
        id,
        scrollState
      );

      /*
       * Mark read only after a successful online fetch.
       */
      if (service.markRead) {
        service.markRead(id).catch(() => {});
      }

    } catch (error) {
      if (!isCurrentRequest()) return;

      /*
       * Keep cached messages if network request fails.
       */
      if (!hasExistingMessages) {
        showMessageError(error?.message || t(
          "genericError",
          "Could not load messages.",
          "सन्देश लोड गर्न सकिएन।"
        ));
      }

      console.warn(
        "Saino message history refresh:",
        error
      );
    }
  }

  /* AUTH FORM SUBMIT */

  async function handleSubmit(event) {
    const form = event.target.closest("[data-saino-auth-form]");
    if (!form) return;

    event.preventDefault();
    if (busy) return;

    const data = new FormData(form);

    const email = String(data.get("email") || "")
      .trim()
      .toLowerCase();

    const password = String(data.get("password") || "");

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
    setStatus(t("loading", "Please wait…", "कृपया पर्खनुहोस्…"));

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
    const form = event.target.closest("[data-saino-message-form]");
    if (!form) return;

    event.preventDefault();

    if (sending || !activeConversation?.id) return;

    const conversationId = String(activeConversation.id);
    const textarea = form.querySelector('[name="message"]');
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

    const button = form.querySelector('[type="submit"]');
    if (button) button.disabled = true;

    try {
      const result = await service.sendMessage(conversationId, text);

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          (
            isEnglish()
              ? "Message could not be sent."
              : "सन्देश पठाउन सकिएन।"
          )
        );
      }

      textarea.value = "";
      textarea.focus();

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

      if (button?.isConnected) button.disabled = false;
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
        menuToggle.setAttribute("aria-expanded", String(shouldOpen));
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
      const userId = String(profileButton.dataset.userId || "").trim();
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
      if (!view()) {
        throw new Error("Application View module did not load.");
      }

      const service = auth();

      if (!service) {
        throw new Error("Authentication module did not load.");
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

      if (savedUser && service.isAuthenticated?.()) {
        dashboardUnlocked = true;
        renderAuthenticated(savedUser);
      } else {
        dashboardUnlocked = false;
        renderAuth();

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

  global.addEventListener("saino:conversation-select", event => {
    const conversation = event.detail?.conversation;
    if (!conversation) return;

    activeConversation = conversation;

    const user = auth()?.getUser?.();

    if (user && dashboardUnlocked) {
      renderAuthenticated(user);
    } else {
      renderAuth();
    }
  });

  global.addEventListener("saino:chat-list-updated", event => {
    if (!activeConversation) return;

    const updated = (
      event.detail?.conversations || []
    ).find(item => item.id === activeConversation.id);

    if (updated) activeConversation = updated;
  });

  /* AUTH CHANGE */

  global.addEventListener("ksk:auth-change", event => {
    const service = auth();
    const user = event.detail?.user || service?.getUser?.();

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
    const user = event.detail?.user || service?.getUser?.();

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

  /* MESSAGE REALTIME */

  global.addEventListener("ksk:messages-cloud-change", event => {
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
    ) return;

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

    if (
      changedConversationId &&
      changedConversationId !== String(activeConversation.id)
    ) return;

    loadMessages(activeConversation.id);
  });

  /* LANGUAGE CHANGE */

  global.addEventListener("saino:language-change", () => {
    const user = auth()?.getUser?.();

    if (user && dashboardUnlocked) {
      renderAuthenticated(user);
    } else if (initialized) {
      renderAuth();
    }
  });

  /* START */

  function start() {
    if (language()?.subscribe && !languageUnsubscribe) {
      languageUnsubscribe = language().subscribe(() => {
        const user = auth()?.getUser?.();

        if (user && dashboardUnlocked) {
          renderAuthenticated(user);
        } else if (initialized) {
          renderAuth();
        }
      });
    }

    boot();
  }

  /* PUBLIC API */

  global.SainoApp = Object.freeze({
    initialize: start,

    render: () => {
      const user = auth()?.getUser?.();

      if (user && dashboardUnlocked) {
        renderAuthenticated(user);
      } else {
        renderAuth();
      }
    },

    showLogin: () => {
      global.SainoWelcome?.dismiss?.();

      const service = auth();
      const user = service?.getUser?.();

      if (user && service?.isAuthenticated?.()) {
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
