
/* =========================================================
   SAINO — STORY PAGE COORDINATOR
   Story List • Page • Data Loading • Shared Events
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoStoryUI) return;

  const APP_ID = "saino-app";
  const PAGE_CLASS = "saino-story-page";

  let groups = [];
  let loading = false;
  let page = null;
  let requestToken = 0;
  let pendingRealtimeRefresh = false;
  let refreshObserver = null;

  let viewer = null;
  let uploader = null;

  const app = () => document.getElementById(APP_ID);
  const api = () => global.KSKSupabaseStories;
  const auth = () => global.KSKSupabaseAuth;

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const tr = (ne, en) => english() ? en : ne;

  const T = {
    title: () => tr("स्टोरी", "Stories"),
    subtitle: () => tr("साथीहरूका नयाँ पलहरू", "New moments from friends"),
    add: () => tr("स्टोरी थप्नुहोस्", "Add story"),
    myStory: () => tr("मेरो स्टोरी", "My story"),
    empty: () => tr("स्टोरी छैन। पहिलो स्टोरी राख्नुहोस्।", "No stories yet. Share your first story."),
    loading: () => tr("स्टोरी लोड हुँदैछ...", "Loading stories..."),
    choose: () => tr("फोटो/भिडियो छान्नुहोस्", "Choose a photo or video"),
    caption: () => tr("केही लेख्नुहोस्...", "Write a caption..."),
    upload: () => tr("अपलोड गर्नुहोस्", "Upload"),
    uploading: () => tr("अपलोड हुँदैछ...", "Uploading..."),
    close: () => tr("बन्द गर्नुहोस्", "Close"),
    back: () => tr("पछाडि जानुहोस्", "Go back"),
    next: () => tr("अर्को", "Next"),
    previous: () => tr("अघिल्लो", "Previous"),
    viewers: () => tr("हेर्नेहरू", "Viewers"),
    edit: () => tr("Caption सम्पादन", "Edit caption"),
    delete: () => tr("मेटाउनुहोस्", "Delete"),
    cancel: () => tr("रद्द गर्नुहोस्", "Cancel"),
    noViewers: () => tr("अहिलेसम्म कसैले हेरेको छैन।", "No views yet."),
    confirmDelete: () => tr("यो स्टोरी मेटाउने हो?", "Delete this story?"),
    uploaded: () => tr("स्टोरी अपलोड भयो।", "Story uploaded successfully."),
    deleted: () => tr("स्टोरी मेटाइयो।", "Story deleted."),
    edited: () => tr("Caption परिवर्तन भयो।", "Caption updated."),
    failed: () => tr("स्टोरी लोड भएन। फेरि प्रयास गर्नुहोस्।", "Could not load stories. Please try again."),
    login: () => tr("पहिले लगइन गर्नुहोस्।", "Please log in first."),
    invalid: () => tr("सही फोटो/भिडियो छान्नुहोस्।", "Choose a valid photo or video."),
    error: () => tr("समस्या भयो। फेरि प्रयास गर्नुहोस्।", "Something went wrong. Please try again."),
    justNow: () => tr("भर्खरै", "Just now")
  };

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function notify(message, type = "info") {
    if (typeof global.KSKToast?.show === "function") {
      global.KSKToast.show(message, type);
    } else {
      console.info("[Saino Story]", message);
    }
  }

  function userId() {
    return auth()?.getUser?.()?.id || "";
  }

  function resultData(result) {
    if (result?.ok === false) {
      throw new Error(result.message || T.error());
    }

    return result?.data ?? result;
  }

  function groupStories(stories) {
    const map = new Map();

    (stories || []).forEach(story => {
      const id = story.userId || story.user_id || story.user?.id;
      if (!id) return;

      if (!map.has(id)) {
        map.set(id, {
          user: story.user || {
            id,
            name: story.userName || story.name || "Saino",
            avatarUrl: story.avatarUrl || story.avatar_url || ""
          },
          stories: []
        });
      }

      map.get(id).stories.push(story);
    });

    return [...map.values()];
  }

  function normalizeGroup(group) {
    const source = group.user || group.profile || {};
    const id =
      source.id ||
      source.userId ||
      group.userId ||
      group.user_id ||
      "";

    const rawStories = Array.isArray(group.stories)
      ? group.stories
      : group.story
      ? [group.story]
      : [];

    return {
      user: {
        id,
        name:
          source.name ||
          source.full_name ||
          [source.first_name, source.last_name].filter(Boolean).join(" ") ||
          tr("प्रयोगकर्ता", "User"),
        avatar:
          source.avatar ||
          source.avatarUrl ||
          source.avatar_url ||
          source.avatarURL ||
          ""
      },
      stories: rawStories.map(story => ({
        ...story,
        id: story.id,
        userId: story.userId || story.user_id || id,
        mediaPath: story.mediaPath || story.media_path || "",
        mediaUrl: story.mediaUrl || story.media_url || story.url || "",
        mediaType: story.mediaType || story.media_type || "",
        caption: story.caption || "",
        createdAt: story.createdAt || story.created_at || "",
        expiresAt: story.expiresAt || story.expires_at || "",
        viewCount: Number(story.viewCount ?? story.view_count ?? 0),
        viewed: Boolean(story.viewed ?? story.isViewed ?? story.is_viewed)
      })).filter(story => story.id)
    };
  }

  function getGroups(data) {
    const list = Array.isArray(data?.groups)
      ? data.groups
      : Array.isArray(data?.stories)
      ? groupStories(data.stories)
      : Array.isArray(data)
      ? groupStories(data)
      : [];

    return list
      .map(normalizeGroup)
      .filter(group => group.user.id && group.stories.length);
  }

  function getAllGroups() {
    return groups
      .map(normalizeGroup)
      .filter(group => group.stories.length);
  }

  /* -------------------------------------------------------
     OFFLINE STORY CACHE
     Store only privacy-approved metadata returned by the
     existing Supabase/RLS service. Never persist signed URLs
     or private Storage paths.
  ------------------------------------------------------- */

  function prepareOfflineGroups(items) {
    const now = Date.now();

    return (Array.isArray(items) ? items : [])
      .map(group => {
        const sourceUser = group.user || {};

        const stories = (Array.isArray(group.stories) ? group.stories : [])
          .filter(story => {
            const expiry = new Date(story.expiresAt || "").getTime();
            return story?.id && Number.isFinite(expiry) && expiry > now;
          })
          .map(story => ({
            id: String(story.id),
            userId: String(story.userId || sourceUser.id || ""),
            mediaType: String(story.mediaType || ""),
            caption: String(story.caption || ""),
            createdAt: story.createdAt || "",
            expiresAt: story.expiresAt || "",
            viewCount: Math.max(0, Number(story.viewCount) || 0),
            viewed: Boolean(story.viewed),
            mediaUrl: "",
            mediaPath: ""
          }));

        if (!sourceUser.id || !stories.length) return null;

        return {
          user: {
            id: String(sourceUser.id),
            name: String(sourceUser.name || tr("प्रयोगकर्ता", "User")).slice(0, 120),
            avatar: ""
          },
          stories
        };
      })
      .filter(Boolean);
  }

  async function restoreOfflineStories() {
    const store = global.SainoOfflineStore;
    const id = userId();

    if (!store?.isAvailable?.() || !id) return false;

    try {
      const cached = await store.get("stories", "active");
      const saved = Array.isArray(cached) ? cached : cached?.groups;

      if (!Array.isArray(saved)) return false;

      groups = prepareOfflineGroups(saved)
        .map(normalizeGroup)
        .filter(group => group.user.id && group.stories.length);

      return groups.length > 0;
    } catch (error) {
      console.warn("[Saino Story] Offline cache restore failed:", error);
      return false;
    }
  }

  async function saveOfflineStories(items) {
    const store = global.SainoOfflineStore;

    if (!store?.isAvailable?.() || !userId()) return;

    try {
      const safeGroups = prepareOfflineGroups(items);
      await store.put("stories", "active", safeGroups);
    } catch (error) {
      console.warn("[Saino Story] Offline cache save failed:", error);
    }
  }

  function currentPage() {
    return app()?.querySelector("." + PAGE_CLASS) || null;
  }

  function createPage() {
    const host = app();
    if (!host) return null;

    const existing = currentPage();

    if (existing) {
      page = existing;
      return existing;
    }

    page = document.createElement("main");
    page.className = PAGE_CLASS;
    page.setAttribute("aria-label", T.title());

    host.appendChild(page);
    host.classList.add("story-open");
    host.classList.remove("chat-open", "feed-open");

    return page;
  }

  function open() {
    if (!app()) return;

    createPage();
    global.SainoNavigation?.setActive?.("story");
    loadStories();
  }

  function close() {
    pendingRealtimeRefresh = false;
    requestToken++;
    loading = false;

    viewer?.closeViewer();
    viewer?.closeViewers();
    uploader?.closeUpload();

    currentPage()?.remove();

    app()?.classList.remove("story-open");

    page = null;
    groups = [];

    global.SainoNavigation?.setActive?.("chats");
  }

  function avatarHTML(user, className = "") {
    const name = escapeHTML(user.name || "Saino");
    const avatar = user.avatar || "";

    if (avatar) {
      return `
        <img
          class="${className}"
          src="${escapeHTML(avatar)}"
          alt="${name}"
          loading="lazy"
          referrerpolicy="no-referrer"
        >
      `;
    }

    return `
      <span class="${className} saino-story-avatar-fallback">
        ${name.charAt(0).toUpperCase()}
      </span>
    `;
  }

  function timeAgo(value) {
    if (!value) return T.justNow();

    const timestamp = new Date(value).getTime();
    if (!Number.isFinite(timestamp)) return T.justNow();

    const minutes = Math.max(
      0,
      Math.floor((Date.now() - timestamp) / 60000)
    );

    if (minutes < 1) return T.justNow();
    if (minutes < 60) return `${minutes} ${tr("मिनेटअघि", "min ago")}`;

    const hours = Math.floor(minutes / 60);

    if (hours < 24) {
      return `${hours} ${tr("घण्टाअघि", "hours ago")}`;
    }

    return `${Math.floor(hours / 24)} ${tr("दिनअघि", "days ago")}`;
  }

  function remainingTime(story) {
    if (!story.expiresAt) return "";

    const remaining =
      new Date(story.expiresAt).getTime() - Date.now();

    if (remaining <= 0) return tr("समाप्त", "Expired");

    const hours = Math.floor(remaining / 3600000);

    return hours < 1
      ? tr("१ घण्टाभन्दा कम बाँकी", "Less than 1 hour left")
      : `${hours} ${tr("घण्टा बाँकी", "hours left")}`;
  }

  function renderLoading() {
    const panel = createPage();
    if (!panel) return;

    panel.innerHTML = `
      <div class="saino-story-loading" role="status">
        <span class="saino-story-spinner"></span>
        <p>${T.loading()}</p>
      </div>
    `;
  }

  function renderError(message) {
    const panel = createPage();
    if (!panel) return;

    panel.innerHTML = `
      <header class="saino-story-header">
        <h1>${T.title()}</h1>
      </header>

      <section class="saino-story-empty">
        <p>${escapeHTML(message || T.failed())}</p>

        <button
          type="button"
          class="saino-story-primary"
          data-story-action="refresh"
        >${tr("फेरि प्रयास गर्नुहोस्", "Try again")}</button>
      </section>
    `;
  }

  function storyPreviewHTML(story, className = "") {
    const mediaUrl = story?.mediaUrl || "";
    const mediaPath = story?.mediaPath || "";

    const isVideo =
      story?.mediaType === "video" ||
      /\.(mp4|webm)(\?|$)/i.test(mediaPath || mediaUrl);

    if (!mediaUrl) return "";

    if (isVideo) {
      return `
        <video
          class="${className}"
          src="${escapeHTML(mediaUrl)}"
          muted
          autoplay
          loop
          playsinline
          preload="metadata"
          aria-label="${tr("स्टोरी भिडियो", "Story video")}"
          style="width:100%;height:100%;object-fit:cover;border-radius:50%"
        ></video>
      `;
    }

    return `
      <img
        class="${className}"
        src="${escapeHTML(mediaUrl)}"
        alt="${tr("स्टोरी फोटो", "Story photo")}"
        loading="lazy"
        referrerpolicy="no-referrer"
      >
    `;
  }

  function renderStoryCard(group) {
    const latest = group.stories[group.stories.length - 1];
    const viewed = group.stories.every(story => story.viewed);

    const preview =
      storyPreviewHTML(latest, "saino-story-card-avatar") ||
      avatarHTML(group.user, "saino-story-card-avatar");

    return `
      <button
        type="button"
        class="saino-story-card ${viewed ? "is-viewed" : "is-unviewed"}"
        data-story-action="open-group"
        data-user-id="${escapeHTML(group.user.id)}"
      >
        <span class="saino-story-ring">${preview}</span>
        <strong>${escapeHTML(group.user.name)}</strong>
        <small>${timeAgo(latest.createdAt)}</small>
      </button>
    `;
  }

  function renderStoryRow(group) {
    const latest = group.stories[group.stories.length - 1];
    const own = group.user.id === userId();

    const preview =
      storyPreviewHTML(latest) ||
      avatarHTML(group.user);

    return `
      <article class="saino-story-row">
        <button
          type="button"
          class="saino-story-row-main"
          data-story-action="open-group"
          data-user-id="${escapeHTML(group.user.id)}"
        >
          <span
            class="saino-story-row-avatar"
            data-story-profile="${escapeHTML(group.user.id)}"
          >${preview}</span>

          <span class="saino-story-row-info">
            <strong>${own ? T.myStory() : escapeHTML(group.user.name)}</strong>
            <small>${timeAgo(latest.createdAt)} · ${remainingTime(latest)}</small>
          </span>

          <span class="saino-story-row-count">${group.stories.length}</span>
        </button>

        ${
          own
            ? `
              <button
                type="button"
                class="saino-story-viewers-button"
                data-story-action="viewers"
                data-story-id="${escapeHTML(latest.id)}"
              >${T.viewers()} (${latest.viewCount})</button>
            `
            : ""
        }
      </article>
    `;
  }

  function render() {
    const panel = createPage();
    if (!panel) return;

    const myId = userId();
    const own = groups.find(group => group.user.id === myId);
    const friends = groups.filter(group => group.user.id !== myId);

    panel.innerHTML = `
      <div class="saino-story-shell">
        <header class="saino-story-header">
          <div class="saino-story-heading">
            <h1>${T.title()}</h1>
            <p>${T.subtitle()}</p>
          </div>

          <button
            type="button"
            class="saino-story-refresh"
            data-story-action="refresh"
            aria-label="${tr("रिफ्रेस", "Refresh")}"
          >↻</button>
        </header>

        <section class="saino-story-content">
          <div class="saino-story-add-section">
            <button
              type="button"
              class="saino-story-add-card"
              data-story-action="add"
            >
              <span class="saino-story-add-avatar">
                ${
                  own
                    ? avatarHTML(own.user, "saino-story-add-photo")
                    : "+"
                }
                <i>+</i>
              </span>

              <strong>${own ? T.myStory() : T.add()}</strong>
              <small>${own
                ? tr("नयाँ स्टोरी राख्नुहोस्", "Add another story")
                : T.add()}</small>
            </button>
          </div>

          ${
            friends.length
              ? `
                <h2 class="saino-story-section-title">
                  ${tr("साथीहरूका Story", "Friends' stories")}
                </h2>

                <div class="saino-story-grid">
                  ${friends.map(renderStoryCard).join("")}
                </div>
              `
              : ""
          }

          ${
            own || friends.length
              ? `
                <section class="saino-story-recent">
                  <h2>${tr("हालका स्टोरी", "Recent stories")}</h2>

                  <div class="saino-story-list">
                    ${[...(own ? [own] : []), ...friends]
                      .map(renderStoryRow)
                      .join("")}
                  </div>
                </section>
              `
              : `
                <section class="saino-story-empty">
                  <div class="saino-story-empty-icon">◉</div>
                  <h2>${T.empty()}</h2>
                </section>
              `
          }
        </section>
      </div>
    `;
  }

  async function loadStories() {
    const token = ++requestToken;
    const service = api();

    if (!service?.getStories) {
      loading = false;
      renderError(
        tr("Story सेवा उपलब्ध छैन।", "Story service is unavailable.")
      );
      return;
    }

    loading = true;

    try {
      await auth()?.initialize?.();

      if (!auth()?.isAuthenticated?.()) {
        groups = [];
        if (token === requestToken) renderError(T.login());
        return;
      }

      // Show previously saved, unexpired stories immediately.
      const restored = await restoreOfflineStories();

      if (token !== requestToken || !currentPage()) return;

      if (restored) {
        render();
      } else {
        renderLoading();
      }

      // Do not attempt a remote refresh when the device is offline.
      if (global.navigator?.onLine === false) {
        if (!restored) {
          renderError(
            tr(
              "अफलाइन हुँदा देखाउन सुरक्षित गरिएको स्टोरी छैन।",
              "No saved stories are available offline."
            )
          );
        }
        return;
      }

      const result = await service.getStories({ limit: 200 });
      const data = resultData(result);

      if (token !== requestToken || !currentPage()) return;

      groups = getGroups(data);
      await saveOfflineStories(groups);

      if (token === requestToken && currentPage()) render();
    } catch (error) {
      console.error("Saino Story load:", error);

      if (token === requestToken && currentPage()) {
        // Keep the cached stories visible if refresh fails.
        if (groups.length) {
          render();
        } else {
          renderError(error.message || T.failed());
        }
      }
    } finally {
      if (token === requestToken) {
        loading = false;
      }
    }
  }

  function updateStory(storyId, changes) {
    groups.forEach(group => {
      (group.stories || []).forEach(story => {
        if (String(story.id) === String(storyId)) {
          Object.assign(story, changes);
        }
      });
    });
  }

  function markViewed(storyId) {
    updateStory(storyId, { viewed: true });
  }

  function openStoryProfile(id) {
    viewer?.openProfile(id);
  }

  function onClick(event) {
    const target = event.target instanceof Element
      ? event.target
      : null;

    if (!target) return;

    const profileTarget = target.closest("[data-story-profile]");

    if (
      profileTarget &&
      currentPage()?.contains(profileTarget)
    ) {
      openStoryProfile(profileTarget.dataset.storyProfile);
      return;
    }

    const button = target.closest("[data-story-action]");

    if (!button || !currentPage()?.contains(button)) return;

    const action = button.dataset.storyAction;

    switch (action) {
      case "close":
        close();
        break;

      case "refresh":
        loadStories();
        break;

      case "add":
        uploader?.openUpload();
        break;

      case "open-group":
        viewer?.openGroup(button.dataset.userId);
        break;

      case "close-viewer":
        viewer?.closeViewer();
        break;

      case "next":
        viewer?.nextStory();
        break;

      case "previous":
        viewer?.previousStory();
        break;

      case "close-upload":
        uploader?.closeUpload();
        break;

      case "delete":
        viewer?.deleteStory(button.dataset.storyId);
        break;

      case "edit":
        viewer?.editStory(button.dataset.storyId);
        break;

      case "viewers":
        viewer?.showViewers(button.dataset.storyId);
        break;

      case "close-viewers":
        viewer?.closeViewers();
        break;
    }
  }

  function onKeydown(event) {
    if (!currentPage()) return;

    const target = event.target instanceof Element
      ? event.target
      : null;

    const profileTarget = target?.closest("[data-story-profile]");

    if (
      profileTarget &&
      (event.key === "Enter" || event.key === " ")
    ) {
      event.preventDefault();
      openStoryProfile(profileTarget.dataset.storyProfile);
      return;
    }

    if (event.key === "Escape") {
      if (viewer?.isViewersOpen()) {
        viewer.closeViewers();
      } else if (uploader?.isOpen()) {
        uploader.closeUpload();
      } else if (viewer?.isOpen()) {
        viewer.closeViewer();
      } else {
        close();
      }

      return;
    }

    viewer?.handleKeydown(event);
  }

  function bindEvents() {
    const host = app();

    if (!host || host.dataset.sainoStoryEvents === "true") return;

    host.dataset.sainoStoryEvents = "true";

    host.addEventListener("click", onClick);
    host.addEventListener("change", event => uploader?.handleChange(event));
    host.addEventListener("submit", event => uploader?.handleSubmit(event));

    document.addEventListener("keydown", onKeydown);

    if (typeof global.MutationObserver === "function") {
      refreshObserver = new MutationObserver(() => {
        if (!pendingRealtimeRefresh) return;

        const panel = currentPage();

        if (!panel) {
          pendingRealtimeRefresh = false;
          return;
        }

        if (panel.querySelector(".saino-story-viewer")) return;

        pendingRealtimeRefresh = false;
        loadStories();
      });

      refreshObserver.observe(host, {
        childList: true,
        subtree: true
      });
    }

    global.addEventListener("ksk:stories-cloud-change", event => {
      if (!currentPage()) return;

      const detail = event.detail || {};

      if (detail.action === "view" && viewer?.isOpen()) {
        const viewerId =
          detail.viewerId ||
          detail.record?.viewer_id ||
          detail.record?.viewerId ||
          "";

        if (String(viewerId) === String(userId())) {
          return;
        }
      }

      if (viewer?.isOpen()) {
        pendingRealtimeRefresh = true;
        return;
      }

      loadStories();
    });

    global.addEventListener("ksk:auth-change", () => {
      requestToken++;
      groups = [];
      loading = false;

      if (currentPage()) {
        loadStories();
      }
    });

    global.addEventListener("saino:language-change", () => {
      if (!currentPage()) return;

      pendingRealtimeRefresh = false;
      viewer?.closeViewers();
      viewer?.closeViewer();
      uploader?.closeUpload();

      render();
    });
  }

  function initialize() {
    const context = {
      api,
      userId,
      tr,
      T,
      notify,
      escapeHTML,
      avatarHTML,
      timeAgo,
      resultData,
      currentPage,
      getGroups: getAllGroups,
      loadStories,
      updateStory,
      markViewed
    };

    if (
      typeof global.SainoStoryViewer?.create !== "function" ||
      typeof global.SainoStoryUpload?.create !== "function"
    ) {
      console.error(
        "Saino Story modules are missing. Check index.html script order."
      );
      return;
    }

    viewer = global.SainoStoryViewer.create(context);
    uploader = global.SainoStoryUpload.create(context);

    bindEvents();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, {
      once: true
    });
  } else {
    initialize();
  }

  global.SainoStoryUI = Object.freeze({
    open,
    close,
    refresh: loadStories,
    add: () => uploader?.openUpload(),
    openGroup: id => viewer?.openGroup(id)
  });

})(window);
a
