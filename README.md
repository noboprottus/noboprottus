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
- `GET/PATCH /api/v1/profile` returns the signed-in user's profile and lets that user change only their display name.
- `GET /api/v1/member` returns announcements and events after email verification and membership approval.
- `/api/v1/admin/members` and `/api/v1/admin/content` enforce current database-backed staff roles on every request.

Browser code never receives or uses the Supabase server secret. Profile updates use the signed-in user's JWT and the existing self-only RLS policy plus column-level `display_name` permission. Staff roles and approval are checked by the server, and new Auth users start as pending general members regardless of user-supplied metadata.

The private, noindex profile page is available at `/profile` and `/bn/profile` to signed-in accounts at every membership status. It shows the account email, role, join date, membership status, and the account's own application details. The sign-in form routes successful authentication directly to the profile and shows a pending message while the request runs.

## Local checks

Use Node.js 22.19.0 or later for the pinned Wrangler CLI. Run the backend tests and build before deployment:

```powershell
npm ci
npm test
python scripts/build.py
```

Wrangler is pinned at `4.177.0` in the development dependencies and backend validation workflow so local and CI Pages Functions builds use the same CLI.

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

Do not put Supabase secret/service-role keys, Turnstile secrets, or the HMAC key in `public/`, HTML, or browser JavaScript. In Supabase Dashboard → Authentication → URL Configuration, set the Site URL to `https://noboprottus.devs.surf/` and allow `https://noboprottus.devs.surf/account` for signup and recovery redirects. Keep `/account.html` allowed while links from older deployed code may still be used. Under Project Settings → Authentication → Bot and Abuse Protection, enable CAPTCHA with Cloudflare Turnstile and enter the matching Turnstile secret; the account page already sends its challenge token. Keep the secret in Supabase/Cloudflare settings and the site key in Pages only.

The membership, authenticated-content, and private-table deny-policy migrations have been applied through Supabase MCP after local SQL tests. The event timezone validator grant is also applied as migration `20261224152243_grant_timezone_validator_service_role`; `service_role` can execute the validator while `anon` and `authenticated` cannot. The live migration ledger now matches all six local migrations. One account is email-confirmed with a pending general-member profile, and there are no approved admins. The owner-run [first-admin bootstrap](admin-bootstrap.md) promotes only the explicitly selected, confirmed account while no admin exists; the script has not been run. Public signup never grants staff access. The Auth URL Configuration still needs its production Site URL and redirect allowlist before sign-in.

## Current production release (2026-12-24)

The deployed backend code is from commit `ceec331`; later documentation and migration-ledger commits changed no runtime code. Account and contact forms are available at `/account` and `/contact`; Pages redirects the `.html` paths to these clean URLs. Old `noboprottus-*.html` paths redirect to the short names.

The deployed runtime config returns only the Supabase URL, publishable key, and Turnstile site key. Anonymous member, application, and admin API requests return 401. Public Events and Gallery APIs return empty lists until approved content is added. A production request with a deliberately invalid Turnstile token returned 400 before any contact insert.

The current local suite passes 67/67 tests, and the Python page build passes. Production Auth email confirmation is enabled and one account is confirmed, but the Auth URL Configuration currently falls back to `localhost:3000`; set the Site URL and redirect allowlist above before signing in. Signup confirmation and recovery callbacks are now processed by the deployed account page. Signup creates a pending member; staff features require controlled admin provisioning. A successful contact test stores a real message, so use it only when a real test submission is intended.

Supabase's Security Advisor reports that leaked-password protection is disabled. Supabase documents this feature as available on Pro and above ([password security](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)). Project notes list the current plan as Free, so confirm the plan before treating this control as available. If the project remains on Free, the owner must decide whether to accept the warning or change plans; this setting cannot be fixed in application code.

### Current operations check (2026-12-24)

- Fresh Supabase MCP checks list all six repository migrations and no health findings. Security reports one warning: leaked-password protection is disabled. Performance reports six unused indexes; production tables are still nearly empty, so usage is inconclusive and the indexes are retained. Aggregate state remains one confirmed Auth user with a pending general-member profile, zero approved admins, and zero applications.
- GitHub Backend validation run [51619448488](https://github.com/noboprottus/noboprottus/actions/runs/51619448488) passed on `1a903e6`, including backend and migration tests, the site build, and Pages Functions compilation.
- The scheduled Supabase keep-alive run passed on `main` ([run 51561604734](https://github.com/noboprottus/noboprottus/actions/runs/51561604734)). Backups now include `supabase_migrations` history, as described in the [Supabase restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore#special-considerations). The [recovery guide](backup-recovery.md) includes the separate retention cron recovery step. Backup run [51619608149](https://github.com/noboprottus/noboprottus/actions/runs/51619608149) succeeded on `main`, uploading a 14,258-byte encrypted artifact expiring 2027-01-23. Decryption and isolated restore remain unverified.
- Production GET checks return 200 for config, events, gallery, account, and contact routes. Member, application, and admin reads return 401 without a session.

- Recovery cron/runbook update commit `284c926` passed GitHub Backend validation ([run 51622667793](https://github.com/noboprottus/noboprottus/actions/runs/51622667793)).
- First-admin bootstrap commit `88b3c99` passed GitHub Backend validation ([run 51624538041](https://github.com/noboprottus/noboprottus/actions/runs/51624538041)). CI covered backend and migration tests, both page builds, and Pages Functions compilation; it did not execute the owner bootstrap script against production.
- Wrangler `4.36.0` was replaced with `4.177.0` after npm reported six high-severity advisories in the old CLI dependency tree. The updated dependency tree reports zero vulnerabilities; CI now uses the same version.
- Toolchain update commit `af20cd1` passed GitHub Backend validation ([run 51628275255](https://github.com/noboprottus/noboprottus/actions/runs/51628275255)), including Pages Functions compilation with Wrangler `4.177.0`.
