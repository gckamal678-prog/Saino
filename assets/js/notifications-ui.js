
/* Saino — Notification UI (Supabase-backed, race-safe) */
(function (global) {
  "use strict";

  if (global.SainoNotificationsUI) return;

  const TABLE = "user_notifications";
  const MAX_VISIBLE = 100;
  const MAX_OVERRIDES = 250;

  const state = {
    items: [],
    userId: "",
    open: false,
    loading: false,
    loaded: false,
    error: "",
    notice: "",
    markingAll: false,
    pending: new Set(),
    overrides: new Map(),
    loadToken: 0,
    loadPromise: null
  };

  const API = () => global.KSKSupabaseNotifications;
  const AUTH = () => global.KSKSupabaseAuth;

  const isEnglish = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const t = (en, ne) => isEnglish() ? en : ne;

  const escapeHTML = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  function eventElement(event) {
    const target = event?.target;
    return target instanceof Element
      ? target
      : target?.parentElement || null;
  }

  function getWrap() {
    return document.querySelector(
      "#saino-app .saino-notification-wrap"
    );
  }

  function unreadCount() {
    return state.items.reduce(
      (count, item) => count + (item.read ? 0 : 1),
      0
    );
  }

  function sortItems(items) {
    return items.sort((a, b) => {
      const aTime =
        new Date(a.createdAt || 0).getTime() || 0;

      const bTime =
        new Date(b.createdAt || 0).getTime() || 0;

      return bTime - aTime;
    });
  }

  function rememberOverride(id, value) {
    if (!id) return;

    state.overrides.delete(id);
    state.overrides.set(id, value);

    while (state.overrides.size > MAX_OVERRIDES) {
      const oldestKey =
        state.overrides.keys().next().value;

      state.overrides.delete(oldestKey);
    }
  }

  function upsertItem(item, remember = true) {
    if (!item?.id) return;

    const id = String(item.id);

    if (remember) {
      rememberOverride(id, item);
    }

    state.items = sortItems([
      item,
      ...state.items.filter(
        row => String(row.id) !== id
      )
    ]).slice(0, MAX_VISIBLE);
  }

  function removeItem(id, remember = true) {
    const key = String(id || "");

    if (!key) return;

    if (remember) {
      rememberOverride(key, null);
    }

    state.items = state.items.filter(
      item => String(item.id) !== key
    );
  }

  function applyOverrides(items) {
    const map = new Map(
      items.map(item => [String(item.id), item])
    );

    state.overrides.forEach((value, id) => {
      if (value === null) {
        map.delete(id);
      } else {
        map.set(id, value);
      }
    });

    return sortItems([...map.values()])
      .slice(0, MAX_VISIBLE);
  }

  function formatTime(value) {
    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "";
    }

    try {
      return date.toLocaleString(
        isEnglish() ? "en-IN" : "ne-NP",
        {
          dateStyle: "medium",
          timeStyle: "short"
        }
      );
    } catch (_) {
      return date.toLocaleString();
    }
  }

  /* =========================================
     STYLES
  ========================================= */

  function injectStyles() {
    if (
      document.getElementById(
        "saino-notification-styles"
      )
    ) {
      return;
    }

    const style = document.createElement("style");

    style.id = "saino-notification-styles";

    style.textContent = `
      .saino-notification-wrap {
        position: relative;
        display: inline-flex;
      }

      .saino-notification-button {
        position: relative;
        width: 40px;
        height: 40px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: inherit;
        cursor: pointer;
        font-size: 21px;
      }

      .saino-notification-button:hover {
        background: var(
          --saino-hover,
          rgba(127,127,127,.12)
        );
      }

      .saino-notification-count {
        position: absolute;
        top: 1px;
        right: 0;
        min-width: 17px;
        height: 17px;
        padding: 0 4px;
        border-radius: 12px;
        background: #e53935;
        color: #fff;
        font: 700 10px/17px Arial,sans-serif;
        text-align: center;
      }

      .saino-notification-panel {
        position: absolute;
        z-index: 1000;
        top: 48px;
        right: 0;
        width: min(360px, calc(100vw - 24px));
        max-height: min(520px, 72vh);
        display: none;
        flex-direction: column;
        overflow: hidden;
        border: 1px solid var(--saino-border, #ddd);
        border-radius: 14px;
        background: var(--saino-card, #fff);
        color: var(--saino-text, #222);
        box-shadow: 0 12px 36px rgba(0,0,0,.18);
      }

      .saino-notification-wrap.is-open
      .saino-notification-panel {
        display: flex;
      }

      .saino-notification-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 14px;
        border-bottom: 1px solid var(--saino-border, #ddd);
      }

      .saino-notification-head strong {
        font-size: 15px;
      }

      .saino-notification-head button,
      .saino-notification-delete,
      .saino-notification-retry {
        border: 0;
        background: transparent;
        color: var(--saino-primary, #087e70);
        cursor: pointer;
        font: inherit;
      }

      .saino-notification-head button:disabled,
      .saino-notification-delete:disabled {
        opacity: .45;
        cursor: default;
      }

      .saino-notification-list {
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      .saino-notification-item {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 12px 14px;
        border-bottom: 1px solid var(--saino-border, #eee);
      }

      .saino-notification-item.unread {
        background: var(
          --saino-hover,
          rgba(8,126,112,.08)
        );
      }

      .saino-notification-dot {
        flex: 0 0 9px;
        width: 9px;
        height: 9px;
        margin-top: 7px;
        border-radius: 50%;
        background: #0b9b82;
      }

      .saino-notification-item:not(.unread)
      .saino-notification-dot {
        background: transparent;
      }

      .saino-notification-main {
        display: block;
        min-width: 0;
        flex: 1;
        padding: 0;
        border: 0;
        background: transparent;
        color: inherit;
        text-align: left;
        cursor: pointer;
      }

      .saino-notification-main:focus-visible,
      .saino-notification-delete:focus-visible,
      .saino-notification-button:focus-visible {
        outline: 2px solid var(--saino-primary, #087e70);
        outline-offset: 2px;
      }

      .saino-notification-body {
        min-width: 0;
        flex: 1;
      }

      .saino-notification-text {
        font-size: 13px;
        line-height: 1.45;
        overflow-wrap: anywhere;
      }

      .saino-notification-time {
        display: block;
        margin-top: 4px;
        color: var(--saino-text-muted, #777);
        font-size: 11px;
      }

      .saino-notification-delete {
        padding: 3px 0 3px 6px;
        color: var(--saino-text-muted, #777);
        font-size: 17px;
      }

      .saino-notification-empty {
        padding: 28px 16px;
        color: var(--saino-text-muted, #777);
        text-align: center;
        font-size: 13px;
      }

      .saino-notification-error {
        color: var(--saino-danger, #c62828);
      }

      .saino-notification-retry {
        display: block;
        margin: 8px auto 0;
      }

      @media (max-width: 520px) {
        .saino-notification-panel {
          position: fixed;
          top: 66px;
          right: 10px;
          width: calc(100vw - 20px);
          max-height: calc(100dvh - 86px);
        }
      }
    `;

    document.head.appendChild(style);
  }

  /* =========================================
     MOUNT
  ========================================= */

  function mount() {
    const host = document.querySelector(
      "#saino-app .saino-header-actions"
    );

    if (!host) return false;

    injectStyles();

    if (
      host.querySelector(
        ".saino-notification-wrap"
      )
    ) {
      render();
      return true;
    }

    const wrap = document.createElement("div");

    wrap.className = "saino-notification-wrap";

    wrap.innerHTML = `
      <button
        class="saino-notification-button"
        type="button"
        data-notification-toggle
        aria-label="${escapeHTML(
          t("Notifications", "सूचनाहरू")
        )}"
        title="${escapeHTML(
          t("Notifications", "सूचनाहरू")
        )}"
        aria-expanded="false"
        aria-controls="saino-notification-panel"
      >
        <span aria-hidden="true">🔔</span>
        <span class="saino-notification-count" hidden>0</span>
      </button>

      <section
        id="saino-notification-panel"
        class="saino-notification-panel"
        aria-label="${escapeHTML(
          t("Notifications", "सूचनाहरू")
        )}"
        aria-hidden="true"
      >
        <header class="saino-notification-head">
          <strong>
            ${escapeHTML(
              t("Notifications", "सूचनाहरू")
            )}
          </strong>

          <button
            type="button"
            data-notification-read-all
          >
            ${escapeHTML(
              t("Mark all read", "सबै पढिएको बनाउनुहोस्")
            )}
          </button>
        </header>

        <div
          class="saino-notification-list"
          aria-live="polite"
          aria-busy="false"
        ></div>
      </section>
    `;

    host.insertBefore(wrap, host.firstChild);

    render();

    return true;
  }

  /* =========================================
     RENDER
  ========================================= */

  function renderList() {
    const list = getWrap()?.querySelector(
      ".saino-notification-list"
    );

    if (!list) return;

    const scrollTop = list.scrollTop;

    const active = document.activeElement;

    const activeId = active?.closest?.(
      "[data-notification-open]"
    )?.dataset.notificationOpen || "";

    list.setAttribute(
      "aria-busy",
      String(state.loading)
    );

    const noticeMarkup = state.notice
      ? `
        <div
          class="saino-notification-empty saino-notification-error"
          role="status"
        >
          ${escapeHTML(state.notice)}
        </div>
      `
      : "";

    if (
      state.loading &&
      !state.loaded &&
      !state.items.length
    ) {
      list.innerHTML =
        noticeMarkup +
        `
          <div class="saino-notification-empty">
            ${escapeHTML(
              t(
                "Loading notifications…",
                "सूचना लोड हुँदैछ…"
              )
            )}
          </div>
        `;

      return;
    }

    if (
      state.error &&
      !state.loaded &&
      !state.items.length
    ) {
      list.innerHTML =
        noticeMarkup +
        `
          <div class="saino-notification-empty saino-notification-error">
            ${escapeHTML(state.error)}

            <button
              type="button"
              class="saino-notification-retry"
              data-notification-retry
            >
              ${escapeHTML(
                t("Try again", "फेरि प्रयास गर्नुहोस्")
              )}
            </button>
          </div>
        `;

      return;
    }

    if (!state.items.length) {
      list.innerHTML =
        noticeMarkup +
        `
          <div class="saino-notification-empty">
            ${escapeHTML(
              t(
                "You have no notifications.",
                "तपाईंलाई कुनै सूचना छैन।"
              )
            )}
          </div>
        `;

      return;
    }

    list.innerHTML =
      noticeMarkup +
      state.items.map(item => {
        const id = String(item.id || "");
        const unread = !item.read;
        const pending = state.pending.has(id);

        return `
          <article
            class="saino-notification-item ${unread ? "unread" : ""}"
            data-notification-id="${escapeHTML(id)}"
          >
            <span
              class="saino-notification-dot"
              aria-hidden="true"
            ></span>

            <button
              class="saino-notification-main"
              type="button"
              data-notification-open="${escapeHTML(id)}"
              aria-label="${escapeHTML(
                item.text ||
                t("New notification", "नयाँ सूचना")
              )}"
            >
              <span class="saino-notification-body">
                <span class="saino-notification-text">
                  ${escapeHTML(
                    item.text ||
                    t("New notification", "नयाँ सूचना")
                  )}
                </span>

                <time
                  class="saino-notification-time"
                  datetime="${escapeHTML(item.createdAt || "")}"
                >
                  ${escapeHTML(formatTime(item.createdAt))}
                </time>
              </span>
            </button>

            <button
              class="saino-notification-delete"
              type="button"
              data-notification-delete="${escapeHTML(id)}"
              aria-label="${escapeHTML(
                t(
                  "Delete notification",
                  "सूचना हटाउनुहोस्"
                )
              )}"
              title="${escapeHTML(
                t("Delete", "हटाउनुहोस्")
              )}"
              ${pending ? "disabled" : ""}
            >×</button>
          </article>
        `;
      }).join("");

    list.scrollTop = scrollTop;

    if (activeId) {
      list.querySelector(
        `[data-notification-open="${CSS.escape(activeId)}"]`
      )?.focus({ preventScroll: true });
    }
  }

  function render() {
    const wrap = getWrap();

    if (!wrap) return;

    const count = unreadCount();

    const badge = wrap.querySelector(
      ".saino-notification-count"
    );

    if (badge) {
      badge.textContent =
        count > 99 ? "99+" : String(count);

      badge.hidden = count === 0;

      wrap.querySelector(
        "[data-notification-toggle]"
      )?.setAttribute(
        "aria-label",
        count
          ? `${t("Notifications", "सूचनाहरू")}, ${count} ${t("unread", "नपढिएका")}`
          : t("Notifications", "सूचनाहरू")
      );
    }

    const readAll = wrap.querySelector(
      "[data-notification-read-all]"
    );

    if (readAll) {
      readAll.disabled =
        count === 0 || state.markingAll;

      readAll.textContent = state.markingAll
        ? t("Updating…", "अपडेट हुँदैछ…")
        : t(
            "Mark all read",
            "सबै पढिएको बनाउनुहोस्"
          );
    }

    renderList();
  }

  /* =========================================
     PANEL OPEN / CLOSE
  ========================================= */

  function setOpen(open) {
    state.open = Boolean(open);

    const wrap = getWrap();

    if (!wrap) return;

    wrap.classList.toggle(
      "is-open",
      state.open
    );

    wrap.querySelector(
      "[data-notification-toggle]"
    )?.setAttribute(
      "aria-expanded",
      String(state.open)
    );

    wrap.querySelector(
      ".saino-notification-panel"
    )?.setAttribute(
      "aria-hidden",
      String(!state.open)
    );

    if (
      state.open &&
      !state.loaded &&
      !state.loading
    ) {
      load(true);
    }
  }

  /* =========================================
     AUTH / USER STATE
  ========================================= */

  function syncUser(user) {
    const nextId = String(user?.id || "");

    if (nextId === state.userId) {
      if (
        nextId &&
        !state.loaded &&
        !state.loading
      ) {
        load(true);
      }

      return;
    }

    state.loadToken++;
    state.loadPromise = null;
    state.userId = nextId;
    state.items = [];
    state.loading = false;
    state.loaded = false;
    state.error = "";
    state.notice = "";
    state.markingAll = false;

    state.pending.clear();
    state.overrides.clear();

    setOpen(false);
    render();

    if (nextId) {
      load(true);
    }
  }

  /* =========================================
     LOAD NOTIFICATIONS
  ========================================= */

  async function load(force = false) {
    if (!state.userId) return false;

    if (state.loading && !force) {
      return state.loadPromise || false;
    }

    if (state.loaded && !force) {
      return true;
    }

    const token = ++state.loadToken;
    const requestedUserId = state.userId;

    state.loading = true;
    state.error = "";
    state.notice = "";

    render();

    const promise = (async () => {
      try {
        const api = API();

        if (
          typeof api?.getNotifications !== "function"
        ) {
          throw new Error(
            t(
              "Notification service is unavailable.",
              "सूचना सेवा उपलब्ध छैन।"
            )
          );
        }

        const response = await api.getNotifications({
          limit: MAX_VISIBLE
        });

        if (
          token !== state.loadToken ||
          requestedUserId !== state.userId
        ) {
          return false;
        }

        if (!response?.ok) {
          throw new Error(
            response?.message ||
            t(
              "Could not load notifications.",
              "सूचना लोड गर्न सकिएन।"
            )
          );
        }

        const rows = Array.isArray(response.data)
          ? response.data
          : [];

        state.items = applyOverrides(rows);
        state.loaded = true;
        state.error = "";

        return true;

      } catch (error) {
        if (
          token !== state.loadToken ||
          requestedUserId !== state.userId
        ) {
          return false;
        }

        state.error =
          error?.message ||
          t(
            "Could not load notifications.",
            "सूचना लोड गर्न सकिएन।"
          );

        if (state.loaded) {
          state.notice = state.error;
        }

        console.warn(
          "Saino notifications load:",
          error
        );

        return false;

      } finally {
        if (
          token === state.loadToken &&
          requestedUserId === state.userId
        ) {
          state.loading = false;
          state.loadPromise = null;
          render();
        }
      }
    })();

    state.loadPromise = promise;

    return promise;
  }

  /* =========================================
     MARK ONE AS READ
  ========================================= */

  async function markRead(id) {
    const key = String(id || "");

    const item = state.items.find(
      row => String(row.id) === key
    );

    if (
      !item ||
      item.read ||
      state.pending.has(key)
    ) {
      return;
    }

    const userId = state.userId;

    state.pending.add(key);
    state.notice = "";

    render();

    try {
      const response =
        await API()?.markAsRead?.(key);

      if (userId !== state.userId) return;

      if (!response?.ok) {
        throw new Error(
          response?.message ||
          t(
            "Could not update notification.",
            "सूचना अपडेट गर्न सकिएन।"
          )
        );
      }

      if (response.data) {
        upsertItem(response.data);
      } else {
        upsertItem({
          ...item,
          read: true
        });
      }

    } catch (error) {
      if (userId === state.userId) {
        state.notice =
          error?.message ||
          t(
            "Could not update notification.",
            "सूचना अपडेट गर्न सकिएन।"
          );

        console.warn(
          "Saino mark notification read:",
          error
        );
      }

    } finally {
      if (userId === state.userId) {
        state.pending.delete(key);
        render();
      }
    }
  }

  /* =========================================
     MARK ALL AS READ
  ========================================= */

  async function markAllRead() {
    if (!unreadCount() || state.markingAll) {
      return;
    }

    const userId = state.userId;

    state.markingAll = true;
    state.notice = "";

    render();

    try {
      const response =
        await API()?.markAllAsRead?.();

      if (userId !== state.userId) return;

      if (!response?.ok) {
        throw new Error(
          response?.message ||
          t(
            "Could not mark notifications as read.",
            "सूचनाहरू पढिएको बनाउन सकिएन।"
          )
        );
      }

      state.items = state.items.map(item => {
        const updated = {
          ...item,
          read: true
        };

        rememberOverride(
          String(updated.id),
          updated
        );

        return updated;
      });

    } catch (error) {
      if (userId === state.userId) {
        state.notice =
          error?.message ||
          t(
            "Could not mark notifications as read.",
            "सूचनाहरू पढिएको बनाउन सकिएन।"
          );

        console.warn(
          "Saino mark all notifications read:",
          error
        );
      }

    } finally {
      if (userId === state.userId) {
        state.markingAll = false;
        render();
      }
    }
  }

  /* =========================================
     DELETE ONE
  ========================================= */

  async function deleteOne(id) {
    const key = String(id || "");

    if (
      !key ||
      state.pending.has(key)
    ) {
      return;
    }

    const userId = state.userId;

    state.pending.add(key);
    state.notice = "";

    render();

    try {
      const response =
        await API()?.deleteNotification?.(key);

      if (userId !== state.userId) return;

      if (!response?.ok) {
        throw new Error(
          response?.message ||
          t(
            "Could not delete notification.",
            "सूचना हटाउन सकिएन।"
          )
        );
      }

      removeItem(key);

    } catch (error) {
      if (userId === state.userId) {
        state.notice =
          error?.message ||
          t(
            "Could not delete notification.",
            "सूचना हटाउन सकिएन।"
          );

        console.warn(
          "Saino delete notification:",
          error
        );
      }

    } finally {
      if (userId === state.userId) {
        state.pending.delete(key);
        render();
      }
    }
  }

  /* =========================================
     REALTIME EVENTS
  ========================================= */

  function handleRealtime(event) {
    const detail = event.detail || {};

    if (
      detail.collection &&
      detail.collection !== TABLE
    ) {
      return;
    }

    if (!state.userId) return;

    const item = detail.item || null;

    if (
      detail.action === "add" &&
      item
    ) {
      if (
        item.recipientId &&
        String(item.recipientId) !== state.userId
      ) {
        return;
      }

      upsertItem(item);

    } else if (
      (
        detail.action === "update" ||
        detail.action === "read"
      ) &&
      item
    ) {
      if (
        item.recipientId &&
        String(item.recipientId) !== state.userId
      ) {
        return;
      }

      upsertItem(item);

    } else if (
      detail.action === "delete" &&
      item?.id
    ) {
      removeItem(item.id);

    } else if (
      detail.action === "mark-all-read"
    ) {
      state.items = state.items.map(row => {
        const updated = {
          ...row,
          read: true
        };

        rememberOverride(
          String(updated.id),
          updated
        );

        return updated;
      });

    } else {
      return;
    }

    state.notice = "";

    render();
  }

  /* =========================================
     EVENTS
  ========================================= */

  function onClick(event) {
    const target = eventElement(event);

    if (!target) return;

    const toggle = target.closest(
      "[data-notification-toggle]"
    );

    if (toggle) {
      setOpen(!state.open);
      return;
    }

    const retry = target.closest(
      "[data-notification-retry]"
    );

    if (retry) {
      load(true);
      return;
    }

    const deleteButton = target.closest(
      "[data-notification-delete]"
    );

    if (deleteButton) {
      event.stopPropagation();

      deleteOne(
        deleteButton.dataset.notificationDelete
      );

      return;
    }

    const readAll = target.closest(
      "[data-notification-read-all]"
    );

    if (readAll) {
      markAllRead();
      return;
    }

    const openButton = target.closest(
      "[data-notification-open]"
    );

    if (openButton) {
      markRead(
        openButton.dataset.notificationOpen
      );

      return;
    }

    if (
      state.open &&
      !target.closest(".saino-notification-wrap")
    ) {
      setOpen(false);
    }
  }

  function onKeydown(event) {
    if (
      event.key === "Escape" &&
      state.open
    ) {
      setOpen(false);

      document.querySelector(
        "[data-notification-toggle]"
      )?.focus();
    }
  }

  function onAppReady() {
    mount();
    setOpen(false);

    syncUser(
      AUTH()?.getUser?.() || null
    );
  }

  function onAuthChange(event) {
    syncUser(
      event.detail?.user ||
      AUTH()?.getUser?.() ||
      null
    );
  }

  /* =========================================
     INITIALIZE
  ========================================= */

  document.addEventListener(
    "click",
    onClick
  );

  document.addEventListener(
    "keydown",
    onKeydown
  );

  global.addEventListener(
    "saino:app-ready",
    onAppReady
  );

  global.addEventListener(
    "ksk:auth-ready",
    event => {
      syncUser(
        event.detail?.user ||
        AUTH()?.getUser?.() ||
        null
      );
    }
  );

  global.addEventListener(
    "ksk:auth-change",
    onAuthChange
  );

  global.addEventListener(
    "ksk:notification-cloud-change",
    handleRealtime
  );

  global.addEventListener(
    "saino:language-change",
    () => {
      mount();
      render();
    }
  );

  global.addEventListener(
    "online",
    () => {
      if (
        state.userId &&
        !state.loaded &&
        !state.loading
      ) {
        load(true);
      }
    }
  );

  /* =========================================
     PUBLIC API
  ========================================= */

  global.SainoNotificationsUI = Object.freeze({
    load: () => load(true),

    close: () => setOpen(false),

    getItems: () =>
      state.items.map(item => ({ ...item })),

    getUnreadCount: unreadCount
  });

})(window);
