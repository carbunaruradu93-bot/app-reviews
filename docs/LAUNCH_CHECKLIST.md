# Launch checklist

Manual and external setup that the code can't do for you. Tick items as you finish them.
Never paste real keys, client secrets or passwords into this file or anywhere in the repo.

Production domain: **`https://e-kudos.com`** (canonical; `www` redirects to it).
Placeholder: `<project-ref>` = your Supabase project reference (Supabase → Project Settings → General).

## 0. Pre-launch gate (temporary, until Monday 4 January 2027, 09:00 Romanian time)

While the gate is on, the public sees `/lansare` at every address and the API answers `503`. You get in with a PIN on `/acces`.
It is a curtain, not a security boundary: `/dashboard` and the data stay behind Supabase sign-in + RLS.

**Vercel → Settings → Environment Variables, Production only** (previews stay open). Every change needs a **Redeploy** to take effect.

| Variable | Value | Notes |
|---|---|---|
| `PRELAUNCH_GATE` | `auto` | `auto` = on until `LAUNCH_AT`, then opens by itself. `on` = closed whatever the date. `off` or missing = no gate. A typo counts as `auto` |
| `LAUNCH_AT` | `2027-01-04T09:00:00+02:00` | Optional, this is the default. Without an offset it is read as Romanian time. The page (headline, card, countdown) and the API message follow it |
| `PREVIEW_PIN` | 4–8 digits, **Sensitive** | Missing or malformed = nobody can unlock. Prefer 8 digits. A new PIN ends all existing access |
| `PRELAUNCH_ALLOW_PUBLIC_R` | `false` | `true` keeps `/r/<slug>` working for QR codes that are already printed, together with the routes it needs (`/api/feedback`, `/api/track`, `/api/notify`) |

- [ ] Set the variables, then merge (the merge deploys with the gate already on). Without them the merge changes nothing.
- [ ] **Decide on `PRELAUNCH_ALLOW_PUBLIC_R` before turning the gate on**: with `false`, customers who scan an existing QR code see the launch page and cannot leave feedback.
- [ ] Private window: `https://e-kudos.com` and `/pricing` show the launch page; `curl -i -X POST https://e-kudos.com/api/track` answers `503`.
- [ ] `https://e-kudos.com/acces` → PIN → the real site. Leave with the button on `/acces`, or by adding `?preview=off` to any address.
- [ ] With `PRELAUNCH_ALLOW_PUBLIC_R=false`, 1–3★ alert emails are not sent even for your own tests: the Supabase webhook has no PIN and gets `503` on `/api/notify`.
- [ ] Account emails (password reset, sign-up confirmation) open only in a browser where the PIN was entered.
- [ ] Do not submit the Google OAuth verification while the gate is on: Google checks that the home page describes the app.
- [ ] Share `https://e-kudos.com`, not `/lansare`: that address goes away after the launch.

**Turn it off now**: `PRELAUNCH_GATE=off` → Redeploy. **Postpone**: change `LAUNCH_AT` → Redeploy; access by PIN lasts until 24 h after the launch time, so enter the PIN again after postponing.

**Clean-up after 4 January 2027** (one PR; the gate is already open by itself, so there is no rush):

- [ ] Delete `app/lansare/`, `app/acces/`, `app/api/preview/`, `lib/prelaunch.ts`, `lib/preview-cookie.ts`, `tests/prelaunch.test.mjs`, `tests/e2e/prelaunch.test.mjs`.
- [ ] `middleware.ts`: remove rule 0, `prelaunchGate` and the path check after it; matcher back to `["/", "/login", "/reset-password", "/dashboard/:path*"]` (until then the middleware runs on every request).
- [ ] `lib/i18n.tsx`: remove `launch`, `access`, `docTitle.launch`, `docTitle.access` and the two segments in `PAGE_LANG_SEGMENTS`; the same two segments in `components/TopBar.tsx`.
- [ ] Tests: the preview entries in `tests/compliance.test.mjs` (put the matcher check back) and `tests/supabase-clients.test.mjs`.
- [ ] Vercel: delete the four variables. `CLAUDE.md`: remove the pre-launch row and status line.

## 1. Domain, DNS & hosting ✅

