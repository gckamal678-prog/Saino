
/* =========================================================
   SAINO FRIENDS CONTROLLER
   Offline-first friends, requests, search and actions
   - User-specific IndexedDB cache
   - Cached data renders before network refresh
   - Safe profile metadata only; no temporary image URLs
   - Existing friend actions and navigation preserved
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoFriends) return;

  const service = () => global.KSKSupabaseFriends;
  const root = () => document.getElementById("saino-app");
  const viewRenderer = () => global.SainoFriendsView;
  const offlineStore = () => global.SainoOfflineStore;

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

  /* -------------------------------------------------------
     SAFE OFFLINE DATA
     Never persist temporary signed image URLs.
  ------------------------------------------------------- */

  function safePerson(person) {
    if (!person || !(person.id || person.userId)) {
      return null;
    }

    const id = String(person.id || person.userId);

    return {
      id,
      userId: id,
      name: String(
        person.name || "Saino User"
      ).slice(0, 120),

      avatarUrl: "",

      createdAt: person.createdAt || null,

      mutualFriendsCount:
        Number(person.mutualFriendsCount) || 0
    };
  }

  function safeRequest(item) {
    if (!item?.id) return null;

    return {
      id: String(item.id),
      createdAt: item.createdAt || null,
      person: safePerson(item.person)
    };
  }

  function prepareOfflineDashboard(data) {
    const source = data || {};

    return {
      incoming: (source.incoming || [])
        .map(safeRequest)
        .filter(item => item?.person),

      outgoing: (source.outgoing || [])
        .map(safeRequest)
        .filter(item => item?.person),

      friends: (source.friends || [])
        .map(safePerson)
        .filter(Boolean)
    };
  }

  function prepareOfflineSuggestions(items) {
    return (Array.isArray(items) ? items : [])
      .map(safePerson)
      .filter(Boolean);
  }

  function prepareOfflineRelationships(data) {
    const output = {};

    if (!data || typeof data !== "object") {
      return output;
    }

    Object.entries(data).forEach(([id, relation]) => {
      if (!relation || typeof relation !== "object") {
        return;
      }

      output[String(id)] = {
        state: String(relation.state || "none"),
        requestId: relation.requestId
          ? String(relation.requestId)
          : null,
        blocked: Boolean(relation.blocked)
      };
    });

    return output;
  }

  async function saveOfflineData() {
    const store = offlineStore();

    if (!store?.put) return false;

    try {
      await Promise.all([
        store.put(
          "friends",
          "dashboard",
          prepareOfflineDashboard(dashboard)
        ),

        store.put(
          "friends",
          "suggestions",
          prepareOfflineSuggestions(suggestions)
        ),

        store.put(
          "friends",
          "relationships",
          prepareOfflineRelationships(relationships)
        )
      ]);

      return true;

    } catch (error) {
      console.warn("Saino friends offline save:", error);
      return false;
    }
  }

  async function restoreOfflineData() {
    const store = offlineStore();

    if (!store?.get) return false;

    try {
      const [cachedDashboard, cachedSuggestions, cachedRelations] =
        await Promise.all([
          store.get("friends", "dashboard"),
          store.get("friends", "suggestions"),
          store.get("friends", "relationships")
        ]);

      if (
        cachedDashboard ||
        cachedSuggestions ||
        cachedRelations
      ) {
        dashboard = prepareOfflineDashboard(
          cachedDashboard || emptyDashboard()
        );

        suggestions = prepareOfflineSuggestions(
          cachedSuggestions || []
        );

        relationships = prepareOfflineRelationships(
          cachedRelations || {}
        );

        return Boolean(
          cachedDashboard ||
          cachedSuggestions ||
          cachedRelations
        );
      }

    } catch (error) {
      console.warn("Saino friends offline restore:", error);
    }

    return false;
  }

  /* -------------------------------------------------------
     NAVIGATION
  ------------------------------------------------------- */

  function openChats() {
    view = "chats";
    openMenuKey = "";

    const app = root();
    if (!app) return;

    app.querySelector(".saino-friends-page")?.remove();

    app.classList.remove("chat-open", "feed-open");

    app.querySelector(".saino-sidebar")
      ?.classList.remove("saino-hidden");

    app.querySelector(".saino-conversation")
      ?.classList.remove("saino-hidden");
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

  /* -------------------------------------------------------
     LOAD DATA — OFFLINE FIRST
  ------------------------------------------------------- */

  async function loadData() {
    const api = service();
    const token = ++loadToken;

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

    loading = true;
    message = "";
    openMenuKey = "";

    /*
     * Restore saved friends before attempting network access.
     */
    const restored = await restoreOfflineData();

    if (token !== loadToken) return;

    if (restored) {
      loading = false;
      render();
    } else {
      render();
    }

    /*
     * Offline: keep cached data visible.
     */
    if (global.navigator?.onLine === false) {
      loading = false;

      if (!restored) {
        message = text(
          "No saved friends are available offline yet.",
          "अफलाइन प्रयोगका लागि साथीहरूको सुरक्षित विवरण अझै छैन।"
        );

        messageType = "info";
      }

      render();
      return;
    }

    /*
     * Online: refresh dashboard and suggestions.
     */
    loading = !restored;
    render();

    try {
      const [dashboardResult, suggestionsResult] =
        await Promise.all([
          api.getDashboard(),
          api.getSuggestedUsers(8)
        ]);

      if (token !== loadToken) return;

      if (!dashboardResult?.ok) {
        loading = false;

        if (!restored) {
          dashboard = emptyDashboard();
          suggestions = [];

          message = dashboardResult?.message ||
            text(
              "Could not load friends.",
              "साथीहरूको विवरण लोड गर्न सकिएन।"
            );

          messageType = "error";
        }

        render();
        return;
      }

      dashboard = prepareOfflineDashboard(
        dashboardResult.data || {}
      );

      suggestions = suggestionsResult?.ok
        ? prepareOfflineSuggestions(
            suggestionsResult.data || []
          )
        : (restored ? suggestions : []);

      /*
       * Restore cached relationships before requesting fresh ones.
       */
      await loadRelationships(
        allPeople().map(person => person.id),
        { preserveOnFailure: true }
      );

      if (token !== loadToken) return;

      loading = false;
      message = "";
      await saveOfflineData();

      render();

    } catch (error) {
      if (token !== loadToken) return;

      loading = false;

      if (!restored) {
        message = error?.message ||
          text(
            "Could not load friends.",
            "साथीहरूको विवरण लोड गर्न सकिएन।"
          );

        messageType = "error";
      }

      console.warn("Saino friends refresh:", error);
      render();
    }
  }

  /* -------------------------------------------------------
     PEOPLE COLLECTION
  ------------------------------------------------------- */

  function allPeople() {
    return [
      ...suggestions,
      ...searchResults,
      ...(dashboard.friends || []),
      ...(dashboard.incoming || []).map(item => item.person),
      ...(dashboard.outgoing || []).map(item => item.person)
    ].filter(Boolean);
  }

  /* -------------------------------------------------------
     RELATIONSHIPS
  ------------------------------------------------------- */

  async function loadRelationships(ids, options = {}) {
    const api = service();

    const uniqueIds = [
      ...new Set((ids || []).filter(Boolean))
    ];

    if (!uniqueIds.length) {
      if (!options.preserveOnFailure) {
        relationships = {};
      }
      return;
    }

    /*
     * Keep cached relationship information if offline.
     */
    if (global.navigator?.onLine === false) {
      return;
    }

    if (!api?.getRelationshipStatuses) return;

    try {
      const result = await api.getRelationshipStatuses(
        uniqueIds
      );

      if (result?.ok) {
        relationships = prepareOfflineRelationships(
          result.data || {}
        );

        await saveOfflineData();

      } else if (!options.preserveOnFailure) {
        relationships = {};
      }

    } catch (error) {
      console.warn("Saino relationship refresh:", error);

      if (!options.preserveOnFailure) {
        relationships = {};
      }
    }
  }

  /* -------------------------------------------------------
     RENDER
  ------------------------------------------------------- */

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

  /* -------------------------------------------------------
     PUBLIC PROFILE
  ------------------------------------------------------- */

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

  /* -------------------------------------------------------
     SEARCH
  ------------------------------------------------------- */

  async function searchUsers(term) {
    searchTerm = term;
    searchResults = [];

    const token = ++searchToken;
    const query = String(term || "").trim();

    if (query.length < 2) {
      render();
      return;
    }

    /*
     * Show matching cached people immediately while offline.
     */
    if (global.navigator?.onLine === false) {
      const normalized = query.toLocaleLowerCase();

      searchResults = allPeople().filter(person =>
        String(person.name || "")
          .toLocaleLowerCase()
          .includes(normalized)
      );

      render();
      return;
    }

    render();

    try {
      const result = await service()?.searchUsers?.(
        query,
        { limit: 20 }
      );

      if (token !== searchToken) return;

      if (!result?.ok) {
        const normalized = query.toLocaleLowerCase();

        searchResults = allPeople().filter(person =>
          String(person.name || "")
            .toLocaleLowerCase()
            .includes(normalized)
        );

        message = result?.message || text(
          "Search failed. Showing saved people where available.",
          "खोज असफल भयो। सुरक्षित सूचीमा भएका व्यक्ति देखाइएको छ।"
        );

        messageType = "info";
        render();
        return;
      }

      searchResults = prepareOfflineSuggestions(
        result.data || []
      );

      await loadRelationships(
        searchResults.map(person => person.id),
        { preserveOnFailure: true }
      );

      if (token === searchToken) render();

    } catch (error) {
      if (token !== searchToken) return;

      const normalized = query.toLocaleLowerCase();

      searchResults = allPeople().filter(person =>
        String(person.name || "")
          .toLocaleLowerCase()
          .includes(normalized)
      );

      message = text(
        "Search is unavailable. Showing saved people where available.",
        "खोज उपलब्ध छैन। सुरक्षित सूचीमा भएका व्यक्ति देखाइएको छ।"
      );

      messageType = "info";

      console.warn("Saino friends search:", error);
      render();
    }
  }

  /* -------------------------------------------------------
     FRIEND ACTIONS
  ------------------------------------------------------- */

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
      "send-request": () =>
        api?.sendFriendRequest?.(id),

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

      const confirmed = await global.SainoDialog.confirm(
        prompt,
        {
          danger: true,
          confirmText: text(
            "Continue",
            "अगाडि बढ्नुहोस्"
          ),
          cancelText: text(
            "Cancel",
            "रद्द गर्नुहोस्"
          )
        }
      );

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

  /* -------------------------------------------------------
     PROFILE CLICK
  ------------------------------------------------------- */

  function handleProfileClick(event) {
    const target = event.target instanceof Element
      ? event.target
      : null;

    if (!target) return false;

    const profileTarget = target.closest(
      "[data-friends-profile]"
    );

    if (!profileTarget) return false;

    const page = root()?.querySelector(
      ".saino-friends-page"
    );

    if (!page?.contains(profileTarget)) return false;

    event.preventDefault();
    openMenuKey = "";

    openPublicProfile(
      profileTarget.dataset.friendsProfile
    );

    return true;
  }

  /* -------------------------------------------------------
     CLICK EVENTS
  ------------------------------------------------------- */

  document.addEventListener("click", event => {
    if (handleProfileClick(event)) return;

    const toggleBtn = event.target.closest(
      "[data-friends-menu-toggle]"
    );

    if (toggleBtn) {
      event.preventDefault();
      event.stopPropagation();

      const key =
        toggleBtn.dataset.friendsMenuToggle || "";

      openMenuKey = openMenuKey === key ? "" : key;

      render();
      return;
    }

    if (
      !event.target.closest("[data-friends-menu-wrap]") &&
      openMenuKey
    ) {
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

  /* -------------------------------------------------------
     KEYBOARD ACCESSIBILITY
  ------------------------------------------------------- */

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && openMenuKey) {
      openMenuKey = "";
      render();
      return;
    }

    if (
      event.key !== "Enter" &&
      event.key !== " "
    ) {
      return;
    }

    const target = event.target instanceof Element
      ? event.target.closest("[data-friends-profile]")
      : null;

    if (!target) return;

    event.preventDefault();

    openPublicProfile(
      target.dataset.friendsProfile
    );
  });

  /* -------------------------------------------------------
     SEARCH INPUT
  ------------------------------------------------------- */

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

  /* -------------------------------------------------------
     APP READY
  ------------------------------------------------------- */

  global.addEventListener("saino:app-ready", () => {
    if (view === "friends") {
      render();
    }
  });

  /* -------------------------------------------------------
     LANGUAGE EVENTS
  ------------------------------------------------------- */

  global.addEventListener(
    "saino:language-change",
    render
  );

  global.addEventListener(
    "ksk:language-change",
    render
  );

  /* -------------------------------------------------------
     AUTH EVENTS
     Clear in-memory data when account changes.
     IndexedDB itself remains user-isolated.
  ------------------------------------------------------- */

  global.addEventListener("ksk:auth-change", event => {
    loadToken++;
    searchToken++;

    dashboard = emptyDashboard();
    suggestions = [];
    searchResults = [];
    relationships = {};

    loading = false;
    message = "";
    openMenuKey = "";

    if (view === "friends" && event.detail?.user) {
      loadData();
    } else {
      render();
    }
  });

  global.addEventListener("ksk:auth-ready", event => {
    if (view === "friends" && event.detail?.user) {
      loadData();
    }
  });

  /* -------------------------------------------------------
     FRIEND REALTIME EVENTS
  ------------------------------------------------------- */

  global.addEventListener(
    "ksk:friends-cloud-change",
    () => {
      if (view === "friends") {
        loadData();
      }
    }
  );

  /* -------------------------------------------------------
     NETWORK RESTORE
  ------------------------------------------------------- */

  global.addEventListener("online", () => {
    if (view === "friends") {
      loadData();
    }
  });

  /* -------------------------------------------------------
     PUBLIC API
  ------------------------------------------------------- */

  global.SainoFriends = Object.freeze({
    open: openFriends,
    close: openChats,
    refresh: loadData
  });

})(window);
