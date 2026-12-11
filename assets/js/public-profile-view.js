
/* =========================================================
   SAINO — PUBLIC PROFILE VIEW
   Overlay • HTML presentation
   Styling: assets/css/public-profile.css
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoPublicProfileView) return;

  let overlay = null;

  const safeURL = value => {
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
  };

  function initials(value) {
    return String(value || "S")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => Array.from(part)[0] || "")
      .join("")
      .toUpperCase() || "S";
  }

  function image(url, className, fallback, esc) {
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

  function ensureOverlay(tr) {
    if (overlay?.isConnected) return overlay;

    overlay = document.getElementById(
      "saino-public-profile-overlay"
    );

    if (overlay) return overlay;

    overlay = document.createElement("div");
    overlay.id = "saino-public-profile-overlay";
    overlay.hidden = true;

    overlay.innerHTML = `
      <main class="saino-public-shell" role="dialog"
        aria-modal="true"
        aria-label="${tr("Public profile", "सार्वजनिक प्रोफाइल")}">

        <header class="saino-public-header">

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

    return overlay;
  }

  function content(root) {
    return root?.querySelector("[data-public-content]") || null;
  }

  function renderLoading(root, tr) {
    const node = content(root);
    if (!node) return;

    node.innerHTML = `
      <div class="saino-public-loading">
        ${tr("Loading profile…", "प्रोफाइल लोड हुँदैछ…")}
      </div>`;
  }

  function renderError(root, message) {
    const node = content(root);
    if (!node) return;

    node.innerHTML = `
      <div class="saino-public-error">
        ${message}
      </div>`;
  }

  function formatDate(value, english) {
    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    return new Intl.DateTimeFormat(
      english ? "en" : "ne",
      { dateStyle: "medium" }
    ).format(date);
  }

  function renderRelationship(ctx) {
    const { relationship, busy, tr } = ctx;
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

  function renderBirthday(birthday, tr, esc, english) {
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
          english ? "en" : "ne",
          { month: "long", day: "numeric" }
        ))}</div>
      </div>`;
  }

  function renderExperiences(experiences, tr, esc, english) {
    if (!experiences.length) return "";

    return experiences.map(item => {
      const title = item.roleTitle || "";
      const organization = item.organizationName || "";

      const dates = [
        formatDate(item.startDate, english),
        item.isCurrent
          ? tr("Present", "हालसम्म")
          : formatDate(item.endDate, english)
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

  function getPostState(postId, postStates) {
    return postStates[String(postId)] || {
      likes: 0,
      liked: false,
      myReaction: null,
      reactionCounts: {},
      saved: false
    };
  }

  function renderPost(post, ctx) {
    const {
      postStates,
      reactionEmojis,
      tr,
      esc,
      english
    } = ctx;

    const postId = String(post.id || "");
    const media = safeURL(post.mediaUrl);
    const isImage = String(post.mediaType || "")
      .startsWith("image/");
    const state = getPostState(postId, postStates);

    return `
      <article class="saino-public-post"
        data-public-post-id="${esc(postId)}">

        <div class="saino-public-muted">
          ${esc(formatDate(post.createdAt, english))}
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

        <div class="saino-public-reaction-picker"
          role="group"
          aria-label="${tr("Choose a reaction", "प्रतिक्रिया छान्नुहोस्")}">
          ${reactionEmojis.map(emoji => `
            <button type="button"
              data-public-action="reaction-option"
              data-post-id="${esc(postId)}"
              data-emoji="${emoji}"
              aria-label="${esc(
                emoji === "🌹" ? tr("Like", "मन पर्यो") :
                emoji === "😘" ? tr("Love", "माया") :
                emoji === "😢" ? tr("Sad", "दुःखी") :
                emoji === "😠" ? tr("Angry", "रिस") :
                tr("Funny", "हाँसो")
              )}"
              aria-pressed="${String(state.myReaction === emoji)}"
              class="${state.myReaction === emoji ? "is-active" : ""}">
              ${emoji}
            </button>
          `).join("")}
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

  function findPostArticle(root, postId) {
    const id = String(postId || "");

    return [
      ...(root?.querySelectorAll("[data-public-post-id]") || [])
    ].find(article =>
      article.dataset.publicPostId === id
    ) || null;
  }

  function updatePostInteractionUI(root, postId, ctx) {
    const {
      postStates,
      posts,
      tr,
      esc
    } = ctx;

    const id = String(postId || "");
    const article = findPostArticle(root, id);

    if (!article) return;

    const state = getPostState(id, postStates);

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

    article.querySelectorAll(
      '[data-public-action="reaction-option"]'
    ).forEach(option => {
      const selected = state.myReaction === option.dataset.emoji;
      option.classList.toggle("is-active", selected);
      option.setAttribute("aria-pressed", String(selected));
    });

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

  function renderPostComments(root, postId, comments, ctx) {
    const { currentUserId, tr, esc } = ctx;

    const host = findPostArticle(root, postId)?.querySelector(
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

  function render(ctx) {
    const {
      profile,
      birthday,
      experiences,
      posts,
      relationship,
      busy,
      postStates,
      reactionEmojis,
      tr,
      esc,
      english,
      root
    } = ctx;

    const node = content(root);

    if (!profile || !node) return;

    const name =
      profile.name ||
      [profile.firstName, profile.lastName]
        .filter(Boolean)
        .join(" ") ||
      tr("Saino member", "Saino सदस्य");

    const avatar = profile.avatar || "";
    const cover = profile.cover || "";

    node.innerHTML = `
      <section>
        ${image(cover, "saino-public-cover", "", esc)}

        ${image(
          avatar,
          "saino-public-avatar",
          initials(name),
          esc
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
            ${renderRelationship({
              relationship,
              busy,
              tr
            })}
          </div>
        </div>
      </section>

      ${(birthday || experiences.length)
        ? `
          <section class="saino-public-section">
            <h3>${tr("About", "विवरण")}</h3>
            ${renderBirthday(birthday, tr, esc, english)}
            ${renderExperiences(experiences, tr, esc, english)}
          </section>`
        : ""}

      <section class="saino-public-section">
        <h3>${tr("Posts", "पोस्टहरू")}</h3>

        ${posts.length
          ? posts.map(post => renderPost(post, {
              postStates,
              reactionEmojis,
              tr,
              esc,
              english
            })).join("")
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

  global.SainoPublicProfileView = Object.freeze({
    ensureOverlay,
    renderLoading,
    renderError,
    render,
    renderPostComments,
    updatePostInteractionUI
  });

})(window);