- [x] Name and domain check done; `e-kudos.com` bought on Cloudflare Registrar (expires 17 Dec 2027, auto-renew on, WHOIS privacy on).
- [x] Cloudflare DNS: `CNAME` for `@` and `www`, both **DNS only** (grey cloud).
- [x] Vercel (`crb93/app-reviews`): `e-kudos.com` on Production; `www.e-kudos.com` → `308` redirect to `e-kudos.com`.
- [x] Both `https://e-kudos.com` and `https://www.e-kudos.com` verified live in the browser.
- [x] Code: `APP_DOMAIN` = `https://e-kudos.com` and `CONTACT_EMAIL` = `contact@e-kudos.com` in `lib/site-config.ts`.
- [x] Code: `lib/origin.ts` uses `APP_DOMAIN` on Vercel Production, so QR codes and copied links always point to `https://e-kudos.com`. Preview and local keep their own address.
- [x] Code: canonical tags, `robots.txt` and `sitemap.xml` use `https://e-kudos.com`. Previews are `noindex`.
- [ ] Optional: in Vercel → Domains, redirect `app-reviews-zeta.vercel.app` to `e-kudos.com`, so nobody signs in on the technical domain. Printed QR codes are already safe without it.

## 2. Domain email & Google account

- [ ] **Confirm the Cloudflare registrant verification email** (15-day window for `.com`, or the domain can be suspended).
- [ ] **Cloudflare Email Routing**: create `contact@e-kudos.com` → forward to your personal inbox, and test it.
  `contact@e-kudos.com` is already **publicly visible** in the site footer (`/`, `/privacy`, `/terms`) and in the legal pages' contact section.
- [ ] Create a dedicated Google account on `contact@e-kudos.com` ("Use my existing email") for Google Cloud, OAuth and the GBP API.

## 3. Supabase Auth & email (Supabase → Authentication)

- [ ] Confirm the Supabase project **region is in the EU** (Project Settings → General), for latency and simpler GDPR.
- [ ] **URL Configuration → Site URL**: `https://e-kudos.com`.
- [ ] **URL Configuration → Redirect URLs**: add all of these:
  - [ ] `https://e-kudos.com/auth/callback`
  - [ ] `http://localhost:3000/auth/callback` (keep it, for local development)
  - [ ] `https://app-reviews-zeta.vercel.app/auth/callback` (only while that domain still serves the app; drop it after the optional redirect in §1)
  - [ ] Check that `…/auth/callback?next=/reset-password` is accepted. Exact entries match exact URLs only, so if it's rejected, use a wildcard such as `https://e-kudos.com/auth/callback**`.
- [ ] **Transactional SMTP** (Emails → SMTP Settings): connect Resend or Brevo and verify `e-kudos.com` there (SPF/DKIM records in Cloudflare DNS). Do this before onboarding real customers: Supabase's built-in sender is rate-limited and often lands in Spam.
  - [ ] Sender: `e-Kudos <contact@e-kudos.com>` (or a `no-reply@e-kudos.com` address).
- [ ] **Sign In / Providers → Email**: decide whether "Confirm email" is on or off.
  - On: the app shows "Check your email" with "Resend email" after sign-up.
  - Off: the user goes straight to `/dashboard`.
- [ ] **Emails → Templates**: rebrand *Confirm signup* and *Reset password* to **e-Kudos** (subject, text, logo once final), EN/RO wording. The default `{{ .ConfirmationURL }}` links work with `/auth/callback`.
- [ ] **Sign In / Providers → Email → "Secure password change"**: turn it on. Supabase then refuses a password change from a session that isn't recent, even through the API. The app already only shows `/reset-password` after a real reset link (short-lived `ek_recovery` cookie set by `/auth/callback`).
- [ ] **Sign In / Providers → Google**: enable it after §4, and paste the Client ID and Secret (in Supabase only, never in the repo).
- [ ] Test on `https://e-kudos.com`:
  - [ ] Sign up (confirmation email arrives and the link opens `/dashboard`)
  - [ ] "Forgot password?" (email arrives, `/reset-password` works; opening `/reset-password` directly while signed in says the link expired)
  - [ ] "Sign out" in the dashboard bar returns to `/login`, and Back doesn't reopen the dashboard
  - [ ] "Continue with Google"

## 3b. Email alerts for 1–3★ feedback (Resend + Supabase Database Webhook) ✅

