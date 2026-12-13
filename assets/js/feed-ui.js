
/* =========================================================
   SAINO FEED UI
   Feed Coordinator | Loading | Navigation | Events
   Offline-first feed cache
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoFeedUI) return;

  if (!global.SainoFeedRenderer || !global.SainoFeedPostEditor) {
    console.error("Saino Feed dependencies are missing.");
    return;
  }

  const ROOT = ".saino-conversation";
  const PAGE_SIZE = 20;
  const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

  const service = () => global.KSKSupabasePosts;
  const auth = () => global.KSKSupabaseAuth;

  const state = {
    view: "chats",
    userId: "",
    posts: [],
    loading: false,
    creating: false,
    editing: false,
    hasMore: true,
    cursor: "",
    selectedFile: null,
    requestId: 0
  };

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const t = (en, ne) => english() ? en : ne;

  const escape = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  function toast(message, error = false) {
    if (!message) return;

    let host = document.querySelector(
      ".saino-toast-container"
    );

    if (!host) {
      host = document.createElement("div");
      host.className = "saino-toast-container";
      host.setAttribute("aria-live", "polite");
      document.body.appendChild(host);
    }

    const item = document.createElement("div");

    item.className =
      `saino-toast ${error ? "error" : "success"}`;

    item.textContent = message;
    host.appendChild(item);

    global.setTimeout(() => {
      item.remove();

      if (!host.childElementCount) host.remove();
    }, 3000);
  }

  function getUserId() {
    const user = auth()?.getUser?.();

    if (user?.id) {
      state.userId = String(user.id);
    }

    return state.userId;
  }

  /* -------------------------------------------------------
     OFFLINE FEED CACHE
     Cache text and safe post metadata only.
     Signed media URLs and private media paths are excluded.
  ------------------------------------------------------- */

  function prepareOfflinePosts(items) {
    return (Array.isArray(items) ? items : [])
      .filter(post => post && post.id)
      .map(post => ({
        id: String(post.id),
        author: String(post.author || "सदस्य").slice(0, 120),
        authorId: String(post.authorId || ""),
        authorInitial: String(post.authorInitial || "स"),
        text: String(post.text || ""),
        mediaType: String(post.mediaType || ""),
        visibility: String(post.visibility || "public"),
        createdAt: post.createdAt || "",
        updatedAt: post.updatedAt || "",
        likes: Number(post.likes) || 0,
        liked: Boolean(post.liked),
        comments: [],
        commentCount: Math.max(0, Number(post.commentCount) || 0),
        reactionCounts: {}
      }));
  }

  async function restoreOfflineFeed() {
    const store = global.SainoOfflineStore;

    if (!store?.get) return [];

    try {
      const cached = await store.get("feed", "timeline");
      return prepareOfflinePosts(cached);
    } catch (error) {
      console.warn("Saino offline feed restore:", error);
      return [];
    }
  }

  async function saveOfflineFeed(items) {
    const store = global.SainoOfflineStore;

    if (!store?.put) return false;

    try {
      return await store.put(
        "feed",
        "timeline",
        prepareOfflinePosts(items)
      );
    } catch (error) {
      console.warn("Saino offline feed save:", error);
      return false;
    }
  }

  function mediaURL(value) {
    try {
      const url = new URL(value, location.href);

      return ["https:", "http:"].includes(url.protocol)
        ? url.href
        : "";
    } catch (_) {
      return "";
    }
  }

  function date(value) {
    const parsed = new Date(value);

    if (!Number.isFinite(parsed.getTime())) return "";

    try {
      return new Intl.DateTimeFormat(
        english() ? "en" : "ne",
        {
          dateStyle: "medium",
          timeStyle: "short"
        }
      ).format(parsed);
    } catch (_) {
      return parsed.toLocaleString();
    }
  }

  function privacy(value) {
    const labels = {
      public: t("Public", "सबैले"),
      friends: t("Friends", "साथीहरू"),
      only_me: t("Only me", "मात्र म")
    };

    return labels[value] || labels.public;
  }

  function openProfile(user) {
    if (!user) return;

    const id = String(user);

    if (global.SainoNavigation?.openPublicProfile) {
      const result =
        global.SainoNavigation.openPublicProfile(id);

      if (result !== false) return;
    }

    if (global.SainoPublicProfileUI?.open) {
      global.SainoPublicProfileUI.open(id);
      return;
    }

    toast(
      t("Profile is unavailable.", "प्रोफाइल उपलब्ध छैन।"),
      true
    );
  }

  function closePhotoViewer(dialog = null) {
    const viewer = dialog ||
      document.querySelector(".saino-feed-photo-viewer");

    if (!viewer) return;

    if (viewer.open) viewer.close();

    viewer.remove();
  }

  function openPhotoViewer(source, alt = "") {
    const src = mediaURL(source);

    if (!src) return;

    closePhotoViewer();

    const viewer = document.createElement("dialog");
    viewer.className = "saino-feed-photo-viewer";

    viewer.style.cssText = `
      position:fixed;
      inset:0;
      width:100vw;
      height:100dvh;
      max-width:none;
      max-height:none;
      margin:0;
      padding:0;
      border:0;
      border-radius:0;
      background:#000;
      color:#fff;
      overflow:hidden;
    `;

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.textContent = "×";
    closeButton.setAttribute(
      "aria-label",
      t("Close photo", "फोटो बन्द गर्नुहोस्")
    );

    closeButton.style.cssText = `
      position:absolute;
      top:max(14px, env(safe-area-inset-top));
      right:16px;
      z-index:2;
      width:44px;
      height:44px;
      border:0;
      border-radius:50%;
      background:rgba(40,40,40,.8);
      color:#fff;
      font-size:30px;
      cursor:pointer;
    `;

    const image = document.createElement("img");
    image.src = src;
    image.alt = alt;
    image.draggable = false;
    image.decoding = "async";

    image.style.cssText = `
      display:block;
      width:100%;
      height:100%;
      object-fit:contain;
      background:#000;
    `;

    viewer.append(closeButton, image);
    document.body.appendChild(viewer);

    closeButton.addEventListener("click", () => {
      closePhotoViewer(viewer);
    });

    viewer.addEventListener("click", event => {
      if (event.target === viewer) {
        closePhotoViewer(viewer);
      }
    });

    viewer.addEventListener("cancel", event => {
      event.preventDefault();
      closePhotoViewer(viewer);
    });

    viewer.addEventListener("close", () => viewer.remove());

    viewer.showModal();
  }

  function closeDialog() {
    const dialog = document.querySelector(
      ".saino-feed-dialog"
    );

    if (!dialog) return;

    if (dialog.open) dialog.close();

    dialog.remove();
  }

  function openDialog(title, content, actions) {
    closeDialog();

    const dialog = document.createElement("dialog");
    dialog.className = "saino-feed-dialog";

    dialog.innerHTML = `
      <style>
        .saino-feed-dialog {
          box-sizing:border-box;
          width:min(520px,calc(100% - 24px));
          max-width:520px;
          max-height:88dvh;
          margin:auto;
          padding:0;
          overflow:auto;
          border:1px solid var(--saino-border);
          border-radius:var(--saino-radius-lg);
          background:var(--saino-surface);
          color:var(--saino-text);
          box-shadow:var(--saino-shadow-lg);
          font-family:inherit;
        }

        .saino-feed-dialog::backdrop {
          background:rgb(0 0 0 / 55%);
          backdrop-filter:blur(3px);
        }

        .saino-dialog-inner {
          display:flex;
          flex-direction:column;
          min-width:0;
        }

        .saino-dialog-heading {
          position:sticky;
          top:0;
          z-index:2;
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:var(--saino-space-3);
          padding:15px 17px;
          border-bottom:1px solid var(--saino-border);
          background:var(--saino-surface);
        }

        .saino-dialog-heading h2 {
          margin:0;
          color:var(--saino-text);
          font-size:17px;
          font-weight:750;
        }

        .saino-dialog-close {
          display:grid;
          width:36px;
          height:36px;
          flex:0 0 36px;
          place-items:center;
          padding:0;
          border:0;
          border-radius:var(--saino-radius-full);
          background:var(--saino-surface-muted);
          color:var(--saino-text);
          font-size:24px;
          cursor:pointer;
        }

        .saino-dialog-content {
          min-width:0;
          padding:17px;
          color:var(--saino-text);
        }

        .saino-dialog-content p {
          margin:0;
          line-height:1.6;
        }

        .saino-dialog-content label {
          display:flex;
          flex-direction:column;
          gap:var(--saino-space-2);
          margin-bottom:15px;
          color:var(--saino-text);
          font-size:13px;
          font-weight:650;
        }

        .saino-dialog-content textarea,
        .saino-dialog-content select,
        .saino-dialog-content input {
          box-sizing:border-box;
          width:100%;
          min-width:0;
          min-height:42px;
          padding:10px 12px;
          border:1px solid var(--saino-border);
          border-radius:var(--saino-radius-sm);
          outline:none;
          background:var(--saino-surface-muted);
          color:var(--saino-text);
          font:inherit;
        }

        .saino-dialog-content textarea {
          min-height:110px;
          resize:vertical;
        }

        .saino-dialog-content input[type="range"] {
          padding:0;
          accent-color:var(--saino-primary);
        }

        .saino-dialog-actions {
          position:sticky;
          bottom:0;
          display:flex;
          justify-content:flex-end;
          flex-wrap:wrap;
          gap:var(--saino-space-2);
          padding:13px 17px;
          border-top:1px solid var(--saino-border);
          background:var(--saino-surface);
        }

        .saino-dialog-actions button {
          min-height:42px;
          padding:9px 16px;
          border:1px solid var(--saino-primary);
          border-radius:var(--saino-radius-sm);
          background:var(--saino-primary);
          color:var(--saino-text-inverse);
          font:inherit;
          font-size:13px;
          font-weight:700;
          cursor:pointer;
        }

        .saino-dialog-actions button.secondary {
          border:1px solid var(--saino-border);
          background:var(--saino-surface-muted);
          color:var(--saino-text);
        }

        .saino-dialog-actions button.danger {
          border-color:var(--saino-danger);
          background:var(--saino-danger);
          color:var(--saino-text-inverse);
        }

        .saino-dialog-actions button:disabled {
          opacity:.55;
          cursor:not-allowed;
        }

        .saino-crop-stage {
          display:flex;
          width:100%;
          min-height:180px;
          align-items:center;
          justify-content:center;
          overflow:hidden;
          border-radius:var(--saino-radius-md);
          background:#171b19;
        }

        .saino-crop-window {
          position:relative;
          flex:0 0 auto;
          max-width:100%;
          overflow:hidden;
          border:2px solid #fff;
          border-radius:3px;
          background:#171b19;
          touch-action:none;
          user-select:none;
          cursor:grab;
        }

        .saino-crop-window:active {
          cursor:grabbing;
        }

        .saino-crop-window img {
          position:absolute;
          display:block;
          max-width:none;
          max-height:none;
          pointer-events:none;
          user-select:none;
        }

        .saino-crop-controls {
          display:grid;
          grid-template-columns:1fr;
          gap:var(--saino-space-3);
          margin-top:16px;
        }

        .saino-crop-controls label {
          margin:0;
        }

        .saino-crop-controls p {
          margin:0;
          color:var(--saino-text-muted);
          font-size:12px;
          line-height:1.5;
        }

        @media(max-width:480px) {
          .saino-feed-dialog {
            width:calc(100% - 16px);
            max-height:92dvh;
            border-radius:var(--saino-radius-md);
          }

          .saino-dialog-content {
            padding:13px;
          }

          .saino-crop-stage {
            min-height:150px;
          }

          .saino-dialog-actions button {
            flex:1 1 auto;
          }
        }
      </style>

      <div class="saino-dialog-inner">
        <div class="saino-dialog-heading">
          <h2>${escape(title)}</h2>

          <button
            type="button"
            class="saino-dialog-close"
            data-dialog-close
            aria-label="${t("Close", "बन्द गर्नुहोस्")}"
          >×</button>
        </div>

        <div class="saino-dialog-content">
          ${content}
        </div>

        <div class="saino-dialog-actions">
          ${actions}
        </div>
      </div>
    `;

    document.body.appendChild(dialog);

    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      closeDialog();
    });

    dialog.addEventListener("click", event => {
      if (event.target === dialog) closeDialog();
    });

    dialog.querySelector(
      "[data-dialog-close]"
    ).addEventListener("click", closeDialog);

    dialog.showModal();

    return dialog;
  }

  function confirmAction(message, title) {
    return new Promise(resolve => {
      let settled = false;

      const finish = value => {
        if (settled) return;

        settled = true;
        closeDialog();
        resolve(value);
      };

      const dialog = openDialog(
        title || t("Confirm", "पुष्टि गर्नुहोस्"),
        `<p>${escape(message)}</p>`,
        `
          <button
            type="button"
            class="secondary"
            data-cancel
          >${t("Cancel", "रद्द गर्नुहोस्")}</button>

          <button
            type="button"
            class="danger"
            data-confirm
          >${t("Confirm", "पुष्टि गर्नुहोस्")}</button>
        `
      );

      dialog.querySelector(
        "[data-cancel]"
      ).addEventListener("click", () => finish(false));

      dialog.querySelector(
        "[data-confirm]"
      ).addEventListener("click", () => finish(true));

      dialog.addEventListener(
        "close",
        () => finish(false),
        { once: true }
      );
    });
  }

  function renderPost(post, index) {
    return global.SainoFeedRenderer.renderPost(
      post,
      index,
      {
        userId: state.userId,
        t,
        escape,
        mediaURL,
        date,
        privacy
      }
    );
  }

  function renderFeed() {
    global.SainoFeedRenderer.renderFeed({
      ROOT,
      t,
      loading: state.loading,
      posts: state.posts,
      hasMore: state.hasMore,
      selectedFile: state.selectedFile,
      showPreview: editor.showPreview,
      renderPost
    });
  }

  /* -------------------------------------------------------
     LOAD FEED — OFFLINE FIRST
  ------------------------------------------------------- */

  async function loadFeed(append = false, preserveExisting = false) {
    const api = service();

    if (!api?.getFeed || state.loading) return;

    state.loading = true;
    const token = ++state.requestId;

    if (!append && !preserveExisting) {
      state.cursor = "";
      state.hasMore = true;
    }

    if (!append && !state.posts.length) {
      const cachedPosts = await restoreOfflineFeed();

      if (token !== state.requestId) return;

      if (cachedPosts.length) {
        state.posts = cachedPosts;
        state.cursor =
          cachedPosts[cachedPosts.length - 1]?.createdAt || "";
        state.hasMore = false;

        if (state.view === "feed") renderFeed();
      }
    }

    if (global.navigator?.onLine === false) {
      if (!state.posts.length) {
        state.cursor = "";
        state.hasMore = false;
      }

      state.loading = false;

      if (state.view === "feed") renderFeed();
      return;
    }

    if (state.view === "feed") renderFeed();

    try {
      const result = await api.getFeed({
        limit: PAGE_SIZE,
        ...(append && state.cursor
          ? { before: state.cursor }
          : {})
      });

      if (token !== state.requestId) return;

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          t("Could not load feed.", "फिड लोड गर्न सकिएन।")
        );
      }

      const batch = Array.isArray(result.data)
        ? result.data
        : [];

      if (append) {
        const seen = new Set(
          state.posts.map(post => String(post.id))
        );

        const fresh = batch.filter(
          post => !seen.has(String(post.id))
        );

        state.posts = [...state.posts, ...fresh];
      } else {
        state.posts = batch;
      }

      if (batch.length) {
        state.cursor =
          batch[batch.length - 1].createdAt || "";
      } else if (!append) {
        state.cursor = "";
      }

      state.hasMore =
        batch.length === PAGE_SIZE &&
        Boolean(state.cursor);

      await saveOfflineFeed(state.posts);

    } catch (error) {
      if (token !== state.requestId) return;

      console.error("Saino Feed:", error);

      if (!state.posts.length) {
        toast(
          error?.message ||
          t("Feed loading failed.", "फिड लोड हुन सकेन।"),
          true
        );
      }

    } finally {
      if (token === state.requestId) {
        state.loading = false;

        if (state.view === "feed") renderFeed();
      }
    }
  }

  function open() {
    state.view = "feed";
    getUserId();

    const app = document.querySelector(".saino-app");

    if (!app) return;

    app.classList.add("feed-open");

    app.querySelector(".saino-friends-page")?.remove();

    app.querySelector(".saino-story-page")
      ?.classList.add("saino-hidden");

    if (state.posts.length) {
      renderFeed();
      loadFeed(false, true);
    } else {
      loadFeed();
    }
  }

  function close() {
    state.view = "chats";

    document.querySelector(".saino-app")
      ?.classList.remove("feed-open");
  }

  const editor = global.SainoFeedPostEditor.create({
    state,
    service,
    t,
    escape,
    toast,
    openDialog,
    closeDialog,
    confirmAction,
    loadFeed,
    renderFeed
  });

  /* =======================================================
     POST HIDE + REPORT
  ======================================================= */

  async function hidePost(postId) {
    const user = auth()?.getUser?.();
    const client = auth()?.getClient?.();

    if (!user?.id || !client || !postId) {
      toast(t("Please sign in again.", "कृपया फेरि लगइन गर्नुहोस्।"), true);
      return;
    }

    const post = state.posts.find(
      item => String(item.id) === String(postId)
    );

    if (!post || String(post.authorId) === String(user.id)) {
      toast(t("You cannot hide your own post.", "आफ्नो पोस्ट लुकाउन मिल्दैन।"), true);
      return;
    }

    const confirmed = await confirmAction(
      t(
        "This post will be removed from your feed.",
        "यो पोस्ट तपाईंको फिडबाट हट्नेछ।"
      ),
      t("Hide post?", "पोस्ट लुकाउने?")
    );

    if (!confirmed) return;

    try {
      const { error } = await client
        .from("post_hides")
        .upsert(
          {
            post_id: String(postId),
            user_id: String(user.id)
          },
          {
            onConflict: "post_id,user_id",
            ignoreDuplicates: true
          }
        );

      if (error) throw error;

      state.posts = state.posts.filter(
        item => String(item.id) !== String(postId)
      );

      await saveOfflineFeed(state.posts);
      renderFeed();

      toast(t("Post hidden.", "पोस्ट लुकाइयो।"));
    } catch (error) {
      console.error("Hide post:", error);
      toast(
        error?.message || t("Could not hide post.", "पोस्ट लुकाउन सकिएन।"),
        true
      );
    }
  }

  async function reportPost(postId) {
    const user = auth()?.getUser?.();
    const client = auth()?.getClient?.();

    if (!user?.id || !client || !postId) {
      toast(t("Please sign in again.", "कृपया फेरि लगइन गर्नुहोस्।"), true);
      return;
    }

    const post = state.posts.find(
      item => String(item.id) === String(postId)
    );

    if (!post || String(post.authorId) === String(user.id)) {
      toast(t("You cannot report your own post.", "आफ्नो पोस्ट रिपोर्ट गर्न मिल्दैन।"), true);
      return;
    }

    const dialog = openDialog(
      t("Report post", "पोस्ट रिपोर्ट गर्नुहोस्"),
      `
        <label>
          ${t("Reason", "रिपोर्टको कारण")}
          <select name="report-reason" required>
            <option value="">${t("Choose reason", "कारण छान्नुहोस्")}</option>
            <option value="spam">Spam / स्पाम</option>
            <option value="harassment">Harassment / दुर्व्यवहार</option>
            <option value="hate">Hate / घृणा</option>
            <option value="false_information">False information / गलत जानकारी</option>
            <option value="other">Other / अन्य</option>
          </select>
        </label>

        <label>
          ${t("Additional details (optional)", "थप विवरण (वैकल्पिक)")}
          <textarea
            name="report-details"
            maxlength="1000"
          ></textarea>
        </label>
      `,
      `
        <button type="button" class="secondary" data-report-cancel>
          ${t("Cancel", "रद्द गर्नुहोस्")}
        </button>
        <button type="button" data-report-submit>
          ${t("Submit report", "रिपोर्ट पठाउनुहोस्")}
        </button>
      `
    );

    const reasonField = dialog.querySelector('[name="report-reason"]');
    const detailsField = dialog.querySelector('[name="report-details"]');
    const submit = dialog.querySelector("[data-report-submit]");

    submit.addEventListener("click", async () => {
      const reason = reasonField.value;
      const details = String(detailsField.value || "").trim();

      const allowed = [
        "spam",
        "harassment",
        "hate",
        "false_information",
        "other"
      ];

      if (!allowed.includes(reason)) {
        toast(t("Choose a reason.", "कारण छान्नुहोस्।"), true);
        reasonField.focus();
        return;
      }

      submit.disabled = true;

      try {
        const { error } = await client
          .from("post_reports")
          .insert({
            post_id: String(postId),
            reporter_id: String(user.id),
            reason,
            details
          });

        if (error) throw error;

        closeDialog();
        toast(t("Report submitted.", "रिपोर्ट पठाइयो।"));
      } catch (error) {
        console.error("Report post:", error);
        submit.disabled = false;

        toast(
          error?.message || t("Report failed.", "रिपोर्ट पठाउन सकिएन।"),
          true
        );
      }
    });

    dialog.querySelector("[data-report-cancel]")
      .addEventListener("click", closeDialog);
  }

  document.addEventListener("click", event => {
    const target = event.target;

    if (!(target instanceof Element)) return;

    const photoButton = target.closest("[data-feed-photo]");

    if (photoButton) {
      event.preventDefault();

      openPhotoViewer(
        photoButton.dataset.feedPhoto,
        t("Post photo", "पोस्टको फोटो")
      );

      return;
    }

    const profileButton = target.closest(
      "[data-feed-profile]"
    );

    if (profileButton) {
      event.preventDefault();

      if (profileButton.dataset.feedProfile) {
        openProfile(profileButton.dataset.feedProfile);
      }

      return;
    }

    const action = target.closest("[data-feed-action]");

    if (!action) {
      if (!target.closest(".saino-feed-post-menu-wrap")) {
        document.querySelectorAll(
          ".saino-feed-post-menu:not([hidden])"
        ).forEach(menu => {
          menu.hidden = true;
        });
      }

      return;
    }

    const id = String(action.dataset.postId || "");

    switch (action.dataset.feedAction) {
      case "close":
        close();
        global.SainoApp?.render?.();
        break;

      case "refresh":
        loadFeed();
        break;

      case "more":
        loadFeed(true);
        break;

      case "remove-photo":
        editor.clearPhoto();
        break;

      case "menu": {
        const menu = document.querySelector(
          `[data-feed-menu="${CSS.escape(id)}"]`
        );

        if (!menu) break;

        const opening = menu.hidden;

        document.querySelectorAll(
          ".saino-feed-post-menu"
        ).forEach(item => {
          item.hidden = true;
        });

        menu.hidden = !opening;

        action.setAttribute(
          "aria-expanded",
          String(opening)
        );

        break;
      }

      case "edit":
        document.querySelectorAll(
          ".saino-feed-post-menu"
        ).forEach(item => {
          item.hidden = true;
        });

        editor.editPost(id);
        break;

      case "delete":
        document.querySelectorAll(
          ".saino-feed-post-menu"
        ).forEach(item => {
          item.hidden = true;
        });

        editor.deletePost(id);
        break;

      case "hide":
        document.querySelectorAll(
          ".saino-feed-post-menu"
        ).forEach(item => {
          item.hidden = true;
        });

        hidePost(id);
        break;

      case "report":
        document.querySelectorAll(
          ".saino-feed-post-menu"
        ).forEach(item => {
          item.hidden = true;
        });

        reportPost(id);
        break;
    }
  });

  document.addEventListener("submit", event => {
    const form = event.target.closest("[data-feed-form]");

    if (!form) return;

    event.preventDefault();
    editor.publish(form);
  });

  document.addEventListener("change", event => {
    const input = event.target;

    if (!input.matches(
      '[data-feed-form] input[name="media"]'
    )) {
      return;
    }

    const file = input.files?.[0];

    input.value = "";

    if (!file) return;

    if (![
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif"
    ].includes(file.type)) {
      toast(
        t(
          "Unsupported image format.",
          "यो फोटो प्रकार समर्थित छैन।"
        ),
        true
      );
      return;
    }

    if (!file.size || file.size > MAX_IMAGE_SIZE) {
      toast(
        t(
          "Photo must be 10 MB or smaller.",
          "फोटो 10 MB भन्दा कम हुनुपर्छ।"
        ),
        true
      );
      return;
    }

    editor.openCrop(file);
  });

  /* -------------------------------------------------------
     AUTH CHANGE
     Prevent previous account's posts remaining in memory.
  ------------------------------------------------------- */

  global.addEventListener("ksk:auth-change", event => {
    state.requestId++;

    state.userId = String(event.detail?.user?.id || "");
    state.posts = [];
    state.cursor = "";
    state.hasMore = true;
    state.loading = false;

    if (state.view === "feed" && state.userId) {
      loadFeed();
    } else if (!state.userId && state.view === "feed") {
      renderFeed();
    }
  });

  global.addEventListener("saino:app-ready", event => {
    state.userId = String(
      event.detail?.user?.id ||
      auth()?.getUser?.()?.id ||
      ""
    );

    if (state.view === "feed") renderFeed();
  });

  global.addEventListener(
    "ksk:posts-cloud-change",
    event => {
      const action = event.detail?.action;

      if (
        state.view === "feed" &&
        [
          "create",
          "update",
          "delete",
          "realtime",
          "comment-realtime"
        ].includes(action)
      ) {
        loadFeed();
      }
    }
  );

  global.addEventListener(
    "saino:language-change",
    () => {
      if (state.view === "feed") renderFeed();
    }
  );

  global.SainoFeedUI = Object.freeze({
    open,
    close,
    refresh: () => loadFeed(),
    getPosts: () => state.posts.slice()
  });

  console.info("Saino Feed UI loaded.");

})(window);
