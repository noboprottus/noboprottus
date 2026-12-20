(() => {
  const scriptUrl = document.currentScript?.src || new URL("site.js", location.href).href;
  const siteRoot = new URL(".", scriptUrl);
  const routeLanguage = () => location.pathname.split("/").includes("bn") ? "bn" : "en";
  const readLanguage = () => routeLanguage();
  const announcement = document.getElementById("language-announcement");
  const setLanguage = (language, announce = false) => {
    document.body.dataset.lang = language;
    document.documentElement.dataset.lang = language;
    document.documentElement.lang = language;
    const title = document.querySelector("title");
    const localizedTitle = title?.getAttribute(`data-${language}`);
    if (localizedTitle) {
      title.textContent = localizedTitle;
    }
    const description = document.querySelector('meta[name="description"]');
    if (description?.dataset[language]) {
      description.content = description.dataset[language];
    }
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) {
      themeColor.content = getComputedStyle(document.documentElement).getPropertyValue("--cream").trim();
    }
    document.querySelectorAll("[data-language]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.language === language));
    });
    if (announce && announcement) {
      announcement.textContent = language === "bn"
        ? "ভাষা বাংলায় পরিবর্তিত হয়েছে।"
        : "Language changed to English.";
    }
  };
  document.querySelectorAll("[data-language]").forEach((button) => {
    button.addEventListener("click", () => {
      const language = button.dataset.language;
      if (language !== routeLanguage()) {
        const next = new URL(location.href);
        if (language === "bn") {
          const slash = next.pathname.lastIndexOf("/");
          next.pathname = `${next.pathname.slice(0, slash)}/bn${next.pathname.slice(slash)}`;
        } else {
          next.pathname = next.pathname.replace(/\/bn(?=\/|$)/, "");
        }
        location.assign(next);
        return;
      }
      setLanguage(language, true);
    });
  });
  setLanguage(readLanguage());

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
