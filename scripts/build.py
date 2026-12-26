from __future__ import annotations

import argparse
import html
import json
import os
import re
from pathlib import Path
from urllib.parse import urljoin, urlsplit


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "site-src"
OUTPUT = ROOT / "public"
PAGE_FILES = {
    "home.html": "index.html",
    "about.html": "about.html",
    "departments.html": "departments.html",
    "events.html": "events.html",
    "contact.html": "contact.html",
    "account.html": "account.html",
}
PRIVATE_PAGE_FILES = {
    "profile.html": "profile.html",
}
NAV_LINKS = {
    "HOME_HREF": "index.html",
    "ABOUT_HREF": "about.html",
    "DEPARTMENTS_HREF": "departments.html",
    "EVENTS_HREF": "events.html",
    "CONTACT_HREF": "contact.html",
    "ACCOUNT_HREF": "account.html",
    "PROFILE_HREF": "profile.html",
}
LEGACY_PAGE_REDIRECTS = {
    "noboprottus-home.html": "index.html",
    "noboprottus-about.html": "about.html",
    "noboprottus-departments.html": "departments.html",
    "noboprottus-events.html": "events.html",
    "noboprottus-contact.html": "contact.html",
    "noboprottus-account.html": "account.html",
}


def attributes(tag: str) -> dict[str, str]:
    return {
        key: html.unescape(value)
        for key, value in re.findall(r'([\w-]+)="([^"]*)"', tag)
    }


def page_metadata(source: str, language: str) -> tuple[str, str]:
    title_tag = re.search(r"<title\b[^>]*>(.*?)</title>", source, re.I | re.S)
    desc_tag = re.search(r'<meta\s+name="description"[^>]*>', source, re.I)
    if not title_tag or not desc_tag:
        raise ValueError("Every page needs a title and a description.")
    title_attrs = attributes(re.search(r"<title\b[^>]*>", source, re.I).group(0))
    desc_attrs = attributes(desc_tag.group(0))
    title = title_attrs.get("data-" + language, html.unescape(title_tag.group(1)).strip())
    description = desc_attrs.get("data-" + language, desc_attrs.get("content", ""))
    if not title or not description:
        raise ValueError("Every page needs English and Bengali metadata.")
    return title, description


def render_partial(partial: str, active_page: str | None = None, nav_class: str = "site-nav") -> str:
    for token, target in NAV_LINKS.items():
        partial = partial.replace("{{" + token + "}}", target)
    if active_page:
        href = NAV_LINKS[active_page]
        nav_start = partial.index(f'<nav class="{nav_class}"')
        nav_end = partial.index("</nav>", nav_start)
        section = partial[nav_start:nav_end]
        section = section.replace(f'href="{href}"', f'href="{href}" aria-current="page"', 1)
        partial = partial[:nav_start] + section + partial[nav_end:]
    return partial


def seo_markup(base_url: str, relative_path: str, language: str, title: str, description: str) -> str:
    page_path = relative_path.removeprefix("bn/")
    clean_path = "" if page_path == "index.html" else page_path.removesuffix(".html")
    english_path = clean_path
    bengali_path = "bn/" if not clean_path else "bn/" + clean_path
    current_path = bengali_path if language == "bn" else english_path
    current_url = urljoin(base_url.rstrip("/") + "/", current_path)
    english_url = urljoin(base_url.rstrip("/") + "/", english_path)
    bengali_url = urljoin(base_url.rstrip("/") + "/", bengali_path)
    image_url = urljoin(base_url.rstrip("/") + "/", "noboprottus-share.png")
    safe = lambda value: html.escape(value, quote=True)
    return "\n".join(
        [
            f'<link rel="canonical" href="{safe(current_url)}">',
            f'<link rel="alternate" hreflang="en" href="{safe(english_url)}">',
            f'<link rel="alternate" hreflang="bn" href="{safe(bengali_url)}">',
            f'<link rel="alternate" hreflang="x-default" href="{safe(english_url)}">',
            '<meta property="og:type" content="website">',
            f'<meta property="og:site_name" content="Noboprottus">',
            f'<meta property="og:title" content="{safe(title)}">',
            f'<meta property="og:description" content="{safe(description)}">',
            f'<meta property="og:url" content="{safe(current_url)}">',
            f'<meta property="og:image" content="{safe(image_url)}">',
            '<meta name="twitter:card" content="summary_large_image">',
            f'<meta name="twitter:title" content="{safe(title)}">',
            f'<meta name="twitter:description" content="{safe(description)}">',
            f'<meta name="twitter:image" content="{safe(image_url)}">',
        ]
    )


