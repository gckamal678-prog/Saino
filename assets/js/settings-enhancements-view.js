(function (global) {
  "use strict";

  if (global.SainoSettingsEnhancementsView) return;

  function accountMarkup(tr) {
    return `
      <section class="saino-settings-section"
        id="saino-account-email-section">
        <h3>${tr("Change email address", "इमेल ठेगाना परिवर्तन")}</h3>
        <form data-saino-email-form>
          <label class="saino-settings-field">
            <span>${tr("Current password", "हालको पासवर्ड")}</span>
            <input type="password" name="currentPassword"
              autocomplete="current-password" minlength="1" required>
          </label>
          <label class="saino-settings-field">
            <span>${tr("New email address", "नयाँ इमेल ठेगाना")}</span>
            <input type="email" name="newEmail" value=""
              autocomplete="email" maxlength="254" required>
          </label>
          <button class="saino-settings-primary" type="submit">
            ${tr("Change email", "इमेल परिवर्तन गर्नुहोस्")}
          </button>
          <p class="saino-settings-hint">
            ${tr(
              "A confirmation link may be sent to your current and new email addresses. The change is complete only after confirmation.",
              "हालको र नयाँ दुवै इमेलमा पुष्टि लिंक आउन सक्छ। पुष्टि गरेपछि मात्र इमेल परिवर्तन पूरा हुन्छ।"
            )}
          </p>
        </form>
      </section>

      <section class="saino-settings-section"
        id="saino-account-password-section">
        <h3>${tr("Change password", "पासवर्ड परिवर्तन")}</h3>
        <form data-saino-password-form>
          <label class="saino-settings-field">
            <span>${tr("Current password", "हालको पासवर्ड")}</span>
            <input type="password" name="currentPassword"
              autocomplete="current-password" required>
          </label>
          <label class="saino-settings-field">
            <span>${tr("New password", "नयाँ पासवर्ड")}</span>
            <input type="password" name="newPassword"
              autocomplete="new-password" minlength="8"
              maxlength="128" required>
          </label>
          <label class="saino-settings-field">
            <span>${tr("Confirm new password", "नयाँ पासवर्ड फेरि लेख्नुहोस्")}</span>
            <input type="password" name="confirmPassword"
              autocomplete="new-password" minlength="8"
              maxlength="128" required>
          </label>
          <button class="saino-settings-primary" type="submit">
            ${tr("Update password", "पासवर्ड परिवर्तन गर्नुहोस्")}
          </button>
        </form>
      </section>
    `;
  }

  function securityMarkup(tr) {
    return `
      <section class="saino-settings-section" id="saino-mfa-section">
        <h3>${tr("Two-factor authentication", "दुई तहको प्रमाणीकरण")}</h3>
        <p class="saino-settings-description">
          ${tr(
            "Use an authenticator app to add an additional sign-in verification step.",
            "Authenticator App प्रयोग गरेर लगइनमा थप सुरक्षा तह राख्नुहोस्।"
          )}
        </p>
        <div data-saino-mfa-panel>
          <p>${tr("Checking security status…", "सुरक्षा अवस्था जाँच हुँदैछ…")}</p>
        </div>
      </section>
    `;
  }

  function aboutMarkup(tr) {
    return `
      <section class="saino-settings-section" id="saino-legal-section">
        <h3>${tr("Policies and legal", "नीति तथा नियम")}</h3>
        <div class="saino-settings-link-list">
          <button type="button" data-saino-legal="privacy">
            ${tr("Privacy Policy", "गोपनीयता नीति")}
          </button>
          <button type="button" data-saino-legal="terms">
            ${tr("Terms of Service", "सेवा सर्तहरू")}
          </button>
          <button type="button" data-saino-legal="community">
            ${tr("Community Guidelines", "समुदाय निर्देशिका")}
          </button>
        </div>
        <p class="saino-settings-hint" role="status">
          ${tr(
            "Policy acceptance will be available after the final policies are published.",
            "अन्तिम नीति प्रकाशित भएपछि मात्र नीति स्वीकार गर्ने सुविधा उपलब्ध हुनेछ।"
          )}
        </p>
      </section>

      <section class="saino-settings-section" id="saino-feedback-section">
        <h3>${tr("Send feedback", "सुझाव तथा प्रतिक्रिया")}</h3>
        <form data-saino-feedback-form>
          <label class="saino-settings-field">
            <span>${tr("Feedback type", "प्रतिक्रियाको प्रकार")}</span>
            <select name="category" required>
              <option value="suggestion">${tr("Suggestion", "सुझाव")}</option>
              <option value="bug">${tr("Report a problem", "समस्या रिपोर्ट")}</option>
              <option value="safety">${tr("Safety concern", "सुरक्षा सम्बन्धी")}</option>
              <option value="privacy">${tr("Privacy concern", "गोपनीयता सम्बन्धी")}</option>
              <option value="other">${tr("Other", "अन्य")}</option>
            </select>
          </label>
          <label class="saino-settings-field">
            <span>${tr("Your message", "तपाईंको सन्देश")}</span>
            <textarea name="message" rows="5" minlength="10"
              maxlength="3000" required
              placeholder="${tr(
                "Describe your suggestion or problem…",
                "आफ्नो सुझाव वा समस्या लेख्नुहोस्…"
              )}"></textarea>
          </label>
          <button class="saino-settings-primary" type="submit">
            ${tr("Submit feedback", "प्रतिक्रिया पठाउनुहोस्")}
          </button>
        </form>
      </section>
    `;
  }

  function renderMFA(panel, status, tr, esc) {
    if (!panel) return;

    if (status.enabled) {
      panel.innerHTML = `
        <p class="saino-mfa-enabled">
          ${tr("Two-factor authentication is enabled.", "दुई तहको प्रमाणीकरण सक्रिय छ।")}
        </p>
        ${(status.factors || [])
          .filter(f => f.status === "verified")
          .map(f => `
            <div class="saino-settings-row">
              <div>
                <strong>${esc(f.friendlyName || "Authenticator")}</strong>
                <p>${tr("Verified authenticator", "प्रमाणित Authenticator")}</p>
              </div>
              <button type="button"
                class="saino-settings-danger-button"
                data-saino-action="mfa-disable"
                data-factor-id="${esc(f.id)}">
                ${tr("Disable", "बन्द गर्नुहोस्")}
              </button>
            </div>
          `).join("")}
      `;
      return;
    }

    panel.innerHTML = `
      <p>${tr("Two-factor authentication is currently off.", "दुई तहको प्रमाणीकरण अहिले बन्द छ।")}</p>
      <button type="button" class="saino-settings-primary"
        data-saino-action="mfa-enroll">
        ${tr("Set up authenticator", "Authenticator जडान गर्नुहोस्")}
      </button>
    `;
  }

  function renderMFASetup(panel, result, tr, esc) {
    if (!panel) return;

    const qr = String(result.qrCode || "");

    panel.innerHTML = `
      <p>${tr("Scan this QR code with your authenticator app.", "Authenticator App बाट यो QR Code Scan गर्नुहोस्।")}</p>

      ${/^data:image\/(svg\+xml|png);/i.test(qr) ? `
        <img class="saino-mfa-qr"
          src="${esc(qr)}" alt="Authenticator QR code">
      ` : ""}

      <p>${tr("Manual setup key", "Manual Setup Key")}</p>
      <code class="saino-mfa-secret">${esc(result.secret)}</code>

      <button type="button" class="saino-settings-secondary"
        data-saino-action="mfa-copy-secret">
        ${tr("Copy setup key", "Setup Key Copy गर्नुहोस्")}
      </button>

      <label class="saino-settings-field">
        <span>${tr("Six-digit verification code", "६ अङ्कको पुष्टि Code")}</span>
        <input type="text" inputmode="numeric"
          autocomplete="one-time-code" maxlength="6"
          pattern="[0-9]{6}" data-saino-mfa-code>
      </label>

      <button type="button" class="saino-settings-primary"
        data-saino-action="mfa-verify">
        ${tr("Verify and enable", "पुष्टि गरी सक्रिय गर्नुहोस्")}
      </button>
    `;
  }

  const POLICY = {
    privacy: {
      title: "Privacy Policy",
      body: `Saino Privacy Policy — Version 1.0

Saino stores account information needed to provide the service, including your email address, profile details, posts, comments, stories, messages, settings and uploaded media.

Your information is used to operate the application, display content according to available privacy controls, provide messaging and notifications, maintain security and respond to feedback.

Saino uses Supabase services for authentication, database and file storage. Information may be processed by these infrastructure providers to operate the service.

Do not share passwords, authentication codes or highly sensitive personal information in posts, messages or feedback.

You can change available privacy settings in the application. You can request permanent account deletion from Account Settings. Deletion removes your account and personal content according to the deletion process. Other users' own content is not treated as your personal content.

Security controls reduce risk but no internet service can guarantee absolute security.

For privacy questions, use the Feedback section in Settings.`
    },

    terms: {
      title: "Terms of Service",
      body: `Saino Terms of Service — Version 1.0

By using Saino, you agree to use the service lawfully and respectfully.

You are responsible for activity performed through your account. Keep your password and authentication codes private.

Do not use Saino to harass, threaten, impersonate, defraud, spam or unlawfully harm another person.

Do not post content that violates another person's privacy, intellectual property rights or applicable law.

You retain responsibility for content you submit. You should only upload content that you have permission to share.

Saino may restrict access to content or accounts when required for safety, security or compliance.

The service may change, become temporarily unavailable or be discontinued.

You may stop using Saino or request permanent account deletion through Settings.

These terms are a service-policy draft and may be updated as the application develops.`
    },

    community: {
      title: "Community Guidelines",
      body: `Saino Community Guidelines — Version 1.0

Treat other members with respect.

Do not bully, threaten, harass, stalk or target people.

Do not impersonate another person or mislead members about who you are.

Do not share another person's private information, photos or conversations without permission.

Do not publish scams, spam, malicious links or deceptive promotions.

Respect copyright and ownership of photos, writing and other creative work.

Use reporting and feedback tools to raise concerns. Do not retaliate against someone for making a report.

Content that violates these guidelines may be removed and accounts may be restricted when appropriate.`
    }
  };

  function openLegal(type, tr) {
    const info = POLICY[type];
    if (!info) return;

    const dialog = document.createElement("dialog");
    dialog.className = "saino-enhancement-dialog";

    const title = document.createElement("h2");
    title.textContent = tr(info.title, {
      privacy: "गोपनीयता नीति",
      terms: "सेवा सर्तहरू",
      community: "समुदाय निर्देशिका"
    }[type]);

    const body = document.createElement("pre");
    body.textContent = info.body;

    const close = document.createElement("button");
    close.type = "button";
    close.className = "saino-settings-primary";
    close.textContent = tr("Close", "बन्द गर्नुहोस्");
    close.addEventListener("click", () => dialog.close());

    dialog.append(title, body, close);
    document.body.appendChild(dialog);

    dialog.addEventListener("close", () => dialog.remove(), {
      once: true
    });

    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  global.SainoSettingsEnhancementsView = Object.freeze({
    accountMarkup,
    securityMarkup,
    aboutMarkup,
    renderMFA,
    renderMFASetup,
    openLegal
  });

})(window);
