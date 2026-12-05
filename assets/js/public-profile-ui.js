
/* =========================================================
   SAINO — PUBLIC PROFILE UI
   Public profile • Visible posts • Friend requests
   Birthday • Work / Study • Friend-only messaging
   Post Likes • Comments • Commenter profiles
   Uses existing Supabase adapters and database RLS.
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoPublicProfileUI) return;

  const PROFILE = () => global.KSKSupabaseProfile;
  const POSTS = () => global.KSKSupabasePosts;
  const FRIENDS = () => global.KSKSupabaseFriends;
  const AUTH = () => global.KSKSupabaseAuth;
  const INTERACTIONS = () => global.KSKSupabasePostInteractions;

  let overlay = null;
  let profile = null;
  let posts = [];
  let relationship = null;
  let birthday = null;
  let experiences = [];
  let activeUserId = "";
  let requestToken = 0;
  let busy = false;
  let postStates = Object.create(null);

  const commentsCache = new Map();
  const openCommentPosts = new Set();
  const pendingPostActions = new Set();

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

  /* =======================================================
     PROFILE OVERLAY
  ======================================================= */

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

      /* POST ACTIONS */

      .saino-public-post-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 10px;
        padding-top: 8px;
        border-top: 1px solid var(--saino-border, #e8ecef);
      }

      .saino-public-post-actions button {
        flex: 1 1 0;
        min-width: 0;
        min-height: 38px;
        border: 0;
        border-radius: 9px;
        background: transparent;
        color: inherit;
        font: inherit;
        cursor: pointer;
      }

      .saino-public-post-actions button.is-active {
        color: var(--saino-primary, #0755d9);
        background: var(--saino-surface-soft, rgba(7,85,217,.08));
        font-weight: 700;
      }

      .saino-public-post-actions button:disabled {
        opacity: .55;
        cursor: wait;
      }

      /* COMMENTS */

      .saino-public-comments-panel {
        margin-top: 10px;
        padding-top: 10px;
        border-top: 1px solid var(--saino-border, #e8ecef);
      }

      .saino-public-comments-panel[hidden] {
        display: none !important;
      }

      .saino-public-comments-list {
        display: grid;
        gap: 8px;
        margin-bottom: 10px;
      }

      .saino-public-comment {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        padding: 9px 10px;
        border-radius: 9px;
        background: var(--saino-surface-soft, #f5f7f8);
      }

      .saino-public-comment-main {
        flex: 1;
        min-width: 0;
      }

      .saino-public-comment-author {
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--saino-primary, #0755d9);
        font: inherit;
        font-weight: 700;
        cursor: pointer;
      }

      .saino-public-comment-text {
        margin: 4px 0 0;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }

      .saino-public-comment-delete {
        border: 0;
        background: transparent;
        color: var(--saino-muted-text, #777);
        cursor: pointer;
      }

      .saino-public-comment-form {
        display: flex;
        align-items: flex-end;
        gap: 8px;
      }

      .saino-public-comment-form textarea {
        flex: 1;
        min-width: 0;
        min-height: 40px;
        max-height: 110px;
        resize: vertical;
        padding: 9px 10px;
        border: 1px solid var(--saino-border, #ddd);
        border-radius: 9px;
        background: var(--saino-surface, #fff);
        color: inherit;
        font: inherit;
      }

      .saino-public-comment-form button {
        min-height: 40px;
        padding: 8px 12px;
        border: 0;
        border-radius: 9px;
        background: var(--saino-primary, #0755d9);
        color: #fff;
        font: inherit;
        cursor: pointer;
      }

      .saino-public-comment-form button:disabled {
        opacity: .55;
        cursor: wait;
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
    overlay.addEventListener("submit", handleCommentSubmit);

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

  /* =======================================================
     LOAD PROFILE + POST INTERACTION STATES
  ======================================================= */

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
    postStates = Object.create(null);
    commentsCache.clear();
    openCommentPosts.clear();

    const interactionAPI = INTERACTIONS();

    if (
      posts.length &&
      typeof interactionAPI?.getPostStates === "function"
    ) {
      const stateResult = await interactionAPI.getPostStates(
        posts.map(post => String(post.id))
      );

      if (token !== requestToken) return;

      if (stateResult?.ok && stateResult.data) {
        postStates = stateResult.data;
      } else {
        console.warn(
          "Public profile reactions could not be loaded:",
          stateResult?.message || "Unavailable."
        );
      }
    }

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

  /* =======================================================
     FRIENDSHIP ACTIONS
  ======================================================= */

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

  /* =======================================================
     POST LIKE / COMMENT RENDERING
  ======================================================= */

  function getPostState(postId) {
    return postStates[String(postId)] || {
      likes: 0,
      liked: false,
      myReaction: null,
      reactionCounts: {},
      saved: false
    };
  }

  function renderPost(post) {
    const postId = String(post.id || "");
    const media = safeURL(post.mediaUrl);
    const isImage = String(post.mediaType || "")
      .startsWith("image/");
    const state = getPostState(postId);

    return `
      <article class="saino-public-post"
        data-public-post-id="${esc(postId)}">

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

        <div class="saino-public-post-actions">

          <button type="button"
            data-public-action="like-post"
            data-post-id="${esc(postId)}"
            class="${state.myReaction ? "is-active" : ""}"
            aria-pressed="${String(Boolean(state.myReaction))}">
            ${state.myReaction || "🌹"}
            ${tr("Like", "मन पर्यो")}
            <span data-public-like-count>
              ${Number(state.likes || 0)}
            </span>
          </button>

          <button type="button"
            data-public-action="toggle-comments"
            data-post-id="${esc(postId)}"
            aria-expanded="false">
            💬 ${tr("Comments", "टिप्पणी")}
            <span data-public-comment-count>
              ${Number(post.commentCount || 0)}
            </span>
          </button>

        </div>

        <section class="saino-public-comments-panel"
          data-public-comments-panel
          hidden>

          <div class="saino-public-comments-list"
            data-public-comments-list>
            <p class="saino-public-muted">
              ${tr(
                "Open comments to load them.",
                "टिप्पणी हेर्न खोल्नुहोस्।"
              )}
            </p>
          </div>

          <form class="saino-public-comment-form"
            data-public-comment-form
            data-post-id="${esc(postId)}">

            <textarea
              name="comment"
              rows="1"
              maxlength="5000"
              required
              placeholder="${tr(
                "Write a comment…",
                "टिप्पणी लेख्नुहोस्…"
              )}">
            </textarea>

            <button type="submit">
              ${tr("Send", "पठाउनुहोस्")}
            </button>

          </form>
        </section>

      </article>`;
  }

  function findPostArticle(postId) {
    const id = String(postId || "");

    return [
      ...(overlay?.querySelectorAll("[data-public-post-id]") || [])
    ].find(article =>
      article.dataset.publicPostId === id
    ) || null;
  }

  function updatePostInteractionUI(postId) {
    const id = String(postId || "");
    const article = findPostArticle(id);

    if (!article) return;

    const state = getPostState(id);

    const like = article.querySelector(
      '[data-public-action="like-post"]'
    );

    if (like) {
      like.classList.toggle(
        "is-active",
        Boolean(state.myReaction)
      );

      like.setAttribute(
        "aria-pressed",
        String(Boolean(state.myReaction))
      );

      like.innerHTML =
        `${esc(state.myReaction || "🌹")} ` +
        `${tr("Like", "मन पर्यो")} ` +
        `<span data-public-like-count>` +
        `${Number(state.likes || 0)}</span>`;
    }

    const post = posts.find(item =>
      String(item.id) === id
    );

    const count = article.querySelector(
      "[data-public-comment-count]"
    );

    if (count && post) {
      count.textContent = String(
        Number(post.commentCount || 0)
      );
    }
  }

  /* =======================================================
     COMMENT LIST + COMMENTER PROFILE LINKS
  ======================================================= */

  function renderPostComments(postId, comments) {
    const host = findPostArticle(postId)?.querySelector(
      "[data-public-comments-list]"
    );

    if (!host) return;

    if (!comments.length) {
      host.innerHTML = `
        <p class="saino-public-muted">
          ${tr("No comments yet.", "अहिलेसम्म टिप्पणी छैन।")}
        </p>`;
      return;
    }

    const me = currentUserId();

    host.innerHTML = comments.map(comment => {
      const authorId = String(comment.userId || "");
      const own = authorId && authorId === me;

      return `
        <div class="saino-public-comment"
          data-public-comment-id="${esc(comment.id)}">

          <div class="saino-public-comment-main">

            <button type="button"
              class="saino-public-comment-author"
              data-public-action="commenter-profile"
              data-user-id="${esc(authorId)}"
              ${authorId ? "" : "disabled"}>
              ${esc(
                comment.author ||
                tr("Saino member", "Saino सदस्य")
              )}
            </button>

            <p class="saino-public-comment-text">
              ${esc(comment.text)}
            </p>

          </div>

          ${own ? `
            <button type="button"
              class="saino-public-comment-delete"
              data-public-action="delete-comment"
              data-post-id="${esc(postId)}"
              data-comment-id="${esc(comment.id)}"
              aria-label="${tr(
                "Delete comment",
                "टिप्पणी मेटाउनुहोस्"
              )}">
              ×
            </button>
          ` : ""}

        </div>`;
    }).join("");
  }

  async function loadPostComments(postId, force = false) {
    const id = String(postId || "");
    const api = INTERACTIONS();

    if (!id || typeof api?.getComments !== "function") {
      throw new Error(
        tr(
          "Comment service is unavailable.",
          "टिप्पणी सेवा उपलब्ध छैन।"
        )
      );
    }

    if (!force && commentsCache.has(id)) {
      renderPostComments(id, commentsCache.get(id));
      return commentsCache.get(id);
    }

    const result = await api.getComments(
      id,
      { limit: 50 }
    );

    if (!result?.ok) {
      throw new Error(
        result?.message ||
        tr(
          "Could not load comments.",
          "टिप्पणी लोड गर्न सकिएन।"
        )
      );
    }

    const comments = Array.isArray(result.data)
      ? result.data
      : [];

    commentsCache.set(id, comments);
    renderPostComments(id, comments);

    return comments;
  }

  /* =======================================================
     REAL SUPABASE LIKE
  ======================================================= */

  async function togglePostLike(postId) {
    const id = String(postId || "");
    const api = INTERACTIONS();

    if (!id || typeof api?.toggleLike !== "function") {
      throw new Error(
        tr(
          "Like service is unavailable.",
          "Like सेवा उपलब्ध छैन।"
        )
      );
    }

    const result = await api.toggleLike(id);

    if (!result?.ok) {
      throw new Error(
        result?.message ||
        tr(
          "Could not update like.",
          "Like परिवर्तन गर्न सकिएन।"
        )
      );
    }

    postStates[id] = result.data || getPostState(id);

    updatePostInteractionUI(id);
  }

  /* =======================================================
     DELETE OWN COMMENT
  ======================================================= */

  async function deletePostComment(postId, commentId) {
    const id = String(postId || "");
    const comment = String(commentId || "");
    const api = INTERACTIONS();

    if (!api?.deleteComment) {
      throw new Error(
        tr(
          "Comment service is unavailable.",
          "टिप्पणी सेवा उपलब्ध छैन।"
        )
      );
    }

    if (!global.confirm(tr(
      "Delete this comment?",
      "यो टिप्पणी मेटाउने हो?"
    ))) {
      return;
    }

    const result = await api.deleteComment(comment);

    if (!result?.ok) {
      throw new Error(
        result?.message ||
        tr(
          "Could not delete comment.",
          "टिप्पणी मेटाउन सकिएन।"
        )
      );
    }

    const list = (commentsCache.get(id) || [])
      .filter(item => String(item.id) !== comment);

    commentsCache.set(id, list);
    renderPostComments(id, list);

    const post = posts.find(item =>
      String(item.id) === id
    );

    if (post) {
      post.commentCount = Math.max(
        0,
        Number(post.commentCount || 0) - 1
      );
    }

    updatePostInteractionUI(id);

    showMessage(
      tr("Comment deleted.", "टिप्पणी मेटियो।")
    );
  }

  /* =======================================================
     ADD COMMENT
  ======================================================= */

  async function handleCommentSubmit(event) {
    const form = event.target.closest(
      "[data-public-comment-form]"
    );

    if (!form || !overlay?.contains(form)) return;

    event.preventDefault();

    const postId = String(form.dataset.postId || "");
    const field = form.elements.comment;
    const value = String(field?.value || "").trim();

    if (!value) return;

    const key = `comment:${postId}`;

    if (pendingPostActions.has(key)) return;

    const submit = form.querySelector(
      'button[type="submit"]'
    );

    pendingPostActions.add(key);

    if (submit) submit.disabled = true;

    try {
      const api = INTERACTIONS();

      if (!api?.addComment) {
        throw new Error(
          tr(
            "Comment service is unavailable.",
            "टिप्पणी सेवा उपलब्ध छैन।"
          )
        );
      }

      const result = await api.addComment(
        postId,
        value
      );

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          tr(
            "Could not add comment.",
            "टिप्पणी पठाउन सकिएन।"
          )
        );
      }

      const list = commentsCache.get(postId) || [];

      list.push(result.data);

      commentsCache.set(
        postId,
        list.slice(-50)
      );

      renderPostComments(
        postId,
        commentsCache.get(postId)
      );

      const post = posts.find(item =>
        String(item.id) === postId
      );

      if (post) {
        post.commentCount =
          Number(post.commentCount || 0) + 1;
      }

      field.value = "";

      updatePostInteractionUI(postId);

      showMessage(
        tr("Comment added.", "टिप्पणी थपियो।")
      );

    } catch (error) {
      showMessage(
        error?.message ||
        tr(
          "Could not add comment.",
          "टिप्पणी पठाउन सकिएन।"
        ),
        "error"
      );

    } finally {
      pendingPostActions.delete(key);

      if (submit?.isConnected) {
        submit.disabled = false;
      }
    }
  }

  /* =======================================================
     REALTIME POST REACTION REFRESH
  ======================================================= */

  async function refreshPostState(postId) {
    const id = String(postId || "");
    const api = INTERACTIONS();

    if (!id || !api?.getPostStates) return;

    const result = await api.getPostStates([id]);

    if (result?.ok && result.data?.[id]) {
      postStates[id] = result.data[id];
      updatePostInteractionUI(id);
    }
  }

  /* =======================================================
     PROFILE RENDER
  ======================================================= */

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
              ${tr(
                "No visible posts.",
                "देखाउन मिल्ने पोस्ट छैन।"
              )}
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
            tr(
              "Could not load profile.",
              "प्रोफाइल लोड भएन।"
            ))}
        </div>`;

      return false;
    }
  }

  /* =======================================================
     FRIEND REQUEST ACTIONS
  ======================================================= */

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
          ? tr(
              "Friend request sent.",
              "Friend Request पठाइयो।"
            )
          : action === "accept-request"
            ? tr(
                "Friend request accepted.",
                "Friend Request स्वीकार भयो।"
              )
            : action === "reject-request"
              ? tr(
                  "Friend request declined.",
                  "Friend Request अस्वीकार भयो।"
                )
              : tr(
                  "Friend request cancelled.",
                  "Friend Request रद्द भयो।"
                )
      );

      await refresh();

    } catch (error) {
      showMessage(
        error?.message ||
        tr(
          "Could not update friendship.",
          "साथीको अवस्था परिवर्तन भएन।"
        ),
        "error"
      );

      await refresh();

    } finally {
      busy = false;

      if (profile) render();
    }
  }

  /* =======================================================
     OPEN DIRECT MESSAGE — ACCEPTED FRIENDS ONLY
  ======================================================= */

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
      const result = await messenger.createDirectChat(
        activeUserId
      );

      const conversationId = unwrap(result);

      if (!conversationId) {
        throw new Error(
          tr(
            "Could not create the conversation.",
            "कुराकानी सुरु गर्न सकिएन।"
          )
        );
      }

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

  /* =======================================================
     CLICK HANDLER
  ======================================================= */

  async function handleClick(event) {
    const button = event.target.closest(
      "[data-public-action]"
    );

    if (!button || !overlay?.contains(button)) return;

    event.preventDefault();

    const action = button.dataset.publicAction;

    /* LIKE */

    if (action === "like-post") {
      const postId = String(button.dataset.postId || "");
      const key = `like:${postId}`;

      if (pendingPostActions.has(key)) return;

      pendingPostActions.add(key);
      button.disabled = true;

      try {
        await togglePostLike(postId);

      } catch (error) {
        showMessage(
          error?.message ||
          tr(
            "Could not update like.",
            "Like परिवर्तन गर्न सकिएन।"
          ),
          "error"
        );

      } finally {
        pendingPostActions.delete(key);

        if (button.isConnected) {
          button.disabled = false;
        }
      }

      return;
    }

    /* OPEN / CLOSE COMMENTS */

    if (action === "toggle-comments") {
      const postId = String(button.dataset.postId || "");

      const panel = button
        .closest("[data-public-post-id]")
        ?.querySelector("[data-public-comments-panel]");

      if (!panel) return;

      const opening = panel.hidden;

      panel.hidden = !opening;

      button.setAttribute(
        "aria-expanded",
        String(opening)
      );

      if (opening) {
        openCommentPosts.add(postId);

        try {
          await loadPostComments(postId, true);

        } catch (error) {
          showMessage(
            error?.message ||
            tr(
              "Could not load comments.",
              "टिप्पणी लोड गर्न सकिएन।"
            ),
            "error"
          );
        }

      } else {
        openCommentPosts.delete(postId);
      }

      return;
    }

    /* COMMENT AUTHOR PROFILE */

    if (action === "commenter-profile") {
      const userId = String(button.dataset.userId || "");

      if (userId) {
        await open(userId);
      }

      return;
    }

    /* DELETE OWN COMMENT */

    if (action === "delete-comment") {
      await deletePostComment(
        button.dataset.postId,
        button.dataset.commentId
      );

      return;
    }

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

  /* =======================================================
     OPEN PROFILE
  ======================================================= */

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

    document.body.classList.add(
      "saino-public-profile-open"
    );

    global.SainoNavigation?.setActive?.("profile");

    await refresh();

    return true;
  }

  /* =======================================================
     CLOSE PROFILE
  ======================================================= */

  function close() {
    requestToken++;
    activeUserId = "";
    busy = false;

    postStates = Object.create(null);
    commentsCache.clear();
    openCommentPosts.clear();
    pendingPostActions.clear();

    if (overlay) {
      overlay.hidden = true;
    }

    document.body.classList.remove(
      "saino-public-profile-open"
    );

    global.SainoNavigation?.refresh?.();

    return true;
  }

  function back() {
    return close();
  }

  /* =======================================================
     PUBLIC API
  ======================================================= */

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

  /* =======================================================
     REALTIME REACTIONS
  ======================================================= */

  global.addEventListener(
    "ksk:post-interactions-change",
    event => {
      if (!activeUserId) return;

      const postId = String(
        event.detail?.postId || ""
      );

      if (
        !postId ||
        !posts.some(post => String(post.id) === postId)
      ) {
        return;
      }

      refreshPostState(postId).catch(error => {
        console.warn(
          "Public profile reaction refresh failed:",
          error
        );
      });
    }
  );

  /* =======================================================
     REALTIME COMMENTS
  ======================================================= */

  global.addEventListener(
    "ksk:posts-cloud-change",
    event => {
      if (
        !activeUserId ||
        event.detail?.action !== "comment-realtime"
      ) {
        return;
      }

      const postId = String(
        event.detail?.postId || ""
      );

      if (
        !postId ||
        !openCommentPosts.has(postId)
      ) {
        return;
      }

      commentsCache.delete(postId);

      loadPostComments(postId, true).catch(error => {
        console.warn(
          "Public profile comment realtime refresh failed:",
          error
        );
      });
    }
  );

  /* =======================================================
     LANGUAGE / AUTH EVENTS
  ======================================================= */

  global.addEventListener(
    "saino:language-change",
    () => {
      if (activeUserId && profile) render();
    }
  );

  global.addEventListener(
    "ksk:language-change",
    () => {
      if (activeUserId && profile) render();
    }
  );

  global.addEventListener(
    "ksk:auth-change",
    event => {
      if (!event.detail?.user && activeUserId) {
        close();
      }
    }
  );

  console.info("Saino Public Profile UI loaded.");

})(window);