def build_page(source: str, output_name: str, language: str, header: str, footer: str, base_url: str) -> str:
    source = source.replace("{{SITE_HEADER}}", header).replace("{{SITE_FOOTER}}", footer)
    if "{{SITE_HEADER}}" in source or "{{SITE_FOOTER}}" in source:
        raise ValueError(f"Unresolved shared page include in {output_name}.")

    if output_name == "index.html" and language == "en" and base_url and urlsplit(base_url).path in ("", "/"):
        website_data = json.dumps(
            {
                "@context": "https://schema.org",
                "@type": "WebSite",
                "name": "Noboprottus",
                "alternateName": "নবপ্রত্যুষ",
                "url": base_url.rstrip("/") + "/",
            },
            ensure_ascii=False,
            separators=(",", ":"),
        )
        source = source.replace(
            "</head>",
            f'  <script type="application/ld+json">{website_data}</script>\n</head>',
            1,
        )

    if language == "bn":
        source = source.replace('lang="en" data-lang="en"', 'lang="bn" data-lang="bn"', 1)
        source = source.replace('<body data-lang="en">', '<body data-lang="bn">', 1)
        source = re.sub(
            r'(<(?:link|script|img)\b[^>]*?\b(?:href|src)=")(?!(?:/|#|\{\{|[a-z][a-z\d+.-]*:))([^"]+)(")',
            lambda match: match.group(1) + "../" + match.group(2) + match.group(3),
            source,
            flags=re.I,
        )
        source = re.sub(
            r'(<meta\s+name="description"[^>]*\scontent=")[^"]*(")',
            lambda match: match.group(1) + html.escape(page_metadata(source, "bn")[1], quote=True) + match.group(2),
            source,
            count=1,
            flags=re.I,
        )
        source = re.sub(
            r'(<title\b[^>]*>).*?(</title>)',
            lambda match: match.group(1) + html.escape(page_metadata(source, "bn")[0]) + match.group(2),
            source,
            count=1,
            flags=re.I | re.S,
        )

    site_prefix = urlsplit(base_url).path.rstrip("/")
    clean_page = output_name.removesuffix(".html")
    english_path = site_prefix + ("/" if output_name == "index.html" else "/" + clean_page)
    bengali_path = site_prefix + ("/bn/" if output_name == "index.html" else "/bn/" + clean_page)
    source = source.replace("{{EN_HREF}}", english_path).replace("{{BN_HREF}}", bengali_path)
    source = source.replace("{{NOT_FOUND_HOME}}", site_prefix + ("/" if language == "en" else "/bn/"))

    title, description = page_metadata(source, language)
    relative_path = ("bn/" if language == "bn" else "") + output_name
    if base_url:
        markup = seo_markup(base_url, relative_path, language, title, description)
        source = source.replace('  <link rel="stylesheet" href="', "  " + markup + '\n  <link rel="stylesheet" href="', 1)
    return source


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Noboprottus static pages from shared templates.")
    parser.add_argument(
        "--site-url",
        default=os.environ.get("NOBOPROTTUS_SITE_URL", ""),
        help="Public HTTPS site URL, including any repository subpath; used for canonical and share metadata.",
    )
    args = parser.parse_args()
    base_url = args.site_url.strip().rstrip("/")
    if base_url and not re.match(r"^https://[^\s]+$", base_url, re.I):
        parser.error("--site-url must be a public HTTPS URL.")

    common_header = (SOURCE / "partials" / "header.html").read_text(encoding="utf-8")
    common_footer = (SOURCE / "partials" / "footer.html").read_text(encoding="utf-8")
    for input_name, output_name in {**PAGE_FILES, **PRIVATE_PAGE_FILES}.items():
        source = (SOURCE / "pages" / input_name).read_text(encoding="utf-8")
        active_page = next((key for key, value in NAV_LINKS.items() if value == output_name), None)
        header = render_partial(common_header, active_page)
        footer = render_partial(common_footer, active_page, "footer-links")
        for language, directory in (("en", OUTPUT), ("bn", OUTPUT / "bn")):
            directory.mkdir(parents=True, exist_ok=True)
            rendered = build_page(source, output_name, language, header, footer, base_url)
            (directory / output_name).write_text(rendered, encoding="utf-8", newline="\n")
    staff_workspace = (SOURCE / "partials" / "staff-workspace.html").read_text(encoding="utf-8")
    staff_module = "export default " + json.dumps(staff_workspace, ensure_ascii=False) + ";\n"
    (OUTPUT / "account-staff-template.js").write_text(staff_module, encoding="utf-8", newline="\n")
    not_found_source = (SOURCE / "pages" / "not-found.html").read_text(encoding="utf-8")
    for language, directory in (("en", OUTPUT), ("bn", OUTPUT / "bn")):
        rendered = build_page(not_found_source, "404.html", language, "", "", "")
        (directory / "404.html").write_text(rendered, encoding="utf-8", newline="\n")
    sitemap = OUTPUT / "sitemap.xml"
    if base_url:
        locations = [urljoin(base_url + "/", "" if name == "index.html" else name.removesuffix(".html")) for name in PAGE_FILES.values()]
        locations += [urljoin(base_url + "/", "bn/" if name == "index.html" else "bn/" + name.removesuffix(".html")) for name in PAGE_FILES.values()]
        entries = "\n".join(f"  <url><loc>{html.escape(location)}</loc></url>" for location in locations)
        sitemap.write_text(
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
            + entries
            + "\n</urlset>\n",
            encoding="utf-8",
            newline="\n",
        )
    elif sitemap.exists():
        sitemap.unlink()
    robots_lines = ["User-agent: *", "Allow: /"]
    if base_url:
        robots_lines.append(f"Sitemap: {base_url}/sitemap.xml")
    (OUTPUT / "robots.txt").write_text("\n".join(robots_lines) + "\n", encoding="utf-8", newline="\n")
    redirects = []
    for old_name, new_name in LEGACY_PAGE_REDIRECTS.items():
        english_target = "/" if new_name == "index.html" else "/" + new_name
        bengali_target = "/bn/" if new_name == "index.html" else "/bn/" + new_name
        redirects.extend([
            f"/{old_name} {english_target} 301",
            f"/bn/{old_name} {bengali_target} 301",
        ])
        (OUTPUT / old_name).unlink(missing_ok=True)
        (OUTPUT / "bn" / old_name).unlink(missing_ok=True)
    (OUTPUT / "_redirects").write_text("\n".join(redirects) + "\n", encoding="utf-8", newline="\n")
    print(f"Built {len(PAGE_FILES) + len(PRIVATE_PAGE_FILES)} pages in English and Bengali into {OUTPUT}.")
    if not base_url:
        print("Set NOBOPROTTUS_SITE_URL to add canonical, hreflang, Open Graph, and Twitter metadata.")


if __name__ == "__main__":
    main()