- [x] **Resend → Domains → Add domain** `mail.e-kudos.com` (region EU if offered). Add the DNS records it shows (MX, SPF TXT, DKIM TXT, optional DMARC) in **Cloudflare DNS**, all as **DNS only** (grey cloud). Wait for "Verified".
- [x] **Resend → API Keys → Create**: permission *Sending access*, domain `mail.e-kudos.com`. Copy the `re_…` key once.
- [x] **Vercel → Project → Settings → Environment Variables** (Production; Preview only if you want alerts from previews):
  - `SUPABASE_SERVICE_ROLE_KEY` (Supabase → Project Settings → API Keys → `service_role` / secret key). Mark it **Sensitive**. Never prefix it with `NEXT_PUBLIC_`.
  - `RESEND_API_KEY` (the `re_…` key). Sensitive.
  - `NOTIFY_WEBHOOK_SECRET`: a long random string (e.g. `openssl rand -hex 32`). Sensitive. The same value goes in the Supabase webhook header.
  - Optional `RESEND_FROM_EMAIL` (default `e-Kudos <noreply@mail.e-kudos.com>`).
  - Then **Redeploy** production (env vars apply only to new deployments).
- [x] **Supabase → Database → Webhooks → Create a new hook** (enable the Webhooks integration first if asked):
  - Name `notify_feedback`; Table `public.feedback`; Events **Insert** and **Update** (not Delete).
  - Type **HTTP Request**; Method **POST**; URL `https://e-kudos.com/api/notify`; Timeout **5000** ms.
  - HTTP Headers: keep `Content-type: application/json`, add `x-webhook-secret` = the `NOTIFY_WEBHOOK_SECRET` value.
- [ ] Open `https://e-kudos.com/api/health`: it must show `{"ok":true}`. GitHub → Actions → "Production health" checks it every 30 minutes and emails on failure.
- [x] Test: on `/r/<slug>` (private window) tap 2★, write a message, Send. The owner inbox gets "Feedback nou de 2★ …" within seconds. Check Spam the first time. If nothing arrives: Supabase → Integrations → Webhooks (or `select * from net._http_response order by created desc limit 5;`) for the response code, Vercel → Logs for `notify:` lines, Resend → Emails / Logs.

- [ ] **Migration 010** (owner "Delete" on feedback + `alert_failures`): run `supabase/migrations/010_owner_delete_alert_failures.sql` in the SQL Editor.
- [ ] Weekly: run the read-only check at the end of migration 010 for alerts that were never delivered (`/api/notify` retries Resend 3 times before recording a failure). Optional: a Vercel log drain or alert on `notify:` errors.

## 3c. Spam protection on the review page (Cloudflare Turnstile + migration 009) ✅

- [x] Cloudflare → Turnstile → widget for `e-kudos.com` (Managed/Invisible); `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` in Vercel, then **redeploy** (`NEXT_PUBLIC_*` values are fixed at build).
- [x] Migration 009 run, then its commented FINAL STEP (`revoke execute on submit_feedback from anon, authenticated`). Ratings are saved only through `/api/feedback` with the service-role key.
- [ ] If `schema.sql` or migration 006 is ever re-run, they grant `submit_feedback` to anon again: run the FINAL STEP of 009 again afterwards.

## 3d. Phase 1 RC: migrations 011 and 012 (order matters)

- [ ] Read-only pre-flight queries (slugs, duplicate owners, Google links, grants), then **migration 011** (`011_consolidate_and_lock_businesses.sql`). Its guards stop it, changing nothing, if a row would fail. Note: `unique(owner_id)` = one business per account (pilot guard; drop it when multi-location ships).
- [ ] **Deploy** the version with `/api/track` (funnel events go through the server with the service-role key). Test: open `/r/<slug>` in a private window, click the Google button; the dashboard Results count the view and the click.
- [ ] Only then **migration 012** (`012_lock_track_event.sql`): `track_event` for service_role only. Run before the deploy, it would silently stop counting scans and clicks.
- [ ] Re-running 004 / 006 / 009 / 011 re-grants `track_event` to anon: run 012 again afterwards. Re-running `schema.sql` / 003 / 004 / 006 / 007: run 011 (and 012) again.
- [ ] Optional `ALERT_GLOBAL_DAILY_CAP` in Vercel (default 70 alert emails per 24 h across all businesses; raise it with a paid Resend plan; the old name `ALERTS_DAILY_CAP` is still read). Per business: 15/h and 30/24 h. Capped alerts are recorded in `alert_failures` (`cap:*`).

