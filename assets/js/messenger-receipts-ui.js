
/*
 * SAINO — MESSAGE DELIVERY & READ RECEIPTS
 * Matches visible messages by ID, including paginated history.
 * Uses the existing message_receipts table and messenger APIs.
 */
(function (global) {
  "use strict";

  if (global.SainoMessageReceiptsUI) return;

  let activeConversation = null;
  let currentUserId = "";
  let observer = null;
  let scheduled = null;
  let requestToken = 0;

  const messenger = () => global.KSKSupabaseMessages;
  const auth = () => global.KSKSupabaseAuth;
  const isEnglish = () => global.KSKLanguage?.getLanguage?.() === "en";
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

    if (state === "read") return t("Read", "पढियो");
    if (state === "delivered") return t("Delivered", "पुग्यो");

    return t("Sent", "पठाइयो");
  }

  function getReceiptState(rows, messageId, recipients) {
    const relevant = rows.filter(
      row => String(row.message_id) === String(messageId)
    );

    const byUser = new Map(
      relevant.map(row => [String(row.user_id), row])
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
    let element = row.querySelector(".saino-message-status");

    if (!element) {
      const meta = row.querySelector(".saino-message-meta");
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

    const label = receiptLabel(state.state, state.total);

    const details =
      activeConversation?.type === "group" && state.total
        ? ` · ${state.read}/${state.total} ${t("read", "पढे")}, ${state.delivered}/${state.total} ${t("delivered", "पुगे")}`
        : "";

    element.title = label + details;
    element.setAttribute("aria-label", label + details);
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

    /*
     * Use the message IDs actually present in the DOM.
     * This works with older paginated messages too.
     */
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

    const ids = [...new Set(outgoing.map(item => item.id))];

    const { data, error } = await client
      .from("message_receipts")
      .select("message_id,user_id,delivered_at,read_at")
      .in("message_id", ids);

    if (
      token !== requestToken ||
      conversation.id !== activeConversation?.id
    ) {
      return;
    }

    if (error) {
      console.warn("Saino receipt load:", error.message);
      return;
    }

    const receipts = Array.isArray(data) ? data : [];

    const recipients = (
      Array.isArray(conversation.members)
        ? conversation.members
        : []
    )
      .map(member => String(member?.id || "").trim())
      .filter(id => id && id !== currentUserId);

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
    if (scheduled !== null) {
      global.clearTimeout(scheduled);
    }

    scheduled = global.setTimeout(() => {
      scheduled = null;

      syncReceipts().catch(error => {
        console.warn("Saino receipt UI:", error);
      });
    }, 180);
  }

  function observeMessages() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }

    const root = document.getElementById("saino-app");

    if (!root || typeof MutationObserver === "undefined") {
      return;
    }

    observer = new MutationObserver(records => {
      const changed = records.some(record => {
        if (
          record.target?.classList?.contains("saino-messages")
        ) {
          return true;
        }

        return [
          ...record.addedNodes,
          ...record.removedNodes
        ].some(node => {
          if (node.nodeType !== 1) return false;

          return (
            node.matches?.(
              ".saino-message-row, .saino-messages"
            ) ||
            Boolean(
              node.querySelector?.(".saino-message-row")
            )
          );
        });
      });

      if (changed) scheduleSync();
    });

    observer.observe(root, {
      childList: true,
      subtree: true
    });
  }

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

    if (typeof service?.markDelivered !== "function") {
      return;
    }

    const result = await service.markDelivered(row.id);

    if (!result?.ok) {
      console.warn(
        "Saino delivery receipt:",
        result.message
      );
    }
  }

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

      if (scheduled !== null) {
        global.clearTimeout(scheduled);
        scheduled = null;
      }

      if (observer) {
        observer.disconnect();
        observer = null;
      }

      return;
    }

    currentUserId = String(user.id);
    requestToken++;
    scheduleSync();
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
      event => {
        const detail = event.detail || {};
        const action = detail.action;

        if (action === "realtime-message") {
          handleRealtimeMessage(event).catch(error => {
            console.warn("Saino delivery receipt:", error);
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
      }
    );
  }

  start();

  global.SainoMessageReceiptsUI = Object.freeze({
    refresh: scheduleSync
  });

})(window);
