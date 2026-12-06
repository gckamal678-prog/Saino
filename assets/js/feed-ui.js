
/* Saino Feed UI — Supabase Posts + crop preview + post actions. */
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
  let editing = false;
  let requestToken = 0;
  let posts = [];
  let oldestCreatedAt = "";
  let hasMore = true;
  let currentUserId = "";

  let selectedFile = null;
  let cropObjectURL = "";
  let cropImage = null;
  let cropZoom = 1;
  let cropOffsetX = 0;
  let cropOffsetY = 0;
  let cropDragging = false;
  let cropPointer = null;
  let cropRatio = "original";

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
      if (!host.childElementCount) host.remove();
    }, 3200);
  }

  function openAuthorProfile(userId) {
    const id = String(userId || "").trim();

    if (!id) {
      showToast(
        text("Profile is unavailable.", "प्रोफाइल उपलब्ध छैन।"),
        "error"
      );
      return false;
    }

    const navigation = global.SainoNavigation;

    if (typeof navigation?.openPublicProfile === "function") {
      const opened = navigation.openPublicProfile(id);
      if (opened !== false) return true;
    }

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
              ? `
                <div class="saino-feed-post-menu-wrap">

                  <button
                    type="button"
                    class="saino-feed-more-button"
                    data-feed-action="menu"
                    data-post-id="${escapeHTML(post.id)}"
                    aria-label="${text(
                      "Post options",
                      "पोस्टका विकल्प"
                    )}"
                    aria-expanded="false"
                  >⋮</button>

                  <div
                    class="saino-feed-post-menu"
                    data-feed-menu="${escapeHTML(post.id)}"
                    hidden
                  >
                    <button
                      type="button"
                      data-feed-action="edit"
                      data-post-id="${escapeHTML(post.id)}"
                    >
                      ${text("Edit post", "पोस्ट सम्पादन")}
                    </button>

                    <button
                      type="button"
                      class="danger"
                      data-feed-action="delete"
                      data-post-id="${escapeHTML(post.id)}"
                    >
                      ${text("Delete post", "पोस्ट मेटाउनुहोस्")}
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
        >×</button>

        <div class="saino-feed-heading">
          <h1>${text("Feed", "फिड")}</h1>
          <p>${text(
            "Updates from the Saino community",
            "Saino समुदायका नयाँ अपडेटहरू"
          )}</p>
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

        <div
          class="saino-feed-selected-preview"
          data-feed-selected-preview
          hidden
        ></div>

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

    if (selectedFile) showSelectedPreview(panel);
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

    if (currentView === "feed") renderFeed();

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

  function clearSelectedFile() {
    selectedFile = null;

    const input = document.querySelector(
      '[data-feed-form] input[name="media"]'
    );

    if (input) input.value = "";

    const name = document.querySelector(
      "[data-feed-file-name]"
    );

    if (name) name.textContent = "";

    const preview = document.querySelector(
      "[data-feed-selected-preview]"
    );

    if (preview) {
      preview.hidden = true;
      preview.innerHTML = "";
    }
  }

  function showSelectedPreview(panel = document) {
    const preview = panel.querySelector(
      "[data-feed-selected-preview]"
    );

    if (!preview || !selectedFile) return;

    const url = URL.createObjectURL(selectedFile);

    preview.hidden = false;

    preview.innerHTML = `
      <img
        src="${url}"
        alt="${text(
          "Selected photo preview",
          "छानिएको फोटोको पूर्वावलोकन"
        )}"
      >
      <button type="button" data-feed-action="remove-selected">
        ${text("Remove", "हटाउनुहोस्")}
      </button>
    `;

    const img = preview.querySelector("img");

    img.addEventListener(
      "load",
      () => URL.revokeObjectURL(url),
      { once: true }
    );
  }

  function openDialog(title, body, actions) {
    closeDialog();

    const dialog = document.createElement("dialog");
    dialog.className = "saino-feed-dialog";

    dialog.innerHTML = `
      <form method="dialog" class="saino-feed-dialog-card">

        <div class="saino-feed-dialog-head">
          <h2>${escapeHTML(title)}</h2>
          <button
            type="button"
            data-dialog-close
            aria-label="${text("Close", "बन्द गर्नुहोस्")}"
          >×</button>
        </div>

        <div class="saino-feed-dialog-body">
          ${body}
        </div>

        <div class="saino-feed-dialog-actions">
          ${actions}
        </div>

      </form>
    `;

    document.body.appendChild(dialog);

    dialog.addEventListener("click", event => {
      if (event.target === dialog) closeDialog();
    });

    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      closeDialog();
    });

    dialog.showModal();

    return dialog;
  }

  function closeDialog() {
    const dialog = document.querySelector(
      ".saino-feed-dialog"
    );

    if (dialog) {
      try {
        dialog.close();
      } catch (_) {}

      dialog.remove();
    }

    cropDragging = false;
  }

  function confirmAction(message, title = "") {
    return new Promise(resolve => {
      const dialog = openDialog(
        title || text("Please confirm", "पुष्टि गर्नुहोस्"),
        `<p>${escapeHTML(message)}</p>`,
        `
          <button
            type="button"
            class="secondary"
            data-dialog-cancel
          >
            ${text("Cancel", "रद्द गर्नुहोस्")}
          </button>

          <button
            type="button"
            class="danger"
            data-dialog-confirm
          >
            ${text("Confirm", "पुष्टि गर्नुहोस्")}
          </button>
        `
      );

      dialog.querySelector(
        "[data-dialog-cancel]"
      ).addEventListener("click", () => {
        closeDialog();
        resolve(false);
      });

      dialog.querySelector(
        "[data-dialog-confirm]"
      ).addEventListener("click", () => {
        closeDialog();
        resolve(true);
      });

      dialog.querySelector(
        "[data-dialog-close]"
      ).addEventListener("click", () => {
        closeDialog();
        resolve(false);
      });
    });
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

    const submit = form.querySelector("[data-feed-submit]");

    const content = String(
      form.elements.text?.value || ""
    ).trim();

    const file = selectedFile || null;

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
      clearSelectedFile();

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

    const confirmed = await confirmAction(
      text(
        "Delete this post? This cannot be undone.",
        "यो पोस्ट स्थायी रूपमा मेटाउने हो? यो कार्य फिर्ता गर्न सकिँदैन।"
      ),
      text("Delete post", "पोस्ट मेटाउनुहोस्")
    );

    if (!confirmed) return;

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

  async function editPost(postId) {
    const post = posts.find(
      item => String(item.id) === String(postId)
    );

    const service = api();

    if (!post || !service?.updatePost || editing) return;

    const body = `
      <label class="saino-feed-edit-label">
        ${text("Post text", "पोस्टको विवरण")}

        <textarea
          name="edit-text"
          maxlength="10000"
          rows="5"
        >${escapeHTML(post.text || "")}</textarea>
      </label>

      <label class="saino-feed-edit-label">
        ${text("Who can see this?", "यो पोस्ट कसले हेर्न सक्छ?")}

        <select name="edit-visibility">
          <option value="public" ${post.visibility === "public" ? "selected" : ""}>
            ${text("Public", "सबैले")}
          </option>

          <option value="friends" ${post.visibility === "friends" ? "selected" : ""}>
            ${text("Friends", "साथीहरू")}
          </option>

          <option value="only_me" ${post.visibility === "only_me" ? "selected" : ""}>
            ${text("Only me", "मात्र म")}
          </option>
        </select>
      </label>
    `;

    const dialog = openDialog(
      text("Edit post", "पोस्ट सम्पादन"),
      body,
      `
        <button
          type="button"
          class="secondary"
          data-dialog-cancel
        >
          ${text("Cancel", "रद्द गर्नुहोस्")}
        </button>

        <button type="button" data-dialog-save>
          ${text("Save changes", "परिवर्तन सुरक्षित गर्नुहोस्")}
        </button>
      `
    );

    dialog.querySelector(
      "[data-dialog-cancel]"
    ).addEventListener("click", closeDialog);

    dialog.querySelector(
      "[data-dialog-close]"
    ).addEventListener("click", closeDialog);

    dialog.querySelector(
      "[data-dialog-save]"
    ).addEventListener("click", async () => {
      const content = dialog.querySelector(
        '[name="edit-text"]'
      ).value.trim();

      const visibility = dialog.querySelector(
        '[name="edit-visibility"]'
      ).value;

      if (!content && !post.mediaUrl) {
        showToast(
          text(
            "Add text or keep a photo in this post.",
            "पोस्टमा विवरण लेख्नुहोस् वा फोटो हुनुपर्छ।"
          ),
          "error"
        );
        return;
      }

      editing = true;

      const save = dialog.querySelector(
        "[data-dialog-save]"
      );

      save.disabled = true;

      try {
        const result = await service.updatePost(
          postId,
          { text: content, visibility }
        );

        if (!result?.ok) {
          throw new Error(
            result?.message ||
            text(
              "Post could not be updated.",
              "पोस्ट अपडेट गर्न सकिएन।"
            )
          );
        }

        closeDialog();
        await loadFeed();

        showToast(
          text("Post updated.", "पोस्ट अपडेट भयो।")
        );

      } catch (error) {
        showToast(
          error?.message ||
          text(
            "Post could not be updated.",
            "पोस्ट अपडेट गर्न सकिएन।"
          ),
          "error"
        );

        save.disabled = false;

      } finally {
        editing = false;
      }
    });
  }

  function cropViewport(dialog) {
    return dialog.querySelector("[data-crop-viewport]");
  }

  function updateCropPreview(dialog) {
    if (!cropImage) return;

    const viewport = cropViewport(dialog);
    if (!viewport) return;

    const rect = viewport.getBoundingClientRect();

    const ratio =
      cropRatio === "original"
        ? cropImage.naturalWidth / cropImage.naturalHeight
        : Number(cropRatio);

    const availableWidth = Math.max(
      220,
      Math.min(560, (global.innerWidth || 380) - 64)
    );

    const width = Math.min(availableWidth, 430 * ratio);
    const height = width / ratio;

    viewport.style.width = `${width}px`;
    viewport.style.height = `${height}px`;

    const scale = Math.max(
      width / cropImage.naturalWidth,
      height / cropImage.naturalHeight
    ) * cropZoom;

    const renderedWidth = cropImage.naturalWidth * scale;
    const renderedHeight = cropImage.naturalHeight * scale;

    cropOffsetX = Math.max(
      -(renderedWidth - width) / 2,
      Math.min((renderedWidth - width) / 2, cropOffsetX)
    );

    cropOffsetY = Math.max(
      -(renderedHeight - height) / 2,
      Math.min((renderedHeight - height) / 2, cropOffsetY)
    );

    const image = dialog.querySelector("[data-crop-image]");

    image.style.width =
      `${cropImage.naturalWidth * scale}px`;

    image.style.height =
      `${cropImage.naturalHeight * scale}px`;

    image.style.left =
      `calc(50% + ${cropOffsetX}px)`;

    image.style.top =
      `calc(50% + ${cropOffsetY}px)`;

    image.style.transform = "translate(-50%, -50%)";

    dialog.dataset.cropScale = String(scale);
  }

  function openCropDialog(file) {
    if (cropObjectURL) {
      URL.revokeObjectURL(cropObjectURL);
    }

    cropObjectURL = URL.createObjectURL(file);
    cropImage = new Image();

    cropImage.onload = () => {
      cropZoom = 1;
      cropOffsetX = 0;
      cropOffsetY = 0;
      cropRatio = "original";

      const animated = file.type === "image/gif";

      const body = `
        <div class="saino-feed-crop-help">
          ${
            animated
              ? text(
                  "Animated GIFs are kept unchanged; cropping is unavailable for GIF.",
                  "चलायमान GIF जस्ताको तस्तै राखिन्छ; GIF मा Crop उपलब्ध छैन।"
                )
              : text(
                  "Drag the photo to position it. Use zoom and aspect ratio to frame it.",
                  "फोटो तानेर मिलाउनुहोस्। Zoom र Ratio बाट फ्रेम मिलाउनुहोस्।"
                )
          }
        </div>

        <div class="saino-feed-crop-stage">
          <div
            class="saino-feed-crop-viewport"
            data-crop-viewport
          >
            <img
              data-crop-image
              src="${escapeHTML(cropObjectURL)}"
              alt=""
            >
          </div>
        </div>

        <div class="saino-feed-crop-controls">

          <label>
            ${text("Aspect ratio", "फोटोको अनुपात")}

            <select data-crop-ratio ${animated ? "disabled" : ""}>
              <option value="original">
                ${text("Original", "मूल")}
              </option>
              <option value="1">1:1</option>
              <option value="0.8">4:5</option>
              <option value="1.7777778">16:9</option>
            </select>
          </label>

          <label>
            ${text("Zoom", "जुम")}

            <input
              data-crop-zoom
              type="range"
              min="1"
              max="3"
              step="0.01"
              value="1"
              ${animated ? "disabled" : ""}
            >
          </label>

        </div>
      `;

      const dialog = openDialog(
        text("Adjust photo", "फोटो मिलाउनुहोस्"),
        body,
        `
          <button
            type="button"
            class="secondary"
            data-crop-cancel
          >
            ${text("Cancel", "रद्द गर्नुहोस्")}
          </button>

          <button type="button" data-crop-use>
            ${text("Use photo", "फोटो राख्नुहोस्")}
          </button>
        `
      );

      const img = dialog.querySelector("[data-crop-image]");
      img.draggable = false;

      if (animated) img.style.objectFit = "contain";

      dialog.querySelector(
        "[data-crop-cancel]"
      ).addEventListener("click", closeDialog);

      dialog.querySelector(
        "[data-dialog-close]"
      ).addEventListener("click", closeDialog);

      dialog.querySelector(
        "[data-crop-ratio]"
      ).addEventListener("change", event => {
        cropRatio = event.target.value;
        cropOffsetX = 0;
        cropOffsetY = 0;
        updateCropPreview(dialog);
      });

      dialog.querySelector(
        "[data-crop-zoom]"
      ).addEventListener("input", event => {
        cropZoom = Number(event.target.value);
        updateCropPreview(dialog);
      });

      const viewport = cropViewport(dialog);

      viewport.addEventListener("pointerdown", event => {
        if (animated) return;

        cropDragging = true;

        cropPointer = {
          x: event.clientX,
          y: event.clientY,
          ox: cropOffsetX,
          oy: cropOffsetY
        };

        viewport.setPointerCapture?.(event.pointerId);
      });

      viewport.addEventListener("pointermove", event => {
        if (!cropDragging || !cropPointer) return;

        cropOffsetX =
          cropPointer.ox + event.clientX - cropPointer.x;

        cropOffsetY =
          cropPointer.oy + event.clientY - cropPointer.y;

        updateCropPreview(dialog);
      });

      [
        "pointerup",
        "pointercancel",
        "lostpointercapture"
      ].forEach(name => {
        viewport.addEventListener(name, () => {
          cropDragging = false;
          cropPointer = null;
        });
      });

      dialog.querySelector(
        "[data-crop-use]"
      ).addEventListener("click", async () => {
        try {
          if (animated) {
            selectedFile = file;
          } else {
            selectedFile = await makeCroppedFile(
              file,
              dialog
            );
          }

          closeDialog();

          if (cropObjectURL) {
            URL.revokeObjectURL(cropObjectURL);
          }

          cropObjectURL = "";
          cropImage = null;

          const name = document.querySelector(
            "[data-feed-file-name]"
          );

          if (name) name.textContent = selectedFile.name;

          showSelectedPreview();

        } catch (error) {
          showToast(
            error?.message ||
            text(
              "Could not crop this photo.",
              "फोटो Crop गर्न सकिएन।"
            ),
            "error"
          );
        }
      });

      global.requestAnimationFrame(() => {
        updateCropPreview(dialog);
      });
    };

    cropImage.onerror = () => {
      showToast(
        text(
          "Could not open this photo.",
          "फोटो खोल्न सकिएन।"
        ),
        "error"
      );
    };

    cropImage.src = cropObjectURL;
  }

  function makeCroppedFile(originalFile, dialog) {
    return new Promise((resolve, reject) => {
      const viewport = cropViewport(dialog);
      const rect = viewport.getBoundingClientRect();
      const scale = Number(dialog.dataset.cropScale || 1);

      if (!rect.width || !rect.height || !scale) {
        reject(
          new Error(
            text(
              "Crop area is not ready.",
              "Crop क्षेत्र तयार छैन।"
            )
          )
        );
        return;
      }

      const sx = Math.max(
        0,
        Math.min(
          cropImage.naturalWidth,
          cropImage.naturalWidth / 2 -
            (rect.width / 2 + cropOffsetX) / scale
        )
      );

      const sy = Math.max(
        0,
        Math.min(
          cropImage.naturalHeight,
          cropImage.naturalHeight / 2 -
            (rect.height / 2 + cropOffsetY) / scale
        )
      );

      const sw = Math.min(
        cropImage.naturalWidth - sx,
        rect.width / scale
      );

      const sh = Math.min(
        cropImage.naturalHeight - sy,
        rect.height / scale
      );

      const canvas = document.createElement("canvas");
      const outputWidth = 1200;

      const outputHeight = Math.max(
        1,
        Math.round(outputWidth * rect.height / rect.width)
      );

      canvas.width = outputWidth;
      canvas.height = outputHeight;

      const context = canvas.getContext("2d");

      if (!context) {
        reject(new Error("Photo editor is unavailable."));
        return;
      }

      context.drawImage(
        cropImage,
        sx,
        sy,
        sw,
        sh,
        0,
        0,
        outputWidth,
        outputHeight
      );

      const type =
        originalFile.type === "image/png"
          ? "image/png"
          : originalFile.type === "image/webp"
            ? "image/webp"
            : "image/jpeg";

      canvas.toBlob(blob => {
        if (!blob) {
          reject(
            new Error(
              text(
                "Could not process the photo.",
                "फोटो तयार गर्न सकिएन।"
              )
            )
          );
          return;
        }

        const extension =
          type === "image/png"
            ? "png"
            : type === "image/webp"
              ? "webp"
              : "jpg";

        resolve(
          new File(
            [blob],
            `saino-post-${Date.now()}.${extension}`,
            { type, lastModified: Date.now() }
          )
        );
      }, type, 0.92);
    });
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

      if (!profileButton.disabled) {
        openAuthorProfile(profileButton.dataset.userId);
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

    const id = action.dataset.postId;

    switch (action.dataset.feedAction) {
      case "close":
        showChats();
        break;

      case "refresh":
        loadFeed();
        break;

      case "more":
        loadFeed({ append: true });
        break;

      case "menu": {
        const menu = document.querySelector(
          `[data-feed-menu="${CSS.escape(id)}"]`
        );

        if (menu) {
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
        }
        break;
      }

      case "edit":
        document.querySelectorAll(
          ".saino-feed-post-menu"
        ).forEach(item => {
          item.hidden = true;
        });
        editPost(id);
        break;

      case "delete":
        document.querySelectorAll(
          ".saino-feed-post-menu"
        ).forEach(item => {
          item.hidden = true;
        });
        deletePost(id);
        break;

      case "remove-selected":
        clearSelectedFile();
        break;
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
      !event.target.matches(
        '[data-feed-form] input[name="media"]'
      )
    ) return;

    const file = event.target.files?.[0];

    if (!file) {
      clearSelectedFile();
      return;
    }

    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
      showToast(
        text(
          "Choose a JPG, PNG, WebP or GIF image.",
          "JPG, PNG, WebP वा GIF फोटो छान्नुहोस्।"
        ),
        "error"
      );
      event.target.value = "";
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      showToast(
        text(
          "Photo must be 10 MB or smaller.",
          "फोटो 10 MB वा सोभन्दा कम हुनुपर्छ।"
        ),
        "error"
      );
      event.target.value = "";
      return;
    }

    event.target.value = "";
    openCropDialog(file);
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

  global.addEventListener(
    "saino:language-change",
    () => {
      if (currentView === "feed") renderFeed();
    }
  );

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
