
/* =========================================================
   SAINO — NEPALI PROFILE VIEW
   Profile presentation only.
   Data, uploads and events remain in profile-ui.js.
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoProfileView) return;

  let overlay = null;

  const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);

  const safeText = (value, fallback = "") => {
    const text = String(value ?? "").trim();
    return text || fallback;
  };

  const button = (label, action, extra = "") => `
    <button type="button"
      class="saino-profile-secondary ${extra}"
      data-profile-action="${action}">
      ${label}
    </button>`;

  const field = (label, name, value = "", type = "text", extra = "") => `
    <label>
      ${label}
      <input type="${type}" name="${name}"
        value="${escapeHTML(value)}" ${extra}>
    </label>`;

  const textarea = (label, name, value = "", max = 240) => `
    <label>
      ${label}
      <textarea name="${name}" maxlength="${max}"
        rows="3">${escapeHTML(value)}</textarea>
    </label>`;

  function ensureOverlay(tr) {
    if (overlay && document.body.contains(overlay)) {
      return overlay;
    }

    overlay = document.createElement("section");
    overlay.id = "saino-profile-overlay";
    overlay.className = "saino-profile-overlay";
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute(
      "aria-label",
      tr("My Profile", "मेरो प्रोफाइल")
    );

    overlay.innerHTML = `
      <div class="saino-profile-dialog">

        <header class="saino-profile-header">
          <div>
            <span class="saino-profile-eyebrow">
              SAINO · नेपाली मन, नेपाली संग
            </span>
            <h2>${tr("My Profile", "मेरो प्रोफाइल")}</h2>
          </div>

          <div class="saino-profile-header-actions">

            <button type="button"
              class="saino-profile-edit-trigger"
              data-profile-action="enter-edit"
              aria-label="${tr("Edit profile", "प्रोफाइल सम्पादन")}">
              ✎
            </button>

            <button type="button"
              class="saino-profile-close"
              data-profile-action="close"
              aria-label="${tr("Close", "बन्द गर्नुहोस्")}">
              ×
            </button>

          </div>
        </header>

        <nav class="saino-profile-tabs"
          aria-label="${tr("Profile sections", "प्रोफाइल खण्डहरू")}"
          hidden>

          <button type="button"
            class="active"
            data-profile-edit-section="all">
            ${tr("About", "मेरो बारेमा")}
          </button>

          <button type="button"
            data-profile-edit-section="work">
            ${tr("Work", "काम")}
          </button>

          <button type="button"
            data-profile-edit-section="study">
            ${tr("Study", "अध्ययन")}
          </button>

        </nav>

        <main class="saino-profile-content"
          data-profile-content>
          <div class="saino-profile-loading">
            ${tr("Loading profile…", "प्रोफाइल खुल्दैछ…")}
          </div>
        </main>

      </div>
    `;

    document.body.appendChild(overlay);
    return overlay;
  }

  function renderLoading(tr) {
    const node = overlay?.querySelector("[data-profile-content]");
    if (!node) return;

    node.innerHTML = `
      <div class="saino-profile-loading" role="status">
        <span aria-hidden="true">◌</span>
        ${tr("Loading profile…", "प्रोफाइल खुल्दैछ…")}
      </div>
    `;
  }

  function imageUpload(kind, label) {
    const uploadClass = kind === "cover"
      ? "saino-profile-cover-upload"
      : "saino-profile-avatar-upload";

    return `
      <label class="${uploadClass}"
        aria-label="${escapeHTML(label)}"
        title="${escapeHTML(label)}">

        <input type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          data-profile-file="${kind}"
          aria-label="${escapeHTML(label)}">

      </label>
    `;
  }

  function renderExperienceItem(item, ctx) {
    const title = safeText(
      item.roleTitle,
      ctx.tr("Position not added", "पद थपिएको छैन")
    );

    const organization = safeText(
      item.organizationName,
      ctx.tr("Organization not added", "संस्था थपिएको छैन")
    );

    const dates = [
      ctx.formatMonthYear(item.startDate),
      item.isCurrent
        ? ctx.tr("Present", "हालसम्म")
        : ctx.formatMonthYear(item.endDate)
    ].filter(Boolean).join(" – ");

    return `
      <article class="saino-experience-card">

        <div class="saino-experience-icon" aria-hidden="true">
          ${item.type === "study" ? "✧" : "◇"}
        </div>

        <div class="saino-experience-copy">
          <h4>${escapeHTML(title)}</h4>
          <p>${escapeHTML(organization)}</p>

          ${dates
            ? `<small>${escapeHTML(dates)}</small>`
            : ""}

          ${item.description ? `
            <p class="saino-experience-description">
              ${escapeHTML(item.description)}
            </p>
          ` : ""}
        </div>

        <div class="saino-experience-actions">

          <button type="button"
            data-profile-action="edit-experience"
            data-id="${escapeHTML(item.id)}">
            ${ctx.tr("Edit", "सम्पादन")}
          </button>

          <button type="button"
            class="danger"
            data-profile-action="delete-experience"
            data-id="${escapeHTML(item.id)}">
            ${ctx.tr("Delete", "हटाउनुहोस्")}
          </button>

        </div>
      </article>
    `;
  }

  function renderExperienceForm(ctx, type, item = null) {
    const study = type === "study";

    const organizationLabel = study
      ? ctx.tr("School / College", "विद्यालय / कलेज")
      : ctx.tr("Company / Organization", "कम्पनी / संस्था");

    const roleLabel = study
      ? ctx.tr("Level / Subject", "तह / विषय")
      : ctx.tr("Position", "पद");

    return `
      <section class="saino-profile-edit-card">

        <div class="saino-profile-section-intro">
          <h3>${study
            ? ctx.tr("Study details", "अध्ययन विवरण")
            : ctx.tr("Work details", "कामको विवरण")}</h3>
        </div>

        <form class="saino-profile-form saino-experience-form"
          data-experience-form
          data-exp-type="${type}">

          <h4>${ctx.tr("Details", "विवरण")}</h4>

          ${field(
            organizationLabel,
            "organizationName",
            item?.organizationName || "",
            "text",
            "maxlength=\"120\" required"
          )}

          ${field(
            roleLabel,
            "roleTitle",
            item?.roleTitle || "",
            "text",
            "maxlength=\"120\" required"
          )}

          ${textarea(
            ctx.tr("Description", "थप विवरण"),
            "description",
            item?.description || "",
            500
          )}

          <div class="saino-profile-field-grid">

            ${field(
              ctx.tr("Start date", "सुरु मिति"),
              "startDate",
              item?.startDate || "",
              "date"
            )}

            ${field(
              ctx.tr("End date", "अन्त्य मिति"),
              "endDate",
              item?.endDate || "",
              "date",
              item?.isCurrent ? "disabled" : ""
            )}

          </div>

          <label class="saino-profile-check">
            <input type="checkbox" name="isCurrent"
              ${item?.isCurrent ? "checked" : ""}>
            ${ctx.tr("Currently here", "अहिले पनि यहीँ")}
          </label>

          <label>
            ${ctx.tr("Who can see this?", "कसले हेर्न सक्छ?")}

            <select name="visibility">

              <option value="only_me"
                ${!item || item.visibility === "only_me" ? "selected" : ""}>
                ${ctx.tr("Only me", "मात्र म")}
              </option>

              <option value="friends"
                ${item?.visibility === "friends" ? "selected" : ""}>
                ${ctx.tr("Friends", "साथीहरू")}
              </option>

              <option value="public"
                ${item?.visibility === "public" ? "selected" : ""}>
                ${ctx.tr("Everyone", "सबैले")}
              </option>

            </select>
          </label>

          <div class="saino-profile-actions">

            <button type="submit" class="saino-profile-primary">
              ${ctx.tr("Save", "सुरक्षित गर्नुहोस्")}
            </button>

            ${button(
              ctx.tr("Cancel", "रद्द गर्नुहोस्"),
              "cancel-edit"
            )}

          </div>

        </form>
      </section>
    `;
  }

  function renderBirthday(ctx) {
    const birthday = ctx.birthday || {};

    return `
      <section class="saino-profile-edit-card">

        <div class="saino-profile-section-intro">
          <h3>${ctx.tr("Birthday", "जन्मदिन")}</h3>
        </div>

        <form class="saino-profile-form" data-birthday-form>

          ${field(
            ctx.tr("Date of birth", "जन्ममिति"),
            "dateOfBirth",
            birthday.dateOfBirth || "",
            "date",
            "required"
          )}

          <label>
            ${ctx.tr("Birthday visibility", "जन्मदिन गोपनीयता")}

            <select name="birthdayVisibility">

              <option value="only_me"
                ${birthday.birthdayVisibility === "only_me" ? "selected" : ""}>
                ${ctx.tr("Only me", "मात्र म")}
              </option>

              <option value="friends"
                ${birthday.birthdayVisibility === "friends" ? "selected" : ""}>
                ${ctx.tr("Friends", "साथीहरू")}
              </option>

              <option value="public"
                ${birthday.birthdayVisibility === "public" ? "selected" : ""}>
                ${ctx.tr("Everyone", "सबैले")}
              </option>

            </select>
          </label>

          <label class="saino-profile-check">
            <input type="checkbox" name="showBirthYear"
              ${birthday.showBirthYear ? "checked" : ""}>
            ${ctx.tr("Show birth year", "जन्म वर्ष देखाउने")}
          </label>

          <div class="saino-profile-actions">
            <button type="submit" class="saino-profile-primary">
              ${ctx.tr("Save", "सुरक्षित गर्नुहोस्")}
            </button>
          </div>

        </form>
      </section>
    `;
  }

  function renderProfileEdit(ctx) {
    const profile = ctx.profile || {};
    const names = ctx.profileNames();

    if (ctx.editSection === "work" || ctx.editSection === "study") {
      const type = ctx.editSection;

      const item = ctx.experiences.find(exp =>
        String(exp.id) === String(ctx.editingExpId)
      );

      return `
        <div class="saino-profile-edit-stack">

          ${renderExperienceForm(ctx, type, item || null)}

          ${!item ? renderExperienceList(ctx, type) : ""}

        </div>
      `;
    }

    return `
      <div class="saino-profile-edit-stack">

        <section class="saino-profile-edit-card">

          <div class="saino-profile-section-intro">
            <h3>${ctx.tr("Edit profile", "प्रोफाइल सम्पादन")}</h3>
          </div>

          <form class="saino-profile-form" data-profile-form>

            <div class="saino-profile-field-grid">

              ${field(
                ctx.tr("First name", "पहिलो नाम"),
                "firstName",
                names.firstName,
                "text",
                "maxlength=\"60\" required"
              )}

              ${field(
                ctx.tr("Last name", "थर"),
                "lastName",
                names.lastName,
                "text",
                "maxlength=\"60\""
              )}

            </div>

            ${textarea(
              ctx.tr("About you", "आफ्नो परिचय"),
              "bio",
              profile.bio || "",
              240
            )}

            ${field(
              ctx.tr("Location", "ठेगाना"),
              "location",
              profile.location || "",
              "text",
              "maxlength=\"100\""
            )}

            <div class="saino-profile-actions">

              <button type="submit" class="saino-profile-primary">
                ${ctx.tr("Save changes", "परिवर्तन सुरक्षित गर्नुहोस्")}
              </button>

              ${button(
                ctx.tr("Cancel", "रद्द गर्नुहोस्"),
                "back-to-view"
              )}

            </div>

          </form>
        </section>

        ${renderBirthday(ctx)}

      </div>
    `;
  }

  function renderExperienceList(ctx, type) {
    const items = (ctx.experiences || []).filter(item =>
      item.type === type
    );

    return `
      <section class="saino-profile-edit-card">

        <div class="saino-profile-section-intro">
          <h3>${type === "study"
            ? ctx.tr("Study history", "अध्ययन विवरण")
            : ctx.tr("Work history", "कामको विवरण")}</h3>
        </div>

        <div class="saino-experience-list">

          ${items.length
            ? items.map(item => renderExperienceItem(item, ctx)).join("")
            : `<div class="saino-profile-empty">
                ${ctx.tr("No details added yet.", "अहिलेसम्म विवरण थपिएको छैन।")}
              </div>`}

        </div>

      </section>
    `;
  }

  function renderProfileView(ctx) {
    const profile = ctx.profile || {};
    const displayName = ctx.displayName();
    const experiences = ctx.experiences || [];

    const work = experiences.filter(item => item.type === "work");
    const study = experiences.filter(item => item.type === "study");

    const email = ctx.auth()?.getUser?.()?.email || "";

    return `
      <section class="saino-profile-hero">

        <div class="saino-profile-cover">

          ${profile.cover
            ? `<img src="${escapeHTML(profile.cover)}" alt="" loading="lazy">`
            : `<div class="saino-profile-cover-landscape" aria-hidden="true"></div>`}

          ${imageUpload(
            "cover",
            ctx.tr("Change cover", "कभर परिवर्तन")
          )}

        </div>

        <div class="saino-profile-avatar-wrap">

          ${imageUpload(
            "avatar",
            ctx.tr("Change photo", "फोटो परिवर्तन")
          )}

          ${ctx.imageMarkup(
            profile.avatar,
            "saino-profile-avatar",
            ctx.initials(displayName)
          )}

        </div>

      </section>

      <section class="saino-profile-identity">

        <h3>${escapeHTML(displayName)}</h3>

        ${email ? `
          <p class="saino-profile-email">
            ${escapeHTML(email)}
          </p>
        ` : ""}

        ${profile.bio ? `
          <p>${escapeHTML(profile.bio)}</p>
        ` : ""}

        ${profile.location ? `
          <p>${escapeHTML(profile.location)}</p>
        ` : ""}

      </section>

      <section class="saino-profile-details-list">

        <article class="saino-profile-detail-card">

          <span class="saino-profile-detail-label">
            ${ctx.tr("Birthday", "जन्मदिन")}
          </span>

          <div class="saino-profile-detail-value">
            <p>${escapeHTML(ctx.formatBirthdayDisplay())}</p>
          </div>

        </article>

        <article class="saino-profile-detail-card">

          <span class="saino-profile-detail-label">
            ${ctx.tr("Location", "ठेगाना")}
          </span>

          <div class="saino-profile-detail-value">
            <p>${escapeHTML(safeText(
              profile.location,
              ctx.tr("Not added yet", "थपिएको छैन")
            ))}</p>
          </div>

        </article>

        ${renderExperienceSection(ctx, work, "work")}
        ${renderExperienceSection(ctx, study, "study")}

      </section>

      ${renderProfileSettings(ctx)}
    `;
  }

  function renderProfileSettings(ctx) {
    const items = [
      ["account", ctx.tr("Account", "खाता")],
      ["general", ctx.tr("General", "सामान्य")],
      ["notifications", ctx.tr("Notifications", "सूचनाहरू")],
      ["chat", ctx.tr("Chat", "च्याट")],
      ["privacy", ctx.tr("Privacy", "गोपनीयता")],
      ["security", ctx.tr("Security", "सुरक्षा")],
      ["about", ctx.tr("About", "बारेमा")]
    ];

    return `
      <section class="saino-profile-settings-section">
        <span class="saino-profile-detail-label">
          ${ctx.tr("Settings", "सेटिङ")}
        </span>

        <nav
          class="saino-profile-settings-list"
          aria-label="${ctx.tr("Settings sections", "सेटिङका भागहरू")}"
        >
          ${items.map(([tab, label]) => `
            <button
              type="button"
              class="saino-profile-settings-item"
              data-profile-settings-tab="${tab}"
            >
              <span>${label}</span>
              <span class="saino-profile-settings-chevron" aria-hidden="true">›</span>
            </button>
          `).join("")}
        </nav>
      </section>
    `;
  }

  function renderExperienceSection(ctx, items, type) {
    const title = type === "work"
      ? ctx.tr("Work", "काम")
      : ctx.tr("Study", "अध्ययन");

    return `
      <article class="saino-profile-detail-card">

        <span class="saino-profile-detail-label">
          ${title}
        </span>

        <div class="saino-profile-detail-entries">

          ${items.length
            ? items.map(item => `
                <div class="saino-profile-entry-item">

                  <div class="saino-profile-entry-title">
                    ${escapeHTML(item.roleTitle || "")}
                  </div>

                  <div class="saino-profile-entry-sub">
                    ${escapeHTML(item.organizationName || "")}
                  </div>

                  ${item.description ? `
                    <div class="saino-profile-entry-desc">
                      ${escapeHTML(item.description)}
                    </div>
                  ` : ""}

                </div>
              `).join("")
            : `<p class="saino-profile-muted-value">
                ${ctx.tr("Not added yet", "अहिलेसम्म विवरण थपिएको छैन।")}
              </p>`}

        </div>
      </article>
    `;
  }

  function render(ctx) {
    const root = ensureOverlay(ctx.tr);
    const content = root.querySelector("[data-profile-content]");

    if (!content) return;

    /* Show section tabs only while editing.
       Keep About / Work / Study editing available. */
    const tabsNav = root.querySelector(".saino-profile-tabs");

    if (tabsNav) {
      tabsNav.hidden = ctx.mode !== "edit";
    }

    const tabs = root.querySelectorAll(
      "[data-profile-edit-section]"
    );

    tabs.forEach(tab => {
      tab.classList.toggle(
        "active",
        tab.dataset.profileEditSection === ctx.editSection
      );
    });

    const editTrigger = root.querySelector(
      '[data-profile-action="enter-edit"], [data-profile-action="back-to-view"]'
    );

    if (editTrigger) {
      editTrigger.dataset.profileAction =
        ctx.mode === "edit" ? "back-to-view" : "enter-edit";

      editTrigger.setAttribute(
        "aria-label",
        ctx.mode === "edit"
          ? ctx.tr("Back to profile", "प्रोफाइलमा फर्कनुहोस्")
          : ctx.tr("Edit profile", "प्रोफाइल सम्पादन")
      );

      editTrigger.textContent =
        ctx.mode === "edit" ? "←" : "✎";
    }

    content.innerHTML = ctx.mode === "edit"
      ? renderProfileEdit(ctx)
      : renderProfileView(ctx);
  }

  global.SainoProfileView = Object.freeze({
    ensureOverlay,
    renderLoading,
    render
  });

})(window);
