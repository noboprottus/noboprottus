import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const publicRoot = fileURLToPath(new URL("../public/", import.meta.url));
const requiredPages = [
  "index.html",
  "about.html",
  "departments.html",
  "events.html",
  "contact.html",
  "account.html",
  "profile.html",
  "404.html",
  "bn/index.html",
  "bn/about.html",
  "bn/departments.html",
  "bn/events.html",
  "bn/contact.html",
  "bn/account.html",
  "bn/profile.html",
  "bn/404.html",
];

async function htmlFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const itemPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await htmlFiles(itemPath));
    else if (entry.isFile() && entry.name.endsWith(".html")) files.push(itemPath);
  }
  return files;
}

test("English and Bangla pages use short canonical filenames and legacy redirects", async () => {
  for (const relative of requiredPages) {
    await stat(path.join(publicRoot, relative));
  }
  const redirects = await readFile(path.join(publicRoot, "_redirects"), "utf8");
  for (const route of ["home", "about", "departments", "events", "contact", "account"]) {
    const target = route === "home" ? "/" : `/${route}.html`;
    const banglaTarget = route === "home" ? "/bn/" : `/bn/${route}.html`;
    assert.ok(redirects.includes(`/noboprottus-${route}.html ${target} 301`));
    assert.ok(redirects.includes(`/bn/noboprottus-${route}.html ${banglaTarget} 301`));
    await assert.rejects(stat(path.join(publicRoot, `noboprottus-${route}.html`)), { code: "ENOENT" });
    await assert.rejects(stat(path.join(publicRoot, "bn", `noboprottus-${route}.html`)), { code: "ENOENT" });
  }
});

test("static pages have no inline script/style and local links resolve", async () => {
  const headers = await readFile(path.join(publicRoot, "_headers"), "utf8");
  assert.match(headers, /Content-Security-Policy:[^\r\n]*script-src 'self' https:\/\/challenges\.cloudflare\.com/u);
  assert.doesNotMatch(headers, /unsafe-inline/u);

  const accountScript = await readFile(path.join(publicRoot, "account.js"), "utf8");
  assert.match(accountScript, /from "\.\/account-auth\.js"/u);
  await stat(path.join(publicRoot, "account-auth.js"));

  for (const file of await htmlFiles(publicRoot)) {
    const markup = await readFile(file, "utf8");
    assert.doesNotMatch(markup, /<script\b(?![^>]*\bsrc\s*=)[^>]*>/iu, `${file} must not contain an inline script`);
    assert.doesNotMatch(markup, /<style\b|\sstyle\s*=/iu, `${file} must not contain inline styles`);

    const relativeFile = path.relative(publicRoot, file).replaceAll(path.sep, "/");
    const pageUrl = new URL(`https://site.test/${relativeFile}`);
    for (const match of markup.matchAll(/\b(?:href|src)="([^"]+)"/giu)) {
      const value = match[1];
      if (!value || value.startsWith("#") || /^(?:mailto:|tel:|javascript:|data:)/iu.test(value)) continue;
      const target = new URL(value, pageUrl);
      if (target.origin !== pageUrl.origin || target.pathname.startsWith("/api/")) continue;
      const relativePath = decodeURIComponent(target.pathname).replace(/^\//u, "");
      const diskPath = path.join(publicRoot, relativePath);
      try {
        await stat(diskPath);
      } catch (error) {
        if (path.extname(diskPath)) throw error;
        const htmlPath = path.join(publicRoot, relativePath ? relativePath + ".html" : "index.html");
        await stat(htmlPath);
      }
    }
  }
});

test("robots and sitemap expose public clean URLs and leave private profiles out", async () => {
  const robots = await readFile(path.join(publicRoot, "robots.txt"), "utf8");
  const sitemap = await readFile(path.join(publicRoot, "sitemap.xml"), "utf8");
  const about = await readFile(path.join(publicRoot, "about.html"), "utf8");

  assert.match(robots, /^User-agent: \*\nAllow: \/\nSitemap: https:\/\/noboprottus\.devs\.surf\/sitemap\.xml\n$/u);
  assert.match(sitemap, /<loc>https:\/\/noboprottus\.devs\.surf\/about<\/loc>/u);
  assert.match(sitemap, /<loc>https:\/\/noboprottus\.devs\.surf\/bn\/about<\/loc>/u);
  assert.doesNotMatch(sitemap, /\.html|profile/u);
  assert.match(about, /rel="canonical" href="https:\/\/noboprottus\.devs\.surf\/about"/u);
  assert.match(about, /hreflang="bn" href="https:\/\/noboprottus\.devs\.surf\/bn\/about"/u);
});

