
/* =========================================================
   SAINO — PWA INSTALL + IN-APP UPDATE MANAGER
   Install prompt, update notice and safe reload.
========================================================= */
(function (global) {
  "use strict";

  if (global.SainoPWA) return;

  let installPrompt = null;
  let installButton = null;
  let updatePanel = null;
  let updateAvailable = false;

  const isEnglish = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const text = (ne, en) => isEnglish() ? en : ne;

  function isInstalled() {
    return (
      global.matchMedia?.("(display-mode: standalone)")?.matches ||
      global.navigator?.standalone === true
    );
  }

  function addStyles() {
    if (document.getElementById("saino-pwa-styles")) return;

    const style = document.createElement("style");
    style.id = "saino-pwa-styles";

    style.textContent = `
      .saino-pwa-install {
        position: fixed;
        z-index: 500;
        right: 16px;
        bottom: 20px;
        display: none;
        min-height: 46px;
        align-items: center;
        justify-content: center;
        gap: 9px;
        padding: 0 18px;
        border: 0;
        border-radius: 26px;
        background: var(--saino-primary, #008f72);
        color: #fff;
        font: inherit;
        font-weight: 700;
        box-shadow: 0 5px 22px rgba(0,0,0,.20);
        cursor: pointer;
      }

      .saino-pwa-install.is-visible {
        display: inline-flex;
      }

      .saino-pwa-update-backdrop {
        position: fixed;
        z-index: 9000;
        inset: 0;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: rgba(0,0,0,.48);
      }

      .saino-pwa-update-backdrop.is-visible {
        display: flex;
      }

      .saino-pwa-update-card {
        width: min(100%, 360px);
        padding: 24px;
        border: 1px solid var(--saino-border, #dce5de);
        border-radius: 20px;
        background: var(--saino-surface, #fff);
        color: var(--saino-text, #24332e);
        box-shadow: 0 16px 50px rgba(0,0,0,.24);
        text-align: center;
      }

      .saino-pwa-update-icon {
        display: grid;
        width: 58px;
        height: 58px;
        margin: 0 auto 15px;
        place-items: center;
        border-radius: 18px;
        background: var(--saino-primary-soft, #e5f5ef);
        color: var(--saino-primary, #008f72);
        font-size: 27px;
        font-weight: 800;
      }

      .saino-pwa-update-card h2 {
        margin: 0 0 9px;
        font-size: 20px;
      }

      .saino-pwa-update-card p {
        margin: 0 0 20px;
        color: var(--saino-text-muted, #687770);
        line-height: 1.65;
      }

      .saino-pwa-update-actions {
        display: flex;
        gap: 9px;
      }

      .saino-pwa-update-actions button {
        min-height: 44px;
        flex: 1;
        border: 0;
        border-radius: 24px;
        font: inherit;
        font-weight: 700;
        cursor: pointer;
      }

      .saino-pwa-update-later {
        background: var(--saino-surface-muted, #eaf0eb);
        color: var(--saino-text, #24332e);
      }

      .saino-pwa-update-now {
        background: var(--saino-primary, #008f72);
        color: white;
      }

      .saino-pwa-update-now:disabled {
        opacity: .65;
        cursor: wait;
      }

      @media (display-mode: standalone) {
        .saino-pwa-install {
          display: none !important;
        }
      }
    `;

    document.head.appendChild(style);
  }

  function createInstallButton() {
    if (installButton) return;

    installButton = document.createElement("button");
    installButton.type = "button";
    installButton.className = "saino-pwa-install";
    installButton.setAttribute(
      "aria-label",
      text("Saino एप स्थापना गर्नुहोस्", "Install Saino app")
    );

    installButton.innerHTML = `
      <span aria-hidden="true">↓</span>
      <span data-pwa-install-label>
        ${text("App Install", "Install App")}
      </span>
    `;

    installButton.addEventListener("click", handleInstallClick);
    document.body.appendChild(installButton);

    refreshInstallButton();
  }

  function refreshInstallButton() {
    if (!installButton) return;

    const shouldShow =
      !isInstalled() &&
      !global.matchMedia?.("(display-mode: standalone)")?.matches;

    installButton.classList.toggle(
      "is-visible",
      Boolean(shouldShow)
    );
  }

  async function handleInstallClick() {
    if (installPrompt) {
      const promptEvent = installPrompt;
      installPrompt = null;

      try {
        await promptEvent.prompt();

        const choice = await promptEvent.userChoice;

        if (choice?.outcome === "accepted") {
          installButton?.classList.remove("is-visible");
        }
      } catch (error) {
        console.warn("Saino install prompt failed:", error);
      }

      return;
    }

    showInstallHelp();
  }

  function showInstallHelp() {
    const message = isEnglish()
      ? "To install Saino, open your browser menu and choose 'Install app' or 'Add to Home screen'."
      : "Saino Install गर्न Browser को ⋮ मेनु खोल्नुहोस् र 'Install app' वा 'Add to Home screen' छान्नुहोस्।";

    if (typeof global.SainoApp?.showToast === "function") {
      global.SainoApp.showToast(message, "info");
    } else {
      global.alert(message);
    }
  }

  function createUpdatePopup() {
    if (updatePanel) return;

    updatePanel = document.createElement("div");
    updatePanel.className = "saino-pwa-update-backdrop";
    updatePanel.setAttribute("role", "presentation");

    updatePanel.innerHTML = `
      <section
        class="saino-pwa-update-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="saino-pwa-update-title"
      >
        <div class="saino-pwa-update-icon" aria-hidden="true">S</div>

        <h2 id="saino-pwa-update-title">
          ${text("Saino अपडेट उपलब्ध छ", "Saino update available")}
        </h2>

        <p>
          ${text(
            "Saino को नयाँ संस्करण तयार छ। अपडेट गरेपछि नयाँ सुविधा र सुधारहरू उपलब्ध हुनेछन्।",
            "A new version of Saino is ready. Update to get the latest features and improvements."
          )}
        </p>

        <div class="saino-pwa-update-actions">
          <button
            type="button"
            class="saino-pwa-update-later"
            data-pwa-later
          >
            ${text("पछि", "Later")}
          </button>

          <button
            type="button"
            class="saino-pwa-update-now"
            data-pwa-reload
          >
            ${text("अहिले अपडेट", "Update now")}
          </button>
        </div>
      </section>
    `;

    updatePanel.querySelector("[data-pwa-later]")
      .addEventListener("click", () => {
        updatePanel.classList.remove("is-visible");
      });

    updatePanel.querySelector("[data-pwa-reload]")
      .addEventListener("click", reloadUpdatedApp);

    document.body.appendChild(updatePanel);
  }

  function showUpdatePopup() {
    if (updateAvailable) return;

    updateAvailable = true;
    createUpdatePopup();

    updatePanel.classList.add("is-visible");
  }

  async function reloadUpdatedApp() {
    const button = updatePanel?.querySelector(
      "[data-pwa-reload]"
    );

    if (button) {
      button.disabled = true;
      button.textContent = text(
        "अपडेट हुँदैछ…",
        "Updating…"
      );
    }

    /*
     * New service worker has already activated.
     * Reload obtains the new cached application shell.
     */
    global.location.reload();
  }

  function listenForServiceWorkerUpdates() {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker.addEventListener(
      "message",
      event => {
        const message = event.data || {};

        if (message.type === "SAINO_UPDATE_READY") {
          showUpdatePopup();
        }
      }
    );

    /*
     * Fallback: detect a newly controlling worker.
     * Do not reload automatically; user chooses Update now.
     */
    let hadController = Boolean(
      navigator.serviceWorker.controller
    );

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        if (hadController) {
          showUpdatePopup();
        }

        hadController = true;
      }
    );
  }

  function listenForInstallEvents() {
    global.addEventListener(
      "beforeinstallprompt",
      event => {
        event.preventDefault();
        installPrompt = event;
        refreshInstallButton();
      }
    );

    global.addEventListener("appinstalled", () => {
      installPrompt = null;
      installButton?.classList.remove("is-visible");
    });

    global.addEventListener("pageshow", refreshInstallButton);
  }

  function initialize() {
    if (!document.body) return;

    addStyles();
    createInstallButton();
    listenForInstallEvents();
    listenForServiceWorkerUpdates();
  }

  global.SainoPWA = Object.freeze({
    initialize,
    showUpdate: showUpdatePopup,
    refreshInstallButton
  });

  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initialize,
      { once: true }
    );
  } else {
    initialize();
  }

})(window);
