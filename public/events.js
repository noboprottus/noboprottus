(() => {
  "use strict";

  const language = document.documentElement.lang === "bn" ? "bn" : "en";
  const copy = {
    en: { eventLoadFailed: "Events could not be loaded right now.", galleryLoadFailed: "Gallery photos could not be loaded right now." },
    bn: { eventLoadFailed: "এই মুহূর্তে অনুষ্ঠান লোড করা যায়নি।", galleryLoadFailed: "এই মুহূর্তে গ্যালারির ছবি লোড করা যায়নি।" },
  }[language];

  function text(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = typeof value === "string" ? value : "";
    return node;
  }

  async function requestItems(path) {
    const response = await fetch(path, { headers: { accept: "application/json" }, cache: "no-store", credentials: "same-origin" });
    if (!response.ok) throw new Error("content_unavailable");
    const data = await response.json();
    if (!Array.isArray(data?.items)) throw new Error("content_invalid");
    return data.items;
  }

  function eventDate(item) {
    if (!item.starts_at) return "";
    const date = new Date(item.starts_at);
    if (Number.isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: item.timezone || undefined,
      }).format(date);
    } catch {
      return date.toISOString();
    }
  }

  function renderEvents(items) {
    const target = document.getElementById("public-events");
    if (!target || items.length === 0) return;
    const list = document.createElement("div");
    list.className = "public-event-list";
    list.setAttribute("aria-label", language === "bn" ? "প্রকাশিত অনুষ্ঠান" : "Published events");
    items.forEach((item) => {
      if (!item || typeof item.title?.[language] !== "string" || typeof item.summary?.[language] !== "string") return;
      const card = text("article", "public-content-card");
      card.append(text("h3", "heading", item.title[language]));
      card.append(text("p", "", item.summary[language]));
      const details = [eventDate(item), item.location?.[language]].filter((value) => typeof value === "string" && value.length > 0);
      if (details.length) card.append(text("p", "public-content-meta", details.join(" · ")));
      list.append(card);
    });
    if (list.children.length) target.replaceWith(list);
  }

  function renderGallery(items) {
    const target = document.getElementById("public-gallery");
    if (!target || items.length === 0) return;
    const list = document.createElement("div");
    list.className = "public-gallery-list";
    list.setAttribute("aria-label", language === "bn" ? "প্রকাশিত গ্যালারি" : "Published gallery");
    items.forEach((item) => {
      if (!item || typeof item.url !== "string" || typeof item.alt?.[language] !== "string") return;
      let url;
      try { url = new URL(item.url); } catch { return; }
      if (url.protocol !== "https:" || url.username || url.password) return;
      const card = text("article", "public-gallery-card");
      const image = document.createElement("img");
      image.src = url.href;
      image.alt = item.alt[language];
      image.loading = "lazy";
      image.decoding = "async";
      card.append(image);
      if (typeof item.caption?.[language] === "string" && item.caption[language]) {
        card.append(text("p", "", item.caption[language]));
      }
      list.append(card);
    });
    if (list.children.length) target.replaceWith(list);
  }

  function showLoadError(targetId, message) {
    const target = document.getElementById(targetId);
    if (!target) return;
    target.replaceChildren(text("p", "public-content-error", message));
    target.setAttribute("role", "status");
  }

  void requestItems("/api/v1/events").then(renderEvents).catch(() => {
    showLoadError("public-events", copy.eventLoadFailed);
  });
  void requestItems("/api/v1/gallery").then(renderGallery).catch(() => {
    showLoadError("public-gallery", copy.galleryLoadFailed);
  });
})();
