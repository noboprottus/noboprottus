# Noboprottus website

The published static files are in `public/`. The editable page sources are in `site-src/pages/`; the shared header and footer are in `site-src/partials/`.

Build the English and Bengali pages with:

```powershell
python scripts/build.py
```

This writes the home page as `public/index.html` and the Bengali versions under `public/bn/`. To add canonical URLs, language alternates, Open Graph and Twitter metadata, and a sitemap, set the public site URL when building. The build also writes `robots.txt` with the sitemap location:

```powershell
python scripts/build.py --site-url https://your-public-site.example
```

Use the final public URL, including a repository path if the site is hosted there. `public/social.json` holds the optional social account URLs. The footer renders only valid HTTPS links from that file.

Backend API source is in `functions/`; Supabase schema migrations are in `supabase/migrations/`.

## Backend routes

- `GET /api/v1/config` returns only the browser-safe Supabase URL, publishable key, and Turnstile site key.
- `GET /api/v1/events` and `GET /api/v1/gallery` return published public content.
- `POST /api/v1/contact` validates Turnstile and applies a Supabase-backed rate limit before storing a message.
- `GET/POST /api/v1/applications` lets a verified account view or submit its own membership application, including an optional WhatsApp number.
- `GET/PATCH /api/v1/profile` returns the signed-in user's profile and lets that user change only their display name.
- `GET /api/v1/member` returns announcements and events after email verification and membership approval.
- `/api/v1/admin/members` and `/api/v1/admin/content` enforce current database-backed staff roles on every request.
- `GET /api/v1/admin/contact` returns recent contact submissions only to an approved, email-confirmed executive administrator.

Browser code never receives or uses the Supabase server secret. Profile updates use the signed-in user's JWT and the existing self-only RLS policy plus column-level `display_name` permission. Staff roles and approval are checked by the server, and new Auth users start as pending general members regardless of user-supplied metadata.

The private, noindex profile page is available at `/profile` and `/bn/profile` to signed-in accounts at every membership status. It shows the account email, role, join date, membership status, application status, and a membership application form for pending members. The optional WhatsApp number stays in the private application record and is visible only to the applicant and approved executive admins. The sign-in form routes successful authentication directly to the profile and shows a pending message while the request runs.
The account dashboard contains the staff workspace. Executive administrators can review membership applications and member access, see applicants' optional WhatsApp numbers, manage content, and read recent contact submissions. Department heads can manage member-only announcements and events but cannot read contact submissions or manage member roles.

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

The membership, authenticated-content, private-table deny-policy, contact-phone, and application-WhatsApp migrations have been applied through Supabase MCP after local SQL tests. The event timezone validator grant is also applied as migration `20261224152243_grant_timezone_validator_service_role`; `service_role` can execute the validator while `anon` and `authenticated` cannot. All eight migrations match the live ledger, including `20261225221001_application_whatsapp_number`. Production currently has one approved executive admin and one pending general-member profile. The guarded first-admin promotion is complete; see [admin-bootstrap.md](admin-bootstrap.md) for the recorded status. Public signup never grants staff access. The Auth URL Configuration still needs the production Site URL and redirect allowlist for signup confirmation and recovery callbacks.

## Current production release (2026-12-25)

The bilingual profile page is live at `/profile` and `/bn/profile`; both clean URLs use Pages' built-in `.html` routing. The page is marked `noindex` and shows each signed-in account's own profile, role, membership state, and application.

Successful sign-in, signup that returns an active session, and password recovery now route to `/profile`. The sign-in form shows an in-progress status, times out after 15 seconds, and leaves a retry message visible if authentication fails. Verified users can update their own display name. The profile API uses the user's JWT and the existing self-only RLS and column grant; no profile-table migration was needed.

Every password field on the account page has an accessible Show/Hide control. Sign-in errors distinguish invalid credentials, unconfirmed email, failed CAPTCHA, rate limits, timeout, and network failure. The Cloudflare Turnstile widget is allowed on `noboprottus.devs.surf`; Supabase's public Auth settings do not expose the configured CAPTCHA secret, so a CAPTCHA-specific sign-in error should be checked against Supabase Dashboard → Authentication → Bot and Abuse Protection.
Account access uses one centered card with Sign in and Create account modes. Password recovery and the Turnstile check stay inside the card; sign-in, signup, and recovery submission stay disabled until Turnstile provides a token. The spam-check panel remains visible when its setup fails so the account form cannot silently bypass it.

The executive staff workspace now includes a private contact inbox. It reads the newest 200 messages through an admin-authenticated Pages Function and offers a direct email reply link. Contact messages remain inaccessible through the public Data API and continue to be removed by the existing 90-day cleanup job.

Production smoke checks after deployment returned 200 for `/profile`, `/bn/profile`, `/profile.js`, `/profile.css`, `/account`, and `/api/v1/config`. Anonymous `GET /api/v1/profile` and `GET /api/v1/applications` returned 401. Signed-in sign-in and profile-save flows still need a real browser session and completed Turnstile check to verify end to end.

Local verification passed: 81/81 tests, the English/Bengali build, and Wrangler 4.177.0 Pages Functions compilation. Profile route tests cover private reads, self-only display-name updates, unverified email, invalid input, and static page output. Account tests cover show/hide controls for sign-in, signup, and password reset, along with specific authentication error messages. Contact inbox tests confirm only verified, approved executive admins can read the newest 200 submissions.

