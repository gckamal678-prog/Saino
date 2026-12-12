
/* =========================================================
   SAINO FEED RENDERER
   Feed/post markup only. No Supabase calls or post mutations.
   Creation, editing and image cropping stay outside this file.
========================================================= */
(function (global) {
  "use strict";

  if (global.SainoFeedRenderer) return;

  function renderPost(post, index = 0, context = {}) {
    const { userId, t, escape, mediaURL, date, privacy } = context;
    const id = String(post.id || "");
    const own = Boolean(
      userId && String(post.authorId) === String(userId)
    );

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
              ${
                own
                  ? `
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
                  `
                  : `
                    <button
                      type="button"
                      data-feed-action="hide"
                      data-post-id="${escape(id)}"
                    >
                      ◉ ${t("Hide post", "पोस्ट लुकाउनुहोस्")}
                    </button>

                    <button
                      type="button"
                      data-feed-action="report"
                      data-post-id="${escape(id)}"
                    >
                      ⚑ ${t("Report post", "पोस्ट रिपोर्ट गर्नुहोस्")}
                    </button>
                  `
              }
            </div>
          </div>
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

  function renderFeed(context = {}) {
    const {
      ROOT,
      t,
      loading,
      posts,
      hasMore,
      selectedFile,
      showPreview,
      renderPost
    } = context;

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

  global.SainoFeedRenderer = Object.freeze({
    renderPost,
    renderFeed
  });
})(window);
