
/* Saino Messenger - Reliable Message Selection and Actions */
(function (global) {
  "use strict";

  if (global.SainoMessengerActions) return;

  const api = () => global.KSKSupabaseMessages;
  const auth = () => global.KSKSupabaseAuth;

  const LONG_PRESS_MS = 520;
  const MOVE_CANCEL_PX = 12;

  let conversationId = "";
  let userId = "";
  let host = null;
  let toolbar = null;

  let selectedIds = new Set();
  let messageMap = new Map();

  let longPressTimer = null;
  let pointerStart = null;
  let suppressClick = false;
  let ignoreContextUntil = 0;

  let refreshTimer = null;
  let loadingMessages = false;
  let actionBusy = false;
  let rootObserver = null;

  const isEnglish = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const t = (en, ne) => isEnglish() ? en : ne;

  function notify(message) {
    global.alert(message);
  }

  function escapeSelector(value) {
    return global.CSS?.escape
      ? CSS.escape(String(value))
      : String(value).replace(/["\\]/g, "\\$&");
  }

  function currentHost() {
    if (conversationId) {
      const found = document.querySelector(
        `.saino-messages[data-saino-messages="${escapeSelector(conversationId)}"]`
      );

      if (found) return found;
    }

    const candidates = [
      ...document.querySelectorAll(
        "#saino-app .saino-messages[data-saino-messages]"
      )
    ];

    return candidates.length === 1 ? candidates[0] : null;
  }

  function rows() {
    return host
      ? [...host.querySelectorAll(".saino-message-row")]
      : [];
  }

  function rowId(row) {
    return row?.dataset.messageId ||
      row?.dataset.sainoMessageId ||
      "";
  }

  function selectedRows() {
    return rows().filter(row =>
      selectedIds.has(rowId(row))
    );
  }

  function getMessage(id) {
    return messageMap.get(id) || null;
  }

  function injectStyles() {
    if (document.getElementById("saino-message-actions-style")) {
      return;
    }

    const style = document.createElement("style");
    style.id = "saino-message-actions-style";

    style.textContent = `
      .saino-selection-toolbar {
        display: flex;
        align-items: center;
        gap: 8px;
        min-height: 48px;
        padding: 7px 12px;
        flex: 0 0 auto;
        background: var(--saino-surface, #ffffff);
        color: var(--saino-text, #172b27);
        border-bottom: 1px solid var(--saino-border, #ddd);
        z-index: 5;
      }

      .saino-selection-toolbar[hidden] {
        display: none !important;
      }

      .saino-selection-toolbar button {
        min-width: 36px;
        min-height: 36px;
        border: 0;
        border-radius: 8px;
        background: transparent;
        color: inherit;
        font-size: 19px;
        cursor: pointer;
      }

      .saino-selection-toolbar button:disabled {
        opacity: .35;
        cursor: not-allowed;
      }

      .saino-selection-count {
        min-width: 22px;
        font-weight: 700;
      }

      .saino-selection-spacer {
        flex: 1;
      }

      .saino-message-row.saino-message-selected .saino-message {
        outline: 2px solid var(--saino-primary, #16856b);
        outline-offset: 2px;
        filter: brightness(.94);
      }

      .saino-delete-dialog-backdrop {
        position: fixed;
        inset: 0;
        z-index: 99999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: rgba(0,0,0,.48);
      }

      .saino-delete-dialog {
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: min(100%, 360px);
        padding: 20px;
        border-radius: 14px;
        background: var(--saino-surface, #fff);
        color: var(--saino-text, #172b27);
        box-shadow: 0 12px 40px rgba(0,0,0,.2);
      }

      .saino-delete-dialog p {
        margin: 0;
        color: var(--saino-text-muted, #687873);
      }

      .saino-delete-dialog button {
        min-height: 42px;
        padding: 9px 12px;
        border: 1px solid var(--saino-border, #ddd);
        border-radius: 9px;
        background: transparent;
        color: inherit;
        text-align: left;
        cursor: pointer;
      }

      .saino-delete-dialog button.is-danger {
        color: #c62828;
      }

      .saino-delete-dialog button.is-cancel {
        text-align: center;
      }

      .saino-messages {
        touch-action: pan-y;
      }
    `;

    document.head.appendChild(style);
  }

  function ensureToolbar() {
    const panel = host?.closest(".saino-conversation");

    if (!panel) return null;

    if (
      toolbar?.isConnected &&
      toolbar.parentElement === panel
    ) {
      return toolbar;
    }

    toolbar?.remove();

    toolbar = document.createElement("div");
    toolbar.className = "saino-selection-toolbar";
    toolbar.hidden = true;
    toolbar.setAttribute("role", "toolbar");

    toolbar.innerHTML = `
      <button type="button"
        data-saino-select-action="cancel"
        aria-label="${t("Cancel selection", "छनोट हटाउनुहोस्")}">×</button>

      <span class="saino-selection-count">0</span>
      <span class="saino-selection-spacer"></span>

      <button type="button"
        data-saino-select-action="reply"
        title="${t("Reply", "जवाफ")}">↩</button>

      <button type="button"
        data-saino-select-action="copy"
        title="${t("Copy", "कपी")}">▢</button>

      <button type="button"
        data-saino-select-action="forward"
        title="${t("Forward", "फर्वार्ड")}">➦</button>

      <button type="button"
        data-saino-select-action="edit"
        title="${t("Edit", "सम्पादन")}">✎</button>

      <button type="button"
        data-saino-select-action="delete"
        title="${t("Delete", "हटाउनुहोस्")}">⌫</button>
    `;

    panel.insertBefore(toolbar, host);

    return toolbar;
  }

  function updateToolbar() {
    const bar = ensureToolbar();
    if (!bar) return;

    const selected = selectedRows();
    const count = selected.length;

    bar.hidden = count === 0;

    const countElement = bar.querySelector(
      ".saino-selection-count"
    );

    if (countElement) {
      countElement.textContent = String(count);
    }

    const first = count === 1
      ? getMessage(rowId(selected[0]))
      : null;

    const enabled = {
      reply: count === 1,
      copy:
        count === 1 &&
        first &&
        (first.type || "text") === "text",

      forward:
        count === 1 &&
        Boolean(first),

      edit:
        count === 1 &&
        Boolean(first?.fromMe) &&
        (first.type || "text") === "text" &&
        !first.deletedForEveryone,

      delete: count > 0
    };

    bar.querySelectorAll(
      "[data-saino-select-action]"
    ).forEach(button => {
      const action = button.dataset.sainoSelectAction;

      button.disabled =
        actionBusy ||
        (action in enabled && !enabled[action]);
    });

    rows().forEach(row => {
      row.classList.toggle(
        "saino-message-selected",
        selectedIds.has(rowId(row))
      );
    });
  }

  function clearSelection() {
    selectedIds.clear();

    rows().forEach(row => {
      row.classList.remove("saino-message-selected");
    });

    if (toolbar) toolbar.hidden = true;

    updateToolbar();
  }

  function toggleSelection(id) {
    if (!id) return;

    if (selectedIds.has(id)) {
      selectedIds.delete(id);
    } else {
      selectedIds.add(id);
    }

    updateToolbar();
  }

  function cancelLongPress() {
    if (longPressTimer !== null) {
      global.clearTimeout(longPressTimer);
      longPressTimer = null;
    }

    pointerStart = null;
  }

  function findRow(target) {
    if (!(target instanceof Element)) return null;

    const row = target.closest(".saino-message-row");

    return row && host?.contains(row) ? row : null;
  }

  function startLongPress(event) {
    if (!host || !event.isPrimary) return;

    const row = findRow(event.target);
    if (!row) return;

    if (
      event.target.closest(
        "button,a,input,textarea,video"
      )
    ) {
      return;
    }

    if (
      event.pointerType === "mouse" &&
      event.button !== 0
    ) {
      return;
    }

    cancelLongPress();

    const id = rowId(row);
    if (!id) return;

    pointerStart = {
      x: event.clientX,
      y: event.clientY,
      id
    };

    longPressTimer = global.setTimeout(() => {
      longPressTimer = null;

      if (!pointerStart?.id) return;

      const selectedId = pointerStart.id;

      pointerStart = null;
      suppressClick = true;
      ignoreContextUntil = Date.now() + 1000;

      toggleSelection(selectedId);
    }, LONG_PRESS_MS);
  }

  function moveLongPress(event) {
    if (!pointerStart) return;

    const dx = event.clientX - pointerStart.x;
    const dy = event.clientY - pointerStart.y;

    if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) {
      cancelLongPress();
    }
  }

  function handleContextMenu(event) {
    const row = findRow(event.target);
    if (!row) return;

    event.preventDefault();

    if (Date.now() < ignoreContextUntil) return;

    cancelLongPress();
    toggleSelection(rowId(row));
  }

  function handleRowClick(event) {
    const row = findRow(event.target);
    if (!row) return;

    if (suppressClick) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (
      selectedIds.size &&
      !event.target.closest("button,a,video")
    ) {
      event.preventDefault();
      event.stopPropagation();
      toggleSelection(rowId(row));
    }
  }

  async function refreshMessageMap() {
    const current = currentHost();

    if (
      !current ||
      loadingMessages ||
      !api()?.getMessages
    ) {
      return;
    }

    host = current;

    if (!conversationId) {
      conversationId = current.dataset.sainoMessages || "";
    }

    if (!conversationId) return;

    loadingMessages = true;

    const requestedConversation = conversationId;

    try {
      const result = await api().getMessages(
        requestedConversation,
        { limit: 50 }
      );

      if (
        !result?.ok ||
        !Array.isArray(result.data) ||
        requestedConversation !== conversationId ||
        host !== currentHost()
      ) {
        return;
      }

      messageMap = new Map(
        result.data.map(message => [
          String(message.id),
          message
        ])
      );

      const currentRows = rows();

      if (currentRows.length === result.data.length) {
        currentRows.forEach((row, index) => {
          const message = result.data[index];

          if (!message?.id) return;

          row.dataset.messageId = message.id;
          row.dataset.sainoMessageId = message.id;
          row.dataset.messageFromMe =
            String(Boolean(message.fromMe));
          row.dataset.messageType =
            message.type || "text";
        });
      }

      selectedIds = new Set(
        [...selectedIds].filter(id =>
          currentRows.some(row => rowId(row) === id)
        )
      );

      updateToolbar();

    } catch (error) {
      console.warn("Saino message actions:", error);
    } finally {
      loadingMessages = false;
    }
  }

  function scheduleRefresh() {
    if (refreshTimer !== null) {
      global.clearTimeout(refreshTimer);
    }

    refreshTimer = global.setTimeout(() => {
      refreshTimer = null;
      refreshMessageMap();
    }, 220);
  }

  async function copySelected() {
    const selected = selectedRows();
    if (selected.length !== 1) return;

    const id = rowId(selected[0]);
    const message = getMessage(id);

    if (!message || (message.type || "text") !== "text") {
      return;
    }

    if (!api()?.copyMessage) {
      throw new Error(t("Copy is unavailable.", "कपी सुविधा उपलब्ध छैन।"));
    }

    const result = await api().copyMessage(id);

    if (!result?.ok) {
      throw new Error(result?.message || t(
        "Could not copy message.",
        "सन्देश कपी गर्न सकिएन।"
      ));
    }

    notify(t("Copied", "कपी भयो"));
    clearSelection();
  }

  async function editSelected() {
    const selected = selectedRows();
    if (selected.length !== 1) return;

    const id = rowId(selected[0]);
    const message = getMessage(id);

    if (
      !message?.fromMe ||
      (message.type || "text") !== "text"
    ) {
      return;
    }

    const input = global.prompt(
      t("Edit message", "सन्देश सम्पादन गर्नुहोस्"),
      message.text || ""
    );

    if (input === null) return;

    const content = input.trim();

    if (!content) {
      notify(t(
        "Message cannot be empty.",
        "खाली सन्देश राख्न मिल्दैन।"
      ));
      return;
    }

    if (content === String(message.text || "").trim()) {
      clearSelection();
      return;
    }

    const result = await api().editMessage(id, content);

    if (!result?.ok) {
      throw new Error(result?.message || t(
        "Could not edit message.",
        "सम्पादन गर्न सकिएन।"
      ));
    }

    clearSelection();
    await global.SainoApp?.refreshMessages?.();
  }

  async function forwardSelected() {
    const selected = selectedRows();
    if (selected.length !== 1) return;

    const apiRef = api();

    const result = await apiRef.getConversations();

    if (!result?.ok || !Array.isArray(result.data)) {
      throw new Error(result?.message || t(
        "Could not load chats.",
        "च्याट सूची लोड गर्न सकिएन।"
      ));
    }

    const targets = result.data.filter(
      item => item.id !== conversationId
    );

    if (!targets.length) {
      notify(t(
        "No other chat is available.",
        "अर्को च्याट उपलब्ध छैन।"
      ));
      return;
    }

    const labels = targets.map((item, index) =>
      `${index + 1}. ${item.title || item.name || "Chat"}`
    ).join("\n");

    const answer = global.prompt(
      t("Forward to which chat?\n\n", "कुन च्याटमा फर्वार्ड गर्ने?\n\n") +
      labels +
      t("\n\nEnter number:", "\n\nनम्बर लेख्नुहोस्:")
    );

    if (answer === null) return;

    const index = Number(answer) - 1;

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= targets.length
    ) {
      notify(t("Invalid chat number.", "च्याट नम्बर मिलेन।"));
      return;
    }

    const forwarded = await apiRef.forwardMessage(
      rowId(selected[0]),
      targets[index].id
    );

    if (!forwarded?.ok) {
      throw new Error(forwarded?.message || t(
        "Could not forward message.",
        "फर्वार्ड गर्न सकिएन।"
      ));
    }

    clearSelection();
    notify(t("Message forwarded.", "सन्देश फर्वार्ड भयो।"));
  }

  function replySelected() {
    const selected = selectedRows();
    if (selected.length !== 1) return;

    const button = selected[0].querySelector(
      ".saino-message-reply-button"
    );

    if (!button) {
      notify(t(
        "Reply is unavailable for this message.",
        "यो सन्देशमा Reply उपलब्ध छैन।"
      ));
      return;
    }

    clearSelection();
    button.click();
  }

  function showDeleteChoices() {
    const selected = selectedRows();
    if (!selected.length) return;

    const first = selected.length === 1
      ? getMessage(rowId(selected[0]))
      : null;

    const canDeleteEveryone =
      selected.length === 1 &&
      Boolean(first?.fromMe);

    const overlay = document.createElement("div");
    overlay.className = "saino-delete-dialog-backdrop";

    overlay.innerHTML = `
      <div class="saino-delete-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="saino-delete-title">

        <strong id="saino-delete-title">
          ${t("Delete message", "सन्देश हटाउनुहोस्")}
        </strong>

        <p>${t(
          "Choose who this message should be deleted for.",
          "यो सन्देश कसका लागि हटाउने छान्नुहोस्।"
        )}</p>

        <button type="button" data-delete-choice="me">
          ${t("Delete for me", "मेरो लागि हटाउनुहोस्")}
        </button>

        ${canDeleteEveryone ? `
          <button type="button"
            class="is-danger"
            data-delete-choice="everyone">
            ${t("Delete for everyone", "सबैका लागि हटाउनुहोस्")}
          </button>
        ` : ""}

        <button type="button"
          class="is-cancel"
          data-delete-choice="cancel">
          ${t("Cancel", "रद्द गर्नुहोस्")}
        </button>
      </div>
    `;

    overlay.addEventListener("click", async event => {
      const target = event.target;

      if (
        target === overlay ||
        (target instanceof Element &&
          target.closest('[data-delete-choice="cancel"]'))
      ) {
        overlay.remove();
        return;
      }

      if (!(target instanceof Element)) return;

      const choice = target.closest(
        "[data-delete-choice]"
      )?.dataset.deleteChoice;

      if (!choice || choice === "cancel") return;

      overlay.remove();
      await deleteSelected(choice);
    });

    document.body.appendChild(overlay);
  }

  async function deleteSelected(choice) {
    const selected = selectedRows();

    if (!selected.length || actionBusy) return;

    actionBusy = true;
    updateToolbar();

    try {
      if (choice === "everyone") {
        if (selected.length !== 1) {
          throw new Error(t(
            "Delete for everyone is available for one message at a time.",
            "सबैका लागि एकपटकमा एउटा सन्देश मात्र हटाउन मिल्छ।"
          ));
        }

        const result = await api().deleteMessage(
          rowId(selected[0]),
          true
        );

        if (!result?.ok) {
          throw new Error(result?.message || t(
            "Could not delete message.",
            "सन्देश हटाउन सकिएन।"
          ));
        }

      } else {
        const client = auth()?.getClient?.();

        if (!client || !userId) {
          throw new Error(t(
            "Login information is unavailable.",
            "लगइन जानकारी उपलब्ध छैन।"
          ));
        }

        const records = selected.map(row => ({
          message_id: rowId(row),
          user_id: userId
        }));

        const { error } = await client
          .from("message_user_deletions")
          .upsert(records, {
            onConflict: "user_id,message_id"
          });

        if (error) throw error;
      }

      clearSelection();
      await global.SainoApp?.refreshMessages?.();

    } catch (error) {
      notify(error?.message || t(
        "Could not delete message.",
        "सन्देश हटाउन सकिएन।"
      ));

    } finally {
      actionBusy = false;
      updateToolbar();
    }
  }

  async function handleToolbarAction(action) {
    if (action === "cancel") {
      clearSelection();
      return;
    }

    if (actionBusy) return;

    try {
      if (action === "reply") {
        replySelected();
      } else if (action === "copy") {
        await copySelected();
      } else if (action === "forward") {
        await forwardSelected();
      } else if (action === "edit") {
        await editSelected();
      } else if (action === "delete") {
        showDeleteChoices();
      }
    } catch (error) {
      notify(error?.message || t(
        "Action failed.",
        "कार्य पूरा हुन सकेन।"
      ));
    }
  }

  function handleDocumentClick(event) {
    if (!(event.target instanceof Element)) return;

    const actionButton = event.target.closest(
      "[data-saino-select-action]"
    );

    if (actionButton && toolbar?.contains(actionButton)) {
      event.preventDefault();
      event.stopPropagation();

      handleToolbarAction(
        actionButton.dataset.sainoSelectAction
      );
      return;
    }

    if (handleRowClick(event)) return;

    if (
      selectedIds.size &&
      !event.target.closest(".saino-selection-toolbar")
    ) {
      clearSelection();
    }
  }

  function syncConversation(detail = {}) {
    if (detail.conversation?.id) {
      conversationId = String(detail.conversation.id);
    }

    userId =
      detail.user?.id ||
      auth()?.getUser?.()?.id ||
      userId;

    syncHost();
  }

  function syncHost() {
    const nextHost = currentHost();

    if (!nextHost) return;

    if (!conversationId) {
      conversationId = nextHost.dataset.sainoMessages || "";
    }

    if (nextHost !== host) {
      cancelLongPress();

      selectedIds.clear();
      messageMap.clear();

      toolbar?.remove();
      toolbar = null;

      host = nextHost;
    }

    injectStyles();
    ensureToolbar();
    scheduleRefresh();
  }

  function observeApp() {
    const root = document.getElementById("saino-app");

    if (!root) return;

    if (rootObserver) {
      rootObserver.disconnect();
    }

    rootObserver = new MutationObserver(() => {
      const nextHost = currentHost();

      if (nextHost && nextHost !== host) {
        syncHost();
        return;
      }

      if (nextHost && !toolbar?.isConnected) {
        ensureToolbar();
      }

      if (nextHost) {
        const rowsChanged = rows().some(row =>
          !row.dataset.messageId &&
          !row.dataset.sainoMessageId
        );

        if (rowsChanged) scheduleRefresh();
      }
    });

    rootObserver.observe(root, {
      childList: true,
      subtree: true
    });

    // app-ready घटना पहिले नै छुटेको भए DOM बाट च्याट पत्ता लगाउने।
    syncHost();
  }

  document.addEventListener(
    "pointerdown",
    startLongPress,
    true
  );

  document.addEventListener(
    "pointermove",
    moveLongPress,
    { capture: true, passive: true }
  );

  document.addEventListener(
    "pointerup",
    cancelLongPress,
    true
  );

  document.addEventListener(
    "pointercancel",
    cancelLongPress,
    true
  );

  document.addEventListener(
    "contextmenu",
    handleContextMenu,
    true
  );

  document.addEventListener(
    "click",
    handleDocumentClick,
    true
  );

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && selectedIds.size) {
      clearSelection();
    }
  });

  global.addEventListener(
    "saino:app-ready",
    event => syncConversation(event.detail || {})
  );

  global.addEventListener(
    "saino:conversation-select",
    event => syncConversation(event.detail || {})
  );

  global.addEventListener(
    "ksk:messages-cloud-change",
    event => {
      if ([
        "message-sent",
        "message-edited",
        "message-deleted",
        "realtime-message"
      ].includes(event.detail?.action)) {
        scheduleRefresh();
      }
    }
  );

  function start() {
    injectStyles();
    observeApp();
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      start,
      { once: true }
    );
  } else {
    start();
  }

  global.SainoMessengerActions = Object.freeze({
    refresh: () => {
      syncHost();
      scheduleRefresh();
    },
    clearSelection
  });

})(window);
