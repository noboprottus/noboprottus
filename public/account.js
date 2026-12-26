import { classifySignInError, parseAuthCallback } from "./account-auth.js";

(() => {
  "use strict";

  const SESSION_KEY = "noboprottus.account.session.v1";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const language = () => document.documentElement.lang === "bn" ? "bn" : "en";
  const copy = {
    en: {
      configLoading: "Connecting to the account service…",
      configMissing: "Account access is not configured yet. Please try again later.",
      configFailed: "The account service could not be reached. Please try again later.",
      signupSuccess: "Account created. Verify your email, then sign in and submit your membership application from your profile.",
      signupSession: "Account created. Your email address still needs verification before member access.",
      emailConfirmed: "Your email is confirmed. You are signed in and can continue to your account.",
      loginSuccess: "Signed in.",
      loginWorking: "Signing in…",
      loginFailed: "Sign-in did not complete. Check your email and password, then try again. If the spam check expired, complete it again.",
      loginInvalid: "That email and password did not match. Check the password or use Show password to review it.",
      loginUnconfirmed: "Confirm your email address before signing in.",
      loginCaptchaFailed: "The spam check could not be verified. Complete it again, then sign in.",
      loginRateLimited: "There were too many sign-in attempts. Wait a little, then try again.",
      loginTimedOut: "Sign-in took too long. Check your connection and try again.",
      loginConnectionFailed: "The sign-in service could not be reached. Check your connection and try again.",
      signupFailed: "We could not create this account. Check the details or try another email address.",
      recoverySent: "If an account uses that address, a password reset link will arrive by email.",
      recoveryFailed: "We could not send a reset link. Please try again later.",
      passwordChanged: "Password updated. You can continue with your account.",
      passwordChangeFailed: "We could not update the password. Request a fresh reset link and try again.",
      loadFailed: "Account details could not be loaded. Please sign in again.",
      applicationSent: "Application received. Staff will review it before granting member access.",
      applicationFailed: "We could not submit your application. Check the fields and try again.",
      applicationExists: "An application already exists for this account.",
      pending: "Your application is waiting for staff review. Your account can still access public pages.",
      approved: "Your membership is approved.",
      rejected: "Your application was not approved. Contact the team if you need more information.",
      suspended: "Member access is paused. Your account can still access public pages.",
      noApplication: "Open your profile to apply for membership.",
      memberLoadFailed: "Member updates could not be loaded right now.",
      noAnnouncements: "There are no member announcements yet.",
      noEvents: "There are no member events scheduled yet.",
      adminLoadFailed: "Staff workspace data could not be loaded.",
      noApplications: "No applications to review.",
      noMembers: "No member profiles found.",
      noContent: "No content records found.",
      noContactMessages: "No contact messages have arrived.",
      contactInboxFailed: "Contact messages could not be loaded.",
      contactFrom: "From",
      contactPhone: "Phone",
      contactReceived: "Received",
      contactReply: "Reply by email",
      contactEnglish: "English",
      contactBengali: "Bengali",
      reviewSuccess: "Application review saved.",
      reviewFailed: "Could not save the application review.",
      contentSaved: "Content saved.",
      contentFailed: "Could not save this content. Check the bilingual fields and event details.",
      published: "Published",
      draft: "Draft",
      signoutFailed: "Sign-out could not be confirmed, but this browser session has been cleared.",
      signedOut: "Signed out.",
      roleGeneral: "General member",
      roleHead: "Department head",
      roleAdmin: "Admin / executive",
      status: "Status",
      role: "Role",
      submitted: "Submitted",
      approve: "Approve",
      reject: "Reject",
      saveRole: "Save role",
      saveMember: "Save member access",
      department: "Department",
      whatsapp: "WhatsApp",
      eventAt: "Event time",
      location: "Location",
      audience: "Audience",
      public: "Public",
      members: "Members",
      permissionNeeded: "Confirm photo permission before publishing.",
      apiFailed: "The request failed. Please check your connection and try again.",
      authCaptchaLoading: "Loading spam protection…",
      authCaptchaPrompt: "Complete the spam protection check to continue.",
      authCaptchaReady: "Spam protection check complete.",
      authCaptchaFailed: "Spam protection could not be loaded. Retry the challenge.",
      authCaptchaTimedOut: "The spam check timed out. Retry the challenge."
    },
    bn: {
      configLoading: "অ্যাকাউন্ট সেবার সঙ্গে সংযোগ হচ্ছে…",
      configMissing: "অ্যাকাউন্ট প্রবেশ এখনো কনফিগার করা হয়নি। পরে আবার চেষ্টা করুন।",
      configFailed: "অ্যাকাউন্ট সেবায় সংযোগ করা যায়নি। পরে আবার চেষ্টা করুন।",
      signupSuccess: "অ্যাকাউন্ট তৈরি হয়েছে। ইমেইল যাচাই করে সাইন ইন করুন, তারপর প্রোফাইল থেকে সদস্যতার আবেদন জমা দিন।",
      signupSession: "অ্যাকাউন্ট তৈরি হয়েছে। সদস্য সুবিধার আগে ইমেইল ঠিকানা যাচাই করতে হবে।",
      emailConfirmed: "আপনার ইমেইল যাচাই হয়েছে। আপনি সাইন ইন করেছেন এবং অ্যাকাউন্টে যেতে পারবেন।",
      loginSuccess: "সাইন ইন হয়েছে।",
      loginWorking: "সাইন ইন হচ্ছে…",
      loginFailed: "সাইন ইন সম্পন্ন হয়নি। ইমেইল ও পাসওয়ার্ড দেখে আবার চেষ্টা করুন। স্প্যাম যাচাইয়ের মেয়াদ শেষ হলে আবার সম্পন্ন করুন।",
      loginInvalid: "এই ইমেইল ও পাসওয়ার্ড মেলেনি। পাসওয়ার্ড দেখিয়ে আবার যাচাই করুন।",
      loginUnconfirmed: "সাইন ইন করার আগে ইমেইল ঠিকানা যাচাই করুন।",
      loginCaptchaFailed: "স্প্যাম যাচাই সম্পন্ন হয়নি। আবার যাচাই করে সাইন ইন করুন।",
      loginRateLimited: "অনেকবার সাইন ইন চেষ্টা হয়েছে। একটু অপেক্ষা করে আবার চেষ্টা করুন।",
      loginTimedOut: "সাইন ইন করতে বেশি সময় লাগছে। সংযোগ দেখে আবার চেষ্টা করুন।",
      loginConnectionFailed: "সাইন ইন সেবায় সংযোগ করা যায়নি। সংযোগ দেখে আবার চেষ্টা করুন।",
      signupFailed: "অ্যাকাউন্ট তৈরি করা যায়নি। তথ্য দেখুন বা অন্য ইমেইল ব্যবহার করুন।",
      recoverySent: "এই ঠিকানায় অ্যাকাউন্ট থাকলে ইমেইলে পাসওয়ার্ড রিসেট লিংক পাঠানো হবে।",
      recoveryFailed: "রিসেট লিংক পাঠানো যায়নি। পরে আবার চেষ্টা করুন।",
      passwordChanged: "পাসওয়ার্ড আপডেট হয়েছে। অ্যাকাউন্ট ব্যবহার করতে পারবেন।",
      passwordChangeFailed: "পাসওয়ার্ড আপডেট করা যায়নি। নতুন রিসেট লিংক নিয়ে আবার চেষ্টা করুন।",
      loadFailed: "অ্যাকাউন্টের তথ্য লোড করা যায়নি। আবার সাইন ইন করুন।",
      applicationSent: "আবেদন জমা হয়েছে। সদস্য সুবিধা দেওয়ার আগে কর্মীরা এটি পর্যালোচনা করবেন।",
      applicationFailed: "আবেদন জমা দেওয়া যায়নি। তথ্য দেখে আবার চেষ্টা করুন।",
      applicationExists: "এই অ্যাকাউন্ট থেকে ইতিমধ্যে আবেদন করা হয়েছে।",
      pending: "আপনার আবেদন কর্মীদের পর্যালোচনার অপেক্ষায় আছে। আপনি সবার জন্য উন্মুক্ত পৃষ্ঠা দেখতে পারবেন।",
      approved: "আপনার সদস্যতা অনুমোদিত হয়েছে।",
      rejected: "আপনার আবেদন অনুমোদিত হয়নি। বিস্তারিত জানতে দলের সঙ্গে যোগাযোগ করুন।",
      suspended: "সদস্য সুবিধা সাময়িকভাবে বন্ধ। আপনি সবার জন্য উন্মুক্ত পৃষ্ঠা দেখতে পারবেন।",
      noApplication: "সদস্যতার আবেদন করতে আপনার প্রোফাইল খুলুন।",
      memberLoadFailed: "এখন সদস্যদের খবর লোড করা যায়নি।",
      noAnnouncements: "এখনো সদস্যদের জন্য কোনো ঘোষণা নেই।",
      noEvents: "এখনো সদস্যদের কোনো অনুষ্ঠান নির্ধারিত নেই।",
      adminLoadFailed: "কর্মীদের কর্মক্ষেত্রের তথ্য লোড করা যায়নি।",
      noApplications: "পর্যালোচনার জন্য কোনো আবেদন নেই।",
      noMembers: "কোনো সদস্য প্রোফাইল পাওয়া যায়নি।",
      noContent: "কোনো বিষয়বস্তু পাওয়া যায়নি।",
      noContactMessages: "এখনো কোনো যোগাযোগের বার্তা আসেনি।",
      contactInboxFailed: "যোগাযোগের বার্তা লোড করা যায়নি।",
      contactFrom: "প্রেরক",
      contactPhone: "ফোন",
      contactReceived: "পেয়েছেন",
      contactReply: "ইমেইলে উত্তর দিন",
      contactEnglish: "ইংরেজি",
      contactBengali: "বাংলা",
      reviewSuccess: "আবেদনের সিদ্ধান্ত সংরক্ষিত হয়েছে।",
      reviewFailed: "আবেদনের সিদ্ধান্ত সংরক্ষণ করা যায়নি।",
      contentSaved: "বিষয়বস্তু সংরক্ষিত হয়েছে।",
      contentFailed: "বিষয়বস্তু সংরক্ষণ করা যায়নি। দ্বিভাষিক তথ্য ও অনুষ্ঠানের বিবরণ দেখুন।",
      published: "প্রকাশিত",
      draft: "খসড়া",
      signoutFailed: "সাইন আউট নিশ্চিত করা যায়নি, তবে এই ব্রাউজার থেকে সেশন মুছে ফেলা হয়েছে।",
      signedOut: "সাইন আউট হয়েছে।",
      roleGeneral: "সাধারণ সদস্য",
      roleHead: "বিভাগীয় প্রধান",
      roleAdmin: "প্রশাসক / নির্বাহী",
      status: "অবস্থা",
      role: "ভূমিকা",
      submitted: "জমা হয়েছে",
      approve: "অনুমোদন",
      reject: "প্রত্যাখ্যান",
      saveRole: "ভূমিকা সংরক্ষণ",
      saveMember: "সদস্য প্রবেশাধিকার সংরক্ষণ",
      department: "বিভাগ",
      whatsapp: "হোয়াটসঅ্যাপ",
      eventAt: "অনুষ্ঠানের সময়",
      location: "স্থান",
      audience: "দর্শক",
      public: "সবার জন্য",
      members: "সদস্যদের জন্য",
      permissionNeeded: "প্রকাশের আগে ছবির অনুমতি নিশ্চিত করুন।",
      apiFailed: "অনুরোধ ব্যর্থ হয়েছে। সংযোগ দেখে আবার চেষ্টা করুন।",
      authCaptchaLoading: "স্প্যাম প্রতিরোধ ব্যবস্থা লোড হচ্ছে…",
      authCaptchaPrompt: "চালিয়ে যেতে স্প্যাম প্রতিরোধ যাচাই সম্পন্ন করুন।",
      authCaptchaReady: "স্প্যাম প্রতিরোধ যাচাই সম্পন্ন হয়েছে।",
      authCaptchaFailed: "স্প্যাম প্রতিরোধ ব্যবস্থা লোড করা যায়নি। আবার চেষ্টা করুন।",
      authCaptchaTimedOut: "স্প্যাম যাচাইয়ের সময় শেষ হয়েছে। আবার চেষ্টা করুন।"
    }
  };
  const message = (key) => copy[language()][key] || copy.en[key] || key;

  let config = null;
  let session = loadSession();
  let profile = null;
  let authCaptchaToken = "";
  let authCaptchaWidgetId = null;
  let authCaptchaLoadTimer = null;
  let authCaptchaChallengeTimer = null;
  let authCaptchaAttempt = 0;
  let authMode = "signin";

  function loadSession() {
    try {
      const value = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
      if (!value || typeof value.access_token !== "string" || typeof value.refresh_token !== "string") return null;
      return value;
    } catch {
      sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
  }

  function saveSession(value) {
    if (!value?.access_token || !value?.refresh_token) return;
    const expiresIn = Number(value.expires_in) || Math.max(0, Number(value.expires_at) * 1000 - Date.now()) / 1000 || 3600;
    session = {
      access_token: value.access_token,
      refresh_token: value.refresh_token,
      expires_at: Date.now() + expiresIn * 1000,
      token_type: value.token_type || "bearer"
    };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  function clearSession() {
    session = null;
    sessionStorage.removeItem(SESSION_KEY);
    window.dispatchEvent(new Event("noboprottus:authchange"));
  }

  function captchaBody(body) {
    if (!config?.turnstileSiteKey) throw new Error("captcha_unavailable");
    if (!authCaptchaToken) throw new Error("captcha_required");
    const requestBody = {
      ...(body || {}),
      gotrue_meta_security: { captcha_token: authCaptchaToken }
    };
    authCaptchaToken = "";
    updateAuthSubmit();
    if (window.turnstile && authCaptchaWidgetId !== null) window.turnstile.reset(authCaptchaWidgetId);
    return requestBody;
  }

  function updateAuthSubmit() {
    const button = $("#auth-submit");
    if (!button) return;
    button.disabled = button.getAttribute("aria-busy") === "true" || !config?.turnstileSiteKey || !authCaptchaToken;
  }

  function watchAuthCaptcha(attempt, retryButton) {
    clearTimeout(authCaptchaChallengeTimer);
    authCaptchaChallengeTimer = setTimeout(() => {
      if (attempt !== authCaptchaAttempt || authCaptchaToken) return;
      showStatus($("#auth-captcha-status"), message("authCaptchaTimedOut"));
      retryButton.hidden = false;
      updateAuthSubmit();
    }, 30000);
  }

  function prepareAuthCaptcha(siteKey, retry = false) {
    const panel = $("#auth-captcha-panel");
    const retryButton = $("#auth-captcha-retry");
    panel.hidden = false;
    authCaptchaAttempt += 1;
    const attempt = authCaptchaAttempt;
    clearTimeout(authCaptchaLoadTimer);
    clearTimeout(authCaptchaChallengeTimer);
    authCaptchaToken = "";
    updateAuthSubmit();
    if (typeof siteKey !== "string" || !siteKey.trim()) {
      showStatus($("#auth-captcha-status"), message("authCaptchaFailed"));
      retryButton.hidden = true;
      updateAuthSubmit();
      return;
    }
    showStatus($("#auth-captcha-status"), message("authCaptchaLoading"));
    retryButton.hidden = true;
    if (retry && window.turnstile && authCaptchaWidgetId !== null) {
      try { window.turnstile.remove(authCaptchaWidgetId); } catch {}
      authCaptchaWidgetId = null;
      $("#auth-turnstile").replaceChildren();
    }
    const render = () => {
      if (attempt !== authCaptchaAttempt || !window.turnstile || authCaptchaWidgetId !== null) return;
      showStatus($("#auth-captcha-status"), message("authCaptchaPrompt"));
      try {
        authCaptchaWidgetId = window.turnstile.render("#auth-turnstile", {
          sitekey: siteKey.trim(),
          size: "flexible",
          language: language() === "bn" ? "auto" : "en",
          callback(token) {
            if (attempt !== authCaptchaAttempt) return;
            clearTimeout(authCaptchaChallengeTimer);
            authCaptchaToken = token;
            retryButton.hidden = true;
            showStatus($("#auth-captcha-status"), message("authCaptchaReady"));
            updateAuthSubmit();
          },
          "expired-callback"() {
            if (attempt !== authCaptchaAttempt) return;
            authCaptchaToken = "";
            showStatus($("#auth-captcha-status"), message("authCaptchaPrompt"));
            updateAuthSubmit();
            watchAuthCaptcha(attempt, retryButton);
          },
          "error-callback"() {
            if (attempt !== authCaptchaAttempt) return;
            clearTimeout(authCaptchaChallengeTimer);
            authCaptchaToken = "";
            showStatus($("#auth-captcha-status"), message("authCaptchaFailed"));
            retryButton.hidden = false;
            updateAuthSubmit();
          },
          "timeout-callback"() {
            if (attempt !== authCaptchaAttempt) return;
            clearTimeout(authCaptchaChallengeTimer);
            authCaptchaToken = "";
            showStatus($("#auth-captcha-status"), message("authCaptchaTimedOut"));
            retryButton.hidden = false;
            updateAuthSubmit();
          }
        });
        clearTimeout(authCaptchaLoadTimer);
        if (!authCaptchaToken) watchAuthCaptcha(attempt, retryButton);
      } catch {
        clearTimeout(authCaptchaChallengeTimer);
        authCaptchaWidgetId = null;
        showStatus($("#auth-captcha-status"), message("authCaptchaFailed"));
        retryButton.hidden = false;
      }
      updateAuthSubmit();
    };
    if (window.turnstile) {
      render();
      return;
    }
    if (retry) document.getElementById("turnstile-api")?.remove();
    let script = document.getElementById("turnstile-api");
    if (!script) {
      script = document.createElement("script");
      script.id = "turnstile-api";
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.addEventListener("load", () => {
        if (attempt !== authCaptchaAttempt) return;
        clearTimeout(authCaptchaLoadTimer);
        if (window.turnstile) render();
        else {
          showStatus($("#auth-captcha-status"), message("authCaptchaFailed"));
          retryButton.hidden = false;
          updateAuthSubmit();
        }
      }, { once: true });
      script.addEventListener("error", () => {
        if (attempt !== authCaptchaAttempt) return;
        clearTimeout(authCaptchaLoadTimer);
        showStatus($("#auth-captcha-status"), message("authCaptchaFailed"));
        retryButton.hidden = false;
        updateAuthSubmit();
      }, { once: true });
      document.head.append(script);
    } else {
      showStatus($("#auth-captcha-status"), message("authCaptchaFailed"));
      retryButton.hidden = false;
    }
    authCaptchaLoadTimer = setTimeout(() => {
      if (attempt !== authCaptchaAttempt) return;
      showStatus($("#auth-captcha-status"), message("authCaptchaFailed"));
      retryButton.hidden = false;
      updateAuthSubmit();
    }, 15000);
  }

  async function authRequest(path, body, method = "POST", token = "", requireCaptcha = false) {
    if (!config) throw new Error("config_missing");
    const requestBody = requireCaptcha ? captchaBody(body) : body;
    const headers = { apikey: config.publishableKey, "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetch(`${config.supabaseUrl.replace(/\/$/u, "")}/auth/v1/${path}`, {
      method,
      headers,
      body: requestBody === undefined ? undefined : JSON.stringify(requestBody),
      cache: "no-store",
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error("auth_request_failed");
      error.status = response.status;
      const code = [data.error_code, data.code, data.error, data.message]
        .filter((value) => typeof value === "string")
        .join(" ");
      if (code) error.code = code.toLowerCase();
      throw error;
    }
    return data;
  }

  async function getSession() {
    if (!session) return null;
    if (session.expires_at > Date.now() + 60_000) return session;
    try {
      const refreshed = await authRequest("token?grant_type=refresh_token", { refresh_token: session.refresh_token });
      saveSession(refreshed);
      return session;
    } catch {
      clearSession();
      return null;
    }
  }

  async function api(path, options = {}) {
    const activeSession = await getSession();
    if (!activeSession) throw new Error("session_missing");
    const response = await fetch(path, {
      method: options.method || "GET",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${activeSession.access_token}`,
        ...(options.body ? { "content-type": "application/json" } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store"
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(typeof data.error === "string" ? data.error : "api_failed");
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function showStatus(element, text) {
    if (!element) return;
    element.textContent = text;
  }

  function setAuthMode(mode) {
    if (!["signin", "signup", "recovery", "update"].includes(mode)) return;
    const previousMode = authMode;
    authMode = mode;
    const isUpdate = mode === "update";
    const isRecovery = mode === "recovery";
    const isSignup = mode === "signup";
    const passwordRequired = mode === "signin" || isSignup;

    $("#auth-mode-switch").hidden = isRecovery || isUpdate;
    $("#auth-form").hidden = isUpdate;
    $("#password-update-panel").hidden = !isUpdate;
    $("#auth-name-field").hidden = !isSignup;
    $("#auth-password-field").hidden = isRecovery || isUpdate;
    $("#auth-name").required = isSignup;
    $("#auth-password").required = passwordRequired;
    if (isSignup) {
      $("#auth-password").minLength = 8;
    } else {
      $("#auth-password").removeAttribute("minlength");
    }
    $("#auth-password").autocomplete = isSignup ? "new-password" : "current-password";
    $("#auth-email").autocomplete = mode === "signin" ? "username" : "email";
    $("[data-show-recovery]").hidden = mode !== "signin";
    $("[data-hide-recovery]").hidden = !isRecovery;
    $("#auth-captcha-panel").hidden = isUpdate;

    $$('[data-auth-title]').forEach((title) => { title.hidden = title.dataset.authTitle !== mode; });
    $$('[data-auth-submit]').forEach((label) => { label.hidden = label.dataset.authSubmit !== mode; });
    $$('[data-auth-password-label]').forEach((label) => { label.hidden = label.dataset.authPasswordLabel !== (isSignup ? "signup" : "signin"); });
    $$("[data-auth-mode-button]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.authModeButton === mode));
    });

    ["signin-status", "signup-status", "recovery-status"].forEach((id) => showStatus($("#" + id), ""));
    updateAuthSubmit();
    const password = $("#auth-password");
    if (isRecovery || (previousMode === "recovery" && mode === "signin")) password.value = "";
    password.type = "password";
    const toggle = $("[data-password-toggle][aria-controls='auth-password']");
    toggle.setAttribute("aria-pressed", "false");
    $("[data-show-label]", toggle).hidden = false;
    $("[data-hide-label]", toggle).hidden = true;
  }

  function setBusy(form, busy) {
    $$("button[type='submit']", form).forEach((button) => {
      button.disabled = busy;
      button.setAttribute("aria-busy", String(busy));
    });
    if (form.id === "auth-form") updateAuthSubmit();
  }

  function localizedField(form, name) {
    return new FormData(form).get(name)?.toString().trim() || "";
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function roleLabel(role) {
    if (role === "department_head") return message("roleHead");
    if (role === "admin_executive") return message("roleAdmin");
    return message("roleGeneral");
  }

  function dateText(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat(language() === "bn" ? "bn-BD" : "en", { dateStyle: "medium", timeStyle: "short" }).format(date);
  }

  function clearAndShow(container, emptyMessage) {
    container.replaceChildren();
    if (emptyMessage) container.append(element("p", "", emptyMessage));
  }

  function renderAnnouncements(items) {
    const target = $("#announcements-list");
    target.replaceChildren();
    if (!Array.isArray(items) || items.length === 0) return clearAndShow(target, message("noAnnouncements"));
    items.forEach((item) => {
      const card = element("article", "data-card");
      card.append(element("h5", "", language() === "bn" ? item.title_bn : item.title_en));
      card.append(element("p", "", language() === "bn" ? item.body_bn : item.body_en));
      if (item.created_at) card.append(element("p", "data-meta", dateText(item.created_at)));
      target.append(card);
    });
  }

  function renderEvents(items) {
    const target = $("#member-events-list");
    target.replaceChildren();
    if (!Array.isArray(items) || items.length === 0) return clearAndShow(target, message("noEvents"));
    items.forEach((item) => {
      const card = element("article", "data-card");
      card.append(element("h5", "", language() === "bn" ? item.title_bn : item.title_en));
      card.append(element("p", "", language() === "bn" ? item.summary_bn : item.summary_en));
      const meta = [dateText(item.starts_at), item.timezone, language() === "bn" ? item.location_bn : item.location_en].filter(Boolean).join(" · ");
      if (meta) card.append(element("p", "data-meta", meta));
      target.append(card);
    });
  }

  function statusCopy(accessStatus) {
    return ({ pending: message("pending"), approved: message("approved"), rejected: message("rejected"), suspended: message("suspended") })[accessStatus] || message("noApplication");
  }

  async function loadApplicationState() {
    const data = await api("/api/v1/applications");
    profile = data.profile || null;
    if (!profile) throw new Error("profile_missing");
    $("#member-name").textContent = profile.display_name ? ` ${profile.display_name}` : "";
    $("#account-access").hidden = true;
    $("#account-dashboard").hidden = false;
    $("#auth-panels").hidden = true;
    const app = data.application || null;
    const state = profile.approval_status || (app ? app.status : "pending");
    if (state === "approved") {
      $("#member-content").hidden = false;
      try {
        const member = await api("/api/v1/member");
        renderAnnouncements(member.announcements);
        renderEvents(member.events);
      } catch {
        showStatus($("#account-status"), message("memberLoadFailed"));
      }
      if (profile.role === "admin_executive" || profile.role === "department_head") {
        try {
          await loadStaffMarkup();
        } catch {
          showStatus($("#account-status"), message("adminLoadFailed"));
          return;
        }
        $("#staff-workspace").hidden = false;
        await loadStaffWorkspace(profile.role);
      }
    } else {
      $("#member-content").hidden = true;
      $("#staff-workspace").hidden = true;
      showStatus($("#account-status"), !app && state === "pending" ? message("noApplication") : statusCopy(state));
    }
  }

  async function loadStaffMarkup() {
    const workspace = $("#staff-workspace");
    if (workspace.dataset.staffLoaded === "true") return;
    const { default: markup } = await import(new URL("account-staff-template.js", import.meta.url));
    if (!markup.includes('id="staff-title"') || !markup.includes('id="content-management"')) {
      throw new Error("staff_workspace_invalid");
    }
    workspace.innerHTML = markup;
    workspace.setAttribute("aria-labelledby", "staff-title");
    workspace.dataset.staffLoaded = "true";
  }

  function renderApplications(items) {
    const target = $("#applications-list");
    target.replaceChildren();
    if (!Array.isArray(items) || items.length === 0) return clearAndShow(target, message("noApplications"));
    items.forEach((item) => {
      const card = element("article", "data-card");
      const heading = item.display_name || item.email || "Member application";
      card.append(element("h5", "", heading));
      if (item.email) card.append(element("p", "data-meta", item.email));
      if (item.department_interest) card.append(element("p", "", `${message("department")}: ${item.department_interest}`));
      if (item.whatsapp_number) card.append(element("p", "", `${message("whatsapp")}: ${item.whatsapp_number}`));
      if (item.motivation) card.append(element("p", "", item.motivation));
      if (item.created_at) card.append(element("p", "data-meta", `${message("submitted")}: ${dateText(item.created_at)}`));
      const row = element("div", "data-actions");
      const roleSelect = document.createElement("select");
      roleSelect.className = "role-select";
      roleSelect.setAttribute("aria-label", `${message("role")} for ${heading}`);
      [["general_member", message("roleGeneral")], ["department_head", message("roleHead")], ["admin_executive", message("roleAdmin")]].forEach(([value, label]) => {
        const option = document.createElement("option"); option.value = value; option.textContent = label; roleSelect.append(option);
      });
      const approve = element("button", "button button-primary", message("approve"));
      approve.type = "button";
      approve.addEventListener("click", () => reviewApplication(item.id, "approved", roleSelect.value));
      const reject = element("button", "button button-secondary", message("reject"));
      reject.type = "button";
      reject.addEventListener("click", () => reviewApplication(item.id, "rejected", "general_member"));
      row.append(roleSelect, approve, reject);
      card.append(row);
      target.append(card);
    });
  }

  function renderMembers(items) {
    const target = $("#members-list");
    target.replaceChildren();
    if (!Array.isArray(items) || items.length === 0) return clearAndShow(target, message("noMembers"));
    items.forEach((item) => {
      const card = element("article", "data-card");
      card.append(element("h5", "", item.display_name || item.email || item.user_id || "Member"));
      if (item.email) card.append(element("p", "data-meta", item.email));
      card.append(element("p", "data-meta", `${message("role")}: ${roleLabel(item.role)} · ${message("status")}: ${item.approval_status || "pending"}`));
      const controls = element("div", "data-actions");
      const roleSelect = document.createElement("select");
      roleSelect.setAttribute("aria-label", `${message("role")} for ${item.display_name || item.user_id}`);
      [["general_member", message("roleGeneral")], ["department_head", message("roleHead")], ["admin_executive", message("roleAdmin")]].forEach(([value, label]) => {
        const option = document.createElement("option"); option.value = value; option.textContent = label; roleSelect.append(option);
      });
      roleSelect.value = item.role;
      const statusSelect = document.createElement("select");
      statusSelect.setAttribute("aria-label", `${message("status")} for ${item.display_name || item.user_id}`);
      ["pending", "approved", "rejected", "suspended"].forEach((value) => {
        const option = document.createElement("option"); option.value = value; option.textContent = value; statusSelect.append(option);
      });
      statusSelect.value = item.approval_status;
      const save = element("button", "button button-secondary", message("saveMember"));
      save.type = "button";
      save.addEventListener("click", () => updateMember(item.user_id, roleSelect.value, statusSelect.value));
      controls.append(roleSelect, statusSelect, save);
      card.append(controls);
      target.append(card);
    });
  }

  function renderContent(data) {
    const target = $("#content-items-list");
    target.replaceChildren();
    const rows = [
      ...(Array.isArray(data.announcements) ? data.announcements.map((row) => ({ ...row, _type: "announcement", _title: row.title_en })) : []),
      ...(Array.isArray(data.events) ? data.events.map((row) => ({ ...row, _type: "event", _title: row.title_en })) : []),
      ...(Array.isArray(data.gallery) ? data.gallery.map((row) => ({ ...row, _type: "gallery", _title: row.alt_en })) : [])
    ];
    if (rows.length === 0) return clearAndShow(target, message("noContent"));
    rows.forEach((row) => {
      const card = element("article", "data-card");
      card.append(element("h5", "", `${row._title || row.storage_path || "Content"} · ${row._type}`));
      card.append(element("p", "data-meta", `${message(row.status === "published" ? "published" : "draft")}${row.audience ? ` · ${message(row.audience)}` : ""}`));
      const toggle = element("button", "button button-secondary", row.status === "published" ? message("draft") : message("published"));
      toggle.type = "button";
      toggle.addEventListener("click", () => updateContent(row._type, row.id, { status: row.status === "published" ? "draft" : "published" }));
      card.append(toggle);
      target.append(card);
    });
  }

  function contactReplyUrl(email, subject) {
    if (typeof email !== "string") return "";
    const separator = email.lastIndexOf("@");
    if (separator < 1 || separator === email.length - 1) return "";
    const localPart = email.slice(0, separator);
    const domain = email.slice(separator + 1);
    if (/[\r\n]/u.test(email)) return "";
    return `mailto:${encodeURIComponent(localPart)}@${encodeURIComponent(domain)}?subject=${encodeURIComponent(`Re: ${subject || ""}`)}`;
  }

  function renderContactMessages(items) {
    const target = $("#contact-messages-list");
    target.replaceChildren();
    if (!Array.isArray(items) || items.length === 0) {
      return clearAndShow(target, message("noContactMessages"));
    }
    items.forEach((item) => {
      const card = element("article", "data-card contact-message-card");
      card.append(element("h5", "", item.subject || ""));
      card.append(element("p", "data-meta", `${message("contactFrom")}: ${item.name || ""} · ${item.email || ""}`));
      if (typeof item.phone === "string" && item.phone) card.append(element("p", "data-meta", `${message("contactPhone")}: ${item.phone}`));
      if (item.created_at) card.append(element("p", "data-meta", `${message("contactReceived")}: ${dateText(item.created_at)}`));
      card.append(element("p", "contact-message-body", item.message || ""));
      if (item.locale === "en" || item.locale === "bn") {
        card.append(element("p", "data-meta", item.locale === "bn" ? message("contactBengali") : message("contactEnglish")));
      }
      const replyUrl = contactReplyUrl(item.email, item.subject);
      if (replyUrl) {
        const reply = element("a", "button button-secondary", message("contactReply"));
        reply.href = replyUrl;
        card.append(reply);
      }
      target.append(card);
    });
  }

  async function loadStaffWorkspace(role) {
    const staffStatus = $("#staff-status");
    const canManageMembers = role === "admin_executive";
    $("#member-management").hidden = !canManageMembers;
    $("#contact-management").hidden = !canManageMembers;
    $("#content-management").hidden = false;
    const galleryForm = $("#gallery-create-form");
    if (galleryForm) galleryForm.hidden = !canManageMembers;
    const audienceSelect = $("#event-audience");
    if (audienceSelect) {
      const publicOption = audienceSelect.querySelector('option[value="public"]');
      if (publicOption) {
        publicOption.disabled = !canManageMembers;
        publicOption.hidden = !canManageMembers;
      }
      if (!canManageMembers) audienceSelect.value = "members";
    }
    try {
      if (canManageMembers) {
        const data = await api("/api/v1/admin/members");
        renderApplications(data.applications);
        renderMembers(data.members);
        try {
          const inbox = await api("/api/v1/admin/contact");
          renderContactMessages(inbox.messages);
          showStatus($("#contact-inbox-status"), "");
        } catch {
          clearAndShow($("#contact-messages-list"), "");
          showStatus($("#contact-inbox-status"), message("contactInboxFailed"));
        }
      }
      const content = await api("/api/v1/admin/content");
      renderContent(content);
    } catch {
      showStatus(staffStatus, message("adminLoadFailed"));
    }
  }

  async function reviewApplication(applicationId, decision, role) {
    try {
      await api("/api/v1/admin/members", { method: "PATCH", body: { application_id: applicationId, decision, role } });
      showStatus($("#staff-status"), message("reviewSuccess"));
      await loadStaffWorkspace(profile?.role || "admin_executive");
    } catch {
      showStatus($("#staff-status"), message("reviewFailed"));
    }
  }

  async function updateMember(userId, role, approvalStatus) {
    try {
      await api("/api/v1/admin/members", { method: "PATCH", body: { user_id: userId, role, approval_status: approvalStatus } });
      showStatus($("#staff-status"), message("reviewSuccess"));
      await loadStaffWorkspace(profile?.role || "admin_executive");
    } catch {
      showStatus($("#staff-status"), message("reviewFailed"));
    }
  }

  async function updateContent(type, id, patch) {
    try {
      await api("/api/v1/admin/content", { method: "PATCH", body: { type, id, ...patch } });
      showStatus($("#staff-status"), message("contentSaved"));
      const content = await api("/api/v1/admin/content");
      renderContent(content);
    } catch {
      showStatus($("#staff-status"), message("contentFailed"));
    }
  }

  function formObject(form) {
    return Object.fromEntries(new FormData(form).entries());
  }

  function asIso(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }

  async function createContent(form, type) {
    setBusy(form, true);
    try {
      const data = formObject(form);
      if (type === "event") {
        data.starts_at = asIso(data.starts_at);
        data.ends_at = asIso(data.ends_at);
        ["location_en", "location_bn"].forEach((key) => { data[key] = data[key].trim() || null; });
      }
      if (type === "gallery") data.permission_confirmed = $("#gallery-permission").checked;
      await api("/api/v1/admin/content", { method: "POST", body: { type, ...data } });
      form.reset();
      if (type === "event") $("#event-timezone").value = "Asia/Dhaka";
      showStatus($("#staff-status"), type === "gallery" && data.status === "published" && !data.permission_confirmed ? message("permissionNeeded") : message("contentSaved"));
      const content = await api("/api/v1/admin/content");
      renderContent(content);
    } catch {
      showStatus($("#staff-status"), message("contentFailed"));
    } finally {
      setBusy(form, false);
    }
  }

  async function init() {
    const configStatus = $("#config-message");
    configStatus.hidden = false;
    showStatus(configStatus, message("configLoading"));
    try {
      const response = await fetch("/api/v1/config", { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10000) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || typeof result.supabaseUrl !== "string" || typeof result.publishableKey !== "string" || !result.supabaseUrl || !result.publishableKey) {
        revealAuthPanels();
        showStatus(configStatus, message("configMissing"));
        showStatus($("#auth-captcha-status"), message("authCaptchaFailed"));
        updateAuthSubmit();
        return;
      }
      const url = new URL(result.supabaseUrl);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("invalid_config");
      config = {
        supabaseUrl: url.origin,
        publishableKey: result.publishableKey,
        turnstileSiteKey: typeof result.turnstileSiteKey === "string" ? result.turnstileSiteKey : ""
      };
      configStatus.hidden = true;
      const authCallback = parseAuthCallback(location.hash);
      if (authCallback) {
        saveSession(authCallback.session);
        history.replaceState(null, "", `${location.pathname}${location.search}`);
        if (authCallback.type === "recovery") {
          setAuthMode("update");
        }
      }
      const active = await getSession();
      if (active && authCallback?.type !== "recovery") {
        try {
          await loadApplicationState();
          if (authCallback?.type === "signup") showStatus($("#account-status"), message("emailConfirmed"));
          if (location.hash === "#account-dashboard") requestAnimationFrame(() => $("#account-dashboard").scrollIntoView({ block: "start" }));
        }
        catch {
          clearSession();
          $("#account-dashboard").hidden = true;
          $("#staff-workspace").hidden = true;
          revealAuthPanels();
          configStatus.hidden = false;
          showStatus(configStatus, message("loadFailed"));
        }
      } else if (authCallback?.type === "recovery" || !$("#password-update-panel").hidden) {
        revealAuthPanels();
      } else {
        $("#account-dashboard").hidden = true;
        revealAuthPanels();
      }
    } catch {
      revealAuthPanels();
      showStatus(configStatus, message("configFailed"));
      if (!config) {
        showStatus($("#auth-captcha-status"), message("authCaptchaFailed"));
        updateAuthSubmit();
      }
    }
  }

  function revealAuthPanels() {
    $("#account-loading").hidden = true;
    $("#account-access").hidden = false;
    $("#auth-panels").hidden = false;
    if (config && authMode !== "update") prepareAuthCaptcha(config.turnstileSiteKey);
  }

  $("#auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const mode = authMode;
    setBusy(form, true);
    if (mode === "signin") showStatus($("#signin-status"), message("loginWorking"));
    try {
      if (mode === "signin") {
        const response = await authRequest("token?grant_type=password", { email: localizedField(form, "email"), password: localizedField(form, "password") }, "POST", "", true);
        saveSession(response);
        location.replace("/profile");
        return;
      }
      if (mode === "signup") {
        const redirect = new URL("/account", location.origin).toString();
        const response = await authRequest(`signup?redirect_to=${encodeURIComponent(redirect)}`, {
          email: localizedField(form, "email"),
          password: localizedField(form, "password"),
          data: { full_name: localizedField(form, "full_name") }
        }, "POST", "", true);
        if (response.access_token && response.refresh_token) {
          saveSession(response);
          location.replace("/profile");
        } else {
          const status = response.access_token ? "signupSession" : "signupSuccess";
          form.reset();
          setAuthMode("signup");
          showStatus($("#signup-status"), message(status));
        }
        return;
      }
      if (mode === "recovery") {
        const redirect = new URL("/account", location.origin).toString();
        await authRequest(`recover?redirect_to=${encodeURIComponent(redirect)}`, { email: localizedField(form, "email") }, "POST", "", true);
        showStatus($("#recovery-status"), message("recoverySent"));
      }
    } catch (error) {
      if (mode === "signin") {
        const statusKey = ({
          captcha: "loginCaptchaFailed",
          unconfirmed: "loginUnconfirmed",
          rate_limited: "loginRateLimited",
          timeout: "loginTimedOut",
          invalid_credentials: "loginInvalid",
          network: "loginConnectionFailed",
          failed: "loginFailed"
        })[classifySignInError(error)];
        showStatus($("#signin-status"), message(statusKey));
      } else if (mode === "signup") {
        showStatus($("#signup-status"), message("signupFailed"));
      } else if (mode === "recovery") {
        showStatus($("#recovery-status"), message("recoveryFailed"));
      }
      if (config?.turnstileSiteKey) showStatus($("#auth-captcha-status"), message("authCaptchaPrompt"));
    } finally { setBusy(form, false); }
  });

  $$('[data-password-toggle]').forEach((button) => {
    button.addEventListener("click", () => {
      const input = document.getElementById(button.getAttribute("aria-controls"));
      if (!(input instanceof HTMLInputElement)) return;
      const visible = input.type === "password";
      input.type = visible ? "text" : "password";
      button.setAttribute("aria-pressed", String(visible));
      $("[data-show-label]", button).hidden = visible;
      $("[data-hide-label]", button).hidden = !visible;
    });
  });

  $("#password-update-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(form, true);
    try {
      const active = await getSession();
      if (!active) throw new Error("session_missing");
      await authRequest("user", { password: localizedField(form, "password") }, "PUT", active.access_token);
      showStatus($("#password-update-status"), message("passwordChanged"));
      location.replace("/profile");
    } catch { showStatus($("#password-update-status"), message("passwordChangeFailed")); }
    finally { setBusy(form, false); }
  });

  $$("#auth-mode-switch [data-auth-mode-button]").forEach((button) => {
    button.addEventListener("click", () => setAuthMode(button.dataset.authModeButton));
  });
  $("#auth-captcha-retry").addEventListener("click", () => prepareAuthCaptcha(config?.turnstileSiteKey, true));
  $("[data-show-recovery]").addEventListener("click", () => {
    setAuthMode("recovery");
    $("#auth-email").focus();
  });
  $("[data-hide-recovery]").addEventListener("click", () => {
    setAuthMode("signin");
    $("#auth-email").focus();
  });

  $("#signout-button").addEventListener("click", async () => {
    const active = await getSession();
    let failed = false;
    if (active) {
      try { await authRequest("logout?scope=global", undefined, "POST", active.access_token); }
      catch { failed = true; }
    }
    clearSession();
    $("#account-dashboard").hidden = true;
    revealAuthPanels();
    $("#staff-workspace").replaceChildren();
    delete $("#staff-workspace").dataset.staffLoaded;
    $("#staff-workspace").hidden = true;
    setAuthMode("signin");
    $("#auth-password").value = "";
    showStatus($("#signin-status"), failed ? message("signoutFailed") : message("signedOut"));
    $("#auth-email").focus();
  });

  document.addEventListener("submit", (event) => {
    const contentType = {
      "announcement-create-form": "announcement",
      "event-create-form": "event",
      "gallery-create-form": "gallery",
    }[event.target?.id];
    if (!contentType) return;
    event.preventDefault();
    void createContent(event.target, contentType);
  });

  const requestedMode = new URLSearchParams(location.search).get("mode");
  setAuthMode(requestedMode === "signup" ? "signup" : "signin");
  void init();
})();