Google can crawl the public site: `/robots.txt` allows crawling and points to `/sitemap.xml`. The sitemap uses clean canonical URLs for the English and Bengali public pages and excludes the noindex profile page. The Google Search Console HTML ownership file is served from `/google15a0c141a24915c5.html`. To request indexing, add `https://noboprottus.devs.surf/` as a URL-prefix property in [Google Search Console](https://search.google.com/search-console/), [verify ownership](https://support.google.com/webmasters/answer/9008080), [submit the sitemap](https://support.google.com/webmasters/answer/7451001), and use URL Inspection to request indexing for the homepage and key pages. Sitemap submission is a discovery hint and does not guarantee indexing.

Signup confirmation and password recovery use the `/account` callback. Keep the Supabase Auth Site URL and redirect allowlist configured for the production account route. Public signup still creates a pending general member; staff access requires an approved role granted through the controlled admin process.

### Operations notes

- The last Supabase advisor check recorded on 2026-12-24 found no health findings, one leaked-password-protection warning, and six unused indexes. Production tables were nearly empty at that check, so the indexes were retained. Recheck these values before making production decisions.
- Backup run [51619608149](https://github.com/noboprottus/noboprottus/actions/runs/51619608149) uploaded an encrypted artifact that expires 2027-01-23. Decryption and isolated restore remain unverified; the [recovery guide](backup-recovery.md) documents the restore and retention cron steps.
- A successful contact submission creates a real production record. Use the contact form for a test only when a real test message is intended.

## UX and reliability release (2026-12-25)

The release updates the English and Bengali page templates and generated pages. The homepage and header now lead with Join us and Sign in, department cards link to the contact form, and About, Events, and Contact use shorter calls to action. Page intro kickers and decorative hero art are removed or reduced on small screens. The contact page has a direct Message us jump link, name/email/optional phone/subject/message fields, inline accessible validation, and no hero image. The mobile header collapses navigation behind a menu button.

The highest-priority audit fixes cover Turnstile load failure recovery, separate challenge and message status, a retry control, removal of the unsupported `hl` parameter, JSON 404 responses for unknown `/api/v1/*` routes, static 404 pages for other unknown routes, and POST methods on account forms. Language links are real links and preserve form drafts and scroll position when JavaScript is available. Department cards are links, the contact status no longer reserves a fixed 280px row, and a nullable phone field is supported by a new migration.

Accessibility and polish changes include inline required-field errors with focus on the first invalid field, Turnstile group semantics, a unique account landmark label, current-page footer links, removal of the unused language announcement region, a valid runtime theme color, clearing the password when leaving recovery, and removal of the honeypot's exposed label. The footer Message us link goes to the contact form, replacing the old FAQ hash route. The old account side-by-side text clipping path is removed by the single centered card and flexible wrapping.

The production phone migration is applied. Account HTML starts with an empty staff-workspace shell; approved staff load the workspace module after authentication, and staff APIs remain server-authorized. No random `data-auth-*` canary values were found in the current source templates. Commit `3c0c00c` is live in Cloudflare Pages deployment `d50403eb-7f52-4acd-98ce-4bfdaadda330`.

The latest local verification passed all 81 tests, the bilingual build with the production site URL, and Wrangler 4.177.0 Pages Functions compilation. Live checks verified the main English and Bengali routes, static and API 404 behavior, and the 390px mobile layout without horizontal overflow. In headless Chrome the Turnstile widget reached its timeout state and the in-place retry path worked; the browser did not complete a real challenge or submit a contact message. See [TASK_TRACKER.md](TASK_TRACKER.md) for the complete status.

## Contact details and profile access follow-up (2026-12-26)

The Contact page now has three labeled cards between the intro and message form for the public email, phone number, and address. They show explicit placeholders until the public values are provided. The FAQ section is omitted as requested. The shared header now shows My profile for a stored signed-in session, and keeps Join us / Sign in for guests; sign-out updates the header immediately. The bilingual build and all 81 tests pass. Commit `ac330b2` is live in Cloudflare Pages deployment `847acbb3-e4fd-4d66-9ffd-08615da2bd0e`. Live checks confirmed the Contact cards on both language routes and the 390px guest/signed-in header states. See [TASK_TRACKER.md](TASK_TRACKER.md) for details.

## Compact mobile navigation refinement (2026-12-26)

At phone widths, the site navigation now keeps Home and About visible with a small hamburger control. Departments, Events & Gallery, and Contact expand below it when opened. The control has an accessible “More pages” label and updates `aria-expanded`; desktop navigation remains a single row. The bilingual build and all 81 tests pass. Live Chrome checks at 390px verified the collapsed and expanded states with no horizontal overflow. Commit `351d33e` is live in Cloudflare Pages deployment `8e629dbe-caca-4a47-ba68-6e0dea971324`.

## Profile application release (2026-12-26)

Commit `4a31d6a` moves membership application status and submission from Account to the signed-in Profile page. Applicants can optionally provide a WhatsApp number; the API returns it only to that applicant and approved executive admins. Migration `20261225221001_application_whatsapp_number` was already applied to production before this release.

The release is live on `web`. `/profile`, `/bn/profile`, and `/account` return 200; both profile pages contain the application form, and Account no longer contains the old application panel. The deployed compact navigation stylesheet is present, and anonymous `GET /api/v1/applications` returns 401. Local verification passed 84/84 tests, the English/Bengali site build, and Wrangler 4.177.0 Pages Functions compilation. No authenticated application was submitted during verification.
