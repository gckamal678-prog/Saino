
/* SAINO — Welcome Screen UI only.
   Authentication decisions belong exclusively to app.js. */
(function () {
  "use strict";

  if (window.SainoWelcome || !document.body) return;

  const SPLASH_DURATION = 1500;

  let overlay = null;
  let dismissed = false;
  let splashTimer = null;
  let removeTimer = null;

  function splashMarkup() {
    return `
      <div class="saino-welcome-content"
           role="status" aria-live="polite">
        <div class="saino-welcome-flag">🇳🇵</div>
        <img class="saino-welcome-logo"
             src="assets/images/saino-logo-512.png"
             alt="साइनो — नेपाली मन, नेपाली संग">
        <div class="saino-splash-loading">
          <span class="saino-splash-dots">
            <span></span><span></span><span></span>
          </span>
          <span>साइनो खुल्दैछ…</span>
        </div>
      </div>
    `;
  }

  function welcomeMarkup() {
    return `
      <section class="saino-welcome-content"
               aria-label="Saino मा स्वागत छ">
        <div class="saino-welcome-flag">🇳🇵</div>
        <img class="saino-welcome-logo"
             src="assets/images/saino-logo-512.png"
             alt="साइनो — नेपाली मन, नेपाली संग">
        <p class="saino-welcome-description">
          टाढा भएका आफ्ना मान्छेसँग नजिक बनौँ।
          बोलौँ, जोडिऔँ र नयाँ साइनो बनाऔँ।
        </p>
        <div class="saino-welcome-actions">
          <button class="saino-welcome-start"
                  type="button"
                  data-saino-welcome-enter>
            साइनो सुरु गरौँ →
          </button>
          <button class="saino-welcome-skip"
                  type="button"
                  data-saino-welcome-enter>
            लगइन / खाता खोल्नुहोस्
          </button>
        </div>
        <p class="saino-welcome-bottom-note">
          आफ्नोपन जोड्ने डिजिटल चौतारी 🇳🇵
        </p>
      </section>
    `;
  }

  function dismiss() {
    if (!overlay) {
      dismissed = true;
      return;
    }

    dismissed = true;

    if (splashTimer) {
      window.clearTimeout(splashTimer);
      splashTimer = null;
    }

    if (removeTimer) {
      window.clearTimeout(removeTimer);
    }

    overlay.classList.add("is-leaving");

    removeTimer = window.setTimeout(() => {
      overlay?.remove();
      overlay = null;
      removeTimer = null;
    }, 480);
  }

  function showWelcome() {
    dismissed = false;

    if (overlay) return;

    overlay = document.createElement("div");
    overlay.className = "saino-welcome-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Saino welcome screen");
    overlay.innerHTML = splashMarkup();

    document.body.appendChild(overlay);

    overlay.addEventListener("click", event => {
      if (event.target.closest("[data-saino-welcome-enter]")) {
        window.SainoApp?.showLogin?.();
      }
    });

    splashTimer = window.setTimeout(() => {
      if (!dismissed && overlay) {
        overlay.innerHTML = welcomeMarkup();
      }
      splashTimer = null;
    }, SPLASH_DURATION);
  }

  window.SainoWelcome = Object.freeze({
    show: showWelcome,
    dismiss
  });
})();