## 3e. Audit PR 1: migrations 015 and 016 (no deploy order)

- [ ] **Migration 015** (`015_track_event_split_caps.sql`): separate per-business caps in `track_event` (view 120/min, google_click 60/min), service_role only. Read-only check first (in the file header).
- [ ] **Migration 016** (`016_funnel_events_business_created_idx.sql`): `CREATE INDEX CONCURRENTLY`, paste the single statement into its own SQL Editor query (cannot run in a transaction). Then the read-only check: `indisvalid = true`.
- [ ] Optional `TRACK_TICKET_SECRET` in Vercel (else derived from `SUPABASE_SERVICE_ROLE_KEY`).
- [ ] Live check (SEC-004): send `curl -X POST https://e-kudos.com/api/feedback -H 'x-real-ip: 1.2.3.<n>' …` with a few different spoofed values and confirm Vercel ignores them (the limit still applies to your real IP).

## 3f. Audit PR 2: Google Business Profile Beta, migrations 017 and 018

- [ ] **Migration 017** (`017_google_sync_lock_location_scope.sql`) **before** deploying PR 2. Read-only check first (file header), then the verify queries.
- [ ] **Migration 018** (`018_business_stats_single_pass.sql`): faster `business_stats`, same output; no deploy order.
- [ ] Vercel **Production**: `GOOGLE_BETA_ALLOWLIST` = the pilot owner's e-Kudos login email (same people as the "Test users" on the OAuth consent screen). Unset in production = nobody new can connect. Preview without it = open.
- [ ] After the deploy: the pilot dashboard still shows the connected card with the Beta pill; publish + delete a test reply (it updates at once).

## 3g. Audit fixes: migration 019

- [x] **Migration 019** (`019_update_feedback_visit.sql`): visit tickets can only update their own row. Run 2026-12-22 (user-confirmed).
- [ ] Verify query from the 019 file header: one row, `prosecdef = true`, `can_execute = {service_role}`.

## 3h. Pre-pilot fixes: migration 020

- [x] **Migration 020** (`020_reserve_alert.sql`, verified on production 2026-12-24): alert email caps checked atomically before sending. Read-only check first, then the verify query (both in the file header): two rows, `security_definer = true`, `can_execute = {service_role}`. No deploy order; until it runs, `/api/notify` logs `reserve_alert is missing` and counts as before.

## 3i. EU compliance: company data and migration 021

- [x] Company data in `lib/legal-entity.ts` (footer, `/privacy`, `/terms`, alert emails).
- [ ] Confirm the Supabase region (Project Settings → General) and how long Vercel and Supabase keep logs and backups on your plans, then replace the general wording in `lib/legal-entity.ts` (`RETENTION`) and the Supabase row in `lib/legal.ts`.
- [x] **Migration 021** (`021_mute_alert_emails.sql`, verified on production 2026-12-24): `businesses.email_alerts` + `mute_alerts`. Read-only check first, then the verify query (both in the file header). After any re-run of 011, run 021 again.
- [ ] `NOTIFY_WEBHOOK_SECRET` has at least 16 characters (it also signs the turn-off link).
- [ ] After the deploy: send a test alert, check "Turn off these alerts" at the bottom, turn alerts off, then on again in the dashboard. In Gmail → Show original, the DKIM `h=` list must include `List-Unsubscribe` and `List-Unsubscribe-Post`.
- [ ] Renew `Expires` in `public/.well-known/security.txt` before 2027-12-23.

## 4. Google Cloud Console: sign-in OAuth ("Continue with Google")

- [ ] Create a dedicated Google Cloud project with the `contact@e-kudos.com` Google account. Write down the numeric **Project Number** (not the Project ID).
- [ ] **OAuth consent screen** (Google Auth Platform → Branding):
  - [ ] App name **e-Kudos**, support email `contact@e-kudos.com`, logo (once final)
  - [ ] Homepage `https://e-kudos.com`
  - [ ] Privacy policy `https://e-kudos.com/privacy`
  - [ ] Terms `https://e-kudos.com/terms`
  - [ ] Authorized domain `e-kudos.com`
  - [ ] Publish the app (out of "Testing") before launch
- [ ] **Clients → Create OAuth client ID** → *Web application*:
  - [ ] Authorized JavaScript origins: `https://e-kudos.com` (plus `http://localhost:3000` for local testing).
  - [ ] Authorized redirect URIs: Supabase's Google callback, **exactly** as shown in Supabase → Providers → Google, normally `https://<project-ref>.supabase.co/auth/v1/callback`.
