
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
      if (!host.childElementCount) host.remove();
    }, 3000);
  }

  function getUserId() {
    const user = auth()?.getUser?.();
    if (user?.id) userId = String(user.id);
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
    if (!Number.isFinite(d.getTime())) return "";

    try {
      return new Intl.DateTimeFormat(
        english() ? "en" : "ne",
        { dateStyle: "medium", timeStyle: "short" }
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
      t("Profile is unavailable.", "प्रोफाइल उपलब्ध छैन।"),
      true
    );
  }

  /* ---------------------------------------------------------
     DIALOG SYSTEM
  --------------------------------------------------------- */

  function dialogStyles() {
    return `
      <style>
        .saino-feed-dialog {
          width:min(92vw,480px);
          max-width:480px;
          max-height:90dvh;
          padding:0;
          border:1px solid var(--saino-border);
          border-radius:22px;
          background:var(--saino-surface,#fff);
          color:var(--saino-text,#222);
          box-shadow:0 24px 80px #0005;
          overflow:auto;
          animation:sainoDialogIn .22s ease-out;
        }

        .saino-feed-dialog::backdrop {
          background:#0009;
          backdrop-filter:blur(4px);
        }

        @keyframes sainoDialogIn {
          from {opacity:0;transform:translateY(16px) scale(.97)}
          to {opacity:1;transform:translateY(0) scale(1)}
        }

        .saino-dialog-inner {padding:22px}

        .saino-dialog-heading {
          display:flex;
          align-items:center;
          justify-content:space-between;
          gap:12px;
        }

        .saino-dialog-heading h2 {
          margin:0;
          font-size:19px;
        }

        .saino-dialog-close {
          border:0;
          background:var(--saino-surface-muted);
          color:inherit;
          border-radius:50%;
          width:34px;
          height:34px;
          font-size:22px;
        }

        .saino-dialog-content {margin:20px 0}

        .saino-dialog-actions {
          display:flex;
          justify-content:flex-end;
          flex-wrap:wrap;
          gap:10px;
        }

        .saino-dialog-actions button {
          min-height:42px;
          padding:0 19px;
          border:0;
          border-radius:12px;
          background:var(--saino-primary,#138b55);
          color:white;
          font-weight:700;
        }

        .saino-dialog-actions button.secondary {
          background:var(--saino-surface-muted);
          color:var(--saino-text);
        }

        .saino-dialog-actions button.danger {
          background:var(--saino-danger,#d94343);
          color:white;
        }

        .saino-feed-dialog textarea,
        .saino-feed-dialog select {
          display:block;
          width:100%;
          box-sizing:border-box;
          padding:12px;
          border:1px solid var(--saino-border);
          border-radius:12px;
          background:var(--saino-surface-muted);
          color:var(--saino-text);
          font:inherit;
        }

        .saino-feed-dialog label {
          display:block;
          margin-bottom:14px;
          font-weight:650;
        }

        .saino-feed-dialog label textarea,
        .saino-feed-dialog label select {
          margin-top:8px;
        }

        .saino-crop-stage {
          display:flex;
          justify-content:center;
          padding:12px 0;
        }

        .saino-crop-window {
          position:relative;
          max-width:100%;
          overflow:hidden;
          border-radius:12px;
          background:#111;
          touch-action:none;
          user-select:none;
        }

        .saino-crop-window img {
          position:absolute;
          max-width:none;
          pointer-events:none;
          user-select:none;
        }

        .saino-crop-controls {
          display:grid;
          gap:12px;
          margin-top:15px;
        }

        .saino-crop-controls input,
        .saino-crop-controls select {
          width:100%;
        }

        .saino-selected-preview {
          position:relative;
          margin-top:12px;
        }

        .saino-selected-preview img {
          display:block;
          width:100%;
          max-height:300px;
          object-fit:contain;
          border-radius:12px;
        }

        .saino-selected-preview button {
          margin-top:8px;
          border:0;
          border-radius:9px;
          padding:8px 14px;
          background:var(--saino-surface-muted);
          color:var(--saino-text);
        }

        .saino-feed-post-menu-wrap {
          position:relative;
          margin-left:auto;
        }

        .saino-feed-more-button {
          width:38px;
          height:38px;
          border:0;
          border-radius:50%;
          background:transparent;
          color:var(--saino-text);
          font-size:25px;
        }

        .saino-feed-post-menu {
          position:absolute;
          z-index:30;
          right:0;
          top:40px;
          min-width:165px;
          padding:6px;
          border:1px solid var(--saino-border);
          border-radius:13px;
          background:var(--saino-surface);
          box-shadow:0 10px 30px #0002;
        }

        .saino-feed-post-menu[hidden] {display:none}

        .saino-feed-post-menu button {
          display:block;
          width:100%;
          padding:12px;
          border:0;
          border-radius:8px;
          background:transparent;
          color:var(--saino-text);
          text-align:left;
        }

        .saino-feed-post-menu button.danger {
          color:var(--saino-danger,#d94343);
        }

        .saino-feed-post-menu button:hover {
          background:var(--saino-surface-muted);
        }

        .saino-feed-selected-preview[hidden] {display:none}
      </style>
    `;
  }

  function closeDialog() {
    const dialog = document.querySelector(
      ".saino-feed-dialog"
    );

    if (dialog) {
      dialog.close();
      dialog.remove();
    }

    drag = null;
  }

  function openDialog(title, content, actions) {
    closeDialog();

    const dialog = document.createElement("dialog");
    dialog.className = "saino-feed-dialog";

    dialog.innerHTML = `
      ${dialogStyles()}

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

      dialog.addEventListener("close", () => finish(false), {
        once: true
      });
    });
  }

  /* ---------------------------------------------------------
     POST RENDER
  --------------------------------------------------------- */

  function renderPost(post) {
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
                    aria-expanded="false"
                    aria-label="${t("Post options", "पोस्टका विकल्प")}"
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
                    >✎ ${t("Edit post", "पोस्ट सम्पादन")}</button>

                    <button
                      type="button"
                      class="danger"
                      data-feed-action="delete"
                      data-post-id="${escape(id)}"
                    >⌫ ${t("Delete post", "पोस्ट मेटाउनुहोस्")}</button>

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

        ${
          media && image
            ? `
              <a
                class="saino-feed-media-link"
                href="${escape(media)}"
                target="_blank"
                rel="noopener noreferrer"
              >
                <img
                  class="saino-feed-media"
                  src="${escape(media)}"
                  alt="${t("Post photo", "पोस्टको फोटो")}"
                  loading="lazy"
                >
              </a>
            `
            : ""
        }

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
              ? posts.map(renderPost).join("")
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

  async function loadFeed(append = false) {
    const api = service();

    if (!api?.getFeed || loading) return;

    loading = true;
    const token = ++requestId;

    if (!append) {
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

      const seen = new Set(posts.map(p => String(p.id)));

      const fresh = batch.filter(
        p => !seen.has(String(p.id))
      );

      posts = append
        ? [...posts, ...fresh]
        : fresh;

      if (batch.length) {
        cursor = batch[batch.length - 1].createdAt || "";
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
     CROP IMAGE
  --------------------------------------------------------- */

  function openCrop(file) {
    if (cropURL) URL.revokeObjectURL(cropURL);

    cropURL = URL.createObjectURL(file);
    cropImage = new Image();

    cropImage.onload = () => {
      cropZoom = 1;
      cropX = 0;
      cropY = 0;
      cropRatio = "original";

      const gif = file.type === "image/gif";

      const content = `
        <p>
          ${gif
            ? t(
                "Animated GIF will be preserved without cropping.",
                "GIF को Animation जस्ताको तस्तै राखिनेछ।"
              )
            : t(
                "Drag to position the photo and use Zoom to adjust.",
                "फोटो तानेर मिलाउनुहोस् र Zoom प्रयोग गर्नुहोस्।"
              )
          }
        </p>

        <div class="saino-crop-stage">
          <div
            class="saino-crop-window"
            data-crop-window
          >
            <img
              data-crop-image
              src="${escape(cropURL)}"
              alt=""
            >
          </div>
        </div>

        <div class="saino-crop-controls">

          <label>
            ${t("Crop ratio", "Crop अनुपात")}

            <select data-crop-ratio ${gif ? "disabled" : ""}>
              <option value="original">${t("Original", "मूल")}</option>
              <option value="1">1:1 Square</option>
              <option value="0.8">4:5 Portrait</option>
              <option value="1.7777778">16:9 Landscape</option>
            </select>
          </label>

          <label>
            ${t("Zoom", "Zoom")}

            <input
              type="range"
              data-crop-zoom
              min="1"
              max="3"
              step="0.01"
              value="1"
              ${gif ? "disabled" : ""}
            >
          </label>

        </div>
      `;

      const dialog = openDialog(
        t("Adjust photo", "फोटो मिलाउनुहोस्"),
        content,
        `
          <button
            type="button"
            class="secondary"
            data-crop-cancel
          >${t("Cancel", "रद्द गर्नुहोस्")}</button>

          <button
            type="button"
            data-crop-save
          >${t("Use photo", "फोटो राख्नुहोस्")}</button>
        `
      );

      const viewport = dialog.querySelector(
        "[data-crop-window]"
      );

      const image = dialog.querySelector(
        "[data-crop-image]"
      );

      image.draggable = false;

      if (gif) {
        image.style.objectFit = "contain";
      }

      const update = () => updateCrop(dialog);

      dialog.querySelector(
        "[data-crop-ratio]"
      ).addEventListener("change", event => {
        cropRatio = event.target.value;
        cropX = cropY = 0;
        update();
      });

      dialog.querySelector(
        "[data-crop-zoom]"
      ).addEventListener("input", event => {
        cropZoom = Number(event.target.value);
        update();
      });

      viewport.addEventListener("pointerdown", event => {
        if (gif) return;

        drag = {
          x: event.clientX,
          y: event.clientY,
          ox: cropX,
          oy: cropY
        };

        viewport.setPointerCapture(event.pointerId);
      });

      viewport.addEventListener("pointermove", event => {
        if (!drag) return;

        cropX = drag.ox + event.clientX - drag.x;
        cropY = drag.oy + event.clientY - drag.y;

        update();
      });

      ["pointerup", "pointercancel", "lostpointercapture"]
        .forEach(name => {
          viewport.addEventListener(name, () => {
            drag = null;
          });
        });

      dialog.querySelector(
        "[data-crop-cancel]"
      ).addEventListener("click", closeDialog);

      dialog.querySelector(
        "[data-crop-save]"
      ).addEventListener("click", async () => {
        const button = dialog.querySelector("[data-crop-save]");
        button.disabled = true;

        try {
          selectedFile = gif
            ? file
            : await createCroppedFile(file, dialog);

          closeDialog();

          if (cropURL) URL.revokeObjectURL(cropURL);

          cropURL = "";
          cropImage = null;

          const name = document.querySelector(
            "[data-feed-file-name]"
          );

          if (name) name.textContent = selectedFile.name;

          showPreview();

        } catch (error) {
          button.disabled = false;

          toast(
            error?.message ||
            t("Photo processing failed.", "फोटो तयार गर्न सकिएन।"),
            true
          );
        }
      });

      global.requestAnimationFrame(update);
    };

    cropImage.onerror = () => {
      toast(
        t("Could not open this photo.", "फोटो खोल्न सकिएन।"),
        true
      );
    };

    cropImage.src = cropURL;
  }

  function updateCrop(dialog) {
    if (!cropImage) return;

    const viewport = dialog.querySelector(
      "[data-crop-window]"
    );

    const ratio = cropRatio === "original"
      ? cropImage.naturalWidth / cropImage.naturalHeight
      : Number(cropRatio);

    const width = Math.min(
      420,
      Math.max(220, innerWidth - 100)
    );

    const height = width / ratio;

    viewport.style.width = `${width}px`;
    viewport.style.height = `${Math.min(height, 520)}px`;

    const rect = viewport.getBoundingClientRect();

    const scale = Math.max(
      rect.width / cropImage.naturalWidth,
      rect.height / cropImage.naturalHeight
    ) * cropZoom;

    const rw = cropImage.naturalWidth * scale;
    const rh = cropImage.naturalHeight * scale;

    cropX = Math.max(
      -(rw - rect.width) / 2,
      Math.min((rw - rect.width) / 2, cropX)
    );

    cropY = Math.max(
      -(rh - rect.height) / 2,
      Math.min((rh - rect.height) / 2, cropY)
    );

    const image = dialog.querySelector(
      "[data-crop-image]"
    );

    image.style.width = `${rw}px`;
    image.style.height = `${rh}px`;

    image.style.left = `calc(50% + ${cropX}px)`;
    image.style.top = `calc(50% + ${cropY}px)`;

    image.style.transform = "translate(-50%,-50%)";

    dialog.dataset.cropScale = String(scale);
  }

  function createCroppedFile(file, dialog) {
    return new Promise((resolve, reject) => {
      const viewport = dialog.querySelector(
        "[data-crop-window]"
      );

      const rect = viewport.getBoundingClientRect();
      const scale = Number(dialog.dataset.cropScale);

      if (!scale || !rect.width || !rect.height) {
        reject(new Error("Crop क्षेत्र तयार छैन।"));
        return;
      }

      const sx = Math.max(
        0,
        Math.min(
          cropImage.naturalWidth - rect.width / scale,
          (cropImage.naturalWidth - rect.width / scale) / 2 -
            cropX / scale
        )
      );

      const sy = Math.max(
        0,
        Math.min(
          cropImage.naturalHeight - rect.height / scale,
          (cropImage.naturalHeight - rect.height / scale) / 2 -
            cropY / scale
        )
      );

      const sw = rect.width / scale;
      const sh = rect.height / scale;

      const canvas = document.createElement("canvas");

      const outputWidth = 1200;
      const outputHeight = Math.round(
        outputWidth * rect.height / rect.width
      );

      canvas.width = outputWidth;
      canvas.height = outputHeight;

      const context = canvas.getContext("2d");

      if (!context) {
        reject(new Error("Photo editor उपलब्ध छैन।"));
        return;
      }

      context.drawImage(
        cropImage,
        sx, sy, sw, sh,
        0, 0, outputWidth, outputHeight
      );

      const type = file.type === "image/png"
        ? "image/png"
        : file.type === "image/webp"
          ? "image/webp"
          : "image/jpeg";

      canvas.toBlob(blob => {
        if (!blob) {
          reject(new Error("फोटो तयार गर्न सकिएन।"));
          return;
        }

        const ext = type.split("/")[1].replace("jpeg", "jpg");

        resolve(new File(
          [blob],
          `saino-post-${Date.now()}.${ext}`,
          { type, lastModified: Date.now() }
        ));

      }, type, 0.92);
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
