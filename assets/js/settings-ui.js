
"use strict";

/* =========================================================
   SAINO — SETTINGS UI
   Events | Actions | Store/Renderer Coordination
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoSettingsUI) return;

  const store = global.SainoSettingsStore;
  const view = global.SainoSettingsRenderers;

  if (!store || !view) {
    console.error("[Saino Settings] Store or Renderers not loaded.");
    return;
  }

  const auth = () => global.KSKSupabaseAuth;
  const push = () => global.KSKSupabasePush;
  const api = () => global.KSKSupabaseSettings;

  const overlayId = "saino-settings-overlay";

  const state = store.getState();
  const tr = (en, ne) =>
    global.KSKLanguage?.getLanguage?.() === "en" ? en : ne;

  const root = () => document.getElementById(overlayId);
  const content = () =>
    root()?.querySelector("[data-settings-content]");

  function notify(message, type = "success") {
    let host = document.querySelector(".saino-toast-container");

    if (!host) {
      host = document.createElement("div");
      host.className = "saino-toast-container";
      host.setAttribute("aria-live", "polite");
      document.body.appendChild(host);
    }

    const item = document.createElement("div");

    item.className =
      `saino-toast ${type === "error" ? "error" : "success"}`;

    item.textContent = String(message || "");
    host.appendChild(item);

    global.setTimeout(() => {
      item.remove();
      if (!host.childElementCount) host.remove();
    }, 3200);
  }

  function ensureOverlay() {
    return view.ensureOverlay();
  }

  function renderLoading() {
    const node = content();
    if (node) node.innerHTML = view.renderLoading();
  }

  function render() {
    if (
      !global.SainoAccountDeletionUI &&
      !document.querySelector(
        'script[data-saino-account-deletion-ui]'
      )
    ) {
      const script = document.createElement("script");

      script.src = "assets/js/account-deletion-ui.js";
      script.dataset.sainoAccountDeletionUi = "true";
      script.async = true;

      document.head.appendChild(script);
    }

    const overlay = root();

    if (!overlay || overlay.hidden) return;

    overlay.querySelectorAll("[data-settings-tab]").forEach(button => {
      const active = button.dataset.settingsTab === state.activeTab;

      button.classList.toggle("active", active);
      button.setAttribute("aria-current", active ? "page" : "false");
    });

    const node = content();
    if (!node) return;

    const ctx = {
      user: auth()?.getUser?.() || {},
      settings: state.settings || {},
      preferences: state.preferences || {},
      pushStatus: state.pushStatus,
      busy: state.busy,

      birthdaySettings: state.birthdaySettings,
      birthdayLoadError: state.birthdayLoadError,

      blockedUsers: state.blockedUsers,
      hiddenStories: state.hiddenStories,
      privacyListsLoading: state.privacyListsLoading,
      privacyListsError: state.privacyListsError,

      localDateString: store.localDateString,

      soundApiAvailable: Boolean(global.SainoNotificationSound),
      soundSettings:
        global.SainoNotificationSound?.getSettings?.() || {
          mode: "sound",
          message: {
            sound: "water-drop",
            customSoundAvailable: false
          },
          other: {
            sound: "water-drop",
            customSoundAvailable: false
          },
          soundOptions: []
        }
    };

    node.innerHTML = view.render(state.activeTab, ctx);

    if (state.activeTab === "about") {
      loadAppVersion(node);
    }
  }

  function loadAppVersion(node) {
    const versionNode = node.querySelector("[data-saino-app-version]");
    if (!versionNode) return;

    fetch(new URL("sw.js", document.baseURI), {
      cache: "no-store"
    })
      .then(response => {
        if (!response.ok) {
          throw new Error("Could not load app version.");
        }

        return response.text();
      })
      .then(source => {
        const match = source.match(
          /const\s+SAINO_APP_VERSION\s*=\s*["']([^"']+)["']/
        );

        if (!match) {
          throw new Error("App version was not found in sw.js.");
        }

        if (versionNode.isConnected) {
          versionNode.textContent = match[1];
        }
      })
      .catch(() => {
        if (versionNode.isConnected) {
          versionNode.textContent = tr(
            "Unavailable",
            "उपलब्ध छैन"
          );
        }
      });
  }

  async function loadSettings(expectedUserId = store.currentUserId()) {
    return store.loadSettings(expectedUserId);
  }

  async function loadPreferences(expectedUserId = store.currentUserId()) {
    return store.loadPreferences(expectedUserId);
  }

  function savePatch(section, patch) {
    return store.savePatch(section, patch);
  }

  async function refreshBirthdaySettings() {
    const result = await store.refreshBirthdaySettings();
    render();
    return result;
  }

  async function saveBirthdayPatch(patch, control) {
    if (!state.birthdaySettings) return;

    const expectedUserId = store.currentUserId();

    if (control) control.disabled = true;

    try {
      const result = await store.saveBirthdayPatch(patch);

      if (store.currentUserId() !== expectedUserId) return;

      if (result === false) return;

      notify(tr("Privacy saved.", "गोपनीयता सुरक्षित भयो।"));
      render();
    } catch (error) {
      if (store.currentUserId() !== expectedUserId) return;

      notify(
        error?.message ||
          tr("Could not save privacy.", "गोपनीयता सुरक्षित भएन।"),
        "error"
      );

      render();
    } finally {
      if (control?.isConnected) control.disabled = false;
    }
  }

  async function refreshPrivacyLists() {
    render();

    const result = await store.refreshPrivacyLists();

    render();
    return result;
  }

  async function refreshPushStatus() {
    const requestId = ++state.pushRequestId;
    const expectedUserId = store.currentUserId();

    const isCurrentRequest = () =>
      requestId === state.pushRequestId &&
      store.currentUserId() === expectedUserId;

    try {
      if (
        !global.isSecureContext ||
        !global.navigator?.serviceWorker ||
        !global.PushManager
      ) {
        if (!isCurrentRequest()) return;

        state.pushStatus = {
          ok: false,
          message: tr(
            "Web Push requires a secure browser connection.",
            "Web Push का लागि सुरक्षित ब्राउजर कनेक्सन आवश्यक छ।"
          )
        };

        render();
        return;
      }

      const registration =
        await global.navigator.serviceWorker.getRegistration();

      if (!isCurrentRequest()) return;

      if (!registration) {
        state.pushStatus = {
          ok: false,
          message: tr(
            "Push is not configured yet: this app has no registered Service Worker.",
            "Push सुविधा अझै जडान गरिएको छैन।"
          )
        };

        render();
        return;
      }

      const status = await push()?.getStatus?.();

      if (!isCurrentRequest()) return;

      state.pushStatus = status || {
        ok: false,
        message: tr(
          "Push notification service is unavailable.",
          "Push सूचना सेवा उपलब्ध छैन।"
        )
      };
    } catch (error) {
      if (!isCurrentRequest()) return;

      state.pushStatus = {
        ok: false,
        message: error?.message || tr(
          "Could not check notification status.",
          "सूचनाको अवस्था जाँच गर्न सकिएन।"
        )
      };
    }

    if (isCurrentRequest()) render();
  }

  async function togglePush() {
    if (state.busy || !state.pushStatus?.ok) return;

    state.busy = true;
    render();

    try {
      const subscribed = Boolean(state.pushStatus.data?.subscribed);

      const result = subscribed
        ? await push()?.disable?.()
        : await push()?.enable?.();

      if (!result?.ok) {
        throw new Error(
          result?.message ||
          tr(
            "Could not update push notifications.",
            "Push सूचना परिवर्तन भएन।"
          )
        );
      }

      notify(
        subscribed
          ? tr("Push notifications disabled.", "Push सूचना बन्द भयो।")
          : tr("Push notifications enabled.", "Push सूचना चालु भयो।")
      );

      await refreshPushStatus();
    } catch (error) {
      notify(
        error?.message || tr("Something went wrong.", "केही समस्या भयो।"),
        "error"
      );
    } finally {
      state.busy = false;
      render();
    }
  }

  async function savePreference(section, key, value, control) {
    if (control) control.disabled = true;

    try {
      await store.savePreference(section, key, value);

      if (store.currentUserId() !== state.userId) return;

      notify(tr("Setting saved.", "सेटिङ सुरक्षित भयो।"));

      if (
        section === "notifications" &&
        (
          key === "quiet_hours_enabled" ||
          key === "in_app_sound_enabled" ||
          key === "in_app_vibration_enabled"
        )
      ) {
        render();
      }
    } catch (error) {
      if (store.currentUserId() !== state.userId) return;

      notify(
        error?.message ||
          tr("Could not save setting.", "सेटिङ सुरक्षित भएन।"),
        "error"
      );

      render();
    } finally {
      if (control?.isConnected) control.disabled = false;
    }
  }

  async function handlePasswordSubmit(event) {
    const form = event.target.closest(
      "[data-settings-password-form]"
    );

    if (!form) return;

    event.preventDefault();

    const currentPassword =
      form.elements.currentPassword.value;

    const newPassword =
      form.elements.newPassword.value;

    const confirmPassword =
      form.elements.confirmPassword.value;

    const submitButton =
      form.querySelector('[type="submit"]');

    if (newPassword.length < 8) {
      notify("New password must be at least 8 characters.", "error");
      return;
    }

    if (newPassword !== confirmPassword) {
      notify("New passwords do not match.", "error");
      return;
    }

    if (currentPassword === newPassword) {
      notify("New password must be different.", "error");
      return;
    }

    if (!auth()?.changePassword) {
      notify("Password service is unavailable.", "error");
      return;
    }

    if (submitButton) submitButton.disabled = true;

    try {
      await auth().changePassword(currentPassword, newPassword);

      notify("Password updated successfully.");
      form.reset();
    } catch (error) {
      console.error(
        "[Saino Settings] Password update failed:",
        error
      );

      notify(
        error?.message || "Unable to update password.",
        "error"
      );
    } finally {
      if (submitButton?.isConnected) {
        submitButton.disabled = false;
      }
    }
  }

  async function handleChange(event) {
    const target = event.target;
    if (!target?.closest) return;

    const pref = target.closest("[data-pref-section]");

    if (pref) {
      const section = pref.dataset.prefSection;
      const key = pref.dataset.prefKey;

      if (section === "legacy-chat") {
        const previous = state.settings.chat.enterToSend;

        try {
          await savePatch("chat", {
            enterToSend: pref.checked
          });

          notify(
            tr(
              "Chat preference saved.",
              "च्याट प्राथमिकता सुरक्षित भयो।"
            )
          );
        } catch (error) {
          state.settings.chat.enterToSend = previous;
          render();
          notify(error.message, "error");
        }

        return;
      }

      if (section === "legacy-birthday") {
        await saveBirthdayPatch(
          { showBirthYear: pref.checked },
          pref
        );
        return;
      }

      if (!store.PREFERENCE_METHODS[section] || !key) return;

      let value;

      if (pref.type === "checkbox") {
        value = pref.checked;
      } else if (key === "disappearing_messages_seconds") {
        value = Number(pref.value);

        if (![0, 86400, 604800, 7776000].includes(value)) return;
      } else if (
        key === "quiet_hours_start" ||
        key === "quiet_hours_end"
      ) {
        if (!/^\d{2}:\d{2}$/.test(pref.value)) return;
        value = `${pref.value}:00`;
      } else if (key === "quiet_hours_timezone") {
        value = pref.value.trim();

        if (!value || value.length > 80) {
          notify(
            tr("Enter a valid timezone.", "सही समय क्षेत्र लेख्नुहोस्।"),
            "error"
          );
          return;
        }
      } else {
        value = pref.value;
      }

      await savePreference(section, key, value, pref);
      return;
    }

    const themeInput = target.closest("[data-settings-theme]");

    if (themeInput) {
      const previous = state.settings.general.theme;
      const next = store.validTheme(themeInput.value);

      state.settings.general.theme = next;
      store.applyTheme(next);

      try {
        await savePatch("general", { theme: next });
        notify(tr("Theme saved.", "थिम सुरक्षित भयो।"));
      } catch (error) {
        state.settings.general.theme = previous;
        store.applyTheme(previous);

        notify(
          error.message ||
            tr("Could not save theme.", "थिम सुरक्षित भएन।"),
          "error"
        );

        render();
      }

      return;
    }

    const birthdayDate =
      target.closest("[data-settings-birthday-date]");

    if (birthdayDate) {
      const value = birthdayDate.value;
      if (!value) return;

      if (value > store.localDateString()) {
        notify(
          tr(
            "Date of birth cannot be in the future.",
            "जन्ममिति भविष्यको हुन मिल्दैन।"
          ),
          "error"
        );

        birthdayDate.value =
          state.birthdaySettings?.dateOfBirth || "";

        return;
      }

      await saveBirthdayPatch({ dateOfBirth: value }, birthdayDate);
      return;
    }

    const birthdayVisibility =
      target.closest("[data-settings-birthday-visibility]");

    if (birthdayVisibility) {
      if (
        !["only_me", "friends", "public"].includes(
          birthdayVisibility.value
        )
      ) return;

      await saveBirthdayPatch(
        { birthdayVisibility: birthdayVisibility.value },
        birthdayVisibility
      );

      return;
    }

    const languageInput =
      target.closest("[data-settings-language]");

    if (languageInput) {
      const value = languageInput.value;

      if (!["ne", "en"].includes(value)) return;

      const previous = state.settings.general.language;

      global.KSKLanguage?.setLanguage?.(value);

      try {
        await savePatch("general", { language: value });

        notify(tr("Language saved.", "भाषा सुरक्षित भयो।"));
      } catch (error) {
        state.settings.general.language = previous;

        if (previous) {
          global.KSKLanguage?.setLanguage?.(previous);
        }

        notify(
          error.message ||
            tr("Could not save language.", "भाषा सुरक्षित भएन।"),
          "error"
        );
      }

      render();
      return;
    }

    const chatFontSize =
      target.closest("[data-settings-chat-font-size]");

    if (chatFontSize) {
      const previous = state.settings.chat.fontSize;

      const next = ["small", "normal", "large"].includes(
        chatFontSize.value
      ) ? chatFontSize.value : "normal";

      state.settings.chat.fontSize = next;
      store.applyChatPreferences(next);

      try {
        await savePatch("chat", { fontSize: next });

        notify(tr("Text size saved.", "अक्षरको आकार सुरक्षित भयो।"));
      } catch (error) {
        state.settings.chat.fontSize = previous;
        store.applyChatPreferences(previous);

        notify(error.message, "error");
        render();
      }
    }
  }

  async function handleSoundSettingsChange(event) {
    const target = event.target;
    const soundApi = global.SainoNotificationSound;

    const modeInput =
      target.closest?.("[data-settings-sound-mode]");

    if (modeInput) {
      try {
        if (!soundApi?.setMode) {
          throw new Error("Sound service unavailable.");
        }

        soundApi.setMode(modeInput.value);
        render();

        notify(
          tr(
            "Notification preference saved.",
            "सूचना प्राथमिकता सुरक्षित भयो।"
          )
        );
      } catch (error) {
        notify(error.message, "error");
        render();
      }

      return;
    }

    const soundInput =
      target.closest?.("[data-settings-sound]");

    if (soundInput) {
      const category =
        soundInput.dataset.soundCategory === "message"
          ? "message"
          : "other";

      try {
        if (!soundApi?.setSound) {
          throw new Error("Sound service unavailable.");
        }

        soundApi.setSound(soundInput.value, category);
        render();

        if (soundApi.getSettings?.().mode === "sound") {
          const played = await soundApi.preview(category);

          if (!played) {
            notify(
              tr(
                "Sound saved, but preview could not play.",
                "आवाज सुरक्षित भयो, तर Preview बजेन।"
              ),
              "error"
            );
            return;
          }
        }

        notify(tr("Sound saved.", "आवाज सुरक्षित भयो।"));
      } catch (error) {
        notify(
          error.message ||
            tr("Could not save sound.", "आवाज सुरक्षित भएन।"),
          "error"
        );

        render();
      }

      return;
    }

    const fileInput =
      target.closest?.("[data-settings-custom-sound]");

    if (!fileInput) return;

    const file = fileInput.files?.[0];
    if (!file) return;

    const category =
      fileInput.dataset.soundCategory === "message"
        ? "message"
        : "other";

    if (!soundApi?.setCustomSound) {
      notify(
        tr("Sound service is unavailable.", "आवाज सेवा उपलब्ध छैन।"),
        "error"
      );

      fileInput.value = "";
      return;
    }

    fileInput.disabled = true;

    try {
      await soundApi.setCustomSound(file, category);

      const played = await soundApi.preview(category);

      notify(
        played
          ? tr(
              "Your custom sound was saved.",
              "आफ्नो आवाज सुरक्षित भयो।"
            )
          : tr(
              "Your sound was saved, but preview could not play.",
              "आवाज सुरक्षित भयो, तर Preview बजेन।"
            ),
        played ? "success" : "error"
      );

      render();
    } catch (error) {
      notify(
        error.message ||
          tr("Could not save custom sound.", "आफ्नो आवाज सुरक्षित भएन।"),
        "error"
      );

      if (fileInput.isConnected) {
        fileInput.disabled = false;
        fileInput.value = "";
      }
    }
  }

  async function handleClick(event) {
    const passwordToggle = event.target.closest(
      "[data-password-toggle]"
    );

    if (passwordToggle) {
      const inputId = passwordToggle.dataset.passwordToggle;
      const input = document.getElementById(inputId);

      if (input) {
        const show = input.type === "password";

        input.type = show ? "text" : "password";

        passwordToggle.setAttribute(
          "aria-label",
          show ? "Hide password" : "Show password"
        );
      }

      return;
    }

    const tabButton = event.target.closest("[data-settings-tab]");

    if (tabButton) {
      state.activeTab = tabButton.dataset.settingsTab;

      render();

      if (state.activeTab === "notifications") {
        state.pushStatus = null;
        render();
        refreshPushStatus();
      } else if (state.activeTab === "privacy") {
        refreshBirthdaySettings();
        refreshPrivacyLists();
      }

      return;
    }

    const actionButton =
      event.target.closest("[data-settings-action]");

    if (!actionButton) return;

    const action = actionButton.dataset.settingsAction;

    if (action === "reload-privacy-lists") {
      refreshPrivacyLists();
      return;
    }

    if (
      action === "unblock-user" ||
      action === "unhide-story"
    ) {
      if (state.busy) return;

      const targetId = actionButton.dataset.targetUserId;
      if (!targetId) return;

      state.busy = true;
      actionButton.disabled = true;

      try {
        if (action === "unblock-user") {
          await api().unblockUser(targetId);

          notify(tr("User unblocked.", "प्रयोगकर्ता Unblock भयो।"));
        } else {
          await api().unhideStoryFromUser(targetId);

          notify(
            tr("Story is visible again.", "Story फेरि देखिने भयो।")
          );
        }

        await refreshPrivacyLists();
      } catch (error) {
        notify(
          error?.message ||
            tr(
              "Could not update privacy list.",
              "गोपनीयता सूची परिवर्तन गर्न सकिएन।"
            ),
          "error"
        );
      } finally {
        state.busy = false;

        if (actionButton.isConnected) {
          actionButton.disabled = false;
        }
      }

      return;
    }

    if (action === "close") {
      close();
      return;
    }

    if (action === "logout") {
      if (state.busy) return;

      const confirmed = await global.SainoDialog.confirm(
        tr(
          "Are you sure you want to log out?",
          "के तपाईं लगआउट गर्न निश्चित हुनुहुन्छ?"
        ),
        {
          danger: true,
          confirmText: tr("Log out", "लगआउट"),
          cancelText: tr("Cancel", "रद्द गर्नुहोस्")
        }
      );

      if (!confirmed) return;

      if (!auth()?.signOut) {
        notify(
          tr(
            "Sign-out service is unavailable.",
            "लगआउट सेवा उपलब्ध छैन।"
          ),
          "error"
        );
        return;
      }

      state.busy = true;
      actionButton.disabled = true;

      try {
        await auth().signOut();
        close();
      } catch (error) {
        notify(
          error.message ||
            tr("Could not log out.", "लगआउट हुन सकेन।"),
          "error"
        );
      } finally {
        state.busy = false;
      }

      return;
    }

    if (action === "logout-everywhere") {
      if (state.busy) return;

      const confirmed = await global.SainoDialog.confirm(
        tr(
          "This will sign out your account from all devices. Continue?",
          "यसले तपाईंको खाता सबै डिभाइसबाट लगआउट गर्नेछ। अगाडि बढ्ने?"
        ),
        {
          danger: true,
          confirmText: tr("Log out everywhere", "सबैबाट लगआउट"),
          cancelText: tr("Cancel", "रद्द गर्नुहोस्")
        }
      );

      if (!confirmed) return;

      if (!auth()?.signOutEverywhere) {
        notify(
          tr(
            "Global sign-out service is unavailable.",
            "सबै डिभाइसबाट लगआउट गर्ने सेवा उपलब्ध छैन।"
          ),
          "error"
        );
        return;
      }

      state.busy = true;
      actionButton.disabled = true;

      try {
        await auth().signOutEverywhere();
        close();
      } catch (error) {
        notify(
          error.message ||
            tr(
              "Could not sign out from all devices.",
              "सबै डिभाइसबाट लगआउट गर्न सकिएन।"
            ),
          "error"
        );
      } finally {
        state.busy = false;
      }

      return;
    }

    if (action === "choose-custom-sound") {
      const category =
        actionButton.dataset.soundCategory === "message"
          ? "message"
          : "other";

      const input = root()?.querySelector(
        `[data-settings-custom-sound][data-sound-category="${category}"]`
      );

      if (input && !input.disabled) {
        input.value = "";
        input.click();
      }

      return;
    }

    if (action === "remove-custom-sound") {
      const category =
        actionButton.dataset.soundCategory === "message"
          ? "message"
          : "other";

      const soundApi = global.SainoNotificationSound;

      try {
        if (!soundApi?.removeCustomSound) {
          throw new Error("Custom sound service unavailable.");
        }

        await soundApi.removeCustomSound(category);

        notify(
          tr("Custom sound removed.", "आफ्नो आवाज हटाइयो।")
        );

        render();
      } catch (error) {
        notify(
          error.message ||
            tr("Could not remove sound.", "आवाज हटाउन सकिएन।"),
          "error"
        );
      }

      return;
    }

    if (action === "preview-sound") {
      const category =
        actionButton.dataset.soundCategory === "message"
          ? "message"
          : "other";

      try {
        const played =
          await global.SainoNotificationSound?.preview?.(category);

        if (!played) {
          notify(
            tr("Preview could not play.", "Preview बज्न सकेन।"),
            "error"
          );
        }
      } catch (error) {
        notify(
          error.message ||
            tr("Preview failed.", "Preview असफल भयो।"),
          "error"
        );
      }

      return;
    }

    if (action === "toggle-push") {
      togglePush();
      return;
    }

    if (action === "open-profile") {
      close();
      global.SainoProfileUI?.open?.();
      return;
    }

    if (action === "reset-password") {
      const email = auth()?.getUser?.()?.email || "";

      if (!email || !auth()?.resetPassword) {
        notify(
          tr(
            "Account email is unavailable.",
            "खाताको इमेल उपलब्ध छैन।"
          ),
          "error"
        );
        return;
      }

      actionButton.disabled = true;

      try {
        await auth().resetPassword(email);

        notify(
          tr(
            "Password reset link sent to your email.",
            "पासवर्ड परिवर्तन लिंक इमेलमा पठाइयो।"
          )
        );
      } catch (error) {
        notify(
          error.message ||
            tr(
              "Could not send password reset link.",
              "पासवर्ड परिवर्तन लिंक पठाउन सकिएन।"
            ),
          "error"
        );
      } finally {
        if (actionButton.isConnected) {
          actionButton.disabled = false;
        }
      }
    }
  }

  async function open(requestedTab = "account") {
    const overlay = ensureOverlay();
    const expectedUserId = store.currentUserId();

    if (!expectedUserId) {
      notify(
        tr("Please sign in first.", "पहिले लगइन गर्नुहोस्।"),
        "error"
      );
      return;
    }

    const allowedTabs = [
      "account",
      "general",
      "notifications",
      "chat",
      "privacy",
      "security",
      "about"
    ];

    state.activeTab = allowedTabs.includes(requestedTab)
      ? requestedTab
      : "account";

    overlay.hidden = false;
    document.body.classList.add("saino-settings-open");

    if (state.userId !== expectedUserId) {
      store.resetForUser(expectedUserId);
    }

    state.pushStatus = null;
    state.userId = expectedUserId;

    renderLoading();

    try {
      const loaded = await loadSettings(expectedUserId);

      if (!loaded || store.currentUserId() !== expectedUserId) return;

      render();

      await loadPreferences(expectedUserId);

      if (store.currentUserId() !== expectedUserId) return;

      render();

      if (state.activeTab === "notifications") {
        refreshPushStatus();
      } else if (state.activeTab === "privacy") {
        refreshBirthdaySettings();
        refreshPrivacyLists();
      }
    } catch (error) {
      if (store.currentUserId() !== expectedUserId) return;

      const node = content();

      if (node) {
        node.innerHTML = `
          <div class="saino-settings-error">
            ${String(error.message || tr(
              "Could not load settings.",
              "सेटिङ लोड गर्न सकिएन।"
            )).replace(/[&<>"']/g, char => ({
              "&": "&amp;",
              "<": "&lt;",
              ">": "&gt;",
              '"': "&quot;",
              "'": "&#39;"
            })[char])}
          </div>
        `;
      }
    }
  }

  function close() {
    const overlay = root();

    if (overlay) overlay.hidden = true;

    document.body.classList.remove("saino-settings-open");
  }

  function handleKeydown(event) {
    if (event.key === "Escape" && root() && !root().hidden) {
      close();
      return;
    }

    if (
      event.key !== "Enter" ||
      event.shiftKey ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey ||
      event.isComposing
    ) return;

    const target = event.target;

    if (
      !target?.matches?.("textarea[name='message']") ||
      !target.closest("[data-saino-message-form]") ||
      state.settings.chat?.enterToSend !== true
    ) return;

    event.preventDefault();

    const form = target.closest("form");
    const submitButton = form?.querySelector('button[type="submit"]');

    if (form && !submitButton?.disabled) {
      if (typeof form.requestSubmit === "function") {
        form.requestSubmit();
      } else {
        submitButton?.click();
      }
    }
  }

  function handleDocumentClick(event) {
    const overlay = root();

    if (overlay && event.target === overlay) close();
  }

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("click", handleClick);
  document.addEventListener("change", handleChange);
  document.addEventListener("change", handleSoundSettingsChange);
  document.addEventListener("submit", handlePasswordSubmit);
  document.addEventListener("keydown", handleKeydown);

  global.addEventListener("saino:app-ready", () => {
    const nextUserId = store.currentUserId();

    if (nextUserId !== state.userId) {
      store.resetForUser(nextUserId);

      if (nextUserId) {
        loadSettings(nextUserId)
          .then(async loaded => {
            if (!loaded) return;

            await loadPreferences(nextUserId);
          })
          .then(() => {
            if (
              root() &&
              !root().hidden &&
              store.currentUserId() === nextUserId
            ) {
              render();
            }
          })
          .catch(error => {
            console.warn(
              "Saino settings could not be loaded:",
              error
            );
          });
      }
    }
  });

  global.addEventListener("ksk:theme-change", event => {
    const theme = event.detail?.theme;

    if (theme && state.settings.general) {
      state.settings.general.theme = store.validTheme(theme);
    }

    if (
      root() &&
      !root().hidden &&
      state.activeTab === "general"
    ) {
      render();
    }
  });

  global.addEventListener("saino:language-change", () => {
    const navButton = document.querySelector(
      "[data-saino-settings-open]"
    );

    if (navButton) {
      navButton.textContent = tr("Settings", "सेटिङ्स");
      navButton.setAttribute(
        "aria-label",
        tr("Open settings", "सेटिङ्स खोल्नुहोस्")
      );
    }

    if (root() && !root().hidden) render();
  });

  global.SainoSettingsUI = Object.freeze({
    open,
    close,

    getSettings: store.getSettings,
    getPreferences: store.getPreferences
  });

})(window);
