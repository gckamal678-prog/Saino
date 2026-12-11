
"use strict";

/* =========================================================
   SAINO — ACCOUNT DELETION SETTINGS UI
   Security > Delete Account
   Uses the protected saino-account-delete Edge Function.
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoAccountDeletionUI) return;

  const FUNCTION_NAME = "saino-account-delete";
  const ROOT_ID = "saino-settings-overlay";
  const PANEL_ID = "saino-delete-account-panel";

  let observer = null;
  let scheduled = false;
  let submitting = false;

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

  function root() {
    return document.getElementById(ROOT_ID);
  }

  function content() {
    return root()?.querySelector("[data-settings-content]");
  }

  function activeTab() {
    return root()
      ?.querySelector("[data-settings-tab].active")
      ?.dataset.settingsTab || "";
  }

  function auth() {
    return global.KSKSupabaseAuth;
  }

  function client() {
    return auth()?.getClient?.();
  }

  function showStatus(message, type = "info") {
    const container = content();
    if (!container) return;

    let node = container.querySelector(
      "[data-saino-delete-status]"
    );

    if (!node) {
      node = document.createElement("p");
      node.className = "saino-settings-notice";
      node.dataset.sainoDeleteStatus = "";
      node.setAttribute("role", "status");

      container.prepend(node);
    }

    node.textContent = String(message || "");
    node.dataset.type = type;
    node.hidden = false;
  }

  function removeOldAccountDeleteSection() {
    root()?.querySelector(
      "#saino-account-delete-section"
    )?.remove();
  }

  function renderDeletePanel() {
    const node = content();

    if (!node || activeTab() !== "security") return;

    if (node.querySelector(`#${PANEL_ID}`)) return;

    const section = document.createElement("section");
    section.id = PANEL_ID;
    section.className =
      "saino-settings-section saino-settings-danger";

    section.innerHTML = `
      <h3>
        ${tr("Delete Account", "खाता मेटाउनुहोस्")}
      </h3>

      <p class="saino-settings-description">
        ${tr(
          "Your account will be deactivated immediately. It will be permanently deleted after 15 days. You can recover your account by signing in and confirming recovery within this period.",
          "तपाईंको खाता तुरुन्त निष्क्रिय हुनेछ। १५ दिनपछि स्थायी रूपमा मेटिनेछ। यो अवधिभित्र पुनः लगइन गरेर Recovery पुष्टि गरी खाता फिर्ता ल्याउन सक्नुहुन्छ।"
        )}
      </p>

      <form data-saino-deletion-request-form>
        <label class="saino-settings-field">
          <span>
            ${tr("Current password", "हालको पासवर्ड")}
          </span>

          <input
            type="password"
            name="password"
            autocomplete="current-password"
            minlength="1"
            maxlength="128"
            required
          >
        </label>

        <label class="saino-settings-field">
          <span>
            <input
              type="checkbox"
              name="acknowledgement"
              required
            >
            ${tr(
              "I understand that my account will be permanently deleted after 15 days unless I recover it.",
              "१५ दिनभित्र Recovery नगरे मेरो खाता स्थायी रूपमा मेटिनेछ भन्ने कुरा मैले बुझेँ।"
            )}
          </span>
        </label>

        <button
          type="submit"
          class="saino-settings-danger-button"
        >
          ${tr(
            "Request account deletion",
            "खाता मेटाउने अनुरोध गर्नुहोस्"
          )}
        </button>
      </form>
    `;

    node.appendChild(section);
  }

  async function handleSubmit(event) {
    const form = event.target.closest(
      "[data-saino-deletion-request-form]"
    );

    if (!form) return;

    event.preventDefault();

    if (submitting) return;

    const password = String(
      form.elements.password?.value || ""
    );

    const acknowledgement = Boolean(
      form.elements.acknowledgement?.checked
    );

    if (!password || !acknowledgement) {
      showStatus(
        tr(
          "Enter your password and confirm that you understand the 15-day deletion period.",
          "पासवर्ड लेख्नुहोस् र १५ दिनको मेटाउने प्रक्रियाबारे सहमति दिनुहोस्।"
        ),
        "error"
      );
      return;
    }

    // Confirmation dialog खुल्नुअघि नै duplicate submit रोक्ने।
    submitting = true;

    const button = form.querySelector('[type="submit"]');
    let requestAccepted = false;

    try {
      const confirmed = await global.SainoDialog?.confirm?.(
        tr(
          "Your account will be deactivated immediately and permanently deleted after 15 days unless recovered. Continue?",
          "तपाईंको खाता तुरुन्त निष्क्रिय हुनेछ र Recovery नगरे १५ दिनपछि स्थायी रूपमा मेटिनेछ। अगाडि बढ्ने?"
        ),
        {
          danger: true,
          confirmText: tr("Continue", "अगाडि बढ्नुहोस्"),
          cancelText: tr("Cancel", "रद्द गर्नुहोस्")
        }
      );

      if (confirmed !== true) return;

      const api = client();

      if (!api) {
        showStatus(
          tr(
            "Authentication service is unavailable.",
            "प्रमाणीकरण सेवा उपलब्ध छैन।"
          ),
          "error"
        );
        return;
      }

      if (button) {
        button.disabled = true;
        button.dataset.originalText = button.textContent;
        button.textContent = tr(
          "Processing...",
          "प्रक्रिया हुँदैछ..."
        );
      }

      const result = await api.functions.invoke(
        FUNCTION_NAME,
        {
          body: {
            action: "request",
            password
          }
        }
      );

      if (result.error) {
        throw new Error(
          result.data?.error ||
          result.error.message ||
          tr(
            "Account deletion request failed.",
            "खाता मेटाउने अनुरोध असफल भयो।"
          )
        );
      }

      if (
        result.data?.ok !== true ||
        result.data?.requested !== true
      ) {
        throw new Error(
          result.data?.error ||
          tr(
            "The deletion request was not completed.",
            "खाता मेटाउने अनुरोध पूरा भएन।"
          )
        );
      }

      requestAccepted = true;
      form.reset();

      showStatus(
        tr(
          "Your account deletion request was accepted. Your account is now deactivated. You have 15 days to recover it.",
          "तपाईंको खाता मेटाउने अनुरोध स्वीकार भयो। खाता निष्क्रिय गरिएको छ। Recovery का लागि १५ दिन समय छ।"
        ),
        "success"
      );

      try {
        await api.auth.signOut({
          scope: "local"
        });
      } catch (signOutError) {
        console.warn(
          "[Saino] Local sign-out after deletion request failed.",
          signOutError
        );
      }

      global.location.replace("/");

    } catch (error) {
      showStatus(
        error?.message ||
          tr(
            "Account deletion request failed.",
            "खाता मेटाउने अनुरोध असफल भयो।"
          ),
        "error"
      );

    } finally {
      submitting = false;

      if (button && !requestAccepted) {
        button.disabled = false;

        button.textContent =
          button.dataset.originalText ||
          tr(
            "Request account deletion",
            "खाता मेटाउने अनुरोध गर्नुहोस्"
          );

        delete button.dataset.originalText;
      }
    }
  }

  function refresh() {
    const settings = root();

    if (!settings || settings.hidden) return;

    // पुरानो तत्काल खाता मेटाउने UI हटाउने।
    removeOldAccountDeleteSection();

    if (activeTab() === "security") {
      renderDeletePanel();
    } else {
      content()?.querySelector(`#${PANEL_ID}`)?.remove();
    }
  }

  function scheduleRefresh() {
    if (scheduled) return;

    scheduled = true;

    queueMicrotask(() => {
      scheduled = false;
      refresh();
    });
  }

  function start() {
    if (observer || !document.body) return;

    observer = new MutationObserver(() => {
      scheduleRefresh();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "hidden"]
    });

    document.addEventListener(
      "submit",
      handleSubmit,
      true
    );

    scheduleRefresh();
  }

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      start,
      { once: true }
    );
  } else {
    start();
  }

  global.SainoAccountDeletionUI = Object.freeze({
    refresh
  });

})(window);
