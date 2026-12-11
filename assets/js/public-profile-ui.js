
/* =========================================================
SAINO — PUBLIC PROFILE UI
Data • Supabase actions • Events • Realtime
Presentation is handled by public-profile-view.js
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoPublicProfileUI) return;

  const PROFILE = () => global.KSKSupabaseProfile;
  const POSTS = () => global.KSKSupabasePosts;
  const FRIENDS = () => global.KSKSupabaseFriends;
  const AUTH = () => global.KSKSupabaseAuth;
  const INTERACTIONS = () => global.KSKSupabasePostInteractions;
  const VIEW = () => global.SainoPublicProfileView;

  let overlay = null;
  let profile = null;
  let posts = [];
  let relationship = null;
  let birthday = null;
  let experiences = [];
  let activeUserId = "";
  let requestToken = 0;
  let busy = false;
  let postStates = Object.create(null);

  const commentsCache = new Map();
  const openCommentPosts = new Set();
  const pendingPostActions = new Set();

  const REACTION_EMOJIS = Object.freeze([
    "🌹", "😘", "😢", "😠", "🤓"
  ]);

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const tr = (en, ne) => english() ? en : ne;

  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  function currentUserId() {
    return String(AUTH()?.getUser?.()?.id || "");
  }

  function showMessage(message, type = "info") {
    const value = String(message || "").trim();
    if (!value) return;

    let host = document.querySelector(
      ".saino-toast-container"
    );

    if (!host) {
      host = document.createElement("div");
      host.className = "saino-toast-container";
      document.body.appendChild(host);
    }

    const item = document.createElement("div");

    item.className =
      `saino-toast ${type === "error" ? "error" : "success"}`;

    item.textContent = value;
    host.appendChild(item);

    global.setTimeout(() => item.remove(), 3200);
  }

  function unwrap(result) {
    if (result?.ok === false) {
      throw new Error(
        result.message ||
        tr("Request failed.", "अनुरोध सफल भएन।")
      );
    }

    return result?.data ?? result;
  }

  /* =======================================================
  VIEW CONNECTION
  ======================================================= */

  function ensureOverlay() {
    const view = VIEW();

    if (!view) {
      throw new Error(
        "SainoPublicProfileView is not loaded."
      );
    }

    overlay = view.ensureOverlay(tr);

    if (
      overlay &&
      overlay.dataset.publicEventsBound !== "true"
    ) {
      overlay.addEventListener("click", handleClick);
      overlay.addEventListener("submit", handleCommentSubmit);

      overlay.dataset.publicEventsBound = "true";
    }

    return overlay;
  }

  function content() {
    return overlay?.querySelector(
      "[data-public-content]"
    ) || null;
  }

  function renderLoading() {
    const view = VIEW();
    if (!view || !overlay) return;

    view.renderLoading(overlay, tr);
  }

  function renderError(message) {
    const view = VIEW();
    if (!view || !overlay) return;

    view.renderError(overlay, esc(message));
  }

  function render() {
    if (!profile || !content()) return;

    const view = VIEW();
    if (!view) return;

    view.render({
      root: overlay,
      profile,
      birthday,
      experiences,
      posts,
      relationship,
      busy,
      postStates,
      reactionEmojis: REACTION_EMOJIS,
      tr,
      esc,
      english
    });
  }

  function renderPostComments(postId, comments) {
    const view = VIEW();
    if (!view || !overlay) return;

    view.renderPostComments(
      overlay,
      postId,
      comments,
      {
        currentUserId,
        tr,
        esc
      }
    );
  }

  function updatePostInteractionUI(postId) {
    const view = VIEW();
    if (!view || !overlay) return;

    view.updatePostInteractionUI(
      overlay,
      postId,
      {
        postStates,
        posts,
        tr,
        esc
      }
    );
  }

  /* =======================================================
  LOAD PROFILE + POST INTERACTION STATES
  ======================================================= */

  async function loadProfile(userId, token) {
    const profileAPI = PROFILE();
    const postsAPI = POSTS();
    const friendsAPI = FRIENDS();

    if (!profileAPI || !postsAPI || !friendsAPI) {
      throw new Error(
        tr(
          "A required Saino service is unavailable.",
          "आवश्यक Saino सेवा उपलब्ध छैन।"
        )
      );
    }

    const [
      profileResult,
      postsResult,
      relationResult
    ] = await Promise.all([
      profileAPI.getProfileById(userId),
      postsAPI.getUserPosts(userId, { limit: 50 }),
      friendsAPI.getRelationshipStatuses([userId])
    ]);

    if (token !== requestToken) return;

    if (!profileResult) {
      throw new Error(
        tr(
          "This profile is unavailable or cannot be viewed.",
          "यो प्रोफाइल उपलब्ध छैन वा हेर्न अनुमति छैन।"
        )
      );
    }

    profile = profileResult;
    posts = unwrap(postsResult) || [];
    postStates = Object.create(null);

    commentsCache.clear();
    openCommentPosts.clear();

    const interactionAPI = INTERACTIONS();

    if (
      posts.length &&
      typeof interactionAPI?.getPostStates === "function"
    ) {
      const stateResult = await interactionAPI.getPostStates(
        posts.map(post => String(post.id))
      );

      if (token !== requestToken) return;

      if (stateResult?.ok && stateResult.data) {
        postStates = stateResult.data;
      } else {
        console.warn(
          "Public profile reactions could not be loaded:",
          stateResult?.message || "Unavailable."
        );
      }
    }

    const relations = unwrap(relationResult) || {};

    relationship = relations[userId] || {
      state: "none",
      requestId: null,
      following: false,
      blocked: false
    };

    const optionalResults = await Promise.all([
      profileAPI.getProfileBirthday(userId).catch(error => {
        console.warn("Public birthday unavailable:", error);
        return null;
      }),

      profileAPI.getProfileExperiences(userId).catch(error => {
        console.warn("Public experiences unavailable:", error);
        return [];
      })
    ]);

    if (token !== requestToken) return;

    birthday = optionalResults[0];

    experiences = Array.isArray(optionalResults[1])
      ? optionalResults[1]
      : [];
  }

  /* =======================================================
  LOAD POST COMMENTS
  ======================================================= */

  async function loadPostComments(postId, force = false) {
    const id = String(postId || "");
    const api = INTERACTIONS();

    if (!id || typeof api?.getComments !== "function") {
      throw new Error(
        tr(
          "Comment service is unavailable.",
          "टिप्पणी सेवा उपलब्ध छैन।"
        )
      );
    }

    if (!force && commentsCache.has(id)) {
      renderPostComments(id, commentsCache.get(id));
      return commentsCache.get(id);
    }

    const result = await api.getComments(
      id,
      { limit: 50 }
    );

    if (!result?.ok) {
      throw new Error(
        result?.message ||
        tr(
          "Could not load comments.",
          "टिप्पणी लोड गर्न सकिएन।"
        )
      );
    }

    const comments = Array.isArray(result.data)
      ? result.data
      : [];

    commentsCache.set(id, comments);
    renderPostComments(id, comments);

    return comments;
  }

  /* =======================================================
  POST REACTIONS
  ======================================================= */

  async function togglePostLike(postId) {
    return togglePostReaction(postId, "🌹");
  }

  async function togglePostReaction(postId, emoji) {
    const id = String(postId || "");
    const selectedEmoji = String(emoji || "").trim();
    const api = INTERACTIONS();

    if (!id || !REACTION_EMOJIS.includes(selectedEmoji)) {
      throw new Error(
        tr(
          "The selected reaction is not valid.",
          "छानिएको प्रतिक्रिया मान्य छैन।"
        )
      );
    }

    if (typeof api?.toggleReaction !== "function") {
      throw new Error(
        tr(
          "Reaction service is unavailable.",
          "Reaction सेवा उपलब्ध छैन।"
        )
      );
    }

    const result = await api.toggleReaction(
      id,
      selectedEmoji
    );

    if (!result?.ok) {
      throw new Error(
        result?.message ||
        tr(
          "Could not update reaction.",
          "प्रतिक्रिया परिवर्तन गर्न सकिएन।"
        )
      );
    }

    postStates[id] = result.data || postStates[id];

    updatePostInteractionUI(id);
  }

  /* =======================================================
  DELETE OWN COMMENT
  ======================================================= */

  async function deletePostComment(postId, commentId) {
    const id = String(postId || "");
    const comment = String(commentId || "");
    const api = INTERACTIONS();

    if (!api?.deleteComment) {
      throw new Error(
        tr(
          "Comment service is unavailable.",
          "टिप्पणी सेवा उपलब्ध छैन।"
        )
      );
    }

    const confirmed = await global.SainoDialog.confirm(
      tr(
        "Delete this comment?",
        "यो टिप्पणी मेटाउने हो?"
      ),
      {
        danger: true,
        confirmText: tr("Delete", "मेटाउनुहोस्"),
        cancelText: tr("Cancel", "रद्द गर्नुहोस्")
      }
    );

    if (!confirmed) return;

    const result = await api.deleteComment(comment);

    if (!result?.ok) {
      throw new Error(
        result?.message ||
        tr(
          "Could not delete comment.",
          "टिप्पणी मेटाउन सकिएन।"
        )
      );
    }

    const list = (commentsCache.get(id) || [])
      .filter(item => String(item.id) !== comment);

    commentsCache.set(id, list);
    renderPostComments(id, list);

    const post = posts.find(item =>
      String(item.id) === id
    );

    if (post) {
      post.commentCount = Math.max(
        0,
        Number(post.commentCount || 0) - 1
      );
    }

    updatePostInteractionUI(id);

    showMessage(
      tr("Comment deleted.", "टिप्पणी मेटियो।")
    );
  }

  /* =======================================================
  ADD COMMENT
  ======================================================= */

  async function handleCommentSubmit(event) {
    const form = event.target.closest(
      "[data-public-comment-form]"
    );

    if (!form || !overlay?.contains(form)) return;

    event.preventDefault();

    const postId = String(form.dataset.postId || "");
    const field = form.elements.comment;
    const value = String(field?.value || "").trim();

    if (!value) return;

    const key = `comment:${postId}`;

    if (pendingPostActions.has(key)) return;

    const submit = form.querySelector(
      'button[type="submit"]'
    );

    pendingPostActions.add(key);

    if (submit) submit.disabled = true;

    try {
      const api = INTERACTIONS();

      if (!api?.addComment) {
        throw new Error(
          tr(
            "Comment service is unavailable.",
            "टिप्पणी सेवा उपलब्ध छैन।"
          )
        );
      }

      const result = await api.addComment(
        postId,
        value
      );

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          tr(
            "Could not add comment.",
            "टिप्पणी पठाउन सकिएन।"
          )
        );
      }

      const list = commentsCache.get(postId) || [];

      list.push(result.data);

      commentsCache.set(
        postId,
        list.slice(-50)
      );

      renderPostComments(
        postId,
        commentsCache.get(postId)
      );

      const post = posts.find(item =>
        String(item.id) === postId
      );

      if (post) {
        post.commentCount =
          Number(post.commentCount || 0) + 1;
      }

      field.value = "";

      updatePostInteractionUI(postId);

      showMessage(
        tr("Comment added.", "टिप्पणी थपियो।")
      );

    } catch (error) {
      showMessage(
        error?.message ||
        tr(
          "Could not add comment.",
          "टिप्पणी पठाउन सकिएन।"
        ),
        "error"
      );

    } finally {
      pendingPostActions.delete(key);

      if (submit?.isConnected) {
        submit.disabled = false;
      }
    }
  }

  /* =======================================================
  REALTIME POST REACTION REFRESH
  ======================================================= */

  async function refreshPostState(postId) {
    const id = String(postId || "");
    const api = INTERACTIONS();

    if (!id || !api?.getPostStates) return;

    const result = await api.getPostStates([id]);

    if (result?.ok && result.data?.[id]) {
      postStates[id] = result.data[id];
      updatePostInteractionUI(id);
    }
  }

  /* =======================================================
  REFRESH PROFILE
  ======================================================= */

  async function refresh() {
    if (!activeUserId) return false;

    const token = ++requestToken;

    profile = null;
    posts = [];
    relationship = null;
    birthday = null;
    experiences = [];

    renderLoading();

    try {
      await loadProfile(activeUserId, token);

      if (token !== requestToken) return false;

      render();
      return true;

    } catch (error) {
      if (token !== requestToken) return false;

      renderError(
        error?.message ||
        tr(
          "Could not load profile.",
          "प्रोफाइल लोड भएन।"
        )
      );

      return false;
    }
  }

  /* =======================================================
  FRIEND REQUEST ACTIONS
  ======================================================= */

  async function runRelationshipAction(action) {
    if (busy || !activeUserId) return;

    const friends = FRIENDS();
    if (!friends) return;

    busy = true;
    render();

    try {
      let result;

      if (action === "send-request") {
        result = await friends.sendFriendRequest(activeUserId);

      } else if (action === "cancel-request") {
        result = await friends.cancelFriendRequest(
          relationship?.requestId
        );

      } else if (action === "accept-request") {
        result = await friends.respondToFriendRequest(
          relationship?.requestId,
          "accepted"
        );

      } else if (action === "reject-request") {
        result = await friends.respondToFriendRequest(
          relationship?.requestId,
          "rejected"
        );
      }

      unwrap(result);

      showMessage(
        action === "send-request"
          ? tr(
              "Friend request sent.",
              "Friend Request पठाइयो।"
            )
          : action === "accept-request"
            ? tr(
                "Friend request accepted.",
                "Friend Request स्वीकार भयो।"
              )
            : action === "reject-request"
              ? tr(
                  "Friend request declined.",
                  "Friend Request अस्वीकार भयो।"
                )
              : tr(
                  "Friend request cancelled.",
                  "Friend Request रद्द भयो।"
                )
      );

      await refresh();

    } catch (error) {
      showMessage(
        error?.message ||
        tr(
          "Could not update friendship.",
          "साथीको अवस्था परिवर्तन भएन।"
        ),
        "error"
      );

      await refresh();

    } finally {
      busy = false;

      if (profile) render();
    }
  }

  /* =======================================================
  OPEN DIRECT MESSAGE — ACCEPTED FRIENDS ONLY
  ======================================================= */

  async function openFriendMessage() {
    if (busy || !activeUserId) return false;

    if (relationship?.state !== "friend") {
      showMessage(
        tr(
          "Messaging is available after becoming friends.",
          "साथी बनेपछि मात्र मेसेज गर्न मिल्छ।"
        ),
        "error"
      );

      return false;
    }

    const messenger = global.KSKSupabaseMessages;
    const chatList = global.SainoChatList;

    if (
      typeof messenger?.createDirectChat !== "function" ||
      typeof chatList?.openConversation !== "function"
    ) {
      showMessage(
        tr(
          "Messaging service is not ready. Please try again.",
          "मेसेज सेवा तयार छैन। फेरि प्रयास गर्नुहोस्।"
        ),
        "error"
      );

      return false;
    }

    busy = true;
    render();

    try {
      const result = await messenger.createDirectChat(
        activeUserId
      );

      const conversationId = unwrap(result);

      if (!conversationId) {
        throw new Error(
          tr(
            "Could not create the conversation.",
            "कुराकानी सुरु गर्न सकिएन।"
          )
        );
      }

      global.SainoNavigation?.go?.("chats");

      const opened = await chatList.openConversation(
        String(conversationId)
      );

      if (!opened) {
        throw new Error(
          tr(
            "Conversation was created but could not be opened. Please refresh your chats.",
            "कुराकानी बनेको छ तर खोल्न सकिएन। Chat सूची Refresh गर्नुहोस्।"
          )
        );
      }

      return true;

    } catch (error) {
      showMessage(
        error?.message ||
        tr(
          "Could not open the conversation.",
          "मेसेज खोल्न सकिएन।"
        ),
        "error"
      );

      return false;

    } finally {
      busy = false;

      if (activeUserId && profile) render();
    }
  }

  /* =======================================================
  CLICK HANDLER
  ======================================================= */

  async function handleClick(event) {
    const button = event.target.closest(
      "[data-public-action]"
    );

    if (!button || !overlay?.contains(button)) return;

    event.preventDefault();

    const action = button.dataset.publicAction;

    if (action === "reaction-option") {
      const postId = String(button.dataset.postId || "");
      const emoji = String(button.dataset.emoji || "");
      const key = `like:${postId}`;

      if (
        pendingPostActions.has(key) ||
        !REACTION_EMOJIS.includes(emoji)
      ) return;

      pendingPostActions.add(key);
      button.disabled = true;

      try {
        await togglePostReaction(postId, emoji);

      } catch (error) {
        showMessage(
          error?.message ||
          tr(
            "Could not update reaction.",
            "प्रतिक्रिया परिवर्तन गर्न सकिएन।"
          ),
          "error"
        );

      } finally {
        pendingPostActions.delete(key);

        if (button.isConnected) {
          button.disabled = false;
        }
      }

      return;
    }

    if (action === "like-post") {
      const postId = String(button.dataset.postId || "");
      const key = `like:${postId}`;

      if (pendingPostActions.has(key)) return;

      pendingPostActions.add(key);
      button.disabled = true;

      try {
        await togglePostLike(postId);

      } catch (error) {
        showMessage(
          error?.message ||
          tr(
            "Could not update like.",
            "Like परिवर्तन गर्न सकिएन।"
          ),
          "error"
        );

      } finally {
        pendingPostActions.delete(key);

        if (button.isConnected) {
          button.disabled = false;
        }
      }

      return;
    }

    if (action === "toggle-comments") {
      const postId = String(button.dataset.postId || "");

      const panel = button
        .closest("[data-public-post-id]")
        ?.querySelector("[data-public-comments-panel]");

      if (!panel) return;

      const opening = panel.hidden;

      panel.hidden = !opening;

      button.setAttribute(
        "aria-expanded",
        String(opening)
      );

      if (opening) {
        openCommentPosts.add(postId);

        try {
          await loadPostComments(postId, true);

        } catch (error) {
          showMessage(
            error?.message ||
            tr(
              "Could not load comments.",
              "टिप्पणी लोड गर्न सकिएन।"
            ),
            "error"
          );
        }

      } else {
        openCommentPosts.delete(postId);
      }

      return;
    }

    if (action === "commenter-profile") {
      const userId = String(button.dataset.userId || "");

      if (userId) {
        await open(userId);
      }

      return;
    }

    if (action === "delete-comment") {
      try {
        await deletePostComment(
          button.dataset.postId,
          button.dataset.commentId
        );

      } catch (error) {
        showMessage(
          error?.message ||
          tr(
            "Could not delete comment.",
            "टिप्पणी मेटाउन सकिएन।"
          ),
          "error"
        );
      }

      return;
    }

    if (action === "back") {
      close();
      return;
    }

    if (action === "refresh") {
      await refresh();
      return;
    }

    if (action === "message") {
      await openFriendMessage();
      return;
    }

    if ([
      "send-request",
      "cancel-request",
      "accept-request",
      "reject-request"
    ].includes(action)) {
      await runRelationshipAction(action);
    }
  }

  /* =======================================================
  OPEN PROFILE
  ======================================================= */

  async function open(userId, options = {}) {
    const id = String(userId || "").trim();

    if (!id) return false;

    if (id === currentUserId()) {
      global.SainoProfileUI?.open?.();
      return true;
    }

    ensureOverlay();

    activeUserId = id;
    overlay.hidden = false;

    document.body.classList.add(
      "saino-public-profile-open"
    );

    global.SainoNavigation?.setActive?.("profile");

    await refresh();

    return true;
  }

  /* =======================================================
  CLOSE PROFILE
  ======================================================= */

  function close() {
    requestToken++;
    activeUserId = "";
    busy = false;

    postStates = Object.create(null);

    commentsCache.clear();
    openCommentPosts.clear();
    pendingPostActions.clear();

    if (overlay) {
      overlay.hidden = true;
    }

    document.body.classList.remove(
      "saino-public-profile-open"
    );

    global.SainoNavigation?.refresh?.();

    return true;
  }

  function back() {
    return close();
  }

  /* =======================================================
  PUBLIC API
  ======================================================= */

  global.SainoPublicProfileUI = Object.freeze({
    open,
    close,
    back,
    refresh,

    isOpen: () => Boolean(
      overlay && !overlay.hidden
    ),

    getUserId: () => activeUserId
  });

  /* =======================================================
  REALTIME REACTIONS
  ======================================================= */

  global.addEventListener(
    "ksk:post-interactions-change",
    event => {
      if (!activeUserId) return;

      const postId = String(
        event.detail?.postId || ""
      );

      if (
        !postId ||
        !posts.some(post => String(post.id) === postId)
      ) {
        return;
      }

      refreshPostState(postId).catch(error => {
        console.warn(
          "Public profile reaction refresh failed:",
          error
        );
      });
    }
  );

  /* =======================================================
  REALTIME COMMENTS
  ======================================================= */

  global.addEventListener(
    "ksk:posts-cloud-change",
    event => {
      if (
        !activeUserId ||
        event.detail?.action !== "comment-realtime"
      ) {
        return;
      }

      const postId = String(
        event.detail?.postId || ""
      );

      if (
        !postId ||
        !openCommentPosts.has(postId)
      ) {
        return;
      }

      commentsCache.delete(postId);

      loadPostComments(postId, true).catch(error => {
        console.warn(
          "Public profile comment realtime refresh failed:",
          error
        );
      });
    }
  );

  /* =======================================================
  LANGUAGE / AUTH EVENTS
  ======================================================= */

  global.addEventListener(
    "saino:language-change",
    () => {
      if (activeUserId && profile) render();
    }
  );

  global.addEventListener(
    "ksk:language-change",
    () => {
      if (activeUserId && profile) render();
    }
  );

  global.addEventListener(
    "ksk:auth-change",
    event => {
      if (!event.detail?.user && activeUserId) {
        close();
      }
    }
  );

  console.info("Saino Public Profile UI loaded.");

})(window);
