
/* Saino Friends Controller — Data, actions, search and events. */
(function (global) {
  "use strict";

  if (global.SainoFriends) return;

  const service = () => global.KSKSupabaseFriends;
  const root = () => document.getElementById("saino-app");
  const viewRenderer = () => global.SainoFriendsView;

  let view = "chats";
  let section = "discover";
  let dashboard = emptyDashboard();
  let suggestions = [];
  let searchResults = [];
  let searchTerm = "";
  let searchTimer = null;
  let searchToken = 0;
  let loadToken = 0;
  let loading = false;
  let message = "";
  let messageType = "info";
  let relationships = {};
  let openMenuKey = "";

  function emptyDashboard() {
    return {
      incoming: [],
      outgoing: [],
      friends: []
    };
  }

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  function text(en, ne) {
    return english() ? en : ne;
  }

  function notify(messageText, type = "info") {
    message = messageText;
    messageType = type;
    render();
  }

  function openChats() {
    view = "chats";
    openMenuKey = "";

    const app = root();
    if (!app) return;

    app.querySelector(".saino-friends-page")?.remove();
    app.classList.remove("chat-open", "feed-open");

    app.querySelector(".saino-sidebar")?.classList.remove("saino-hidden");
    app.querySelector(".saino-conversation")?.classList.remove("saino-hidden");
  }

  async function openFriends() {
    view = "friends";
    section = "discover";
    searchTerm = "";
    searchResults = [];
    message = "";
    openMenuKey = "";

    render();

    await loadData();
  }

  async function loadData() {
    const api = service();

    if (!api?.getDashboard) {
      notify(
        text(
          "Friends service is unavailable.",
          "Friends सेवा उपलब्ध छैन।"
        ),
        "error"
      );
      return;
    }

    const token = ++loadToken;

    loading = true;
    message = "";
    openMenuKey = "";

    render();

    try {
      const [dashboardResult, suggestionsResult] = await Promise.all([
        api.getDashboard(),
        api.getSuggestedUsers(8)
      ]);

      if (token !== loadToken) return;

      if (!dashboardResult?.ok) {
        dashboard = emptyDashboard();
        suggestions = [];
        loading = false;

        notify(
          dashboardResult?.message ||
            text(
              "Could not load friends.",
              "साथीहरूको विवरण लोड गर्न सकिएन।"
            ),
          "error"
        );

        return;
      }

      dashboard = {
        ...emptyDashboard(),
        ...(dashboardResult.data || {})
      };

      suggestions = suggestionsResult?.ok
        ? (suggestionsResult.data || [])
        : [];

      await loadRelationships(allPeople().map(person => person.id));

      if (token !== loadToken) return;

      loading = false;
      render();

    } catch (error) {
      if (token !== loadToken) return;

      loading = false;

      notify(
        error?.message ||
          text(
            "Could not load friends.",
            "साथीहरूको विवरण लोड गर्न सकिएन।"
          ),
        "error"
      );
    }
  }

  function allPeople() {
    return [
      ...suggestions,
      ...searchResults,
      ...(dashboard.friends || []),
      ...(dashboard.incoming || []).map(item => item.person),
      ...(dashboard.outgoing || []).map(item => item.person)
    ].filter(Boolean);
  }

  async function loadRelationships(ids) {
    const api = service();

    const uniqueIds = [...new Set((ids || []).filter(Boolean))];

    if (!uniqueIds.length || !api?.getRelationshipStatuses) {
      relationships = {};
      return;
    }

    try {
      const result = await api.getRelationshipStatuses(uniqueIds);

      if (result?.ok) {
        relationships = result.data || {};
      }

    } catch (_) {
      relationships = {};
    }
  }

  function render() {
    if (view !== "friends") return;

    const renderer = viewRenderer();

    if (typeof renderer?.render !== "function") {
      console.error("Saino Friends View is unavailable.");
      return;
    }

    renderer.render({
      app: root(),
      section,
      dashboard,
      suggestions,
      searchResults,
      searchTerm,
      loading,
      message,
      messageType,
      relationships,
      openMenuKey,
      english: english(),
      text
    });
  }

  function openPublicProfile(id) {
    const userId = String(id || "").trim();

    if (!userId) return;

    const profileUI = global.SainoPublicProfileUI;

    if (typeof profileUI?.open !== "function") {
      notify(
        text(
          "Public profile is not available. Please refresh the app.",
          "Public Profile उपलब्ध छैन। कृपया एप Refresh गर्नुहोस्।"
        ),
        "error"
      );
      return;
    }

    profileUI.open(userId);
  }

  async function searchUsers(term) {
    searchTerm = term;
    searchResults = [];

    const token = ++searchToken;

    if (term.trim().length < 2) {
      render();
      return;
    }

    render();

    try {
      const result = await service()?.searchUsers?.(
        term,
        { limit: 20 }
      );

      if (token !== searchToken) return;

      if (!result?.ok) {
        notify(
          result?.message || text(
            "Search failed.",
            "खोज गर्न सकिएन।"
          ),
          "error"
        );
        return;
      }

      searchResults = result.data || [];

      await loadRelationships(
        searchResults.map(person => person.id)
      );

      if (token === searchToken) render();

    } catch (error) {
      if (token !== searchToken) return;

      notify(
        error?.message || text(
          "Search failed.",
          "खोज गर्न सकिएन।"
        ),
        "error"
      );
    }
  }

  async function runAction(button) {
    const action = button.dataset.friendsAction;
    const id = button.dataset.userId;
    const api = service();

    openMenuKey = "";

    if (action === "back") {
      openChats();
      return;
    }

    if (action === "reload") {
      await loadData();
      return;
    }

    const actions = {
      "send-request": () => api?.sendFriendRequest?.(id),

      "accept-request": () =>
        api?.respondToFriendRequest?.(id, "accepted"),

      "reject-request": () =>
        api?.respondToFriendRequest?.(id, "rejected"),

      "cancel-request": () =>
        api?.cancelFriendRequest?.(id),

      "remove-friend": () =>
        api?.removeFriend?.(id),

      block: () =>
        api?.blockUser?.(id)
    };

    const execute = actions[action];

    if (!execute) return;

    const destructive = [
      "remove-friend",
      "block",
      "reject-request"
    ].includes(action);

    if (destructive) {
      const prompt = action === "block"
        ? text(
            "Block this person?",
            "यो व्यक्तिलाई Block गर्ने?"
          )
        : action === "remove-friend"
          ? text(
              "Remove this friend?",
              "यो साथीलाई हटाउने?"
            )
          : text(
              "Decline this request?",
              "यो Request अस्वीकार गर्ने?"
            );

      const confirmed = await global.SainoDialog.confirm(prompt, {
        danger: true,
        confirmText: text("Continue", "अगाडि बढ्नुहोस्"),
        cancelText: text("Cancel", "रद्द गर्नुहोस्")
      });

      if (!confirmed) return;
    }

    button.disabled = true;

    try {
      const result = await execute();

      if (!result?.ok) {
        notify(
          result?.message || text(
            "Action failed.",
            "कार्य पूरा हुन सकेन।"
          ),
          "error"
        );
        return;
      }

      message = text("Done.", "पूरा भयो।");
      messageType = "success";

      await loadData();

    } catch (error) {
      notify(
        error?.message || text(
          "Action failed.",
          "कार्य पूरा हुन सकेन।"
        ),
        "error"
      );

    } finally {
      if (button.isConnected) {
        button.disabled = false;
      }
    }
  }

  function handleProfileClick(event) {
    const target = event.target instanceof Element
      ? event.target
      : null;

    if (!target) return false;

    const profileTarget = target.closest("[data-friends-profile]");

    if (!profileTarget) return false;

    const page = root()?.querySelector(".saino-friends-page");

    if (!page?.contains(profileTarget)) return false;

    event.preventDefault();
    openMenuKey = "";

    openPublicProfile(profileTarget.dataset.friendsProfile);

    return true;
  }

  document.addEventListener("click", event => {
    if (handleProfileClick(event)) return;

    const toggleBtn = event.target.closest("[data-friends-menu-toggle]");

    if (toggleBtn) {
      event.preventDefault();
      event.stopPropagation();

      const key = toggleBtn.dataset.friendsMenuToggle || "";
      openMenuKey = openMenuKey === key ? "" : key;

      render();
      return;
    }

    if (!event.target.closest("[data-friends-menu-wrap]") && openMenuKey) {
      openMenuKey = "";
      render();
    }

    const sectionButton = event.target.closest(
      "[data-friends-section]"
    );

    if (sectionButton) {
      section = sectionButton.dataset.friendsSection;
      message = "";
      openMenuKey = "";
      render();
      return;
    }

    const actionButtonElement = event.target.closest(
      "[data-friends-action]"
    );

    if (actionButtonElement) {
      runAction(actionButtonElement);
    }
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && openMenuKey) {
      openMenuKey = "";
      render();
      return;
    }

    if (event.key !== "Enter" && event.key !== " ") return;

    const target = event.target instanceof Element
      ? event.target.closest("[data-friends-profile]")
      : null;

    if (!target) return;

    event.preventDefault();
    openPublicProfile(target.dataset.friendsProfile);
  });

  document.addEventListener("input", event => {
    if (!event.target.matches("#saino-friends-search")) {
      return;
    }

    searchTerm = event.target.value || "";

    global.clearTimeout(searchTimer);

    searchTimer = global.setTimeout(
      () => searchUsers(searchTerm),
      250
    );
  });

  global.addEventListener("saino:app-ready", () => {
    if (view === "friends") {
      render();
    }
  });

  global.addEventListener("saino:language-change", () => {
    render();
  });

  global.addEventListener("ksk:language-change", () => {
    render();
  });

  global.addEventListener("ksk:friends-cloud-change", () => {
    if (view === "friends") {
      loadData();
    }
  });

  global.SainoFriends = Object.freeze({
    open: openFriends,
    close: openChats,
    refresh: loadData
  });

})(window);
