
/* =========================================================
   SAINO — PUBLIC PROFILE UI
   Public profile • Visible posts • Friend requests
   Permitted birthday • Work / Study
   Friend-only direct messaging
   Uses existing Supabase adapters and database RLS.
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoPublicProfileUI) return;

  const PROFILE = () => global.KSKSupabaseProfile;
  const POSTS = () => global.KSKSupabasePosts;
  const FRIENDS = () => global.KSKSupabaseFriends;
  const AUTH = () => global.KSKSupabaseAuth;

  let overlay = null;
  let profile = null;
  let posts = [];
  let relationship = null;
  let birthday = null;
  let experiences = [];
  let activeUserId = "";
  let requestToken = 0;
  let busy = false;

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const tr = (en, ne) => english() ? en : ne;

  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  function currentUserId() {
    return String(AUTH()?.getUser?.()?.id || "");
  }

  function initials(value) {
    return String(value || "S")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => Array.from(part)[0] || "")
      .join("")
      .toUpperCase() || "S";
  }

  function safeURL(value) {
    try {
      const url = new URL(
        String(value || ""),
        global.location.href
      );

      return ["https:", "http:"].includes(url.protocol)
        ? url.href
        : "";
    } catch (_) {
      return "";
    }
  }

  function image(url, className, fallback) {
    const src = safeURL(url);

    if (!src) {
      return `
        <div class="${className} saino-public-placeholder">
          ${esc(fallback)}
        </div>`;
    }

    return `
      <div class="${className}">
        <img
          src="${esc(src)}"
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
        >
      </div>`;
  }

  function showMessage(message, type = "info") {
    const value = String(message || "").trim();
    if (!value) return;

    let host = document.querySelector(
      ".saino-toast-container"
    );

    if (!host) {
      host = document.createElement("div");
      host.className = "saino-toast-container";
      document.body.appendChild(host);
    }

    const item = document.createElement("div");

    item.className =
      `saino-toast ${type === "error" ? "error" : "success"}`;

    item.textContent = value;
    host.appendChild(item);

    global.setTimeout(() => item.remove(), 3200);
  }

  function unwrap(result) {
    if (result?.ok === false) {
      throw new Error(
        result.message ||
        tr("Request failed.", "अनुरोध सफल भएन।")
      );
    }

    return result?.data ?? result;
  }

  function ensureOverlay() {
    if (overlay?.isConnected) return overlay;

    overlay = document.getElementById(
      "saino-public-profile-overlay"
    );

    if (overlay) return overlay;

    const style = document.createElement("style");

    style.id = "saino-public-profile-style";
    style.textContent = `
      #saino-public-profile-overlay {
        position: fixed;
        inset: 0;
        z-index: 10050;
        display: flex;
        justify-content: center;
        align-items: stretch;
        background: var(--saino-bg, var(--background, #f5f6f8));
        color: var(--saino-text, var(--text-primary, #202124));
        overflow: auto;
      }

      #saino-public-profile-overlay[hidden] {
        display: none !important;
      }

      .saino-public-shell {
        width: 100%;
        max-width: 760px;
        min-height: 100%;
        background: var(--saino-surface, var(--surface, #fff));
      }

      .saino-public-header {
        position: sticky;
        top: 0;
        z-index: 2;
        display: flex;
        align-items: center;
        gap: 14px;
        min-height: 54px;
        padding: 8px 14px;
        background: var(--saino-surface, #fff);
        border-bottom: 1px solid var(--saino-border, #e5e7eb);
      }

      .saino-public-header h2 {
        flex: 1;
        margin: 0;
        font-size: 17px;
      }

      .saino-public-header button,
      .saino-public-action {
        border: 1px solid var(--saino-border, #ddd);
        border-radius: 9px;
        padding: 8px 12px;
        background: transparent;
        color: inherit;
        cursor: pointer;
        font: inherit;
      }

      .saino-public-content {
        padding: 14px;
      }

      .saino-public-cover {
        width: 100%;
        height: 190px;
        overflow: hidden;
        border-radius: 12px;
        background: var(--saino-muted, #e8e8e8);
      }

      .saino-public-cover img,
      .saino-public-avatar img,
      .saino-public-post-media img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .saino-public-avatar {
        width: 92px;
        height: 92px;
        margin-top: -42px;
        margin-left: 18px;
        position: relative;
        overflow: hidden;
        border: 4px solid var(--saino-surface, #fff);
        border-radius: 50%;
        background: var(--saino-muted, #eee);
      }

      .saino-public-placeholder {
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--saino-text, #444);
        font-weight: 700;
        font-size: 22px;
      }

      .saino-public-identity {
        padding: 10px 4px 16px;
      }

      .saino-public-identity h3 {
        margin: 0 0 5px;
        font-size: 21px;
      }

      .saino-public-identity p {
        margin: 5px 0;
        color: var(--saino-muted-text, #777);
        overflow-wrap: anywhere;
      }

      .saino-public-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 12px;
      }

      .saino-public-action.primary {
        background: var(--saino-primary, #315efb);
        border-color: var(--saino-primary, #315efb);
        color: white;
      }

      .saino-public-section {
        margin-top: 14px;
        padding: 14px;
        border: 1px solid var(--saino-border, #e5e7eb);
        border-radius: 12px;
        background: var(--saino-surface, #fff);
      }

      .saino-public-section h3 {
        margin: 0 0 12px;
        font-size: 17px;
      }

      .saino-public-post {
        margin-top: 12px;
        padding: 14px;
        border: 1px solid var(--saino-border, #e5e7eb);
        border-radius: 12px;
        overflow-wrap: anywhere;
      }

      .saino-public-post p {
        white-space: pre-wrap;
        line-height: 1.5;
      }

      .saino-public-post-media {
        width: 100%;
        max-height: 420px;
        overflow: hidden;
        border-radius: 9px;
        background: var(--saino-muted, #eee);
      }

      .saino-public-post-media img {
        display: block;
        max-height: 420px;
      }

      .saino-public-muted {
        color: var(--saino-muted-text, #777);
        font-size: 13px;
      }

      .saino-public-loading,
      .saino-public-error,
      .saino-public-empty {
        padding: 22px 12px;
        text-align: center;
      }

      .saino-public-line {
        padding: 9px 0;
        border-bottom: 1px solid var(--saino-border, #eee);
      }

      .saino-public-line:last-child {
        border-bottom: 0;
      }

      @media (max-width: 520px) {
        .saino-public-cover {
          height: 150px;
        }

        .saino-public-content {
          padding: 10px;
        }
      }
    `;

    document.head.appendChild(style);

    overlay = document.createElement("div");
    overlay.id = "saino-public-profile-overlay";
    overlay.hidden = true;

    overlay.innerHTML = `
      <main class="saino-public-shell" role="dialog"
        aria-modal="true"
        aria-label="${tr("Public profile", "सार्वजनिक प्रोफाइल")}">

        <header class="saino-public-header">
          <button type="button"
            data-public-action="back"
            aria-label="${tr("Back", "पछाडि")}">←</button>

          <h2>${tr("Profile", "प्रोफाइल")}</h2>

          <button type="button"
            data-public-action="refresh">
            ${tr("Refresh", "रिफ्रेस")}
          </button>
        </header>

        <div class="saino-public-content"
          data-public-content
          aria-live="polite">
        </div>
      </main>
    `;

    document.body.appendChild(overlay);

    overlay.addEventListener("click", handleClick);

    return overlay;
  }

  function content() {
    return overlay?.querySelector("[data-public-content]");
  }

  function renderLoading() {
    if (!content()) return;

    content().innerHTML = `
      <div class="saino-public-loading">
        ${tr("Loading profile…", "प्रोफाइल लोड हुँदैछ…")}
      </div>`;
  }

  async function loadProfile(userId, token) {
    const profileAPI = PROFILE();
    const postsAPI = POSTS();
    const friendsAPI = FRIENDS();

    if (!profileAPI || !postsAPI || !friendsAPI) {
      throw new Error(
        tr(
          "A required Saino service is unavailable.",
          "आवश्यक Saino सेवा उपलब्ध छैन।"
        )
      );
    }

    const [profileResult, postsResult, relationResult] =
      await Promise.all([
        profileAPI.getProfileById(userId),
        postsAPI.getUserPosts(userId, { limit: 50 }),
        friendsAPI.getRelationshipStatuses([userId])
      ]);

    if (token !== requestToken) return;

    if (!profileResult) {
      throw new Error(
        tr(
          "This profile is unavailable or cannot be viewed.",
          "यो प्रोफाइल उपलब्ध छैन वा हेर्न अनुमति छैन।"
        )
      );
    }

    profile = profileResult;
    posts = unwrap(postsResult) || [];

    const relations = unwrap(relationResult) || {};
    relationship = relations[userId] || {
      state: "none",
      requestId: null,
      following: false,
      blocked: false
    };

    const optionalResults = await Promise.all([
      profileAPI.getProfileBirthday(userId).catch(error => {
        console.warn("Public birthday unavailable:", error);
        return null;
      }),

      profileAPI.getProfileExperiences(userId).catch(error => {
        console.warn("Public experiences unavailable:", error);
        return [];
      })
    ]);

    if (token !== requestToken) return;

    birthday = optionalResults[0];
    experiences = Array.isArray(optionalResults[1])
      ? optionalResults[1]
      : [];
  }

  function renderRelationship() {
    const state = relationship?.state || "none";

    if (state === "friend") {
      return `
        <button class="saino-public-action"
          type="button" disabled>
          ${tr("Friends", "साथी हुनुहुन्छ")}
        </button>

        <button class="saino-public-action primary"
          type="button"
          data-public-action="message"
          ${busy ? "disabled" : ""}>
          ${tr("Message", "मेसेज")}
        </button>`;
    }

    if (state === "pending_sent") {
      return `
        <button class="saino-public-action"
          type="button"
          data-public-action="cancel-request"
          ${busy ? "disabled" : ""}>
          ${tr("Cancel request", "Request रद्द गर्नुहोस्")}
        </button>`;
    }

    if (state === "pending_received") {
      return `
        <button class="saino-public-action primary"
          type="button"
          data-public-action="accept-request"
          ${busy ? "disabled" : ""}>
          ${tr("Accept request", "Request स्वीकार गर्नुहोस्")}
        </button>

        <button class="saino-public-action"
          type="button"
          data-public-action="reject-request"
          ${busy ? "disabled" : ""}>
          ${tr("Decline", "अस्वीकार")}
        </button>`;
    }

    if (state === "blocked" || relationship?.blocked) {
      return `
        <button class="saino-public-action" type="button" disabled>
          ${tr("Unavailable", "उपलब्ध छैन")}
        </button>`;
    }

    return `
      <button class="saino-public-action primary"
        type="button"
        data-public-action="send-request"
        ${busy ? "disabled" : ""}>
        ${tr("Add friend", "साथी बनाउनुहोस्")}
      </button>`;
  }

  function formatDate(value) {
    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    return new Intl.DateTimeFormat(
      english() ? "en" : "ne",
      { dateStyle: "medium" }
    ).format(date);
  }

  function renderBirthday() {
    if (!birthday?.birthMonth || !birthday?.birthDay) {
      return "";
    }

    const date = new Date(
      2000,
      birthday.birthMonth - 1,
      birthday.birthDay
    );

    return `
      <div class="saino-public-line">
        <strong>${tr("Birthday", "जन्मदिन")}</strong>
        <div>${esc(date.toLocaleDateString(
          english() ? "en" : "ne",
          { month: "long", day: "numeric" }
        ))}</div>
      </div>`;
  }

  function renderExperiences() {
    if (!experiences.length) return "";

    return experiences.map(item => {
      const title = item.roleTitle || "";
      const organization = item.organizationName || "";

      const dates = [
        formatDate(item.startDate),
        item.isCurrent
          ? tr("Present", "हालसम्म")
          : formatDate(item.endDate)
      ].filter(Boolean).join(" – ");

      return `
        <div class="saino-public-line">
          <strong>${esc(title)}</strong>
          <div>${esc(organization)}</div>
          ${dates
            ? `<div class="saino-public-muted">${esc(dates)}</div>`
            : ""}
          ${item.description
            ? `<p>${esc(item.description)}</p>`
            : ""}
        </div>`;
    }).join("");
  }

  function renderPost(post) {
    const media = safeURL(post.mediaUrl);
    const isImage = String(post.mediaType || "")
      .startsWith("image/");

    return `
      <article class="saino-public-post">
        <div class="saino-public-muted">
          ${esc(formatDate(post.createdAt))}
        </div>

        ${post.text
          ? `<p>${esc(post.text)}</p>`
          : ""}

        ${media && isImage
          ? `
            <div class="saino-public-post-media">
              <img src="${esc(media)}"
                alt="${tr("Post image", "पोस्टको फोटो")}"
                loading="lazy"
                referrerpolicy="no-referrer">
            </div>`
          : ""}

        <div class="saino-public-muted">
          ${Number(post.commentCount || 0)}
          ${tr("comments", "टिप्पणी")}
        </div>
      </article>`;
  }

  function render() {
    if (!profile || !content()) return;

    const name =
      profile.name ||
      [profile.firstName, profile.lastName]
        .filter(Boolean)
        .join(" ") ||
      tr("Saino member", "Saino सदस्य");

    const avatar = profile.avatar || "";
    const cover = profile.cover || "";

    content().innerHTML = `
      <section>
        ${image(cover, "saino-public-cover", "")}

        ${image(
          avatar,
          "saino-public-avatar",
          initials(name)
        )}

        <div class="saino-public-identity">
          <h3>${esc(name)}</h3>

          ${profile.bio
            ? `<p>${esc(profile.bio)}</p>`
            : ""}

          ${profile.location
            ? `<p>${esc(profile.location)}</p>`
            : ""}

          <div class="saino-public-actions">
            ${renderRelationship()}
          </div>
        </div>
      </section>

      ${(birthday || experiences.length)
        ? `
          <section class="saino-public-section">
            <h3>${tr("About", "विवरण")}</h3>
            ${renderBirthday()}
            ${renderExperiences()}
          </section>`
        : ""}

      <section class="saino-public-section">
        <h3>${tr("Posts", "पोस्टहरू")}</h3>

        ${posts.length
          ? posts.map(renderPost).join("")
          : `
            <div class="saino-public-empty">
              ${tr("No visible posts.", "देखाउन मिल्ने पोस्ट छैन।")}
            </div>`
        }
      </section>
    `;
  }

  async function refresh() {
    if (!activeUserId) return false;

    const token = ++requestToken;

    profile = null;
    posts = [];
    relationship = null;
    birthday = null;
    experiences = [];

    renderLoading();

    try {
      await loadProfile(activeUserId, token);

      if (token !== requestToken) return false;

      render();
      return true;

    } catch (error) {
      if (token !== requestToken) return false;

      content().innerHTML = `
        <div class="saino-public-error">
          ${esc(error?.message ||
            tr("Could not load profile.", "प्रोफाइल लोड भएन।"))}
        </div>`;

      return false;
    }
  }

  async function runRelationshipAction(action) {
    if (busy || !activeUserId) return;

    const friends = FRIENDS();
    if (!friends) return;

    busy = true;
    render();

    try {
      let result;

      if (action === "send-request") {
        result = await friends.sendFriendRequest(activeUserId);
      } else if (action === "cancel-request") {
        result = await friends.cancelFriendRequest(
          relationship?.requestId
        );
      } else if (action === "accept-request") {
        result = await friends.respondToFriendRequest(
          relationship?.requestId,
          "accepted"
        );
      } else if (action === "reject-request") {
        result = await friends.respondToFriendRequest(
          relationship?.requestId,
          "rejected"
        );
      }

      unwrap(result);

      showMessage(
        action === "send-request"
          ? tr("Friend request sent.", "Friend Request पठाइयो।")
          : action === "accept-request"
            ? tr("Friend request accepted.", "Friend Request स्वीकार भयो।")
            : action === "reject-request"
              ? tr("Friend request declined.", "Friend Request अस्वीकार भयो।")
              : tr("Friend request cancelled.", "Friend Request रद्द भयो।")
      );

      await refresh();

    } catch (error) {
      showMessage(
        error?.message ||
        tr("Could not update friendship.", "साथीको अवस्था परिवर्तन भएन।"),
        "error"
      );

      await refresh();

    } finally {
      busy = false;
      if (profile) render();
    }
  }

  /* -------------------------------------------------------
     OPEN DIRECT MESSAGE — ACCEPTED FRIENDS ONLY
  ------------------------------------------------------- */

  async function openFriendMessage() {
    if (busy || !activeUserId) return false;

    if (relationship?.state !== "friend") {
      showMessage(
        tr(
          "Messaging is available after becoming friends.",
          "साथी बनेपछि मात्र मेसेज गर्न मिल्छ।"
        ),
        "error"
      );
      return false;
    }

    const messenger = global.KSKSupabaseMessages;
    const chatList = global.SainoChatList;

    if (
      typeof messenger?.createDirectChat !== "function" ||
      typeof chatList?.openConversation !== "function"
    ) {
      showMessage(
        tr(
          "Messaging service is not ready. Please try again.",
          "मेसेज सेवा तयार छैन। फेरि प्रयास गर्नुहोस्।"
        ),
        "error"
      );
      return false;
    }

    busy = true;
    render();

    try {
      const result = await messenger.createDirectChat(activeUserId);
      const conversationId = unwrap(result);

      if (!conversationId) {
        throw new Error(
          tr(
            "Could not create the conversation.",
            "कुराकानी सुरु गर्न सकिएन।"
          )
        );
      }

      /*
       * Supabase RPC checks friendship and returns
       * the existing or newly created direct conversation.
       */
      global.SainoNavigation?.go?.("chats");

      const opened = await chatList.openConversation(
        String(conversationId)
      );

      if (!opened) {
        throw new Error(
          tr(
            "Conversation was created but could not be opened. Please refresh your chats.",
            "कुराकानी बनेको छ तर खोल्न सकिएन। Chat सूची Refresh गर्नुहोस्।"
          )
        );
      }

      return true;

    } catch (error) {
      showMessage(
        error?.message ||
          tr(
            "Could not open the conversation.",
            "मेसेज खोल्न सकिएन।"
          ),
        "error"
      );

      return false;

    } finally {
      busy = false;
      if (activeUserId && profile) render();
    }
  }

  async function handleClick(event) {
    const button = event.target.closest("[data-public-action]");
    if (!button || !overlay?.contains(button)) return;

    event.preventDefault();

    const action = button.dataset.publicAction;

    if (action === "back") {
      close();
      return;
    }

    if (action === "refresh") {
      await refresh();
      return;
    }

    if (action === "message") {
      await openFriendMessage();
      return;
    }

    if (
      [
        "send-request",
        "cancel-request",
        "accept-request",
        "reject-request"
      ].includes(action)
    ) {
      await runRelationshipAction(action);
    }
  }

  async function open(userId, options = {}) {
    const id = String(userId || "").trim();

    if (!id) return false;

    if (id === currentUserId()) {
      global.SainoProfileUI?.open?.();
      return true;
    }

    ensureOverlay();

    activeUserId = id;
    overlay.hidden = false;

    document.body.classList.add("saino-public-profile-open");

    global.SainoNavigation?.setActive?.("profile");

    await refresh();

    return true;
  }

  function close() {
    requestToken++;
    activeUserId = "";
    busy = false;

    if (overlay) overlay.hidden = true;

    document.body.classList.remove(
      "saino-public-profile-open"
    );

    global.SainoNavigation?.refresh?.();

    return true;
  }

  function back() {
    return close();
  }

  global.SainoPublicProfileUI = Object.freeze({
    open,
    close,
    back,
    refresh,
    isOpen: () => Boolean(
      overlay && !overlay.hidden
    ),
    getUserId: () => activeUserId
  });

  global.addEventListener("saino:language-change", () => {
    if (activeUserId && profile) render();
  });

  global.addEventListener("ksk:language-change", () => {
    if (activeUserId && profile) render();
  });

  global.addEventListener("ksk:auth-change", event => {
    if (!event.detail?.user && activeUserId) {
      close();
    }
  });

  console.info("Saino Public Profile UI loaded.");

})(window);
