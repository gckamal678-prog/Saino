"use strict";

/* =========================================================
   SAINO — PASSWORD RECOVERY
   Secure reset flow with confirmation and password visibility.
========================================================= */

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

  const isEnglish = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const t = (english, nepali) =>
    isEnglish() ? english : nepali;

  const eyeIcon = `
    <svg viewBox="0 0 24 24" width="21" height="21"
      fill="none" stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/>
      <circle cx="12" cy="12" r="3"/>
    </svg>
  `;

  const eyeOffIcon = `
    <svg viewBox="0 0 24 24" width="21" height="21"
      fill="none" stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round"
      aria-hidden="true">
      <path d="m3 3 18 18"/>
      <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/>
      <path d="M9.9 5.2A11 11 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.1 3.9"/>
      <path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/>
    </svg>
  `;

  function setStatus(message, type = "info") {
    const node = root()?.querySelector(
      "[data-saino-recovery-status]"
    );

    if (!node) return;

    node.textContent = String(message || "");
    node.dataset.type = type;
    node.hidden = !message;
  }

  function passwordField(id, name, label, autocomplete) {
    return `
      <div class="saino-form-group">
        <label for="${id}">${label}</label>

        <div style="position:relative;width:100%">
          <input
            id="${id}"
            name="${name}"
            type="password"
            autocomplete="${autocomplete}"
            minlength="8"
            maxlength="128"
            required
            style="width:100%;box-sizing:border-box;padding-right:52px"
          >

          <button
            type="button"
            data-saino-toggle-password="${id}"
            aria-label="${t("Show password", "पासवर्ड देखाउनुहोस्")}"
            title="${t("Show password", "पासवर्ड देखाउनुहोस्")}"
            aria-pressed="false"
            style="
              position:absolute;
              right:8px;
              top:50%;
              transform:translateY(-50%);
              width:38px;
              height:38px;
              display:flex;
              align-items:center;
              justify-content:center;
              border:0;
              background:transparent;
              color:inherit;
              cursor:pointer;
              padding:0;
            "
          >${eyeIcon}</button>
        </div>
      </div>
    `;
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

            ${passwordField(
              "saino-new-password",
              "new_password",
              t("New password", "नयाँ पासवर्ड"),
              "new-password"
            )}

            ${passwordField(
              "saino-confirm-password",
              "confirm_password",
              t("Confirm new password", "नयाँ पासवर्ड फेरि राख्नुहोस्"),
              "new-password"
            )}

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

  function renderInvalidLink(message) {
    const host = root();
    if (!host) return;

    active = true;
    host.className = "saino-app";

    host.innerHTML = `
      <section class="saino-auth-page">
        <div class="saino-auth-card">

          <div class="saino-brand" style="margin-bottom:22px">
            <span class="saino-brand-mark" aria-hidden="true">S</span>
            <span>Saino</span>
          </div>

          <h1>
            ${t("Reset link unavailable", "Reset Link उपलब्ध छैन")}
          </h1>

          <p>${message}</p>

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

  function getURLAuthError() {
    try {
      const search = new URLSearchParams(
        global.location.search
      );

      const hash = new URLSearchParams(
        global.location.hash.replace(/^#/, "")
      );

      return (
        search.get("error_description") ||
        hash.get("error_description") ||
        ""
      );
    } catch {
      return "";
    }
  }

  function activate() {
    if (completed) {
      renderSuccess();
      return;
    }

    if (submitting) return;

    if (!auth()?.isPasswordRecovery?.()) return;

    active = true;

    global.SainoWelcome?.dismiss?.();

    renderForm();
  }

  async function handleSubmit(event) {
    const form = event.target.closest(FORM_SELECTOR);
    if (!form) return;

    event.preventDefault();

    if (submitting || completed) return;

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

    const client = service.getClient?.();

    if (!client?.auth?.updateUser) {
      setStatus(
        t(
          "Authentication service is unavailable. Reload and try again.",
          "Authentication सेवा उपलब्ध छैन। Reload गरेर फेरि प्रयास गर्नुहोस्।"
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
      // Keep recovery mode active until the recovery session signs out.
      const result = await client.auth.updateUser({
        password
      });

      if (result.error) {
        throw result.error;
      }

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
      completed = false;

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

  function handleClick(event) {
    const toggle = event.target.closest(
      "[data-saino-toggle-password]"
    );

    if (toggle) {
      const id = toggle.dataset.sainoTogglePassword;
      const input = document.getElementById(id);

      if (!input) return;

      const showing = input.type === "password";

      input.type = showing ? "text" : "password";
      toggle.innerHTML = showing ? eyeOffIcon : eyeIcon;

      toggle.setAttribute(
        "aria-label",
        showing
          ? t("Hide password", "पासवर्ड लुकाउनुहोस्")
          : t("Show password", "पासवर्ड देखाउनुहोस्")
      );

      toggle.title = showing
        ? t("Hide password", "पासवर्ड लुकाउनुहोस्")
        : t("Show password", "पासवर्ड देखाउनुहोस्");

      toggle.setAttribute("aria-pressed", String(showing));
      return;
    }

    const button = event.target.closest(
      "[data-saino-recovery-login]"
    );

    if (!button) return;

    completed = false;
    active = false;
    submitting = false;

    global.SainoApp?.showLogin?.();
  }

  document.addEventListener("submit", handleSubmit);
  document.addEventListener("click", handleClick);

  global.addEventListener(
    "ksk:password-recovery",
    activate
  );

  global.addEventListener("ksk:auth-change", event => {
    if (completed) {
      renderSuccess();
      return;
    }

    if (submitting) return;

    if (
      event.detail?.recoveryMode ||
      auth()?.isPasswordRecovery?.()
    ) {
      activate();
    }
  });

  global.addEventListener("ksk:auth-ready", event => {
    if (completed) {
      renderSuccess();
      return;
    }

    if (auth()?.isPasswordRecovery?.()) {
      activate();
      return;
    }

    const error = getURLAuthError();

    if (error) {
      renderInvalidLink(
        t(
          "The reset link is invalid or expired. Request a new one.",
          "Reset Link अमान्य वा समय सकिएको छ। नयाँ Link माग्नुहोस्।"
        )
      );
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
