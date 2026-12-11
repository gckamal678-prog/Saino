/* Saino Profile View — Profile overlay and HTML presentation only. */
(function (global) {
  "use strict";

  if (global.SainoProfileView) return;

  const root = () => document.getElementById("saino-profile-overlay");

  function ensureOverlay(tr) {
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

  function content() {
    return root()?.querySelector("[data-profile-content]");
  }

  function headerActions() {
    return root()?.querySelector("[data-profile-header-actions]");
  }

  function renderLoading(tr) {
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

  function renderHeaderActions(mode, tr) {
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

  function renderExperienceSummaryItems(type, ctx) {
    const { experiences, formatMonthYear, tr, esc } = ctx;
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

  function renderProfileView(node, ctx) {
    const {
      profile,
      birthday,
      auth,
      displayName,
      initials,
      imageMarkup,
      formatBirthdayDisplay,
      visibilityLabel,
      tr,
      esc
    } = ctx;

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
            ${renderExperienceSummaryItems("work", ctx)}
          </div>
        </div>

        <div class="saino-profile-detail-card">
          <div class="saino-profile-detail-label">${tr("Study", "अध्ययन")}</div>
          <div class="saino-profile-detail-value">
            ${renderExperienceSummaryItems("study", ctx)}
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

  function renderProfileEditForm(ctx) {
    const {
      profile,
      profileNames,
      displayName,
      initials,
      imageMarkup,
      busy,
      tr,
      esc
    } = ctx;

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

  function renderBirthdayEditForm(ctx) {
    const { birthday, busy, tr, esc } = ctx;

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

  function renderExperienceForm(type, item, ctx) {
    const { editingExpId, busy, tr, esc } = ctx;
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

  function renderExperienceSection(type, ctx) {
    const {
      experiences,
      editingExpId,
      formatMonthYear,
      visibilityLabel,
      tr,
      esc
    } = ctx;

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

        ${renderExperienceForm(type, editing, ctx)}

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

  function renderEditMode(node, ctx) {
    const { editSection, tr, esc } = ctx;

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
        ${showProfile ? renderProfileEditForm(ctx) : ""}
        ${showBirthday ? renderBirthdayEditForm(ctx) : ""}
        ${showWork ? renderExperienceSection("work", ctx) : ""}
        ${showStudy ? renderExperienceSection("study", ctx) : ""}
      </div>
    `;
  }

  function render(ctx) {
    const overlay = root();

    if (!overlay || overlay.hidden || !ctx.profile) return;

    const titleEl = overlay.querySelector("#saino-profile-title");

    if (titleEl) {
      titleEl.textContent = ctx.mode === "edit"
        ? ctx.tr("Edit profile", "प्रोफाइल सम्पादन")
        : ctx.tr("Your profile", "तपाईंको प्रोफाइल");
    }

    renderHeaderActions(ctx.mode, ctx.tr);

    const node = content();
    if (!node) return;

    if (ctx.mode === "edit") {
      renderEditMode(node, ctx);
    } else {
      renderProfileView(node, ctx);
    }
  }

  global.SainoProfileView = Object.freeze({
    ensureOverlay,
    renderLoading,
    render
  });

})(window);
