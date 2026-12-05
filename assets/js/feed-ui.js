
/* Saino Feed UI — Supabase Posts + Public Profile navigation. */
(function (global) {
  "use strict";

  if (global.SainoFeedUI) return;

  const SELECTOR = ".saino-conversation";
  const PAGE_SIZE = 20;

  const VISIBILITY = {
    public: { en: "Public", ne: "सबैले" },
    friends: { en: "Friends", ne: "साथीहरू" },
    only_me: { en: "Only me", ne: "मात्र म" }
  };

  let currentView = "chats";
  let loading = false;
  let creating = false;
  let requestToken = 0;
  let posts = [];
  let oldestCreatedAt = "";
  let hasMore = true;
  let currentUserId = "";

  const api = () => global.KSKSupabasePosts;
  const auth = () => global.KSKSupabaseAuth;

  const isEnglish = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const text = (en, ne) => isEnglish() ? en : ne;

  const escapeHTML = value =>
    String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);

  function getCurrentUserId() {
    const id = auth()?.getUser?.()?.id;
    if (id) currentUserId = String(id);
    return currentUserId;
  }

  function visibilityLabel(value) {
    const key = Object.prototype.hasOwnProperty.call(
      VISIBILITY,
      value
    ) ? value : "public";

    return isEnglish()
      ? VISIBILITY[key].en
      : VISIBILITY[key].ne;
  }

  function formatTime(value) {
    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) return "";

    try {
      return new Intl.DateTimeFormat(
        isEnglish() ? "en" : "ne",
        { dateStyle: "medium", timeStyle: "short" }
      ).format(date);
    } catch (_) {
      return date.toLocaleString();
    }
  }

  function safeMediaURL(value) {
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

  function showToast(message, type = "success") {
    const value = String(message || "").trim();
    if (!value) return;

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
      `saino-toast ${type === "error" ? "error" : "success"}`;

    item.textContent = value;
    host.appendChild(item);

    global.setTimeout(() => {
      item.remove();

      if (!host.childElementCount) {
        host.remove();
      }
    }, 3200);
  }

  /*
   * PUBLIC PROFILE NAVIGATION
   *
   * Profile खोल्ने जिम्मेवारी navigation.js को हो।
   * यहाँ Profile को अर्को implementation बनाइएको छैन।
   */
  function openAuthorProfile(userId) {
    const id = String(userId || "").trim();

    if (!id) {
      showToast(
        text(
          "Profile is unavailable.",
          "प्रोफाइल उपलब्ध छैन।"
        ),
        "error"
      );
      return false;
    }

    const navigation = global.SainoNavigation;

    if (
      typeof navigation?.openPublicProfile === "function"
    ) {
      const opened = navigation.openPublicProfile(id);

      if (opened !== false) return true;
    }

    /*
     * Navigation API उपलब्ध नभएमा Public Profile UI
     * को वास्तविक open method प्रयोग गर्ने fallback।
     */
    const profileUI = global.SainoPublicProfileUI;

    if (typeof profileUI?.open === "function") {
      return profileUI.open(id) !== false;
    }

    showToast(
      text(
        "Profile service is not ready. Please try again.",
        "प्रोफाइल सेवा तयार छैन। फेरि प्रयास गर्नुहोस्।"
      ),
      "error"
    );

    return false;
  }

  function renderPost(post) {
    const author = escapeHTML(
      post.author || text("Saino member", "Saino सदस्य")
    );

    const authorId = String(post.authorId || "").trim();
    const avatar = safeMediaURL(post.authorAvatar);
    const media = safeMediaURL(post.mediaUrl);

    const initial = escapeHTML(
      post.authorInitial || author.slice(0, 1) || "S"
    );

    const isImage = String(
      post.mediaType || ""
    ).startsWith("image/");

    const ownPost =
      Boolean(currentUserId) &&
      authorId === currentUserId;

    const profileButtonStyle =
      "border:0;background:transparent;padding:0;" +
      "font:inherit;text-align:left;color:inherit;";

    return `
      <article
        class="saino-feed-post"
        data-post-id="${escapeHTML(post.id)}"
      >
        <header class="saino-feed-post-header">

          <button
            type="button"
            class="saino-feed-avatar"
            data-feed-profile
            data-user-id="${escapeHTML(authorId)}"
            aria-label="${text(
              "Open " + author + "'s profile",
              author + " को प्रोफाइल खोल्नुहोस्"
            )}"
            ${authorId ? "" : "disabled"}
            style="${profileButtonStyle}cursor:pointer;"
          >
            ${
              avatar
                ? `<img
                    src="${escapeHTML(avatar)}"
                    alt=""
                    loading="lazy"
                    referrerpolicy="no-referrer"
                  >`
                : initial
            }
          </button>

          <button
            type="button"
            class="saino-feed-author"
            data-feed-profile
            data-user-id="${escapeHTML(authorId)}"
            aria-label="${text(
              "Open " + author + "'s profile",
              author + " को प्रोफाइल खोल्नुहोस्"
            )}"
            ${authorId ? "" : "disabled"}
            style="${profileButtonStyle}cursor:pointer;min-width:0;"
          >
            <strong>${author}</strong>

            <time datetime="${escapeHTML(
              post.createdAt || ""
            )}">
              ${escapeHTML(formatTime(post.createdAt))}
            </time>

            <span class="saino-feed-visibility">
              ${escapeHTML(visibilityLabel(post.visibility))}
            </span>
          </button>

          ${
            ownPost
              ? `<button
                  type="button"
                  class="saino-feed-delete"
                  data-feed-action="delete"
                  data-post-id="${escapeHTML(post.id)}"
                >${text("Delete", "मेटाउनुहोस्")}</button>`
              : ""
          }

        </header>

        ${
          post.text
            ? `<p class="saino-feed-post-text">${
                escapeHTML(post.text).replace(/\n/g, "<br>")
              }</p>`
            : ""
        }

        ${
          media && isImage
            ? `<a
                class="saino-feed-media-link"
                href="${escapeHTML(media)}"
                target="_blank"
                rel="noopener noreferrer"
              >
                <img
                  class="saino-feed-media"
                  src="${escapeHTML(media)}"
                  alt="${text("Post image", "पोस्टको फोटो")}"
                  loading="lazy"
                >
              </a>`
            : ""
        }

        <footer class="saino-feed-post-footer">
          <span>
            ${Number(post.commentCount || 0)}
            ${text("comments", "टिप्पणी")}
          </span>
        </footer>
      </article>
    `;
  }

  function renderFeed() {
    const panel = document.querySelector(SELECTOR);
    if (!panel) return;

    panel.className =
      "saino-conversation saino-feed-panel";

    panel.setAttribute(
      "aria-label",
      text("Saino Feed", "Saino फिड")
    );

    const cards = posts.map(renderPost).join("");

    panel.innerHTML = `
      <header class="saino-feed-header">

        <button
          type="button"
          class="saino-button-secondary saino-feed-back"
          data-feed-action="close"
          aria-label="${text(
            "Back to chats",
            "च्याटमा फर्कनुहोस्"
          )}"
          title="${text(
            "Back to chats",
            "च्याटमा फर्कनुहोस्"
          )}"
        >×</button>

        <div class="saino-feed-heading">
          <h1>${text("Feed", "फिड")}</h1>
          <p>
            ${text(
              "Updates from the Saino community",
              "Saino समुदायका नयाँ अपडेटहरू"
            )}
          </p>
        </div>

        <button
          type="button"
          class="saino-button-secondary saino-feed-refresh"
          data-feed-action="refresh"
        >
          ${text("Refresh", "रिफ्रेस")}
        </button>

      </header>

      <form class="saino-feed-composer" data-feed-form>

        <label
          class="saino-feed-composer-title"
          for="saino-feed-text"
        >
          ${text("Share something", "केही कुरा साझा गर्नुहोस्")}
        </label>

        <textarea
          id="saino-feed-text"
          name="text"
          maxlength="10000"
          rows="3"
          placeholder="${text(
            "What's on your mind?",
            "तपाईंको मनमा के छ?"
          )}"
        ></textarea>

        <div class="saino-feed-privacy">
          <label for="saino-feed-visibility">
            ${text(
              "Who can see this?",
              "यो पोस्ट कसले हेर्न सक्छ?"
            )}
          </label>

          <select
            id="saino-feed-visibility"
            name="visibility"
            required
          >
            <option value="public">
              ${text("Public", "सबैले")}
            </option>
            <option value="friends">
              ${text("Friends", "साथीहरू")}
            </option>
            <option value="only_me">
              ${text("Only me", "मात्र म")}
            </option>
          </select>
        </div>

        <div class="saino-feed-composer-actions">

          <label class="saino-feed-file-label">
            ＋ ${text("Add photo", "फोटो थप्नुहोस्")}

            <input
              type="file"
              name="media"
              accept="image/jpeg,image/png,image/webp,image/gif"
            >
          </label>

          <span
            class="saino-feed-file-name"
            data-feed-file-name
          ></span>

          <button
            class="saino-button"
            type="submit"
            data-feed-submit
          >
            ${text("Publish", "प्रकाशित गर्नुहोस्")}
          </button>

        </div>
      </form>

      <div
        class="saino-feed-list"
        data-feed-list
        aria-live="polite"
      >
        ${
          loading && !posts.length
            ? `<p class="saino-feed-state">
                ${text("Loading feed…", "फिड लोड हुँदैछ…")}
              </p>`
            : cards || `<p class="saino-feed-state">
                ${text(
                  "No posts yet. Be the first to share something.",
                  "अहिलेसम्म पोस्ट छैन। पहिलो पोस्ट तपाईंले गर्नुहोस्।"
                )}
              </p>`
        }
      </div>

      <div
        class="saino-feed-more-wrap"
        ${hasMore ? "" : "hidden"}
      >
        <button
          type="button"
          class="saino-button-secondary"
          data-feed-action="more"
          ${loading ? "disabled" : ""}
        >
          ${text("Load more", "थप पोस्ट हेर्नुहोस्")}
        </button>
      </div>
    `;
  }

  async function loadFeed({ append = false } = {}) {
    const service = api();

    if (!service?.getFeed || loading) return;

    loading = true;
    const token = ++requestToken;

    if (!append) {
      posts = [];
      oldestCreatedAt = "";
      hasMore = true;
    }

    if (currentView === "feed") {
      renderFeed();
    }

    try {
      const result = await service.getFeed({
        limit: PAGE_SIZE,
        ...(append && oldestCreatedAt
          ? { before: oldestCreatedAt }
          : {})
      });

      if (token !== requestToken) return;

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          text("Could not load feed.", "फिड लोड गर्न सकिएन।")
        );
      }

      const batch = Array.isArray(result.data)
        ? result.data
        : [];

      const existing = new Set(
        posts.map(post => String(post.id))
      );

      const fresh = batch.filter(
        post => !existing.has(String(post.id))
      );

      posts = append
        ? posts.concat(fresh)
        : fresh;

      if (batch.length) {
        oldestCreatedAt =
          batch[batch.length - 1].createdAt || "";
      }

      hasMore =
        batch.length === PAGE_SIZE &&
        Boolean(oldestCreatedAt);

    } catch (error) {
      console.error("Saino Feed load failed:", error);

      showToast(
        error?.message ||
        text(
          "Feed could not be loaded.",
          "फिड लोड गर्न सकिएन।"
        ),
        "error"
      );

    } finally {
      if (token === requestToken) {
        loading = false;

        if (currentView === "feed") {
          renderFeed();
        }
      }
    }
  }

  async function publish(form) {
    if (creating) return;

    const service = api();

    if (!service?.createPost) {
      showToast(
        text(
          "Posts service is unavailable.",
          "पोस्ट सेवा उपलब्ध छैन।"
        ),
        "error"
      );
      return;
    }

    const submit = form.querySelector(
      "[data-feed-submit]"
    );

    const content = String(
      form.elements.text?.value || ""
    ).trim();

    const file =
      form.elements.media?.files?.[0] || null;

    const visibility = String(
      form.elements.visibility?.value || "public"
    );

    if (!["public", "friends", "only_me"].includes(visibility)) {
      showToast(
        text(
          "Choose a valid post privacy setting.",
          "पोस्टको गोपनीयता विकल्प छान्नुहोस्।"
        ),
        "error"
      );
      return;
    }

    if (!content && !file) {
      showToast(
        text(
          "Write something or add a photo.",
          "केही लेख्नुहोस् वा फोटो थप्नुहोस्।"
        ),
        "error"
      );
      return;
    }

    creating = true;

    if (submit) submit.disabled = true;

    try {
      const result = await service.createPost({
        text: content,
        media: file,
        visibility
      });

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          text(
            "Post could not be published.",
            "पोस्ट प्रकाशित गर्न सकिएन।"
          )
        );
      }

      form.reset();

      const fileName = form.querySelector(
        "[data-feed-file-name]"
      );

      if (fileName) fileName.textContent = "";

      showToast(
        result.message ||
        text("Post published.", "पोस्ट प्रकाशित भयो।")
      );

      await loadFeed();

    } catch (error) {
      showToast(
        error?.message ||
        text(
          "Post could not be published.",
          "पोस्ट प्रकाशित गर्न सकिएन।"
        ),
        "error"
      );

    } finally {
      creating = false;

      if (submit?.isConnected) {
        submit.disabled = false;
      }
    }
  }

  async function deletePost(postId) {
    const service = api();

    if (!service?.deletePost || !postId) return;

    if (!global.confirm(
      text("Delete this post?", "यो पोस्ट मेटाउने हो?")
    )) {
      return;
    }

    try {
      const result = await service.deletePost(postId);

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          text(
            "Post could not be deleted.",
            "पोस्ट मेटाउन सकिएन।"
          )
        );
      }

      posts = posts.filter(
        post => String(post.id) !== String(postId)
      );

      renderFeed();

      showToast(
        text("Post deleted.", "पोस्ट मेटियो।")
      );

    } catch (error) {
      showToast(
        error?.message ||
        text(
          "Post could not be deleted.",
          "पोस्ट मेटाउन सकिएन।"
        ),
        "error"
      );
    }
  }

  function showFeed() {
    currentView = "feed";
    getCurrentUserId();

    const app = document.querySelector(".saino-app");

    app?.classList.add("feed-open");
    app?.querySelector(".saino-friends-page")?.remove();
    app?.querySelector(".saino-sidebar")?.classList.remove(
      "saino-hidden"
    );

    if (!posts.length) {
      loadFeed();
    } else {
      renderFeed();
    }
  }

  function showChats() {
    currentView = "chats";

    const app = document.querySelector(".saino-app");
    app?.classList.remove("feed-open");

    global.SainoApp?.render?.();
  }

  /*
   * Delegated click handler:
   * Feed पुनः render भए पनि Profile button काम गर्छ।
   */
  document.addEventListener("click", event => {
    const target = event.target;

    if (!(target instanceof Element)) return;

    const profileButton = target.closest(
      "[data-feed-profile]"
    );

    if (profileButton) {
      const panel = profileButton.closest(SELECTOR);

      if (!panel || !panel.contains(profileButton)) return;

      event.preventDefault();

      if (profileButton.disabled) return;

      openAuthorProfile(profileButton.dataset.userId);
      return;
    }

    const action = target.closest("[data-feed-action]");

    if (!action) return;

    if (action.dataset.feedAction === "close") {
      showChats();
      return;
    }

    if (action.dataset.feedAction === "refresh") {
      loadFeed();
      return;
    }

    if (action.dataset.feedAction === "more") {
      loadFeed({ append: true });
      return;
    }

    if (action.dataset.feedAction === "delete") {
      deletePost(action.dataset.postId);
    }
  });

  document.addEventListener("submit", event => {
    const form = event.target.closest("[data-feed-form]");

    if (!form) return;

    event.preventDefault();
    publish(form);
  });

  document.addEventListener("change", event => {
    if (
      event.target.matches(
        '[data-feed-form] input[name="media"]'
      )
    ) {
      const label = document.querySelector(
        "[data-feed-file-name]"
      );

      if (label) {
        label.textContent =
          event.target.files?.[0]?.name || "";
      }
    }
  });

  global.addEventListener("saino:app-ready", event => {
    currentUserId = String(
      event.detail?.user?.id ||
      auth()?.getUser?.()?.id ||
      ""
    );

    if (currentView === "feed") {
      showFeed();
    }
  });

  global.addEventListener(
    "ksk:posts-cloud-change",
    event => {
      if (
        currentView === "feed" &&
        [
          "create",
          "update",
          "delete",
          "realtime",
          "comment-realtime"
        ].includes(event.detail?.action)
      ) {
        loadFeed();
      }
    }
  );

  global.addEventListener("saino:language-change", () => {
    if (currentView === "feed") renderFeed();
  });

  global.SainoFeedUI = Object.freeze({
    open: showFeed,

    close: () => {
      currentView = "chats";
      document.querySelector(".saino-app")?.classList.remove(
        "feed-open"
      );
    },

    refresh: () => loadFeed(),

    getPosts: () => posts.slice()
  });

})(window);
