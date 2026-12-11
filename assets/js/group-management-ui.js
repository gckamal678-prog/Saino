
/* Saino Group Management — actions, data and realtime */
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

  function render() {
    const renderer = global.SainoGroupManagementView;
    if (typeof renderer?.render !== "function") return;

    renderer.render({
      view,
      groups,
      friends,
      activeGroup,
      selected: [...selected],
      groupName,
      search,
      busy,
      notice,
      noticeKind,
      memberMenu,
      ownershipTarget,
      userId: currentUserId()
    });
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

    button.setAttribute("aria-label", t("Groups", "समूह"));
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
        t("Could not load groups.", "समूह लोड गर्न सकिएन।");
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
        t("Could not load groups.", "समूह लोड गर्न सकिएन।");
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
              t("Group creation failed.", "समूह बनाउन सकिएन।")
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
                t("Could not add a member.", "सदस्य थप्न सकिएन।")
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
        t("Something went wrong.", "केही समस्या भयो।");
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
          t("Could not update member.", "सदस्य परिवर्तन गर्न सकिएन।"),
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
        t("Choose a member first.", "पहिले सदस्य छान्नुहोस्।"),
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
            t("Could not leave the group.", "समूह छोड्न सकिएन।")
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

      notice = t("You left the group.", "तपाईं समूहबाट बाहिरिनुभयो।");
      noticeKind = "success";

      await loadGroups();

    } catch (error) {
      setNotice(
        error?.message ||
          t("Could not leave the group.", "समूह छोड्न सकिएन।"),
        "error"
      );

    } finally {
      busy = false;
      if (isOpen()) render();
    }
  }

  /*
   * Realtime membership event handler.
   * Reloads group data from the server instead of trusting event payloads.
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

    const loaded = await loadGroups();

    if (!loaded || !isOpen()) return;

    if (!wasShowingDetails || !currentGroupId) return;

    const updated = groups.find(
      group => String(group.id) === currentGroupId
    );

    if (!updated) {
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

    const details = event.target.closest("[data-group-details]");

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

    const action = event.target.closest("[data-member-action]");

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

    const checkbox = event.target.closest("[data-group-friend]");
    if (!checkbox) return;

    if (checkbox.checked) {
      selected.add(checkbox.dataset.groupFriend);
    } else {
      selected.delete(checkbox.dataset.groupFriend);
    }

    render();
  });

  global.addEventListener("saino:app-ready", ensureTab);

  global.addEventListener("saino:language-change", () => {
    ensureTab();
    if (isOpen()) render();
  });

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
