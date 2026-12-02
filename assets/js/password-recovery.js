
"use strict";

/*
 * SAINO — PASSWORD RECOVERY
 * Supabase password reset flow.
 */

(function (global) {
  "use strict";

  if (global.SainoPasswordRecovery) return;

  const ROOT_ID = "saino-app";
  const FORM_SELECTOR = "[data-saino-password-recovery-form]";

  let active = false;
  let completed = false;
  let submitting = false;

  const root = () => document.getElementById(ROOT_ID);
  const auth = () => global.KSKSupabaseAuth;
  const language = () => global.KSKLanguage;

  const isEnglish = () =>
    language()?.getLanguage?.() === "en";

  const t = (english, nepali) =>
    isEnglish() ? english : nepali;

  function setStatus(message, type = "info") {
    const node = root()?.querySelector(
      "[data-saino-recovery-status]"
    );

    if (!node) return;

    node.textContent = String(message || "");
    node.dataset.type = type;
    node.hidden = !message;
  }

  function renderForm() {
    const host = root();
    if (!host) return;

    host.className = "saino-app";

    host.innerHTML = `
      <section class="saino-auth-page">
        <div class="saino-auth-card">

          <div class="saino-brand" style="margin-bottom:22px">
            <span class="saino-brand-mark" aria-hidden="true">S</span>
            <span>Saino</span>
          </div>

          <h1>
            ${t("Create a new password", "नयाँ पासवर्ड बनाउनुहोस्")}
          </h1>

          <p>
            ${t(
              "Enter your new password below.",
              "तल आफ्नो नयाँ पासवर्ड राख्नुहोस्।"
            )}
          </p>

          <form data-saino-password-recovery-form novalidate>

            <div class="saino-form-group">
              <label for="saino-new-password">
                ${t("New password", "नयाँ पासवर्ड")}
              </label>

              <input
                id="saino-new-password"
                name="new_password"
                type="password"
                autocomplete="new-password"
                minlength="8"
                maxlength="128"
                required
              >
            </div>

            <div class="saino-form-group">
              <label for="saino-confirm-password">
                ${t("Confirm new password", "नयाँ पासवर्ड फेरि राख्नुहोस्")}
              </label>

              <input
                id="saino-confirm-password"
                name="confirm_password"
                type="password"
                autocomplete="new-password"
                minlength="8"
                maxlength="128"
                required
              >
            </div>

            <button class="saino-button" type="submit">
              ${t("Update password", "पासवर्ड परिवर्तन गर्नुहोस्")}
            </button>

          </form>

          <p
            class="saino-auth-status"
            data-saino-recovery-status
            role="status"
            aria-live="polite"
            hidden
          ></p>

        </div>
      </section>
    `;
  }

  function renderSuccess() {
    const host = root();
    if (!host) return;

    host.className = "saino-app";

    host.innerHTML = `
      <section class="saino-auth-page">
        <div class="saino-auth-card">

          <div class="saino-brand" style="margin-bottom:22px">
            <span class="saino-brand-mark" aria-hidden="true">S</span>
            <span>Saino</span>
          </div>

          <h1>
            ${t("Password updated", "पासवर्ड परिवर्तन भयो")}
          </h1>

          <p>
            ${t(
              "Your password has been updated successfully. You can now log in with your new password.",
              "तपाईंको पासवर्ड सफलतापूर्वक परिवर्तन भयो। अब नयाँ पासवर्ड प्रयोग गरेर लगइन गर्नुहोस्।"
            )}
          </p>

          <button
            class="saino-button"
            type="button"
            data-saino-recovery-login
          >
            ${t("Go to login", "लगइनमा जानुहोस्")}
          </button>

        </div>
      </section>
    `;
  }

  function activate() {
    if (completed) {
      renderSuccess();
      return;
    }

    if (!auth()?.isPasswordRecovery?.()) return;

    active = true;

    global.SainoWelcome?.dismiss?.();

    renderForm();
  }

  async function handleSubmit(event) {
    const form = event.target.closest(FORM_SELECTOR);
    if (!form) return;

    event.preventDefault();

    if (submitting) return;

    const data = new FormData(form);

    const password = String(
      data.get("new_password") || ""
    );

    const confirmation = String(
      data.get("confirm_password") || ""
    );

    if (password.length < 8 || password.length > 128) {
      setStatus(
        t(
          "Password must be between 8 and 128 characters.",
          "पासवर्ड ८ देखि १२८ अक्षरको हुनुपर्छ।"
        ),
        "error"
      );
      return;
    }

    if (password !== confirmation) {
      setStatus(
        t(
          "The passwords do not match.",
          "दुवै पासवर्ड मिलेनन्।"
        ),
        "error"
      );
      return;
    }

    const service = auth();

    if (!service?.isPasswordRecovery?.()) {
      setStatus(
        t(
          "This password reset session is no longer valid. Request a new reset link.",
          "यो Password Reset Link को Session मान्य छैन। नयाँ Reset Link माग्नुहोस्।"
        ),
        "error"
      );
      return;
    }

    submitting = true;

    form.querySelectorAll("input,button").forEach(element => {
      element.disabled = true;
    });

    setStatus(
      t("Updating password…", "पासवर्ड परिवर्तन हुँदैछ…")
    );

    try {
      await service.updatePassword(password);

      completed = true;
      active = true;

      try {
        await service.signOut();
      } catch (error) {
        console.warn(
          "Password updated, but recovery sign-out failed:",
          error
        );
      }

      renderSuccess();

    } catch (error) {
      setStatus(
        error?.message ||
          t(
            "Could not update the password. Please try again.",
            "पासवर्ड परिवर्तन हुन सकेन। फेरि प्रयास गर्नुहोस्।"
          ),
        "error"
      );

      if (form.isConnected) {
        form.querySelectorAll("input,button").forEach(element => {
          element.disabled = false;
        });
      }

    } finally {
      submitting = false;
    }
  }

  document.addEventListener("submit", handleSubmit);

  document.addEventListener("click", event => {
    const button = event.target.closest(
      "[data-saino-recovery-login]"
    );

    if (!button) return;

    completed = false;
    active = false;
    submitting = false;

    global.SainoApp?.showLogin?.();
  });

  global.addEventListener(
    "ksk:password-recovery",
    activate
  );

  global.addEventListener("ksk:auth-change", () => {
    if (completed) {
      renderSuccess();
      return;
    }

    if (auth()?.isPasswordRecovery?.()) {
      activate();
    }
  });

  global.addEventListener("ksk:auth-ready", () => {
    if (completed) {
      renderSuccess();
      return;
    }

    if (auth()?.isPasswordRecovery?.()) {
      activate();
    }
  });

  if (auth()?.isPasswordRecovery?.()) {
    activate();
  }

  global.SainoPasswordRecovery = Object.freeze({
    isActive: () => active,
    isCompleted: () => completed
  });

})(window);
