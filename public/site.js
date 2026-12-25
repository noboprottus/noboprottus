(() => {
  const scriptUrl = document.currentScript?.src || new URL("site.js", location.href).href;
  const siteRoot = new URL(".", scriptUrl);
  const STATE_KEY = "noboprottus.language-state.v1";
  const routeLanguage = () => location.pathname.split("/").includes("bn") ? "bn" : "en";
  const normalizedPath = (path) => path.replace(/\/+$/u, "") || "/";

  const setLanguage = (language) => {
    document.body.dataset.lang = language;
    document.documentElement.dataset.lang = language;
    document.documentElement.lang = language;

    const title = document.querySelector("title");
    const localizedTitle = title?.getAttribute("data-" + language);
    if (localizedTitle) title.textContent = localizedTitle;

    const description = document.querySelector('meta[name="description"]');
    if (description?.dataset[language]) description.content = description.dataset[language];

    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) {
      themeColor.content = getComputedStyle(document.documentElement).getPropertyValue("--header-surface").trim();
    }

    document.querySelectorAll("[data-language-link]").forEach((link) => {
      if (link.dataset.languageLink === language) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  };

  function captureForms() {
    return [...document.forms].filter((form) => form.id).map((form) => ({
      id: form.id,
      fields: [...form.elements].filter((field) => {
        if (!field.id || field.disabled) return false;
        return !["password", "hidden", "file", "submit", "button", "reset"].includes(field.type);
      }).map((field) => ({
        id: field.id,
        value: field.value,
        checked: field.type === "checkbox" || field.type === "radio" ? field.checked : undefined,
      })),
    }));
  }

  function restoreLanguageState() {
    let saved;
    try {
      saved = JSON.parse(sessionStorage.getItem(STATE_KEY) || "null");
    } catch {
      return;
    }
    if (!saved || normalizedPath(saved.targetPath || "") !== normalizedPath(location.pathname)) return;
    sessionStorage.removeItem(STATE_KEY);

    for (const formState of saved.forms || []) {
      const form = document.getElementById(formState.id);
      if (!form) continue;
      for (const fieldState of formState.fields || []) {
        const field = document.getElementById(fieldState.id);
        if (!field || !form.contains(field)) continue;
        if (field.type === "checkbox" || field.type === "radio") field.checked = Boolean(fieldState.checked);
        else field.value = fieldState.value;
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }

    window.addEventListener("load", () => {
      requestAnimationFrame(() => window.scrollTo(saved.scrollX || 0, saved.scrollY || 0));
    }, { once: true });
  }

  document.querySelectorAll("[data-language-link]").forEach((link) => {
    link.addEventListener("click", (event) => {
      const language = link.dataset.languageLink;
      if (language === routeLanguage()) {
        event.preventDefault();
        return;
      }

      event.preventDefault();
      const target = new URL(link.href);
      target.search = location.search;
      target.hash = location.hash;
      try {
        sessionStorage.setItem(STATE_KEY, JSON.stringify({
          targetPath: target.pathname,
          scrollX: window.scrollX,
          scrollY: window.scrollY,
          forms: captureForms(),
        }));
      } catch {}
      location.assign(target.href);
    });
  });
  setLanguage(routeLanguage());
  restoreLanguageState();

  const ACCOUNT_SESSION_KEY = "noboprottus.account.session.v1";
  const updateAccountLinks = () => {
    let signedIn = false;
    try {
      const session = JSON.parse(sessionStorage.getItem(ACCOUNT_SESSION_KEY) || "null");
      signedIn = Boolean(session?.access_token && session?.refresh_token);
    } catch {}
    document.querySelectorAll('.header-auth a[href*="mode=signup"], .header-auth a[href*="mode=signin"]').forEach((link) => { link.hidden = signedIn; });
    document.querySelectorAll("[data-profile-link]").forEach((link) => { link.hidden = !signedIn; });
  };
  updateAccountLinks();
  window.addEventListener("noboprottus:authchange", updateAccountLinks);

  const header = document.querySelector("[data-site-header]");
  const menuToggle = header?.querySelector("[data-menu-toggle]");
  const siteNav = document.getElementById(menuToggle?.getAttribute("aria-controls") || "");
  const mobileLayout = window.matchMedia("(max-width: 640px)");
  const updateMenuAvailability = () => {
    if (!header || !menuToggle || !siteNav) return;
    if (mobileLayout.matches) header.dataset.menuReady = "true";
    else {
      delete header.dataset.menuReady;
      delete header.dataset.menuOpen;
      menuToggle.setAttribute("aria-expanded", "false");
    }
  };
  if (header && menuToggle && siteNav) {
    updateMenuAvailability();
    mobileLayout.addEventListener("change", updateMenuAvailability);
    menuToggle.addEventListener("click", () => {
      const open = header.dataset.menuOpen !== "true";
      if (open) header.dataset.menuOpen = "true";
      else delete header.dataset.menuOpen;
      menuToggle.setAttribute("aria-expanded", String(open));
    });
    siteNav.addEventListener("click", (event) => {
      if (!event.target.closest("a")) return;
      delete header.dataset.menuOpen;
      menuToggle.setAttribute("aria-expanded", "false");
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || header.dataset.menuOpen !== "true") return;
      delete header.dataset.menuOpen;
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.focus();
    });
  }

  const socialNames = {
    facebook: "Facebook",
    instagram: "Instagram",
    youtube: "YouTube",
    tiktok: "TikTok",
  };
  fetch(new URL("social.json", siteRoot))
    .then((response) => {
      if (!response.ok) throw new Error("Social links are unavailable.");
      return response.json();
    })
    .then((links) => {
      document.querySelectorAll(".social-links").forEach((nav) => {
        nav.replaceChildren();
        for (const [name, label] of Object.entries(socialNames)) {
          const value = links[name];
          if (!value) continue;
          let url;
          try {
            url = new URL(value);
          } catch {
            continue;
          }
          if (url.protocol !== "https:") continue;
          const link = document.createElement("a");
          link.href = url.href;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = label;
          nav.append(link);
        }
        nav.hidden = nav.children.length === 0;
      });
    })
    .catch(() => {});
})();
