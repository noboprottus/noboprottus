(() => {
  "use strict";

  const SESSION_KEY = "noboprottus.account.session.v1";
  const $ = (selector) => document.querySelector(selector);
  const isBengali = () => document.documentElement.lang === "bn";
  const copy = {
    en: {
      loading: "Loading your profile…",
      loadFailed: "Your profile could not be loaded. Check your connection and reload the page.",
      saved: "Profile updated.",
      saveFailed: "Your profile could not be saved. Try again.",
      statusPending: "Pending review",
      statusApproved: "Approved",
      statusRejected: "Not approved",
      statusSuspended: "Paused",
      statusCopyPending: "Staff will review your membership application.",
      statusCopyApproved: "Your member access is active.",
      statusCopyRejected: "Contact the Noboprottus team if you need more information.",
      statusCopySuspended: "Member access is paused. You can still use public pages.",
      statusCopyNone: "Your account is ready. Membership applications are available from your profile.",
      roleGeneral: "General member",
      roleHead: "Department head",
      roleAdmin: "Admin / executive",
      verified: "Verified",
      unverified: "Not verified",
      verifyBeforeSave: "Verify your email address to update your profile.",
      emailVerification: "Verify your email address to view application details.",
      applicationLoadFailed: "Application details could not be loaded right now.",
      noApplication: "You have not submitted a membership application.",
      applicationIntro: "Tell us where you would like to help and why. A WhatsApp number is optional and helps us reach you about your application.",
      applicationSent: "Application received. Staff will review it before granting member access.",
      applicationFailed: "We could not submit your application. Check the fields and try again.",
      applicationExists: "An application already exists for this account.",
      applicationStatus: "Application status",
      department: "Department",
      whatsapp: "WhatsApp number",
      submitted: "Submitted",
      reviewed: "Reviewed",
      motivation: "Motivation",
      signedOut: "You have been signed out.",
      signoutFailed: "The browser session was cleared. The sign-out request could not be confirmed."
    },
    bn: {
      loading: "আপনার প্রোফাইল লোড হচ্ছে…",
      loadFailed: "প্রোফাইল লোড করা যায়নি। সংযোগ দেখে পৃষ্ঠা আবার লোড করুন।",
      saved: "প্রোফাইল আপডেট হয়েছে।",
      saveFailed: "প্রোফাইল সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।",
      statusPending: "পর্যালোচনাধীন",
      statusApproved: "অনুমোদিত",
      statusRejected: "অনুমোদিত হয়নি",
      statusSuspended: "স্থগিত",
      statusCopyPending: "কর্মীরা আপনার সদস্যতার আবেদন পর্যালোচনা করবেন।",
      statusCopyApproved: "আপনার সদস্য প্রবেশাধিকার চালু আছে।",
      statusCopyRejected: "আরও তথ্যের জন্য নবপ্রত্যুষ টিমের সঙ্গে যোগাযোগ করুন।",
      statusCopySuspended: "সদস্য প্রবেশাধিকার স্থগিত। পাবলিক পৃষ্ঠা ব্যবহার করতে পারবেন।",
      statusCopyNone: "আপনার অ্যাকাউন্ট প্রস্তুত। প্রোফাইল থেকেই সদস্যতার আবেদন করতে পারেন।",
      roleGeneral: "সাধারণ সদস্য",
      roleHead: "বিভাগীয় প্রধান",
      roleAdmin: "প্রশাসক / নির্বাহী",
      verified: "যাচাইকৃত",
      unverified: "যাচাই হয়নি",
      verifyBeforeSave: "প্রোফাইল আপডেট করতে ইমেইল ঠিকানা যাচাই করুন।",
      emailVerification: "আবেদনের তথ্য দেখতে ইমেইল ঠিকানা যাচাই করুন।",
      applicationLoadFailed: "এখন আবেদনের তথ্য লোড করা যায়নি।",
      noApplication: "আপনি এখনো সদস্যতার আবেদন জমা দেননি।",
      applicationIntro: "কোন কাজে যুক্ত হতে চান এবং কেন, তা জানান। আবেদন সম্পর্কে যোগাযোগের জন্য চাইলে হোয়াটসঅ্যাপ নম্বর দিতে পারেন।",
      applicationSent: "আবেদন জমা হয়েছে। সদস্য সুবিধা দেওয়ার আগে কর্মীরা এটি পর্যালোচনা করবেন।",
      applicationFailed: "আবেদন জমা দেওয়া যায়নি। তথ্য দেখে আবার চেষ্টা করুন।",
      applicationExists: "এই অ্যাকাউন্ট থেকে ইতিমধ্যে আবেদন করা হয়েছে।",
      applicationStatus: "আবেদনের অবস্থা",
      department: "বিভাগ",
      whatsapp: "হোয়াটসঅ্যাপ নম্বর",
      submitted: "জমা হয়েছে",
      reviewed: "পর্যালোচনা হয়েছে",
      motivation: "আবেদনের কারণ",
      signedOut: "আপনি সাইন আউট করেছেন।",
      signoutFailed: "ব্রাউজার সেশন মুছে ফেলা হয়েছে। সাইন আউট নিশ্চিত করা যায়নি।"
    }
  };
  const message = (key) => copy[isBengali() ? "bn" : "en"][key] || copy.en[key] || key;
  let config = null;
  let session = null;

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

  async function authRequest(path, body, method = "POST", token = "") {
    const headers = { apikey: config.publishableKey, "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetch(`${config.supabaseUrl}/auth/v1/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error("auth_request_failed");
    return response;
  }

  async function getSession() {
    if (!session) return null;
    if (session.expires_at > Date.now() + 60000) return session;
    try {
      const response = await authRequest("token?grant_type=refresh_token", { refresh_token: session.refresh_token });
      saveSession(await response.json());
      return session;
    } catch {
      clearSession();
      return null;
    }
  }

  async function api(path, options = {}) {
    const active = await getSession();
    if (!active) throw new Error("session_missing");
    const response = await fetch(path, {
      method: options.method || "GET",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${active.access_token}`,
        ...(options.body ? { "content-type": "application/json" } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(12000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(typeof data.error === "string" ? data.error : "api_failed");
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function setStatus(target, text) {
    target.textContent = text;
  }

  function roleLabel(role) {
    if (role === "department_head") return message("roleHead");
    if (role === "admin_executive") return message("roleAdmin");
    return message("roleGeneral");
  }

  function dateText(value) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat(isBengali() ? "bn-BD" : "en", { dateStyle: "medium" }).format(date);
  }

  function detail(label, value, wide = false) {
    const section = document.createElement("section");
    section.className = wide ? "application-detail application-detail-wide" : "application-detail";
    const heading = document.createElement("h3");
    heading.textContent = label;
    const content = document.createElement("p");
    content.textContent = value;
    section.append(heading, content);
    return section;
  }

  function statusText(status) {
    return ({ pending: message("statusPending"), approved: message("statusApproved"), rejected: message("statusRejected"), suspended: message("statusSuspended") })[status] || message("statusPending");
  }

  function renderApplication(application, profile) {
    const target = $("#application-details");
    const form = $("#profile-application-form");
    form.hidden = true;
    target.replaceChildren();
    if (!profile.emailVerified) {
      target.append(detail("", message("emailVerification")));
      return;
    }
    if (application?.loadFailed) {
      target.append(detail("", message("applicationLoadFailed")));
      return;
    }
    if (!application) {
      target.append(detail("", message("noApplication")));
      const applicationApprovalStatus = profile.profile?.approval_status || "pending";
      form.hidden = applicationApprovalStatus !== "pending";
      return;
    }
    target.append(detail(message("applicationStatus"), statusText(application.status)));
    if (application.department_interest) target.append(detail(message("department"), application.department_interest));
    if (application.whatsapp_number) target.append(detail(message("whatsapp"), application.whatsapp_number));
    if (application.created_at) target.append(detail(message("submitted"), dateText(application.created_at)));
    if (application.reviewed_at) target.append(detail(message("reviewed"), dateText(application.reviewed_at)));
    if (application.motivation) target.append(detail(message("motivation"), application.motivation, true));
  }

  function fillProfile(profileData, applicationData) {
    const profile = profileData.profile;
    const status = profile.approval_status || "pending";
    const statusCopy = ({
      pending: message("statusCopyPending"),
      approved: message("statusCopyApproved"),
      rejected: message("statusCopyRejected"),
      suspended: message("statusCopySuspended")
    })[status] || message("statusCopyNone");
    $("#profile-status").textContent = statusText(status);
    $("#profile-status-copy").textContent = statusCopy;
    $("#profile-name").value = profile.display_name || "";
    $("#profile-email").value = profileData.email || "";
    $("#profile-role").textContent = roleLabel(profile.role);
    const approved = status === "approved";
    $("#profile-management-link").hidden = !approved || profile.role !== "admin_executive";
    $("#profile-department-link").hidden = !approved || profile.role !== "department_head";
    $("#profile-created").textContent = dateText(profile.created_at);
    $("#profile-email-status").textContent = profileData.emailVerified ? message("verified") : message("unverified");
    $("#profile-save").disabled = !profileData.emailVerified;
    if (!profileData.emailVerified) setStatus($("#profile-form-status"), message("verifyBeforeSave"));
    $("#profile-content").hidden = false;
    $("#profile-signed-out").hidden = true;
    renderApplication(applicationData?.loadFailed ? { loadFailed: true } : applicationData?.application || null, profileData);
  }

  async function init() {
    session = loadSession();
    setStatus($("#profile-feedback"), message("loading"));
    try {
      const configResponse = await fetch("/api/v1/config", { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(12000) });
      const configData = await configResponse.json().catch(() => ({}));
      if (!configResponse.ok || typeof configData.supabaseUrl !== "string" || typeof configData.publishableKey !== "string") throw new Error("config_failed");
      const url = new URL(configData.supabaseUrl);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("config_failed");
      config = { supabaseUrl: url.origin, publishableKey: configData.publishableKey };
      const active = await getSession();
      if (!active) {
        $("#profile-signed-out").hidden = false;
        $("#profile-content").hidden = true;
        setStatus($("#profile-feedback"), "");
        return;
      }
      const profileData = await api("/api/v1/profile");
      let applicationData = null;
      if (profileData.emailVerified) {
        try { applicationData = await api("/api/v1/applications"); }
        catch { applicationData = { loadFailed: true }; }
      }
      fillProfile(profileData, applicationData);
      setStatus($("#profile-feedback"), "");
    } catch (error) {
      if (error?.status === 401 || error?.message === "session_missing") {
        clearSession();
        $("#profile-signed-out").hidden = false;
        $("#profile-content").hidden = true;
        setStatus($("#profile-feedback"), "");
        return;
      }
      $("#profile-content").hidden = true;
      $("#profile-signed-out").hidden = false;
      setStatus($("#profile-feedback"), message("loadFailed"));
    }
  }

  $("#profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $("#profile-save");
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    setStatus($("#profile-form-status"), "");
    try {
      const result = await api("/api/v1/profile", {
        method: "PATCH",
        body: { display_name: new FormData(form).get("display_name")?.toString().trim() || "" }
      });
      $("#profile-name").value = result.profile.display_name;
      setStatus($("#profile-form-status"), message("saved"));
    } catch {
      setStatus($("#profile-form-status"), message("saveFailed"));
    } finally {
      button.disabled = false;
      button.setAttribute("aria-busy", "false");
    }
  });

  $("#profile-application-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $("#profile-application-submit");
    const values = new FormData(form);
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    setStatus($("#profile-application-status"), "");
    try {
      const result = await api("/api/v1/applications", {
        method: "POST",
        body: {
          department_interest: values.get("department_interest")?.toString().trim() || "",
          whatsapp_number: values.get("whatsapp_number")?.toString().trim() || "",
          motivation: values.get("motivation")?.toString().trim() || ""
        }
      });
      renderApplication(result.application, { emailVerified: true, profile: { approval_status: "pending" } });
      setStatus($("#profile-feedback"), message("applicationSent"));
      form.reset();
    } catch (error) {
      setStatus($("#profile-application-status"), error.message === "application_exists" || error.status === 409 ? message("applicationExists") : message("applicationFailed"));
    } finally {
      button.disabled = false;
      button.setAttribute("aria-busy", "false");
    }
  });

  $("#profile-signout").addEventListener("click", async () => {
    let failed = false;
    const active = await getSession();
    if (active && config) {
      try { await authRequest("logout?scope=global", undefined, "POST", active.access_token); }
      catch { failed = true; }
    }
    clearSession();
    $("#profile-content").hidden = true;
    $("#profile-signed-out").hidden = false;
    setStatus($("#profile-feedback"), failed ? message("signoutFailed") : message("signedOut"));
  });

  void init();
})();
