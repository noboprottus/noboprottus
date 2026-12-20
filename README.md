# Noboprottus website

The published static files are in `public/`. The editable page sources are in `site-src/pages/`; the shared header and footer are in `site-src/partials/`.

Build the English and Bengali pages with:

```powershell
python scripts/build.py
```

This writes the home page as `public/index.html` and the Bengali versions under `public/bn/`. To add canonical URLs, language alternates, Open Graph and Twitter metadata, and a sitemap, set the public site URL when building:

```powershell
python scripts/build.py --site-url https://your-public-site.example
```

Use the final public URL, including a repository path if the site is hosted there. `public/social.json` holds the optional social account URLs. The footer renders only valid HTTPS links from that file.

Backend API source is in `functions/`; Supabase schema migrations are in `supabase/migrations/`.
