
/* Saino Profile UI — Profile data, actions, uploads and event handling. */
(function (global) {
  "use strict";

  if (global.SainoProfileUI) return;

  const BUCKET = "profile-media";
  const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

  const root = () => document.getElementById("saino-profile-overlay");
  const content = () => root()?.querySelector("[data-profile-content]");
  const service = () => global.KSKSupabaseProfile;
  const auth = () => global.KSKSupabaseAuth;
  const view = () => global.SainoProfileView;

  const english = () => global.KSKLanguage?.getLanguage?.() === "en";
  const tr = (en, ne) => english() ? en : ne;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);

  let profile = null;

  let birthday = {
    dateOfBirth: "",
    birthdayVisibility: "only_me",
    showBirthYear: false
  };

  let experiences = [];
  let mode = "view";
  let editSection = "all";
  let editingExpId = "";
  let busy = false;

  /* OFFLINE PROFILE CACHE */

  function currentUserId() {
    return (
      global.SainoOfflineStore?.getActiveUserId?.() ||
      auth()?.getUser?.()?.id ||
      ""
    );
  }

  function offlineStore() {
    return global.SainoOfflineStore || null;
  }

  function hasCachedProfileData(data, userId) {
    return Boolean(
      data &&
      typeof data === "object" &&
      data.userId === userId &&
      data.profile &&
      typeof data.profile === "object" &&
      Array.isArray(data.experiences)
    );
  }

  async function saveOfflineData(expectedUserId = currentUserId()) {
    const store = offlineStore();

    if (
      !store?.put ||
      !expectedUserId ||
      currentUserId() !== expectedUserId
    ) {
      return false;
    }

    const snapshot = {
      userId: expectedUserId,
      profile: profile ? { ...profile } : null,
      birthday: birthday ? { ...birthday } : null,
      experiences: Array.isArray(experiences)
        ? experiences.map(item => ({ ...item }))
        : [],
      cachedAt: new Date().toISOString()
    };

    try {
      return await store.put("profile", "my-profile", snapshot);
    } catch (error) {
      console.warn("Saino profile could not be cached:", error);
      return false;
    }
  }

  async function restoreOfflineData(expectedUserId = currentUserId()) {
    const store = offlineStore();

    if (!store?.get || !expectedUserId) return false;

    try {
      const cached = await store.get("profile", "my-profile");

      if (!hasCachedProfileData(cached, expectedUserId)) {
        return false;
      }

      if (currentUserId() !== expectedUserId) return false;

      profile = cached.profile;

      birthday = cached.birthday || {
        dateOfBirth: "",
        birthdayVisibility: "only_me",
        showBirthYear: false
      };

      experiences = cached.experiences;

      return true;
    } catch (error) {
      console.warn("Saino offline profile could not be restored:", error);
      return false;
    }
  }

  /* NOTIFICATIONS */

  function notify(message, type = "success") {
    const text = String(message || "");

    let host = document.querySelector(".saino-toast-container");

    if (!host) {
      host = document.createElement("div");
      host.className = "saino-toast-container";
      document.body.appendChild(host);
    }

    const item = document.createElement("div");
    item.className = `saino-toast ${type === "error" ? "error" : "success"}`;
    item.textContent = text;

    host.appendChild(item);
    global.setTimeout(() => item.remove(), 3200);
  }

  /* PROFILE DATA HELPERS */

  function initials(name) {
    return String(name || "S")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(x => Array.from(x)[0] || "")
      .join("")
      .toUpperCase() || "S";
  }

  function profileNames() {
    const parts = String(profile?.name || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    return {
      firstName: profile?.firstName || parts[0] || "",
      lastName: profile?.lastName || parts.slice(1).join(" ") || ""
    };
  }

  function displayName() {
    const names = profileNames();

    return (
      profile?.name ||
      [names.firstName, names.lastName].filter(Boolean).join(" ") ||
      auth()?.getUser?.()?.email ||
      "Saino User"
    );
  }

  function imageMarkup(url, className, fallback) {
    const safe = String(url || "").trim();

    if (!safe || !/^https:\/\//i.test(safe)) {
      return `<div class="${className} saino-profile-placeholder">${esc(fallback)}</div>`;
    }

    return `
      <div class="${className}">
        <img src="${esc(safe)}" alt="" referrerpolicy="no-referrer">
      </div>`;
  }

  function formatMonthYear(value) {
    if (!value) return "";

    const date = new Date(`${value}T00:00:00`);

    return Number.isNaN(date.getTime())
      ? value
      : date.toLocaleDateString(
          english() ? "en" : "ne",
          { year: "numeric", month: "short" }
        );
  }

  function formatBirthdayDisplay() {
    if (!birthday?.dateOfBirth) {
      return tr("Not added yet", "अहिलेसम्म थपिएको छैन");
    }

    const raw = String(birthday.dateOfBirth).trim();
    const parts = raw.split("-");

    if (parts.length === 3) {
      const year = Number(parts[0]);
      const monthIndex = Number(parts[1]) - 1;
      const day = Number(parts[2]);

      const sample = new Date(Date.UTC(
        year || 2000,
        monthIndex >= 0 ? monthIndex : 0,
        day || 1
      ));

      if (!Number.isNaN(sample.getTime())) {
        const options = birthday.showBirthYear
          ? {
              year: "numeric",
              month: "long",
              day: "numeric",
              timeZone: "UTC"
            }
          : {
              month: "long",
              day: "numeric",
              timeZone: "UTC"
            };

        return sample.toLocaleDateString(
          english() ? "en" : "ne",
          options
        );
      }
    }

    return raw;
  }

  function visibilityLabel(value) {
    if (value === "public") return tr("Everyone", "सबैले");
    if (value === "friends") return tr("Friends", "साथीहरू");

    return tr("Only me", "मात्र म");
  }

  /* VIEW CONNECTION */

  function getViewContext() {
    return {
      profile,
      birthday,
      experiences,
      mode,
      editSection,
      editingExpId,
      busy,

      auth,
      tr,
      esc,

      initials,
      profileNames,
      displayName,
      imageMarkup,
      formatMonthYear,
      formatBirthdayDisplay,
      visibilityLabel
    };
  }

  function render() {
    if (!view()) {
      console.error("SainoProfileView is not loaded.");
      return;
    }

    view().render(getViewContext());
  }

  function renderLoading() {
    view()?.renderLoading(tr);
  }

  function setBusy(value) {
    busy = Boolean(value);

    content()
      ?.querySelectorAll('button[type="submit"]')
      .forEach(button => {
        button.disabled = busy;
      });
  }

  /* LOAD PROFILE DATA */

  async function loadData(options = {}) {
    const api = service();
    const expectedUserId = currentUserId();

    if (!api) {
      throw new Error(
        tr(
          "Profile service is unavailable.",
          "प्रोफाइल सेवा उपलब्ध छैन।"
        )
      );
    }

    if (!expectedUserId) {
      throw new Error(
        tr(
          "Please sign in to view your profile.",
          "प्रोफाइल हेर्न पहिले लगइन गर्नुहोस्।"
        )
      );
    }

    const hasCache = await restoreOfflineData(expectedUserId);

    if (hasCache && options.renderCached !== false) {
      render();
    }

    if (global.navigator?.onLine === false) {
      if (hasCache) return true;

      throw new Error(
        tr(
          "No saved profile is available offline yet. Connect to the internet once to load it.",
          "अफलाइन हेर्न प्रोफाइल सुरक्षित छैन। पहिले एकपटक इन्टरनेट जोडेर प्रोफाइल खोल्नुहोस्।"
        )
      );
    }

    try {
      const [p, b, e] = await Promise.all([
        api.getMyProfile(),

        api.getMyBirthdaySettings().catch(error => {
          console.warn("Birthday settings could not be loaded", error);
          return null;
        }),

        api.getMyExperiences()
      ]);

      if (currentUserId() !== expectedUserId) {
        return false;
      }

      profile = p || {
        name: "",
        firstName: "",
        lastName: "",
        bio: "",
        location: "",
        avatar: "",
        cover: ""
      };

      birthday = b || {
        dateOfBirth: "",
        birthdayVisibility: "only_me",
        showBirthYear: false
      };

      experiences = Array.isArray(e) ? e : [];

      await saveOfflineData(expectedUserId);
      return true;
    } catch (error) {
      if (hasCache) {
        console.warn(
          "Saino profile refresh failed; showing saved profile:",
          error
        );
        return true;
      }

      throw error;
    }
  }

  /* OPEN / CLOSE */

  function open() {
    if (!view()) {
      notify(
        tr(
          "Profile view is unavailable.",
          "प्रोफाइल दृश्य उपलब्ध छैन।"
        ),
        "error"
      );
      return;
    }

    const overlay = view().ensureOverlay(tr);

    overlay.hidden = false;

    document.body.classList.add("saino-profile-open");
    global.SainoNavigation?.setActive?.("profile");

    mode = "view";
    editSection = "all";
    editingExpId = "";

    renderLoading();

    loadData()
      .then(render)
      .catch(error => {
        const node = content();

        if (node) {
          node.innerHTML = `
            <div class="saino-profile-error">
              ${esc(error.message || tr(
                "Could not load profile.",
                "प्रोफाइल लोड गर्न सकिएन।"
              ))}
            </div>`;
        }
      });
  }

  function close() {
    const overlay = root();

    if (overlay) overlay.hidden = true;

    document.body.classList.remove("saino-profile-open");

    mode = "view";
    editingExpId = "";

    global.SainoNavigation?.refresh?.();
  }

  /* PHOTO UPLOAD */

  async function uploadImage(file, kind) {
    const user = auth()?.getUser?.();
    const client = auth()?.getClient?.();

    if (!user?.id || !client) {
      throw new Error(
        tr(
          "Please sign in again.",
          "कृपया फेरि लगइन गर्नुहोस्।"
        )
      );
    }

    if (!IMAGE_TYPES.includes(file.type)) {
      throw new Error(
        tr(
          "Choose a JPG, PNG, WebP or GIF image.",
          "JPG, PNG, WebP वा GIF फोटो छान्नुहोस्।"
        )
      );
    }

    const max = kind === "avatar" ? 5 : 8;

    if (file.size > max * 1024 * 1024) {
      throw new Error(
        tr(
          `Image must be under ${max} MB.`,
          `फोटो ${max} MB भन्दा सानो हुनुपर्छ।`
        )
      );
    }

    const extension = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif"
    }[file.type];

    const path = `${user.id}/${kind}.${extension}`;

    const { data, error } = await client.storage
      .from(BUCKET)
      .upload(path, file, {
        cacheControl: "0",
        upsert: true,
        contentType: file.type
      });

    if (error) throw error;

    const { data: publicData } = client.storage
      .from(BUCKET)
      .getPublicUrl(data.path);

    if (!publicData?.publicUrl) {
      throw new Error(
        tr(
          "Could not create image URL.",
          "फोटोको URL बनाउन सकिएन।"
        )
      );
    }

    const url = `${publicData.publicUrl}?v=${Date.now()}`;

    await service().updateMyProfile(
      kind === "avatar"
        ? { avatar: url }
        : { cover: url }
    );

    profile = { ...profile, [kind]: url };
    await saveOfflineData();

    notify(
      kind === "avatar"
        ? tr("Profile photo updated.", "प्रोफाइल फोटो परिवर्तन भयो।")
        : tr("Cover photo updated.", "कभर फोटो परिवर्तन भयो।")
    );

    render();
  }

  /* SAVE FORMS */

  async function handleSubmit(event) {
    const form = event.target;

    if (form.matches("[data-profile-form]")) {
      event.preventDefault();

      const data = new FormData(form);

      const firstName = String(data.get("firstName") || "").trim();
      const lastName = String(data.get("lastName") || "").trim();

      if (!firstName) {
        return notify(
          tr("First name is required.", "पहिलो नाम आवश्यक छ।"),
          "error"
        );
      }

      if ([firstName, lastName].filter(Boolean).join(" ").length > 60) {
        return notify(
          tr(
            "Your full name must be 60 characters or fewer.",
            "पूरा नाम ६० अक्षरभित्र हुनुपर्छ।"
          ),
          "error"
        );
      }

      setBusy(true);

      try {
        profile = await service().updateMyProfile({
          firstName,
          lastName,
          name: [firstName, lastName].filter(Boolean).join(" "),
          bio: data.get("bio"),
          location: data.get("location")
        });

        await saveOfflineData();

        notify(tr("Profile saved.", "प्रोफाइल सुरक्षित भयो।"));

        mode = "view";
        render();

        global.dispatchEvent(
          new CustomEvent("saino:profile-updated", {
            detail: { profile }
          })
        );

      } catch (error) {
        notify(
          error.message || tr(
            "Could not save profile.",
            "प्रोफाइल सुरक्षित भएन।"
          ),
          "error"
        );

      } finally {
        setBusy(false);
      }

      return;
    }

    if (form.matches("[data-birthday-form]")) {
      event.preventDefault();

      const data = new FormData(form);

      setBusy(true);

      try {
        birthday = await service().updateMyBirthdaySettings({
          dateOfBirth: data.get("dateOfBirth"),
          birthdayVisibility: data.get("birthdayVisibility"),
          showBirthYear: data.get("showBirthYear") === "on"
        });

        await saveOfflineData();

        notify(
          tr(
            "Birthday settings saved.",
            "जन्मदिन सेटिङ सुरक्षित भयो।"
          )
        );

        mode = "view";
        render();

      } catch (error) {
        notify(
          error.message || tr(
            "Could not save birthday settings.",
            "जन्मदिन सेटिङ सुरक्षित भएन।"
          ),
          "error"
        );

      } finally {
        setBusy(false);
      }

      return;
    }

    if (form.matches("[data-experience-form]")) {
      event.preventDefault();

      const data = new FormData(form);

      const expType =
        form.dataset.expType ||
        (editSection === "study" ? "study" : "work");

      const payload = {
        type: expType,
        organizationName: data.get("organizationName"),
        roleTitle: data.get("roleTitle"),
        description: data.get("description"),
        startDate: data.get("startDate") || null,
        endDate: data.get("endDate") || null,
        isCurrent: data.get("isCurrent") === "on",
        visibility: data.get("visibility")
      };

      setBusy(true);

      try {
        if (editingExpId) {
          await service().updateMyExperience(editingExpId, payload);
        } else {
          await service().addMyExperience(payload);
        }

        experiences = await service().getMyExperiences();
        await saveOfflineData();

        editingExpId = "";

        notify(tr("Details saved.", "विवरण सुरक्षित भयो।"));

        mode = "view";
        render();

      } catch (error) {
        notify(
          error.message || tr(
            "Could not save details.",
            "विवरण सुरक्षित भएन।"
          ),
          "error"
        );

      } finally {
        setBusy(false);
      }
    }
  }

  /* SETTINGS TAB */

  function handleProfileSettingsClick(event) {
    const button = event.target.closest("[data-profile-settings-tab]");

    if (!button) return;

    const overlay = root();

    if (!overlay || overlay.hidden || !overlay.contains(button)) return;

    event.preventDefault();

    const tab = button.dataset.profileSettingsTab;
    const settingsUI = global.SainoSettingsUI;

    if (!settingsUI || typeof settingsUI.open !== "function") {
      notify(
        tr(
          "Settings are not available yet.",
          "सेटिङ्स अहिले उपलब्ध छैन।"
        ),
        "error"
      );
      return;
    }

    settingsUI.open(tab);
  }

  /* BUTTON ACTIONS */

  async function handleClick(event) {
    const sectionBtn = event.target.closest("[data-profile-edit-section]");

    if (sectionBtn) {
      editSection = sectionBtn.dataset.profileEditSection || "all";
      editingExpId = "";
      render();
      return;
    }

    const actionButton = event.target.closest("[data-profile-action]");

    if (!actionButton) return;

    const action = actionButton.dataset.profileAction;

    if (action === "close") {
      close();
      return;
    }

    if (action === "enter-edit") {
      mode = "edit";
      editSection = "all";
      editingExpId = "";
      render();
      return;
    }

    if (action === "back-to-view") {
      mode = "view";
      editingExpId = "";
      render();
      return;
    }

    if (action === "cancel-edit") {
      editingExpId = "";
      render();
      return;
    }

    if (action === "edit-experience") {
      editingExpId = actionButton.dataset.id || "";

      const targetItem = experiences.find(
        item => item.id === editingExpId
      );

      if (targetItem && mode !== "edit") {
        mode = "edit";
        editSection = targetItem.type;
      }

      render();
      return;
    }

    if (action === "delete-experience") {
      const id = actionButton.dataset.id || "";

      const confirmed = await global.SainoDialog.confirm(
        tr("Delete this detail?", "यो विवरण हटाउने हो?"),
        {
          danger: true,
          confirmText: tr("Delete", "हटाउनुहोस्"),
          cancelText: tr("Cancel", "रद्द गर्नुहोस्")
        }
      );

      if (!confirmed) return;

      actionButton.disabled = true;

      try {
        await service().deleteMyExperience(id);

        experiences = experiences.filter(item => item.id !== id);
        await saveOfflineData();

        notify(tr("Detail deleted.", "विवरण हटाइयो।"));

        render();

      } catch (error) {
        notify(
          error.message || tr(
            "Could not delete detail.",
            "विवरण हटाउन सकिएन।"
          ),
          "error"
        );

        actionButton.disabled = false;
      }
    }
  }

  /* FILE AND DATE CHANGE HANDLER */

  async function handleChange(event) {
    const fileInput = event.target.closest("[data-profile-file]");

    if (fileInput?.files?.[0]) {
      const kind = fileInput.dataset.profileFile;

      try {
        fileInput.disabled = true;
        await uploadImage(fileInput.files[0], kind);

      } catch (error) {
        notify(
          error.message || tr(
            "Image upload failed.",
            "फोटो अपलोड भएन।"
          ),
          "error"
        );

      } finally {
        fileInput.disabled = false;
        fileInput.value = "";
      }

      return;
    }

    if (event.target.matches('[name="isCurrent"]')) {
      const form = event.target.closest("form");
      const end = form?.querySelector('[name="endDate"]');

      if (end) {
        end.disabled = event.target.checked;

        if (event.target.checked) end.value = "";
      }
    }
  }

  /* OVERLAY AND KEYBOARD */

  function handleDocumentClick(event) {
    const overlay = root();

    if (overlay && event.target === overlay) {
      close();
    }
  }

  function handleKeydown(event) {
    if (event.key === "Escape" && root() && !root().hidden) {
      if (mode === "edit") {
        mode = "view";
        editingExpId = "";
        render();
      } else {
        close();
      }
    }
  }

  /* EVENT CONNECTIONS */

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("click", handleProfileSettingsClick);

  document.addEventListener("click", event => {
    const overlay = root();

    if (overlay && !overlay.hidden && overlay.contains(event.target)) {
      handleClick(event);
    }
  });

  document.addEventListener("submit", handleSubmit);
  document.addEventListener("change", handleChange);
  document.addEventListener("keydown", handleKeydown);

  global.addEventListener("ksk:auth-change", event => {
    const nextUserId =
      event.detail?.user?.id ||
      event.detail?.userId ||
      "";

    profile = null;

    birthday = {
      dateOfBirth: "",
      birthdayVisibility: "only_me",
      showBirthYear: false
    };

    experiences = [];

    if (nextUserId && root() && !root().hidden) {
      renderLoading();

      loadData().then(render).catch(error => {
        const node = content();

        if (node) {
          node.innerHTML = `
            <div class="saino-profile-error">
              ${esc(error.message || tr(
                "Could not load profile.",
                "प्रोफाइल लोड गर्न सकिएन।"
              ))}
            </div>`;
        }
      });
    }
  });

  /* PUBLIC API */

  global.SainoProfileUI = Object.freeze({
    open,
    close,

    refresh: async () => {
      await loadData();
      render();
    }
  });

})(window);
