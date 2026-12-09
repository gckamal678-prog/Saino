"use strict";

/* =========================================================
   SAINO — SUPABASE AUTHENTICATION
   Signup + Login + Email Verification + Password Recovery
   Signup metadata aligned with public.handle_new_user()
========================================================= */

(function (global) {
  "use strict";

  if (global.KSKSupabaseAuth) return;

  const SUPABASE_URL =
    "https://sacyjxnobzunrwzxhwjs.supabase.co";

  const SUPABASE_PUBLISHABLE_KEY =
    "sb_publishable_IikjX5V1uUuhVuCUt569nw_ORYE5cQH";

  const SDK_URL =
    "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";

  const PANEL_ID = "ksk-supabase-auth-panel";
  const STYLE_ID = "ksk-supabase-auth-style";

  let client = null;
  let session = null;
  let sdkPromise = null;
  let clientInitializationPromise = null;
  let initializationPromise = null;
  let observer = null;
  let currentMode = "login";
  let recoveryMode = false;

  function t(ne, en) {
    return global.KSKLanguage?.getLanguage?.() === "en"
      ? en
      : ne;
  }

  function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[c]);
  }

  function isVerified(user) {
    return Boolean(
      user?.email_confirmed_at ||
      user?.confirmed_at
    );
  }

  function isAuthenticated() {
    return Boolean(
      !recoveryMode &&
      session?.user &&
      isVerified(session.user)
    );
  }

  function getSettingsBody() {
    return document.getElementById("settingsBody");
  }

  function isAccountOpen() {
    return global.KSKSettingsUI?.getActiveSection?.() === "account";
  }

  function getErrorMessage(error) {
    return String(error?.message || t(
      "अनुरोध पूरा हुन सकेन। फेरि प्रयास गर्नुहोस्।",
      "The request could not be completed. Please try again."
    ));
  }

  function getEmail(form) {
    return String(new FormData(form).get("email") || "")
      .trim()
      .toLowerCase();
  }

  function getPassword(form) {
    return String(new FormData(form).get("password") || "");
  }

  function getSignupProfile(form) {
    const data = new FormData(form);

    return {
      first_name: String(data.get("first_name") || "").trim(),
      last_name: String(data.get("last_name") || "").trim(),
      birth_date: String(data.get("birth_date") || "").trim(),
      gender: String(data.get("gender") || "").trim(),
      location: String(data.get("location") || "").trim()
    };
  }

  function getTodayDate() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
  }

  function setStatus(message, type = "info") {
    const status = document.querySelector(
      `#${PANEL_ID} [data-auth-status]`
    );

    if (!status) return;

    status.textContent = message;
    status.dataset.type = type;
    status.hidden = !message;
  }

  function setBusy(busy) {
    const panel = document.getElementById(PANEL_ID);
    if (!panel) return;

    panel.querySelectorAll("button,input,select").forEach(element => {
      element.disabled = Boolean(busy);
    });
  }

  function notify(message, type = "info") {
    if (typeof global.KSKToast?.show === "function") {
      global.KSKToast.show(message, type);
    } else {
      console.info(message);
    }
  }

  function dispatchAuthChange() {
    global.dispatchEvent(new CustomEvent(
      "ksk:auth-change",
      {
        detail: {
          user: isAuthenticated() ? session.user : null,
          recoveryMode
        }
      }
    ));
  }

  /* =======================================================
     LOAD SUPABASE SDK
  ======================================================= */

  function loadSDK() {
    if (global.supabase?.createClient) {
      return Promise.resolve(global.supabase);
    }

    if (sdkPromise) return sdkPromise;
     
    sdkPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");

      script.src = SDK_URL;
      script.async = true;

      script.onload = () => {
        if (global.supabase?.createClient) {
          resolve(global.supabase);
        } else {
          reject(new Error("Supabase SDK उपलब्ध भएन।"));
        }
      };

      script.onerror = () => {
        sdkPromise = null;

        reject(new Error(
          "Supabase SDK लोड भएन। इन्टरनेट जाँच गर्नुहोस्।"
        ));
      };

      document.head.appendChild(script);
    });

    return sdkPromise;
  }

  /* =======================================================
     VALIDATE SIGNUP PROFILE
     Exact keys required by public.handle_new_user()
  ======================================================= */

  function validateSignupProfile(profile) {
    const data = profile && typeof profile === "object"
      ? profile
      : {};

    const firstName = String(data.first_name || "").trim();
    const lastName = String(data.last_name || "").trim();
    const birthDate = String(data.birth_date || "").trim();
    const gender = String(data.gender || "").trim();
    const location = String(data.location || "").trim();

    if (!firstName || !lastName) {
      throw new Error(t(
        "नाम र थर अनिवार्य छन्।",
        "First name and last name are required."
      ));
    }

    if (firstName.length > 60 || lastName.length > 60) {
      throw new Error(t(
        "नाम र थर बढीमा ६० अक्षरका हुनुपर्छ।",
        "First name and last name must be 60 characters or fewer."
      ));
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      throw new Error(t(
        "सही जन्ममिति छान्नुहोस्।",
        "Enter a valid date of birth."
      ));
    }

    const parts = birthDate.split("-").map(Number);

    const parsedDate = new Date(Date.UTC(
      parts[0],
      parts[1] - 1,
      parts[2]
    ));

    const validDate =
      parsedDate.getUTCFullYear() === parts[0] &&
      parsedDate.getUTCMonth() === parts[1] - 1 &&
      parsedDate.getUTCDate() === parts[2];

    if (!validDate) {
      throw new Error(t(
        "जन्ममिति मान्य छैन।",
        "The date of birth is invalid."
      ));
    }

    const today = new Date();

    const todayUTC = Date.UTC(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    );

    if (parsedDate.getTime() > todayUTC) {
      throw new Error(t(
        "जन्ममिति भविष्यको हुन सक्दैन।",
        "Date of birth cannot be in the future."
      ));
    }

    if (
      gender &&
      !["पुरुष", "महिला", "अन्य"].includes(gender)
    ) {
      throw new Error(t(
        "लिङ्गको विकल्प मान्य छैन।",
        "The selected gender is invalid."
      ));
    }

    if (location.length > 100) {
      throw new Error(t(
        "स्थान बढीमा १०० अक्षरको हुनुपर्छ।",
        "Location must be 100 characters or fewer."
      ));
    }

    return {
      first_name: firstName,
      last_name: lastName,
      birth_date: birthDate,
      gender: gender || null,
      location: location || ""
    };
  }

  /* =======================================================
     SIGN UP
     Sends exact metadata keys to the database trigger.
  ======================================================= */

  async function signUp(email, password, profile = {}) {
    const api = await initializeClient();

    const normalizedEmail = String(email || "")
      .trim()
      .toLowerCase();

    const passwordValue = String(password || "");

    if (
      !normalizedEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      throw new Error(t(
        "सही इमेल ठेगाना राख्नुहोस्।",
        "Enter a valid email address."
      ));
    }

    if (passwordValue.length < 6 || passwordValue.length > 128) {
      throw new Error(t(
        "पासवर्ड ६ देखि १२८ अक्षरको हुनुपर्छ।",
        "Password must be between 6 and 128 characters."
      ));
    }

    const metadata = validateSignupProfile(profile);

    const result = await api.auth.signUp({
      email: normalizedEmail,
      password: passwordValue,
      options: {
        data: metadata,
        emailRedirectTo:
          global.location.origin + global.location.pathname
      }
    });

    if (result.error) throw result.error;

    session = result.data?.session || null;

    if (session && !isVerified(result.data?.user)) {
      await api.auth.signOut();
      session = null;
    }

    recoveryMode = false;

    return {
      user: result.data?.user || null,
      session,
      confirmationRequired: !isVerified(result.data?.user)
    };
  }

  /* =======================================================
     SIGN IN
  ======================================================= */

  async function signIn(email, password) {
    const api = await initializeClient();

    const result = await api.auth.signInWithPassword({
      email,
      password
    });

    if (result.error) throw result.error;

    const user = result.data?.user;
    const newSession = result.data?.session;

    if (!isVerified(user)) {
      await api.auth.signOut();
      session = null;

      throw new Error(t(
        "तपाईंको इमेल पुष्टि भएको छैन। इमेलमा आएको Confirmation Link खोल्नुहोस्।",
        "Your email is not verified. Open the confirmation link sent to your email."
      ));
    }

    if (!newSession) {
      throw new Error(t(
        "Login Session प्राप्त भएन। फेरि प्रयास गर्नुहोस्।",
        "Login session was not received. Please try again."
      ));
    }

    session = newSession;
    recoveryMode = false;

    dispatchAuthChange();

    return { user, session };
  }


  /* =======================================================
     TWO-FACTOR AUTHENTICATION — TOTP
  ======================================================= */

  async function getMFAStatus() {
    const api = await initializeClient();

    if (!isAuthenticated()) {
      throw new Error(t(
        "पहिले लगइन गर्नुहोस्।",
        "Please sign in first."
      ));
    }

    const [factorsResult, assuranceResult] = await Promise.all([
      api.auth.mfa.listFactors(),
      api.auth.mfa.getAuthenticatorAssuranceLevel()
    ]);

    if (factorsResult.error) throw factorsResult.error;
    if (assuranceResult.error) throw assuranceResult.error;

    const factors = factorsResult.data?.all || [];
    const totpFactors = factors.filter(
      factor => factor.factor_type === "totp"
    );

    return {
      enabled: totpFactors.some(
        factor => factor.status === "verified"
      ),
      factors: totpFactors.map(factor => ({
        id: factor.id,
        friendlyName: factor.friendly_name || "Authenticator",
        status: factor.status
      })),
      currentLevel: assuranceResult.data?.currentLevel || "aal1",
      nextLevel: assuranceResult.data?.nextLevel || "aal1"
    };
  }

  async function enrollMFA(friendlyName = "Saino Authenticator") {
    const api = await initializeClient();

    if (!isAuthenticated()) {
      throw new Error(t(
        "पहिले लगइन गर्नुहोस्।",
        "Please sign in first."
      ));
    }

    const status = await getMFAStatus();

    if (status.enabled) {
      throw new Error(t(
        "Two-Factor Authentication पहिले नै सक्रिय छ।",
        "Two-Factor Authentication is already enabled."
      ));
    }

    const result = await api.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: String(friendlyName).slice(0, 80)
    });

    if (result.error) throw result.error;

    const factor = result.data;

    if (
      !factor?.id ||
      !factor?.totp?.qr_code ||
      !factor?.totp?.secret
    ) {
      throw new Error(t(
        "Authenticator setup विवरण प्राप्त भएन।",
        "Authenticator setup details were not received."
      ));
    }

    return {
      factorId: factor.id,
      qrCode: factor.totp.qr_code,
      secret: factor.totp.secret,
      uri: factor.totp.uri || ""
    };
  }

  async function verifyMFAEnrollment(factorId, code) {
    const api = await initializeClient();

    if (!isAuthenticated()) {
      throw new Error(t(
        "पहिले लगइन गर्नुहोस्।",
        "Please sign in first."
      ));
    }

    const cleanCode = String(code || "").replace(/\s/g, "");

    if (!/^\d{6}$/.test(cleanCode)) {
      throw new Error(t(
        "६ अङ्कको Authenticator Code राख्नुहोस्।",
        "Enter the 6-digit authenticator code."
      ));
    }

    if (!factorId) {
      throw new Error("Authenticator factor ID is missing.");
    }

    const challenge = await api.auth.mfa.challenge({
      factorId
    });

    if (challenge.error) throw challenge.error;

    const verification = await api.auth.mfa.verify({
      factorId,
      challengeId: challenge.data.id,
      code: cleanCode
    });

    if (verification.error) throw verification.error;

    const sessionResult = await api.auth.getSession();

    if (sessionResult.error) throw sessionResult.error;

    session = sessionResult.data?.session || session;

    dispatchAuthChange();

    return {
      verified: true,
      factorId
    };
  }

  async function verifyMFAChallenge(factorId, code) {
    const api = await initializeClient();

    const cleanCode = String(code || "").replace(/\s/g, "");

    if (!/^\d{6}$/.test(cleanCode)) {
      throw new Error(t(
        "६ अङ्कको Authenticator Code राख्नुहोस्।",
        "Enter the 6-digit authenticator code."
      ));
    }

    if (!factorId) {
      throw new Error("Authenticator factor ID is missing.");
    }

    const challenge = await api.auth.mfa.challenge({
      factorId
    });

    if (challenge.error) throw challenge.error;

    const verification = await api.auth.mfa.verify({
      factorId,
      challengeId: challenge.data.id,
      code: cleanCode
    });

    if (verification.error) throw verification.error;

    const sessionResult = await api.auth.getSession();

    if (sessionResult.error) throw sessionResult.error;

    session = sessionResult.data?.session || session;

    dispatchAuthChange();

    return {
      verified: true,
      session
    };
  }

  async function disableMFA(factorId) {
    const api = await initializeClient();

    if (!isAuthenticated()) {
      throw new Error(t(
        "पहिले लगइन गर्नुहोस्।",
        "Please sign in first."
      ));
    }

    if (!factorId) {
      throw new Error("Authenticator factor ID is missing.");
    }

    const result = await api.auth.mfa.unenroll({
      factorId
    });

    if (result.error) throw result.error;

    const sessionResult = await api.auth.getSession();

    if (sessionResult.error) throw sessionResult.error;

    session = sessionResult.data?.session || session;

    dispatchAuthChange();

    return true;
  }

   
  /* =======================================================
     SIGN OUT
  ======================================================= */

  async function signOut() {
    const api = await initializeClient();

    const result = await api.auth.signOut();

    if (result.error) throw result.error;

    session = null;
    recoveryMode = false;

    renderPanel(true);
    dispatchAuthChange();

    return true;
  }

         /* =======================================================
     SIGN OUT FROM ALL DEVICES
  ======================================================= */

  async function signOutEverywhere() {
    const api = await initializeClient();

    if (!isAuthenticated()) {
      throw new Error(t(
        "पहिले लगइन गर्नुहोस्।",
        "Please sign in first."
      ));
    }

    const result = await api.auth.signOut({
      scope: "global"
    });

    if (result.error) throw result.error;

    session = null;
    recoveryMode = false;

    renderPanel(true);
    dispatchAuthChange();

    return true;
  }
   
  /* =======================================================
     FORGOT PASSWORD
  ======================================================= */

  async function resetPassword(email) {
    const api = await initializeClient();

    const normalizedEmail = String(email || "")
      .trim()
      .toLowerCase();

    if (
      !normalizedEmail ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)
    ) {
      throw new Error(t(
        "सही इमेल ठेगाना राख्नुहोस्।",
        "Enter a valid email address."
      ));
    }

    const result = await api.auth.resetPasswordForEmail(
      normalizedEmail,
      {
        redirectTo: "https://saino.kamalgc.com.np/"
      }
    );

    if (result.error) throw result.error;

    return true;
  }
  /* =======================================================
     CHANGE PASSWORD
  ======================================================= */

  async function changePassword(currentPassword, newPassword) {
    const api = await initializeClient();

    if (!isAuthenticated() || !session?.user?.email) {
      throw new Error(t(
        "पासवर्ड परिवर्तन गर्न पहिले लगइन गर्नुहोस्।",
        "Please sign in before changing your password."
      ));
    }

    if (!currentPassword) {
      throw new Error(t(
        "हालको पासवर्ड लेख्नुहोस्।",
        "Enter your current password."
      ));
    }

    if (String(newPassword).length < 8) {
      throw new Error(t(
        "नयाँ पासवर्ड कम्तीमा ८ अक्षरको हुनुपर्छ।",
        "New password must be at least 8 characters."
      ));
    }

    if (currentPassword === newPassword) {
      throw new Error(t(
        "नयाँ पासवर्ड हालको पासवर्डभन्दा फरक हुनुपर्छ।",
        "Your new password must be different from the current password."
      ));
    }

    const verification = await api.auth.signInWithPassword({
      email: session.user.email,
      password: currentPassword
    });

    if (verification.error) throw verification.error;

    session = verification.data?.session || session;

    const result = await api.auth.updateUser({
      password: newPassword
    });

    if (result.error) throw result.error;

    if (result.data?.user && session) {
      session = {
        ...session,
        user: result.data.user
      };
    }

    dispatchAuthChange();
    return true;
  }

  /* =======================================================
     CHANGE EMAIL
  ======================================================= */

  async function changeEmail(currentPassword, newEmail) {
    const api = await initializeClient();

    if (!isAuthenticated() || !session?.user?.email) {
      throw new Error(t(
        "इमेल परिवर्तन गर्न पहिले लगइन गर्नुहोस्।",
        "Please sign in before changing your email."
      ));
    }

    if (!currentPassword) {
      throw new Error(t(
        "हालको पासवर्ड लेख्नुहोस्।",
        "Enter your current password."
      ));
    }

    const normalizedEmail = String(newEmail || "")
      .trim()
      .toLowerCase();

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(normalizedEmail)) {
      throw new Error(t(
        "कृपया मान्य इमेल ठेगाना लेख्नुहोस्।",
        "Please enter a valid email address."
      ));
    }

    if (
      normalizedEmail ===
      String(session.user.email).trim().toLowerCase()
    ) {
      throw new Error(t(
        "यो तपाईंको हालकै इमेल हो।",
        "This is already your current email address."
      ));
    }

    const verification = await api.auth.signInWithPassword({
      email: session.user.email,
      password: currentPassword
    });

    if (verification.error) throw verification.error;

    if (!verification.data?.session) {
      throw new Error(t(
        "पासवर्ड पुष्टि हुन सकेन। फेरि लगइन गरेर प्रयास गर्नुहोस्।",
        "Password verification did not create a session. Please sign in again."
      ));
    }

    session = verification.data.session;

    const result = await api.auth.updateUser({
      email: normalizedEmail
    });

    if (result.error) throw result.error;

    if (result.data?.user && session) {
      session = {
        ...session,
        user: result.data.user
      };
    }

    dispatchAuthChange();

    return {
      confirmationRequired: true,
      email: normalizedEmail
    };
  }


  /* =======================================================
     UPDATE PASSWORD AFTER RESET LINK
  ======================================================= */

  async function updatePassword(newPassword) {
    const api = await initializeClient();

    if (!recoveryMode) {
      throw new Error(t(
        "पहिले Password Reset Link खोल्नुहोस्।",
        "Open the password recovery link first."
      ));
    }

    if (String(newPassword).length < 6) {
      throw new Error(t(
        "नयाँ पासवर्ड कम्तीमा ६ अक्षरको हुनुपर्छ।",
        "New password must be at least 6 characters."
      ));
    }

    const result = await api.auth.updateUser({
      password: newPassword
    });

    if (result.error) throw result.error;

    session = result.data?.user
      ? {
          ...session,
          user: result.data.user
        }
      : session;

    recoveryMode = false;

    dispatchAuthChange();

    return true;
  }

  /* =======================================================
     SETTINGS PANEL STYLES
  ======================================================= */

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;

    const style = document.createElement("style");
    style.id = STYLE_ID;

    style.textContent = `
      #${PANEL_ID} {
        margin:12px 0;
        padding:15px;
        border:1px solid var(--color-border);
        border-radius:15px;
        background:var(--color-surface);
        color:var(--color-text);
      }

      #${PANEL_ID} .ksk-auth-heading {
        display:flex;
        align-items:center;
        gap:10px;
        margin-bottom:13px;
      }

      #${PANEL_ID} .ksk-auth-icon {
        width:39px;
        height:39px;
        display:grid;
        place-items:center;
        border-radius:12px;
        background:var(--color-primary-soft);
        font-size:19px;
      }

      #${PANEL_ID} .ksk-auth-heading strong {
        display:block;
        font-size:14px;
        font-weight:800;
      }

      #${PANEL_ID} .ksk-auth-heading small {
        display:block;
        margin-top:3px;
        color:var(--color-muted);
        font-size:11px;
        line-height:1.5;
      }

      #${PANEL_ID} .ksk-auth-field {
        display:block;
        margin:11px 0;
      }

      #${PANEL_ID} .ksk-auth-field span {
        display:block;
        margin-bottom:6px;
        font-size:12px;
        font-weight:700;
      }

      #${PANEL_ID} .ksk-auth-field input,
      #${PANEL_ID} .ksk-auth-field select {
        box-sizing:border-box;
        width:100%;
        min-height:43px;
        padding:10px 12px;
        border:1px solid var(--color-border);
        border-radius:10px;
        background:var(--color-surface-secondary);
        color:var(--color-text);
        font:inherit;
        font-size:13px;
      }

      #${PANEL_ID} .ksk-auth-primary,
      #${PANEL_ID} .ksk-auth-secondary {
        width:100%;
        min-height:42px;
        margin-top:9px;
        padding:10px 12px;
        border-radius:10px;
        font:inherit;
        font-size:12px;
        font-weight:800;
        cursor:pointer;
      }

      #${PANEL_ID} .ksk-auth-primary {
        border:1px solid var(--color-primary);
        background:var(--color-primary);
        color:white;
      }

      #${PANEL_ID} .ksk-auth-secondary {
        border:1px solid var(--color-border);
        background:var(--color-surface-secondary);
        color:var(--color-text);
      }

      #${PANEL_ID} .ksk-auth-link {
        display:block;
        width:100%;
        margin-top:12px;
        padding:5px;
        border:0;
        background:transparent;
        color:var(--color-primary);
        font:inherit;
        font-size:12px;
        font-weight:700;
        text-align:center;
        cursor:pointer;
      }

      #${PANEL_ID} .ksk-auth-status {
        margin:11px 0 0;
        padding:10px;
        border:1px solid var(--color-border);
        border-radius:9px;
        background:var(--color-surface-secondary);
        font-size:11px;
        line-height:1.6;
        overflow-wrap:anywhere;
      }

      #${PANEL_ID} .ksk-auth-status[data-type="error"] {
        border-color:var(--color-danger);
      }

      #${PANEL_ID} .ksk-auth-status[hidden] {
        display:none;
      }

      #${PANEL_ID} .ksk-auth-user {
        padding:11px;
        border-radius:10px;
        background:var(--color-surface-secondary);
        overflow-wrap:anywhere;
      }

      #${PANEL_ID} button:disabled,
      #${PANEL_ID} input:disabled,
      #${PANEL_ID} select:disabled {
        opacity:.6;
        cursor:wait;
      }
    `;

    document.head.appendChild(style);
  }

  /* =======================================================
     LOGIN AND SIGNUP PANEL
  ======================================================= */

  function renderLoginPanel() {
    const signup = currentMode === "signup";

    return `
      <div id="${PANEL_ID}">
        <div class="ksk-auth-heading">
          <span class="ksk-auth-icon">🔐</span>
          <span>
            <strong>${signup
              ? t("नयाँ खाता बनाउनुहोस्", "Create an account")
              : t("आफ्नो खातामा प्रवेश गर्नुहोस्", "Sign in")
            }</strong>
            <small>${t(
              "इमेल पुष्टि गरेर सुरक्षित रूपमा जोडिनुहोस्।",
              "Verify your email to join securely."
            )}</small>
          </span>
        </div>

        <form data-auth-form data-auth-mode="${signup ? "signup" : "login"}">

          ${signup ? `
            <label class="ksk-auth-field">
              <span>${t("नाम", "First name")}</span>
              <input
                type="text"
                name="first_name"
                autocomplete="given-name"
                maxlength="60"
                required>
            </label>

            <label class="ksk-auth-field">
              <span>${t("थर", "Last name")}</span>
              <input
                type="text"
                name="last_name"
                autocomplete="family-name"
                maxlength="60"
                required>
            </label>

            <label class="ksk-auth-field">
              <span>${t("जन्ममिति", "Date of birth")}</span>
              <input
                type="date"
                name="birth_date"
                max="${getTodayDate()}"
                required>
            </label>

            <label class="ksk-auth-field">
              <span>${t("लिङ्ग (वैकल्पिक)", "Gender (optional)")}</span>
              <select name="gender">
                <option value="">${t("छान्नुहोस्", "Select")}</option>
                <option value="पुरुष">${t("पुरुष", "Male")}</option>
                <option value="महिला">${t("महिला", "Female")}</option>
                <option value="अन्य">${t("अन्य", "Other")}</option>
              </select>
            </label>

            <label class="ksk-auth-field">
              <span>${t("स्थान (वैकल्पिक)", "Location (optional)")}</span>
              <input
                type="text"
                name="location"
                autocomplete="address-level2"
                maxlength="100">
            </label>
          ` : ""}

          <label class="ksk-auth-field">
            <span>${t("इमेल ठेगाना", "Email address")}</span>
            <input
              type="email"
              name="email"
              autocomplete="email"
              maxlength="254"
              placeholder="name@example.com"
              required>
          </label>

          <label class="ksk-auth-field">
            <span>${t("पासवर्ड", "Password")}</span>
            <input
              type="password"
              name="password"
              autocomplete="${signup ? "new-password" : "current-password"}"
              minlength="6"
              maxlength="128"
              required>
          </label>

          <button class="ksk-auth-primary" type="submit">
            ${signup
              ? t("खाता बनाउनुहोस्", "Create account")
              : t("लगइन गर्नुहोस्", "Log in")
            }
          </button>
        </form>

        <button
          type="button"
          class="ksk-auth-link"
          data-auth-action="toggle">
          ${signup
            ? t("पहिल्यै खाता छ? Login गर्नुहोस्", "Already registered? Log in")
            : t("नयाँ प्रयोगकर्ता? Sign Up गर्नुहोस्", "New user? Sign up")
          }
        </button>

        ${!signup ? `
          <button
            type="button"
            class="ksk-auth-link"
            data-auth-action="reset">
            ${t("पासवर्ड बिर्सनुभयो?", "Forgot password?")}
          </button>
        ` : ""}

        <p
          class="ksk-auth-status"
          data-auth-status
          role="status"
          aria-live="polite"
          hidden></p>
      </div>
    `;
  }

  /* =======================================================
     SIGNED-IN ACCOUNT PANEL
  ======================================================= */

  function renderSignedInPanel() {
    const user = session?.user || {};

    const createdAt = user.created_at
      ? new Date(user.created_at).toLocaleDateString(
          global.KSKLanguage?.getLanguage?.() === "en" ? "en" : "ne",
          {
            year: "numeric",
            month: "long",
            day: "numeric"
          }
        )
      : t("उपलब्ध छैन", "Not available");

    return `
      <div id="${PANEL_ID}">
        <div class="ksk-auth-heading">
          <span class="ksk-auth-icon">✓</span>
          <span>
            <strong>${t("तपाईंको खाता", "Your account")}</strong>
            <small>${t(
              "तपाईं सुरक्षित रूपमा लगइन हुनुहुन्छ।",
              "You are securely signed in."
            )}</small>
          </span>
        </div>

        <div class="ksk-auth-user">
          <div>
            <strong>${t("पुष्टि गरिएको इमेल", "Verified email")}</strong>
            <small>${escapeHTML(user.email || "")}</small>
          </div>

          <div style="margin-top:10px">
            <strong>${t("खाता सिर्जना भएको मिति", "Account created")}</strong>
            <small>${escapeHTML(createdAt)}</small>
          </div>

          <div style="margin-top:10px">
            <strong>${t("इमेल स्थिति", "Email status")}</strong>
            <small>${t("पुष्टि भएको", "Verified")}</small>
          </div>
        </div>

        <div class="ksk-auth-heading" style="margin-top:18px">
          <span class="ksk-auth-icon">🔑</span>
          <span>
            <strong>${t("पासवर्ड परिवर्तन", "Change password")}</strong>
            <small>${t(
              "पहिचान पुष्टि गर्न हालको पासवर्ड आवश्यक छ।",
              "Your current password is required to verify your identity."
            )}</small>
          </span>
        </div>

        <form data-password-change-form>
          <label class="ksk-auth-field">
            <span>${t("हालको पासवर्ड", "Current password")}</span>
            <input
              type="password"
              name="currentPassword"
              autocomplete="current-password"
              maxlength="128"
              required>
          </label>

          <label class="ksk-auth-field">
            <span>${t("नयाँ पासवर्ड", "New password")}</span>
            <input
              type="password"
              name="newPassword"
              autocomplete="new-password"
              minlength="8"
              maxlength="128"
              required>
          </label>

          <label class="ksk-auth-field">
            <span>${t("नयाँ पासवर्ड फेरि लेख्नुहोस्", "Confirm new password")}</span>
            <input
              type="password"
              name="confirmPassword"
              autocomplete="new-password"
              minlength="8"
              maxlength="128"
              required>
          </label>

          <button class="ksk-auth-primary" type="submit">
            ${t(
              "पासवर्ड सुरक्षित रूपमा परिवर्तन गर्नुहोस्",
              "Update password securely"
            )}
          </button>
        </form>

        <button
          type="button"
          class="ksk-auth-secondary"
          data-auth-action="logout">
          ${t("लगआउट गर्नुहोस्", "Log out")}
        </button>

        <p
          class="ksk-auth-status"
          data-auth-status
          role="status"
          aria-live="polite"
          hidden></p>
      </div>
    `;
  }

  /* =======================================================
     RENDER PANEL
  ======================================================= */

  function renderPanel(force = false) {
    if (!isAccountOpen()) return false;

    const body = getSettingsBody();
    if (!body) return false;

    const old = document.getElementById(PANEL_ID);

    if (old && !force) return true;

    old?.remove();

    const wrapper = document.createElement("div");

    wrapper.innerHTML = isAuthenticated()
      ? renderSignedInPanel()
      : renderLoginPanel();

    const panel = wrapper.firstElementChild;
    const info = body.querySelector(".ksk-settings-info");

    if (info) {
      info.insertAdjacentElement("afterend", panel);
    } else {
      body.appendChild(panel);
    }

    return true;
  }

  /* =======================================================
     FORM SUBMISSION
  ======================================================= */

   
