/* =========================================================
   SAINO — PWA INSTALL + USER-CONTROLLED UPDATE MANAGER
   - Install prompt
   - Waiting worker detection
   - Update popup
   - Activate only after Update Now
========================================================= */
(function (global) {
  "use strict";

  if (global.SainoPWA) return;

  let installPrompt = null;
  let installButton = null;
  let updatePanel = null;
  let registration = null;
  let updateAvailable = false;
  let applyingUpdate = false;
  let observedRegistration = null;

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

  /* INSTALL BUTTON */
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
    const message = text(
      "Saino Install गर्न Browser को ⋮ मेनु खोल्नुहोस् र 'Install app' वा 'Add to Home screen' छान्नुहोस्।",
      "To install Saino, open your browser menu and choose 'Install app' or 'Add to Home screen'."
    );

    if (typeof global.SainoApp?.showToast === "function") {
      global.SainoApp.showToast(message, "info");
    } else {
      global.alert(message);
    }
  }

  /* UPDATE POPUP */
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
            "Saino को नयाँ संस्करण तयार छ। तपाईंले अहिले अपडेट नगरे पनि पुरानै संस्करण चलिरहनेछ।",
            "A new version of Saino is ready. Your current version will keep working until you choose to update."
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
      .addEventListener("click", applyUpdate);

    document.body.appendChild(updatePanel);
  }

  function showUpdatePopup() {
    if (updateAvailable || applyingUpdate) return;

    // पहिलो पटक Service Worker install हुँदा update popup नदेखाउने।
    if (!navigator.serviceWorker?.controller) return;

    updateAvailable = true;
    createUpdatePopup();
    updatePanel.classList.add("is-visible");
  }

  function setUpdateButtonBusy(busy, label) {
    const button = updatePanel?.querySelector("[data-pwa-reload]");

    if (!button) return;

    button.disabled = busy;

    button.textContent = label || text(
      "अहिले अपडेट",
      "Update now"
    );
  }

  /* Registration मा update event जोड्ने */
  function attachRegistration(nextRegistration) {
    if (!nextRegistration) return;

    registration = nextRegistration;

    if (observedRegistration === nextRegistration) {
      checkWaitingWorker();
      return;
    }

    observedRegistration = nextRegistration;

    registration.addEventListener("updatefound", () => {
      const installing = registration.installing;

      if (!installing) return;

      installing.addEventListener("statechange", () => {
        if (
          installing.state === "installed" &&
          registration.active &&
          navigator.serviceWorker.controller
        ) {
          showUpdatePopup();
        }
      });
    });

    checkWaitingWorker();
  }

  function checkWaitingWorker() {
    if (
      registration?.waiting &&
      navigator.serviceWorker?.controller
    ) {
      showUpdatePopup();
    }
  }

  /* Waiting worker उपलब्ध नभएसम्म पर्खने */
  function waitForWaitingWorker(reg) {
    return new Promise(resolve => {
      if (reg?.waiting) {
        resolve(reg.waiting);
        return;
      }

      let finished = false;
      let timeoutId;

      const complete = worker => {
        if (finished) return;

        finished = true;
        global.clearTimeout(timeoutId);

        if (reg?.installing) {
          reg.installing.removeEventListener("statechange", onStateChange);
        }

        resolve(worker || null);
      };

      const onStateChange = () => {
        if (reg.waiting) {
          complete(reg.waiting);
        } else if (
          reg.installing &&
          reg.installing.state === "redundant"
        ) {
          complete(null);
        }
      };

      if (reg?.installing) {
        reg.installing.addEventListener("statechange", onStateChange);
      }

      timeoutId = global.setTimeout(() => {
        complete(reg?.waiting || null);
      }, 20000);
    });
  }

  /* Update Now — प्रयोगकर्ताले थिचेपछि मात्र सक्रिय */
  async function applyUpdate() {
    if (applyingUpdate) return;

    applyingUpdate = true;

    setUpdateButtonBusy(
      true,
      text("अपडेट तयार हुँदैछ…", "Preparing update…")
    );

    try {
      if (!registration) {
        registration = await navigator.serviceWorker.getRegistration("/");
      }

      if (!registration) {
        throw new Error("Service Worker registration not found.");
      }

      let waitingWorker = registration.waiting;

      if (!waitingWorker) {
        waitingWorker = await waitForWaitingWorker(registration);
      }

      if (!waitingWorker) {
        throw new Error("Waiting update worker is not available.");
      }

      setUpdateButtonBusy(
        true,
        text("नयाँ संस्करण सक्रिय हुँदैछ…", "Activating update…")
      );

      waitingWorker.postMessage({
        type: "SAINO_SKIP_WAITING"
      });

      // controllerchange event आएपछि मात्र reload हुन्छ।
    } catch (error) {
      console.error("Saino update activation failed:", error);

      applyingUpdate = false;

      setUpdateButtonBusy(
        false,
        text("फेरि प्रयास गर्नुहोस्", "Try again")
      );

      global.setTimeout(() => {
        if (!applyingUpdate) {
          setUpdateButtonBusy(
            false,
            text("अहिले अपडेट", "Update now")
          );
        }
      }, 3000);
    }
  }

  /* SERVICE WORKER EVENTS */
  function listenForServiceWorkerUpdates() {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker.addEventListener("message", event => {
      const message = event.data || {};

      if (message.type === "SAINO_UPDATE_READY") {
        attachRegistration(registration);
        showUpdatePopup();
      }
    });

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        if (applyingUpdate) {
          global.location.reload();
        }
      }
    );

    navigator.serviceWorker.getRegistration("/")
      .then(reg => {
        if (!reg) return;

        attachRegistration(reg);
        checkWaitingWorker();
      })
      .catch(error => {
        console.warn(
          "Saino: Could not inspect Service Worker registration:",
          error
        );
      });

    // पेज फेरि foreground मा आउँदा waiting update जाँच।
    global.addEventListener("pageshow", () => {
      checkWaitingWorker();
    });
  }

  /* INSTALL EVENTS */
  function listenForInstallEvents() {
    global.addEventListener("beforeinstallprompt", event => {
      event.preventDefault();
      installPrompt = event;
      refreshInstallButton();
    });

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
