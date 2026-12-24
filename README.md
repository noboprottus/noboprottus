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

## Backend routes

- `GET /api/v1/config` returns only the browser-safe Supabase URL, publishable key, and Turnstile site key.
- `GET /api/v1/events` and `GET /api/v1/gallery` return published public content.
- `POST /api/v1/contact` validates Turnstile and applies a Supabase-backed rate limit before storing a message.
- `GET/POST /api/v1/applications` lets a verified account view or submit its own membership application.
- `GET /api/v1/member` returns announcements and events after email verification and membership approval.
- `/api/v1/admin/members` and `/api/v1/admin/content` enforce current database-backed staff roles on every request.

Browser code never receives or uses the Supabase server secret. Staff roles and approval are checked by the server, and new Auth users start as pending general members regardless of user-supplied metadata.

## Local checks

Run the backend tests and build before deployment:

```powershell
npm ci
npm test
python scripts/build.py
```

## Cloudflare Pages configuration

Set variables for the Production environment in the Pages project settings:

| Name | Type | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Variable | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Variable | Browser-safe key returned by `/api/v1/config` |
| `SUPABASE_SECRET_KEY` | Secret | Server-only key used by Pages Functions; a legacy service-role key is supported as fallback |
| `TURNSTILE_SITE_KEY` | Variable | Public Cloudflare Turnstile widget key |
| `TURNSTILE_SECRET_KEY` | Secret | Server-only Turnstile verification key |
| `TURNSTILE_HOSTNAME` | Variable | Exact production hostname checked by the contact endpoint |
| `CONTACT_RATE_LIMIT_HMAC_KEY` | Secret | Random, dedicated HMAC key for short-lived rate-limit identifiers |

Do not put Supabase secret/service-role keys, Turnstile secrets, or the HMAC key in `public/`, HTML, or browser JavaScript. Configure Supabase Auth email confirmation and allow `https://noboprottus.devs.surf/account.html` for signup and recovery redirects. If Auth CAPTCHA is enabled, select Turnstile in Supabase Auth settings and use the matching Turnstile secret; set its site key in Pages.

The membership, authenticated-content, and explicit private-table deny-policy migrations have been applied through the connected Supabase MCP after local SQL tests. The live project currently has no Auth users, so no initial administrator can be provisioned yet. Once the owner creates and verifies the intended first staff account, it must be promoted through a controlled Supabase MCP operation; public signup never grants staff access. The foundation tables predated the recorded migration list, so inspect project migration history before running CLI migration pushes.

## Current production release (2026-12-24)

The current backend implementation comes from commit `aedaa05` on the `web` branch. The account and contact forms work at `/account` and `/contact`; Pages redirects the `.html` paths to these clean URLs. Old `noboprottus-*.html` paths redirect to the short names.

The deployed runtime config returns only the Supabase URL, publishable key, and Turnstile site key. Anonymous member, application, and admin API requests return 401. Public Events and Gallery APIs return empty lists until approved content is added. A production request with a deliberately invalid Turnstile token returned 400 before any contact insert.

The current local suite passes 64/64 tests, the Python page build passes, Wrangler 4.177.0 compiles the Pages Functions, and GitHub Backend validation passed. Supabase still has zero Auth users. Signup creates a pending member; protected member and staff features need the owner to create and verify the intended first account before controlled admin provisioning. A successful contact test stores a real message, so use it only when a real test submission is intended.