async function handleSubmit(event) {
  const passwordForm = event.target.closest(
    "[data-password-change-form]"
  );

  if (passwordForm) {
    event.preventDefault();

    const formData = new FormData(passwordForm);
    const currentPassword = String(
      formData.get("currentPassword") || ""
    );
    const newPassword = String(
      formData.get("newPassword") || ""
    );
    const confirmPassword = String(
      formData.get("confirmPassword") || ""
    );

    if (newPassword.length < 8) {
      setStatus(t(
        "नयाँ पासवर्ड कम्तीमा ८ अक्षरको हुनुपर्छ।",
        "New password must be at least 8 characters."
      ), "error");
      return;
    }

    if (newPassword !== confirmPassword) {
      setStatus(t(
        "दुवै नयाँ पासवर्ड मिलेनन्।",
        "The new passwords do not match."
      ), "error");
      return;
    }

    setBusy(true);
    setStatus(t(
      "पासवर्ड सुरक्षित रूपमा परिवर्तन हुँदैछ...",
      "Updating your password securely..."
    ));

    try {
      await changePassword(currentPassword, newPassword);
      passwordForm.reset();

      setStatus(t(
        "पासवर्ड सफलतापूर्वक परिवर्तन भयो।",
        "Your password was changed successfully."
      ), "success");
    } catch (error) {
      setStatus(getErrorMessage(error), "error");
    } finally {
      setBusy(false);
    }

    return;
  }

  const form = event.target.closest("[data-auth-form]");
  if (!form) return;

  event.preventDefault();

  const email = getEmail(form);
  const password = getPassword(form);
  const mode = form.dataset.authMode;

  if (!email || password.length < 6) {
    setStatus(t(
      "सही इमेल र कम्तीमा ६ अक्षरको पासवर्ड राख्नुहोस्।",
      "Enter a valid email and a password of at least 6 characters."
    ), "error");
    return;
  }

  setBusy(true);
  setStatus(t("कृपया पर्खनुहोस्...", "Please wait..."));

  let api = null;

  async function handlePendingDeletion() {
    const recover = await global.SainoDialog?.confirm?.(
      t(
        "यो खातामा मेटाउने अनुरोध बाँकी छ। १५ दिनको समयभित्र खाता Recovery गरेर पुनः सक्रिय गर्न चाहनुहुन्छ?",
        "This account has a pending deletion request. Would you like to recover and reactivate it within the 15-day period?"
      ),
      {
        title: t("खाता Recovery", "Account Recovery"),
        confirmText: t("खाता फिर्ता ल्याउनुहोस्", "Recover account"),
        cancelText: t("अन्य विकल्प", "Other options")
      }
    );

    if (recover === true) {
      const result = await api.functions.invoke(
        "saino-account-delete",
        {
          body: {
            action: "recover",
            email,
            password
          }
        }
      );

      if (result.error) {
        throw new Error(
          result.data?.error ||
          result.error.message ||
          t(
            "खाता Recovery असफल भयो।",
            "Account recovery failed."
          )
        );
      }

      if (
        result.data?.ok !== true ||
        result.data?.recovered !== true ||
        !result.data?.session?.access_token ||
        !result.data?.session?.refresh_token
      ) {
        throw new Error(
          result.data?.error ||
          t(
            "खाता Recovery पुष्टि हुन सकेन।",
            "Account recovery could not be confirmed."
          )
        );
      }

      const restored = await api.auth.setSession({
        access_token: result.data.session.access_token,
        refresh_token: result.data.session.refresh_token
      });

      if (restored.error) throw restored.error;

      session = restored.data?.session || null;
      recoveryMode = false;

      dispatchAuthChange();
      renderPanel(true);

      setStatus(t(
        "तपाईंको खाता सफलतापूर्वक पुनः सक्रिय भयो।",
        "Your account has been successfully reactivated."
      ), "success");

      notify(
        t("खाता Recovery सफल भयो।", "Account recovery successful."),
        "success"
      );

      return;
    }

    const permanent = await global.SainoDialog?.confirm?.(
      t(
        "के तपाईं अहिले नै खाता र सम्बन्धित व्यक्तिगत डाटा स्थायी रूपमा मेटाउन चाहनुहुन्छ? यो प्रक्रिया उल्टाउन सकिँदैन।",
        "Do you want to permanently delete your account and associated personal data now? This cannot be undone."
      ),
      {
        title: t("स्थायी खाता मेटाउने", "Permanent account deletion"),
        danger: true,
        confirmText: t("स्थायी रूपमा मेटाउनुहोस्", "Delete permanently"),
        cancelText: t("रद्द गर्नुहोस्", "Cancel")
      }
    );

    if (permanent !== true) {
      setStatus(t(
        "तपाईंको खाता अझै १५-दिने Recovery अवधिमा छ। अहिले कुनै परिवर्तन गरिएको छैन।",
        "Your account remains within the 15-day recovery period. No changes were made."
      ), "info");
      return;
    }

    const typed = await global.SainoDialog?.prompt?.(
      t(
        "स्थायी मेटाउने प्रक्रिया पुष्टि गर्न DELETE लेख्नुहोस्।",
        "Type DELETE to confirm permanent deletion."
      ),
      {
        title: t("अन्तिम पुष्टि", "Final confirmation"),
        placeholder: "DELETE",
        confirmText: t("पुष्टि गर्नुहोस्", "Confirm deletion"),
        cancelText: t("रद्द गर्नुहोस्", "Cancel"),
        danger: true
      }
    );

    if (typed !== "DELETE") {
      setStatus(t(
        "स्थायी मेटाउने प्रक्रिया रद्द भयो। तपाईंको खाता Recovery अवधिमै रहनेछ।",
        "Permanent deletion was cancelled. Your account remains recoverable."
      ), "info");
      return;
    }

    const result = await api.functions.invoke(
      "saino-account-delete",
      {
        body: {
          action: "permanent",
          email,
          password,
          confirmation: "DELETE"
        }
      }
    );

    if (result.error) {
      throw new Error(
        result.data?.error ||
        result.error.message ||
        t(
          "स्थायी मेटाउने प्रक्रिया असफल भयो।",
          "Permanent deletion failed."
        )
      );
    }

    if (
      result.data?.ok !== true ||
      result.data?.deleted !== true
    ) {
      throw new Error(
        result.data?.error ||
        t(
          "खाता स्थायी रूपमा मेटिएको पुष्टि भएन।",
          "Permanent account deletion could not be confirmed."
        )
      );
    }

    try {
      await api.auth.signOut({ scope: "local" });
    } catch (_) {
      // The server may already have deleted the account.
    }

    session = null;
    recoveryMode = false;

    dispatchAuthChange();
    renderPanel(true);

    setStatus(t(
      "तपाईंको खाता र सम्बन्धित व्यक्तिगत डाटा स्थायी रूपमा मेटाइयो।",
      "Your account and associated personal data have been permanently deleted."
    ), "success");

    notify(
      t("खाता स्थायी रूपमा मेटाइयो।", "Account permanently deleted."),
      "success"
    );
  }

  try {
    api = await initializeClient();

    if (mode === "signup") {
      const profile = getSignupProfile(form);

      const result = await signUp(
        email,
        password,
        profile
      );

      if (result.confirmationRequired) {
        currentMode = "login";
        renderPanel(true);

        setStatus(t(
          "खाता अनुरोध सफल भयो। आफ्नो इमेल Inbox वा Spam मा आएको Confirmation Link खोल्नुहोस्।",
          "Signup request received. Check your inbox or spam folder for the confirmation link."
        ), "success");

        return;
      }

      throw new Error(t(
        "इमेल पुष्टि आवश्यक छ। Supabase Dashboard मा Email Confirmations सक्षम गर्नुहोस्।",
        "Email verification is required. Enable Email Confirmations in Supabase Dashboard."
      ));
    }

    await signIn(email, password);
    renderPanel(true);

    notify(
      t("लगइन सफल भयो।", "Login successful."),
      "success"
    );

  } catch (error) {
    const errorCode = String(
      error?.code || ""
    ).toLowerCase();

    const errorMessage = String(
      error?.message || ""
    ).toLowerCase();

    const isBanned =
      errorCode === "user_banned" ||
      (
        Number(error?.status) === 403 &&
        /banned|ban duration/.test(errorMessage)
      ) ||
      /user is banned|account is banned/.test(errorMessage);

    if (mode === "login" && isBanned && api) {
      try {
        await handlePendingDeletion();
      } catch (recoveryError) {
        setStatus(getErrorMessage(recoveryError), "error");
      }
    } else {
      setStatus(getErrorMessage(error), "error");
    }

  } finally {
    setBusy(false);
  }
}

   
  /* =======================================================
     BUTTON ACTIONS
  ======================================================= */

  async function handleClick(event) {
    const button = event.target.closest("[data-auth-action]");
    if (!button) return;

    const action = button.dataset.authAction;

    if (action === "toggle") {
      currentMode = currentMode === "login"
        ? "signup"
        : "login";

      renderPanel(true);
      return;
    }

    if (action === "logout") {
      button.disabled = true;

      try {
        await signOut();

        notify(
          t("लगआउट सफल भयो।", "Logged out successfully."),
          "success"
        );

      } catch (error) {
        setStatus(getErrorMessage(error), "error");
        button.disabled = false;
      }

      return;
    }

    if (action === "reset") {
      const form = document.querySelector(
        `#${PANEL_ID} [data-auth-form]`
      );

      const email = form ? getEmail(form) : "";

      if (!email) {
        setStatus(t(
          "पहिले इमेल ठेगाना लेख्नुहोस्।",
          "Enter your email address first."
        ), "error");

        form?.querySelector('[name="email"]')?.focus();
        return;
      }

      button.disabled = true;

      try {
        await resetPassword(email);

        setStatus(t(
          "पासवर्ड परिवर्तन गर्ने Link तपाईंको इमेलमा पठाइएको छ।",
          "A password reset link has been sent to your email."
        ), "success");

      } catch (error) {
        setStatus(getErrorMessage(error), "error");

      } finally {
        button.disabled = false;
      }
    }
  }

  /* =======================================================
     SETTINGS OBSERVER
  ======================================================= */

  function observeSettings() {
    const body = getSettingsBody();

    if (!body || observer) return;

    observer = new MutationObserver(() => {
      if (isAccountOpen()) renderPanel(false);
    });

    observer.observe(body, {
      childList: true,
      subtree: true
    });

    body.addEventListener("submit", handleSubmit);
    body.addEventListener("click", handleClick);
  }

  /* =======================================================
     INITIALIZE
  ======================================================= */

