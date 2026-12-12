
/* SAINO — Message Selection & Actions */
(function (global) {
  "use strict";

  if (global.SainoMessengerActions) return;

  const service = () => global.KSKSupabaseMessages;
  const replyUI = () => global.SainoMessageReplyUI;

  const LONG_PRESS = 520;
  const MOVE_LIMIT = 12;

  let host = null;
  let toolbar = null;
  let conversationId = "";
  let selected = new Set();
  let messages = new Map();

  let timer = null;
  let pointer = null;
  let suppressClick = false;
  let busy = false;
  let observer = null;
  let refreshTimer = null;
  let refreshVersion = 0;

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const t = (en, ne) => english() ? en : ne;

  function notify(message) {
    if (typeof global.SainoDialog?.alert === "function") {
      void global.SainoDialog.alert(String(message ?? ""));
      return;
    }

    console.warn("Saino dialog unavailable:", message);
  }

  function getHost() {
    if (conversationId) {
      const found = document.querySelector(
        `.saino-messages[data-saino-messages="${CSS.escape(conversationId)}"]`
      );
      if (found) return found;
    }

    const all = document.querySelectorAll(
      "#saino-app .saino-messages[data-saino-messages]"
    );

    return all.length === 1 ? all[0] : null;
  }

  function getRows() {
    return host
      ? [...host.querySelectorAll(":scope > .saino-message-row")]
      : [];
  }

  function getId(row) {
    return row?.dataset.messageId ||
      row?.dataset.sainoMessageId ||
      "";
  }

  function selectedRows() {
    return getRows().filter(row => selected.has(getId(row)));
  }

  function injectStyles() {
    if (document.getElementById("saino-actions-style")) return;

    const style = document.createElement("style");
    style.id = "saino-actions-style";

    style.textContent = `
      .saino-selection-toolbar {
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:var(--saino-space-1);
        min-height:54px;
        padding:var(--saino-space-2) var(--saino-space-3);
        background:var(--saino-surface);
        color:var(--saino-text);
        border-bottom:1px solid var(--saino-border);
        flex:0 0 auto;
        z-index:20;
      }

      .saino-selection-toolbar[hidden] {
        display:none!important;
      }

      .saino-selection-toolbar button {
        display:flex;
        align-items:center;
        justify-content:center;
        width:42px;
        height:42px;
        flex:0 0 42px;
        border:0;
        border-radius:var(--saino-radius-full);
        background:transparent;
        color:inherit;
        font-size:23px;
        cursor:pointer;
        transition:background var(--saino-transition);
      }

      .saino-selection-toolbar button:active {
        background:var(--saino-surface-muted);
      }

      .saino-selection-toolbar button:disabled {
        opacity:.35;
        cursor:not-allowed;
      }

      .saino-selection-count {
        min-width:20px;
        font-size:17px;
        font-weight:700;
        text-align:center;
      }

      .saino-message-row.saino-message-selected .saino-message {
        outline:2px solid var(--saino-primary);
        outline-offset:2px;
        border-radius:var(--saino-radius-md);
      }

      .saino-actions-more {
        position:relative;
      }

      .saino-actions-menu {
        position:absolute;
        top:48px;
        right:0;
        z-index:1000;
        min-width:180px;
        padding:var(--saino-space-2);
        border-radius:var(--saino-radius-md);
        background:var(--saino-surface);
        color:var(--saino-text);
        box-shadow:var(--saino-shadow-lg);
      }

      .saino-actions-menu[hidden] {
        display:none!important;
      }

      .saino-actions-menu button {
        width:100%;
        height:42px;
        justify-content:flex-start;
        border-radius:var(--saino-radius-sm);
        font-size:14px;
      }

      .saino-delete-backdrop {
        position:fixed;
        inset:0;
        z-index:99999;
        display:flex;
        align-items:center;
        justify-content:center;
        padding:var(--saino-space-5);
        background:rgba(0,0,0,.48);
      }

      .saino-delete-dialog {
        width:min(100%,340px);
        padding:var(--saino-space-4);
        display:flex;
        flex-direction:column;
        gap:var(--saino-space-2);
        border-radius:var(--saino-radius-lg);
        background:var(--saino-surface);
        color:var(--saino-text);
        box-shadow:var(--saino-shadow-lg);
      }

      .saino-delete-dialog p {
        margin:0 0 5px;
        color:var(--saino-text-muted);
        font-size:13px;
        line-height:1.6;
      }

      .saino-delete-dialog button {
        min-height:44px;
        padding:var(--saino-space-2) var(--saino-space-3);
        border:1px solid var(--saino-border);
        border-radius:var(--saino-radius-sm);
        background:var(--saino-surface-muted);
        color:var(--saino-text);
        text-align:left;
        font-size:14px;
      }

      .saino-delete-dialog button:active {
        background:var(--saino-primary-soft);
      }

      .saino-delete-dialog .danger {
        color:var(--saino-danger);
      }

      .saino-delete-dialog .cancel {
        justify-content:center;
        text-align:center;
      }
    `;

    document.head.appendChild(style);
  }

  function buildToolbar() {
    const panel = host?.closest(".saino-conversation");
    if (!panel) return null;

    if (toolbar?.isConnected && toolbar.parentElement === panel) {
      return toolbar;
    }

    toolbar?.remove();

    toolbar = document.createElement("div");
    toolbar.className = "saino-selection-toolbar";
    toolbar.hidden = true;

    toolbar.innerHTML = `
      <button type="button"
        data-action="cancel"
        title="${t("Back", "पछाडि")}">←</button>

      <span class="saino-selection-count">0</span>

      <button type="button"
        data-action="reply"
        title="${t("Reply", "जवाफ")}">↩</button>

      <button type="button"
        data-action="delete"
        title="${t("Delete", "हटाउनुहोस्")}">▤</button>

      <button type="button"
        data-action="forward"
        title="${t("Forward", "फर्वार्ड")}">➦</button>

      <div class="saino-actions-more">
        <button type="button"
          data-action="more"
          title="${t("More", "थप")}">⋮</button>

        <div class="saino-actions-menu" hidden>
          <button type="button" data-action="copy">
            ${t("Copy", "कपी")}
          </button>
          <button type="button" data-action="edit">
            ${t("Edit", "सम्पादन")}
          </button>
        </div>
      </div>
    `;

    panel.insertBefore(toolbar, host);
    return toolbar;
  }

  function updateToolbar() {
    const bar = buildToolbar();
    if (!bar) return;

    const rows = selectedRows();
    const count = rows.length;

    bar.hidden = count === 0;

    const counter = bar.querySelector(".saino-selection-count");
    if (counter) counter.textContent = String(count);

    const first = count === 1
      ? messages.get(getId(rows[0]))
      : null;

    const permissions = {
      reply: count === 1 && Boolean(first),
      forward: count === 1 && Boolean(first),
      copy: count === 1 &&
        Boolean(first) &&
        (first.type || "text") === "text",
      edit: count === 1 &&
        Boolean(first?.fromMe) &&
        (first.type || "text") === "text",
      delete: count > 0
    };

    bar.querySelectorAll("[data-action]").forEach(button => {
      const action = button.dataset.action;

      if (action in permissions) {
        button.disabled = busy || !permissions[action];
      } else {
        button.disabled = busy;
      }
    });

    getRows().forEach(row => {
      row.classList.toggle(
        "saino-message-selected",
        selected.has(getId(row))
      );
    });
  }

  function clearSelection() {
    selected.clear();

    getRows().forEach(row => {
      row.classList.remove("saino-message-selected");
    });

    toolbar?.querySelector(".saino-actions-menu")
      ?.setAttribute("hidden", "");

    updateToolbar();
  }

  function toggleSelection(id) {
    if (!id) return;

    if (selected.has(id)) selected.delete(id);
    else selected.add(id);

    updateToolbar();
  }

  function cancelTimer() {
    if (timer !== null) {
      global.clearTimeout(timer);
      timer = null;
    }
    pointer = null;
  }

  function findRow(target) {
    if (!(target instanceof Element)) return null;

    const row = target.closest(".saino-message-row");
    return row && host?.contains(row) ? row : null;
  }

  function syncHost() {
    const next = getHost();
    if (!next) return;

    const nextId = next.dataset.sainoMessages || "";

    if (next !== host) {
      cancelTimer();
      refreshVersion++;

      if (refreshTimer !== null) {
        global.clearTimeout(refreshTimer);
        refreshTimer = null;
      }

      selected.clear();
      messages.clear();
      toolbar?.remove();
      toolbar = null;
      host = next;
      conversationId = nextId;

      injectStyles();
      buildToolbar();
      scheduleRefresh();
      return;
    }

    conversationId = nextId || conversationId;

    injectStyles();

    if (!toolbar?.isConnected) {
      buildToolbar();
    }
  }

  function startPress(event) {
    syncHost();

    if (!host || !event.isPrimary) return;

    const row = findRow(event.target);
    if (!row) return;

    if (event.target.closest(
      "button,a,input,textarea,video,audio,select"
    )) return;

    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    cancelTimer();

    const id = getId(row);
    if (!id) return;

    pointer = {
      id,
      x: event.clientX,
      y: event.clientY,
      pointerId: event.pointerId
    };

    timer = global.setTimeout(() => {
      timer = null;
      if (!pointer) return;

      const selectedId = pointer.id;
      pointer = null;

      suppressClick = true;
      toggleSelection(selectedId);
    }, LONG_PRESS);
  }

  function movePress(event) {
    if (!pointer || event.pointerId !== pointer.pointerId) return;

    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;

    if (Math.hypot(dx, dy) > MOVE_LIMIT) {
      cancelTimer();
    }
  }

  function onContextMenu(event) {
    const row = findRow(event.target);
    if (!row) return;

    event.preventDefault();
    cancelTimer();
    toggleSelection(getId(row));
  }

  async function refreshMessages() {
    const current = getHost();
    if (!current || !conversationId || !service()?.getMessages) return;

    host = current;

    const requestedId = conversationId;
    const version = ++refreshVersion;

    try {
      const result = await service().getMessages(
        requestedId,
        { limit: 50 }
      );

      if (
        version !== refreshVersion ||
        !result?.ok ||
        !Array.isArray(result.data) ||
        requestedId !== conversationId ||
        current !== getHost()
      ) return;

      messages = new Map(
        result.data.map(message => [
          String(message.id),
          message
        ])
      );

      const rows = getRows();

      if (rows.length === result.data.length) {
        rows.forEach((row, index) => {
          const message = result.data[index];
          if (!message?.id) return;

          row.dataset.messageId = message.id;
          row.dataset.sainoMessageId = message.id;
          row.dataset.messageFromMe = String(Boolean(message.fromMe));
          row.dataset.messageType = message.type || "text";
        });
      }

      selected = new Set(
        [...selected].filter(id =>
          rows.some(row => getId(row) === id)
        )
      );

      updateToolbar();

    } catch (error) {
      console.warn("Saino actions refresh:", error);
    }
  }

  function scheduleRefresh() {
    if (refreshTimer !== null) {
      global.clearTimeout(refreshTimer);
    }

    refreshTimer = global.setTimeout(() => {
      refreshTimer = null;
      refreshMessages();
    }, 200);
  }

  async function runReply() {
    const row = selectedRows()[0];
    if (!row) return;

    const message = messages.get(getId(row));
    if (!message) return;

    if (typeof replyUI()?.replyTo !== "function") {
      notify(t(
        "Reply service is unavailable.",
        "Reply सुविधा उपलब्ध छैन।"
      ));
      return;
    }

    clearSelection();
    replyUI().replyTo(message);
  }

  async function runCopy() {
    const row = selectedRows()[0];
    if (!row) return;

    const result = await service().copyMessage(getId(row));

    if (!result?.ok) {
      throw new Error(result?.message || t(
        "Could not copy message.",
        "सन्देश कपी गर्न सकिएन।"
      ));
    }

    clearSelection();
    notify(t("Copied.", "कपी भयो।"));
  }

  async function runEdit() {
    const row = selectedRows()[0];
    if (!row) return;

    const id = getId(row);
    const message = messages.get(id);

    if (!message?.fromMe || (message.type || "text") !== "text") {
      return;
    }

    const value = await global.SainoDialog.prompt(
      t("Edit message", "सन्देश सम्पादन गर्नुहोस्"),
      {
        defaultValue: message.text || "",
        placeholder: t("Enter message", "सन्देश लेख्नुहोस्"),
        confirmText: t("Save", "सुरक्षित गर्नुहोस्"),
        cancelText: t("Cancel", "रद्द गर्नुहोस्")
      }
    );

    if (value === null) return;

    const content = value.trim();
    if (!content) {
      notify(t("Message cannot be empty.", "सन्देश खाली हुन मिल्दैन।"));
      return;
    }

    const result = await service().editMessage(id, content);

    if (!result?.ok) {
      throw new Error(result?.message || t(
        "Could not edit message.",
        "सन्देश सम्पादन गर्न सकिएन।"
      ));
    }

    clearSelection();
    await global.SainoApp?.refreshMessages?.();
  }

  async function runForward() {
    const row = selectedRows()[0];
    if (!row) return;

    const result = await service().getConversations();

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
      notify(t("No other chat available.", "अर्को च्याट उपलब्ध छैन।"));
      return;
    }

    const choices = targets.map((item, index) =>
      `${index + 1}. ${item.title || item.name || "Chat"}`
    ).join("\n");

    const answer = await global.SainoDialog.prompt(
      t("Forward to which chat?\n", "कुन च्याटमा पठाउने?\n") +
      choices +
      t("\nEnter number:", "\nनम्बर लेख्नुहोस्:"),
      {
        placeholder: t("Enter chat number", "च्याटको नम्बर लेख्नुहोस्"),
        confirmText: t("Forward", "फर्वार्ड गर्नुहोस्"),
        cancelText: t("Cancel", "रद्द गर्नुहोस्")
      }
    );

    if (answer === null) return;

    const index = Number(answer) - 1;

    if (!Number.isInteger(index) || index < 0 || index >= targets.length) {
      notify(t("Invalid selection.", "गलत नम्बर।"));
      return;
    }

    const sent = await service().forwardMessage(
      getId(row),
      targets[index].id
    );

    if (!sent?.ok) {
      throw new Error(sent?.message || t(
        "Could not forward message.",
        "सन्देश फर्वार्ड गर्न सकिएन।"
      ));
    }

    clearSelection();
    notify(t("Message forwarded.", "सन्देश फर्वार्ड भयो।"));
  }

  function showDeleteDialog() {
    const rows = selectedRows();
    if (!rows.length) return;

    const first = rows.length === 1
      ? messages.get(getId(rows[0]))
      : null;

    const canDeleteEveryone =
      rows.length === 1 && Boolean(first?.fromMe);

    const backdrop = document.createElement("div");
    backdrop.className = "saino-delete-backdrop";

    backdrop.innerHTML = `
      <div class="saino-delete-dialog" role="dialog"
        aria-modal="true">

        <strong>${t("Delete message", "सन्देश हटाउनुहोस्")}</strong>

        <p>${t(
          "Choose where to delete this message.",
          "सन्देश कहाँबाट हटाउने छान्नुहोस्।"
        )}</p>

        <button type="button" data-delete="me">
          ${t("Delete for me", "मेरो लागि हटाउनुहोस्")}
        </button>

        ${canDeleteEveryone ? `
          <button type="button" class="danger" data-delete="everyone">
            ${t("Delete for everyone", "सबैका लागि हटाउनुहोस्")}
          </button>
        ` : ""}

        <button type="button" class="cancel" data-delete="cancel">
          ${t("Cancel", "रद्द गर्नुहोस्")}
        </button>
      </div>
    `;

    backdrop.addEventListener("click", async event => {
      if (event.target === backdrop) {
        backdrop.remove();
        return;
      }

      if (!(event.target instanceof Element)) return;

      const button = event.target.closest("[data-delete]");
      if (!button) return;

      const choice = button.dataset.delete;
      backdrop.remove();

      if (choice === "cancel") return;

      await deleteMessages(choice);
    });

    document.body.appendChild(backdrop);
  }

  async function deleteMessages(choice) {
    const rows = selectedRows();
    if (!rows.length || busy) return;

    busy = true;
    updateToolbar();

    try {
      const messenger = service();

      if (typeof messenger?.deleteMessage !== "function") {
        throw new Error(t(
          "Message service unavailable.",
          "Message सेवा उपलब्ध छैन।"
        ));
      }

      if (choice === "everyone" && rows.length !== 1) {
        throw new Error(t(
          "Select one message for Delete for everyone.",
          "सबैका लागि हटाउन एउटा सन्देश मात्र छान्नुहोस्।"
        ));
      }

      for (const row of rows) {
        const result = await messenger.deleteMessage(
          getId(row),
          choice === "everyone"
        );

        if (!result?.ok) {
          throw new Error(result?.message || t(
            "Could not delete message.",
            "सन्देश हटाउन सकिएन।"
          ));
        }
      }

      clearSelection();
      await global.SainoApp?.refreshMessages?.();

    } catch (error) {
      notify(error?.message || t(
        "Delete failed.",
        "हटाउन सकिएन।"
      ));

    } finally {
      busy = false;
      updateToolbar();
    }
  }

  async function handleAction(action) {
    if (action === "cancel") {
      clearSelection();
      return;
    }

    if (action === "more") {
      const menu = toolbar?.querySelector(".saino-actions-menu");
      if (menu) menu.hidden = !menu.hidden;
      return;
    }

    if (busy) return;

    try {
      if (action === "reply") await runReply();
      else if (action === "copy") await runCopy();
      else if (action === "edit") await runEdit();
      else if (action === "forward") await runForward();
      else if (action === "delete") showDeleteDialog();
    } catch (error) {
      notify(error?.message || t(
        "Action failed.",
        "कार्य पूरा भएन।"
      ));
    }
  }

  function handleClick(event) {
    if (!(event.target instanceof Element)) return;

    const actionButton = event.target.closest("[data-action]");

    if (actionButton && toolbar?.contains(actionButton)) {
      event.preventDefault();
      event.stopPropagation();

      handleAction(actionButton.dataset.action);
      return;
    }

    if (onRowClick(event)) return;

    if (
      selected.size &&
      !event.target.closest(".saino-selection-toolbar")
    ) {
      clearSelection();
    }
  }

  function handleConversation(event) {
    const conversation = event.detail?.conversation;

    if (conversation?.id) {
      conversationId = String(conversation.id);
    }

    syncHost();
  }

  function observeRoot() {
    const root = document.getElementById("saino-app");
    if (!root) return;

    observer?.disconnect();

    observer = new MutationObserver(() => {
      const next = getHost();

      if (next && next !== host) {
        syncHost();
      } else if (next && !toolbar?.isConnected) {
        buildToolbar();
      }
    });

    observer.observe(root, {
      childList: true,
      subtree: true
    });

    syncHost();
  }

  function start() {
    injectStyles();

    document.addEventListener("pointerdown", startPress, true);
    document.addEventListener("pointermove", movePress, {
      capture: true,
      passive: true
    });
    document.addEventListener("pointerup", cancelTimer, true);
    document.addEventListener("pointercancel", cancelTimer, true);
    document.addEventListener("contextmenu", onContextMenu, true);
    document.addEventListener("click", handleClick, true);

    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && selected.size) {
        clearSelection();
      }
    });

    global.addEventListener(
      "saino:app-ready",
      handleConversation
    );

    global.addEventListener(
      "saino:conversation-select",
      handleConversation
    );

    global.addEventListener(
      "ksk:messages-cloud-change",
      event => {
        const detail = event.detail || {};
        const actions = [
          "message-sent",
          "message-edited",
          "message-deleted",
          "realtime-message"
        ];

        if (!actions.includes(detail.action)) return;

        const message =
          detail.message ||
          detail.messageData ||
          null;

        const changedConversationId = String(
          detail.conversationId ||
          message?.conversation_id ||
          message?.conversationId ||
          ""
        );

        if (
          changedConversationId &&
          changedConversationId !== conversationId
        ) {
          return;
        }

        scheduleRefresh();
      }
    );

    observeRoot();
  }

  function onRowClick(event) {
    return handleRowClick(event);
  }

  function handleRowClick(event) {
    const row = findRow(event.target);
    if (!row) return false;

    if (suppressClick) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      return true;
    }

    if (
      selected.size &&
      !event.target.closest("button,a,video,audio")
    ) {
      event.preventDefault();
      event.stopPropagation();
      toggleSelection(getId(row));
      return true;
    }

    return false;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }

  global.SainoMessengerActions = Object.freeze({
    refresh() {
      syncHost();
      scheduleRefresh();
    },
    clearSelection
  });

})(window);
