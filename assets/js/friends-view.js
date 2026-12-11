
/* Saino Friends View — HTML presentation only. */
(function (global) {
  "use strict";

  if (global.SainoFriendsView) return;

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

  function formatDate(value, english) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleDateString(
      english ? "en" : "ne",
      {
        day: "numeric",
        month: "short",
        year: "numeric"
      }
    );
  }

  function buildCardActionGroup(person, relation, index, context) {
    const {
      section,
      openMenuKey,
      text
    } = context;

    const id = person.id || person.userId;

    if (!id) {
      return { primaryMarkup: "", overflowMarkup: "" };
    }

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
          text("Remove friend", "साथी हटाउनुहोस्")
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

    moreItems.push(
      menuItemButton(
        "block",
        id,
        text("Block", "Block"),
        "danger"
      )
    );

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

  function personCard(person, options, index, context) {
    if (!person) return "";

    const {
      relationships,
      section,
      openMenuKey,
      english,
      text
    } = context;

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
      const grouped = buildCardActionGroup(
        person,
        relation,
        index,
        { section, openMenuKey, text }
      );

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
              ? `<small>${escapeHTML(formatDate(person.createdAt, english))}</small>`
              : ""
          }
        </div>

        <div class="saino-friend-actions">
          ${actionsHTML}
        </div>

      </article>`;
  }

  function renderPeople(items, context) {
    if (!items?.length) {
      return `
        <div class="saino-friends-empty">
          ${escapeHTML(context.text("Nothing here yet.", "यहाँ अहिले केही छैन।"))}
        </div>`;
    }

    return items.map((person, index) =>
      personCard(person, {}, index, context)
    ).join("");
  }

  function requestPeople(items, type, context) {
    if (!items?.length) {
      return `
        <div class="saino-friends-empty">
          ${escapeHTML(context.text("No requests.", "कुनै Request छैन।"))}
        </div>`;
    }

    return items.map((item, index) => {
      const buttons = type === "incoming"
        ? [
            actionButton(
              "accept-request",
              item.id,
              context.text("Accept", "स्वीकार"),
              "primary"
            ),
            actionButton(
              "reject-request",
              item.id,
              context.text("Decline", "अस्वीकार"),
              "secondary"
            )
          ]
        : [
            actionButton(
              "cancel-request",
              item.id,
              context.text("Cancel", "रद्द"),
              "secondary"
            )
          ];

      return personCard(
        item.person,
        { buttons },
        index,
        context
      );
    }).join("");
  }

  function sectionLabel(key, text) {
    const labels = {
      discover: ["Discover", "खोज्नुहोस्"],
      friends: ["My friends", "मेरा साथीहरू"],
      requests: ["Requests", "अनुरोधहरू"]
    };

    return text(...labels[key]);
  }

  function currentContent(context) {
    const {
      section,
      searchTerm,
      searchResults,
      suggestions,
      loading,
      dashboard,
      text
    } = context;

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
            placeholder="${escapeHTML(text("✍️ Search…", "✍️ खोज्नुहोस्…"))}"
            aria-label="${escapeHTML(text("Find people", "मानिस खोज्नुहोस्"))}"
            autocomplete="off"
          >

        </div>

        <h2>
          ${escapeHTML(
            searchTerm
              ? text("Search results", "खोज परिणाम")
              : text("People you may know", "चिनजान हुन सक्ने व्यक्तिहरू")
          )}
        </h2>

        ${
          loading && !results.length
            ? `<p class="saino-friends-empty">${escapeHTML(text("Loading…", "लोड हुँदैछ…"))}</p>`
            : renderPeople(results, context)
        }`;
    }

    if (section === "requests") {
      return `
        <h2>
          ${escapeHTML(text("Received", "प्राप्त भएका"))}
          <span class="saino-friends-section-count">${dashboard.incoming.length}</span>
        </h2>

        ${requestPeople(dashboard.incoming, "incoming", context)}

        <h2>
          ${escapeHTML(text("Sent", "पठाइएका"))}
          <span class="saino-friends-section-count">${dashboard.outgoing.length}</span>
        </h2>

        ${requestPeople(dashboard.outgoing, "outgoing", context)}`;
    }

    if (section === "friends") {
      return `
        <h2>
          ${escapeHTML(text("My friends", "मेरा साथीहरू"))}
          <span class="saino-friends-section-count">${dashboard.friends.length}</span>
        </h2>
        ${renderPeople(dashboard.friends, context)}
      `;
    }

    return "";
  }

  function render(context) {
    const {
      app,
      section,
      message,
      messageType,
      text
    } = context;

    if (!app) return;

    app.classList.remove("chat-open", "feed-open");

    app.querySelector(".saino-sidebar")?.classList.add("saino-hidden");
    app.querySelector(".saino-conversation")?.classList.add("saino-hidden");

    let page = app.querySelector(".saino-friends-page");

    if (!page) {
      page = global.document.createElement("section");
      page.className = "saino-friends-page";
      app.appendChild(page);
    }

    page.setAttribute("aria-label", text("Friends", "साथीहरू"));

    const sections = ["discover", "friends", "requests"];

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
            ${escapeHTML(text(
              "Connect with people on Saino.",
              "Saino मा मानिसहरूसँग जोडिनुहोस्।"
            ))}
          </p>
        </div>

        <button
          type="button"
          class="saino-friends-reload"
          data-friends-action="reload"
          aria-label="${escapeHTML(text("Refresh", "फेरि लोड गर्नुहोस्"))}"
        >
          ↻
        </button>

      </header>

      <nav
        class="saino-friends-nav"
        aria-label="${escapeHTML(text("Friends sections", "साथीहरूका खण्ड"))}"
      >

        ${sections.map(key => `
          <button
            type="button"
            class="${key === section ? "active" : ""}"
            data-friends-section="${key}"
            ${key === section ? 'aria-current="page"' : ""}
          >
            ${escapeHTML(sectionLabel(key, text))}
          </button>
        `).join("")}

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
        ${currentContent(context)}
      </main>`;
  }

  global.SainoFriendsView = Object.freeze({
    render,
    escapeHTML,
    safeImageURL
  });

})(window);
