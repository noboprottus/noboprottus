(() => {
  const form = document.getElementById("contact-form");
  if (!form) return;

  const status = document.getElementById("contact-status");
  const submitButton = document.getElementById("contact-submit");
  const language = document.documentElement.dataset.lang === "bn" ? "bn" : "en";
  const copy = {
    en: {
      setup: "This form is not ready yet. Spam protection must be configured before messages can be sent. Please try again later.",
      loading: "Loading spam protection…",
      challenge: "Complete the spam protection check before sending your message.",
      sending: "Sending your message…",
      sent: "Your message was sent. Thank you for getting in touch.",
      validation: "Please check the form fields and try again.",
      spam: "The spam protection check did not pass. Please try again.",
      limited: "Too many messages were sent recently. Please wait and try again.",
      failed: "We couldn’t send your message right now. Please try again later.",
    },
    bn: {
      setup: "ফর্মটি এখনো প্রস্তুত নয়। বার্তা পাঠানোর আগে স্প্যাম প্রতিরোধ ব্যবস্থা কনফিগার করতে হবে। পরে আবার চেষ্টা করুন।",
      loading: "স্প্যাম প্রতিরোধ ব্যবস্থা লোড হচ্ছে…",
      challenge: "বার্তা পাঠানোর আগে স্প্যাম প্রতিরোধ যাচাই সম্পন্ন করুন।",
      sending: "আপনার বার্তা পাঠানো হচ্ছে…",
      sent: "আপনার বার্তা পাঠানো হয়েছে। যোগাযোগ করার জন্য ধন্যবাদ।",
      validation: "ফর্মের তথ্যগুলো পরীক্ষা করে আবার চেষ্টা করুন।",
      spam: "স্প্যাম প্রতিরোধ যাচাই সম্পন্ন হয়নি। আবার চেষ্টা করুন।",
      limited: "অল্প সময়ে অনেক বার্তা পাঠানো হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।",
      failed: "এখন আপনার বার্তা পাঠানো যায়নি। পরে আবার চেষ্টা করুন।",
    },
  }[language];
  const setStatus = (message) => { status.textContent = message; };
  const initialize = (siteKey) => {
  if (typeof siteKey !== "string" || siteKey.trim() === "") {
    setStatus(copy.setup);
    submitButton.disabled = true;
    return;
  }

  let challengeToken = "";
  let widgetId = null;
  submitButton.disabled = true;
  setStatus(copy.loading);

  const renderChallenge = () => {
    if (!window.turnstile || widgetId !== null) return;
    widgetId = window.turnstile.render("#contact-turnstile", {
      sitekey: siteKey.trim(),
      language,
      callback(token) {
        challengeToken = token;
        submitButton.disabled = false;
        setStatus("");
      },
      "expired-callback"() {
        challengeToken = "";
        submitButton.disabled = true;
        setStatus(copy.challenge);
      },
      "error-callback"() {
        challengeToken = "";
        submitButton.disabled = true;
        setStatus(copy.failed);
      },
      "timeout-callback"() {
        challengeToken = "";
        submitButton.disabled = true;
        setStatus(copy.challenge);
      },
    });
  };

  if (window.turnstile) {
    renderChallenge();
  } else {
    const challengeScript = document.createElement("script");
    challengeScript.src = `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&hl=${language}`;
    challengeScript.async = true;
    challengeScript.defer = true;
    challengeScript.addEventListener("load", renderChallenge, { once: true });
    challengeScript.addEventListener("error", () => {
      submitButton.disabled = true;
      setStatus(copy.failed);
    }, { once: true });
    document.head.append(challengeScript);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.checkValidity()) {
      form.reportValidity();
      return;
    }
    if (!challengeToken) {
      setStatus(copy.challenge);
      return;
    }

    const payload = {
      name: form.elements.name.value,
      email: form.elements.email.value,
      subject: form.elements.subject.value,
      message: form.elements.message.value,
      locale: language,
      turnstile_token: challengeToken,
      website: form.elements.website.value,
    };
    submitButton.disabled = true;
    form.setAttribute("aria-busy", "true");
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
        challengeToken = "";
        if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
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
      setStatus(errorMessage);
    } catch {
      challengeToken = "";
      if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
      setStatus(copy.failed);
    } finally {
      form.removeAttribute("aria-busy");
      submitButton.disabled = !challengeToken;
    }
  });
  };

  const configuredKey = window.NOBOPROTTUS_CONFIG?.turnstileSiteKey;
  if (typeof configuredKey === "string" && configuredKey.trim()) {
    initialize(configuredKey);
  } else {
    fetch("/api/v1/config", { headers: { accept: "application/json" }, cache: "no-store" })
      .then((response) => response.ok ? response.json() : {})
      .then((config) => initialize(config?.turnstileSiteKey ?? ""))
      .catch(() => initialize(""));
  }
})();
