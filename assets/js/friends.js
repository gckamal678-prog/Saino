/* Saino Friends UI — uses the existing KSKSupabaseFriends API with hidden overflow menu (⋮). */
(function (global) {
  "use strict";

  if (global.SainoFriends) return;

  const service = () => global.KSKSupabaseFriends;
  const root = () => document.getElementById("saino-app");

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
      friends: [],
      followers: [],
      following: [],
      blocked: []
    };
  }

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  function text(en, ne) {
    return english() ? en : ne;
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function safeImageURL(value) {
    try {
      const url = new URL(String(value || ""), global.location.href);
      return url.protocol === "https:" || url.protocol === "http:"
        ? url.href
        : "";
    } catch (_) {
      return "";
    }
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
      ...(dashboard.followers || []),
      ...(dashboard.following || []),
      ...(dashboard.blocked || []),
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

  function actionButton(action, id, label, style = "") {
    if (!id) return "";

    return `
      <button
        type="button"
        class="saino-friend-action ${escapeHTML(style)}"
        data-friends-action="${escapeHTML(action)}"
        data-user-id="${escapeHTML(id)}"
      >
        ${escapeHTML(label)}
      </button>`;
  }

  function menuItemButton(action, id, label, style = "") {
    if (!id) return "";

    return `
      <button
        type="button"
        role="menuitem"
        class="saino-friend-menu-item ${escapeHTML(style)}"
        data-friends-action="${escapeHTML(action)}"
        data-user-id="${escapeHTML(id)}"
      >
        ${escapeHTML(label)}
      </button>`;
  }

  function buildCardActionGroup(person, relation = {}, index = 0) {
    const id = person.id || person.userId;

    if (!id) {
      return { primaryMarkup: "", overflowMarkup: "" };
    }

    /*
     * Security:
     * Relationship API can report a block from either direction.
     * Never show Unblock here.
     * Unblock is available only in the current user's own Blocked list.
     */

    if (relation.blocked || relation.state === "blocked") {
      return { primaryMarkup: "", overflowMarkup: "" };
    }

    let primaryMarkup = "";
    const moreItems = [];

    if (relation.state === "pending_sent") {
      primaryMarkup = actionButton(
        "cancel-request",
        relation.requestId,
        text("Cancel request", "Request रद्द"),
        "secondary"
      );
    } else if (relation.state === "pending_received") {
      primaryMarkup = actionButton(
        "accept-request",
        relation.requestId,
        text("Accept", "स्वीकार"),
        "primary"
      );
    } else if (relation.state === "friend") {
      moreItems.push(
        menuItemButton(
          "remove-friend",
          id,
          text("Remove friend", "साथी हटाउनुहोस्"),
          ""
        )
      );
    } else {
      primaryMarkup = actionButton(
        "send-request",
        id,
        text("Add friend", "साथी बनाउनुहोस्"),
        "primary"
      );
    }

    if (relation.following) {
      moreItems.push(
        menuItemButton(
          "unfollow",
          id,
          text("Unfollow", "Unfollow"),
          ""
        )
      );
    } else {
      moreItems.push(
        menuItemButton(
          "follow",
          id,
          text("Follow", "Follow"),
          ""
        )
      );
    }

    moreItems.push(
      menuItemButton(
        "block",
        id,
        text("Block", "Block"),
        "danger"
      )
    );

    if (!moreItems.length) {
      return { primaryMarkup, overflowMarkup: "" };
    }

    const menuKey = `${section}:${id}:${index}`;
    const isOpen = openMenuKey === menuKey;

    const overflowMarkup = `
      <div class="saino-friend-more" data-friends-menu-wrap>
        <button
          type="button"
          class="saino-friend-more-btn"
          data-friends-menu-toggle="${escapeHTML(menuKey)}"
          aria-expanded="${isOpen ? "true" : "false"}"
          aria-haspopup="menu"
          aria-label="${escapeHTML(text("More options", "थप विकल्पहरू"))}"
          title="${escapeHTML(text("More options", "थप विकल्पहरू"))}"
        >
          ⋮
        </button>
        <div
          class="saino-friend-more-menu"
          role="menu"
          ${isOpen ? "" : "hidden"}
        >
          ${moreItems.join("")}
        </div>
      </div>`;

    return { primaryMarkup, overflowMarkup };
  }

  function formatDate(value) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleDateString(
      english() ? "en" : "ne",
      {
        day: "numeric",
        month: "short",
        year: "numeric"
      }
    );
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

  function personCard(person, options = {}, index = 0) {
    if (!person) return "";

    const id = person.id || person.userId || "";
    const name = person.name || text("Saino user", "Saino प्रयोगकर्ता");
    const avatar = safeImageURL(person.avatarUrl);

    const initial = Array.from(String(name).trim())[0] || "S";

    const relation = relationships[id] || {};

    const profileEnabled = options.profile !== false && Boolean(id);

    const avatarMarkup = avatar
      ? `
        <img
          src="${escapeHTML(avatar)}"
          alt="${escapeHTML(name)}"
          loading="lazy"
          referrerpolicy="no-referrer"
        >
      `
      : escapeHTML(initial);

    let actionsHTML = "";

    if (Array.isArray(options.buttons)) {
      actionsHTML = options.buttons.join("");
    } else {
      const grouped = buildCardActionGroup(person, relation, index);
      actionsHTML = `${grouped.primaryMarkup}${grouped.overflowMarkup}`;
    }

    return `
      <article class="saino-friend-card">

        <div
          class="saino-avatar"
          ${profileEnabled
            ? `data-friends-profile="${escapeHTML(id)}" role="button" tabindex="0" aria-label="${escapeHTML(text("Open profile of", "प्रोफाइल खोल्नुहोस्") + " " + name)}" style="cursor:pointer"`
            : ""}
        >
          ${avatarMarkup}
        </div>

        <div
          class="saino-friend-card-info"
          ${profileEnabled
            ? `data-friends-profile="${escapeHTML(id)}" role="button" tabindex="0" style="cursor:pointer"`
            : ""}
        >
          <strong>${escapeHTML(name)}</strong>

          ${
            person.createdAt
              ? `<small>${escapeHTML(formatDate(person.createdAt))}</small>`
              : ""
          }
        </div>

        <div class="saino-friend-actions">
          ${actionsHTML}
        </div>

      </article>`;
  }

  function renderPeople(items, mode = "") {
    if (!items?.length) {
      return `
        <div class="saino-friends-empty">
          ${escapeHTML(
            text("Nothing here yet.", "यहाँ अहिले केही छैन।")
          )}
        </div>`;
    }

    return items.map((person, index) => {

      /*
       * Only people in the current user's own Blocked list
       * receive the Unblock action.
       * Blocked profiles are not linked from this list.
       */

      if (mode === "blocked") {
        return personCard(person, {
          profile: false,
          buttons: [
            actionButton(
              "unblock",
              person.id || person.userId,
              text("Unblock", "Unblock गर्नुहोस्"),
              "secondary"
            )
          ]
        }, index);
      }

      return personCard(person, {}, index);

    }).join("");
  }

  function requestPeople(items, type) {
    if (!items?.length) {
      return `
        <div class="saino-friends-empty">
          ${escapeHTML(text("No requests.", "कुनै Request छैन।"))}
        </div>`;
    }

    return items.map((item, index) => {

      const buttons = type === "incoming"
        ? [
            actionButton(
              "accept-request",
              item.id,
              text("Accept", "स्वीकार"),
              "primary"
            ),
            actionButton(
              "reject-request",
              item.id,
              text("Decline", "अस्वीकार"),
              "secondary"
            )
          ]
        : [
            actionButton(
              "cancel-request",
              item.id,
              text("Cancel", "रद्द"),
              "secondary"
            )
          ];

      return personCard(item.person, { buttons }, index);

    }).join("");
  }

  function sectionLabel(key) {
    const labels = {
      discover: ["Discover", "खोज्नुहोस्"],
      friends: ["My friends", "मेरा साथीहरू"],
      requests: ["Requests", "Request"],
      following: ["Following", "Following"],
      followers: ["Followers", "Followers"],
      blocked: ["Blocked", "Block गरिएका"]
    };

    return text(...labels[key]);
  }

  function currentContent() {

    if (section === "discover") {

      const results = searchTerm.trim()
        ? searchResults
        : suggestions;

      return `
        <div class="saino-friends-search">

          <span class="saino-friends-search-icon" aria-hidden="true">🔍</span>

          <input
            id="saino-friends-search"
            type="search"
            value="${escapeHTML(searchTerm)}"
            placeholder="${escapeHTML(
              text("✍️ Search…", "✍️ खोज्नुहोस्…")
            )}"
            aria-label="${escapeHTML(
              text("Find people", "मानिस खोज्नुहोस्")
            )}"
            autocomplete="off"
          >

        </div>

        <h2>
          ${escapeHTML(
            searchTerm
              ? text("Search results", "खोज परिणाम")
              : text(
                  "People you may know",
                  "चिनजान हुन सक्ने व्यक्तिहरू"
                )
          )}
        </h2>

        ${
          loading && !results.length
            ? `<p class="saino-friends-empty">${escapeHTML(
                text("Loading…", "लोड हुँदैछ…")
              )}</p>`
            : renderPeople(results)
        }`;
    }

    if (section === "requests") {
      return `
        <h2>${escapeHTML(text("Received", "प्राप्त भएका"))}</h2>

        ${requestPeople(dashboard.incoming, "incoming")}

        <h2>${escapeHTML(text("Sent", "पठाइएका"))}</h2>

        ${requestPeople(dashboard.outgoing, "outgoing")}`;
    }

    const lists = {
      friends: dashboard.friends,
      following: dashboard.following,
      followers: dashboard.followers,
      blocked: dashboard.blocked
    };

    return renderPeople(
      lists[section] || [],
      section === "blocked" ? "blocked" : ""
    );
  }

  function render() {
    const app = root();

    if (!app || view !== "friends") return;

    app.classList.remove("chat-open", "feed-open");

    app.querySelector(".saino-sidebar")?.classList.add("saino-hidden");
    app.querySelector(".saino-conversation")?.classList.add("saino-hidden");

    let page = app.querySelector(".saino-friends-page");

    if (!page) {
      page = document.createElement("section");
      page.className = "saino-friends-page";
      app.appendChild(page);
    }

    page.setAttribute(
      "aria-label",
      text("Friends", "साथीहरू")
    );

    const sections = [
      "discover",
      "friends",
      "requests",
      "following",
      "followers",
      "blocked"
    ];

    page.innerHTML = `
      <header class="saino-friends-header">

        <button
          type="button"
          class="saino-friends-back"
          data-friends-action="back"
        >
          ‹ ${escapeHTML(text("Chats", "च्याट"))}
        </button>

        <div>
          <h1>${escapeHTML(text("Friends", "साथीहरू"))}</h1>

          <p>
            ${escapeHTML(
              text(
                "Connect with people on Saino.",
                "Saino मा मानिसहरूसँग जोडिनुहोस्।"
              )
            )}
          </p>
        </div>

        <button
          type="button"
          class="saino-friends-reload"
          data-friends-action="reload"
          aria-label="${escapeHTML(
            text("Refresh", "फेरि लोड गर्नुहोस्")
          )}"
        >
          ↻
        </button>

      </header>

      <nav
        class="saino-friends-nav"
        aria-label="${escapeHTML(
          text("Friends sections", "साथीहरूका खण्ड")
        )}"
      >

        ${sections.map(key => {
          const count =
            key === "requests"
              ? (dashboard.incoming?.length || 0)
              : key === "friends"
                ? (dashboard.friends?.length || 0)
                : 0;

          return `
            <button
              type="button"
              class="${key === section ? "active" : ""}"
              data-friends-section="${key}"
              ${key === section ? 'aria-current="page"' : ""}
            >
              ${escapeHTML(sectionLabel(key))}

              ${
                count > 0
                  ? `<span class="saino-friends-count">${count}</span>`
                  : ""
              }
            </button>
          `;
        }).join("")}

      </nav>

      ${
        message
          ? `
            <p
              class="saino-friends-notice ${escapeHTML(messageType)}"
              role="status"
            >
              ${escapeHTML(message)}
            </p>
          `
          : ""
      }

      <main class="saino-friends-content">
        ${currentContent()}
      </main>`;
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

      follow: () =>
        api?.followUser?.(id),

      unfollow: () =>
        api?.unfollowUser?.(id),

      block: () =>
        api?.blockUser?.(id),

      unblock: () =>
        api?.unblockUser?.(id)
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
