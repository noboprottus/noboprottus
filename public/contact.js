(() => {
  const form = document.getElementById("contact-form");
  if (!form) return;

  const status = document.getElementById("contact-status");
  const captchaStatus = document.getElementById("contact-captcha-status");
  const retryButton = document.getElementById("contact-challenge-retry");
  const submitButton = document.getElementById("contact-submit");
  const language = document.documentElement.lang === "bn" ? "bn" : "en";
  const copy = {
    en: {
      setup: "This form is not ready yet. Spam protection must be configured before messages can be sent. Please try again later.",
      loading: "Loading spam protection…",
      challenge: "Complete the spam protection check to send your message.",
      ready: "Spam protection check complete.",
      captchaFailed: "Spam protection could not be loaded. Retry the challenge.",
      captchaTimedOut: "The spam check timed out. Retry the challenge.",
      sending: "Sending your message…",
      sent: "Your message was sent. Thank you for getting in touch.",
      validation: "Please check the highlighted fields and try again.",
      nameRequired: "Enter your name.",
      emailRequired: "Enter your email address.",
      emailInvalid: "Enter a valid email address.",
      subjectRequired: "Enter a subject.",
      messageRequired: "Enter a message.",
      spam: "The spam protection check did not pass. Please complete it again.",
      limited: "Too many messages were sent recently. Please wait and try again.",
      failed: "We couldn’t send your message right now. Please try again later.",
    },
    bn: {
      setup: "ফর্মটি এখনো প্রস্তুত নয়। বার্তা পাঠানোর আগে স্প্যাম প্রতিরোধ ব্যবস্থা কনফিগার করতে হবে। পরে আবার চেষ্টা করুন।",
      loading: "স্প্যাম প্রতিরোধ ব্যবস্থা লোড হচ্ছে…",
      challenge: "বার্তা পাঠাতে স্প্যাম প্রতিরোধ যাচাই সম্পন্ন করুন।",
      ready: "স্প্যাম প্রতিরোধ যাচাই সম্পন্ন হয়েছে।",
      captchaFailed: "স্প্যাম প্রতিরোধ ব্যবস্থা লোড হয়নি। আবার চেষ্টা করুন।",
      captchaTimedOut: "স্প্যাম যাচাইয়ের সময় শেষ হয়েছে। আবার চেষ্টা করুন।",
      sending: "আপনার বার্তা পাঠানো হচ্ছে…",
      sent: "আপনার বার্তা পাঠানো হয়েছে। যোগাযোগের জন্য ধন্যবাদ।",
      validation: "চিহ্নিত ঘরগুলো ঠিক করে আবার চেষ্টা করুন।",
      nameRequired: "আপনার নাম লিখুন।",
      emailRequired: "আপনার ইমেইল ঠিকানা লিখুন।",
      emailInvalid: "সঠিক ইমেইল ঠিকানা লিখুন।",
      subjectRequired: "বিষয় লিখুন।",
      messageRequired: "বার্তা লিখুন।",
      spam: "স্প্যাম প্রতিরোধ যাচাই সম্পন্ন হয়নি। আবার যাচাই করুন।",
      limited: "অল্প সময়ে অনেক বার্তা পাঠানো হয়েছে। কিছুক্ষণ পর চেষ্টা করুন।",
      failed: "এখন বার্তা পাঠানো যায়নি। পরে আবার চেষ্টা করুন।",
    },
  }[language];

  const fieldMessages = {
    "contact-name": "nameRequired",
    "contact-email": "emailRequired",
    "contact-subject": "subjectRequired",
    "contact-message": "messageRequired",
  };
  const setStatus = (message) => { status.textContent = message; };
  const setCaptchaStatus = (message) => { captchaStatus.textContent = message; };
  let challengeToken = "";
  let widgetId = null;
  let loadTimer = null;
  let challengeTimer = null;
  let challengeAttempt = 0;

  function updateSubmit() {
    submitButton.disabled = !challengeToken || submitButton.getAttribute("aria-busy") === "true";
  }

  function failChallenge(attempt, message) {
    if (attempt !== challengeAttempt) return;
    clearTimeout(loadTimer);
    clearTimeout(challengeTimer);
    challengeToken = "";
    setCaptchaStatus(message);
    retryButton.hidden = false;
    updateSubmit();
  }

  function watchChallenge(attempt) {
    clearTimeout(challengeTimer);
    challengeTimer = setTimeout(() => failChallenge(attempt, copy.captchaTimedOut), 30000);
  }

  function renderChallenge(siteKey, attempt) {
    if (attempt !== challengeAttempt || !window.turnstile || widgetId !== null) return;
    retryButton.hidden = true;
    setCaptchaStatus(copy.challenge);
    try {
      widgetId = window.turnstile.render("#contact-turnstile", {
        sitekey: siteKey,
        size: "flexible",
        language: language === "bn" ? "auto" : "en",
        callback(token) {
          if (attempt !== challengeAttempt) return;
          clearTimeout(challengeTimer);
          challengeToken = token;
          retryButton.hidden = true;
          setCaptchaStatus(copy.ready);
          updateSubmit();
        },
        "expired-callback"() {
          if (attempt !== challengeAttempt) return;
          challengeToken = "";
          setCaptchaStatus(copy.challenge);
          updateSubmit();
          watchChallenge(attempt);
        },
        "error-callback"() {
          failChallenge(attempt, copy.captchaFailed);
        },
        "timeout-callback"() {
          failChallenge(attempt, copy.captchaTimedOut);
        },
      });
      clearTimeout(loadTimer);
      if (!challengeToken) watchChallenge(attempt);
    } catch {
      widgetId = null;
      failChallenge(attempt, copy.captchaFailed);
    }
    updateSubmit();
  }

  function startChallenge(siteKey) {
    challengeAttempt += 1;
    const attempt = challengeAttempt;
    clearTimeout(loadTimer);
    clearTimeout(challengeTimer);
    challengeToken = "";
    widgetId = null;
    submitButton.disabled = true;
    retryButton.hidden = true;
    setCaptchaStatus(copy.loading);
    document.getElementById("contact-turnstile").replaceChildren();

    if (window.turnstile) {
      renderChallenge(siteKey, attempt);
      return;
    }

    document.getElementById("contact-turnstile-api")?.remove();
    const script = document.createElement("script");
    script.id = "contact-turnstile-api";
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.defer = true;
    script.addEventListener("load", () => {
      if (attempt !== challengeAttempt) return;
      clearTimeout(loadTimer);
      if (!window.turnstile) failChallenge(attempt, copy.captchaFailed);
      else renderChallenge(siteKey, attempt);
    }, { once: true });
    script.addEventListener("error", () => failChallenge(attempt, copy.captchaFailed), { once: true });
    loadTimer = setTimeout(() => failChallenge(attempt, copy.captchaFailed), 15000);
    document.head.append(script);
  }

  function validateField(field) {
    if (!field || !fieldMessages[field.id]) return true;
    const error = document.getElementById(fieldMessages[field.id] === "emailRequired"
      ? "contact-email-error"
      : field.id + "-error");
    const value = field.value.trim();
    let message = "";
    if (!value) message = copy[fieldMessages[field.id]];
    else if (field.id === "contact-email" && !field.validity.valid) message = copy.emailInvalid;
    if (message) {
      error.textContent = message;
      error.hidden = false;
      field.setAttribute("aria-invalid", "true");
      return false;
    }
    error.textContent = "";
    error.hidden = true;
    field.removeAttribute("aria-invalid");
    return true;
  }

  const fields = Object.keys(fieldMessages).map((id) => document.getElementById(id));
  for (const field of fields) {
    field.addEventListener("blur", () => validateField(field));
    field.addEventListener("input", () => {
      if (field.getAttribute("aria-invalid") === "true") validateField(field);
    });
  }

  retryButton.addEventListener("click", () => startChallenge(window.NOBOPROTTUS_CONFIG?.turnstileSiteKey || configuredKey));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const invalidField = fields.find((field) => !validateField(field));
    if (invalidField) {
      setStatus(copy.validation);
      invalidField.focus();
      return;
    }
    if (!challengeToken) {
      setCaptchaStatus(copy.challenge);
      return;
    }

    const payload = {
      name: form.elements.name.value.trim(),
      email: form.elements.email.value.trim(),
      phone: form.elements.phone.value.trim(),
      subject: form.elements.subject.value.trim(),
      message: form.elements.message.value.trim(),
      locale: language,
      turnstile_token: challengeToken,
      website: form.elements.website.value,
    };
    submitButton.disabled = true;
    submitButton.setAttribute("aria-busy", "true");
    setStatus(copy.sending);

    try {
      const response = await fetch("/api/v1/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "same-origin",
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 201 && result?.ok === true) {
        form.reset();
        fields.forEach((field) => {
          field.removeAttribute("aria-invalid");
          const error = document.getElementById(field.id + "-error");
          error.textContent = "";
          error.hidden = true;
        });
        challengeToken = "";
        if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
        setCaptchaStatus(copy.challenge);
        setStatus(copy.sent);
        return;
      }
      const errorMessage = {
        validation_failed: copy.validation,
        spam_check_failed: copy.spam,
        rate_limited: copy.limited,
      }[result?.error] ?? copy.failed;
      challengeToken = "";
      if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
      setCaptchaStatus(result?.error === "spam_check_failed" ? copy.captchaFailed : copy.challenge);
      setStatus(errorMessage);
    } catch {
      challengeToken = "";
      if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
      setCaptchaStatus(copy.challenge);
      setStatus(copy.failed);
    } finally {
      submitButton.removeAttribute("aria-busy");
      updateSubmit();
    }
  });

  const configuredKey = window.NOBOPROTTUS_CONFIG?.turnstileSiteKey;
  if (typeof configuredKey === "string" && configuredKey.trim()) {
    startChallenge(configuredKey.trim());
  } else {
    fetch("/api/v1/config", { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10000) })
      .then((response) => response.ok ? response.json() : {})
      .then((config) => {
        const siteKey = typeof config?.turnstileSiteKey === "string" ? config.turnstileSiteKey.trim() : "";
        if (siteKey) {
          window.NOBOPROTTUS_CONFIG = { ...window.NOBOPROTTUS_CONFIG, turnstileSiteKey: siteKey };
          startChallenge(siteKey);
        } else {
          setCaptchaStatus(copy.setup);
        }
      })
      .catch(() => setCaptchaStatus(copy.setup));
  }
})();
