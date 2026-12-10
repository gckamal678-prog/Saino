/* =========================================================
   SAINO FEED UI
   Supabase Posts | Photo Crop | Edit | Delete | Pagination
   Compatible with SainoFeedInteractions
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoFeedUI) return;

  const ROOT = ".saino-conversation";
  const PAGE_SIZE = 20;
  const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

  const service = () => global.KSKSupabasePosts;
  const auth = () => global.KSKSupabaseAuth;

  let view = "chats";
  let userId = "";
  let posts = [];
  let loading = false;
  let creating = false;
  let editing = false;
  let hasMore = true;
  let cursor = "";
  let selectedFile = null;
  let requestId = 0;

  let cropURL = "";
  let cropImage = null;
  let cropZoom = 1;
  let cropX = 0;
  let cropY = 0;
  let cropRatio = "original";
  let drag = null;

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const t = (en, ne) => english() ? en : ne;

  const escape = value =>
    String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);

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

      if (!host.childElementCount) {
        host.remove();
      }
    }, 3000);
  }

  function getUserId() {
    const user = auth()?.getUser?.();

    if (user?.id) {
      userId = String(user.id);
    }

    return userId;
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
    const d = new Date(value);

    if (!Number.isFinite(d.getTime())) {
      return "";
    }

    try {
      return new Intl.DateTimeFormat(
        english() ? "en" : "ne",
        {
          dateStyle: "medium",
          timeStyle: "short"
        }
      ).format(d);
    } catch (_) {
      return d.toLocaleString();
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

  function profile(user) {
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
      t(
        "Profile is unavailable.",
        "प्रोफाइल उपलब्ध छैन।"
      ),
      true
    );
  }

  function closePhotoViewer(dialog = null) {
    const viewer = dialog ||
      document.querySelector(".saino-feed-photo-viewer");

    if (!viewer) return;

    if (viewer.open) {
      viewer.close();
    }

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
    closeButton.setAttribute(
      "aria-label",
      t("Close photo", "फोटो बन्द गर्नुहोस्")
    );
    closeButton.textContent = "×";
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
      line-height:1;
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

    viewer.addEventListener("close", () => {
      viewer.remove();
    });

    viewer.showModal();
  }

  function closeDialog() {
    const dialog = document.querySelector(
      ".saino-feed-dialog"
    );

    if (dialog) {
      if (dialog.open) {
        dialog.close();
      }

      dialog.remove();
    }

    drag = null;
  }

  function openDialog(title, content, actions) {
    closeDialog();

    const dialog = document.createElement("dialog");

    dialog.className = "saino-feed-dialog";

    const styles = `
      .saino-feed-dialog {
        box-sizing: border-box;
        width: min(520px, calc(100% - 24px));
        max-width: 520px;
        max-height: 88dvh;
        margin: auto;
        padding: 0;
        overflow: auto;
        border: 1px solid var(--saino-border, #dce5df);
        border-radius: 18px;
        background: var(--saino-surface, #fff);
        color: var(--saino-text, #24332e);
        box-shadow: var(--saino-shadow, 0 18px 55px #0003);
        font-family: inherit;
      }

      .saino-feed-dialog::backdrop {
        background: rgb(0 0 0 / 55%);
        backdrop-filter: blur(3px);
      }

      .saino-dialog-inner {
        display: flex;
        flex-direction: column;
        min-width: 0;
      }

      .saino-dialog-heading {
        position: sticky;
        top: 0;
        z-index: 2;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 15px 17px;
        border-bottom: 1px solid var(--saino-border);
        background: var(--saino-surface);
      }

      .saino-dialog-heading h2 {
        margin: 0;
        color: var(--saino-text);
        font-size: 17px;
        font-weight: 750;
      }

      .saino-dialog-close {
        display: grid;
        width: 36px;
        height: 36px;
        flex: 0 0 36px;
        place-items: center;
        padding: 0;
        border: 0;
        border-radius: 50%;
        background: var(--saino-surface-muted);
        color: var(--saino-text);
        font-size: 24px;
        cursor: pointer;
      }

      .saino-dialog-content {
        min-width: 0;
        padding: 17px;
        color: var(--saino-text);
      }

      .saino-dialog-content p {
        margin: 0;
        line-height: 1.6;
      }

      .saino-dialog-content label {
        display: flex;
        flex-direction: column;
        gap: 8px;
        margin-bottom: 15px;
        color: var(--saino-text);
        font-size: 13px;
        font-weight: 650;
      }

      .saino-dialog-content textarea,
      .saino-dialog-content select,
      .saino-dialog-content input {
        box-sizing: border-box;
        width: 100%;
        min-width: 0;
        min-height: 42px;
        padding: 10px 12px;
        border: 1px solid var(--saino-border);
        border-radius: 10px;
        outline: none;
        background: var(--saino-surface-muted);
        color: var(--saino-text);
        font: inherit;
      }

      .saino-dialog-content textarea {
        min-height: 110px;
        resize: vertical;
      }

      .saino-dialog-content input[type="range"] {
        padding: 0;
        accent-color: var(--saino-primary);
      }

      .saino-dialog-actions {
        position: sticky;
        bottom: 0;
        display: flex;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 9px;
        padding: 13px 17px;
        border-top: 1px solid var(--saino-border);
        background: var(--saino-surface);
      }

      .saino-dialog-actions button {
        min-height: 42px;
        padding: 9px 16px;
        border: 0;
        border-radius: 10px;
        background: var(--saino-primary);
        color: #fff;
        font: inherit;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
      }

      .saino-dialog-actions button.secondary {
        border: 1px solid var(--saino-border);
        background: var(--saino-surface-muted);
        color: var(--saino-text);
      }

      .saino-dialog-actions button.danger {
        background: var(--saino-danger, #d94343);
        color: #fff;
      }

      .saino-dialog-actions button:disabled {
        opacity: .55;
        cursor: not-allowed;
      }

      .saino-crop-stage {
        display: flex;
        width: 100%;
        min-height: 180px;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        border-radius: 12px;
        background: #171b19;
      }

      .saino-crop-window {
        position: relative;
        flex: 0 0 auto;
        max-width: 100%;
        overflow: hidden;
        border: 2px solid #fff;
        border-radius: 3px;
        background: #171b19;
        touch-action: none;
        user-select: none;
        cursor: grab;
      }

      .saino-crop-window:active {
        cursor: grabbing;
      }

      .saino-crop-window img {
        position: absolute;
        display: block;
        max-width: none;
        max-height: none;
        pointer-events: none;
        user-select: none;
      }

      .saino-crop-controls {
        display: grid;
        grid-template-columns: 1fr;
        gap: 12px;
        margin-top: 16px;
      }

      .saino-crop-controls label {
        margin: 0;
      }

      .saino-crop-controls p {
        margin: 0;
        color: var(--saino-text-muted);
        font-size: 12px;
        line-height: 1.5;
      }

      @media (max-width: 480px) {
        .saino-feed-dialog {
          width: calc(100% - 16px);
          max-height: 92dvh;
          border-radius: 15px;
        }

        .saino-dialog-content {
          padding: 13px;
        }

        .saino-crop-stage {
          min-height: 150px;
        }

        .saino-dialog-actions button {
          flex: 1 1 auto;
        }
      }
    `;

    dialog.innerHTML = `
      <style>${styles}</style>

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
      if (event.target === dialog) {
        closeDialog();
      }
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

  /* ---------------------------------------------------------
     POST RENDER
  --------------------------------------------------------- */