test("account access uses one card and keeps password visibility controls", async () => {
  const account = await readFile(path.join(publicRoot, "account.html"), "utf8");
  const accountScript = await readFile(path.join(publicRoot, "account.js"), "utf8");
  const staffTemplate = (await import("../public/account-staff-template.js")).default;
  assert.match(account, /<section class="account-panel auth-card" id="auth-panels"/u);
  assert.match(account, /data-auth-mode-button="signin"/u);
  assert.match(account, /data-auth-mode-button="signup"/u);
  assert.match(account, /id="auth-captcha-panel"/u);
  assert.doesNotMatch(account, /Your place to take part\./u);
  assert.match(accountScript, /if \(isSignup\) \{\s*\$\("#auth-password"\)\.minLength = 8;\s*\} else \{\s*\$\("#auth-password"\)\.removeAttribute\("minlength"\);/u);
  assert.doesNotMatch(accountScript, /\.minLength\s*=\s*[^;\n]*-1/u);
  assert.equal([...account.matchAll(/<form\b[^>]*\bmethod="post"/giu)].length, 2);
  assert.equal([...staffTemplate.matchAll(/<form\b[^>]*\bmethod="post"/giu)].length, 3);
  assert.match(account, /<section class="staff-workspace" id="staff-workspace" hidden><\/section>/u);
  assert.doesNotMatch(account, /Applications and members|Contact messages|New event|WebP storage path/u);
  assert.match(accountScript, /import\(new URL\("account-staff-template\.js", import\.meta\.url\)\)/u);
  assert.match(staffTemplate, /announcement-create-form/u);
  assert.match(staffTemplate, /contact-messages-list/u);
  for (const id of ["auth-password", "new-password"]) {
    assert.match(account, new RegExp(`<input id="${id}"[^>]*type="password"`, "u"));
    assert.match(account, new RegExp(`<button[^>]*data-password-toggle[^>]*aria-controls="${id}"[^>]*aria-pressed="false"`, "u"));
  }
});

test("navigation and contact page provide compact accessible actions", async () => {
  const home = await readFile(path.join(publicRoot, "index.html"), "utf8");
  const about = await readFile(path.join(publicRoot, "about.html"), "utf8");
  const contact = await readFile(path.join(publicRoot, "contact.html"), "utf8");
  const headerCss = await readFile(path.join(publicRoot, "design-system.css"), "utf8");
  const contactCss = await readFile(path.join(publicRoot, "contact.css"), "utf8");
  const contactScript = await readFile(path.join(publicRoot, "contact.js"), "utf8");
  const siteScript = await readFile(path.join(publicRoot, "site.js"), "utf8");
  const accountScript = await readFile(path.join(publicRoot, "account.js"), "utf8");
  const profileScript = await readFile(path.join(publicRoot, "profile.js"), "utf8");
  const accountPage = await readFile(path.join(publicRoot, "account.html"), "utf8");
  const profilePage = await readFile(path.join(publicRoot, "profile.html"), "utf8");
  const banglaProfilePage = await readFile(path.join(publicRoot, "bn", "profile.html"), "utf8");

  assert.match(home, /href="account\.html\?mode=signup#account-access"/u);
  assert.match(home, /href="account\.html\?mode=signin#account-access"/u);
  assert.match(about, /href="contact\.html#contact-form-section"/u);
  assert.match(home, /data-menu-toggle/u);
  assert.match(home, /aria-controls="site-nav-more"/u);
  assert.match(home, /class="site-nav-more" id="site-nav-more"/u);
  assert.match(home, /data-language-link="bn"/u);
  assert.match(headerCss, /max-width: 640px/u);
  assert.match(headerCss, /\.site-nav-inner \{ min-height: 0; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start/u);
  assert.match(headerCss, /\.top\[data-menu-ready="true"\] \.site-nav-more \{ display: none; \}/u);
  assert.match(headerCss, /\.top\[data-menu-open="true"\] \.site-nav-more \{ display: flex; \}/u);
  assert.match(headerCss, /\.menu-toggle \{ width: 40px; height: 40px; min-height: 40px; border-radius: 50%;/u);
  assert.match(headerCss, /\.header-auth \.header-auth-link\[hidden\] \{ display: none; \}/u);
  assert.match(contact, /href="#contact-form-section"/u);
  assert.match(contact, /id="contact-details-title"/u);
  assert.match(contact, /Add your public email address here/u);
  assert.match(contact, /Add your public phone number here/u);
  assert.match(contact, /Add your public address here/u);
  assert.match(contact, /id="contact-phone"/u);
  assert.match(contact, /id="contact-challenge-retry"/u);
  assert.match(contact, /aria-describedby="contact-email-error"/u);
  assert.doesNotMatch(contact, /Get in touch|sunrise-art|id="faq"/u);
  assert.doesNotMatch(contactScript, /\?render=explicit&hl=/u);
  assert.match(contactScript, /setTimeout\(\(\) => failChallenge/u);
  assert.match(accountScript, /authCaptchaChallengeTimer = setTimeout/u);
  assert.match(contactCss, /flex: 1 1 auto; min-width: 0; min-height: 34px/u);
  assert.match(contactCss, /\.contact-details-grid \{ display: grid; grid-template-columns: repeat\(3/u);
  assert.match(contactCss, /\.contact-details-grid \{ grid-template-columns: minmax\(0, 1fr\)/u);
  assert.match(siteScript, /sessionStorage\.setItem\(STATE_KEY/u);
  assert.match(home, /href="profile\.html" data-profile-link hidden/u);
  assert.match(siteScript, /noboprottus\.account\.session\.v1/u);
  assert.match(siteScript, /noboprottus:authchange/u);
  assert.match(accountScript, /dispatchEvent\(new Event\("noboprottus:authchange"\)\)/u);
  assert.match(profileScript, /dispatchEvent\(new Event\("noboprottus:authchange"\)\)/u);
  assert.match(profilePage, /id="profile-application-form"/u);
  assert.match(profilePage, /name="whatsapp_number" type="tel"/u);
  assert.match(profileScript, /whatsapp_number/u);
  assert.match(profileScript, /const applicationApprovalStatus = profile\.profile\?\.approval_status \|\| "pending";\s*form\.hidden = applicationApprovalStatus !== "pending";/u);
  assert.doesNotMatch(profilePage, /profile-account-link|Open account/u);
  assert.doesNotMatch(banglaProfilePage, /profile-account-link|Open account|অ্যাকাউন্ট খুলুন/u);
  assert.doesNotMatch(profileScript, /profile-account-link/u);
  assert.doesNotMatch(accountPage, /id="application-form"|application-panel/u);
  assert.doesNotMatch(accountScript, /\$\("#application-form"\)/u);
});

test("unknown routes have localized 404 pages and the account links choose the requested mode", async () => {
  const notFound = await readFile(path.join(publicRoot, "404.html"), "utf8");
  const banglaNotFound = await readFile(path.join(publicRoot, "bn", "404.html"), "utf8");
  const home = await readFile(path.join(publicRoot, "index.html"), "utf8");
  const account = await readFile(path.join(publicRoot, "account.html"), "utf8");
  const accountScript = await readFile(path.join(publicRoot, "account.js"), "utf8");

  assert.match(notFound, /<title[^>]*>Page not found \| Noboprottus/u);
  assert.match(notFound, /href="\/"/u);
  assert.match(banglaNotFound, /lang="bn" data-lang="bn"/u);
  assert.match(banglaNotFound, /href="\/bn\/"/u);
  assert.match(home, /account\.html\?mode=signup#account-access/u);
  assert.match(home, /account\.html\?mode=signin#account-access/u);
  assert.match(accountScript, /new URLSearchParams\(location\.search\)/u);
});

test("Google Search Console verification file is published at the site root", async () => {
  const verification = await readFile(path.join(publicRoot, "google15a0c141a24915c5.html"), "utf8");
  assert.equal(verification.trim(), "google-site-verification: google15a0c141a24915c5.html");
});
