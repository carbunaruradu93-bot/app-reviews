# Launch checklist

Manual and external setup that the code can't do for you. Tick items as you finish them.
Never paste real keys, client secrets or passwords into this file or anywhere in the repo.

Placeholders: `<final-domain>` = your purchased `.com` domain (e.g. `example.com`),
`<project-ref>` = your Supabase project reference (Supabase → Project Settings → General).

## 1. Domain & branding (`lib/site-config.ts`, `lib/origin.ts`)

- [ ] Check that the **e-Kudos** name and the `.com` domain are free (domain availability and a trademark search in your markets, e.g. EUIPO / OSIM) before buying anything.
- [ ] Buy the final `.com` domain and connect it in Vercel (Project → Settings → Domains).
- [ ] Create a working email inbox on that domain (e.g. `hello@<final-domain>`), then turn it into a Google account ("Use my existing email" at account creation, or Cloud Identity Free).
- [ ] Replace the placeholders in `lib/site-config.ts`:
  - [x] `APP_NAME` → `e-Kudos` (done; change casing/wording only here)
  - [ ] `APP_DOMAIN` → `https://<final-domain>`
  - [ ] `CONTACT_EMAIL` → `hello@<final-domain>`
  - [ ] `COMPANY_LEGAL_NAME`
  - [ ] `COMPANY_LOCATION`
- [ ] Update `lib/origin.ts` (audit item #13) to use `APP_DOMAIN` in production, so printed QR codes and copied links never point to `localhost` or a preview `*.vercel.app` URL.

- [ ] Replace the starter `<BrandMark />` glyph and `app/icon.svg` with the final vector logo (light and dark versions):
  - [ ] Put the files in `public/brand/` and set `BRAND_LOGO_SRC` in `lib/site-config.ts`.
  - [ ] Replace `app/icon.svg` (keep it text-free so it stays crisp at 16 px).
  - [ ] Optionally add an Open Graph image (`app/opengraph-image.png`).

## 2. Supabase Auth & email (Supabase → Authentication)

- [ ] **URL Configuration → Site URL**: `https://<final-domain>` (until then, the Vercel production URL).
- [ ] **URL Configuration → Redirect URLs**: add all of these:
  - [ ] `http://localhost:3000/auth/callback`
  - [ ] `https://app-reviews-zeta.vercel.app/auth/callback`
  - [ ] `https://<final-domain>/auth/callback`
  - [ ] Check that `…/auth/callback?next=/reset-password` is accepted. Exact entries match exact URLs only, so if Supabase rejects the query string, use a wildcard such as `https://<final-domain>/auth/callback**`.
- [ ] **Sign In / Providers → Google**: enable it after step 3, and paste the Google **Client ID** and **Client Secret** (in Supabase only, never in the repo).
- [ ] **Emails → SMTP Settings**: connect a custom SMTP provider (Resend, Brevo or your domain's mail server) before onboarding real customers. Supabase's built-in sender is rate-limited, meant for testing, and often lands in Spam.
- [ ] **Sign In / Providers → Email**: decide whether "Confirm email" is on or off.
  - On: the app shows the "Check your email" screen with "Resend email" after sign-up.
  - Off: the user goes straight to `/dashboard`.
- [ ] **Emails → Templates**: rebrand the *Confirm signup* and *Reset password* emails to **e-Kudos** (subject, body text, final logo) and check that they read well in EN/RO. The default `{{ .ConfirmationURL }}` links work with `/auth/callback`.
- [ ] **SMTP sender name**: set it to `e-Kudos` (e.g. `e-Kudos <hello@<final-domain>>`).
- [ ] Test on the live domain:
  - [ ] Sign up (confirmation email arrives and the link opens `/dashboard`)
  - [ ] "Forgot password?" (email arrives, the link opens `/reset-password` and the new password works)
  - [ ] "Continue with Google"

## 3. Google Cloud Console: sign-in OAuth ("Continue with Google")

- [ ] Create a dedicated Google Cloud project while signed in with the domain Google account. Write down the numeric **Project Number** (not the Project ID).
- [ ] **OAuth consent screen** (Google Auth Platform → Branding):
  - [ ] App name **e-Kudos**, app logo (final asset) and support email
  - [ ] Homepage `https://<final-domain>`
  - [ ] Privacy policy `https://<final-domain>/privacy`
  - [ ] Terms `https://<final-domain>/terms`
  - [ ] Authorized domain `<final-domain>`
  - [ ] Publish the app (out of "Testing") before launch
- [ ] **Clients → Create OAuth client ID** → *Web application*:
  - [ ] Authorized JavaScript origins: `https://<final-domain>` (plus `http://localhost:3000` for local testing).
  - [ ] Authorized redirect URIs: Supabase's Google callback, **exactly** as shown in Supabase → Providers → Google, normally `https://<project-ref>.supabase.co/auth/v1/callback`.
- [ ] Copy the Client ID and Secret into Supabase (step 2) and test "Continue with Google".

## 4. Google Business Profile API: Basic Access & verification (Phase 3)

- [ ] Ask the pilot business owner (verified profile, 1+ year old) to invite the domain Google account as **Manager** on their profile. Leave the business's own website on their profile unchanged.
- [ ] Submit the **Application for Basic API Access** from the same domain Google account, with:
  - [ ] the Project Number
  - [ ] the app website
  - [ ] a clear description of the SaaS and the pilot profile
- [ ] Once the quota moves from `0 QPM` to active:
  - [ ] Enable the Business Profile API endpoints in the Cloud project.
  - [ ] Submit OAuth verification for the `https://www.googleapis.com/auth/business.manage` scope.

## 5. Pre-launch review & cleanup

- [ ] Review and finalize the starter legal text on `/privacy` and `/terms` (texts in `lib/i18n.tsx`). Add the note that hosting providers (Vercel, Supabase) may keep standard technical logs (audit item #20).
- [ ] Deferred UI items: finish them, or consciously decide to defer:
  - [ ] `app/error.tsx`
  - [ ] `app/dashboard/loading.tsx`
  - [ ] 44 px touch targets (audit item #19)
- [ ] Delete test data from Supabase before the pilot: `[TEST]` / test rows in `feedback`, test rows in `funnel_events`, test businesses and test accounts.
- [ ] Check on real phones (iOS Safari and Android Chrome), in EN and RO, light and dark:
  - [ ] `/login`
  - [ ] `/reset-password` (via a real reset email)
  - [ ] `/r/[slug]`
  - [ ] the printed QR card
- [ ] If the auth callback path changes from `/auth/callback` (see `app/auth/callback/route.ts`), update the redirect URLs in sections 2 and 3 to match.
