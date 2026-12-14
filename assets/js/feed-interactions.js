/* Saino Feed Interactions UI — comments, permissions, reactions and saved posts. */
(function (global) {
  "use strict";

  if (global.SainoFeedInteractions) return;

  const service = () => global.KSKSupabasePostInteractions;
  const isEnglish = () => global.KSKLanguage?.getLanguage?.() === "en";
  const text = (en, ne) => isEnglish() ? en : ne;

  const ROSE_EMOJI = "🌹";
  const KISS_EMOJI = "😘";
  const SAD_EMOJI = "😢";
  const ANGRY_EMOJI = "😠";
  const NERD_EMOJI = "🤓";

  const REACTION_EMOJIS = Object.freeze([
    ROSE_EMOJI,
    KISS_EMOJI,
    SAD_EMOJI,
    ANGRY_EMOJI,
    NERD_EMOJI
  ]);

  const REACTION_NAMES = Object.freeze({
    rose: ROSE_EMOJI,
    kiss: KISS_EMOJI,
    sad: SAD_EMOJI,
    angry: ANGRY_EMOJI,
    nerd: NERD_EMOJI
  });

  const REACTION_LABELS = Object.freeze({
    [ROSE_EMOJI]: text("Rose", "गुलाब"),
    [KISS_EMOJI]: text("Kiss", "माया"),
    [SAD_EMOJI]: text("Sad", "दुःखी"),
    [ANGRY_EMOJI]: text("Angry", "रिस"),
    [NERD_EMOJI]: text("Nerd", "ज्ञानी")
  });

  const LONG_PRESS_DELAY = 480;

  const states = new Map();
  const commentsCache = new Map();
  const commentReactionStates = new Map();
  const openComments = new Set();
  const pending = new Set();

  let observer = null;
  let scheduled = false;
  let currentUserId = "";
  let longPressTimer = null;
  let longPressButton = null;

  const escapeHTML = value =>
    String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);

  function toast(message, type = "success") {
    const value = String(message || "").trim();
    if (!value) return;

    let host = document.querySelector(".saino-toast-container");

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
    }, 3000);
  }

  function getCurrentUserId() {
    return String(
      currentUserId ||
      global.KSKSupabaseAuth?.getUser?.()?.id ||
      ""
    );
  }

  function getPostsMap() {
    const posts = global.SainoFeedUI?.getPosts?.() || [];
    return new Map(
      posts.map(post => [String(post.id), post])
    );
  }

  function closeReactionPicker(article) {
    const picker = article?.querySelector("[data-reaction-picker]");
    if (picker) picker.hidden = true;
  }

  function closeAllReactionPickers(except = null) {
    document.querySelectorAll(
      ".saino-feed-post [data-reaction-picker], " +
      ".saino-feed-post [data-comment-reaction-picker]"
    ).forEach(picker => {
      if (picker !== except) picker.hidden = true;
    });
  }

  function updateCard(article, post) {
    const state = states.get(String(post.id)) || {
      likes: 0,
      liked: false,
      myReaction: null,
      reactionCounts: {},
      saved: false
    };

    const like = article.querySelector(
      '[data-interaction="like"]'
    );

    const save = article.querySelector(
      '[data-interaction="save"]'
    );

    const comment = article.querySelector(
      '[data-interaction="comments"]'
    );

    if (like) {
      const selected = state.myReaction || ROSE_EMOJI;

      like.innerHTML =
        `<span class="saino-like-emoji" aria-hidden="true">${selected}</span>` +
        `<span class="saino-like-count">${Number(state.likes || 0)}</span>`;

      like.classList.toggle(
        "has-reaction",
        Boolean(state.myReaction)
      );

      like.classList.toggle(
        "is-active",
        Boolean(state.myReaction)
      );

      like.setAttribute(
        "aria-pressed",
        String(Boolean(state.myReaction))
      );

      like.setAttribute(
        "aria-label",
        state.myReaction
          ? text(
              `Your reaction: ${REACTION_LABELS[state.myReaction] || state.myReaction}. Long press to change.`,
              `तपाईंको प्रतिक्रिया ${REACTION_LABELS[state.myReaction] || state.myReaction}। परिवर्तन गर्न लामो थिच्नुहोस्।`
            )
          : text(
              "Like. Long press to choose a reaction.",
              "मन पर्यो। Reaction छान्न लामो थिच्नुहोस्।"
            )
      );
    }

    const picker = article.querySelector(
      "[data-reaction-picker]"
    );

    if (picker) {
      picker.querySelectorAll("[data-reaction]").forEach(option => {
        const emoji = option.dataset.reaction;

        option.classList.toggle(
          "is-selected",
          emoji === state.myReaction
        );

        option.setAttribute(
          "aria-pressed",
          String(emoji === state.myReaction)
        );

        option.title =
          `${REACTION_LABELS[emoji] || emoji} · ${state.reactionCounts?.[emoji] || 0}`;
      });
    }

    if (save) {
      save.textContent = state.saved
        ? `🔖 ${text("Saved", "सुरक्षित भयो")}`
        : `🔖 ${text("Save", "सुरक्षित गर्नुहोस्")}`;

      save.classList.toggle(
        "is-active",
        Boolean(state.saved)
      );

      save.setAttribute(
        "aria-pressed",
        String(Boolean(state.saved))
      );
    }

    if (comment) {
      comment.innerHTML =
        `💬 ${text("Comment", "टिप्पणी")} ` +
        `<span>${Number(post.commentCount || 0)}</span>`;
    }
  }

  /*
   * COMMENT PERMISSIONS
   *
   * Actual permissions are enforced by Supabase RLS.
   * These values only decide which controls are displayed.
   */

  function canEditComment(comment) {
    return Boolean(
      comment?.canEdit &&
      String(comment.userId) === getCurrentUserId()
    );
  }

  function canManageComment(comment) {
    return Boolean(comment?.canHide);
  }

  function canDeleteComment(comment) {
    return Boolean(comment?.canDelete);
  }

  /*
   * COMMENT RENDERING
   */

  function renderComments(article, postId, comments) {
  const host = article.querySelector(
    "[data-interaction-comments-list]"
  );

  if (!host) return;

  if (!comments.length) {
    host.innerHTML = `
      <p class="saino-feed-comments-empty">
        ${text("No comments yet.", "अहिलेसम्म टिप्पणी छैन।")}
      </p>
    `;
    return;
  }

  host.innerHTML = comments.map(comment => {
    const commentId = String(comment.id);
    const hidden = Boolean(comment.isHidden);

    const canHide = canManageComment(comment);
    const canDelete = canDeleteComment(comment);
    const canEdit = canEditComment(comment);

    const state = commentReactionStates.get(commentId) || {
      count: 0,
      liked: false,
      myReaction: null,
      dislikes: 0,
      disliked: false
    };

    const commentMenu = `
      <details class="saino-feed-comment-menu">
        <summary
          aria-label="${text(
            "Comment options",
            "टिप्पणीका विकल्प"
          )}"
          title="${text("Options", "विकल्प")}"
        >⋮</summary>

        <div class="saino-feed-comment-menu-items">
          ${
            canEdit && !hidden
              ? `
                <button
                  type="button"
                  data-interaction="edit-comment"
                  data-comment-id="${escapeHTML(commentId)}"
                  data-post-id="${escapeHTML(postId)}"
                >
                  ✎ ${text("Edit", "सम्पादन")}
                </button>
              `
              : ""
          }

          ${
            canHide
              ? `
                <button
                  type="button"
                  data-interaction="${hidden ? "unhide-comment" : "hide-comment"}"
                  data-comment-id="${escapeHTML(commentId)}"
                  data-post-id="${escapeHTML(postId)}"
                >
                  ${hidden
                    ? text("Unhide", "देखाउनुहोस्")
                    : text("Hide", "लुकाउनुहोस्")}
                </button>
              `
              : ""
          }

          ${
            canDelete
              ? `
                <button
                  type="button"
                  class="saino-feed-comment-delete"
                  data-interaction="delete-comment"
                  data-comment-id="${escapeHTML(commentId)}"
                  data-post-id="${escapeHTML(postId)}"
                >
                  × ${text("Delete", "मेटाउनुहोस्")}
                </button>
              `
              : ""
          }

          <button
            type="button"
            disabled
            title="${text(
              "Comment reporting will be enabled after its secure database support is added.",
              "कमेन्ट रिपोर्ट सुविधा सुरक्षित database व्यवस्था बनेपछि उपलब्ध हुनेछ।"
            )}"
          >
            ⚑ ${text("Report", "रिपोर्ट")}
          </button>
        </div>
      </details>
    `;

    const header = `
      <div class="saino-feed-comment-header">
        <button
          type="button"
          class="saino-feed-comment-author"
          data-feed-profile="${escapeHTML(comment.userId || "")}"
          ${comment.userId ? "" : "disabled"}
        >
          ${escapeHTML(
            comment.author ||
            text("Saino member", "Saino सदस्य")
          )}
        </button>

        ${commentMenu}
      </div>
    `;

    const hiddenContent = `
      <div class="saino-feed-comment-hidden">
        ${text(
          "This comment is hidden.",
          "यो टिप्पणी लुकाइएको छ।"
        )}
      </div>
    `;

    const visibleContent = `
      <p class="saino-feed-comment-text">
        ${escapeHTML(comment.text || "").replace(/\n/g, "<br>")}
      </p>

      <div class="saino-feed-comment-actions">

        <button
          type="button"
          data-interaction="reply-comment"
          data-comment-id="${escapeHTML(commentId)}"
          data-post-id="${escapeHTML(postId)}"
        >
          ↩ ${text("Reply", "जवाफ")}
        </button>

        <button
          type="button"
          data-interaction="comment-like"
          data-comment-id="${escapeHTML(commentId)}"
          data-post-id="${escapeHTML(postId)}"
          class="${state.liked ? "is-active" : ""}"
          aria-pressed="${String(Boolean(state.liked))}"
          aria-label="${text(
            "Like. Long press to choose emoji.",
            "Like गर्न वा emoji छान्न लामो थिच्नुहोस्।"
          )}"
        >
          ${
            state.myReaction && state.myReaction !== "👎"
              ? state.myReaction
              : "👍"
          }
          <span>${Number(state.count || 0)}</span>
        </button>

        <button
          type="button"
          data-interaction="comment-dislike"
          data-comment-id="${escapeHTML(commentId)}"
          data-post-id="${escapeHTML(postId)}"
          class="${state.disliked ? "is-active" : ""}"
          aria-pressed="${String(Boolean(state.disliked))}"
          aria-label="${text("Dislike", "मन परेन")}"
        >
          👎 <span>${Number(state.dislikes || 0)}</span>
        </button>

        <div
          class="saino-reaction-picker"
          data-comment-reaction-picker
          hidden
          role="group"
          aria-label="${text(
            "Choose a comment reaction",
            "टिप्पणीको प्रतिक्रिया छान्नुहोस्"
          )}"
        >
          ${REACTION_EMOJIS.map(emoji => `
            <button
              type="button"
              data-interaction="comment-reaction-option"
              data-reaction="${escapeHTML(emoji)}"
              data-comment-id="${escapeHTML(commentId)}"
              data-post-id="${escapeHTML(postId)}"
              aria-label="${escapeHTML(
                REACTION_LABELS[emoji] || emoji
              )}"
            >${emoji}</button>
          `).join("")}
        </div>

      </div>
    `;

    return `
      <article
        class="saino-feed-comment ${hidden ? "is-hidden" : ""}"
        data-comment-id="${escapeHTML(commentId)}"
        data-comment-hidden="${String(hidden)}"
      >
        ${header}

        <div class="saino-feed-comment-body">
          ${hidden ? hiddenContent : visibleContent}
        </div>
      </article>
    `;
  }).join("");
}

  /*
   * DELETE CONFIRMATION
   */

  function confirmDeleteComment() {
    return new Promise(resolve => {
      const dialog = document.createElement("dialog");
      dialog.className =
        "saino-feed-dialog saino-comment-confirm";

      dialog.setAttribute(
        "aria-labelledby",
        "saino-comment-confirm-title"
      );

      dialog.innerHTML = `
        <div class="saino-dialog-inner">
          <div class="saino-dialog-heading">
            <h2 id="saino-comment-confirm-title">
              ${text("Delete comment?", "टिप्पणी मेटाउने?")}
            </h2>

            <button
              type="button"
              class="saino-dialog-close"
              data-confirm-cancel
              aria-label="${text("Close", "बन्द गर्नुहोस्")}"
            >×</button>
          </div>

          <div class="saino-dialog-content">
            <p>
              ${text(
                "This comment will be permanently deleted.",
                "यो टिप्पणी स्थायी रूपमा मेटिनेछ।"
              )}
            </p>
          </div>

          <div class="saino-dialog-actions">
            <button
              type="button"
              class="secondary"
              data-confirm-cancel
            >
              ${text("Cancel", "रद्द गर्नुहोस्")}
            </button>

            <button
              type="button"
              class="danger"
              data-confirm-delete
            >
              ${text("Delete", "मेटाउनुहोस्")}
            </button>
          </div>
        </div>
      `;

      document.body.appendChild(dialog);

      let settled = false;

      const finish = value => {
        if (settled) return;
        settled = true;

        if (dialog.open) dialog.close();
        dialog.remove();
        resolve(value);
      };

      dialog.querySelectorAll(
        "[data-confirm-cancel]"
      ).forEach(button => {
        button.addEventListener(
          "click",
          () => finish(false)
        );
      });

      dialog.querySelector(
        "[data-confirm-delete]"
      ).addEventListener(
        "click",
        () => finish(true)
      );

      dialog.addEventListener("cancel", event => {
        event.preventDefault();
        finish(false);
      });

      dialog.addEventListener("click", event => {
        if (event.target === dialog) finish(false);
      });

      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        finish(false);
      }
    });
  }

  /*
   * LOAD COMMENTS
   */

  async function loadComments(article, postId, force = false) {
    if (!force && commentsCache.has(postId)) {
      renderComments(
        article,
        postId,
        commentsCache.get(postId)
      );
      return;
    }

    const api = service();

    if (!api?.getComments) return;

    const result = await api.getComments(
      postId,
      { limit: 20 }
    );

    if (!result?.ok) {
      throw new Error(
        result?.message ||
        text(
          "Could not load comments.",
          "टिप्पणी लोड गर्न सकिएन।"
        )
      );
    }

    const comments = result.data || [];

    commentsCache.set(postId, comments);

    renderComments(article, postId, comments);

    await loadCommentReactions(
      article,
      postId,
      comments
    );
  }

  /*
   * LOAD COMMENT REACTIONS
   */

  async function loadCommentReactions(
    article,
    postId,
    comments
  ) {
    const api = service();

    if (!api?.getCommentReactionStates) return;

    const ids = (comments || [])
      .map(item => String(item.id || ""))
      .filter(Boolean);

    if (!ids.length) return;

    const result = await api.getCommentReactionStates(ids);

    if (!result?.ok) {
      console.warn(
        "Comment reactions could not be loaded:",
        result.message
      );
      return;
    }

    Object.entries(result.data || {}).forEach(
      ([id, state]) => {
        commentReactionStates.set(id, state);
      }
    );

    if (article?.isConnected) {
      renderComments(
        article,
        postId,
        comments || []
      );
    }
  }

  /*
   * DECORATE POST
   */

  function decorate(article, post) {
    if (
      article.dataset.interactionsReady === "true"
    ) {
      updateCard(article, post);
      return;
    }

    const actions = document.createElement("div");
    actions.className = "saino-feed-interactions";

    actions.innerHTML = `
      <button
        type="button"
        data-interaction="like"
        data-post-id="${escapeHTML(post.id)}"
        aria-pressed="false"
        aria-label="${text(
          "Like. Long press to choose a reaction.",
          "मन पर्यो। Reaction छान्न लामो थिच्नुहोस्।"
        )}"
      >
        <span class="saino-like-emoji" aria-hidden="true">🌹</span>
        <span class="saino-like-count">0</span>
      </button>

      <button
        type="button"
        data-interaction="comments"
        data-post-id="${escapeHTML(post.id)}"
      >
        💬 ${text("Comment", "टिप्पणी")}
        <span>${Number(post.commentCount || 0)}</span>
      </button>

      <button
        type="button"
        data-interaction="save"
        data-post-id="${escapeHTML(post.id)}"
        aria-pressed="false"
      >
        🔖 ${text("Save", "सुरक्षित गर्नुहोस्")}
      </button>
    `;

    const picker = document.createElement("div");
    picker.className = "saino-reaction-picker";
    picker.dataset.reactionPicker = post.id;
    picker.hidden = true;
    picker.setAttribute("role", "group");

    picker.setAttribute(
      "aria-label",
      text(
        "Choose a reaction",
        "प्रतिक्रिया छान्नुहोस्"
      )
    );

    picker.innerHTML = REACTION_EMOJIS.map(emoji => `
      <button
        type="button"
        data-interaction="reaction-option"
        data-reaction="${emoji}"
        data-post-id="${escapeHTML(post.id)}"
        aria-label="${REACTION_LABELS[emoji] || emoji}"
        title="${REACTION_LABELS[emoji] || emoji}"
        aria-pressed="false"
      >${emoji}</button>
    `).join("");

    const panel = document.createElement("section");
    panel.className = "saino-feed-comments-panel";
    panel.dataset.interactionCommentsPanel = post.id;
    panel.hidden = true;

    panel.innerHTML = `
      <div
        class="saino-feed-comments-list"
        data-interaction-comments-list
      ></div>

      <form
        class="saino-feed-comment-form"
        data-interaction-comment-form
        data-post-id="${escapeHTML(post.id)}"
        data-parent-id=""
      >
        <div
          class="saino-feed-replying-to"
          data-replying-to
          hidden
        >
          <span>
            ${text(
              "Replying to comment",
              "टिप्पणीको जवाफ दिँदै"
            )}
          </span>

          <button
            type="button"
            data-interaction="cancel-reply"
            data-post-id="${escapeHTML(post.id)}"
            aria-label="${text(
              "Cancel reply",
              "जवाफ रद्द गर्नुहोस्"
            )}"
          >×</button>
        </div>

        <textarea
          name="comment"
          rows="2"
          maxlength="5000"
          required
          placeholder="${text(
            "Write a comment…",
            "टिप्पणी लेख्नुहोस्…"
          )}"
        ></textarea>

        <button type="submit">
          ${text("Send", "पठाउनुहोस्")}
        </button>
      </form>
    `;

    article.append(actions, picker, panel);

    article.dataset.interactionsReady = "true";

    updateCard(article, post);
  }

  /*
   * HYDRATE FEED
   */

  async function hydrate() {
    scheduled = false;

    currentUserId = getCurrentUserId();

    const list = document.querySelector(
      ".saino-feed-list"
    );

    if (!list || !service()?.getPostStates) return;

    const posts = getPostsMap();

    const articles = [
      ...list.querySelectorAll(
        ".saino-feed-post[data-post-id]"
      )
    ];

    const missing = articles.filter(
      article =>
        article.dataset.interactionsReady !== "true"
    );

    if (!missing.length) {
      articles.forEach(article => {
        const post = posts.get(article.dataset.postId);
        if (post) updateCard(article, post);
      });

      return;
    }

    const ids = missing.map(
      article => article.dataset.postId
    );

    const result = await service().getPostStates(ids);

    if (!result?.ok) {
      missing.forEach(article => {
        const post = posts.get(article.dataset.postId);
        if (post) decorate(article, post);
      });

      toast(
        result?.message ||
        text(
          "Interactions could not be loaded.",
          "प्रतिक्रिया लोड गर्न सकिएन।"
        ),
        "error"
      );

      return;
    }

    Object.entries(result.data || {}).forEach(
      ([id, state]) => states.set(id, state)
    );

    missing.forEach(article => {
      const post = posts.get(article.dataset.postId);
      if (post) decorate(article, post);
    });
  }

  function scheduleHydrate() {
    if (scheduled) return;

    scheduled = true;
    global.setTimeout(hydrate, 60);
  }

  /*
   * ACTION LOCK
   */

  async function runAction(key, button, action) {
    if (pending.has(key)) return;

    pending.add(key);

    if (button) button.disabled = true;

    try {
      await action();

    } catch (error) {
      toast(
        error?.message ||
        text(
          "Action failed.",
          "काम पूरा हुन सकेन।"
        ),
        "error"
      );

    } finally {
      pending.delete(key);

      if (button?.isConnected) {
        button.disabled = false;
      }
    }
  }

  /*
   * LONG PRESS REACTION PICKER
   */

  function cancelLongPress() {
    if (longPressTimer !== null) {
      global.clearTimeout(longPressTimer);
    }

    longPressTimer = null;
    longPressButton = null;
  }

  function openLongPressPicker(button) {
    const isCommentLike =
      button.dataset.interaction === "comment-like";

    const container = isCommentLike
      ? button.closest(".saino-feed-comment-actions")
      : button.closest(".saino-feed-post");

    if (!container) return;

    const picker = isCommentLike
      ? container.querySelector("[data-comment-reaction-picker]")
      : container.querySelector("[data-reaction-picker]");

    if (!picker) return;

    closeAllReactionPickers(picker);
    picker.hidden = false;

    button.dataset.longPressHandled = "true";

    if (navigator.vibrate) {
      navigator.vibrate(25);
    }
  }

  document.addEventListener("pointerdown", event => {
    const button = event.target.closest(
      '[data-interaction="like"], [data-interaction="comment-like"]'
    );

    if (!button || button.disabled) return;

    if (
      event.pointerType === "mouse" &&
      event.button !== 0
    ) {
      return;
    }

    cancelLongPress();
    longPressButton = button;

    longPressTimer = global.setTimeout(() => {
      if (
        longPressButton === button &&
        button.isConnected
      ) {
        openLongPressPicker(button);
      }

      longPressTimer = null;
      longPressButton = null;
    }, LONG_PRESS_DELAY);
  });

  document.addEventListener("pointerup", cancelLongPress);
  document.addEventListener("pointercancel", cancelLongPress);

  document.addEventListener("pointermove", event => {
    if (
      longPressButton &&
      event.pointerType === "touch"
    ) {
      cancelLongPress();
    }
  });

  document.addEventListener("contextmenu", event => {
    if (
      event.target.closest(
        '[data-interaction="like"], [data-interaction="comment-like"]'
      )
    ) {
      event.preventDefault();
    }
  });

  /*
   * CLICK ACTIONS
   */

  document.addEventListener("click", event => {
    const button = event.target.closest(
      "[data-interaction]"
    );

    if (!button) {
      closeAllReactionPickers();
      return;
    }

    const type = button.dataset.interaction;
    const postId = String(button.dataset.postId || "");
    const article = button.closest(".saino-feed-post");

    if (!article || !postId) return;

    /*
     * POST REACTION OPTION
     */

    if (type === "reaction-option") {
      event.preventDefault();
      event.stopPropagation();

      const emoji = button.dataset.reaction;

      if (!REACTION_EMOJIS.includes(emoji)) return;

      closeReactionPicker(article);

      runAction(
        `reaction:${postId}`,
        button,
        async () => {
          const result = await service().toggleReaction(
            postId,
            emoji
          );

          if (!result?.ok) {
            throw new Error(result.message);
          }

          states.set(postId, result.data);

          const post = getPostsMap().get(postId);
          if (post) updateCard(article, post);
        }
      );

      return;
    }

    /*
     * POST LIKE
     */

    if (type === "like") {
      event.preventDefault();

      if (
        button.dataset.longPressHandled === "true"
      ) {
        delete button.dataset.longPressHandled;
        return;
      }

      closeAllReactionPickers();

      runAction(
        `reaction:${postId}`,
        button,
        async () => {
          const result = await service().toggleLike(postId);

          if (!result?.ok) {
            throw new Error(result.message);
          }

          states.set(postId, result.data);

          const post = getPostsMap().get(postId);
          if (post) updateCard(article, post);
        }
      );

      return;
    }

    /*
     * SAVE POST
     */

    if (type === "save") {
      event.preventDefault();

      runAction(
        `save:${postId}`,
        button,
        async () => {
          const result = await service().toggleSave(postId);

          if (!result?.ok) {
            throw new Error(result.message);
          }

          const previous = states.get(postId) || {
            likes: 0,
            liked: false,
            myReaction: null,
            reactionCounts: {},
            saved: false
          };

          states.set(postId, {
            ...previous,
            saved: Boolean(result.data.saved)
          });

          const post = getPostsMap().get(postId);
          if (post) updateCard(article, post);

          toast(
            result.data.saved
              ? text(
                  "Post saved.",
                  "पोस्ट सुरक्षित भयो।"
                )
              : text(
                  "Post removed from saved.",
                  "सुरक्षित सूचीबाट हटाइयो।"
                )
          );
        }
      );

      return;
    }

    /*
     * OPEN / CLOSE COMMENTS
     */

    if (type === "comments") {
      event.preventDefault();

      const panel = article.querySelector(
        "[data-interaction-comments-panel]"
      );

      if (!panel) return;

      const opening = panel.hidden;
      panel.hidden = !opening;

      if (opening) {
        openComments.add(postId);

        runAction(
          `comments:${postId}`,
          button,
          () => loadComments(article, postId, true)
        );

      } else {
        openComments.delete(postId);
      }

      return;
    }

    /*
     * CANCEL REPLY
     */

    if (type === "cancel-reply") {
      event.preventDefault();

      const form = article.querySelector(
        "[data-interaction-comment-form]"
      );

      if (form) {
        form.dataset.parentId = "";

        const notice = form.querySelector(
          "[data-replying-to]"
        );

        if (notice) notice.hidden = true;

        const field = form.elements.comment;

        if (field) {
          field.placeholder = text(
            "Write a comment…",
            "टिप्पणी लेख्नुहोस्…"
          );
        }
      }

      return;
    }

    /*
     * REPLY TO COMMENT
     */

    if (type === "reply-comment") {
      event.preventDefault();

      const commentId = String(
        button.dataset.commentId || ""
      );

      const comment = (
        commentsCache.get(postId) || []
      ).find(
        item => String(item.id) === commentId
      );

      const form = article.querySelector(
        "[data-interaction-comment-form]"
      );

      if (!form || !comment || comment.isHidden) return;

      form.dataset.parentId = commentId;

      const notice = form.querySelector(
        "[data-replying-to]"
      );

      if (notice) {
        notice.hidden = false;

        notice.querySelector("span").textContent =
          text("Replying to ", "जवाफ दिँदै: ") +
          (
            comment.author ||
            text("Saino member", "Saino सदस्य")
          );
      }

      const field = form.elements.comment;

      if (field) {
        field.placeholder = text(
          "Write a reply…",
          "जवाफ लेख्नुहोस्…"
        );

        field.focus();
      }

      return;
    }

    /*
     * COMMENT LIKE, DISLIKE AND EMOJI REACTIONS
     */

    if (
      type === "comment-like" ||
      type === "comment-dislike" ||
      type === "comment-reaction-option"
    ) {
      event.preventDefault();
      event.stopPropagation();

      if (
        type === "comment-like" &&
        button.dataset.longPressHandled === "true"
      ) {
        delete button.dataset.longPressHandled;
        return;
      }

      const commentId = String(
        button.dataset.commentId || ""
      );

      const emoji = type === "comment-dislike"
        ? "👎"
        : type === "comment-reaction-option"
          ? button.dataset.reaction
          : ROSE_EMOJI;

      if (
        type === "comment-reaction-option" &&
        !REACTION_EMOJIS.includes(emoji)
      ) {
        return;
      }

      closeAllReactionPickers();

      runAction(
        `comment-reaction:${commentId}`,
        button,
        async () => {
          const result =
            await service().toggleCommentReaction(
              commentId,
              emoji
            );

          if (!result?.ok) {
            throw new Error(result.message);
          }

          commentReactionStates.set(
            commentId,
            result.data
          );

          renderComments(
            article,
            postId,
            commentsCache.get(postId) || []
          );
        }
      );

      return;
    }

    /*
     * EDIT OWN COMMENT ONLY
     */

    if (type === "edit-comment") {
      event.preventDefault();

      const commentId = String(
        button.dataset.commentId || ""
      );

      const comment = (
        commentsCache.get(postId) || []
      ).find(
        item => String(item.id) === commentId
      );

      if (
        !comment ||
        !canEditComment(comment) ||
        comment.isHidden
      ) {
        return;
      }

      const updated = global.prompt(
        text(
          "Edit your comment",
          "आफ्नो टिप्पणी सम्पादन गर्नुहोस्"
        ),
        comment.text || ""
      );

      if (updated === null) return;

      runAction(
        `edit-comment:${commentId}`,
        button,
        async () => {
          const result = await service().updateComment(
            commentId,
            updated
          );

          if (!result?.ok) {
            throw new Error(result.message);
          }

          const comments =
            commentsCache.get(postId) || [];

          const index = comments.findIndex(
            item => String(item.id) === commentId
          );

          if (index >= 0) {
            comments[index] = {
              ...comments[index],
              ...result.data
            };
          }

          commentsCache.set(postId, comments);

          renderComments(
            article,
            postId,
            comments
          );

          toast(
            text(
              "Comment updated.",
              "टिप्पणी सच्याइयो।"
            )
          );
        }
      );

      return;
    }

    /*
     * HIDE COMMENT
     *
     * Available only to comment author or post owner.
     * Supabase RLS independently verifies permission.
     */

    if (type === "hide-comment") {
      event.preventDefault();

      const commentId = String(
        button.dataset.commentId || ""
      );

      const comment = (
        commentsCache.get(postId) || []
      ).find(
        item => String(item.id) === commentId
      );

      if (
        !comment ||
        !canManageComment(comment) ||
        comment.isHidden
      ) {
        return;
      }

      runAction(
        `hide-comment:${commentId}`,
        button,
        async () => {
          const result =
            await service().toggleCommentHidden(
              commentId,
              true
            );

          if (!result?.ok) {
            throw new Error(result.message);
          }

          const comments =
            commentsCache.get(postId) || [];

          const index = comments.findIndex(
            item => String(item.id) === commentId
          );

          if (index >= 0) {
            comments[index] = {
              ...comments[index],
              isHidden: true,
              hiddenBy: result.data?.hiddenBy || getCurrentUserId(),
              hiddenAt: result.data?.hiddenAt || new Date().toISOString()
            };
          }

          commentsCache.set(postId, comments);

          renderComments(
            article,
            postId,
            comments
          );

          toast(
            text(
              "Comment hidden.",
              "टिप्पणी लुकाइयो।"
            )
          );
        }
      );

      return;
    }

    /*
     * UNHIDE COMMENT
     *
     * Available only to comment author or post owner.
     */

    if (type === "unhide-comment") {
      event.preventDefault();

      const commentId = String(
        button.dataset.commentId || ""
      );

      const comment = (
        commentsCache.get(postId) || []
      ).find(
        item => String(item.id) === commentId
      );

      if (
        !comment ||
        !canManageComment(comment) ||
        !comment.isHidden
      ) {
        return;
      }

      runAction(
        `unhide-comment:${commentId}`,
        button,
        async () => {
          const result =
            await service().toggleCommentHidden(
              commentId,
              false
            );

          if (!result?.ok) {
            throw new Error(result.message);
          }

          const comments =
            commentsCache.get(postId) || [];

          const index = comments.findIndex(
            item => String(item.id) === commentId
          );

          if (index >= 0) {
            comments[index] = {
              ...comments[index],
              isHidden: false,
              hiddenBy: null,
              hiddenAt: null
            };
          }

          commentsCache.set(postId, comments);

          renderComments(
            article,
            postId,
            comments
          );

          toast(
            text(
              "Comment is visible again.",
              "टिप्पणी फेरि देखिने भयो।"
            )
          );
        }
      );

      return;
    }

    /*
     * DELETE COMMENT
     *
     * Comment author OR post owner.
     * Actual authorization is enforced by Supabase RLS.
     */

    if (type === "delete-comment") {
      event.preventDefault();

      const commentId = String(
        button.dataset.commentId || ""
      );

      const comment = (
        commentsCache.get(postId) || []
      ).find(
        item => String(item.id) === commentId
      );

      if (
        !comment ||
        !canDeleteComment(comment)
      ) {
        return;
      }

      runAction(
        `delete-comment:${commentId}`,
        button,
        async () => {
          const confirmed = await confirmDeleteComment();

          if (!confirmed) return;

          const result = await service().deleteComment(
            commentId
          );

          if (!result?.ok) {
            throw new Error(result.message);
          }

          commentsCache.delete(postId);
          commentReactionStates.delete(commentId);

          await loadComments(
            article,
            postId,
            true
          );

          const post = getPostsMap().get(postId);

          if (post) {
            post.commentCount = Math.max(
              0,
              Number(post.commentCount || 0) - 1
            );

            updateCard(article, post);
          }

          toast(
            text(
              "Comment deleted.",
              "टिप्पणी मेटियो।"
            )
          );
        }
      );

      return;
    }
  });

  /*
   * ADD COMMENT OR REPLY
   */

  document.addEventListener("submit", event => {
    const form = event.target.closest(
      "[data-interaction-comment-form]"
    );

    if (!form) return;

    event.preventDefault();

    const postId = String(
      form.dataset.postId || ""
    );

    const article = form.closest(
      ".saino-feed-post"
    );

    const field = form.elements.comment;
    const content = String(
      field?.value || ""
    ).trim();

    if (!content || !article) return;

    const submit = form.querySelector(
      'button[type="submit"]'
    );

    runAction(
      `comment:${postId}`,
      submit,
      async () => {
        const parentId = String(
          form.dataset.parentId || ""
        );

        const result = await service().addComment(
          postId,
          content,
          parentId || null
        );

        if (!result?.ok) {
          throw new Error(result.message);
        }

        const list =
          commentsCache.get(postId) || [];

        list.push(result.data);

        commentsCache.set(
          postId,
          list.slice(-20)
        );

        renderComments(
          article,
          postId,
          commentsCache.get(postId)
        );

        await loadCommentReactions(
          article,
          postId,
          commentsCache.get(postId) || []
        );

        field.value = "";
        form.dataset.parentId = "";

        const replyNotice = form.querySelector(
          "[data-replying-to]"
        );

        if (replyNotice) {
          replyNotice.hidden = true;
        }

        field.placeholder = text(
          "Write a comment…",
          "टिप्पणी लेख्नुहोस्…"
        );

        const post = getPostsMap().get(postId);

        if (post) {
          post.commentCount =
            Number(post.commentCount || 0) + 1;

          updateCard(article, post);
        }

        toast(
          text(
            "Comment added.",
            "टिप्पणी थपियो।"
          )
        );
      }
    );
  });

  /*
   * LIVE POST REACTION UPDATES
   */

  global.addEventListener(
    "ksk:post-interactions-change",
    event => {
      const changedId = String(
        event.detail?.postId || ""
      );

      const visibleIds = changedId
        ? [changedId]
        : [
            ...document.querySelectorAll(
              ".saino-feed-post[data-post-id]"
            )
          ].map(
            article => article.dataset.postId
          );

      if (!visibleIds.length) return;

      service().getPostStates(visibleIds).then(result => {
        if (!result?.ok) return;

        const posts = getPostsMap();

        Object.entries(result.data || {}).forEach(
          ([id, state]) => {
            states.set(id, state);

            const article = document.querySelector(
              `.saino-feed-post[data-post-id="${CSS.escape(id)}"]`
            );

            const post = posts.get(id);

            if (article && post) {
              updateCard(article, post);
            }
          }
        );
      });
    }
  );

  /*
   * LIVE COMMENT UPDATES
   */

  global.addEventListener(
    "ksk:posts-cloud-change",
    event => {
      if (
        event.detail?.action !== "comment-realtime"
      ) {
        return;
      }

      const postId = String(
        event.detail?.postId || ""
      );

      if (
        !postId ||
        !openComments.has(postId)
      ) {
        return;
      }

      const article = document.querySelector(
        `.saino-feed-post[data-post-id="${CSS.escape(postId)}"]`
      );

      if (article) {
        commentsCache.delete(postId);

        loadComments(article, postId, true)
          .catch(error => console.warn(error));
      }
    }
  );

  /*
   * LIVE COMMENT REACTION UPDATES
   */

  global.addEventListener(
    "ksk:comment-interactions-change",
    event => {
      const commentId = String(
        event.detail?.commentId || ""
      );

      if (!commentId) return;

      const node = document.querySelector(
        '.saino-feed-comment[data-comment-id="' +
        CSS.escape(commentId) +
        '"]'
      );

      if (!node) return;

      const article = node.closest(
        ".saino-feed-post"
      );

      const postId = String(
        article?.dataset.postId || ""
      );

      if (
        !article ||
        !openComments.has(postId)
      ) {
        return;
      }

      loadComments(article, postId, true)
        .catch(error => console.warn(error));
    }
  );

  /*
   * APP EVENTS
   */

  global.addEventListener(
    "saino:app-ready",
    event => {
      currentUserId = String(
        event.detail?.user?.id ||
        global.KSKSupabaseAuth?.getUser?.()?.id ||
        ""
      );

      scheduleHydrate();
    }
  );

  global.addEventListener(
    "ksk:auth-change",
    event => {
      currentUserId = String(
        event.detail?.user?.id ||
        global.KSKSupabaseAuth?.getUser?.()?.id ||
        ""
      );

      commentsCache.clear();
      commentReactionStates.clear();

      scheduleHydrate();
    }
  );

  global.addEventListener(
    "saino:language-change",
    () => {
      commentsCache.clear();
      scheduleHydrate();
    }
  );

  /*
   * WATCH FEED
   */

  function startObserver() {
    if (!document.body || observer) return;

    observer = new MutationObserver(records => {
      const relevant = records.some(record =>
        [...record.addedNodes].some(node => {
          if (!(node instanceof Element)) {
            return false;
          }

          return node.matches(
            ".saino-feed-list, .saino-feed-post"
          ) || Boolean(
            node.querySelector(
              ".saino-feed-list, .saino-feed-post"
            )
          );
        })
      );

      if (relevant) scheduleHydrate();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    scheduleHydrate();
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      startObserver,
      { once: true }
    );
  } else {
    startObserver();
  }

  /*
   * PUBLIC API
   */

  global.SainoFeedInteractions = Object.freeze({
    refresh: scheduleHydrate,
    closeReactionPickers: closeAllReactionPickers,
    reactionEmojis: REACTION_EMOJIS,
    reactionNames: REACTION_NAMES
  });

})(window);
