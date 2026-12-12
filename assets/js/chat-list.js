
/* =========================================================
   SAINO CHAT LIST
   Offline-first conversation list
   - User-specific IndexedDB cache
   - Cached conversations render before network refresh
   - Supabase refresh and realtime updates
   - Search, unread count and conversation selection
   - Direct conversation navigation
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoChatList) return;

  let conversations = [];
  let loading = false;
  let loadError = "";
  let activeId = "";
  let searchTerm = "";
  let currentHost = null;
  let refreshQueued = false;
  let refreshVersion = 0;

  const language = () => global.KSKLanguage;
  const offlineStore = () => global.SainoOfflineStore;

  const isEnglish = () =>
    language()?.getLanguage?.() === "en";

  const t = (key, en, ne) =>
    language()?.t?.(key) || (isEnglish() ? en : ne);

  /* -------------------------------------------------------
     SAFE HELPERS
  ------------------------------------------------------- */

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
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

  function formatTime(value) {
    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    const now = new Date();

    if (
      date.toDateString() === now.toDateString() &&
      language()?.formatTime
    ) {
      return language().formatTime(date);
    }

    if (language()?.formatDate) {
      return language().formatDate(date, {
        day: "numeric",
        month: "short"
      });
    }

    return date.toLocaleDateString();
  }

  function getInitial(name) {
    return Array.from(
      String(name || "S").trim()
    )[0] || "S";
  }

  function getUnreadCount(item) {
    const value = Number(
      item.unreadCount ??
      item.unreadMessages ??
      item.unread ??
      0
    );

    return Number.isFinite(value) && value > 0
      ? Math.floor(value)
      : 0;
  }

  /* -------------------------------------------------------
     OFFLINE CACHE
     Do not persist temporary signed media URLs.
  ------------------------------------------------------- */

  function prepareOfflineConversations(items) {
    return (Array.isArray(items) ? items : [])
      .filter(item => item && item.id)
      .map(item => {
        const message = item.lastMessage || null;

        return {
          id: item.id,
          type: item.type || "direct",
          title: item.title || "",
          name: item.name || "कुराकानी",
          avatar: "",
          userId: item.userId || "",

          members: (item.members || []).map(member => ({
            id: member.id || "",
            role: member.role || "member",
            name: member.name || "सदस्य",
            avatar: "",
            lastReadAt: member.lastReadAt || null
          })),

          messages: [],

          lastMessage: message
            ? {
                id: message.id || "",
                text: message.text || "",
                content: message.content || "",
                type: message.type || "text",
                deletedAt: message.deletedAt || null,
                deletedForEveryone: Boolean(
                  message.deletedForEveryone
                ),
                createdAt: message.createdAt || null
              }
            : null,

          lastMessageAt: item.lastMessageAt || null,
          lastReadAt: item.lastReadAt || null,
          role: item.role || "member",

          disappearingMessagesSeconds:
            Number(item.disappearingMessagesSeconds) || 0,

          isPinned: Boolean(item.isPinned),
          isArchived: Boolean(item.isArchived),
          isMuted: Boolean(item.isMuted),
          createdAt: item.createdAt || null
        };
      });
  }

  async function saveOfflineConversations(items) {
    const store = offlineStore();

    if (!store?.put) return false;

    const safeItems = prepareOfflineConversations(items);

    return store.put(
      "chat",
      "conversations",
      safeItems
    );
  }

  async function restoreOfflineConversations() {
    const store = offlineStore();

    if (!store?.get) return [];

    const cached = await store.get(
      "chat",
      "conversations"
    );

    return Array.isArray(cached) ? cached : [];
  }

  function announceConversationUpdate() {
    global.dispatchEvent(new CustomEvent(
      "saino:chat-list-updated",
      {
        detail: {
          conversations: conversations.slice()
        }
      }
    ));
  }

  /* -------------------------------------------------------
     MESSAGE PREVIEW
  ------------------------------------------------------- */

  function previewText(conversation) {
    const message = conversation.lastMessage;

    if (!message) {
      return t(
        "startConversation",
        "Start a conversation",
        "कुराकानी सुरु गर्नुहोस्"
      );
    }

    if (
      message.deletedAt ||
      message.deletedForEveryone
    ) {
      return t(
        "messageDeleted",
        "Message deleted",
        "सन्देश हटाइयो"
      );
    }

    if (message.type && message.type !== "text") {
      return message.type === "image"
        ? t("photo", "Photo", "फोटो")
        : t("attachment", "Attachment", "फाइल");
    }

    return message.text ||
      message.content ||
      t(
        "noMessages",
        "No messages yet.",
        "अहिलेसम्म कुनै सन्देश छैन।"
      );
  }

  /* -------------------------------------------------------
     SEARCH FILTER
  ------------------------------------------------------- */

  function visibleConversations() {
    const query = searchTerm
      .trim()
      .toLocaleLowerCase();

    return conversations.filter(item => {
      if (item.isArchived) return false;

      if (!query) return true;

      return `${item.name || ""} ${previewText(item)}`
        .toLocaleLowerCase()
        .includes(query);
    });
  }

  /* -------------------------------------------------------
     AVATAR UI
  ------------------------------------------------------- */

  function renderAvatar(item) {
    const url = safeImageURL(item.avatar);
    const initial = getInitial(item.name);

    const content = url
      ? `
        <img
          src="${escapeHTML(url)}"
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
        >
      `
      : escapeHTML(initial);

    return `
      <div class="saino-avatar">
        ${content}

        ${
          item.isOnline
            ? `<span
                class="saino-online-dot"
                aria-label="${escapeHTML(
                  t("online", "Online", "अनलाइन")
                )}"
              ></span>`
            : ""
        }
      </div>
    `;
  }

  /* -------------------------------------------------------
     CHAT ITEM UI
  ------------------------------------------------------- */

  function renderChatItem(item) {
    const name = item.name ||
      t("conversation", "Conversation", "कुराकानी");

    const unread = getUnreadCount(item);

    const time = formatTime(
      item.lastMessageAt || item.createdAt
    );

    const preview = previewText(item);
    const isActive = item.id === activeId;

    return `
      <div
        class="saino-chat-item${isActive ? " active" : ""}"
        role="button"
        tabindex="0"
        data-conversation-id="${escapeHTML(item.id)}"
        aria-label="${escapeHTML(name)}"
        aria-current="${isActive ? "true" : "false"}"
      >

        ${renderAvatar(item)}

        <div class="saino-chat-info">

          <div class="saino-chat-topline">

            <span class="saino-chat-name">
              ${escapeHTML(name)}
            </span>

            <time class="saino-chat-time">
              ${escapeHTML(time)}
            </time>

          </div>

          <div class="saino-chat-bottomline">

            <span class="saino-chat-preview">
              ${escapeHTML(preview)}
            </span>

            ${
              unread
                ? `
                  <span
                    class="saino-unread-count"
                    aria-label="${escapeHTML(
                      `${unread} ${t(
                        "unreadMessages",
                        "unread messages",
                        "नपढिएका सन्देश"
                      )}`
                    )}"
                  >
                    ${unread > 99 ? "99+" : unread}
                  </span>
                `
                : ""
            }

          </div>

        </div>

      </div>
    `;
  }

  /* -------------------------------------------------------
     LOADING UI
  ------------------------------------------------------- */

  function renderLoading() {
    return `
      <div class="saino-empty-state" role="status">

        <div class="saino-empty-icon" aria-hidden="true">
          S
        </div>

        <p>
          ${escapeHTML(
            t("loading", "Loading chats...", "च्याट लोड हुँदैछ...")
          )}
        </p>

      </div>
    `;
  }

  /* -------------------------------------------------------
     ERROR UI
  ------------------------------------------------------- */

  function renderError() {
    return `
      <div class="saino-empty-state" role="alert">

        <div class="saino-empty-icon" aria-hidden="true">
          !
        </div>

        <p>
          ${escapeHTML(loadError)}
        </p>

        <button
          class="saino-button-secondary"
          type="button"
          data-saino-chat-retry
        >
          ${escapeHTML(
            t("retry", "Try again", "फेरि प्रयास गर्नुहोस्")
          )}
        </button>

      </div>
    `;
  }

  /* -------------------------------------------------------
     EMPTY UI
  ------------------------------------------------------- */

  function renderEmpty() {
    const message = searchTerm
      ? t(
          "noResults",
          "No chats found",
          "कुनै च्याट भेटिएन"
        )
      : t(
          "noChats",
          "No chats yet",
          "अहिलेसम्म कुनै च्याट छैन"
        );

    const description = searchTerm
      ? t(
          "tryAnotherSearch",
          "Try searching with another name or message.",
          "अर्को नाम वा सन्देशबाट खोज्नुहोस्।"
        )
      : t(
          "startConversation",
          "Start a conversation with someone.",
          "कसैसँग कुराकानी सुरु गर्नुहोस्।"
        );

    return `
      <div class="saino-empty-state">

        <div class="saino-empty-icon" aria-hidden="true">
          S
        </div>

        <h2>${escapeHTML(message)}</h2>

        <p>${escapeHTML(description)}</p>

      </div>
    `;
  }

  /* -------------------------------------------------------
     MAIN RENDER
  ------------------------------------------------------- */

  function render() {
    const host = document.querySelector(
      "#saino-app .saino-chat-list"
    );

    if (!host) return;

    currentHost = host;

    if (loading && !conversations.length) {
      host.innerHTML = renderLoading();
      return;
    }

    if (loadError && !conversations.length) {
      host.innerHTML = renderError();
      return;
    }

    const items = visibleConversations();

    if (!items.length) {
      host.innerHTML = renderEmpty();
      return;
    }

    host.innerHTML = items
      .map(renderChatItem)
      .join("");
  }

  /* -------------------------------------------------------
     DATA SERVICE
  ------------------------------------------------------- */

  async function refresh() {
    const requestVersion = ++refreshVersion;

    const auth = global.KSKSupabaseAuth;
    const messenger = global.KSKSupabaseMessages;

    if (!auth?.isAuthenticated?.()) {
      conversations = [];
      loading = false;
      loadError = "";
      activeId = "";
      render();
      return;
    }

    /*
     * Restore cached data first.
     * This lets the list appear without waiting for Supabase.
     */
    if (!conversations.length) {
      const cached = await restoreOfflineConversations();

      if (requestVersion !== refreshVersion) return;

      if (cached.length) {
        conversations = cached;
        loadError = "";
        render();
      }
    }

    if (
      typeof messenger?.getConversations !== "function"
    ) {
      loading = false;

      if (!conversations.length) {
        loadError = t(
          "genericError",
          "Chat service is unavailable.",
          "Chat सेवा उपलब्ध छैन।"
        );
      }

      render();
      return;
    }

    loading = !conversations.length;
    loadError = "";
    render();

    try {
      const result = await messenger.getConversations();

      if (requestVersion !== refreshVersion) return;

      loading = false;

      if (!result?.ok) {
        if (!conversations.length) {
          loadError = result?.message || t(
            "genericError",
            "Something went wrong. Please try again.",
            "केही समस्या भयो। फेरि प्रयास गर्नुहोस्।"
          );
        }

        render();
        return;
      }

      conversations = Array.isArray(result.data)
        ? result.data
        : [];

      if (
        activeId &&
        !conversations.some(item => item.id === activeId)
      ) {
        activeId = "";
      }

      render();

      /*
       * Save only safe conversation fields.
       * Temporary signed media URLs are excluded.
       */
      await saveOfflineConversations(conversations);

      if (requestVersion !== refreshVersion) return;

      announceConversationUpdate();

    } catch (error) {
      if (requestVersion !== refreshVersion) return;

      loading = false;

      if (!conversations.length) {
        loadError = error?.message || t(
          "genericError",
          "Something went wrong. Please try again.",
          "केही समस्या भयो। फेरि प्रयास गर्नुहोस्।"
        );
      }

      console.error("Saino chat list refresh:", error);
      render();
    }
  }

  /* -------------------------------------------------------
     REFRESH QUEUE
  ------------------------------------------------------- */

  function scheduleRefresh() {
    if (refreshQueued) return;

    refreshQueued = true;

    Promise.resolve().then(() => {
      refreshQueued = false;

      refresh().catch(error => {
        console.error(
          "Saino scheduled chat refresh:",
          error
        );
      });
    });
  }

  /* -------------------------------------------------------
     CONVERSATION SELECTION
  ------------------------------------------------------- */

  function selectConversation(id) {
    const targetId = String(id || "").trim();

    const conversation = conversations.find(
      item => String(item.id) === targetId
    );

    if (!conversation) return false;

    activeId = targetId;
    render();

    global.dispatchEvent(new CustomEvent(
      "saino:conversation-select",
      {
        detail: { conversation }
      }
    ));

    return true;
  }

  /*
   * Open a conversation created from a public profile.
   */
  async function openConversation(conversationId) {
    const targetId = String(conversationId || "").trim();

    if (!targetId) return false;

    const messenger = global.KSKSupabaseMessages;

    if (typeof messenger?.getConversations !== "function") {
      return false;
    }

    try {
      const result = await messenger.getConversations();

      if (!result?.ok || !Array.isArray(result.data)) {
        console.warn(
          "Saino could not load conversations for direct navigation:",
          result?.message || "Conversation list unavailable."
        );
        return false;
      }

      conversations = result.data;
      loading = false;
      loadError = "";

      render();

      await saveOfflineConversations(conversations);
      announceConversationUpdate();

      return selectConversation(targetId);

    } catch (error) {
      console.error(
        "Saino could not open the requested conversation:",
        error
      );

      return false;
    }
  }

  /* -------------------------------------------------------
     CLICK EVENTS
  ------------------------------------------------------- */

  document.addEventListener("click", event => {
    const target = event.target;

    if (!target?.closest) return;

    const retry = target.closest(
      "[data-saino-chat-retry]"
    );

    if (retry) {
      refresh();
      return;
    }

    const item = target.closest(
      "[data-conversation-id]"
    );

    if (item) {
      selectConversation(
        item.dataset.conversationId
      );
    }
  });

  /* -------------------------------------------------------
     KEYBOARD ACCESSIBILITY
  ------------------------------------------------------- */

  document.addEventListener("keydown", event => {
    const target = event.target;

    if (!target?.closest) return;

    const item = target.closest(
      "[data-conversation-id]"
    );

    if (
      item &&
      (
        event.key === "Enter" ||
        event.key === " "
      )
    ) {
      event.preventDefault();

      selectConversation(
        item.dataset.conversationId
      );
    }
  });

  /* -------------------------------------------------------
     SEARCH
  ------------------------------------------------------- */

  document.addEventListener("input", event => {
    if (
      event.target.matches?.(
        "#saino-app .saino-search input"
      )
    ) {
      searchTerm = event.target.value || "";
      render();
    }
  });

  /* -------------------------------------------------------
     AUTH EVENTS
  ------------------------------------------------------- */

  global.addEventListener(
    "ksk:auth-ready",
    event => {
      if (event.detail?.user) {
        refresh();
      }
    }
  );

  global.addEventListener(
    "ksk:auth-change",
    event => {
      if (event.detail?.user) {
        conversations = [];
        refresh();
      } else {
        refreshVersion++;

        conversations = [];
        activeId = "";
        loading = false;
        loadError = "";

        render();
      }
    }
  );

  /* -------------------------------------------------------
     MESSAGE & GROUP REALTIME EVENTS
  ------------------------------------------------------- */

  global.addEventListener(
    "ksk:messages-cloud-change",
    event => {
      const action = event.detail?.action;

      const refreshActions = [
        "message-sent",
        "message-edited",
        "message-deleted",
        "realtime-message",
        "conversation-created",
        "group-created",
        "group-members-changed",
        "realtime-members"
      ];

      if (refreshActions.includes(action)) {
        scheduleRefresh();
      }
    }
  );

  /* -------------------------------------------------------
     LANGUAGE EVENTS
  ------------------------------------------------------- */

  global.addEventListener(
    "saino:language-change",
    render
  );

  global.addEventListener(
    "ksk:language-change",
    render
  );

  /* -------------------------------------------------------
     DOM OBSERVER
  ------------------------------------------------------- */

  const observer = new MutationObserver(() => {
    const host = document.querySelector(
      "#saino-app .saino-chat-list"
    );

    if (host && host !== currentHost) {
      currentHost = host;

      render();

      if (
        global.KSKSupabaseAuth?.isAuthenticated?.()
      ) {
        scheduleRefresh();
      }
    }
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });

  /* -------------------------------------------------------
     PUBLIC API
  ------------------------------------------------------- */

  global.SainoChatList = Object.freeze({
    refresh,
    openConversation,

    getConversations: () =>
      conversations.slice(),

    getActiveConversation: () =>
      conversations.find(
        item => item.id === activeId
      ) || null
  });

})(window);
