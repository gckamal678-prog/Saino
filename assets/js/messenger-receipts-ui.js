
/*
 * SAINO — MESSAGE DELIVERY & READ RECEIPTS
 *
 * Responsibilities:
 * - Mark incoming messages as delivered.
 * - Mark the active, visible conversation as read.
 * - Respect read_receipts_enabled through database enforcement.
 * - Load privacy-filtered receipts through the secure RPC.
 * - Support paginated messages and realtime updates.
 */
(function (global) {
  "use strict";

  if (global.SainoMessageReceiptsUI) return;

  let activeConversation = null;
  let currentUserId = "";

  let observer = null;
  let syncTimer = null;
  let readTimer = null;

  let requestToken = 0;
  let readInFlight = false;
  let lastReadAttemptAt = 0;

  const messenger = () => global.KSKSupabaseMessages;
  const auth = () => global.KSKSupabaseAuth;

  const isEnglish = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const t = (en, ne) => isEnglish() ? en : ne;

  function getHost() {
    const id = activeConversation?.id;

    if (!id) return null;

    return document.querySelector(
      `.saino-conversation .saino-messages[data-saino-messages="${CSS.escape(id)}"]`
    );
  }

  function receiptLabel(state, total) {
    if (activeConversation?.type === "group") {
      if (state === "read") {
        return t(
          `Read by all ${total} members`,
          `सबै ${total} जना सदस्यले पढे`
        );
      }

      if (state === "delivered") {
        return t(
          `Delivered to all ${total} members`,
          `सबै ${total} जना सदस्यसम्म पुग्यो`
        );
      }

      return t("Sent", "पठाइयो");
    }

    if (state === "read") {
      return t("Read", "पढियो");
    }

    if (state === "delivered") {
      return t("Delivered", "पुग्यो");
    }

    return t("Sent", "पठाइयो");
  }

  function getReceiptState(rows, messageId, recipients) {
    const relevant = rows.filter(
      row => String(row.message_id) === String(messageId)
    );

    const byUser = new Map(
      relevant.map(row => [
        String(row.user_id),
        row
      ])
    );

    if (!recipients.length) {
      return {
        state: "sent",
        delivered: 0,
        read: 0,
        total: 0
      };
    }

    let delivered = 0;
    let read = 0;

    recipients.forEach(userId => {
      const receipt = byUser.get(userId);

      if (receipt?.delivered_at || receipt?.read_at) {
        delivered++;
      }

      if (receipt?.read_at) {
        read++;
      }
    });

    if (read === recipients.length) {
      return {
        state: "read",
        delivered,
        read,
        total: recipients.length
      };
    }

    if (delivered === recipients.length) {
      return {
        state: "delivered",
        delivered,
        read,
        total: recipients.length
      };
    }

    return {
      state: "sent",
      delivered,
      read,
      total: recipients.length
    };
  }

  function applyStatus(row, messageId, state) {
    let element = row.querySelector(
      ".saino-message-status"
    );

    if (!element) {
      const meta = row.querySelector(
        ".saino-message-meta"
      );

      if (!meta) return;

      element = document.createElement("span");
      element.className = "saino-message-status";
      element.setAttribute("aria-live", "polite");

      meta.appendChild(element);
    }

    element.dataset.state = state.state;
    element.dataset.messageId = messageId;

    element.textContent =
      state.state === "sent" ? "✓" : "✓✓";

    const label = receiptLabel(
      state.state,
      state.total
    );

    const details =
      activeConversation?.type === "group" && state.total
        ? ` · ${state.read}/${state.total} ${t("read", "पढे")}, ${state.delivered}/${state.total} ${t("delivered", "पुगे")}`
        : "";

    element.title = label + details;

    element.setAttribute(
      "aria-label",
      label + details
    );
  }

  async function syncReceipts() {
    const conversation = activeConversation;
    const host = getHost();
    const service = messenger();

    if (
      !conversation?.id ||
      !host ||
      !service ||
      !auth()?.getClient
    ) {
      return;
    }

    const token = ++requestToken;

    const outgoingRows = Array.from(
      host.querySelectorAll(
        '.saino-message-row[data-message-from-me="true"][data-message-id]'
      )
    );

    const outgoing = outgoingRows
      .map(row => ({
        row,
        id: String(row.dataset.messageId || "")
      }))
      .filter(item => item.id);

    if (!outgoing.length) return;

    const client = auth().getClient?.();

    if (!client) return;

    const ids = [
      ...new Set(outgoing.map(item => item.id))
    ];

    /*
     * Do not query message_receipts directly.
     * The RPC masks read_at when the recipient has
     * disabled read receipts.
     */
    const { data, error } = await client.rpc(
      "get_message_receipts_for_messages",
      {
        p_message_ids: ids
      }
    );

    if (
      token !== requestToken ||
      conversation.id !== activeConversation?.id
    ) {
      return;
    }

    if (error) {
      console.warn(
        "Saino receipt load:",
        error.message
      );
      return;
    }

    const receipts = Array.isArray(data) ? data : [];

    const recipients = (
      Array.isArray(conversation.members)
        ? conversation.members
        : []
    )
      .map(member =>
        String(member?.id || "").trim()
      )
      .filter(id =>
        id && id !== currentUserId
      );

    outgoing.forEach(({ row, id }) => {
      if (!row.isConnected) return;

      const state = getReceiptState(
        receipts,
        id,
        recipients
      );

      applyStatus(row, id, state);
    });
  }

  function scheduleSync() {
    if (syncTimer !== null) {
      global.clearTimeout(syncTimer);
    }

    syncTimer = global.setTimeout(() => {
      syncTimer = null;

      syncReceipts().catch(error => {
        console.warn(
          "Saino receipt UI:",
          error
        );
      });
    }, 180);
  }

  /*
   * READ STATUS
   *
   * markRead() also updates conversation_members.last_read_at.
   * The database trigger prevents read_at from being written
   * when read_receipts_enabled is false.
   */

  async function markActiveConversationRead() {
    const conversation = activeConversation;
    const host = getHost();
    const service = messenger();

    if (
      !conversation?.id ||
      !host ||
      !service?.markRead ||
      !currentUserId
    ) {
      return false;
    }

    if (document.visibilityState !== "visible") {
      return false;
    }

    if (
      !host.querySelector(".saino-message-row")
    ) {
      return false;
    }

    if (readInFlight) return false;

    const now = Date.now();

    if (now - lastReadAttemptAt < 1000) {
      return false;
    }

    readInFlight = true;
    lastReadAttemptAt = now;

    try {
      const result = await service.markRead(
        conversation.id
      );

      if (!result?.ok) {
        console.warn(
          "Saino mark read:",
          result?.message
        );

        return false;
      }

      return true;
    } catch (error) {
      console.warn(
        "Saino mark read:",
        error
      );

      return false;
    } finally {
      readInFlight = false;
    }
  }

  function scheduleMarkRead() {
    if (readTimer !== null) {
      global.clearTimeout(readTimer);
    }

    readTimer = global.setTimeout(() => {
      readTimer = null;

      markActiveConversationRead().catch(error => {
        console.warn(
          "Saino read receipt:",
          error
        );
      });
    }, 500);
  }

  /*
   * MESSAGE OBSERVER
   */

  function observeMessages() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }

    const root = document.getElementById(
      "saino-app"
    );

    if (
      !root ||
      typeof MutationObserver === "undefined"
    ) {
      return;
    }

    observer = new MutationObserver(records => {
      let changed = false;

      for (const record of records) {
        if (
          record.target?.classList?.contains(
            "saino-messages"
          )
        ) {
          changed = true;
          break;
        }

        const nodes = [
          ...record.addedNodes,
          ...record.removedNodes
        ];

        const rowChanged = nodes.some(node => {
          if (node.nodeType !== 1) return false;

          return (
            node.matches?.(
              ".saino-message-row, .saino-messages"
            ) ||
            Boolean(
              node.querySelector?.(
                ".saino-message-row"
              )
            )
          );
        });

        if (rowChanged) {
          changed = true;
          break;
        }
      }

      if (changed) {
        scheduleSync();
        scheduleMarkRead();
      }
    });

    observer.observe(root, {
      childList: true,
      subtree: true
    });
  }

  /*
   * DELIVERY RECEIPT
   */

  async function handleRealtimeMessage(event) {
    const detail = event.detail || {};
    const row = detail.message;

    if (
      detail.action !== "realtime-message" ||
      detail.eventType !== "INSERT" ||
      !row?.id ||
      !row?.conversation_id ||
      !currentUserId ||
      row.sender_id === currentUserId
    ) {
      return;
    }

    const service = messenger();

    if (
      typeof service?.markDelivered !== "function"
    ) {
      return;
    }

    const result = await service.markDelivered(
      row.id
    );

    if (!result?.ok) {
      console.warn(
        "Saino delivery receipt:",
        result.message
      );
    }

    /*
     * If the message belongs to the currently open
     * conversation, mark the conversation read too.
     */
    if (
      activeConversation?.id === row.conversation_id
    ) {
      scheduleMarkRead();
    }
  }

  /*
   * CONVERSATION / AUTH EVENTS
   */

  function setConversation(conversation, user) {
    activeConversation = conversation || null;

    if (user?.id) {
      currentUserId = String(user.id);
    } else {
      currentUserId = String(
        auth()?.getUser?.()?.id || ""
      );
    }

    requestToken++;

    scheduleSync();
    scheduleMarkRead();
  }

  function onAppReady(event) {
    setConversation(
      event.detail?.conversation || null,
      event.detail?.user || null
    );

    observeMessages();
  }

  function onConversationSelect(event) {
    const conversation = event.detail?.conversation;

    if (!conversation) return;

    setConversation(conversation, null);
  }

  function onAuthChange(event) {
    const user = event.detail?.user || null;

    if (!user?.id) {
      activeConversation = null;
      currentUserId = "";

      requestToken++;
      lastReadAttemptAt = 0;

      if (syncTimer !== null) {
        global.clearTimeout(syncTimer);
        syncTimer = null;
      }

      if (readTimer !== null) {
        global.clearTimeout(readTimer);
        readTimer = null;
      }

      if (observer) {
        observer.disconnect();
        observer = null;
      }

      return;
    }

    currentUserId = String(user.id);

    requestToken++;
    lastReadAttemptAt = 0;

    scheduleSync();
    scheduleMarkRead();
  }

  function onCloudChange(event) {
    const detail = event.detail || {};
    const action = detail.action;

    if (action === "realtime-message") {
      handleRealtimeMessage(event).catch(error => {
        console.warn(
          "Saino delivery receipt:",
          error
        );
      });
    }

    if ([
      "message-sent",
      "message-edited",
      "message-deleted",
      "realtime-message",
      "realtime-receipt",
      "message-delivered",
      "conversation-read"
    ].includes(action)) {
      scheduleSync();
    }

    if (
      action === "realtime-message" &&
      detail.message?.conversation_id ===
        activeConversation?.id
    ) {
      scheduleMarkRead();
    }
  }

  function onVisibilityChange() {
    if (document.visibilityState === "visible") {
      scheduleSync();
      scheduleMarkRead();
    }
  }

  function start() {
    global.addEventListener(
      "saino:app-ready",
      onAppReady
    );

    global.addEventListener(
      "saino:conversation-select",
      onConversationSelect
    );

    global.addEventListener(
      "ksk:auth-change",
      onAuthChange
    );

    global.addEventListener(
      "ksk:messages-cloud-change",
      onCloudChange
    );

    document.addEventListener(
      "visibilitychange",
      onVisibilityChange
    );

    global.addEventListener(
      "focus",
      onVisibilityChange
    );
  }

  start();

  global.SainoMessageReceiptsUI = Object.freeze({
    refresh: scheduleSync,
    markRead: scheduleMarkRead
  });

})(window);
