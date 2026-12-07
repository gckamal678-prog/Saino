/* Saino Group Management — complete group actions */
(function (global) {
  "use strict";

  if (global.SainoGroupManagement) return;

  const messages = () => global.KSKSupabaseMessages;
  const friendsAPI = () => global.KSKSupabaseFriends;
  const root = () => document.getElementById("saino-app");
  const isOpen = () =>
    !!document.querySelector(".saino-groups-overlay");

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

  const personAvatar = (person, fallback = "👤") => {
    const src = safeImage(
      person?.avatar || person?.avatarUrl
    );

    const initial =
      String(person?.name || person?.fullName || "")
        .trim()
        .charAt(0)
        .toUpperCase() || fallback;

    return src
      ? `<img src="${esc(src)}" alt="" loading="lazy">`
      : `<span>${esc(initial)}</span>`;
  };

  let view = "list";
  let groups = [];
  let friends = [];
  let activeGroup = null;

  let selected = new Set();
  let groupName = "";
  let search = "";
  let busy = false;

  let notice = "";
  let noticeKind = "info";
  let memberMenu = "";
  let ownershipTarget = "";

  // Each load receives a version. Older responses cannot overwrite newer data.
  let groupLoadVersion = 0;

  function currentUserId() {
    return String(
      friendsAPI()?.getCurrentUserId?.() || ""
    );
  }

  function setNotice(message, kind = "info") {
    notice = message;
    noticeKind = kind;

    // Never recreate the overlay after it has been closed.
    if (isOpen()) render();
  }

  function ensureTab() {
    const host = root()?.querySelector(
      ".saino-header-actions"
    );

    if (!host) return;

    let button = host.querySelector(
      "[data-saino-groups-tab]"
    );

    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.className =
        "saino-icon-button saino-groups-shortcut";
      button.dataset.sainoGroupsTab = "true";
      button.textContent = "＋";
      host.appendChild(button);
    }

    button.setAttribute(
      "aria-label",
      t("Groups", "समूह")
    );

    button.title = t("Groups", "समूह");
  }

  function close() {
    // Invalidate pending loads so they cannot recreate the overlay.
    groupLoadVersion++;

    document.querySelector(
      ".saino-groups-overlay"
    )?.remove();

    view = "list";
    activeGroup = null;
    memberMenu = "";
    ownershipTarget = "";
  }

  async function open() {
    if (!root()) return;

    view = "list";
    activeGroup = null;
    notice = "";
    search = "";

    render();
    await loadGroups();
  }

  async function loadGroups() {
    const api = messages();
    const requestVersion = ++groupLoadVersion;

    if (typeof api?.getConversations !== "function") {
      groups = [];

      notice = t(
        "Messenger service is unavailable.",
        "Messenger सेवा उपलब्ध छैन।"
      );
      noticeKind = "error";

      if (isOpen()) render();
      return false;
    }

    let result;

    try {
      result = await api.getConversations();
    } catch (error) {
      if (requestVersion !== groupLoadVersion) return false;

      notice =
        error?.message ||
        t(
          "Could not load groups.",
          "समूह लोड गर्न सकिएन।"
        );
      noticeKind = "error";

      if (isOpen()) render();
      return false;
    }

    // Ignore stale requests and requests completed after closing the panel.
    if (requestVersion !== groupLoadVersion || !isOpen()) {
      return false;
    }

    if (!result?.ok) {
      notice =
        result?.message ||
        t(
          "Could not load groups.",
          "समूह लोड गर्न सकिएन।"
        );
      noticeKind = "error";

      render();
      return false;
    }

    groups = (
      Array.isArray(result.data) ? result.data : []
    ).filter(item => item?.type === "group");

    render();
    return true;
  }

  async function loadFriends() {
    const api = friendsAPI();

    if (typeof api?.getDashboard !== "function") {
      friends = [];
      return;
    }

    try {
      const result = await api.getDashboard();

      friends =
        result?.ok && Array.isArray(result.data?.friends)
          ? result.data.friends
          : [];
    } catch (_) {
      friends = [];
    }
  }

  function dateLabel(value) {
    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleDateString(
      lang() === "en" ? "en-IN" : "ne-NP",
      {
        day: "numeric",
        month: "short"
      }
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
              <strong>
                ${esc(group.name || t("Group", "समूह"))}
              </strong>
              <time>
                ${esc(dateLabel(
                  group.lastMessageAt || group.createdAt
                ))}
              </time>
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

  function searchBox(placeholder) {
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

  function renderList() {
    const items = groups.filter(group =>
      String(group.name || "")
        .toLowerCase()
        .includes(search.toLowerCase())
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

      ${searchBox(t("Search groups", "समूह खोज्नुहोस्"))}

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

  function renderPicker(mode) {
    const existing = new Set(
      (activeGroup?.members || [])
        .map(member => String(member.id))
    );

    const maxSelectable =
      mode === "create"
        ? 49
        : Math.max(0, 50 - existing.size);

    const atCapacity =
      selected.size >= maxSelectable;

    const people = friends.filter(person => {
      const id = String(person.id || person.userId || "");

      return (
        id &&
        !existing.has(id) &&
        String(person.name || "")
          .toLowerCase()
          .includes(search.toLowerCase())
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
                value="${esc(groupName)}"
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
        ${selected.size}
        ${t("selected", "जना छानिए")}
        · ${t("Maximum", "अधिकतम")} ${maxSelectable}
      </p>

      ${searchBox(t("Search friends", "साथी खोज्नुहोस्"))}

      ${
        !people.length
          ? `
            <div class="saino-group-state">
              ${
                friends.length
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
          const checked = selected.has(id);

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
          ${busy ? "disabled" : ""}
        >
          ${
            busy
              ? t("Please wait…", "कृपया पर्खनुहोस्…")
              : mode === "add"
                ? t("Add selected", "छानिएका थप्नुहोस्")
                : t("Create group", "समूह बनाउनुहोस्")
          }
        </button>
      </div>
    `;
  }

  function renderOwnershipControls(members, userId) {
    const candidates = members.filter(member =>
      String(member.id) !== userId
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
                ownershipTarget === String(member.id)
                  ? "selected"
                  : ""
              }
            >
              ${esc(member.name || t("Member", "सदस्य"))}
              ${
                member.role === "admin"
                  ? " (Admin)"
                  : ""
              }
            </option>
          `).join("")}
        </select>
      </label>

      <button
        type="button"
        data-group-transfer
        ${busy ? "disabled" : ""}
      >
        ${t(
          "Transfer ownership",
          "Ownership हस्तान्तरण गर्नुहोस्"
        )}
      </button>
    `;
  }

  function renderDetails() {
    if (!activeGroup) return renderList();

    const members = activeGroup.members || [];
    const owner = activeGroup.role === "owner";
    const admin = owner || activeGroup.role === "admin";
    const userId = currentUserId();

    return `
      <div class="saino-group-subheader">
        <button
          type="button"
          class="saino-group-back"
          data-group-back
        >←</button>

        <div>
          <h2>${esc(activeGroup.name)}</h2>
          <p>
            ${members.length} ${t("members", "सदस्य")}
          </p>
        </div>
      </div>

      <section class="saino-group-about">
        <div class="saino-group-about-avatar">
          ${personAvatar({ name: activeGroup.name }, "👥")}
        </div>

        <h3>${esc(activeGroup.name)}</h3>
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
              String(member.id) !== userId &&
              (owner || (admin && member.role === "member"))
                ? `
                  <button
                    type="button"
                    data-member-menu="${esc(member.id)}"
                    aria-label="${t(
                      "Member options",
                      "सदस्य विकल्प"
                    )}"
                  >⋮</button>

                  ${
                    memberMenu === String(member.id)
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
            ? renderOwnershipControls(members, userId)
            : `
              <button
                type="button"
                data-group-leave
                ${busy ? "disabled" : ""}
              >
                ${t("Exit group", "समूह छोड्नुहोस्")}
              </button>
            `
        }
      </div>
    `;
  }

  function render() {
    let overlay = document.querySelector(
      ".saino-groups-overlay"
    );

    if (!overlay) {
      overlay = document.createElement("section");
      overlay.className = "saino-groups-overlay";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");
      overlay.setAttribute(
        "aria-label",
        t("Groups", "समूहहरू")
      );

      document.body.appendChild(overlay);
    }

    const content =
      view === "create"
        ? renderPicker("create")
        : view === "add"
          ? renderPicker("add")
          : view === "details"
            ? renderDetails()
            : renderList();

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
        notice
          ? `
            <div class="saino-group-notice ${esc(noticeKind)}">
              ${esc(notice)}
            </div>
          `
          : ""
      }

      <main class="saino-groups-content">
        ${content}
      </main>
    `;
  }

  async function startCreate() {
    view = "create";
    selected = new Set();
    groupName = "";
    search = "";
    notice = "";

    render();
    await loadFriends();

    if (isOpen() && view === "create") render();
  }

  async function startAdd() {
    if (!activeGroup) return;

    view = "add";
    selected = new Set();
    search = "";
    notice = "";

    render();
    await loadFriends();

    if (isOpen() && view === "add") render();
  }

  async function submitPicker() {
    if (busy) return;

    if (!selected.size) {
      setNotice(
        t(
          "Select at least one friend.",
          "कम्तीमा एक जना साथी छान्नुहोस्।"
        ),
        "error"
      );
      return;
    }

    busy = true;
    render();

    try {
      if (view === "create") {
        if (!groupName.trim()) {
          busy = false;

          setNotice(
            t("Enter a group name.", "समूहको नाम लेख्नुहोस्।"),
            "error"
          );

          return;
        }

        if (selected.size < 2) {
          busy = false;

          setNotice(
            t(
              "Select at least two friends.",
              "कम्तीमा दुई जना साथी छान्नुहोस्।"
            ),
            "error"
          );

          return;
        }

        const result = await messages().createGroup(
          [...selected],
          groupName.trim()
        );

        if (!result?.ok) {
          throw new Error(
            result?.message ||
              t(
                "Group creation failed.",
                "समूह बनाउन सकिएन।"
              )
          );
        }

        view = "list";
        notice = t("Group created.", "समूह बन्यो।");
        noticeKind = "success";

        await loadGroups();

      } else if (view === "add") {
        if (!activeGroup?.id) {
          throw new Error(
            t(
              "The selected group is no longer available.",
              "छानिएको समूह अब उपलब्ध छैन।"
            )
          );
        }

        const groupId = String(activeGroup.id);

        for (const id of selected) {
          const result = await messages().manageGroupMember(
            groupId,
            "add",
            id
          );

          if (!result?.ok) {
            throw new Error(
              result?.message ||
                t(
                  "Could not add a member.",
                  "सदस्य थप्न सकिएन।"
                )
            );
          }
        }

        view = "details";
        await refreshActiveGroup(groupId);

        notice = t(
          "Selected members added.",
          "छानिएका सदस्य थपिए।"
        );
        noticeKind = "success";
      }

    } catch (error) {
      notice =
        error?.message ||
        t("Something went wrong.", "केही समस्या भयो。");

      noticeKind = "error";

    } finally {
      busy = false;
      if (isOpen()) render();
    }
  }

  function openConversation(id) {
    const group = groups.find(
      item => String(item.id) === String(id)
    );

    if (!group?.id) return;

    const conversation = {
      ...group,
      id: String(group.id),
      type: "group",
      name: group.name || group.title || t("Group", "समूह"),
      title: group.title || group.name || t("Group", "समूह")
    };

    close();

    global.dispatchEvent(
      new CustomEvent("saino:conversation-select", {
        detail: { conversation }
      })
    );
  }

  async function openDetails(id) {
    activeGroup =
      groups.find(group => String(group.id) === String(id)) ||
      null;

    if (!activeGroup) return;

    view = "details";
    memberMenu = "";
    ownershipTarget = "";

    render();
  }

  async function refreshActiveGroup(groupId) {
    const id = String(groupId || "");
    const wasOpen = isOpen();

    if (!wasOpen) return false;

    const loaded = await loadGroups();

    if (!loaded || !isOpen()) return false;

    const updated = groups.find(
      group => String(group.id) === id
    );

    if (!updated) {
      // The current user may have been removed or left the group.
      activeGroup = null;
      view = "list";
      memberMenu = "";
      ownershipTarget = "";

      notice = t(
        "You are no longer a member of this group.",
        "तपाईं अब यो समूहको सदस्य हुनुहुन्न।"
      );
      noticeKind = "info";

      render();
      return false;
    }

    activeGroup = updated;

    // Close a member menu if that member is no longer present.
    if (
      memberMenu &&
      !(updated.members || []).some(
        member => String(member.id) === String(memberMenu)
      )
    ) {
      memberMenu = "";
    }

    // If the selected ownership target is no longer a member, clear it.
    if (
      ownershipTarget &&
      !(updated.members || []).some(
        member => String(member.id) === String(ownershipTarget)
      )
    ) {
      ownershipTarget = "";
    }

    view = "details";
    render();
    return true;
  }

  async function memberAction(action, id) {
    if (
      busy ||
      !activeGroup ||
      !["promote", "demote", "remove"].includes(action)
    ) {
      return;
    }

    if (action === "remove") {
      const confirmed = await global.SainoDialog.confirm(
        t(
          "Remove this member from the group?",
          "यो सदस्यलाई समूहबाट हटाउने?"
        ),
        {
          danger: true,
          confirmText: t("Remove", "हटाउनुहोस्"),
          cancelText: t("Cancel", "रद्द गर्नुहोस्")
        }
      );

      if (!confirmed) return;
    }

    const groupId = String(activeGroup.id);

    busy = true;
    render();

    let result;

    try {
      result = await messages().manageGroupMember(
        groupId,
        action,
        id
      );
    } catch (error) {
      result = {
        ok: false,
        message: error?.message || "Request failed."
      };
    } finally {
      busy = false;
    }

    if (!result?.ok) {
      setNotice(
        result?.message ||
          t(
            "Could not update member.",
            "सदस्य परिवर्तन गर्न सकिएन।"
          ),
        "error"
      );
      return;
    }

    memberMenu = "";

    await refreshActiveGroup(groupId);

    if (isOpen()) {
      notice = t("Group updated.", "समूह अपडेट भयो।");
      noticeKind = "success";
      render();
    }
  }

  async function transferOwnership() {
    if (busy || !activeGroup) return;

    const groupId = String(activeGroup.id);
    const targetId = String(ownershipTarget || "").trim();

    if (!targetId) {
      setNotice(
        t(
          "Choose a member first.",
          "पहिले सदस्य छान्नुहोस्।"
        ),
        "error"
      );
      return;
    }

    const target = (activeGroup.members || []).find(
      member => String(member.id) === targetId
    );

    if (!target || targetId === currentUserId()) {
      setNotice(
        t(
          "Selected member was not found.",
          "छानिएको सदस्य भेटिएन।"
        ),
        "error"
      );
      return;
    }

    const confirmed = await global.SainoDialog.confirm(
      t(
        `Transfer group ownership to ${target.name || "this member"}? You will become an admin.`,
        `${target.name || "यो सदस्य"} लाई Group Owner बनाउने? तपाईं Admin बन्नुहुनेछ।`
      ),
      {
        danger: true,
        confirmText: t("Transfer", "हस्तान्तरण"),
        cancelText: t("Cancel", "रद्द गर्नुहोस्")
      }
    );

    if (!confirmed) return;

    busy = true;
    render();

    try {
      const result = await messages().transferGroupOwnership(
        groupId,
        targetId
      );

      if (!result?.ok) {
        throw new Error(
          result?.message ||
            t(
              "Ownership transfer failed.",
              "Ownership हस्तान्तरण हुन सकेन।"
            )
        );
      }

      ownershipTarget = "";

      await refreshActiveGroup(groupId);

      if (isOpen()) {
        notice = t(
          "Group ownership transferred. You are now an admin.",
          "Group Ownership हस्तान्तरण भयो। अब तपाईं Admin हुनुहुन्छ।"
        );

        noticeKind = "success";
      }

    } catch (error) {
      if (isOpen()) {
        notice =
          error?.message ||
          t(
            "Ownership transfer failed.",
            "Ownership हस्तान्तरण हुन सकेन।"
          );

        noticeKind = "error";
      }

    } finally {
      busy = false;
      if (isOpen()) render();
    }
  }

  async function leaveGroup() {
    if (busy || !activeGroup) return;

    if (activeGroup.role === "owner") {
      setNotice(
        t(
          "Transfer ownership before leaving the group.",
          "समूह छोड्नुअघि Ownership हस्तान्तरण गर्नुहोस्।"
        ),
        "error"
      );
      return;
    }

    if (!currentUserId()) {
      setNotice(
        t(
          "Your signed-in user could not be identified.",
          "लगइन भएको प्रयोगकर्ता पहिचान भएन।"
        ),
        "error"
      );
      return;
    }

    const confirmed = await global.SainoDialog.confirm(
      t(
        "Are you sure you want to leave this group?",
        "के तपाईं यो समूह छोड्न चाहनुहुन्छ?"
      ),
      {
        danger: true,
        confirmText: t("Leave group", "समूह छोड्नुहोस्"),
        cancelText: t("Cancel", "रद्द गर्नुहोस्")
      }
    );

    if (!confirmed) return;

    const groupId = String(activeGroup.id);
    const activeConversation =
      global.SainoApp?.getActiveConversation?.();

    const wasOpenInMainChat =
      String(activeConversation?.id || "") === groupId;

    busy = true;
    render();

    try {
      const api = messages();

      if (typeof api?.leaveGroup !== "function") {
        throw new Error(
          t(
            "Group leave service is unavailable.",
            "समूह छोड्ने सेवा उपलब्ध छैन।"
          )
        );
      }

      const result = await api.leaveGroup(groupId);

      if (!result?.ok) {
        throw new Error(
          result?.message ||
            t(
              "Could not leave the group.",
              "समूह छोड्न सकिएन।"
            )
        );
      }

      if (wasOpenInMainChat) {
        const backButton = root()?.querySelector(
          '[data-action="back-to-chats"]'
        );

        backButton?.click();
      }

      activeGroup = null;
      view = "list";
      memberMenu = "";
      ownershipTarget = "";

      notice = t(
        "You left the group.",
        "तपाईं समूहबाट बाहिरिनुभयो।"
      );

      noticeKind = "success";

      await loadGroups();

    } catch (error) {
      setNotice(
        error?.message ||
          t(
            "Could not leave the group.",
            "समूह छोड्न सकिएन।"
          ),
        "error"
      );

    } finally {
      busy = false;
      if (isOpen()) render();
    }
  }

  /*
   * Realtime membership event handler.
   *
   * Supabase messenger emits:
   * {
   *   action: "realtime-members",
   *   eventType: "INSERT" | "UPDATE" | "DELETE",
   *   member: membership row
   * }
   *
   * DELETE events normally carry the old membership row.
   */
  async function handleGroupCloudChange(event) {
    const detail = event?.detail || {};
    const action = detail.action;

    const relevant =
      action === "group-created" ||
      action === "group-members-changed" ||
      action === "realtime-members";

    if (!relevant || !isOpen()) return;

    const wasShowingDetails = view === "details";
    const currentGroupId = String(activeGroup?.id || "");

    // Reload the group list from the server; do not trust stale event data.
    const loaded = await loadGroups();

    if (!loaded || !isOpen()) return;

    if (!wasShowingDetails || !currentGroupId) {
      return;
    }

    const updated = groups.find(
      group => String(group.id) === currentGroupId
    );

    if (!updated) {
      // Current user was removed, or the group is no longer accessible.
      activeGroup = null;
      view = "list";
      memberMenu = "";
      ownershipTarget = "";

      notice = t(
        "You are no longer a member of this group.",
        "तपाईं अब यो समूहको सदस्य हुनुहुन्न।"
      );
      noticeKind = "info";

      render();
      return;
    }

    activeGroup = updated;

    if (
      memberMenu &&
      !(updated.members || []).some(
        member => String(member.id) === String(memberMenu)
      )
    ) {
      memberMenu = "";
    }

    if (
      ownershipTarget &&
      !(updated.members || []).some(
        member => String(member.id) === String(ownershipTarget)
      )
    ) {
      ownershipTarget = "";
    }

    // The role comes from getConversations(), so ownership/admin changes
    // are reflected from the server rather than inferred from the event.
    view = "details";
    render();
  }

  document.addEventListener("click", async event => {
    if (!(event.target instanceof Element)) return;

    if (event.target.closest("[data-saino-groups-tab]")) {
      event.preventDefault();
      await open();
      return;
    }

    if (event.target.closest("[data-group-close]")) {
      close();
      return;
    }

    if (event.target.closest("[data-group-create]")) {
      await startCreate();
      return;
    }

    if (event.target.closest("[data-group-back]")) {
      view = "list";
      activeGroup = null;
      memberMenu = "";
      ownershipTarget = "";
      notice = "";
      render();
      return;
    }

    const details = event.target.closest(
      "[data-group-details]"
    );

    if (details) {
      await openDetails(details.dataset.groupDetails);
      return;
    }

    const row = event.target.closest("[data-group-open]");

    if (row) {
      openConversation(row.dataset.groupOpen);
      return;
    }

    if (event.target.closest("[data-group-picker-submit]")) {
      await submitPicker();
      return;
    }

    if (event.target.closest("[data-group-add]")) {
      await startAdd();
      return;
    }

    const menu = event.target.closest("[data-member-menu]");

    if (menu) {
      memberMenu =
        memberMenu === menu.dataset.memberMenu
          ? ""
          : menu.dataset.memberMenu;

      render();
      return;
    }

    const action = event.target.closest(
      "[data-member-action]"
    );

    if (action) {
      await memberAction(
        action.dataset.memberAction,
        action.dataset.memberId
      );
      return;
    }

    if (event.target.closest("[data-group-transfer]")) {
      await transferOwnership();
      return;
    }

    if (event.target.closest("[data-group-leave]")) {
      await leaveGroup();
    }
  });

  document.addEventListener("input", event => {
    if (!(event.target instanceof Element)) return;

    if (event.target.matches("[data-group-name]")) {
      groupName = event.target.value;
      return;
    }

    if (event.target.matches("[data-group-search]")) {
      search = event.target.value || "";

      const position = search.length;

      render();

      const input = document.querySelector(
        ".saino-groups-overlay [data-group-search]"
      );

      input?.focus();
      input?.setSelectionRange(position, position);
    }
  });

  document.addEventListener("change", event => {
    if (!(event.target instanceof Element)) return;

    if (event.target.matches("[data-ownership-target]")) {
      ownershipTarget = event.target.value || "";
      return;
    }

    const checkbox = event.target.closest(
      "[data-group-friend]"
    );

    if (!checkbox) return;

    if (checkbox.checked) {
      selected.add(checkbox.dataset.groupFriend);
    } else {
      selected.delete(checkbox.dataset.groupFriend);
    }

    render();
  });

  global.addEventListener("saino:app-ready", ensureTab);

  global.addEventListener(
    "saino:language-change",
    () => {
      ensureTab();

      if (isOpen()) render();
    }
  );

  global.addEventListener(
    "ksk:messages-cloud-change",
    handleGroupCloudChange
  );

  global.SainoGroupManagement = Object.freeze({
    open,
    close,
    refresh: loadGroups
  });

})(window);
