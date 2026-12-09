
/* =========================================================
   SAINO — SETTINGS ENHANCEMENTS
   Account | Email | Password | MFA
   Permanent Delete | Legal | Feedback

   Loaded AFTER settings-ui.js
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoSettingsEnhancements) return;

  const AUTH = () => global.KSKSupabaseAuth;
  const CLIENT = () => AUTH()?.getClient?.();
  const USER = () => AUTH()?.getUser?.();
  const DIALOG = () => global.SainoDialog;

  const DELETE_FUNCTION = "saino-account-delete";
  const POLICY_VERSION = "1.0";

  let observer = null;
  let observerScheduled = false;
  let pendingMFA = null;
  let mfaRequest = 0;

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const tr = (en, ne) => english() ? en : ne;

  const esc = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  function currentUserId() {
    return String(USER()?.id || "");
  }

  function settingsRoot() {
    return document.getElementById("saino-settings-overlay");
  }

  function settingsContent() {
    return settingsRoot()?.querySelector("[data-settings-content]");
  }

  function activeTab() {
    return settingsRoot()
      ?.querySelector("[data-settings-tab].active")
      ?.dataset.settingsTab || "";
  }

  function statusElement() {
    let node = settingsRoot()?.querySelector(
      "[data-saino-enhancement-status]"
    );

    if (!node) {
      const content = settingsContent();
      if (!content) return null;

      node = document.createElement("p");
      node.className = "saino-enhancement-status";
      node.dataset.sainoEnhancementStatus = "";
      node.setAttribute("role", "status");

      content.prepend(node);
    }

    return node;
  }

  function showStatus(message, type = "success") {
    const node = statusElement();
    if (!node) return;

    node.textContent = String(message || "");
    node.dataset.type = type;
    node.hidden = false;

    node.scrollIntoView({
      behavior: "smooth",
      block: "nearest"
    });
  }

  function clearStatus() {
    const node = statusElement();
    if (!node) return;

    node.textContent = "";
    node.hidden = true;
  }

  function buttonBusy(button, busy, label) {
    if (!button) return;

    if (busy) {
      button.dataset.originalText = button.textContent;
      button.textContent = label || tr("Please wait…", "कृपया पर्खनुहोस्…");
    } else if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
      delete button.dataset.originalText;
    }

    button.disabled = Boolean(busy);
  }

  function accountMarkup() {
    return `
      <section class="saino-settings-section"
        id="saino-account-email-section">

        <h3>${tr("Change email address", "इमेल ठेगाना परिवर्तन")}</h3>

        <form data-saino-email-form>
          <label class="saino-settings-field">
            <span>${tr("Current password", "हालको पासवर्ड")}</span>
            <input
              type="password"
              name="currentPassword"
              autocomplete="current-password"
              minlength="1"
              required
            >
          </label>

          <label class="saino-settings-field">
            <span>${tr("New email address", "नयाँ इमेल ठेगाना")}</span>
            <input
              type="email"
              name="newEmail"
              value=""
              autocomplete="email"
              maxlength="254"
              required
            >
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
            <input
              type="password"
              name="currentPassword"
              autocomplete="current-password"
              required
            >
          </label>

          <label class="saino-settings-field">
            <span>${tr("New password", "नयाँ पासवर्ड")}</span>
            <input
              type="password"
              name="newPassword"
              autocomplete="new-password"
              minlength="8"
              maxlength="128"
              required
            >
          </label>

          <label class="saino-settings-field">
            <span>${tr("Confirm new password", "नयाँ पासवर्ड फेरि लेख्नुहोस्")}</span>
            <input
              type="password"
              name="confirmPassword"
              autocomplete="new-password"
              minlength="8"
              maxlength="128"
              required
            >
          </label>

          <button class="saino-settings-primary" type="submit">
            ${tr("Update password", "पासवर्ड परिवर्तन गर्नुहोस्")}
          </button>
        </form>
      </section>

      <section class="saino-settings-section saino-settings-danger"
        id="saino-account-delete-section">

        <h3>${tr("Permanently delete account", "खाता स्थायी रूपमा मेटाउनुहोस्")}</h3>

        <p class="saino-settings-description">
          ${tr(
            "This permanently deletes your account, profile, posts, comments, stories, messages, uploaded media and personal settings. This action cannot be undone.",
            "यसले तपाईंको खाता, प्रोफाइल, पोस्ट, कमेन्ट, Story, आफ्नै सन्देश, अपलोड गरिएका फाइल र व्यक्तिगत सेटिङ स्थायी रूपमा मेटाउँछ। यो कार्य फिर्ता गर्न सकिँदैन।"
          )}
        </p>

        <form data-saino-delete-account-form>
          <label class="saino-settings-field">
            <span>${tr("Current password", "हालको पासवर्ड")}</span>
            <input
              type="password"
              name="currentPassword"
              autocomplete="current-password"
              required
            >
          </label>

          <label class="saino-settings-field">
            <span>${tr("Type DELETE to confirm", "पुष्टि गर्न DELETE लेख्नुहोस्")}</span>
            <input
              type="text"
              name="confirmation"
              autocomplete="off"
              maxlength="10"
              required
            >
          </label>

          <button
            type="submit"
            class="saino-settings-danger-button"
          >
            ${tr("Permanently delete my account", "मेरो खाता स्थायी रूपमा मेटाउनुहोस्")}
          </button>
        </form>
      </section>
    `;
  }

  function securityMarkup() {
    return `
      <section class="saino-settings-section"
        id="saino-mfa-section">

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

  function aboutMarkup() {
    return `
      <section class="saino-settings-section"
        id="saino-legal-section">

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

      <section class="saino-settings-section"
        id="saino-feedback-section">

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

            <textarea
              name="message"
              rows="5"
              minlength="10"
              maxlength="3000"
              required
              placeholder="${tr(
                "Describe your suggestion or problem…",
                "आफ्नो सुझाव वा समस्या लेख्नुहोस्…"
              )}"
            ></textarea>
          </label>

          <button class="saino-settings-primary" type="submit">
            ${tr("Submit feedback", "प्रतिक्रिया पठाउनुहोस्")}
          </button>
        </form>
      </section>
    `;
  }

  function decorate() {
    const node = settingsContent();

    if (!node || !settingsRoot() || settingsRoot().hidden) return;

    const tab = activeTab();

    if (tab === "account") {
      node.querySelector("[data-settings-password-form]")?.remove();

      if (!node.querySelector("#saino-account-email-section")) {
        node.insertAdjacentHTML("beforeend", accountMarkup());
      }
    }

    if (tab === "security") {
      if (!node.querySelector("#saino-mfa-section")) {
        node.insertAdjacentHTML("beforeend", securityMarkup());
        renderMFA();
      }
    }

    if (tab === "about") {
      if (!node.querySelector("#saino-legal-section")) {
        node.insertAdjacentHTML("beforeend", aboutMarkup());
      }
    }
  }

  function scheduleDecorate() {
    if (observerScheduled) return;

    observerScheduled = true;

    queueMicrotask(() => {
      observerScheduled = false;
      decorate();
    });
  }

  function observeSettings() {
    if (observer || !document.body) return;

    observer = new MutationObserver(records => {
      const relevant = records.some(record => {
        const target = record.target;

        return (
          target?.closest?.("#saino-settings-overlay") ||
          [...(record.addedNodes || [])].some(node =>
            node.nodeType === 1 &&
            (
              node.id === "saino-settings-overlay" ||
              node.matches?.("[data-settings-content]") ||
              node.closest?.("#saino-settings-overlay")
            )
          )
        );
      });

      if (relevant) scheduleDecorate();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    scheduleDecorate();
  }

  async function submitFeedback(event) {
  const form = event.target.closest("[data-saino-feedback-form]");
  if (!form) return false;

  event.preventDefault();

  const client = CLIENT();
  const userId = currentUserId();

  const category = form.elements.category.value;
  const message = form.elements.message.value.trim();
  const button = form.querySelector('[type="submit"]');

  if (!userId || !client) {
    showStatus(tr("Please sign in first.", "पहिले लगइन गर्नुहोस्।"), "error");
    return true;
  }

  if (message.length < 10 || message.length > 3000) {
    showStatus(
      tr(
        "Message must be 10–3000 characters.",
        "सन्देश १० देखि ३००० अक्षरको हुनुपर्छ।"
      ),
      "error"
    );
    return true;
  }

  buttonBusy(button, true);

  try {
    const { data: savedFeedback, error } = await client
      .from("saino_feedback")
      .insert({
        user_id: userId,
        category,
        message
      })
      .select("id")
      .single();

    if (error) throw error;

    if (savedFeedback?.id) {
      try {
        const notification = await client.functions.invoke(
          "saino-feedback-email",
          {
            body: {
              feedback_id: savedFeedback.id
            }
          }
        );

        if (notification.error) {
          console.warn(
            "[Saino] Feedback saved, but email notification failed.",
            notification.error.message || notification.error
          );
        }
      } catch (notificationError) {
        console.warn(
          "[Saino] Feedback saved, but email notification could not be requested.",
          notificationError
        );
      }
    }

    form.reset();

    showStatus(
      tr(
        "Thank you. Your feedback has been submitted.",
        "धन्यवाद। तपाईंको प्रतिक्रिया पठाइयो।"
      )
    );
  } catch (error) {
    showStatus(
      error?.message ||
      tr("Feedback could not be submitted.", "प्रतिक्रिया पठाउन सकिएन।"),
      "error"
    );
  } finally {
    buttonBusy(button, false);
  }

  return true;
}

  async function handlePasswordSubmit(event) {
    const form = event.target.closest("[data-saino-password-form]");
    if (!form) return false;

    event.preventDefault();

    const button = form.querySelector('[type="submit"]');
    const currentPassword = form.elements.currentPassword.value;
    const newPassword = form.elements.newPassword.value;
    const confirmPassword = form.elements.confirmPassword.value;

    if (newPassword.length < 8 || newPassword.length > 128) {
      showStatus(
        tr("Password must be between 8 and 128 characters.", "पासवर्ड ८ देखि १२८ अक्षरको हुनुपर्छ।"),
        "error"
      );
      return true;
    }

    if (newPassword !== confirmPassword) {
      showStatus(tr("Passwords do not match.", "पासवर्ड मिलेन।"), "error");
      return true;
    }

    if (currentPassword === newPassword) {
      showStatus(tr("Choose a different password.", "हालको भन्दा फरक पासवर्ड राख्नुहोस्।"), "error");
      return true;
    }

    const user = USER();
    const client = CLIENT();

    if (!user?.email || !client) {
      showStatus(tr("Authentication service unavailable.", "प्रमाणीकरण सेवा उपलब्ध छैन।"), "error");
      return true;
    }

    buttonBusy(button, true);

    try {
      const verification = await client.auth.signInWithPassword({
        email: user.email,
        password: currentPassword
      });

      if (verification.error) throw verification.error;

      const updated = await client.auth.updateUser({
        password: newPassword
      });

      if (updated.error) throw updated.error;

      form.reset();

      showStatus(
        tr("Password updated successfully.", "पासवर्ड सफलतापूर्वक परिवर्तन भयो।")
      );
    } catch (error) {
      showStatus(error?.message || tr("Password update failed.", "पासवर्ड परिवर्तन असफल भयो।"), "error");
    } finally {
      buttonBusy(button, false);
    }

    return true;
  }

  async function handleDeleteSubmit(event) {
    const form = event.target.closest("[data-saino-delete-account-form]");
    if (!form) return false;

    event.preventDefault();

    const password = form.elements.currentPassword.value;
    const confirmation = form.elements.confirmation.value.trim();

    if (confirmation !== "DELETE") {
      showStatus(
        tr("Type DELETE exactly to confirm.", "पुष्टि गर्न DELETE नै लेख्नुहोस्।"),
        "error"
      );
      return true;
    }

    if (!password) {
      showStatus(tr("Enter your current password.", "हालको पासवर्ड लेख्नुहोस्।"), "error");
      return true;
    }

    const confirmed = await DIALOG()?.confirm?.(
      tr(
        "This permanently deletes your Saino account and your personal data. This cannot be undone. Continue?",
        "यसले तपाईंको Saino खाता र व्यक्तिगत डेटा स्थायी रूपमा मेटाउँछ। यो फिर्ता गर्न सकिँदैन। अगाडि बढ्ने?"
      ),
      {
        danger: true,
        confirmText: tr("Delete permanently", "स्थायी रूपमा मेटाउनुहोस्"),
        cancelText: tr("Cancel", "रद्द गर्नुहोस्")
      }
    );

    if (!confirmed) return true;

    const user = USER();
    const client = CLIENT();
    const button = form.querySelector('[type="submit"]');

    if (!user?.email || !client) {
      showStatus(tr("Authentication service unavailable.", "प्रमाणीकरण सेवा उपलब्ध छैन।"), "error");
      return true;
    }

    buttonBusy(button, true);

    try {
      const verification = await client.auth.signInWithPassword({
        email: user.email,
        password
      });

      if (verification.error) throw verification.error;

      const result = await client.functions.invoke(DELETE_FUNCTION, {
        body: { confirmation: "DELETE" }
      });

      if (result.error) {
        throw new Error(
          result.data?.error ||
          result.error.message ||
          tr("Account deletion failed.", "खाता मेटाउन सकिएन।")
        );
      }

      if (!result.data?.ok) {
        throw new Error(
          result.data?.error ||
          tr("Account deletion was not completed.", "खाता मेटाउने काम पूरा भएन।")
        );
      }

      await client.auth.signOut({ scope: "local" });

      global.location.replace("/");
    } catch (error) {
      showStatus(
        error?.message || tr("Account deletion failed.", "खाता मेटाउन सकिएन।"),
        "error"
      );

      buttonBusy(button, false);
    }

    return true;
  }

  async function renderMFA() {
    const panel = settingsRoot()?.querySelector("[data-saino-mfa-panel]");
    if (!panel) return;

    const request = ++mfaRequest;

    panel.innerHTML = `
      <p>${tr("Checking security status…", "सुरक्षा अवस्था जाँच हुँदैछ…")}</p>
    `;

    try {
      const auth = AUTH();

      if (!auth?.getMFAStatus) {
        throw new Error(tr("MFA service is unavailable.", "MFA सेवा उपलब्ध छैन।"));
      }

      const status = await auth.getMFAStatus();

      if (request !== mfaRequest || !panel.isConnected) return;

      if (status.enabled) {
        panel.innerHTML = `
          <p class="saino-mfa-enabled">
            ${tr("Two-factor authentication is enabled.", "दुई तहको प्रमाणीकरण सक्रिय छ।")}
          </p>

          ${(status.factors || []).filter(f => f.status === "verified").map(f => `
            <div class="saino-settings-row">
              <div>
                <strong>${esc(f.friendlyName || "Authenticator")}</strong>
                <p>${tr("Verified authenticator", "प्रमाणित Authenticator")}</p>
              </div>

              <button
                type="button"
                class="saino-settings-danger-button"
                data-saino-action="mfa-disable"
                data-factor-id="${esc(f.id)}"
              >
                ${tr("Disable", "बन्द गर्नुहोस्")}
              </button>
            </div>
          `).join("")}
        `;
      } else {
        panel.innerHTML = `
          <p>${tr("Two-factor authentication is currently off.", "दुई तहको प्रमाणीकरण अहिले बन्द छ।")}</p>

          <button
            type="button"
            class="saino-settings-primary"
            data-saino-action="mfa-enroll"
          >
            ${tr("Set up authenticator", "Authenticator जडान गर्नुहोस्")}
          </button>
        `;
      }
    } catch (error) {
      if (request !== mfaRequest || !panel.isConnected) return;

      panel.innerHTML = `
        <p class="saino-enhancement-error">${esc(error?.message || "MFA status unavailable.")}</p>
      `;
    }
  }

  async function startMFAEnrollment(button) {
    buttonBusy(button, true);

    try {
      const result = await AUTH().enrollMFA("Saino Authenticator");

      pendingMFA = {
        factorId: result.factorId
      };

      const panel = settingsRoot()?.querySelector("[data-saino-mfa-panel]");
      if (!panel) return;

      const qr = String(result.qrCode || "");

      panel.innerHTML = `
        <p>${tr("Scan this QR code with your authenticator app.", "Authenticator App बाट यो QR Code Scan गर्नुहोस्।")}</p>

        ${/^data:image\/(svg\+xml|png);/i.test(qr) ? `
          <img
            class="saino-mfa-qr"
            src="${esc(qr)}"
            alt="Authenticator QR code"
          >
        ` : ""}

        <p>${tr("Manual setup key", "Manual Setup Key")}</p>

        <code class="saino-mfa-secret">${esc(result.secret)}</code>

        <button
          type="button"
          class="saino-settings-secondary"
          data-saino-action="mfa-copy-secret"
        >
          ${tr("Copy setup key", "Setup Key Copy गर्नुहोस्")}
        </button>

        <label class="saino-settings-field">
          <span>${tr("Six-digit verification code", "६ अङ्कको पुष्टि Code")}</span>

          <input
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            pattern="[0-9]{6}"
            data-saino-mfa-code
          >
        </label>

        <button
          type="button"
          class="saino-settings-primary"
          data-saino-action="mfa-verify"
        >
          ${tr("Verify and enable", "पुष्टि गरी सक्रिय गर्नुहोस्")}
        </button>
      `;
    } catch (error) {
      showStatus(error?.message || tr("Could not start MFA setup.", "MFA Setup सुरु भएन।"), "error");
    } finally {
      buttonBusy(button, false);
    }
  }

  async function verifyMFA(button) {
    const panel = settingsRoot()?.querySelector("[data-saino-mfa-panel]");
    const code = panel?.querySelector("[data-saino-mfa-code]")?.value?.trim();

    if (!pendingMFA?.factorId) {
      showStatus(tr("Start authenticator setup first.", "पहिले Authenticator Setup सुरु गर्नुहोस्।"), "error");
      return;
    }

    if (!/^\d{6}$/.test(code || "")) {
      showStatus(tr("Enter the six-digit code.", "६ अङ्कको Code लेख्नुहोस्।"), "error");
      return;
    }

    buttonBusy(button, true);

    try {
      await AUTH().verifyMFAEnrollment(pendingMFA.factorId, code);

      pendingMFA = null;

      showStatus(
        tr("Two-factor authentication enabled.", "दुई तहको प्रमाणीकरण सक्रिय भयो।")
      );

      await renderMFA();
    } catch (error) {
      showStatus(error?.message || tr("Code verification failed.", "Code पुष्टि असफल भयो।"), "error");
    } finally {
      buttonBusy(button, false);
    }
  }

  async function disableMFA(button) {
    const factorId = button.dataset.factorId;

    const confirmed = await DIALOG()?.confirm?.(
      tr(
        "Disable two-factor authentication for this account?",
        "यो खाताको दुई तहको प्रमाणीकरण बन्द गर्ने?"
      ),
      {
        danger: true,
        confirmText: tr("Disable", "बन्द गर्नुहोस्")
      }
    );

    if (!confirmed) return;

    buttonBusy(button, true);

    try {
      await AUTH().disableMFA(factorId);
      showStatus(tr("Two-factor authentication disabled.", "दुई तहको प्रमाणीकरण बन्द भयो।"));
      await renderMFA();
    } catch (error) {
      showStatus(error?.message || tr("Could not disable MFA.", "MFA बन्द गर्न सकिएन।"), "error");
    } finally {
      buttonBusy(button, false);
    }
  }

  const LEGAL = {
    privacy: {
      title: "Privacy Policy",
      body: `
Saino Privacy Policy — Version ${POLICY_VERSION}

Saino stores account information needed to provide the service, including your email address, profile details, posts, comments, stories, messages, settings and uploaded media.

Your information is used to operate the application, display content according to available privacy controls, provide messaging and notifications, maintain security and respond to feedback.

Saino uses Supabase services for authentication, database and file storage. Information may be processed by these infrastructure providers to operate the service.

Do not share passwords, authentication codes or highly sensitive personal information in posts, messages or feedback.

You can change available privacy settings in the application. You can request permanent account deletion from Account Settings. Deletion removes your account and personal content according to the deletion process. Other users' own content is not treated as your personal content.

Security controls reduce risk but no internet service can guarantee absolute security.

For privacy questions, use the Feedback section in Settings.
      `
    },

    terms: {
      title: "Terms of Service",
      body: `
Saino Terms of Service — Version ${POLICY_VERSION}

By using Saino, you agree to use the service lawfully and respectfully.

You are responsible for activity performed through your account. Keep your password and authentication codes private.

Do not use Saino to harass, threaten, impersonate, defraud, spam or unlawfully harm another person.

Do not post content that violates another person's privacy, intellectual property rights or applicable law.

You retain responsibility for content you submit. You should only upload content that you have permission to share.

Saino may restrict access to content or accounts when required for safety, security or compliance.

The service may change, become temporarily unavailable or be discontinued.

You may stop using Saino or request permanent account deletion through Settings.

These terms are a service-policy draft and may be updated as the application develops.
      `
    },

    community: {
      title: "Community Guidelines",
      body: `
Saino Community Guidelines — Version ${POLICY_VERSION}

Treat other members with respect.

Do not bully, threaten, harass, stalk or target people.

Do not impersonate another person or mislead members about who you are.

Do not share another person's private information, photos or conversations without permission.

Do not publish scams, spam, malicious links or deceptive promotions.

Respect copyright and ownership of photos, writing and other creative work.

Use reporting and feedback tools to raise concerns. Do not retaliate against someone for making a report.

Content that violates these guidelines may be removed and accounts may be restricted when appropriate.
      `
    }
  };

  function openLegal(type) {
    const documentInfo = LEGAL[type];
    if (!documentInfo) return;

    const dialog = document.createElement("dialog");
    dialog.className = "saino-enhancement-dialog";

    const title = document.createElement("h2");
    title.textContent = tr(documentInfo.title, {
      privacy: "गोपनीयता नीति",
      terms: "सेवा सर्तहरू",
      community: "समुदाय निर्देशिका"
    }[type]);

    const body = document.createElement("pre");
    body.textContent = documentInfo.body.trim();

    const close = document.createElement("button");
    close.type = "button";
    close.className = "saino-settings-primary";
    close.textContent = tr("Close", "बन्द गर्नुहोस्");
    close.addEventListener("click", () => dialog.close());

    dialog.append(title, body, close);
    document.body.appendChild(dialog);

    dialog.addEventListener("close", () => dialog.remove(), { once: true });

    if (dialog.showModal) dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  /*
   * Policy acceptance is intentionally disabled.
   *
   * The current policy text is still a draft. Do not create
   * acceptance records until final policies are published.
   * Existing acceptance records are not modified or deleted.
   */
  async function acceptPolicies() {
    showStatus(
      tr(
        "Policy acceptance is temporarily unavailable because the final policies have not been published.",
        "अन्तिम नीति प्रकाशित नभएकाले नीति स्वीकार गर्ने सुविधा अहिले उपलब्ध छैन।"
      ),
      "error"
    );
  }

  async function submitFeedback(event) {
    const form = event.target.closest("[data-saino-feedback-form]");
    if (!form) return false;

    event.preventDefault();

    const client = CLIENT();
    const userId = currentUserId();

    const category = form.elements.category.value;
    const message = form.elements.message.value.trim();
    const button = form.querySelector('[type="submit"]');

    if (!userId || !client) {
      showStatus(tr("Please sign in first.", "पहिले लगइन गर्नुहोस्।"), "error");
      return true;
    }

    if (message.length < 10 || message.length > 3000) {
      showStatus(tr("Message must be 10–3000 characters.", "सन्देश १० देखि ३००० अक्षरको हुनुपर्छ।"), "error");
      return true;
    }

    buttonBusy(button, true);

    try {
      const { error } = await client
        .from("saino_feedback")
        .insert({
          user_id: userId,
          category,
          message
        });

      if (error) throw error;

      form.reset();

      showStatus(
        tr("Thank you. Your feedback has been submitted.", "धन्यवाद। तपाईंको प्रतिक्रिया पठाइयो।")
      );
    } catch (error) {
      showStatus(error?.message || tr("Feedback could not be submitted.", "प्रतिक्रिया पठाउन सकिएन।"), "error");
    } finally {
      buttonBusy(button, false);
    }

    return true;
  }

  async function handleClick(event) {
    const legal = event.target.closest("[data-saino-legal]");

    if (legal) {
      openLegal(legal.dataset.sainoLegal);
      return;
    }

    const actionButton = event.target.closest("[data-saino-action]");
    if (!actionButton) return;

    const action = actionButton.dataset.sainoAction;

    if (action === "accept-policies") {
      await acceptPolicies();
      return;
    }

    if (action === "mfa-enroll") {
      await startMFAEnrollment(actionButton);
      return;
    }

    if (action === "mfa-verify") {
      await verifyMFA(actionButton);
      return;
    }

    if (action === "mfa-disable") {
      await disableMFA(actionButton);
      return;
    }

    if (action === "mfa-copy-secret") {
      const secret = settingsRoot()
        ?.querySelector(".saino-mfa-secret")
        ?.textContent || "";

      try {
        await global.navigator.clipboard.writeText(secret);
        showStatus(tr("Setup key copied.", "Setup Key Copy भयो।"));
      } catch (_) {
        showStatus(tr("Could not copy setup key.", "Setup Key Copy भएन।"), "error");
      }
    }
  }

  async function handleSubmit(event) {
    if (await handleEmailSubmit(event)) return;
    if (await handlePasswordSubmit(event)) return;
    if (await handleDeleteSubmit(event)) return;
    await submitFeedback(event);
  }

  document.addEventListener("click", handleClick);
  document.addEventListener("submit", handleSubmit);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", observeSettings, { once: true });
  } else {
    observeSettings();
  }

  global.SainoSettingsEnhancements = Object.freeze({
    refresh: decorate
  });

})(window);
