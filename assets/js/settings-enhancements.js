
/* =========================================================
   SAINO — SETTINGS ENHANCEMENTS
   Account | Email | Password | MFA | Legal | Feedback

   Loaded AFTER settings-ui.js
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoSettingsEnhancements) return;

  const View = () => global.SainoSettingsEnhancementsView;
  const AUTH = () => global.KSKSupabaseAuth;
  const CLIENT = () => AUTH()?.getClient?.();
  const USER = () => AUTH()?.getUser?.();
  const DIALOG = () => global.SainoDialog;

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

  function decorate() {
    const node = settingsContent();

    if (!node || !settingsRoot() || settingsRoot().hidden) return;

    const tab = activeTab();

    if (tab === "account") {
      node.querySelector("[data-settings-password-form]")?.remove();

      if (!node.querySelector("#saino-account-email-section")) {
        node.insertAdjacentHTML(
          "beforeend",
          View().accountMarkup(tr)
        );
      }
    }

    if (tab === "security") {
      if (!node.querySelector("#saino-mfa-section")) {
        node.insertAdjacentHTML(
          "beforeend",
          View().securityMarkup(tr)
        );
        renderMFA();
      }
    }

    if (tab === "about") {
      if (!node.querySelector("#saino-legal-section")) {
        node.insertAdjacentHTML(
          "beforeend",
          View().aboutMarkup(tr)
        );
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

  /* =======================================================
     CHANGE EMAIL
  ======================================================= */

  async function handleEmailSubmit(event) {
    const form = event.target.closest("[data-saino-email-form]");
    if (!form) return false;

    event.preventDefault();

    const button = form.querySelector('[type="submit"]');

    const currentPassword = String(
      form.elements.currentPassword?.value || ""
    );

    const newEmail = String(
      form.elements.newEmail?.value || ""
    ).trim().toLowerCase();

    if (!currentPassword) {
      showStatus(
        tr("Enter your current password.", "हालको पासवर्ड लेख्नुहोस्।"),
        "error"
      );
      return true;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
      showStatus(
        tr("Enter a valid email address.", "मान्य इमेल ठेगाना लेख्नुहोस्।"),
        "error"
      );
      return true;
    }

    const auth = AUTH();

    if (!auth?.changeEmail) {
      showStatus(
        tr(
          "Email change service is unavailable.",
          "इमेल परिवर्तन सेवा उपलब्ध छैन।"
        ),
        "error"
      );
      return true;
    }

    buttonBusy(button, true);

    try {
      const result = await auth.changeEmail(currentPassword, newEmail);

      if (result?.confirmationRequired !== true) {
        throw new Error(
          tr(
            "The email change confirmation was not started.",
            "इमेल परिवर्तनको पुष्टि प्रक्रिया सुरु भएन।"
          )
        );
      }

      form.reset();

      showStatus(
        tr(
          "Confirmation links have been requested. Check your current and new email inboxes, including spam. Your email changes only after the required confirmation is completed.",
          "पुष्टि लिंक पठाउने अनुरोध भयो। हालको र नयाँ दुवै इमेलको Inbox तथा Spam जाँच्नुहोस्। आवश्यक पुष्टि पूरा भएपछि मात्र इमेल परिवर्तन हुन्छ।"
        )
      );
    } catch (error) {
      showStatus(
        error?.message ||
          tr(
            "Email address could not be changed.",
            "इमेल ठेगाना परिवर्तन गर्न सकिएन।"
          ),
        "error"
      );
    } finally {
      buttonBusy(button, false);
    }

    return true;
  }

  /* =======================================================
     CHANGE PASSWORD
  ======================================================= */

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
        tr(
          "Password must be between 8 and 128 characters.",
          "पासवर्ड ८ देखि १२८ अक्षरको हुनुपर्छ।"
        ),
        "error"
      );
      return true;
    }

    if (newPassword !== confirmPassword) {
      showStatus(
        tr("Passwords do not match.", "पासवर्ड मिलेन।"),
        "error"
      );
      return true;
    }

    if (currentPassword === newPassword) {
      showStatus(
        tr(
          "Choose a different password.",
          "हालको भन्दा फरक पासवर्ड राख्नुहोस्।"
        ),
        "error"
      );
      return true;
    }

    const auth = AUTH();

    if (!USER()?.email || !auth?.changePassword) {
      showStatus(
        tr(
          "Authentication service unavailable.",
          "प्रमाणीकरण सेवा उपलब्ध छैन।"
        ),
        "error"
      );
      return true;
    }

    buttonBusy(button, true);

    try {
      await auth.changePassword(currentPassword, newPassword);

      form.reset();

      showStatus(
        tr(
          "Password updated successfully.",
          "पासवर्ड सफलतापूर्वक परिवर्तन भयो।"
        )
      );
    } catch (error) {
      showStatus(
        error?.message ||
          tr(
            "Password update failed.",
            "पासवर्ड परिवर्तन असफल भयो।"
          ),
        "error"
      );
    } finally {
      buttonBusy(button, false);
    }

    return true;
  }

  /* =======================================================
     MFA
  ======================================================= */

  async function renderMFA() {
    const panel = settingsRoot()?.querySelector(
      "[data-saino-mfa-panel]"
    );

    if (!panel) return;

    const request = ++mfaRequest;

    panel.innerHTML = `
      <p>${tr("Checking security status…", "सुरक्षा अवस्था जाँच हुँदैछ…")}</p>
    `;

    try {
      const auth = AUTH();

      if (!auth?.getMFAStatus) {
        throw new Error(
          tr("MFA service is unavailable.", "MFA सेवा उपलब्ध छैन।")
        );
      }

      const status = await auth.getMFAStatus();

      if (request !== mfaRequest || !panel.isConnected) return;

      View().renderMFA(panel, status, tr, esc);
    } catch (error) {
      if (request !== mfaRequest || !panel.isConnected) return;

      panel.innerHTML = `
        <p class="saino-enhancement-error">${esc(
          error?.message || "MFA status unavailable."
        )}</p>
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

      const panel = settingsRoot()?.querySelector(
        "[data-saino-mfa-panel]"
      );

      if (!panel) return;

      View().renderMFASetup(panel, result, tr, esc);
    } catch (error) {
      showStatus(
        error?.message ||
          tr(
            "Could not start MFA setup.",
            "MFA Setup सुरु भएन।"
          ),
        "error"
      );
    } finally {
      buttonBusy(button, false);
    }
  }

  async function verifyMFA(button) {
    const panel = settingsRoot()?.querySelector(
      "[data-saino-mfa-panel]"
    );

    const code = panel
      ?.querySelector("[data-saino-mfa-code]")
      ?.value?.trim();

    if (!pendingMFA?.factorId) {
      showStatus(
        tr(
          "Start authenticator setup first.",
          "पहिले Authenticator Setup सुरु गर्नुहोस्।"
        ),
        "error"
      );
      return;
    }

    if (!/^\d{6}$/.test(code || "")) {
      showStatus(
        tr(
          "Enter the six-digit code.",
          "६ अङ्कको Code लेख्नुहोस्।"
        ),
        "error"
      );
      return;
    }

    buttonBusy(button, true);

    try {
      await AUTH().verifyMFAEnrollment(
        pendingMFA.factorId,
        code
      );

      pendingMFA = null;

      showStatus(
        tr(
          "Two-factor authentication enabled.",
          "दुई तहको प्रमाणीकरण सक्रिय भयो।"
        )
      );

      await renderMFA();
    } catch (error) {
      showStatus(
        error?.message ||
          tr(
            "Code verification failed.",
            "Code पुष्टि असफल भयो।"
          ),
        "error"
      );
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

      showStatus(
        tr(
          "Two-factor authentication disabled.",
          "दुई तहको प्रमाणीकरण बन्द भयो।"
        )
      );

      await renderMFA();
    } catch (error) {
      showStatus(
        error?.message ||
          tr(
            "Could not disable MFA.",
            "MFA बन्द गर्न सकिएन।"
          ),
        "error"
      );
    } finally {
      buttonBusy(button, false);
    }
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

  /* =======================================================
     FEEDBACK
  ======================================================= */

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
      showStatus(
        tr("Please sign in first.", "पहिले लगइन गर्नुहोस्।"),
        "error"
      );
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
          tr(
            "Feedback could not be submitted.",
            "प्रतिक्रिया पठाउन सकिएन।"
          ),
        "error"
      );
    } finally {
      buttonBusy(button, false);
    }

    return true;
  }

  /* =======================================================
     CLICK HANDLER
  ======================================================= */

  async function handleClick(event) {
    const legal = event.target.closest("[data-saino-legal]");

    if (legal) {
      View().openLegal(legal.dataset.sainoLegal, tr);
      return;
    }

    const actionButton = event.target.closest(
      "[data-saino-action]"
    );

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

        showStatus(
          tr(
            "Setup key copied.",
            "Setup Key Copy भयो।"
          )
        );
      } catch (_) {
        showStatus(
          tr(
            "Could not copy setup key.",
            "Setup Key Copy भएन।"
          ),
          "error"
        );
      }
    }
  }

  /* =======================================================
     SUBMIT ROUTER
  ======================================================= */

  async function handleSubmit(event) {
    if (await handleEmailSubmit(event)) return;
    if (await handlePasswordSubmit(event)) return;

    await submitFeedback(event);
  }

  document.addEventListener("click", handleClick);
  document.addEventListener("submit", handleSubmit);

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      observeSettings,
      { once: true }
    );
  } else {
    observeSettings();
  }

  global.SainoSettingsEnhancements = Object.freeze({
    refresh: decorate
  });

})(window);