function initializeClient() {
  if (client && session !== undefined) {
    if (clientInitializationPromise === null) {
      return Promise.resolve(client);
    }
  }

  if (clientInitializationPromise) {
    return clientInitializationPromise;
  }

  clientInitializationPromise = (async () => {
    const sdk = await loadSDK();

    if (!client) {
      client = sdk.createClient(
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY,
        {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
          }
        }
      );

      // Subscribe immediately after client creation.
      // This prevents missing PASSWORD_RECOVERY during URL detection.
      client.auth.onAuthStateChange((event, nextSession) => {
        session = nextSession || null;

        if (event === "PASSWORD_RECOVERY") {
          recoveryMode = true;

          global.setTimeout(() => {
            global.dispatchEvent(new CustomEvent(
              "ksk:password-recovery"
            ));

            dispatchAuthChange();
          }, 0);

          return;
        }

        if (event === "SIGNED_OUT") {
          recoveryMode = false;
        }

        if (session?.user && !isVerified(session.user)) {
          session = null;
          recoveryMode = false;

          global.setTimeout(() => {
            client?.auth.signOut();
          }, 0);
        }

        global.setTimeout(() => {
          renderPanel(true);
          dispatchAuthChange();
        }, 0);
      });
    }

    // Listener is now active before session initialization is awaited.
    const result = await client.auth.getSession();

    if (!result || typeof result !== "object") {
      throw new Error(
        "Supabase Session बाट मान्य उत्तर आएन। कृपया पेज Reload गर्नुहोस्।"
      );
    }

    if (result.error) throw result.error;

    if (!result.data || typeof result.data !== "object") {
      throw new Error("Supabase Session विवरण उपलब्ध छैन।");
    }

    session = result.data.session || null;

    if (session?.user && !isVerified(session.user)) {
      await client.auth.signOut();
      session = null;
    }

    return client;
  })();

  return clientInitializationPromise.catch(error => {
    clientInitializationPromise = null;
    client = null;
    session = null;
    recoveryMode = false;

    throw error;
  });
}

     /* =======================================================
     INITIALIZE AUTH SERVICE
  ======================================================= */

  function initialize() {
    if (initializationPromise) {
      return initializationPromise;
    }

    ensureStyles();
    observeSettings();

    initializationPromise = (async () => {
      try {
        await initializeClient();

        renderPanel(false);

        global.dispatchEvent(new CustomEvent(
          "ksk:auth-ready",
          {
            detail: {
              user: isAuthenticated() ? session.user : null,
              recoveryMode
            }
          }
        ));

        if (recoveryMode) {
          global.dispatchEvent(new CustomEvent(
            "ksk:password-recovery"
          ));
        }

        return true;

      } catch (error) {
        console.error(
          "Authentication initialization failed:",
          error
        );

        global.dispatchEvent(new CustomEvent(
          "ksk:auth-ready",
          {
            detail: {
              user: null,
              error: getErrorMessage(error)
            }
          }
        ));

        initializationPromise = null;

        return false;
      }
    })();

    return initializationPromise;
  }

  /* =======================================================
     PUBLIC API
  ======================================================= */

    global.KSKSupabaseAuth = Object.freeze({
    initialize,

    getClient() {
      return client;
    },

    getSession() {
      return isAuthenticated() ? session : null;
    },

    getUser() {
      return isAuthenticated() ? session.user : null;
    },

    isAuthenticated,

    isPasswordRecovery() {
      return recoveryMode;
    },

    signUp,
    signIn,

    // Account security
    changeEmail,
    changePassword,

    // Multi-factor authentication
    getMFAStatus,
    enrollMFA,
    verifyMFAEnrollment,
    verifyMFAChallenge,
    disableMFA,

    // Session management
    signOut,
    signOutEverywhere,

    // Password recovery
    resetPassword,

    render() {
      return renderPanel(true);
    }
  });
})(window);