function renderPost(post, index = 0) {
  const id = String(post.id || "");
  const own = userId && String(post.authorId) === userId;

  const name = escape(
    post.author || t("Saino member", "Saino सदस्य")
  );

  const avatar = mediaURL(post.authorAvatar);
  const media = mediaURL(post.mediaUrl);

  const initial = escape(
    post.authorInitial || name.slice(0, 1) || "S"
  );

  const image = String(post.mediaType || "")
    .startsWith("image/");

  const imageMarkup = media && image
    ? `
      <button
        type="button"
        class="saino-feed-photo-button"
        data-feed-photo="${escape(media)}"
        aria-label="${t("View photo", "फोटो हेर्नुहोस्")}"
        style="
          display:block;
          width:100%;
          padding:0;
          margin:0;
          border:0;
          outline:0;
          background:transparent;
          text-align:inherit;
          cursor:zoom-in;
          overflow:hidden;
        "
      >
        <img
          class="saino-feed-media"
          src="${escape(media)}"
          alt="${t("Post photo", "पोस्टको फोटो")}"
          loading="${index < 5 ? "eager" : "lazy"}"
          decoding="async"
          fetchpriority="${index === 0 ? "high" : "auto"}"
          draggable="false"
          style="
            display:block;
            width:100%;
            max-width:100%;
            height:auto;
            object-fit:contain;
          "
        >
      </button>
    `
    : "";

  return `
    <article
      class="saino-feed-post"
      data-post-id="${escape(id)}"
    >

      <header class="saino-feed-post-header">

        <button
          type="button"
          class="saino-feed-avatar"
          data-feed-profile="${escape(post.authorId)}"
          ${post.authorId ? "" : "disabled"}
        >
          ${
            avatar
              ? `<img src="${escape(avatar)}" alt="" loading="lazy">`
              : initial
          }
        </button>

        <button
          type="button"
          class="saino-feed-author"
          data-feed-profile="${escape(post.authorId)}"
          ${post.authorId ? "" : "disabled"}
        >
          <strong>${name}</strong>
          <time>${escape(date(post.createdAt))}</time>
          <span class="saino-feed-visibility">
            ${escape(privacy(post.visibility))}
          </span>
        </button>

        ${
          own
            ? `
              <div class="saino-feed-post-menu-wrap">

                <button
                  type="button"
                  class="saino-feed-more-button"
                  data-feed-action="menu"
                  data-post-id="${escape(id)}"
                  aria-label="${t("Post options", "पोस्ट विकल्प")}"
                  aria-expanded="false"
                  aria-haspopup="true"
                >⋮</button>

                <div
                  class="saino-feed-post-menu"
                  data-feed-menu="${escape(id)}"
                  hidden
                >
                  <button
                    type="button"
                    data-feed-action="edit"
                    data-post-id="${escape(id)}"
                  >
                    ✎ ${t("Edit post", "पोस्ट सम्पादन")}
                  </button>

                  <button
                    type="button"
                    class="danger"
                    data-feed-action="delete"
                    data-post-id="${escape(id)}"
                  >
                    🗑 ${t("Delete post", "पोस्ट हटाउनुहोस्")}
                  </button>
                </div>

              </div>
            `
            : ""
        }

      </header>

      ${
        post.text
          ? `<p class="saino-feed-post-text">${
              escape(post.text).replace(/\n/g, "<br>")
            }</p>`
          : ""
      }

      ${imageMarkup}

      <footer class="saino-feed-post-footer">
        <span>
          ${Number(post.commentCount || 0)}
          ${t("comments", "टिप्पणी")}
        </span>
      </footer>

    </article>
  `;
}


  /* ---------------------------------------------------------
     FEED RENDER
  --------------------------------------------------------- */

  function renderFeed() {
    const panel = document.querySelector(ROOT);
    if (!panel) return;

    panel.className =
      "saino-conversation saino-feed-panel";

    panel.setAttribute(
      "aria-label",
      t("Saino Feed", "Saino फिड")
    );

    panel.innerHTML = `

      <header class="saino-feed-header">

        <button
          type="button"
          data-feed-action="close"
          aria-label="${t("Back", "पछाडि")}"
        >‹</button>

        <h1>${t("Feed", "फिड")}</h1>

        <button
          type="button"
          data-feed-action="refresh"
        >↻</button>

      </header>

      <form class="saino-feed-composer" data-feed-form>

        <label class="saino-feed-composer-title">
          ${t("Share something", "केही कुरा साझा गर्नुहोस्")}
        </label>

        <textarea
          name="text"
          maxlength="10000"
          rows="3"
          placeholder="${t(
            "What's on your mind?",
            "तपाईंको मनमा के छ?"
          )}"
        ></textarea>

        <div class="saino-feed-privacy">

          <label for="saino-feed-visibility">
            ${t("Who can see this?", "यो पोस्ट कसले हेर्न सक्छ?")}
          </label>

          <select
            name="visibility"
            id="saino-feed-visibility"
          >
            <option value="public">${t("Public", "सबैले")}</option>
            <option value="friends">${t("Friends", "साथीहरू")}</option>
            <option value="only_me">${t("Only me", "मात्र म")}</option>
          </select>

        </div>

        <div class="saino-feed-composer-actions">

          <label class="saino-feed-file-label">
            ＋ ${t("Add photo", "फोटो थप्नुहोस्")}

            <input
              type="file"
              name="media"
              accept="image/jpeg,image/png,image/webp,image/gif"
            >
          </label>

          <span data-feed-file-name></span>

          <button
            type="submit"
            class="saino-button"
            data-feed-submit
          >
            ${t("Publish", "प्रकाशित गर्नुहोस्")}
          </button>

        </div>

        <div
          class="saino-feed-selected-preview"
          data-feed-selected-preview
          hidden
        ></div>

      </form>

      <div class="saino-feed-list" aria-live="polite">

        ${
          loading && !posts.length
            ? `<p class="saino-feed-state">${t(
                "Loading feed…",
                "फिड लोड हुँदैछ…"
              )}</p>`
            : posts.length
              ? posts.map((post, index) => renderPost(post, index)).join("")
              : `<p class="saino-feed-state">${t(
                  "No posts yet.",
                  "अहिलेसम्म पोस्ट छैन।"
                )}</p>`
        }

      </div>

      <div
        class="saino-feed-more-wrap"
        ${hasMore ? "" : "hidden"}
      >
        <button
          type="button"
          data-feed-action="more"
          ${loading ? "disabled" : ""}
        >
          ${t("Load more", "थप पोस्ट हेर्नुहोस्")}
        </button>
      </div>
    `;

    if (selectedFile) showPreview();
  }

  /* ---------------------------------------------------------
     LOAD FEED
  --------------------------------------------------------- */

  async function loadFeed(append = false, preserveExisting = false) {
    const api = service();

    if (!api?.getFeed || loading) return;

    loading = true;
    const token = ++requestId;

    if (!append && !preserveExisting) {
      posts = [];
      cursor = "";
      hasMore = true;
    }

    if (view === "feed") renderFeed();

    try {
      const result = await api.getFeed({
        limit: PAGE_SIZE,
        ...(append && cursor ? { before: cursor } : {})
      });

      if (token !== requestId) return;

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
          posts.map(post => String(post.id))
        );

        const fresh = batch.filter(
          post => !seen.has(String(post.id))
        );

        posts = [...posts, ...fresh];
      } else {
        // Refresh गर्दा नयाँ Signed URLs सहित पोस्टहरू प्रतिस्थापन गर्ने।
        posts = batch;
      }

      if (batch.length) {
        cursor = batch[batch.length - 1].createdAt || "";
      } else if (!append) {
        cursor = "";
      }

      hasMore = batch.length === PAGE_SIZE && Boolean(cursor);

    } catch (error) {
      console.error("Saino Feed:", error);

      toast(
        error?.message ||
        t("Feed loading failed.", "फिड लोड हुन सकेन।"),
        true
      );

    } finally {
      if (token === requestId) {
        loading = false;

        if (view === "feed") renderFeed();
      }
    }
  }

  /* ---------------------------------------------------------
     PHOTO PREVIEW
  --------------------------------------------------------- */

  function clearPhoto() {
    selectedFile = null;

    const preview = document.querySelector(
      "[data-feed-selected-preview]"
    );

    const name = document.querySelector(
      "[data-feed-file-name]"
    );

    if (preview) {
      preview.innerHTML = "";
      preview.hidden = true;
    }

    if (name) name.textContent = "";

    const input = document.querySelector(
      '[data-feed-form] input[name="media"]'
    );

    if (input) input.value = "";
  }

  function showPreview() {
    const host = document.querySelector(
      "[data-feed-selected-preview]"
    );

    if (!host || !selectedFile) return;

    const url = URL.createObjectURL(selectedFile);

    host.hidden = false;

    host.innerHTML = `
      <img
        src="${escape(url)}"
        alt="${t("Photo preview", "फोटो पूर्वावलोकन")}"
      >

      <button
        type="button"
        data-feed-action="remove-photo"
      >
        ${t("Remove photo", "फोटो हटाउनुहोस्")}
      </button>
    `;

    const img = host.querySelector("img");

    img.onload = () => URL.revokeObjectURL(url);
  }

  /* ---------------------------------------------------------
     CROP IMAGE — COMPLETE WORKING BLOCK
  --------------------------------------------------------- */

  function cleanupCrop() {
    if (cropURL) {
      URL.revokeObjectURL(cropURL);
      cropURL = "";
    }

    cropImage = null;
    cropZoom = 1;
    cropX = 0;
    cropY = 0;
    cropRatio = "original";
    drag = null;
  }

  function updateCrop(dialog) {
    if (
      !cropImage ||
      !cropImage.naturalWidth ||
      !cropImage.naturalHeight ||
      !dialog?.isConnected
    ) {
      return;
    }

    const viewport = dialog.querySelector("[data-crop-window]");
    const image = dialog.querySelector("[data-crop-image]");

    if (!viewport || !image) return;

    const ratio = cropRatio === "original"
      ? cropImage.naturalWidth / cropImage.naturalHeight
      : Number(cropRatio);

    if (!Number.isFinite(ratio) || ratio <= 0) return;

    const maxWidth = Math.max(
      1,
      Math.min(420, global.innerWidth - 48)
    );

    const maxHeight = Math.max(
      160,
      Math.min(520, global.innerHeight - 300)
    );

    let width = maxWidth;
    let height = width / ratio;

    if (height > maxHeight) {
      height = maxHeight;
      width = height * ratio;
    }

    viewport.style.width = `${width}px`;
    viewport.style.height = `${height}px`;

    const rect = viewport.getBoundingClientRect();

    if (!rect.width || !rect.height) return;

    const scale = Math.max(
      rect.width / cropImage.naturalWidth,
      rect.height / cropImage.naturalHeight
    ) * cropZoom;

    const renderedWidth = cropImage.naturalWidth * scale;
    const renderedHeight = cropImage.naturalHeight * scale;

    const maxX = Math.max(
      0,
      (renderedWidth - rect.width) / 2
    );

    const maxY = Math.max(
      0,
      (renderedHeight - rect.height) / 2
    );

    cropX = Math.max(-maxX, Math.min(maxX, cropX));
    cropY = Math.max(-maxY, Math.min(maxY, cropY));

    image.style.width = `${renderedWidth}px`;
    image.style.height = `${renderedHeight}px`;
    image.style.left = `calc(50% + ${cropX}px)`;
    image.style.top = `calc(50% + ${cropY}px)`;
    image.style.transform = "translate(-50%, -50%)";

    dialog.dataset.cropScale = String(scale);
  }

  function createCroppedFile(file, dialog) {
    return new Promise((resolve, reject) => {
      if (
        !cropImage ||
        !cropImage.naturalWidth ||
        !cropImage.naturalHeight
      ) {
        reject(new Error("फोटो तयार छैन।"));
        return;
      }

      const viewport = dialog.querySelector("[data-crop-window]");

      if (!viewport) {
        reject(new Error("Crop क्षेत्र भेटिएन।"));
        return;
      }

      const rect = viewport.getBoundingClientRect();
      const scale = Number(dialog.dataset.cropScale);

      if (!scale || !rect.width || !rect.height) {
        reject(new Error("Crop क्षेत्र तयार छैन।"));
        return;
      }

      const sourceWidth = rect.width / scale;
      const sourceHeight = rect.height / scale;

      const sx = Math.max(
        0,
        Math.min(
          cropImage.naturalWidth - sourceWidth,
          (cropImage.naturalWidth - sourceWidth) / 2 -
            cropX / scale
        )
      );

      const sy = Math.max(
        0,
        Math.min(
          cropImage.naturalHeight - sourceHeight,
          (cropImage.naturalHeight - sourceHeight) / 2 -
            cropY / scale
        )
      );

      const outputWidth = 1200;
      const outputHeight = Math.max(
        1,
        Math.round(
          outputWidth * rect.height / rect.width
        )
      );

      const canvas = document.createElement("canvas");

      canvas.width = outputWidth;
      canvas.height = outputHeight;

      const context = canvas.getContext("2d");

      if (!context) {
        reject(new Error("Photo editor उपलब्ध छैन।"));
        return;
      }

      try {
        context.drawImage(
          cropImage,
          sx,
          sy,
          sourceWidth,
          sourceHeight,
          0,
          0,
          outputWidth,
          outputHeight
        );
      } catch (error) {
        reject(error);
        return;
      }

      const requestedType = [
        "image/png",
        "image/webp"
      ].includes(file.type)
        ? file.type
        : "image/jpeg";

      canvas.toBlob(blob => {
        if (!blob && requestedType === "image/webp") {
          canvas.toBlob(fallbackBlob => {
            finishBlob(fallbackBlob, "image/jpeg");
          }, "image/jpeg", 0.92);

          return;
        }

        finishBlob(blob, requestedType);
      }, requestedType, 0.92);

      function finishBlob(blob, fallbackType) {
        if (!blob) {
          reject(new Error("फोटो तयार गर्न सकिएन।"));
          return;
        }

        const type = blob.type || fallbackType;

        const extension = {
          "image/jpeg": "jpg",
          "image/png": "png",
          "image/webp": "webp"
        }[type] || "jpg";

        try {
          resolve(new File(
            [blob],
            `saino-post-${Date.now()}.${extension}`,
            {
              type,
              lastModified: Date.now()
            }
          ));
        } catch (error) {
          reject(error);
        }
      }
    });
  }

  function openCrop(file) {
    if (!file) return;

    cleanupCrop();

    /*
     * Animated GIF लाई Canvas मा बदल्दा Animation हराउन सक्छ।
     * त्यसैले GIF लाई मूल रूपमा Upload का लागि राखिन्छ।
     */
    if (file.type === "image/gif") {
      selectedFile = file;
      showPreview();

      toast(
        t(
          "Animated GIF is ready to upload.",
          "GIF फोटो अपलोडका लागि तयार भयो।"
        )
      );

      return;
    }

    cropZoom = 1;
    cropX = 0;
    cropY = 0;
    cropRatio = "original";

    const dialog = openDialog(
      t("Adjust photo", "फोटो मिलाउनुहोस्"),

      `
        <div class="saino-crop-stage">

          <div
            class="saino-crop-window"
            data-crop-window
          >
            <img
              data-crop-image
              alt="${t("Crop photo", "फोटो Crop गर्नुहोस्")}"
              draggable="false"
            >
          </div>

        </div>

        <div class="saino-crop-controls">

          <label>
            ${t("Crop ratio", "फोटोको अनुपात")}

            <select data-crop-ratio>
              <option value="original">
                ${t("Original", "मूल अनुपात")}
              </option>

              <option value="1">
                1 : 1
              </option>

              <option value="0.8">
                4 : 5
              </option>

              <option value="1.7777778">
                16 : 9
              </option>
            </select>
          </label>

          <label>
            ${t("Zoom", "जुम")}

            <input
              type="range"
              data-crop-zoom
              min="1"
              max="3"
              step="0.05"
              value="1"
            >
          </label>

          <p>
            ${t(
              "Drag the photo to adjust its position.",
              "फोटो तानेर आफ्नो चाहनाअनुसार मिलाउनुहोस्।"
            )}
          </p>

        </div>
      `,

      `
        <button
          type="button"
          class="secondary"
          data-crop-cancel
        >
          ${t("Cancel", "रद्द गर्नुहोस्")}
        </button>

        <button
          type="button"
          data-crop-save
        >
          ${t("Use photo", "फोटो राख्नुहोस्")}
        </button>
      `
    );

    const viewport = dialog.querySelector("[data-crop-window]");
    const image = dialog.querySelector("[data-crop-image]");
    const ratioSelect = dialog.querySelector("[data-crop-ratio]");
    const zoomInput = dialog.querySelector("[data-crop-zoom]");
    const saveButton = dialog.querySelector("[data-crop-save]");

    if (
      !viewport ||
      !image ||
      !ratioSelect ||
      !zoomInput ||
      !saveButton
    ) {
      closeDialog();
      cleanupCrop();

      toast(
        t("Photo editor could not open.", "फोटो Crop खोल्न सकिएन।"),
        true
      );

      return;
    }

    cropImage = image;
    cropURL = URL.createObjectURL(file);

    image.onload = () => {
      if (!dialog.isConnected) return;

      updateCrop(dialog);
    };

    image.onerror = () => {
      closeDialog();
      cleanupCrop();

      toast(
        t("Could not read this photo.", "यो फोटो पढ्न सकिएन।"),
        true
      );
    };

    image.src = cropURL;

    ratioSelect.addEventListener("change", () => {
      cropRatio = ratioSelect.value;
      cropX = 0;
      cropY = 0;
      updateCrop(dialog);
    });

    zoomInput.addEventListener("input", () => {
      cropZoom = Number(zoomInput.value) || 1;
      updateCrop(dialog);
    });

    viewport.addEventListener("pointerdown", event => {
      if (!cropImage?.naturalWidth) return;

      event.preventDefault();

      drag = {
        x: event.clientX,
        y: event.clientY,
        startX: cropX,
        startY: cropY
      };

      viewport.setPointerCapture?.(event.pointerId);
    });

    viewport.addEventListener("pointermove", event => {
      if (!drag) return;

      event.preventDefault();

      cropX = drag.startX + (event.clientX - drag.x);
      cropY = drag.startY + (event.clientY - drag.y);

      updateCrop(dialog);
    });

    const stopDrag = () => {
      drag = null;
    };

    viewport.addEventListener("pointerup", stopDrag);
    viewport.addEventListener("pointercancel", stopDrag);
    viewport.addEventListener("lostpointercapture", stopDrag);

    dialog.querySelector(
      "[data-crop-cancel]"
    ).addEventListener("click", () => {
      closeDialog();
      cleanupCrop();
    });

    dialog.querySelector(
      "[data-dialog-close]"
    ).addEventListener("click", cleanupCrop);

    dialog.addEventListener("cancel", cleanupCrop);

    dialog.addEventListener("click", event => {
      if (event.target === dialog) {
        cleanupCrop();
      }
    });

    saveButton.addEventListener("click", async () => {
      if (!cropImage?.naturalWidth) {
        toast(
          t("Photo is still loading.", "फोटो लोड हुँदैछ।"),
          true
        );
        return;
      }

      saveButton.disabled = true;

      try {
        const croppedFile = await createCroppedFile(
          file,
          dialog
        );

        selectedFile = croppedFile;

        closeDialog();
        cleanupCrop();

        showPreview();

        toast(
          t("Photo is ready.", "फोटो तयार भयो।")
        );

      } catch (error) {
        toast(
          error?.message ||
          t("Could not crop photo.", "फोटो Crop गर्न सकिएन।"),
          true
        );

        saveButton.disabled = false;
      }
    });
  }

  /* ---------------------------------------------------------
     CREATE POST
  --------------------------------------------------------- */

  async function publish(form) {
    if (creating) return;

    const content = String(
      form.elements.text.value || ""
    ).trim();

    const visibility = form.elements.visibility.value;
    const file = selectedFile;

    if (!content && !file) {
      toast(
        t("Write something or add a photo.", "केही लेख्नुहोस् वा फोटो थप्नुहोस्।"),
        true
      );
      return;
    }

    const button = form.querySelector("[data-feed-submit]");

    creating = true;
    button.disabled = true;

    try {
      const result = await service().createPost({
        text: content,
        media: file,
        visibility
      });

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          t("Post could not be published.", "पोस्ट प्रकाशित भएन।")
        );
      }

      form.reset();
      clearPhoto();

      toast(
        result.message ||
        t("Post published.", "पोस्ट प्रकाशित भयो।")
      );

      await loadFeed();

    } catch (error) {
      toast(error.message, true);

    } finally {
      creating = false;
      if (button.isConnected) button.disabled = false;
    }
  }

  /* ---------------------------------------------------------
     EDIT POST
  --------------------------------------------------------- */

  async function editPost(id) {
    if (editing) return;

    const post = posts.find(
      item => String(item.id) === String(id)
    );

    if (!post) return;

    const dialog = openDialog(
      t("Edit post", "पोस्ट सम्पादन"),
      `
        <label>
          ${t("Post text", "पोस्ट विवरण")}

          <textarea
            name="edit-content"
            maxlength="10000"
            rows="5"
          >${escape(post.text || "")}</textarea>
        </label>

        <label>
          ${t("Who can see this?", "यो पोस्ट कसले हेर्न सक्छ?")}

          <select name="edit-visibility">
            <option value="public" ${post.visibility === "public" ? "selected" : ""}>
              ${t("Public", "सबैले")}
            </option>

            <option value="friends" ${post.visibility === "friends" ? "selected" : ""}>
              ${t("Friends", "साथीहरू")}
            </option>

            <option value="only_me" ${post.visibility === "only_me" ? "selected" : ""}>
              ${t("Only me", "मात्र म")}
            </option>
          </select>
        </label>
      `,
      `
        <button
          type="button"
          class="secondary"
          data-edit-cancel
        >${t("Cancel", "रद्द गर्नुहोस्")}</button>

        <button
          type="button"
          data-edit-save
        >${t("Save changes", "सुरक्षित गर्नुहोस्")}</button>
      `
    );

    dialog.querySelector(
      "[data-edit-cancel]"
    ).addEventListener("click", closeDialog);

    dialog.querySelector(
      "[data-edit-save]"
    ).addEventListener("click", async () => {
      const content = dialog.querySelector(
        "[name=edit-content]"
      ).value.trim();

      const visibility = dialog.querySelector(
        "[name=edit-visibility]"
      ).value;

      if (!content && !post.mediaUrl) {
        toast(
          t("Post cannot be empty.", "पोस्ट खाली हुन मिल्दैन।"),
          true
        );
        return;
      }

      editing = true;

      const button = dialog.querySelector("[data-edit-save]");
      button.disabled = true;

      try {
        const result = await service().updatePost(
          id,
          { text: content, visibility }
        );

        if (!result?.ok) {
          throw new Error(
            result?.message ||
            t("Post update failed.", "पोस्ट अपडेट भएन।")
          );
        }

        closeDialog();

        await loadFeed();

        toast(
          t("Post updated.", "पोस्ट अपडेट भयो।")
        );

      } catch (error) {
        toast(error.message, true);
        button.disabled = false;

      } finally {
        editing = false;
      }
    });
  }

  /* ---------------------------------------------------------
     DELETE POST
  --------------------------------------------------------- */

  async function deletePost(id) {
    const post = posts.find(
      item => String(item.id) === String(id)
    );

    if (!post || String(post.authorId) !== userId) return;

    const confirmed = await confirmAction(
      t(
        "Delete this post? This action cannot be undone.",
        "यो पोस्ट मेटाउने हो? मेटाएपछि फिर्ता ल्याउन सकिँदैन।"
      ),
      t("Delete post", "पोस्ट मेटाउनुहोस्")
    );

    if (!confirmed) return;

    try {
      const result = await service().deletePost(id);

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          t("Post could not be deleted.", "पोस्ट मेटाउन सकिएन।")
        );
      }

      posts = posts.filter(
        item => String(item.id) !== String(id)
      );

      renderFeed();

      toast(
        t("Post deleted.", "पोस्ट मेटियो।")
      );

    } catch (error) {
      toast(error.message, true);
    }
  }

  /* ---------------------------------------------------------
     NAVIGATION
  --------------------------------------------------------- */

  function open() {
    view = "feed";
    getUserId();

    const app = document.querySelector(".saino-app");
    if (!app) return;

    app.classList.add("feed-open");

    app.querySelector(
      ".saino-friends-page"
    )?.remove();

    app.querySelector(
      ".saino-story-page"
    )?.classList.add("saino-hidden");

    if (posts.length) {
      renderFeed();

      // पुराना पोस्ट देखाउँदै Signed URL पुनः प्राप्त गर्ने।
      loadFeed(false, true);
    } else {
      loadFeed();
    }
  }

  function close() {
    view = "chats";

    document.querySelector(".saino-app")
      ?.classList.remove("feed-open");
  }

  /* ---------------------------------------------------------
     CLICK EVENTS
  --------------------------------------------------------- */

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
        profile(profileButton.dataset.feedProfile);
      }

      return;
    }

    const action = target.closest("[data-feed-action]");

    if (!action) {
      if (!target.closest(".saino-feed-post-menu-wrap")) {
        document.querySelectorAll(
          ".saino-feed-post-menu:not([hidden])"
        ).forEach(menu => menu.hidden = true);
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
        clearPhoto();
        break;

      case "menu": {
        const menu = document.querySelector(
          `[data-feed-menu="${CSS.escape(id)}"]`
        );

        if (!menu) break;

        const opening = menu.hidden;

        document.querySelectorAll(
          ".saino-feed-post-menu"
        ).forEach(item => item.hidden = true);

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
        ).forEach(item => item.hidden = true);
        editPost(id);
        break;

      case "delete":
        document.querySelectorAll(
          ".saino-feed-post-menu"
        ).forEach(item => item.hidden = true);
        deletePost(id);
        break;
    }
  });

  /* ---------------------------------------------------------
     FORM EVENTS
  --------------------------------------------------------- */

  document.addEventListener("submit", event => {
    const form = event.target.closest("[data-feed-form]");

    if (!form) return;

    event.preventDefault();
    publish(form);
  });

  document.addEventListener("change", event => {
    const input = event.target;

    if (!input.matches(
      '[data-feed-form] input[name="media"]'
    )) return;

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
        t("Unsupported image format.", "यो फोटो प्रकार समर्थित छैन।"),
        true
      );
      return;
    }

    if (!file.size || file.size > MAX_IMAGE_SIZE) {
      toast(
        t("Photo must be 10 MB or smaller.", "फोटो 10 MB भन्दा कम हुनुपर्छ।"),
        true
      );
      return;
    }

    openCrop(file);
  });

  /* ---------------------------------------------------------
     REALTIME / APP EVENTS
  --------------------------------------------------------- */

  global.addEventListener("saino:app-ready", event => {
    userId = String(
      event.detail?.user?.id ||
      auth()?.getUser?.()?.id ||
      ""
    );

    if (view === "feed") {
      renderFeed();
    }
  });

  global.addEventListener(
    "ksk:posts-cloud-change",
    event => {
      const action = event.detail?.action;

      if (
        view === "feed" &&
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
      if (view === "feed") renderFeed();
    }
  );

  /* ---------------------------------------------------------
     PUBLIC API
  --------------------------------------------------------- */

  global.SainoFeedUI = Object.freeze({
    open,
    close,
    refresh: () => loadFeed(),
    getPosts: () => posts.slice()
  });

  console.info("Saino Feed UI loaded.");

})(window);
