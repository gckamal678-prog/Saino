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
  let musicFile = null;
  let musicUrl = null;
  let musicAudio = null;
  let musicDuration = 0;
  let musicPreviewTimer = null;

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
    justNow: () => tr("भर्खरै", "Just now"),
    musicTitle: () => tr("फोटोमा गीत थप्नुहोस्", "Add music to photo"),
    musicHelp: () => tr("फोनको Music वा Files बाट गीत छान्नुहोस्। स्टोरीमा १५ सेकेन्डको भाग राखिनेछ।", "Choose audio from your phone. A 15-second section will be added to the story."),
    chooseMusic: () => tr("गीत छान्नुहोस्", "Choose audio"),
    previewMusic: () => tr("१५ सेकेन्ड Preview", "Preview 15 seconds"),
    startAt: () => tr("गीत सुरु हुने समय", "Start at"),
    audioReady: () => tr("गीत तयार छ।", "Audio is ready."),
    audioShort: () => tr("गीत कम्तीमा १५ सेकेन्ड लामो हुनुपर्छ।", "The audio must be at least 15 seconds long."),
    audioUnsupported: () => tr("यो ब्राउजरले फोटोमा गीत मिसाउन समर्थन गर्दैन। गीत बिना फोटो स्टोरी अपलोड गर्न सक्नुहुन्छ।", "This browser does not support adding music to photo stories. You can upload the photo without music."),
    preparingMusic: () => tr("१५ सेकेन्डको स्टोरी तयार हुँदैछ...", "Preparing your 15-second story...")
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
    clearMusic();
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
                  <button
                    type="button"
                    class="saino-story-primary"
                    data-story-action="add"
                  >+ ${T.add()}</button>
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

  function renderStoryCard(group) {
    const latest = group.stories[group.stories.length - 1];
    const viewed = group.stories.every(story => story.viewed);

    return `
      <button
        type="button"
        class="saino-story-card ${viewed ? "is-viewed" : "is-unviewed"}"
        data-story-action="open-group"
        data-user-id="${escapeHTML(group.user.id)}"
      >
        <span class="saino-story-ring">
          ${avatarHTML(group.user, "saino-story-card-avatar")}
        </span>
        <strong>${escapeHTML(group.user.name)}</strong>
        <small>${timeAgo(latest.createdAt)}</small>
      </button>
    `;
  }

  function renderStoryRow(group) {
    const latest = group.stories[group.stories.length - 1];
    const own = group.user.id === userId();

    return `
      <article class="saino-story-row">
        <button
          type="button"
          class="saino-story-row-main"
          data-story-action="open-group"
          data-user-id="${escapeHTML(group.user.id)}"
        >
          <span
  class="saino-story-viewer-avatar"
  data-story-profile="${escapeHTML(group.user.id)}"
  role="button"
  tabindex="0"
  aria-label="Open ${escapeHTML(group.user.name)} profile"
  style="cursor:pointer"
>
  ${avatarHTML(group.user)}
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
          <span class="saino-story-file-icon">＋</span>
          <strong>${T.choose()}</strong>
          <small>JPG, PNG, WebP, GIF, MP4 / WebM</small>
          <input
            type="file"
            name="media"
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
            required
          >
        </label>
        <section class="saino-story-music-box" data-story-music-box>
          <strong>${T.musicTitle()}</strong>
          <small>${T.musicHelp()}</small>
          <label class="saino-story-music-picker">
            <span>${T.chooseMusic()}</span>
            <input type="file" name="music" accept="audio/*">
          </label>
          <p data-story-music-name class="saino-story-music-name"></p>
          <label data-story-music-start-wrap hidden>
            <span>${T.startAt()} <b data-story-music-time>0:00</b></span>
            <input type="range" name="music-start" min="0" max="0" step="0.1" value="0">
          </label>
          <button type="button" data-story-action="preview-music" disabled>${T.previewMusic()}</button>
          <small data-story-music-status role="status"></small>
        </section>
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

  function clearMusic() {
    if (musicPreviewTimer !== null) {
      global.clearTimeout(musicPreviewTimer);
      musicPreviewTimer = null;
    }
    if (musicAudio) {
      musicAudio.pause();
      musicAudio.removeAttribute("src");
      musicAudio.load();
      musicAudio = null;
    }
    if (musicUrl) {
      URL.revokeObjectURL(musicUrl);
      musicUrl = null;
    }
    musicFile = null;
    musicDuration = 0;
  }

  function closeUpload() {
    currentPage()?.querySelector(".saino-story-upload-modal")?.remove();
    clearPreview();
    clearMusic();
  }

  function formatStoryTime(value) {
    const seconds = Math.max(0, Math.floor(Number(value) || 0));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }

  function musicStatus(modal, message, error = false) {
    const node = modal?.querySelector("[data-story-music-status]");
    if (node) {
      node.textContent = message;
      node.dataset.error = error ? "true" : "false";
    }
  }

  function selectMusic(file, modal) {
    clearMusic();
    const name = modal.querySelector("[data-story-music-name]");
    const startWrap = modal.querySelector("[data-story-music-start-wrap]");
    const slider = modal.querySelector('[name="music-start"]');
    const previewButton = modal.querySelector('[data-story-action="preview-music"]');

    name.textContent = file?.name || "";
    startWrap.hidden = true;
    previewButton.disabled = true;
    musicStatus(modal, "");

    if (!file) return;
    if (!file.type.startsWith("audio/")) {
      musicStatus(modal, T.invalid(), true);
      return;
    }

    musicFile = file;
    musicUrl = URL.createObjectURL(file);
    musicAudio = new Audio();
    musicAudio.preload = "metadata";
    musicAudio.src = musicUrl;
    musicStatus(modal, tr("गीतको अवधि जाँच हुँदैछ...", "Checking audio duration..."));

    musicAudio.addEventListener(
      "loadedmetadata",
      () => {
        if (!musicAudio || !Number.isFinite(musicAudio.duration)) {
          musicFile = null;
          musicStatus(modal, T.error(), true);
          return;
        }
        musicDuration = musicAudio.duration;
        if (musicDuration < 15) {
          musicFile = null;
          musicStatus(modal, T.audioShort(), true);
          return;
        }
        slider.max = String(Math.max(0, musicDuration - 15));
        slider.value = "0";
        modal.querySelector("[data-story-music-time]").textContent = "0:00";
        startWrap.hidden = false;
        previewButton.disabled = false;
        musicStatus(modal, T.audioReady());
      },
      { once: true }
    );

    musicAudio.addEventListener(
      "error",
      () => {
        musicFile = null;
        previewButton.disabled = true;
        musicStatus(
          modal,
          tr(
            "यो गीत फाइल खोल्न सकिएन। अर्को फाइल छान्नुहोस्।",
            "Could not open this audio file. Choose another."
          ),
          true
        );
      },
      { once: true }
    );
  }

  async function previewMusic(modal) {
    if (!musicAudio || !musicFile || musicDuration < 15) return;

    if (musicPreviewTimer !== null) {
      global.clearTimeout(musicPreviewTimer);
      musicPreviewTimer = null;
      musicAudio.pause();
      musicStatus(modal, "");
      return;
    }

    musicAudio.currentTime = Number(modal.querySelector('[name="music-start"]')?.value || 0);
    try {
      await musicAudio.play();
      musicStatus(
        modal,
        tr("१५ सेकेन्ड Preview चलिरहेको छ...", "Playing 15-second preview...")
      );
      musicPreviewTimer = global.setTimeout(() => {
        musicAudio?.pause();
        musicPreviewTimer = null;
        musicStatus(modal, tr("Preview सकियो।", "Preview finished."));
      }, 15000);
    } catch (error) {
      musicStatus(
        modal,
        tr("गीत चलाउन सकिएन। फेरि Preview थिच्नुहोस्।", "Could not play audio. Tap preview again."),
        true
      );
    }
  }

  async function makeMusicStory(photoFile, modal) {
    const mediaPrototype = global.HTMLMediaElement?.prototype;
    const captureAudio = mediaPrototype?.captureStream || mediaPrototype?.mozCaptureStream;
    if (!global.MediaRecorder || !global.HTMLCanvasElement?.prototype?.captureStream || !captureAudio) {
      throw new Error(T.audioUnsupported());
    }
    if (!musicAudio || !musicFile || musicDuration < 15) {
      throw new Error(T.audioShort());
    }

    const startAt = Number(modal.querySelector('[name="music-start"]')?.value || 0);
    const status = modal.querySelector("[data-story-upload-status]");
    if (status) status.textContent = T.preparingMusic();

    const bitmap = await createImageBitmap(photoFile);
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 1280;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) {
      bitmap.close?.();
      throw new Error(T.audioUnsupported());
    }

    const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const drawWidth = bitmap.width * scale;
    const drawHeight = bitmap.height * scale;
    context.drawImage(
      bitmap,
      (canvas.width - drawWidth) / 2,
      (canvas.height - drawHeight) / 2,
      drawWidth,
      drawHeight
    );
    bitmap.close?.();

    const videoStream = canvas.captureStream(24);
    const audioStream = captureAudio.call(musicAudio);
    const audioTracks = audioStream.getAudioTracks();
    if (!audioTracks.length) {
      videoStream.getTracks().forEach(track => track.stop());
      audioStream.getTracks().forEach(track => track.stop());
      throw new Error(T.audioUnsupported());
    }

    const stream = new MediaStream([...videoStream.getVideoTracks(), ...audioTracks]);
    const mimeType = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
      .find(type => MediaRecorder.isTypeSupported(type));

    let recorder;
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch (error) {
      stream.getTracks().forEach(track => track.stop());
      throw new Error(T.audioUnsupported());
    }

    const chunks = [];
    const stopped = new Promise((resolve, reject) => {
      recorder.addEventListener("dataavailable", event => {
        if (event.data?.size) chunks.push(event.data);
      });
      recorder.addEventListener("error", event => reject(event.error || new Error(T.error())), { once: true });
      recorder.addEventListener("stop", resolve, { once: true });
    });

    const stillFrame = context.getImageData(0, 0, canvas.width, canvas.height);
    const redrawTimer = global.setInterval(() => {
      context.putImageData(stillFrame, 0, 0);
    }, 100);

    try {
      musicAudio.pause();
      musicAudio.currentTime = startAt;
      recorder.start(250);
      await musicAudio.play();
      await new Promise(resolve => global.setTimeout(resolve, 15000));
      if (recorder.state !== "inactive") recorder.stop();
      await stopped;
    } catch (error) {
      if (recorder.state !== "inactive") recorder.stop();
      try {
        await stopped;
      } catch (_) {}
      throw error;
    } finally {
      global.clearInterval(redrawTimer);
      musicAudio.pause();
      stream.getTracks().forEach(track => track.stop());
      videoStream.getTracks().forEach(track => track.stop());
      audioStream.getTracks().forEach(track => track.stop());
    }

    const blob = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
    if (!blob.size) throw new Error(T.error());
    return new File([blob], `saino-story-${Date.now()}.webm`, { type: "video/webm" });
  }

  async function uploadStory(form) {
    let file = form.querySelector('[name="media"]')?.files?.[0];
    const caption = form.querySelector('[name="caption"]')?.value || "";

    if (!file) {
      notify(T.invalid(), "error");
      return;
    }

    const originalIsVideo = file.type.startsWith("video/");
    const isImage = file.type.startsWith("image/");

    if (musicFile && originalIsVideo) {
      notify(tr("गीत फोटो स्टोरीमा मात्र थप्न सकिन्छ।", "Music can only be added to photo stories."), "error");
      return;
    }
    if (!originalIsVideo && !isImage) {
      notify(T.invalid(), "error");
      return;
    }
    if (file.size > (originalIsVideo ? 50 : 15) * 1024 * 1024) {
      notify(tr("फाइलको आकार धेरै ठूलो छ।", "File is too large."), "error");
      return;
    }

    const button = form.querySelector('[type="submit"]');
    const status = form.querySelector("[data-story-upload-status]");
    button.disabled = true;
    button.textContent = T.uploading();
    if (status) status.textContent = tr("कृपया पर्खनुहोस्...", "Please wait...");

    try {
      if (musicFile && isImage) {
        file = await makeMusicStory(file, form.closest(".saino-story-upload-modal"));
      }
      if (file.size > 50 * 1024 * 1024) {
        throw new Error(tr("तयार भएको भिडियो ५० MB भन्दा ठूलो भयो।", "The generated video exceeds 50 MB."));
      }

      const result = await api().createStory({ file, caption: caption.trim() });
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
    } else if (action === "preview-music") {
      previewMusic(button.closest(".saino-story-upload-modal"));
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
    const modal = input.closest(".saino-story-upload-modal");
    if (!modal) return;

    if (input.matches('input[name="media"]')) {
      showPreview(input.files?.[0], modal);
      const musicBox = modal.querySelector("[data-story-music-box]");
      if (musicBox) musicBox.hidden = Boolean(input.files?.[0]?.type.startsWith("video/"));
      if (input.files?.[0]?.type.startsWith("video/")) {
        clearMusic();
        modal.querySelector("[data-story-music-name]").textContent = "";
        musicStatus(
          modal,
          tr("भिडियो स्टोरीमा संगीत थप्न मिल्दैन।", "Music is only available for photo stories.")
        );
      }
    } else if (input.matches('input[name="music"]')) {
      selectMusic(input.files?.[0], modal);
    } else if (input.matches('input[name="music-start"]')) {
      const value = Number(input.value || 0);
      modal.querySelector("[data-story-music-time]").textContent = formatStoryTime(value);
      if (musicAudio && !musicAudio.paused) {
        musicAudio.pause();
        if (musicPreviewTimer !== null) global.clearTimeout(musicPreviewTimer);
        musicPreviewTimer = null;
      }
    }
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
    if (!document.getElementById("saino-story-music-styles")) {
      const style = document.createElement("style");
      style.id = "saino-story-music-styles";
      style.textContent = `
        @keyframes sainoStoryProgress15 { from { width: 0; } to { width: 100%; } }
        .saino-story-progress-track i.is-timed { animation:sainoStoryProgress15 15s linear forwards!important; }
        .saino-story-music-box { display:grid; gap:9px; margin:12px 0; padding:12px; border:1px solid var(--story-border,rgba(127,127,127,.25)); border-radius:12px; }
        .saino-story-music-box small { font-size:12px; opacity:.78; }
        .saino-story-music-picker { display:grid; gap:6px; }
        .saino-story-music-picker input { max-width:100%; }
        .saino-story-music-box [name="music-start"] { width:100%; }
        .saino-story-music-box button { padding:9px 12px; border:0; border-radius:9px; background:var(--story-primary,#2878d0); color:white; }
        .saino-story-music-box button:disabled { opacity:.5; }
        .saino-story-music-box [data-error="true"] { color:#d33; }
        .saino-story-music-box [hidden] { display:none!important; }
      `;
      document.head.appendChild(style);
    }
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
