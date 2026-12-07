
/* =========================================================
   SAINO — PWA INSTALL + UPDATE MANAGER
   Version: 2.0.0 compatible

   - PWA install support
   - Reliable waiting worker detection
   - Saino logo in update popup
   - Animated update dialog
   - User-controlled activation
   - Preserve existing app language support
========================================================= */
(function (global) {
  "use strict";

  if (global.SainoPWA) return;

  const APP_LOGO = "/assets/images/saino-icon-192.png";

  let installPrompt = null;
  let installButton = null;
  let updatePanel = null;
  let registration = null;
  let observedRegistration = null;

  let updateAvailable = false;
  let applyingUpdate = false;
  let updateVersion = "";

  const isEnglish = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const text = (ne, en) => isEnglish() ? en : ne;

  function isInstalled() {
    return (
      global.matchMedia?.("(display-mode: standalone)")?.matches ||
      global.navigator?.standalone === true
    );
  }

  /* =====================================================
     STYLES
  ===================================================== */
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
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: rgba(0,0,0,.58);
        opacity: 0;
        visibility: hidden;
        pointer-events: none;
        transition:
          opacity .28s ease,
          visibility .28s ease;
        backdrop-filter: blur(5px);
        -webkit-backdrop-filter: blur(5px);
      }

      .saino-pwa-update-backdrop.is-visible {
        opacity: 1;
        visibility: visible;
        pointer-events: auto;
      }

      .saino-pwa-update-card {
        position: relative;
        overflow: hidden;
        width: min(100%, 370px);
        padding: 27px 23px 22px;
        border: 1px solid var(--saino-border, #dce5de);
        border-radius: 24px;
        background: var(--saino-surface, #fff);
        color: var(--saino-text, #24332e);
        box-shadow: 0 22px 70px rgba(0,0,0,.30);
        text-align: center;
        transform: translateY(25px) scale(.92);
        opacity: 0;
        transition:
          transform .38s cubic-bezier(.2,.8,.2,1),
          opacity .30s ease;
      }

      .saino-pwa-update-backdrop.is-visible
      .saino-pwa-update-card {
        transform: translateY(0) scale(1);
        opacity: 1;
      }

      .saino-pwa-update-card::before {
        content: "";
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 4px;
        background: var(--saino-primary, #008f72);
      }

      .saino-pwa-logo-wrap {
        position: relative;
        display: grid;
        width: 94px;
        height: 94px;
        margin: 0 auto 18px;
        place-items: center;
        border-radius: 28px;
        background: var(--saino-primary-soft, #e5f5ef);
        animation: saino-logo-float 3s ease-in-out infinite;
      }

      .saino-pwa-logo-wrap::before {
        content: "";
        position: absolute;
        inset: -7px;
        border: 2px solid var(--saino-primary, #008f72);
        border-radius: 33px;
        opacity: .18;
        animation: saino-logo-pulse 2.2s ease-out infinite;
      }

      .saino-pwa-update-logo {
        display: block;
        width: 76px;
        height: 76px;
        object-fit: contain;
        border-radius: 20px;
      }

      .saino-pwa-update-card h2 {
        margin: 0 0 10px;
        font-size: 21px;
        font-weight: 750;
        line-height: 1.35;
      }

      .saino-pwa-update-card p {
        margin: 0 0 20px;
        color: var(--saino-text-muted, #687770);
        font-size: 14px;
        line-height: 1.7;
      }

      .saino-pwa-version {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        margin: 0 auto 20px;
        padding: 6px 12px;
        border-radius: 20px;
        background: var(--saino-primary-soft, #e5f5ef);
        color: var(--saino-primary, #008f72);
        font-size: 12px;
        font-weight: 700;
      }

      .saino-pwa-version-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: currentColor;
        animation: saino-dot-blink 1.5s ease-in-out infinite;
      }

      .saino-pwa-update-actions {
        display: flex;
        gap: 10px;
      }

      .saino-pwa-update-actions button {
        min-height: 46px;
        flex: 1;
        border: 0;
        border-radius: 24px;
        font: inherit;
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
        transition:
          transform .18s ease,
          opacity .18s ease,
          box-shadow .18s ease;
      }

      .saino-pwa-update-actions button:active {
        transform: scale(.96);
      }

      .saino-pwa-update-later {
        background: var(--saino-surface-muted, #eaf0eb);
        color: var(--saino-text, #24332e);
      }

      .saino-pwa-update-now {
        background: var(--saino-primary, #008f72);
        color: #fff;
        box-shadow: 0 5px 15px rgba(0,143,114,.22);
      }

      .saino-pwa-update-now:disabled {
        opacity: .65;
        cursor: wait;
      }

      @keyframes saino-logo-float {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(-5px); }
      }

      @keyframes saino-logo-pulse {
        0% {
          transform: scale(.92);
          opacity: .28;
        }
        100% {
          transform: scale(1.18);
          opacity: 0;
        }
      }

      @keyframes saino-dot-blink {
        0%, 100% { opacity: 1; }
        50% { opacity: .35; }
      }

      @media (prefers-reduced-motion: reduce) {
        .saino-pwa-update-backdrop,
        .saino-pwa-update-card,
        .saino-pwa-logo-wrap,
        .saino-pwa-logo-wrap::before,
        .saino-pwa-version-dot {
          animation: none !important;
          transition: none !important;
        }
      }

      @media (display-mode: standalone) {
        .saino-pwa-install {
          display: none !important;
        }
      }
    `;

    document.head.appendChild(style);
  }

  /* =====================================================
     INSTALL BUTTON
  ===================================================== */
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

    if (typeof global.SainoDialog?.alert === "function") {
      global.SainoDialog.alert(message, {
        confirmText: text("ठीक छ", "OK")
      });
      return;
    }

    if (typeof global.SainoApp?.showToast === "function") {
      global.SainoApp.showToast(message, "info");
    }
  }

  /* =====================================================
     UPDATE POPUP
  ===================================================== */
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
        aria-describedby="saino-pwa-update-description"
      >
        <div class="saino-pwa-logo-wrap">
          <img
            class="saino-pwa-update-logo"
            src="${APP_LOGO}"
            alt="Saino"
            width="76"
            height="76"
          >
        </div>

        <h2 id="saino-pwa-update-title">
          ${text("Saino अपडेट उपलब्ध छ", "Saino update available")}
        </h2>

        <p id="saino-pwa-update-description">
          ${text(
            "Saino को नयाँ संस्करण तयार छ। नयाँ सुविधा र सुधार प्राप्त गर्न अहिले अपडेट गर्नुहोस्। तपाईंले पछि पनि अपडेट गर्न सक्नुहुन्छ।",
            "A new version of Saino is ready. Update now to receive the latest improvements and features. You can also update later."
          )}
        </p>

        <div class="saino-pwa-version" data-pwa-version hidden>
          <span class="saino-pwa-version-dot"></span>
          <span data-pwa-version-label></span>
        </div>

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
      .addEventListener("click", hideUpdatePopup);

    updatePanel.querySelector("[data-pwa-reload]")
      .addEventListener("click", applyUpdate);

    updatePanel.addEventListener("click", event => {
      if (event.target === updatePanel) {
        hideUpdatePopup();
      }
    });

    document.body.appendChild(updatePanel);
  }

  function showUpdatePopup(version) {
    if (applyingUpdate) return;

    // पुरानो Worker नियन्त्रणमा नभएसम्म Update Popup नदेखाउने।
    if (!navigator.serviceWorker?.controller) return;

    updateAvailable = true;

    if (version) {
      updateVersion = String(version).slice(0, 30);
    }

    createUpdatePopup();

    const versionWrap = updatePanel.querySelector("[data-pwa-version]");
    const versionLabel = updatePanel.querySelector("[data-pwa-version-label]");

    if (updateVersion) {
      versionLabel.textContent = "Version " + updateVersion;
      versionWrap.hidden = false;
    }

    updatePanel.classList.add("is-visible");
  }

  function hideUpdatePopup() {
    if (!updatePanel || applyingUpdate) return;

    updatePanel.classList.remove("is-visible");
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

  /* =====================================================
     SERVICE WORKER REGISTRATION
  ===================================================== */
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
          checkWaitingWorker();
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

  async function discoverRegistration() {
    if (!("serviceWorker" in navigator)) return null;

    try {
      const existing = await navigator.serviceWorker.getRegistration("/");

      if (existing) {
        attachRegistration(existing);
        return existing;
      }

      // Registration सुरु हुन बाँकी भए active registration को प्रतीक्षा।
      const ready = await navigator.serviceWorker.ready;

      if (ready) {
        attachRegistration(ready);
        return ready;
      }
    } catch (error) {
      console.warn("Saino: Registration discovery failed:", error);
    }

    return null;
  }

  /* =====================================================
     WAIT FOR WAITING WORKER
  ===================================================== */
  function waitForWaitingWorker(reg) {
    return new Promise(resolve => {
      if (reg?.waiting) {
        resolve(reg.waiting);
        return;
      }

      let finished = false;
      let timeoutId = null;

      const complete = worker => {
        if (finished) return;

        finished = true;

        if (timeoutId !== null) {
          global.clearTimeout(timeoutId);
        }

        if (reg?.installing) {
          reg.installing.removeEventListener(
            "statechange",
            onStateChange
          );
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
        reg.installing.addEventListener(
          "statechange",
          onStateChange
        );
      }

      timeoutId = global.setTimeout(() => {
        complete(reg?.waiting || null);
      }, 30000);
    });
  }

  /* =====================================================
     APPLY UPDATE
  ===================================================== */
  async function applyUpdate() {
    if (applyingUpdate) return;

    applyingUpdate = true;

    setUpdateButtonBusy(
      true,
      text("अपडेट तयार हुँदैछ…", "Preparing update…")
    );

    try {
      if (!registration) {
        registration = await discoverRegistration();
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
        text(
          "नयाँ संस्करण सक्रिय हुँदैछ…",
          "Activating update…"
        )
      );

      waitingWorker.postMessage({
        type: "SAINO_SKIP_WAITING"
      });

      // नयाँ Worker controller बनेपछि controllerchange ले reload गर्छ।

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

  /* =====================================================
     SERVICE WORKER EVENTS
  ===================================================== */
  function listenForServiceWorkerUpdates() {
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker.addEventListener("message", event => {
      const message = event.data || {};

      if (message.type === "SAINO_UPDATE_READY") {
        const source = event.source;

        discoverRegistration().then(reg => {
          if (!reg) return;

          attachRegistration(reg);

          // Worker install सन्देश आएको क्षणमा waiting नहुन सक्छ।
          // त्यसैले Registration बाट वास्तविक waiting अवस्था जाँच्ने।
          if (reg.waiting) {
            showUpdatePopup(message.version);
            return;
          }

          if (source && reg.installing) {
            reg.installing.addEventListener("statechange", () => {
              if (reg.waiting) {
                showUpdatePopup(message.version);
              }
            });
          }
        });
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

    discoverRegistration();

    // एप फेरि foreground मा आउँदा waiting update जाँच।
    global.addEventListener("pageshow", () => {
      discoverRegistration().then(checkWaitingWorker);
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        discoverRegistration().then(checkWaitingWorker);
      }
    });
  }

  /* =====================================================
     INSTALL EVENTS
  ===================================================== */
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

  /* =====================================================
     INITIALIZE
  ===================================================== */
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
