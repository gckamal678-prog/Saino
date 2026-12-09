/* Saino Profile UI — View Mode profile details + separate Edit Mode flow. */
(function (global) {
  "use strict";

  if (global.SainoProfileUI) return;

  const BUCKET = "profile-media";
  const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  const root = () => document.getElementById("saino-profile-overlay");
  const service = () => global.KSKSupabaseProfile;
  const auth = () => global.KSKSupabaseAuth;
  const english = () => global.KSKLanguage?.getLanguage?.() === "en";
  const tr = (en, ne) => english() ? en : ne;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);

  let profile = null;
  let birthday = { dateOfBirth: "", birthdayVisibility: "only_me", showBirthYear: false };
  let experiences = [];
  let mode = "view";
  let editSection = "all";
  let editingExpId = "";
  let busy = false;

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

  function ensureOverlay() {
    if (root()) return root();

    const overlay = document.createElement("div");

    overlay.id = "saino-profile-overlay";
    overlay.className = "saino-profile-overlay";
    overlay.hidden = true;

    overlay.innerHTML = `
      <section
        class="saino-profile-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="saino-profile-title"
      >
        <header class="saino-profile-header">
          <div>
            <p class="saino-profile-eyebrow">SAINO</p>
            <h2 id="saino-profile-title">
              ${tr("Your profile", "तपाईंको प्रोफाइल")}
            </h2>
          </div>

          <div
            class="saino-profile-header-actions"
            data-profile-header-actions
          ></div>
        </header>

        <div
          class="saino-profile-content"
          data-profile-content
          aria-live="polite"
        ></div>
      </section>
    `;

    document.body.appendChild(overlay);

    return overlay;
  }

  async function loadData() {
    const api = service();

    if (!api) {
      throw new Error(
        tr("Profile service is unavailable.", "प्रोफाइल सेवा उपलब्ध छैन।")
      );
    }

    const [p, b, e] = await Promise.all([
      api.getMyProfile(),

      api.getMyBirthdaySettings().catch(error => {
        console.warn("Birthday settings could not be loaded", error);
        return null;
      }),

      api.getMyExperiences()
    ]);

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
  }

  function open() {
    const overlay = ensureOverlay();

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
        content().innerHTML = `
          <div class="saino-profile-error">
            ${esc(error.message || tr(
              "Could not load profile.",
              "प्रोफाइल लोड गर्न सकिएन।"
            ))}
          </div>`;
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

  function content() {
    return root()?.querySelector("[data-profile-content]");
  }

  function headerActions() {
    return root()?.querySelector("[data-profile-header-actions]");
  }

  function setBusy(value) {
    busy = Boolean(value);

    content()
      ?.querySelectorAll('button[type="submit"]')
      .forEach(button => {
        button.disabled = busy;
      });
  }

  function renderLoading() {
    const actions = headerActions();

    if (actions) actions.innerHTML = "";

    const node = content();

    if (node) {
      node.innerHTML = `
        <div class="saino-profile-loading">
          ${tr("Loading profile…", "प्रोफाइल लोड हुँदैछ…")}
        </div>`;
    }
  }

  function renderHeaderActions() {
    const actions = headerActions();

    if (!actions) return;

    if (mode === "edit") {
      actions.innerHTML = `
        <button
          type="button"
          class="saino-profile-secondary saino-profile-action-compact"
          data-profile-action="back-to-view"
        >
          ${tr("Back to profile", "प्रोफाइलमा फर्कनुहोस्")}
        </button>
      `;

      return;
    }

    actions.innerHTML = `
      <button
        type="button"
        class="saino-profile-primary saino-profile-action-compact"
        data-profile-action="enter-edit"
      >
        ${tr("Edit profile", "प्रोफाइल सम्पादन")}
      </button>
    `;
  }

  function render() {
    const overlay = root();

    if (!overlay || overlay.hidden || !profile) return;

    const titleEl = overlay.querySelector("#saino-profile-title");

    if (titleEl) {
      titleEl.textContent = mode === "edit"
        ? tr("Edit profile", "प्रोफाइल सम्पादन")
        : tr("Your profile", "तपाईंको प्रोफाइल");
    }

    renderHeaderActions();

    const node = content();

    if (!node) return;

    if (mode === "edit") {
      renderEditMode(node);
    } else {
      renderProfileView(node);
    }
  }

  function renderExperienceSummaryItems(type) {
    const list = experiences.filter(item => item.type === type);

    if (!list.length) {
      return `
        <p class="saino-profile-muted-value">
          ${esc(tr("Not added yet", "अहिलेसम्म थपिएको छैन"))}
        </p>`;
    }

    return `
      <div class="saino-profile-detail-entries">
        ${list.map(item => {
          const startLabel = formatMonthYear(item.startDate);

          const endLabel = item.isCurrent
            ? tr("Present", "हाल")
            : formatMonthYear(item.endDate);

          const period = [startLabel, endLabel]
            .filter(Boolean)
            .join(" – ");

          return `
            <div class="saino-profile-entry-item">
              <div class="saino-profile-entry-title">
                ${esc(item.roleTitle)}
              </div>

              <div class="saino-profile-entry-sub">
                ${esc(item.organizationName)}
                ${period ? ` · ${esc(period)}` : ""}
              </div>

              ${item.description
                ? `<p class="saino-profile-entry-desc">${esc(item.description)}</p>`
                : ""
              }
            </div>
          `;
        }).join("")}
      </div>
    `;
  }

  /* MAIN PROFILE — VIEW MODE */

  function renderProfileView(node) {
    const name = displayName();
    const email = auth()?.getUser?.()?.email || "";
    const bioText = String(profile.bio || "").trim();
    const locationText = String(profile.location || "").trim();
    const bdayText = formatBirthdayDisplay();

    node.innerHTML = `
      <div class="saino-profile-hero">
        ${imageMarkup(profile.cover, "saino-profile-cover", "")}
        <div class="saino-profile-avatar-wrap">
          ${imageMarkup(profile.avatar, "saino-profile-avatar", initials(name))}
        </div>
      </div>

      <div class="saino-profile-identity">
        <h3>${esc(name)}</h3>
        ${email ? `<p class="saino-profile-email">${esc(email)}</p>` : ""}
      </div>

      <div class="saino-profile-details-list"
        aria-label="${esc(tr("Profile details", "प्रोफाइल विवरण"))}">

        <div class="saino-profile-detail-card">
          <div class="saino-profile-detail-label">${tr("About", "आफ्नो परिचय")}</div>
          <div class="saino-profile-detail-value">
            ${bioText
              ? `<p>${esc(bioText)}</p>`
              : `<p class="saino-profile-muted-value">${esc(tr("Not added yet", "अहिलेसम्म थपिएको छैन"))}</p>`}
          </div>
        </div>

        <div class="saino-profile-detail-card">
          <div class="saino-profile-detail-label">${tr("Location", "ठेगाना")}</div>
          <div class="saino-profile-detail-value">
            ${locationText
              ? `<p>${esc(locationText)}</p>`
              : `<p class="saino-profile-muted-value">${esc(tr("Not added yet", "अहिलेसम्म थपिएको छैन"))}</p>`}
          </div>
        </div>

        <div class="saino-profile-detail-card">
          <div class="saino-profile-detail-label">
            ${tr("Birthday", "जन्मदिन")}
            <span class="saino-profile-privacy-tag">
              ${esc(visibilityLabel(birthday?.birthdayVisibility))}
            </span>
          </div>
          <div class="saino-profile-detail-value">
            <p>${esc(bdayText)}</p>
          </div>
        </div>

        <div class="saino-profile-detail-card">
          <div class="saino-profile-detail-label">${tr("Work", "काम")}</div>
          <div class="saino-profile-detail-value">
            ${renderExperienceSummaryItems("work")}
          </div>
        </div>

        <div class="saino-profile-detail-card">
          <div class="saino-profile-detail-label">${tr("Study", "अध्ययन")}</div>
          <div class="saino-profile-detail-value">
            ${renderExperienceSummaryItems("study")}
          </div>
        </div>
      </div>

      <section class="saino-profile-settings-list"
        aria-label="${esc(tr("Settings", "सेटिङ्स"))}">
        ${[
          ["account", "Account", "खाता"],
          ["general", "General", "सामान्य"],
          ["notifications", "Notifications", "सूचनाहरू"],
          ["chat", "Chat", "च्याट"],
          ["privacy", "Privacy", "गोपनीयता"],
          ["security", "Security", "सुरक्षा"],
          ["about", "About", "बारेमा"]
        ].map(([key, en, ne]) => `
          <button type="button"
            class="saino-profile-settings-item"
            data-profile-settings-tab="${key}">
            <span>${esc(tr(en, ne))}</span>
            <span class="saino-profile-settings-chevron" aria-hidden="true">›</span>
          </button>
        `).join("")}
      </section>
    `;
  }

  /* BASIC PROFILE EDIT FORM */

  function renderProfileEditForm() {
    const names = profileNames();

    return `
      <form
        class="saino-profile-form saino-profile-edit-card"
        data-profile-form
      >
        <div class="saino-profile-hero">
          ${imageMarkup(profile.cover, "saino-profile-cover", "")}

          <label class="saino-profile-cover-change">
            ${tr("Change cover", "कभर बदल्नुहोस्")}

            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              data-profile-file="cover"
            >
          </label>

          <div class="saino-profile-avatar-wrap">
            ${imageMarkup(
              profile.avatar,
              "saino-profile-avatar",
              initials(displayName())
            )}

            <label
              class="saino-profile-avatar-change"
              title="${tr("Change photo", "फोटो बदल्नुहोस्")}"
            >
              ＋

              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                data-profile-file="avatar"
              >
            </label>
          </div>
        </div>

        <div class="saino-profile-section-intro">
          <h3>${tr("Basic information", "आधारभूत विवरण")}</h3>
          <p>
            ${tr(
              "Update your name, about bio and location.",
              "आफ्नो नाम, परिचय र ठेगाना अद्यावधिक गर्नुहोस्।"
            )}
          </p>
        </div>

        <div class="saino-profile-field-grid">
          <label>
            ${tr("First name", "पहिलो नाम")}

            <input
              name="firstName"
              maxlength="60"
              value="${esc(names.firstName)}"
              required
            >
          </label>

          <label>
            ${tr("Last name", "थर")}

            <input
              name="lastName"
              maxlength="60"
              value="${esc(names.lastName)}"
            >
          </label>
        </div>

        <label>
          ${tr("About", "आफ्नो परिचय")}

          <textarea
            name="bio"
            maxlength="240"
            rows="3"
            placeholder="${tr(
              "A little about you…",
              "आफ्नो बारेमा केही लेख्नुहोस्…"
            )}"
          >${esc(profile.bio)}</textarea>

          <small>
            240 ${tr("characters maximum", "अक्षर अधिकतम")}
          </small>
        </label>

        <label>
          ${tr("Location", "ठेगाना")}

          <input
            name="location"
            maxlength="100"
            value="${esc(profile.location)}"
            placeholder="${tr("City or area", "सहर वा ठाउँ")}"
          >
        </label>

        <div class="saino-profile-actions">
          <button
            class="saino-profile-primary"
            type="submit"
            ${busy ? "disabled" : ""}
          >
            ${tr("Submit profile", "प्रोफाइल बुझाउनुहोस्")}
          </button>
        </div>
      </form>
    `;
  }

  /* BIRTHDAY EDIT FORM */

  function renderBirthdayEditForm() {
    return `
      <form
        class="saino-profile-form saino-profile-edit-card"
        data-birthday-form
      >
        <div class="saino-profile-section-intro">
          <h3>${tr("Birthday & privacy", "जन्मदिन र गोपनीयता")}</h3>

          <p>
            ${tr(
              "Choose who can see your birthday.",
              "तपाईंको जन्मदिन कसले देख्न पाउने भन्ने छान्नुहोस्।"
            )}
          </p>
        </div>

        <label>
          ${tr("Date of birth", "जन्ममिति")}

          <input
            type="date"
            name="dateOfBirth"
            max="${new Date().toISOString().slice(0, 10)}"
            value="${esc(birthday.dateOfBirth)}"
          >
        </label>

        <label>
          ${tr("Who can see your birthday?", "जन्मदिन कसले देख्न पाउने?")}

          <select name="birthdayVisibility">
            <option
              value="only_me"
              ${birthday.birthdayVisibility === "only_me" ? "selected" : ""}
            >
              ${tr("Only me", "मात्र म")}
            </option>

            <option
              value="friends"
              ${birthday.birthdayVisibility === "friends" ? "selected" : ""}
            >
              ${tr("Friends", "साथीहरू")}
            </option>

            <option
              value="public"
              ${birthday.birthdayVisibility === "public" ? "selected" : ""}
            >
              ${tr("Everyone", "सबैले")}
            </option>
          </select>
        </label>

        <label class="saino-profile-check">
          <input
            type="checkbox"
            name="showBirthYear"
            ${birthday.showBirthYear ? "checked" : ""}
          >

          <span>
            ${tr("Show my birth year", "मेरो जन्म वर्ष पनि देखाउनुहोस्")}
          </span>
        </label>

        <div class="saino-profile-actions">
          <button
            class="saino-profile-primary"
            type="submit"
            ${busy ? "disabled" : ""}
          >
            ${tr("Submit birthday", "जन्मदिन बुझाउनुहोस्")}
          </button>
        </div>
      </form>
    `;
  }

  /* WORK / STUDY EDIT FORM */

  function renderExperienceForm(type, item) {
    const current = item || {};
    const isWork = type === "work";
    const isEditingThis = Boolean(
      editingExpId && current.id === editingExpId
    );

    return `
      <form
        class="saino-profile-form saino-experience-form"
        data-experience-form
        data-exp-type="${esc(type)}"
      >
        <h4>
          ${isEditingThis
            ? tr("Edit details", "विवरण सम्पादन")
            : isWork
              ? tr("Add work experience", "कामको अनुभव थप्नुहोस्")
              : tr("Add education", "अध्ययन विवरण थप्नुहोस्")
          }
        </h4>

        <label>
          ${isWork
            ? tr("Company / organization", "कम्पनी / संस्था")
            : tr("School / college", "विद्यालय / कलेज")
          }

          <input
            name="organizationName"
            maxlength="120"
            required
            value="${esc(current.organizationName)}"
          >
        </label>

        <label>
          ${isWork
            ? tr("Job title", "पद")
            : tr("Degree / subject", "तह / विषय")
          }

          <input
            name="roleTitle"
            maxlength="120"
            required
            value="${esc(current.roleTitle)}"
          >
        </label>

        <label>
          ${tr("Description", "विवरण")}

          <textarea
            name="description"
            maxlength="500"
            rows="2"
          >${esc(current.description)}</textarea>
        </label>

        <div class="saino-profile-field-grid">
          <label>
            ${tr("Start date", "सुरु मिति")}

            <input
              type="date"
              name="startDate"
              value="${esc(current.startDate)}"
            >
          </label>

          <label>
            ${tr("End date", "अन्त्य मिति")}

            <input
              type="date"
              name="endDate"
              value="${esc(current.endDate)}"
              ${current.isCurrent ? "disabled" : ""}
            >
          </label>
        </div>

        <label class="saino-profile-check">
          <input
            type="checkbox"
            name="isCurrent"
            ${current.isCurrent ? "checked" : ""}
          >

          <span>
            ${isWork
              ? tr("I currently work here", "म अहिले यहाँ काम गर्छु")
              : tr("I currently study here", "म अहिले यहाँ पढ्छु")
            }
          </span>
        </label>

        <label>
          ${tr("Who can see this?", "यो विवरण कसले देख्न पाउने?")}

          <select name="visibility">
            <option
              value="only_me"
              ${(!current.visibility || current.visibility === "only_me") ? "selected" : ""}
            >
              ${tr("Only me", "मात्र म")}
            </option>

            <option
              value="friends"
              ${current.visibility === "friends" ? "selected" : ""}
            >
              ${tr("Friends", "साथीहरू")}
            </option>

            <option
              value="public"
              ${current.visibility === "public" ? "selected" : ""}
            >
              ${tr("Everyone", "सबैले")}
            </option>
          </select>
        </label>

        <div class="saino-profile-actions">
          <button
            class="saino-profile-primary"
            type="submit"
            ${busy ? "disabled" : ""}
          >
            ${tr("Submit", "बुझाउनुहोस्")}
          </button>

          ${isEditingThis ? `
            <button
              type="button"
              class="saino-profile-secondary"
              data-profile-action="cancel-edit"
            >
              ${tr("Cancel", "रद्द")}
            </button>
          ` : ""}
        </div>
      </form>
    `;
  }

  function renderExperienceSection(type) {
    const list = experiences.filter(item => item.type === type);
    const isWork = type === "work";

    const title = isWork
      ? tr("Work experience", "कामको अनुभव")
      : tr("Education", "शिक्षा");

    const editing = editingExpId
      ? experiences.find(item => item.id === editingExpId && item.type === type)
      : null;

    return `
      <div class="saino-profile-edit-card">
        <div class="saino-profile-section-intro">
          <h3>${title}</h3>

          <p>
            ${isWork
              ? tr(
                  "Add or update places where you work.",
                  "तपाईंले काम गर्ने संस्था थप्नुहोस् वा सच्याउनुहोस्।"
                )
              : tr(
                  "Add or update your school, college or study details.",
                  "विद्यालय, कलेज वा अध्ययन विवरण थप्नुहोस् वा सच्याउनुहोस्।"
                )
            }
          </p>
        </div>

        ${renderExperienceForm(type, editing)}

        <div class="saino-experience-list">
          ${list.length ? list.map(item => `
            <article class="saino-experience-card">
              <div class="saino-experience-icon">
                ${isWork ? "▣" : "▤"}
              </div>

              <div class="saino-experience-copy">
                <h4>${esc(item.roleTitle)}</h4>
                <p>${esc(item.organizationName)}</p>

                <small>
                  ${esc(formatMonthYear(item.startDate))}
                  ${item.startDate ? " – " : ""}

                  ${item.isCurrent
                    ? tr("Present", "हाल")
                    : esc(formatMonthYear(item.endDate))
                  }

                  · ${esc(visibilityLabel(item.visibility))}
                </small>

                ${item.description
                  ? `<p class="saino-experience-description">${esc(item.description)}</p>`
                  : ""
                }
              </div>

              <div class="saino-experience-actions">
                <button
                  type="button"
                  data-profile-action="edit-experience"
                  data-id="${esc(item.id)}"
                >
                  ${tr("Edit", "सम्पादन")}
                </button>

                <button
                  type="button"
                  class="danger"
                  data-profile-action="delete-experience"
                  data-id="${esc(item.id)}"
                >
                  ${tr("Delete", "हटाउनुहोस्")}
                </button>
              </div>
            </article>
          `).join("") : `
            <p class="saino-profile-empty">
              ${tr("No details added yet.", "अहिलेसम्म कुनै विवरण थपिएको छैन।")}
            </p>
          `}
        </div>
      </div>
    `;
  }

  /* EDIT MODE — SECTION TABS APPEAR ONLY HERE */

  function renderEditMode(node) {
    const sections = [
      { id: "all", label: tr("All details", "सबै विवरण") },
      { id: "profile", label: tr("Name & About", "नाम र परिचय") },
      { id: "birthday", label: tr("Birthday", "जन्मदिन") },
      { id: "work", label: tr("Work", "काम") },
      { id: "study", label: tr("Study", "अध्ययन") }
    ];

    const showProfile =
      editSection === "all" || editSection === "profile";

    const showBirthday =
      editSection === "all" || editSection === "birthday";

    const showWork =
      editSection === "all" || editSection === "work";

    const showStudy =
      editSection === "all" || editSection === "study";

    node.innerHTML = `
      <nav
        class="saino-profile-tabs saino-profile-edit-tabs"
        aria-label="${esc(tr("Edit sections", "सम्पादन खण्डहरू"))}"
      >
        ${sections.map(sec => `
          <button
            type="button"
            data-profile-edit-section="${sec.id}"
            class="${editSection === sec.id ? "active" : ""}"
            aria-current="${editSection === sec.id ? "page" : "false"}"
          >
            ${sec.label}
          </button>
        `).join("")}
      </nav>

      <div class="saino-profile-edit-stack">
        ${showProfile ? renderProfileEditForm() : ""}
        ${showBirthday ? renderBirthdayEditForm() : ""}
        ${showWork ? renderExperienceSection("work") : ""}
        ${showStudy ? renderExperienceSection("study") : ""}
      </div>
    `;
  }

  /* PHOTO UPLOAD */

  async function uploadImage(file, kind) {
    const user = auth()?.getUser?.();
    const client = auth()?.getClient?.();

    if (!user?.id || !client) {
      throw new Error(
        tr("Please sign in again.", "कृपया फेरि लगइन गर्नुहोस्।")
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
        tr("Could not create image URL.", "फोटोको URL बनाउन सकिएन।")
      );
    }

    const url = `${publicData.publicUrl}?v=${Date.now()}`;

    await service().updateMyProfile(
      kind === "avatar"
        ? { avatar: url }
        : { cover: url }
    );

    profile = { ...profile, [kind]: url };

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

        notify(
          tr("Birthday settings saved.", "जन्मदिन सेटिङ सुरक्षित भयो।")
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

  /* SETTINGS TAB CLICK */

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
        tr("Settings are not available yet.", "सेटिङ्स अहिले उपलब्ध छैन।"),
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

  function handleDocumentClick(event) {
    const overlay = root();

    if (overlay && event.target === overlay) close();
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

  global.SainoProfileUI = Object.freeze({
    open,
    close,

    refresh: async () => {
      await loadData();
      render();
    }
  });

})(window);
