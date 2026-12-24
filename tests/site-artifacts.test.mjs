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
  "bn/index.html",
  "bn/about.html",
  "bn/departments.html",
  "bn/events.html",
  "bn/contact.html",
  "bn/account.html",
  "bn/profile.html",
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
  assert.match(redirects, /\/profile \/profile\.html 200/u);
  assert.match(redirects, /\/bn\/profile \/bn\/profile\.html 200/u);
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
      const diskPath = path.join(publicRoot, decodeURIComponent(target.pathname).replace(/^\//u, ""));
      await stat(diskPath);
    }
  }
});
