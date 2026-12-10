/* =========================================================
   SAINO — INDEPENDENT STORY PAGE
   Separate page • Upload • Viewer • Edit caption • Delete
   24-hour stories
   ========================================================= */

(function (global) {
  "use strict";

  if (global.SainoStoryUI) return;

  const APP_ID = "saino-app";
  const PAGE_CLASS = "saino-story-page";

  let groups = [];
  let activeGroup = 0;
  let activeStory = 0;
  let loading = false;
  let previewUrl = null;
  let page = null;
  let requestToken = 0;
  let storyAdvanceTimer = null;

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

  function getGroups(data) {
    const list = Array.isArray(data?.groups)
      ? data.groups
      : Array.isArray(data?.stories)
      ? groupStories(data.stories)
      : Array.isArray(data)
      ? groupStories(data)
      : [];

    return list.map(normalizeGroup).filter(group => group.user.id && group.stories.length);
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
    const id = source.id || source.userId || group.userId || group.user_id || "";

    const rawStories = Array.isArray(group.stories) ? group.stories : group.story ? [group.story] : [];
    return {
      user: {
        id,
        name: source.name || source.full_name || [source.first_name, source.last_name].filter(Boolean).join(" ") || tr("प्रयोगकर्ता", "User"),
        avatar: source.avatar || source.avatarUrl || source.avatar_url || source.avatarURL || ""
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

  function getAllGroups() {
    return groups.map(normalizeGroup).filter(group => group.stories.length);
  }

  function currentPage() {
    return app()?.querySelector("." + PAGE_CLASS) || null;
  }

  /* -------------------------------------------------------
     PAGE OPEN / CLOSE
     ------------------------------------------------------- */

  function createPage() {
    const host = app();
    if (!host) return null;

    let existing = currentPage();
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
    const host = app();
    if (!host) return;

    createPage();
    global.SainoNavigation?.setActive?.("story");
    loadStories();
  }

  function close() {
    requestToken++;

    const host = app();
    currentPage()?.remove();
    host?.classList.remove("story-open");
    clearPreview();
    clearStoryAdvanceTimer();
    page = null;
    activeGroup = 0;
    activeStory = 0;
    global.SainoNavigation?.setActive?.("chats");
  }

  /* -------------------------------------------------------
     AVATAR / TIME
     ------------------------------------------------------- */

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

    const minutes = Math.max(
      0,
      Math.floor((Date.now() - new Date(value).getTime()) / 60000)
    );
    if (minutes < 1) return T.justNow();
    if (minutes < 60) return `${minutes} ${tr("मिनेटअघि", "min ago")}`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} ${tr("घण्टाअघि", "hours ago")}`;
    return `${Math.floor(hours / 24)} ${tr("दिनअघि", "days ago")}`;
  }

  function remainingTime(story) {
    if (!story.expiresAt) return "";

    const remaining = new Date(story.expiresAt).getTime() - Date.now();
    if (remaining <= 0) return tr("समाप्त", "Expired");
    const hours = Math.floor(remaining / 3600000);
    return hours < 1
      ? tr("१ घण्टाभन्दा कम बाँकी", "Less than 1 hour left")
      : `${hours} ${tr("घण्टा बाँकी", "hours left")}`;
  }

  /* -------------------------------------------------------
     PAGE RENDER
     ------------------------------------------------------- */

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
        <button type="button" class="saino-story-primary" data-story-action="refresh">
          ${tr("फेरि प्रयास गर्नुहोस्", "Try again")}
        </button>
      </section>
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
                ${own ? avatarHTML(own.user, "saino-story-add-photo") : "+"}
                <i>+</i>
              </span>
              <strong>${own ? T.myStory() : T.add()}</strong>
              <small>${own ? tr("नयाँ स्टोरी राख्नुहोस्", "Add another story") : T.add()}</small>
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
                    ${[...(own ? [own] : []), ...friends].map(renderStoryRow).join("")}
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
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
          hidden
          data-story-file
        >
      </div>
    `;
  }


  function storyPreviewHTML(story, className = "") {
    const mediaUrl = story?.mediaUrl || "";
    const mediaPath = story?.mediaPath || "";
    const isVideo =
      story?.mediaType === "video" ||
      /\.(mp4|webm)(\?|$)/i.test(mediaPath || mediaUrl);

    if (!mediaUrl) {
      return "";
    }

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
        <span class="saino-story-ring">
          ${preview}
        </span>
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
            style="cursor:pointer"
          >
            ${preview}
          </span>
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

  /* -------------------------------------------------------
     LOAD STORIES
     ------------------------------------------------------- */

  async function loadStories() {
    if (loading) return;

    const token = ++requestToken;
    const service = api();
    if (!service?.getStories) {
      renderError(tr("Story सेवा उपलब्ध छैन।", "Story service is unavailable."));
      return;
    }

    loading = true;
    renderLoading();

    try {
      await auth()?.initialize?.();
      if (!auth()?.isAuthenticated?.()) {
        renderError(T.login());
        return;
      }

      const result = await service.getStories({ limit: 100 });
      const data = resultData(result);
      if (token !== requestToken || !currentPage()) return;

      groups = getGroups(data);
      render();
    } catch (error) {
      console.error("Saino Story load:", error);
      if (token === requestToken) {
        renderError(error.message || T.failed());
      }
    } finally {
      loading = false;
    }
  }

  /* -------------------------------------------------------
     STORY VIEWER
     ------------------------------------------------------- */

  function findGroup(id) {
    return getAllGroups().find(group => group.user.id === id);
  }

  async function openGroup(id) {
    const index = getAllGroups().findIndex(group => group.user.id === id);

    if (index < 0) {
      await loadStories();
      return;
    }

    activeGroup = index;
    activeStory = 0;
    await showStory();
  }

  async function showStory() {
    const list = getAllGroups();
    const group = list[activeGroup];
    const story = group?.stories[activeStory];

    if (!group || !story) {
      closeViewer();
      return;
    }

    const panel = currentPage();
    if (!panel) return;

    const viewerToken = ++requestToken;
    let mediaUrl = story.mediaUrl;

    try {
      if (!mediaUrl && story.mediaPath) {
        mediaUrl = await api().getSignedMediaUrl(story.mediaPath);
      }
    } catch (error) {
      console.warn("Story media URL:", error);
    }

    if (viewerToken !== requestToken || !currentPage()) return;

    if (!mediaUrl) {
      notify(T.failed(), "error");
      nextStory();
      return;
    }

    const own = group.user.id === userId();
    const isVideo =
      story.mediaType === "video" ||
      /\.(mp4|webm)(\?|$)/i.test(story.mediaPath || mediaUrl);

    clearStoryAdvanceTimer();

    const progress = group.stories
      .map(
        (item, index) => `
          <span class="saino-story-progress-track">
            <i class="${
              index < activeStory
                ? "is-done"
                : index === activeStory
                ? "is-active is-timed"
                : ""
            }"></i>
          </span>
        `
      )
      .join("");

    const viewer = document.createElement("section");
    viewer.className = "saino-story-viewer";
    viewer.setAttribute("role", "dialog");
    viewer.setAttribute("aria-modal", "true");
    viewer.innerHTML = `
      <div class="saino-story-viewer-backdrop"></div>
      <div class="saino-story-viewer-panel">
        <div class="saino-story-progress">${progress}</div>
        <header class="saino-story-viewer-header">
          <span class="saino-story-viewer-avatar">
            ${avatarHTML(group.user)}
          </span>
          <span
            class="saino-story-viewer-user"
            data-story-profile="${escapeHTML(group.user.id)}"
            role="button"
            tabindex="0"
            style="cursor:pointer"
          >
            <strong>${escapeHTML(group.user.name)}</strong>
            <small>${timeAgo(story.createdAt)}</small>
          </span>
          ${
            own
              ? `
                <button
                  type="button"
                  data-story-action="edit"
                  data-story-id="${escapeHTML(story.id)}"
                >${T.edit()}</button>
                <button
                  type="button"
                  data-story-action="delete"
                  data-story-id="${escapeHTML(story.id)}"
                >${T.delete()}</button>
              `
              : ""
          }
          <button
            type="button"
            data-story-action="close-viewer"
            aria-label="${T.close()}"
          >×</button>
        </header>
        <button
          type="button"
          class="saino-story-viewer-prev"
          data-story-action="previous"
          aria-label="${T.previous()}"
        >‹</button>
        <div class="saino-story-media-wrap">
          ${
            isVideo
              ? `<video class="saino-story-viewer-media" src="${escapeHTML(mediaUrl)}" autoplay playsinline controls></video>`
              : `<img class="saino-story-viewer-media" src="${escapeHTML(mediaUrl)}" alt="${escapeHTML(group.user.name)}">`
          }
        </div>
        <button
          type="button"
          class="saino-story-viewer-next"
          data-story-action="next"
          aria-label="${T.next()}"
        >›</button>
        <footer class="saino-story-viewer-footer">
          ${story.caption ? `<p>${escapeHTML(story.caption)}</p>` : ""}
          ${
            own
              ? `
                <button
                  type="button"
                  class="saino-story-viewer-views"
                  data-story-action="viewers"
                  data-story-id="${escapeHTML(story.id)}"
                >◉ ${T.viewers()} · ${story.viewCount}</button>
              `
              : ""
          }
        </footer>
      </div>
    `;

    panel.querySelector(".saino-story-viewer")?.remove();
    panel.appendChild(viewer);

    if (isVideo) {
      const video = viewer.querySelector("video");
      video?.addEventListener(
        "error",
        () => {
          if (viewer.isConnected) {
            notify(T.failed(), "error");
          }
        },
        { once: true }
      );
    }

    storyAdvanceTimer = global.setTimeout(() => {
      storyAdvanceTimer = null;
      if (viewer.isConnected) {
        nextStory();
      }
    }, 15000);

    if (!own && api()?.recordView) {
      try {
        await api().recordView(story.id);
        story.viewed = true;
      } catch (error) {
        console.warn("Story view record:", error);
      }
    }
  }

  function clearStoryAdvanceTimer() {
    if (storyAdvanceTimer !== null) {
      global.clearTimeout(storyAdvanceTimer);
      storyAdvanceTimer = null;
    }
  }

  function closeViewer() {
    clearStoryAdvanceTimer();
    const viewer = currentPage()?.querySelector(".saino-story-viewer");
    const video = viewer?.querySelector("video");
    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    viewer?.remove();
  }

  function nextStory() {
    const list = getAllGroups();
    const group = list[activeGroup];

    if (!group) return;
    if (activeStory < group.stories.length - 1) {
      activeStory++;
      showStory();
      return;
    }
    if (activeGroup < list.length - 1) {
      activeGroup++;
      activeStory = 0;
      showStory();
      return;
    }
    closeViewer();
    loadStories();
  }

  function previousStory() {
    if (activeStory > 0) {
      activeStory--;
      showStory();
      return;
    }

    if (activeGroup > 0) {
      activeGroup--;
      const list = getAllGroups();
      activeStory = Math.max(0, list[activeGroup].stories.length - 1);
      showStory();
    }
  }

  /* -------------------------------------------------------
     UPLOAD
     ------------------------------------------------------- */

  function openUpload() {
    if (!userId()) {
      notify(T.login(), "error");
      return;
    }

    closeUpload();
    const panel = currentPage();
    if (!panel) return;

    const modal = document.createElement("div");
    modal.className = "saino-story-upload-modal";
    modal.innerHTML = `
      <div class="saino-story-modal-backdrop" data-story-action="close-upload"></div>

      <form class="saino-story-upload-form" data-story-upload-form>
        <header>
          <h2>${T.add()}</h2>
          <button type="button" data-story-action="close-upload" aria-label="${T.close()}">×</button>
        </header>

        <label class="saino-story-file-label">
          <span class="saino-story-file-icon">▧</span>
          <strong>${T.choose()}</strong>
          <small>JPG, PNG, WebP, GIF, MP4 / WebM</small>
          <input
            type="file"
            name="media"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
            required
          >
        </label>

        <div class="saino-story-upload-preview" data-story-preview hidden></div>

        <textarea
          name="caption"
          maxlength="500"
          rows="3"
          placeholder="${T.caption()}"
        ></textarea>

        <div class="saino-story-upload-actions">
          <button type="button" class="saino-story-secondary" data-story-action="close-upload">
            ${T.cancel()}
          </button>
          <button type="submit" class="saino-story-primary">
            ${T.upload()}
          </button>
        </div>

        <p class="saino-story-upload-status" data-story-upload-status role="status"></p>
      </form>
    `;

    panel.appendChild(modal);
  }

  function showPreview(file, modal) {
    const preview = modal.querySelector("[data-story-preview]");
    if (!preview) return;

    clearPreview();
    if (!file) {
      preview.hidden = true;
      preview.innerHTML = "";
      return;
    }
    if (!file.type.startsWith("image/") && !file.type.startsWith("video/")) {
      notify(T.invalid(), "error");
      return;
    }
    previewUrl = URL.createObjectURL(file);
    preview.hidden = false;
    preview.innerHTML = file.type.startsWith("video/")
      ? `<video src="${previewUrl}" controls playsinline></video>`
      : `<img src="${previewUrl}" alt="Story preview">`;
  }

  function clearPreview() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }
  }

  function closeUpload() {
    currentPage()?.querySelector(".saino-story-upload-modal")?.remove();
    clearPreview();
  }

  async function uploadStory(form) {
    const file = form.querySelector('[name="media"]')?.files?.[0];
    const caption = form.querySelector('[name="caption"]')?.value || "";

    if (!file) {
      notify(T.invalid(), "error");
      return;
    }

    const isVideo = file.type.startsWith("video/");
    const isImage = file.type.startsWith("image/");

    if (!isVideo && !isImage) {
      notify(T.invalid(), "error");
      return;
    }

    if (file.size > (isVideo ? 50 : 15) * 1024 * 1024) {
      notify(tr("फाइलको आकार धेरै ठूलो छ।", "File is too large."), "error");
      return;
    }

    const button = form.querySelector('[type="submit"]');
    const status = form.querySelector("[data-story-upload-status]");

    button.disabled = true;
    button.textContent = T.uploading();

    if (status) {
      status.textContent = tr("कृपया पर्खनुहोस्...", "Please wait...");
    }

    try {
      const result = await api().createStory({
        file,
        caption: caption.trim()
      });

      resultData(result);
      closeUpload();
      notify(T.uploaded(), "success");
      await loadStories();
    } catch (error) {
      console.error("Story upload:", error);
      notify(error.message || T.error(), "error");

      if (status) status.textContent = error.message || T.error();

      button.disabled = false;
      button.textContent = T.upload();
    }
  }

  /* -------------------------------------------------------
     EDIT CAPTION / DELETE
     ------------------------------------------------------- */

  async function editStory(storyId) {
    const group = getAllGroups().find(item =>
      item.stories.some(story => story.id === storyId)
    );

    const story = group?.stories.find(item => item.id === storyId);
    if (!story || group.user.id !== userId()) return;

    const caption = await global.SainoDialog.prompt(
      tr("नयाँ Caption लेख्नुहोस्:", "Enter a new caption:"),
      {
        defaultValue: story.caption || "",
        placeholder: tr("Caption लेख्नुहोस्...", "Enter caption..."),
        confirmText: tr("Save", "सुरक्षित गर्नुहोस्"),
        cancelText: tr("Cancel", "रद्द गर्नुहोस्")
      }
    );

    if (caption === null) return;

    try {
      const result = await api().updateStory(storyId, {
        caption: caption.trim()
      });

      resultData(result);
      story.caption = caption.trim();

      notify(T.edited(), "success");
      await showStory();
    } catch (error) {
      notify(error.message || T.error(), "error");
    }
  }

  async function deleteStory(storyId) {
    const confirmed = await global.SainoDialog.confirm(
      T.confirmDelete(),
      {
        danger: true,
        confirmText: tr("Delete", "मेटाउनुहोस्"),
        cancelText: tr("Cancel", "रद्द गर्नुहोस्")
      }
    );

    if (!confirmed) return;

    try {
      const result = await api().deleteStory(storyId);

      resultData(result);
      closeViewer();
      notify(T.deleted(), "success");

      await loadStories();
    } catch (error) {
      console.error("Story delete:", error);
      notify(error.message || T.error(), "error");
    }
  }

  /* -------------------------------------------------------
     VIEWERS
     ------------------------------------------------------- */

  async function showViewers(storyId) {
    try {
      const result = await api().getStoryViewers(storyId);
      const data = resultData(result);
      const viewers = Array.isArray(data)
        ? data
        : data?.viewers || [];

      closeViewers();
      const panel = currentPage();
      if (!panel) return;

      const modal = document.createElement("div");
      modal.className = "saino-story-viewers-modal";
      modal.innerHTML = `
        <div class="saino-story-modal-backdrop" data-story-action="close-viewers"></div>
        <section class="saino-story-viewers-panel" role="dialog" aria-modal="true">
          <header>
            <h2>${T.viewers()} (${viewers.length})</h2>
            <button type="button" data-story-action="close-viewers">×</button>
          </header>
          <div class="saino-story-viewers-list">
            ${
              viewers.length
                ? viewers
                    .map(viewer => {
                      const person = viewer.user || viewer.profile || viewer;
                      const name =
                        person.name ||
                        person.full_name ||
                        person.first_name ||
                        tr("प्रयोगकर्ता", "User");
                      const avatar = person.avatar || person.avatarUrl || person.avatar_url || "";
                      return `
                        <div class="saino-story-viewer-row">
                          ${avatarHTML({ name, avatar })}
                          <strong>${escapeHTML(name)}</strong>
                          <small>${timeAgo(viewer.viewedAt || viewer.viewed_at)}</small>
                        </div>
                      `;
                    })
                    .join("")
                : `<p class="saino-story-no-viewers">${T.noViewers()}</p>`
            }
          </div>
        </section>
      `;
      panel.appendChild(modal);
    } catch (error) {
      notify(error.message || T.error(), "error");
    }
  }

  function closeViewers() {
    currentPage()?.querySelector(".saino-story-viewers-modal")?.remove();
  }

  /* -------------------------------------------------------
     EVENTS
     ------------------------------------------------------- */

  function openStoryProfile(userId) {
    const id = String(userId || "").trim();

    if (!id) return;

    const profileUI = global.SainoPublicProfileUI;

    if (typeof profileUI?.open !== "function") {
      notify(
        "Public Profile उपलब्ध छैन। कृपया एप Refresh गर्नुहोस्।",
        "error"
      );
      return;
    }

    closeViewer();
    profileUI.open(id);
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

    if (action === "close") {
      close();
    } else if (action === "refresh") {
      loadStories();
    } else if (action === "add") {
      openUpload();
    } else if (action === "open-group") {
      openGroup(button.dataset.userId);
    } else if (action === "close-viewer") {
      closeViewer();
    } else if (action === "next") {
      nextStory();
    } else if (action === "previous") {
      previousStory();
    } else if (action === "close-upload") {
      closeUpload();
    } else if (action === "delete") {
      deleteStory(button.dataset.storyId);
    } else if (action === "edit") {
      editStory(button.dataset.storyId);
    } else if (action === "viewers") {
      showViewers(button.dataset.storyId);
    } else if (action === "close-viewers") {
      closeViewers();
    }
  }

  function onChange(event) {
    const input = event.target;

    if (!input.matches('input[name="media"]')) return;

    const modal = input.closest(".saino-story-upload-modal");
    if (!modal) return;

    showPreview(input.files?.[0], modal);
  }

  function onSubmit(event) {
    const form = event.target.closest("[data-story-upload-form]");
    if (!form) return;

    event.preventDefault();
    uploadStory(form);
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
      if (currentPage().querySelector(".saino-story-viewers-modal")) {
        closeViewers();
      } else if (currentPage().querySelector(".saino-story-upload-modal")) {
        closeUpload();
      } else if (currentPage().querySelector(".saino-story-viewer")) {
        closeViewer();
      } else {
        close();
      }
    } else if (currentPage().querySelector(".saino-story-viewer")) {
      if (event.key === "ArrowRight") nextStory();
      if (event.key === "ArrowLeft") previousStory();
    }
  }

  function bindEvents() {
    const host = app();
    if (!host || host.dataset.sainoStoryEvents === "true") return;

    host.dataset.sainoStoryEvents = "true";
    host.addEventListener("click", onClick);
    host.addEventListener("change", onChange);
    host.addEventListener("submit", onSubmit);
    document.addEventListener("keydown", onKeydown);

    global.addEventListener("ksk:stories-cloud-change", event => {
      if (!currentPage()) return;
      if (event.detail?.action === "view" && currentPage()?.querySelector(".saino-story-viewer")) {
        return;
      }
      loadStories();
    });

    global.addEventListener("saino:language-change", () => {
      if (currentPage()) render();
    });
  }

  function initialize() {
    bindEvents();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }

  global.SainoStoryUI = Object.freeze({
    open,
    close,
    refresh: loadStories,
    add: openUpload,
    openGroup
  });
})(window);
