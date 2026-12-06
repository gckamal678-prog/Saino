
/* Saino Feed Interactions UI — reactions, comments and saved posts. */
(function (global) {
  "use strict";

  if (global.SainoFeedInteractions) return;

  const service = () => global.KSKSupabasePostInteractions;
  const isEnglish = () => global.KSKLanguage?.getLanguage?.() === "en";
  const text = (en, ne) => isEnglish() ? en : ne;

  const REACTION_EMOJIS = ["🌹", "😘", "😢", "😠", "🤓"];
  const LONG_PRESS_DELAY = 480;

  const states = new Map();
  const commentsCache = new Map();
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

  function getPostsMap() {
    const posts = global.SainoFeedUI?.getPosts?.() || [];
    return new Map(posts.map(post => [String(post.id), post]));
  }

  function closeReactionPicker(article) {
    const picker = article?.querySelector("[data-reaction-picker]");
    if (picker) picker.hidden = true;
  }

  function closeAllReactionPickers(except = null) {
    document.querySelectorAll(
      ".saino-feed-post [data-reaction-picker]"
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

    const like = article.querySelector('[data-interaction="like"]');
    const save = article.querySelector('[data-interaction="save"]');
    const comment = article.querySelector('[data-interaction="comments"]');

    if (like) {
      const selected = state.myReaction || "🌹";

      like.innerHTML =
        `${selected} ${text("Like", "मन पर्यो")} ` +
        `<span>${Number(state.likes || 0)}</span>`;

      like.classList.toggle("is-active", Boolean(state.myReaction));
      like.setAttribute("aria-pressed", String(Boolean(state.myReaction)));

      like.setAttribute(
        "aria-label",
        state.myReaction
          ? text(
              `Your reaction: ${state.myReaction}. Long press to change.`,
              `तपाईंको प्रतिक्रिया ${state.myReaction}। परिवर्तन गर्न लामो थिच्नुहोस्।`
            )
          : text(
              "Like. Long press to choose a reaction.",
              "मन पर्यो। Reaction छान्न लामो थिच्नुहोस्।"
            )
      );
    }

    const picker = article.querySelector("[data-reaction-picker]");

    if (picker) {
      picker.querySelectorAll("[data-reaction]").forEach(option => {
        const emoji = option.dataset.reaction;

        option.classList.toggle("is-selected", emoji === state.myReaction);
        option.setAttribute(
          "aria-pressed",
          String(emoji === state.myReaction)
        );

        option.title = `${emoji} ${state.reactionCounts?.[emoji] || 0}`;
      });
    }

    if (save) {
      save.textContent = state.saved
        ? `🔖 ${text("Saved", "सुरक्षित भयो")}`
        : `🔖 ${text("Save", "सुरक्षित गर्नुहोस्")}`;

      save.classList.toggle("is-active", Boolean(state.saved));
      save.setAttribute("aria-pressed", String(Boolean(state.saved)));
    }

    if (comment) {
      comment.innerHTML =
        `💬 ${text("Comment", "टिप्पणी")} ` +
        `<span>${Number(post.commentCount || 0)}</span>`;
    }
  }

  function renderComments(article, postId, comments) {
    const host = article.querySelector("[data-interaction-comments-list]");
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
      const own = String(comment.userId) === currentUserId;

      return `
        <div
          class="saino-feed-comment"
          data-comment-id="${escapeHTML(comment.id)}"
        >
          <div class="saino-feed-comment-body">
            <strong>
              ${escapeHTML(
                comment.author ||
                text("Saino member", "Saino सदस्य")
              )}
            </strong>
            <p>${escapeHTML(comment.text).replace(/\n/g, "<br>")}</p>
          </div>

          ${
            own
              ? `<button
                  type="button"
                  class="saino-feed-comment-delete"
                  data-interaction="delete-comment"
                  data-comment-id="${escapeHTML(comment.id)}"
                  data-post-id="${escapeHTML(postId)}"
                  aria-label="${text(
                    "Delete comment",
                    "टिप्पणी मेटाउनुहोस्"
                  )}"
                >×</button>`
              : ""
          }
        </div>
      `;
    }).join("");
  }

  /* SAINO DELETE CONFIRMATION POPUP */

  function confirmDeleteComment() {
    return new Promise(resolve => {
      const dialog = document.createElement("dialog");
      dialog.className = "saino-feed-dialog saino-comment-confirm";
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
            >${text("Cancel", "रद्द गर्नुहोस्")}</button>

            <button
              type="button"
              class="danger"
              data-confirm-delete
            >${text("Delete", "मेटाउनुहोस्")}</button>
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

      dialog.querySelectorAll("[data-confirm-cancel]").forEach(button => {
        button.addEventListener("click", () => finish(false));
      });

      dialog.querySelector("[data-confirm-delete]").addEventListener(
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

  async function loadComments(article, postId, force = false) {
    if (!force && commentsCache.has(postId)) {
      renderComments(article, postId, commentsCache.get(postId));
      return;
    }

    const api = service();
    if (!api?.getComments) return;

    const result = await api.getComments(postId, { limit: 20 });

    if (!result?.ok) {
      throw new Error(
        result?.message ||
        text("Could not load comments.", "टिप्पणी लोड गर्न सकिएन।")
      );
    }

    commentsCache.set(postId, result.data || []);
    renderComments(article, postId, result.data || []);
  }

  function decorate(article, post) {
    if (article.dataset.interactionsReady === "true") {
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
        🌹 ${text("Like", "मन पर्यो")} <span>0</span>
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
      text("Choose a reaction", "प्रतिक्रिया छान्नुहोस्")
    );

    picker.innerHTML = REACTION_EMOJIS.map(emoji => `
      <button
        type="button"
        data-interaction="reaction-option"
        data-reaction="${emoji}"
        data-post-id="${escapeHTML(post.id)}"
        aria-label="${emoji}"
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
      >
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

  async function hydrate() {
    scheduled = false;

    const list = document.querySelector(".saino-feed-list");
    if (!list || !service()?.getPostStates) return;

    const posts = getPostsMap();

    const articles = [
      ...list.querySelectorAll(".saino-feed-post[data-post-id]")
    ];

    const missing = articles.filter(
      article => article.dataset.interactionsReady !== "true"
    );

    if (!missing.length) {
      articles.forEach(article => {
        const post = posts.get(article.dataset.postId);
        if (post) updateCard(article, post);
      });
      return;
    }

    const ids = missing.map(article => article.dataset.postId);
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

  async function runAction(key, button, action) {
    if (pending.has(key)) return;

    pending.add(key);
    if (button) button.disabled = true;

    try {
      await action();
    } catch (error) {
      toast(
        error?.message ||
        text("Action failed.", "काम पूरा हुन सकेन।"),
        "error"
      );
    } finally {
      pending.delete(key);
      if (button?.isConnected) button.disabled = false;
    }
  }

  function cancelLongPress() {
    if (longPressTimer !== null) {
      global.clearTimeout(longPressTimer);
    }

    longPressTimer = null;
    longPressButton = null;
  }

  function openLongPressPicker(button) {
    const article = button.closest(".saino-feed-post");
    if (!article) return;

    const picker = article.querySelector("[data-reaction-picker]");
    if (!picker) return;

    closeAllReactionPickers(picker);
    picker.hidden = false;
    button.dataset.longPressHandled = "true";

    if (navigator.vibrate) navigator.vibrate(25);
  }

  /* LONG PRESS — TOUCH AND MOUSE */

  document.addEventListener("pointerdown", event => {
    const button = event.target.closest('[data-interaction="like"]');
    if (!button || button.disabled) return;

    if (event.pointerType === "mouse" && event.button !== 0) return;

    cancelLongPress();
    longPressButton = button;

    longPressTimer = global.setTimeout(() => {
      if (longPressButton === button && button.isConnected) {
        openLongPressPicker(button);
      }

      longPressTimer = null;
      longPressButton = null;
    }, LONG_PRESS_DELAY);
  });

  document.addEventListener("pointerup", cancelLongPress);
  document.addEventListener("pointercancel", cancelLongPress);

  document.addEventListener("pointermove", event => {
    if (longPressButton && event.pointerType === "touch") {
      cancelLongPress();
    }
  });

  document.addEventListener("contextmenu", event => {
    if (event.target.closest('[data-interaction="like"]')) {
      event.preventDefault();
    }
  });

  /* LIKE / REACTION / COMMENT / SAVE / DELETE COMMENT */

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-interaction]");

    if (!button) {
      closeAllReactionPickers();
      return;
    }

    const type = button.dataset.interaction;
    const postId = String(button.dataset.postId || "");
    const article = button.closest(".saino-feed-post");

    if (!article || !postId) return;

    if (type === "reaction-option") {
      event.preventDefault();
      event.stopPropagation();

      const emoji = button.dataset.reaction;
      if (!REACTION_EMOJIS.includes(emoji)) return;

      closeReactionPicker(article);

      runAction(`reaction:${postId}`, button, async () => {
        const result = await service().toggleReaction(postId, emoji);
        if (!result?.ok) throw new Error(result.message);

        states.set(postId, result.data);

        const post = getPostsMap().get(postId);
        if (post) updateCard(article, post);
      });

      return;
    }

    if (type === "like") {
      event.preventDefault();

      if (button.dataset.longPressHandled === "true") {
        delete button.dataset.longPressHandled;
        return;
      }

      closeAllReactionPickers();

      runAction(`reaction:${postId}`, button, async () => {
        const result = await service().toggleLike(postId);
        if (!result?.ok) throw new Error(result.message);

        states.set(postId, result.data);

        const post = getPostsMap().get(postId);
        if (post) updateCard(article, post);
      });

      return;
    }

    if (type === "save") {
      event.preventDefault();

      runAction(`save:${postId}`, button, async () => {
        const result = await service().toggleSave(postId);
        if (!result?.ok) throw new Error(result.message);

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
            ? text("Post saved.", "पोस्ट सुरक्षित भयो।")
            : text(
                "Post removed from saved.",
                "सुरक्षित सूचीबाट हटाइयो।"
              )
        );
      });

      return;
    }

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

    if (type === "delete-comment") {
      event.preventDefault();

      const commentId = button.dataset.commentId;

      runAction(
        `delete-comment:${commentId}`,
        button,
        async () => {
          const confirmed = await confirmDeleteComment();
          if (!confirmed) return;

          const result = await service().deleteComment(commentId);
          if (!result?.ok) throw new Error(result.message);

          commentsCache.delete(postId);
          await loadComments(article, postId, true);

          const post = getPostsMap().get(postId);

          if (post) {
            post.commentCount = Math.max(
              0,
              Number(post.commentCount || 0) - 1
            );
            updateCard(article, post);
          }

          toast(text("Comment deleted.", "टिप्पणी मेटियो।"));
        }
      );
    }
  });

  /* ADD COMMENT */

  document.addEventListener("submit", event => {
    const form = event.target.closest(
      "[data-interaction-comment-form]"
    );

    if (!form) return;

    event.preventDefault();

    const postId = String(form.dataset.postId || "");
    const article = form.closest(".saino-feed-post");
    const field = form.elements.comment;
    const content = String(field?.value || "").trim();

    if (!content || !article) return;

    const submit = form.querySelector('button[type="submit"]');

    runAction(`comment:${postId}`, submit, async () => {
      const result = await service().addComment(postId, content);
      if (!result?.ok) throw new Error(result.message);

      const list = commentsCache.get(postId) || [];
      list.push(result.data);
      commentsCache.set(postId, list.slice(-20));

      renderComments(article, postId, commentsCache.get(postId));
      field.value = "";

      const post = getPostsMap().get(postId);

      if (post) {
        post.commentCount = Number(post.commentCount || 0) + 1;
        updateCard(article, post);
      }

      toast(text("Comment added.", "टिप्पणी थपियो।"));
    });
  });

  /* LIVE REACTION UPDATES */

  global.addEventListener("ksk:post-interactions-change", event => {
    const changedId = String(event.detail?.postId || "");

    const visibleIds = changedId
      ? [changedId]
      : [
          ...document.querySelectorAll(
            ".saino-feed-post[data-post-id]"
          )
        ].map(article => article.dataset.postId);

    if (!visibleIds.length) return;

    service().getPostStates(visibleIds).then(result => {
      if (!result?.ok) return;

      const posts = getPostsMap();

      Object.entries(result.data || {}).forEach(([id, state]) => {
        states.set(id, state);

        const article = document.querySelector(
          `.saino-feed-post[data-post-id="${CSS.escape(id)}"]`
        );

        const post = posts.get(id);
        if (article && post) updateCard(article, post);
      });
    });
  });

  /* LIVE COMMENT UPDATES */

  global.addEventListener("ksk:posts-cloud-change", event => {
    if (event.detail?.action !== "comment-realtime") return;

    const postId = String(event.detail?.postId || "");
    if (!postId || !openComments.has(postId)) return;

    const article = document.querySelector(
      `.saino-feed-post[data-post-id="${CSS.escape(postId)}"]`
    );

    if (article) {
      commentsCache.delete(postId);
      loadComments(article, postId, true)
        .catch(error => console.warn(error));
    }
  });

  /* APP EVENTS */

  global.addEventListener("saino:app-ready", event => {
    currentUserId = String(
      event.detail?.user?.id ||
      global.KSKSupabaseAuth?.getUser?.()?.id ||
      ""
    );

    scheduleHydrate();
  });

  global.addEventListener("saino:language-change", () => {
    commentsCache.clear();
    scheduleHydrate();
  });

  /* WATCH THE FEED WITHOUT REACTING TO OUR OWN BUTTON UPDATES */

  function startObserver() {
    if (!document.body || observer) return;

    observer = new MutationObserver(records => {
      const relevant = records.some(record =>
        [...record.addedNodes].some(node => {
          if (!(node instanceof Element)) return false;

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

  global.SainoFeedInteractions = Object.freeze({
    refresh: scheduleHydrate,
    closeReactionPickers: closeAllReactionPickers
  });

})(window);
