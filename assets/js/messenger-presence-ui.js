
/*
 * SAINO — MESSENGER PRESENCE UI
 * Online status, Last Seen and typing indicators.
 * Uses KSKSupabaseMessages presence, Last Seen and typing APIs.
 */
(function (global) {
  "use strict";

  if (global.SainoMessengerPresenceUI) return;

  let activeConversationId = "";
  let currentUserId = "";

  let conversationMemberIds = new Set();
  let activeIsGroup = false;

  let onlineUserIds = new Set();
  let typingUserIds = new Set();
  let lastSeenByUserId = new Map();

  const typingTimers = new Map();

  let stopTypingTimer = null;
  let lastTypingSentAt = 0;
  let localTypingActive = false;

  let activationSequence = 0;
  let lastSeenRequestSequence = 0;

  const messenger = () => global.KSKSupabaseMessages;

  const isEnglish = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const t = (en, ne) => isEnglish() ? en : ne;

  function getStatusElement() {
    return document.querySelector(
      ".saino-conversation .saino-contact-status"
    );
  }

  function setStatus(text, mode = "default") {
    const element = getStatusElement();
    if (!element) return;

    element.textContent = text;
    element.dataset.status = mode;
  }

  function formatLastSeen(value) {
    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    const now = new Date();

    const sameDay =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();

    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);

    const isYesterday =
      date.getFullYear() === yesterday.getFullYear() &&
      date.getMonth() === yesterday.getMonth() &&
      date.getDate() === yesterday.getDate();

    const locale = isEnglish() ? "en-IN" : "ne-NP";

    const time = new Intl.DateTimeFormat(locale, {
      hour: "numeric",
      minute: "2-digit"
    }).format(date);

    if (sameDay) {
      return t(
        `last seen today at ${time}`,
        `आज ${time} मा अन्तिम पटक सक्रिय`
      );
    }

    if (isYesterday) {
      return t(
        `last seen yesterday at ${time}`,
        `हिजो ${time} मा अन्तिम पटक सक्रिय`
      );
    }

    const dateText = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      year: date.getFullYear() === now.getFullYear()
        ? undefined
        : "numeric"
    }).format(date);

    return t(
      `last seen ${dateText} at ${time}`,
      `${dateText} ${time} मा अन्तिम पटक सक्रिय`
    );
  }

  function renderStatus() {
    if (!activeConversationId) return;

    if (typingUserIds.size > 0) {
      setStatus(
        typingUserIds.size > 1
          ? t("Several people are typing…", "केही साथीहरू लेख्दैछन्…")
          : t("typing…", "लेख्दैछन्…"),
        "typing"
      );
      return;
    }

    const count = onlineUserIds.size;

    if (count > 0) {
      setStatus(
        activeIsGroup && count > 1
          ? t(`${count} online`, `${count} जना अनलाइन`)
          : t("online", "अनलाइन"),
        "online"
      );
      return;
    }

    // Group chat मा व्यक्तिगत Last Seen नदेखाउने।
    if (!activeIsGroup && conversationMemberIds.size === 1) {
      const memberId = [...conversationMemberIds][0];
      const lastSeen = lastSeenByUserId.get(memberId);

      if (lastSeen) {
        const formatted = formatLastSeen(lastSeen);

        if (formatted) {
          setStatus(formatted, "last-seen");
          return;
        }
      }
    }

    setStatus(t("offline", "अफलाइन"), "offline");
  }

  function clearTypingTimers() {
    typingTimers.forEach(timer => global.clearTimeout(timer));
    typingTimers.clear();

    if (stopTypingTimer !== null) {
      global.clearTimeout(stopTypingTimer);
      stopTypingTimer = null;
    }
  }

  function clearPresenceState() {
    onlineUserIds.clear();
    typingUserIds.clear();
    lastSeenByUserId.clear();

    clearTypingTimers();

    localTypingActive = false;
    lastTypingSentAt = 0;
  }

  async function refreshLastSeen(sequence = activationSequence) {
    const service = messenger();

    if (
      activeIsGroup ||
      !activeConversationId ||
      conversationMemberIds.size !== 1 ||
      !service?.getLastSeen
    ) {
      return;
    }

    const memberIds = [...conversationMemberIds];
    const requestSequence = ++lastSeenRequestSequence;

    try {
      const response = await service.getLastSeen(memberIds);

      if (
        sequence !== activationSequence ||
        requestSequence !== lastSeenRequestSequence ||
        !response?.ok ||
        !Array.isArray(response.data)
      ) {
        return;
      }

      const next = new Map();

      response.data.forEach(row => {
        const id = String(row?.userId || "").trim();
        const timestamp = row?.lastSeenAt || null;

        if (id && memberIds.includes(id) && timestamp) {
          next.set(id, timestamp);
        }
      });

      lastSeenByUserId = next;
      renderStatus();

    } catch (error) {
      console.warn("Saino Last Seen:", error);
    }
  }

  function readPresenceUsers(state) {
    const ids = new Set();

    if (
      !state ||
      typeof state !== "object" ||
      conversationMemberIds.size === 0
    ) {
      return ids;
    }

    Object.values(state).forEach(entries => {
      const list = Array.isArray(entries) ? entries : [entries];

      list.forEach(entry => {
        const id = String(entry?.userId || "").trim();

        if (
          id &&
          id !== currentUserId &&
          conversationMemberIds.has(id)
        ) {
          ids.add(id);
        }
      });
    });

    return ids;
  }

  async function stopActivePresence(invalidate = true) {
    const service = messenger();
    const oldConversationId = activeConversationId;
    const wasTyping = localTypingActive;

    if (invalidate) {
      activationSequence++;
      lastSeenRequestSequence++;
    }

    const stopSequence = activationSequence;

    activeConversationId = "";

    clearPresenceState();
    conversationMemberIds.clear();
    activeIsGroup = false;

    if (wasTyping && service?.sendTyping && oldConversationId) {
      try {
        await service.sendTyping(oldConversationId, false);
      } catch (_) {}
    }

    // पुरानो cleanup ले नयाँ conversation को channel बन्द नगरोस्।
    if (stopSequence !== activationSequence) return;

    if (service?.stopPresence) {
      try {
        await service.stopPresence();
      } catch (error) {
        console.warn("Saino presence cleanup:", error);
      }
    }
  }

  async function activateConversation(conversation, user) {
    const id = String(conversation?.id || "").trim();
    const userId = String(user?.id || "").trim();

    const previousUserId = currentUserId;
    const sequence = ++activationSequence;

    currentUserId = userId;

    if (!id || !userId) {
      await stopActivePresence(false);
      return;
    }

    const changedConversation =
      id !== activeConversationId ||
      userId !== previousUserId;

    if (changedConversation) {
      await stopActivePresence(false);

      if (sequence !== activationSequence) return;

      activeConversationId = id;
    }

    conversationMemberIds = new Set(
      (
        Array.isArray(conversation?.members)
          ? conversation.members
          : []
      )
        .map(member => String(member?.id || "").trim())
        .filter(memberId =>
          memberId && memberId !== currentUserId
        )
    );

    activeIsGroup = conversation?.type === "group";

    if (changedConversation) {
      clearPresenceState();
    }

    renderStatus();

    // Last Seen अनुरोध RLS/privacy policy अनुसार मात्र data पाउँछ।
    refreshLastSeen(sequence);

    const service = messenger();

    if (!service?.startPresence) return;

    try {
      const ready = await service.startPresence(id);

      if (
        sequence !== activationSequence ||
        id !== activeConversationId
      ) {
        return;
      }

      if (!ready) {
        onlineUserIds.clear();
        renderStatus();
      }
    } catch (error) {
      if (
        sequence !== activationSequence ||
        id !== activeConversationId
      ) {
        return;
      }

      onlineUserIds.clear();
      renderStatus();

      console.warn("Saino presence activation:", error);
    }
  }

  function handlePresenceSync(event) {
    const detail = event.detail || {};

    if (detail.conversationId !== activeConversationId) return;

    const previousOnline = onlineUserIds;
    onlineUserIds = readPresenceUsers(detail.state);

    const wentOffline = [...previousOnline].some(
      id => !onlineUserIds.has(id)
    );

    renderStatus();

    if (wentOffline) {
      refreshLastSeen();
    }
  }

  function handleGlobalPresenceSync(event) {
    if (!activeConversationId || conversationMemberIds.size === 0) {
      return;
    }

    const previousOnline = onlineUserIds;
    onlineUserIds = readPresenceUsers(event.detail?.state);

    const wentOffline = [...previousOnline].some(
      id => !onlineUserIds.has(id)
    );

    renderStatus();

    if (wentOffline) {
      refreshLastSeen();
    }
  }

  function handleTypingChange(event) {
    const detail = event.detail || {};

    if (detail.conversationId !== activeConversationId) return;

    const userId = String(detail.userId || "").trim();

    if (
      !userId ||
      userId === currentUserId ||
      !conversationMemberIds.has(userId)
    ) {
      return;
    }

    if (detail.typing) {
      typingUserIds.add(userId);

      const oldTimer = typingTimers.get(userId);
      if (oldTimer !== undefined) {
        global.clearTimeout(oldTimer);
      }

      const timer = global.setTimeout(() => {
        typingUserIds.delete(userId);
        typingTimers.delete(userId);
        renderStatus();
      }, 4500);

      typingTimers.set(userId, timer);
    } else {
      typingUserIds.delete(userId);

      const timer = typingTimers.get(userId);
      if (timer !== undefined) {
        global.clearTimeout(timer);
      }

      typingTimers.delete(userId);
    }

    renderStatus();
  }

  async function sendTypingState(typing) {
    const service = messenger();
    const conversationId = activeConversationId;

    if (!conversationId || !service?.sendTyping) return false;

    try {
      return await service.sendTyping(
        conversationId,
        Boolean(typing)
      );
    } catch (_) {
      return false;
    }
  }

  function stopLocalTyping() {
    if (stopTypingTimer !== null) {
      global.clearTimeout(stopTypingTimer);
      stopTypingTimer = null;
    }

    if (!localTypingActive) return;

    localTypingActive = false;
    sendTypingState(false);
  }

  function handleComposerInput(event) {
    const target = event.target;
    if (!target?.closest) return;

    const field = target.closest(
      '[data-saino-message-form] textarea[name="message"]'
    );

    if (!field || !activeConversationId) return;

    const hasText = Boolean(String(field.value || "").trim());

    if (!hasText) {
      stopLocalTyping();
      return;
    }

    const now = Date.now();

    if (
      !localTypingActive ||
      now - lastTypingSentAt >= 1200
    ) {
      localTypingActive = true;
      lastTypingSentAt = now;
      sendTypingState(true);
    }

    if (stopTypingTimer !== null) {
      global.clearTimeout(stopTypingTimer);
    }

    stopTypingTimer = global.setTimeout(() => {
      stopTypingTimer = null;
      stopLocalTyping();
    }, 1800);
  }

  function handleComposerFocusOut(event) {
    const target = event.target;
    if (!target?.closest) return;

    const field = target.closest(
      '[data-saino-message-form] textarea[name="message"]'
    );

    if (field) stopLocalTyping();
  }

  function handleMessageChange(event) {
    const detail = event.detail || {};

    if (
      detail.action === "message-sent" &&
      detail.conversationId === activeConversationId
    ) {
      stopLocalTyping();
    }
  }

  function handleAppReady(event) {
    const detail = event.detail || {};

    activateConversation(
      detail.conversation || null,
      detail.user || null
    );
  }

  function handleAuthChange(event) {
    if (!event.detail?.user) {
      currentUserId = "";
      stopActivePresence();
    }
  }

  function handleCloudChange(event) {
    const detail = event.detail || {};

    switch (detail.action) {
      case "presence-sync":
        handlePresenceSync(event);
        break;

      case "global-presence-sync":
        handleGlobalPresenceSync(event);
        break;

      case "typing-change":
        handleTypingChange(event);
        break;
    }

    handleMessageChange(event);
  }

  function handleOffline() {
    clearPresenceState();
    renderStatus();
  }

  function handleOnline() {
    const service = messenger();
    const conversationId = activeConversationId;
    const sequence = activationSequence;

    if (!conversationId || !service?.startPresence) return;

    service.startPresence(conversationId).then(ready => {
      if (
        sequence !== activationSequence ||
        conversationId !== activeConversationId
      ) {
        return;
      }

      if (!ready) {
        onlineUserIds.clear();
        renderStatus();
      }

      refreshLastSeen(sequence);
    }).catch(error => {
      console.warn("Saino presence reconnect:", error);
    });
  }

  function start() {
    global.addEventListener("saino:app-ready", handleAppReady);

    global.addEventListener(
      "ksk:auth-change",
      handleAuthChange
    );

    global.addEventListener(
      "ksk:messages-cloud-change",
      handleCloudChange
    );

    global.addEventListener("offline", handleOffline);
    global.addEventListener("online", handleOnline);

    document.addEventListener("input", handleComposerInput);
    document.addEventListener("focusout", handleComposerFocusOut);
  }

  start();

  global.SainoMessengerPresenceUI = Object.freeze({
    refresh: renderStatus,
    refreshLastSeen,
    stop: stopActivePresence,
    getActiveConversationId: () => activeConversationId
  });

})(window);
