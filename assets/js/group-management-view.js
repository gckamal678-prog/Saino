
/* Saino Group Management View — presentation and HTML */
(function (global) {
  "use strict";

  if (global.SainoGroupManagementView) return;

  const lang = () =>
    global.KSKLanguage?.getLanguage?.() || "ne";

  const t = (en, ne) => lang() === "en" ? en : ne;

  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);

  const safeImage = value => {
    try {
      const url = new URL(String(value || ""), global.location.href);
      return ["https:", "http:"].includes(url.protocol)
        ? url.href
        : "";
    } catch (_) {
      return "";
    }
  };

  const personAvatar = (person, fallback = "👤") => {
    const src = safeImage(person?.avatar || person?.avatarUrl);
    const initial =
      String(person?.name || person?.fullName || "")
        .trim()
        .charAt(0)
        .toUpperCase() || fallback;

    return src
      ? `<img src="${esc(src)}" alt="" loading="lazy">`
      : `<span>${esc(initial)}</span>`;
  };

  function dateLabel(value) {
    if (!value) return "";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleDateString(
      lang() === "en" ? "en-IN" : "ne-NP",
      { day: "numeric", month: "short" }
    );
  }

  function groupRow(group) {
    const preview =
      group.lastMessage?.content ||
      (group.lastMessage
        ? t("Media message", "मिडिया सन्देश")
        : t("No messages yet", "अहिलेसम्म सन्देश छैन"));

    return `
      <div class="saino-group-row">
        <button
          type="button"
          data-group-open="${esc(group.id)}"
          aria-label="${esc(
            t("Open group", "समूह खोल्नुहोस्") +
            " " +
            (group.name || t("Group", "समूह"))
          )}"
          style="display:flex;align-items:center;gap:13px;flex:1;min-width:0;width:100%;padding:0;border:0;color:inherit;background:transparent;text-align:left;cursor:pointer"
        >
          <span class="saino-group-avatar">
            ${personAvatar({ name: group.name }, "👥")}
          </span>

          <span class="saino-group-row-main">
            <span class="saino-group-row-top">
              <strong>${esc(group.name || t("Group", "समूह"))}</strong>
              <time>${esc(dateLabel(
                group.lastMessageAt || group.createdAt
              ))}</time>
            </span>

            <span class="saino-group-row-bottom">
              <span>${esc(preview)}</span>
              <small>
                ${(group.members || []).length}
                ${t("members", "सदस्य")}
              </small>
            </span>
          </span>
        </button>

        <button
          type="button"
          data-group-details="${esc(group.id)}"
          aria-label="${t("Group details", "समूह विवरण")}"
          title="${t("Group details", "समूह विवरण")}"
          style="flex:0 0 36px;width:36px;height:36px;margin-left:4px;border:0;border-radius:50%;color:var(--saino-muted,#667781);background:transparent;font-size:21px;cursor:pointer"
        >ⓘ</button>
      </div>
    `;
  }

  function searchBox(search, placeholder) {
    return `
      <label class="saino-group-search">
        <span aria-hidden="true">⌕</span>
        <input
          type="search"
          data-group-search
          value="${esc(search)}"
          placeholder="${esc(placeholder)}"
        >
      </label>
    `;
  }

  function renderList(data) {
    const items = data.groups.filter(group =>
      String(group.name || "")
        .toLowerCase()
        .includes(data.search.toLowerCase())
    );

    return `
      <div class="saino-groups-toolbar">
        <div>
          <h2>${t("Your groups", "तपाईंका समूहहरू")}</h2>
          <p>${t(
            "Your group conversations",
            "तपाईंका समूह कुराकानीहरू"
          )}</p>
        </div>

        <button
          type="button"
          class="saino-group-create-button"
          data-group-create
        >
          ＋ ${t("New group", "नयाँ समूह")}
        </button>
      </div>

      ${searchBox(data.search, t("Search groups", "समूह खोज्नुहोस्"))}

      ${
        !items.length
          ? `
            <div class="saino-group-empty">
              <div class="saino-group-empty-icon">👥</div>
              <h3>${t("No groups yet", "अहिलेसम्म समूह छैन")}</h3>
              <p>${t(
                "Create a group to chat with several friends.",
                "धेरै साथीहरूसँग कुराकानी गर्न समूह बनाउनुहोस्।"
              )}</p>
              <button type="button" data-group-create>
                ${t("Create group", "समूह बनाउनुहोस्")}
              </button>
            </div>
          `
          : `
            <div class="saino-group-list">
              ${items.map(groupRow).join("")}
            </div>
          `
      }
    `;
  }

  function renderPicker(mode, data) {
    const existing = new Set(
      (data.activeGroup?.members || [])
        .map(member => String(member.id))
    );

    const maxSelectable =
      mode === "create"
        ? 49
        : Math.max(0, 50 - existing.size);

    const atCapacity = data.selected.length >= maxSelectable;

    const people = data.friends.filter(person => {
      const id = String(person.id || person.userId || "");

      return (
        id &&
        !existing.has(id) &&
        String(person.name || "")
          .toLowerCase()
          .includes(data.search.toLowerCase())
      );
    });

    return `
      <div class="saino-group-subheader">
        <button
          type="button"
          class="saino-group-back"
          data-group-back
        >←</button>

        <div>
          <h2>
            ${
              mode === "add"
                ? t("Add participants", "सदस्य थप्नुहोस्")
                : t("New group", "नयाँ समूह")
            }
          </h2>
          <p>${t("Choose friends", "साथीहरू छान्नुहोस्")}</p>
        </div>
      </div>

      ${
        mode === "create"
          ? `
            <label class="saino-group-name-field">
              <span>${t("Group name", "समूहको नाम")}</span>
              <input
                maxlength="60"
                data-group-name
                value="${esc(data.groupName)}"
                placeholder="${t(
                  "Enter group name",
                  "समूहको नाम लेख्नुहोस्"
                )}"
              >
            </label>
          `
          : ""
      }

      <p class="saino-group-selection-count">
        ${data.selected.length}
        ${t("selected", "जना छानिए")}
        · ${t("Maximum", "अधिकतम")} ${maxSelectable}
      </p>

      ${searchBox(data.search, t("Search friends", "साथी खोज्नुहोस्"))}

      ${
        !people.length
          ? `
            <div class="saino-group-state">
              ${
                data.friends.length
                  ? t(
                      "No available friends found.",
                      "थप्न मिल्ने साथी भेटिएनन्।"
                    )
                  : t(
                      "Your friends list is empty.",
                      "तपाईंको साथी सूची खाली छ।"
                    )
              }
            </div>
          `
          : ""
      }

      <div class="saino-group-friend-list">
        ${people.map(person => {
          const id = String(person.id || person.userId);
          const checked = data.selected.includes(id);

          return `
            <label class="saino-group-friend">
              <span class="saino-group-person-avatar">
                ${personAvatar(person)}
              </span>

              <span class="saino-group-person-name">
                ${esc(person.name || t("Friend", "साथी"))}
              </span>

              <input
                type="checkbox"
                data-group-friend="${esc(id)}"
                ${checked ? "checked" : ""}
                ${!checked && atCapacity ? "disabled" : ""}
              >

              <span class="saino-group-check">
                ${checked ? "✓" : ""}
              </span>
            </label>
          `;
        }).join("")}
      </div>

      <div class="saino-group-create-footer">
        <button
          type="button"
          data-group-picker-submit
          ${data.busy ? "disabled" : ""}
        >
          ${
            data.busy
              ? t("Please wait…", "कृपया पर्खनुहोस्…")
              : mode === "add"
                ? t("Add selected", "छानिएका थप्नुहोस्")
                : t("Create group", "समूह बनाउनुहोस्")
          }
        </button>
      </div>
    `;
  }

  function renderOwnershipControls(data) {
    const candidates = data.members.filter(member =>
      String(member.id) !== data.userId
    );

    if (!candidates.length) {
      return `
        <p>
          ${t(
            "There is no other member to transfer ownership to.",
            "Ownership हस्तान्तरण गर्न अर्को सदस्य छैन।"
          )}
        </p>
      `;
    }

    return `
      <p>
        ${t(
          "Transfer ownership before leaving this group.",
          "समूह छोड्नुअघि Ownership हस्तान्तरण गर्नुहोस्।"
        )}
      </p>

      <label class="saino-group-name-field">
        <span>${t("New group owner", "नयाँ Group Owner")}</span>

        <select data-ownership-target>
          <option value="">
            ${t("Choose a member", "सदस्य छान्नुहोस्")}
          </option>

          ${candidates.map(member => `
            <option
              value="${esc(member.id)}"
              ${
                data.ownershipTarget === String(member.id)
                  ? "selected"
                  : ""
              }
            >
              ${esc(member.name || t("Member", "सदस्य"))}
              ${member.role === "admin" ? " (Admin)" : ""}
            </option>
          `).join("")}
        </select>
      </label>

      <button
        type="button"
        data-group-transfer
        ${data.busy ? "disabled" : ""}
      >
        ${t("Transfer ownership", "Ownership हस्तान्तरण गर्नुहोस्")}
      </button>
    `;
  }

  function renderDetails(data) {
    if (!data.activeGroup) return renderList(data);

    const members = data.activeGroup.members || [];
    const owner = data.activeGroup.role === "owner";
    const admin = owner || data.activeGroup.role === "admin";

    return `
      <div class="saino-group-subheader">
        <button
          type="button"
          class="saino-group-back"
          data-group-back
        >←</button>

        <div>
          <h2>${esc(data.activeGroup.name)}</h2>
          <p>${members.length} ${t("members", "सदस्य")}</p>
        </div>
      </div>

      <section class="saino-group-about">
        <div class="saino-group-about-avatar">
          ${personAvatar({ name: data.activeGroup.name }, "👥")}
        </div>

        <h3>${esc(data.activeGroup.name)}</h3>
        <p>${t("Group conversation", "समूह कुराकानी")}</p>
      </section>

      <div class="saino-group-members-heading">
        <strong>
          ${t("Participants", "सदस्यहरू")} (${members.length})
        </strong>

        ${
          admin
            ? `
              <button type="button" data-group-add>
                ${t("Add members", "सदस्य थप्नुहोस्")}
              </button>
            `
            : ""
        }
      </div>

      <div class="saino-group-member-list">
        ${members.map(member => `
          <div class="saino-group-member">
            <span class="saino-group-person-avatar">
              ${personAvatar(member)}
            </span>

            <span class="saino-group-person-name">
              ${esc(member.name || t("Member", "सदस्य"))}

              ${
                member.role === "owner"
                  ? `<small>${t("Group owner", "समूह Owner")}</small>`
                  : ""
              }

              ${
                member.role === "admin"
                  ? `<small>${t("Group admin", "समूह Admin")}</small>`
                  : ""
              }
            </span>

            ${
              String(member.id) !== data.userId &&
              (owner || (admin && member.role === "member"))
                ? `
                  <button
                    type="button"
                    data-member-menu="${esc(member.id)}"
                    aria-label="${t("Member options", "सदस्य विकल्प")}"
                  >⋮</button>

                  ${
                    data.memberMenu === String(member.id)
                      ? `
                        <div class="saino-group-member-actions">
                          ${
                            owner && member.role === "member"
                              ? `
                                <button
                                  type="button"
                                  data-member-action="promote"
                                  data-member-id="${esc(member.id)}"
                                >
                                  ${t("Make admin", "Admin बनाउनुहोस्")}
                                </button>
                              `
                              : ""
                          }

                          ${
                            owner && member.role === "admin"
                              ? `
                                <button
                                  type="button"
                                  data-member-action="demote"
                                  data-member-id="${esc(member.id)}"
                                >
                                  ${t("Remove admin", "Admin हटाउनुहोस्")}
                                </button>
                              `
                              : ""
                          }

                          ${
                            owner || member.role === "member"
                              ? `
                                <button
                                  type="button"
                                  data-member-action="remove"
                                  data-member-id="${esc(member.id)}"
                                >
                                  ${t("Remove member", "सदस्य हटाउनुहोस्")}
                                </button>
                              `
                              : ""
                          }
                        </div>
                      `
                      : ""
                  }
                `
                : ""
            }
          </div>
        `).join("")}
      </div>

      <div class="saino-group-danger-zone">
        ${
          owner
            ? renderOwnershipControls({
                members,
                userId: data.userId,
                ownershipTarget: data.ownershipTarget,
                busy: data.busy
              })
            : `
              <button
                type="button"
                data-group-leave
                ${data.busy ? "disabled" : ""}
              >
                ${t("Exit group", "समूह छोड्नुहोस्")}
              </button>
            `
        }
      </div>
    `;
  }

  function render(data) {
    let overlay = document.querySelector(".saino-groups-overlay");

    if (!overlay) {
      overlay = document.createElement("section");
      overlay.className = "saino-groups-overlay";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");
      overlay.setAttribute("aria-label", t("Groups", "समूहहरू"));
      document.body.appendChild(overlay);
    }

    const content =
      data.view === "create"
        ? renderPicker("create", data)
        : data.view === "add"
          ? renderPicker("add", data)
          : data.view === "details"
            ? renderDetails(data)
            : renderList(data);

    overlay.innerHTML = `
      <header class="saino-groups-header">
        <button
          type="button"
          data-group-close
          aria-label="${t("Close", "बन्द गर्नुहोस्")}"
        >←</button>

        <div>
          <h1>${t("Groups", "समूहहरू")}</h1>
          <p>${t("Stay connected", "समूहमा जोडिइरहनुहोस्")}</p>
        </div>

        <span class="saino-groups-header-icon">👥</span>
      </header>

      ${
        data.notice
          ? `
            <div class="saino-group-notice ${esc(data.noticeKind)}">
              ${esc(data.notice)}
            </div>
          `
          : ""
      }

      <main class="saino-groups-content">
        ${content}
      </main>
    `;
  }

  global.SainoGroupManagementView = Object.freeze({ render });

})(window);