- [ ] Copy the Client ID and Secret into Supabase (§3) and test "Continue with Google".
- [ ] The button is hidden until `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` is set in Vercel (+ redeploy). Set it only after the test above works in an Incognito window with an account that is not a test user (or after publishing the consent screen).

## 5. Google Business Profile API: Basic Access & verification (Phase 3)

- [ ] Ask the pilot business owner (verified profile, 1+ year old) to invite `contact@e-kudos.com` as **Manager**. Leave the business's own website on their profile unchanged.
- [ ] Submit the **Application for Basic API Access** from the same account, with:
  - [ ] the Project Number
  - [ ] `https://e-kudos.com`
  - [ ] a clear description of the SaaS and the pilot profile
- [ ] Once the quota moves from `0 QPM` to active:
  - [ ] Enable the Business Profile API endpoints.
  - [ ] Submit OAuth verification for the `https://www.googleapis.com/auth/business.manage` scope.

## 6. Brand assets (logo still in exploration; don't ship a placeholder as final)

- [x] `APP_NAME` = `e-Kudos` everywhere (single source: `lib/site-config.ts`).
- [ ] Finalize the production SVG logo set:
  - [ ] light version
  - [ ] dark version
  - [ ] monochrome version
  - [ ] text-free `app/icon.svg` (crisp at 16 px)
- [ ] Put the files in `public/brand/`, set `BRAND_LOGO_SRC` in `lib/site-config.ts`, and replace `app/icon.svg`. Optionally add `app/opengraph-image.png`.
- [ ] `ReviewApp` cleanup: nothing left in code. Infrastructure names stay as they are on purpose:
  - GitHub repo `app-reviews`
  - Vercel project `crb93/app-reviews` and `app-reviews-zeta.vercel.app`
  - Supabase project ref
  Rename them only if ever needed, and update Supabase/Google redirect URLs if you do.

## 7. Pre-pilot review & cleanup

- [ ] If the company becomes registered for VAT: update `vat` in `lib/legal-entity.ts` and the price texts (`t.pricing`, `app/pricing/page.tsx`).
- [x] Privacy Policy and Terms rewritten (2026-12-18) for the Google Business Profile API / OAuth review: Limited Use disclosure, controller/processor roles, subprocessors, provider logs, retention, GDPR rights, no review gating.
- [ ] Have a lawyer review `/privacy` and `/terms` before commercial launch (especially the liability cap in Terms §9, the DPA you offer on request, and governing law).
- [ ] Make sure `contact@e-kudos.com` really receives mail (Cloudflare Email Routing, §2): the Privacy Policy names Cloudflare as forwarding it, and Google reviewers may write to it.
- [ ] Before enabling Google Business Profile or AI drafts: update both pages (they describe these as planned), name the AI provider, and add an in-app "Disconnect Google" option if you build one.
- [ ] Deferred UI items: finish them, or consciously decide to defer:
  - [ ] `app/error.tsx`
  - [ ] `app/dashboard/loading.tsx`
  - [ ] 44 px touch targets (audit item #19)
- [ ] Delete test data from Supabase before the pilot: test rows in `feedback` and `funnel_events`, test businesses and accounts.
- [ ] Check on real phones (iOS Safari, Android Chrome; EN/RO; light/dark):
  - [ ] `/login`
  - [ ] `/reset-password` (via a real email)
  - [ ] `/r/[slug]`
  - [ ] a printed QR card (scan it: it must open `https://e-kudos.com/r/…`)
- [ ] If the auth callback path changes from `/auth/callback`, update the redirect URLs in §3 and §4.

## 8. Deferred: commercial launch (after the pilot)

- [ ] `subscriptions` table + `lib/plans.ts`, only after the core product (AI replies, alerts) is ready.
- [ ] Upgrade to **Vercel Pro** (commercial use) and **Supabase Pro** (no inactivity pausing, stronger backups).
- [ ] Final legal pages `/terms` and `/privacy` with the SRL as GDPR controller (name, CUI, registered address, contact).
- [ ] e-Factura compliance for invoicing.
- [ ] Transfer `e-kudos.com` from the personal account to the SRL, or sign a comodat / usage-rights agreement (as agreed with the accountant).
