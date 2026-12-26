# UX and reliability task tracker

Updated: 2026-12-26

Scope: homepage/about/contact/mobile changes, reported site audit, Contact/profile navigation, profile membership applications, and first-admin setup. The production WhatsApp migration and admin promotion are complete; the website changes are ready for release.

Task count: 39 total — 37 complete, 0 partial, 2 pending.

## Requested UX changes

- [x] Homepage primary actions are Join us and Sign in.
- [x] Header shows Join us and Sign in beside EN / বাংলা, with direct account routes.
- [x] “Bring your time, care, or ideas” callout uses Join us.
- [x] About actions use Join us, Sign in, and Contact us; Contact us opens the contact form.
- [x] Replace “Next step” wording with “Want to know more?” where the closing callout appears.
- [x] Remove short intro kickers that delayed the page content; reduce hero and section spacing on phones.
- [x] Contact page removes “Get in touch” and the hero image, adds a Message us jump link, and provides name, email, optional phone, subject, and message fields.
- [x] Reduce phone scrolling with a compact header, collapsible navigation, smaller mobile spacing, and hidden decorative hero artwork.
- [x] Add Contact details cards between the intro and message form, with clear placeholders for public email, phone, and address.
- [x] Show My profile in the shared header for a signed-in session; keep Join us and Sign in for guests and update the header on sign-out.
- [x] Replace the mobile Menu text button with a compact hamburger toggle beside the two visible Home and About links; expand the remaining site links on demand.
- [x] Keep Home and About at natural text width and make the compact hamburger a round control directly beside them.
- [x] Move the membership application form and status from Account into the signed-in Profile page.
- [x] Add an optional WhatsApp number to applications, validate and store it privately, and show it to the applicant and approved executive admins.
- [x] Promote the confirmed first admin through the guarded owner-authorized process and verify one approved executive admin is present.

The FAQ section is skipped as requested. The Contact details are placeholders until public values are provided.

## Audit findings and fixes

- [x] Turnstile failures stop showing an endless loading state; contact and account pages show retry controls and keep CAPTCHA status separate from submission status.
- [x] Add explicit retry handling for contact and account Turnstile widgets and remove unsupported `hl` parameters.
- [x] Unknown static paths use a localized 404 page; unknown `/api/v1/*` paths return JSON with HTTP 404.
- [x] Contact submit status uses automatic flex sizing with a 34px minimum instead of a 280px basis.
- [x] Language controls are links; JavaScript preserves same-tab form drafts and scroll position across language changes.
- [x] Contact fields show accessible inline validation, required markers, and focus the first invalid field.
- [x] Mobile site navigation is collapsible below 640px.
- [x] Department cards lead to the contact form.
- [x] Remove staff controls from the initial account DOM; import the workspace only after an approved staff role is confirmed. Staff APIs remain server-authorized.
- [x] Account forms use `method="post"`.
- [x] Fix reported accessibility and polish items: Turnstile group role, account landmark label, footer `aria-current`, unused language announcement region, theme color, password clearing on recovery return, and honeypot label.
- [x] Replace the old FAQ footer hash with a Message us link to the contact form.
- [x] No random `data-auth-*` canary values were found in the current source; mark the reported issue as not reproduced.
- [x] Remove the reported account sidebar clipping path with the centered single-card layout, flexible content width, and wrapping labels. The old “Account action” and CAPTCHA hints remain screen-reader labels.
- [x] Contact API accepts an optional phone number and the admin inbox can display it; migration `20261225171843` is applied to production and covered by tests.

## Release work remaining

- [x] Run `npm test` and `python scripts/build.py --site-url https://noboprottus.devs.surf`; 84 tests pass and the English/Bengali build completes.
- [x] Compile Pages Functions with Wrangler 4.177.0; bundle succeeds.
- [x] Apply `supabase/migrations/20261225171843_contact_phone_number.sql` to production before deploying the contact phone write.
- [x] Deploy the Pages changes after the production phone migration was applied. Commit `3c0c00c` is live in Cloudflare Pages deployment `d50403eb-7f52-4acd-98ce-4bfdaadda330`.
- [x] Verify deployed routes and the 390px mobile layout in Chrome. Static misses return HTTP 404 and `/api/v1/*` misses return JSON 404. The mobile header shows Join us, Sign in, language links, and a collapsible menu without horizontal overflow.
- [x] Verify the Turnstile timeout and retry path without submitting a contact message. The challenge reaches an explicit timeout state and retry works in place; the headless browser did not complete a real challenge, so a successful Turnstile token and form submission were not claimed.
- [x] Deploy the Contact details and profile navigation follow-up. Commit `ac330b2` is live in Cloudflare Pages deployment `847acbb3-e4fd-4d66-9ffd-08615da2bd0e`.
- [x] Verify the deployed Contact cards and header states. `/contact` and `/bn/contact` return 200; at 390px there is no horizontal overflow, the three cards are present, and the header switches between guest actions and My profile for a local demo session.
- [x] Deploy the compact mobile navigation refinement. Commit `351d33e` is live in Cloudflare Pages deployment `8e629dbe-caca-4a47-ba68-6e0dea971324`.
- [x] Verify the deployed Home/About plus icon row and expanded page links at phone width. At 390px the collapsed header has no horizontal overflow; the icon opens Departments, Events & Gallery, and Contact and updates `aria-expanded`.
- [x] Deploy the final navigation spacing refinement and profile application changes after the WhatsApp migration is live. Commit `4a31d6a` is pushed to `web` and live.
- [x] Verify the compact navigation and profile application UI on the live English and Bengali routes. Both Profile routes return 200 and contain the form; the Account route returns 200 without the old application panel, the deployed stylesheet includes the compact navigation rule, and anonymous applications GET returns 401.

## Priority order

1. **P0, blocks users:** Turnstile recovery for contact, sign-in, and signup.
2. **P1, breaks routing or submission:** real 404 responses, safe account form methods, contact field validation, and the production phone migration before deployment.
3. **P2, mobile and navigation:** compact mobile header, shorter pages, direct Join us / Sign in / Message us actions, state-preserving language links, and actionable department cards.
4. **P3, accessibility polish:** landmark, live-region, theme-color, footer-current-page, and honeypot fixes.

All 39 tracked UX and reliability tasks are complete. Commit `4a31d6a` is live, and the bilingual Profile application pages and compact navigation passed live route/asset checks. The WhatsApp migration was already applied and its API and SQL rules pass local tests. The 84-test suite, English/Bengali build, and Wrangler compilation pass. Public email, phone, and address remain explicit placeholders per request; FAQs were skipped. No contact message or authenticated application was submitted during verification.
