# CLAUDE.md — e-Kudos

**e-Kudos** (package `e-kudos`; repo still `app-reviews`) is a review-collection app for local businesses: customers scan a QR code, rate their visit and can leave a private message (1–3★ ask what went wrong); every customer, whatever the rating, sees the same invitation and button to leave a Google review. Owners manage everything on a dashboard.

## Stack
- **Next.js 15** (App Router, React 19, TypeScript), no CSS framework: plain CSS in `app/globals.css`.
- **Supabase**: Auth (email + password), Postgres with RLS, Storage (`business-logos` bucket). Client via `@supabase/ssr`.
- **qrcode.react** for QR codes. No other runtime deps; no paid services or API keys yet.
- **Deploy**: Vercel, env vars `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`; server-only for email alerts: `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `NOTIFY_WEBHOOK_SECRET`, optional `RESEND_FROM_EMAIL`.
- **Resend** (email alerts): plain `fetch` to `https://api.resend.com/emails`, no SDK.
- **Working branch**: `claude/inspiring-maxwell-gg777b`.

## Map
| Path | What |
|---|---|
| `app/r/[slug]/` | Public review page. `page.tsx` calls RPC `public_business`, picks the page language on the server (business `default_lang` → `Accept-Language` → EN), wraps the page in its own `<I18nProvider scope="page">` and renders its own top bar (theme + EN/RO; the global `TopBar` is hidden on `/r/*`); `RatingFlow.tsx` = stars, feedback form, Google CTA, thank-you state, funnel tracking, honeypot, cooldown |
| `app/dashboard/` | Owner dashboard (first business of the user). `DashboardClient.tsx` = KPIs, link/QR/invite, feedback list + tabs; `ImpactStats.tsx` = collapsible Results section (funnel bars, star distribution, 14-day trend, rule-based insight); `stats.ts` = its shared types/helpers (server-safe); `LogoEditor.tsx` = logo dialog; `GoogleLinkEditor.tsx` = Google review link (locked view with Saved/Check link pill + Test/Edit, edit form with https validation, soft non-Google/generic-Maps warning, Escape/Cancel, 2-step remove); `WhatsAppReply.tsx` = reply drawer (has `actions` slot for Phase 2 AI); `PageLangSetting.tsx` = customer page language (Automatic / EN / RO → `businesses.default_lang`); `ClampedMessage.tsx` = feedback text clamped to 4 lines + Show more |
| `app/dashboard/print/` | Owner-only printable QR card: A5 / A4 / 2× A5 on landscape A4, styles Classic / Dark header / Minimal B&W, headline presets, link + app-badge toggles; card always paper-white, `@page` set per format (1 page each) |
| `app/page.tsx` + `app/Landing.tsx` | Public landing page (static; auth-dependent CTAs follow `useSignedIn()`) |
| `app/privacy/`, `app/terms/`, `components/LegalPage.tsx` | Starter legal pages (texts in `lib/i18n.tsx` → `privacy` / `terms`; **review before launch**) |
| `components/SiteNav.tsx` | Public site nav, wordmark, footer, `useSignedIn()` (`null` until the session cookie is read; auth-dependent buttons get `.auth-pending` = hidden with space reserved, so no wrong-button flash on the static page). Signed in: nav + hero say Dashboard, footer shows Sign out (`SignOutButton variant="link" redirectTo="/"`) |
| `lib/site-config.ts` | Brand source of truth: `APP_NAME` (`e-Kudos`), `APP_SLUG`, `APP_DESCRIPTION`, `BRAND_LOGO_SRC` (final logo in `public/brand/`), `APP_DOMAIN` = `https://e-kudos.com` (optional `NEXT_PUBLIC_SITE_URL` override), `CONTACT_EMAIL` = `contact@e-kudos.com` (public in footer + legal pages); company name/location still placeholders. Never hard-code the brand name or domain elsewhere |
| `components/BrandMark.tsx`, `app/icon.svg`, `app/favicon.ico` | Starter logo: glyph + wordmark (hyphen in accent color), used by `SiteNav`, `AuthShell`, `TopBar`; favicon (`favicon.ico` = 16/32/48 px PNG-in-ICO rendered from `icon.svg`; regenerate it if the icon changes). `components/TopBar.tsx` = app bar (not rendered on `/r/*`, which has its own bar; brand links to `/dashboard` in the app, `/` elsewhere) |
| `app/login/` | Auth: `page.tsx` (server: signed-in → safe `next`/dashboard; reads `?mode=signin/signup/forgot`, `?error=`), `LoginClient.tsx` (one mode at a time, Google OAuth, check-email + resend cooldown, neutral forgot confirmation) |
| `app/auth/callback/route.ts` | OAuth / email-link return: PKCE `code` → `exchangeCodeForSession`, `token_hash`+`type` → `verifyOtp`; errors → `/login?error=…`; recovery → `/reset-password` |
| `app/reset-password/` | `page.tsx` (server) shows `ResetClient.tsx` only if the `ek_recovery` cookie set by `/auth/callback` after a real reset link matches the signed-in user (15 min); otherwise "link expired". After saving, other sessions are signed out |
| `app/auth/signout/route.ts`, `components/SignOutButton.tsx` | POST sign-out (clears Supabase cookies + `ek_recovery`); button in `TopBar` on `/dashboard*` |
| `components/AuthShell.tsx`, `lib/auth.ts` | Shared auth frame (header, card, legal note), password eye input, Google G; `safeNext()` (internal paths only), Supabase error → translated key (by `error.code` first), `isAuthExpiredError()`, `RECOVERY_COOKIE` |
| `app/login/`, `app/reset-password/`, `app/not-found.tsx` | Generic pages: never show a business logo here (also true for `/`, `/privacy`, `/terms`) |
| `app/api/notify/route.ts`, `lib/email/feedbackAlert.ts`, `lib/supabase/admin.ts` | Email alert to the owner for 1–3★ feedback with a message. Supabase Database Webhook (INSERT + UPDATE on `feedback`, header `x-webhook-secret` checked in constant time against `NOTIFY_WEBHOOK_SECRET`) → service-role lookup of business name, `default_lang` (missing → RO) and owner email → Resend. Sends on INSERT with a message or UPDATE where the message is new/changed (ratings are saved first, the message arrives as an UPDATE); 200 for skipped rows, 401 bad secret, 500 on lookup/send errors (the JSON carries the Supabase/Resend `code`/`message` and `key_kind`, never key values, so `net._http_response` shows the cause; `SUPABASE_SERVICE_ROLE_KEY` must be `sb_secret_…` or the legacy `service_role` JWT, quotes/spaces are stripped); business row read with `select("*")`; `Idempotency-Key` per row + message. Email texts live in `feedbackAlert.ts` (server-side, EN/RO), every user value HTML-escaped. `admin.ts` is `server-only`: never import it from client code |
| `app/api/dev-login/` | Auto sign-in, **dev only** (`DEV_EMAIL` / `DEV_PASSWORD` in `.env.local`) |
| `middleware.ts` | Protects `/dashboard/:path*`; redirects to `/login?next=<path>` and carries refreshed cookies onto the redirect |
| `components/BusinessLogo.tsx` | The only way to render a business logo (+ initials fallback) |
| `components/ThemeToggle.tsx` | Light/dark toggle (next to EN/RO in `.top` and `SiteNav`, on every page including `/r/[slug]`). Saved in `localStorage.theme`, applied pre-paint by the inline script in `layout.tsx` |
| `components/icons.tsx` | Inline SVG icons (stars, check, etc.) |
| `lib/i18n.tsx` | EN/RO dictionaries, `I18nProvider`, `useI18n()`, `LangToggle` |
| `lib/supabase/{client,server}.ts` | Browser / server Supabase clients |
| `lib/track.ts`, `lib/phone.ts`, `lib/origin.ts` | Funnel events (keepalive), wa.me number normalization; `requestOrigin()` = `APP_DOMAIN` when `VERCEL_ENV=production` (QR codes / links never use `*.vercel.app`), request host on preview/local |
| `app/robots.ts`, `app/sitemap.ts` | Production only indexes `/`, `/privacy`, `/terms` (canonical `https://e-kudos.com`); previews disallow all |

## Database & Supabase rules
- **Source of truth**: `supabase/schema.sql` (base tables, RLS, `public_business`, `submit_feedback`; safe to re-run) plus numbered files in `supabase/migrations/` (003 logos/storage, 004 funnel, 005 `business_stats` RPC, 006 hardening: https-only Google link + name ≤ 80 checks, owners may update only `feedback.status`, rate limits in `submit_feedback` (`rate_limited`) and `track_event`; 007 `businesses.default_lang` + `public_business` returns it; 008 `grant select on businesses to service_role` for the email alert, read-only). Re-running an older migration that recreates `public_business` (003) after 007 drops `default_lang` from its result; run 007 again afterwards (the app treats a missing value as Automatic). New DB changes go in a **new numbered migration**; keep `schema.sql` re-runnable where it touches the same objects.
- **Claude cannot reach Supabase.** Always give the user the exact SQL to paste into the Supabase SQL Editor and say it must be run manually. Never assume it was executed; ask the user to confirm.
- **Changing a function's return type** (or arguments): `DROP FUNCTION IF EXISTS name(argtypes);` before `CREATE FUNCTION`, otherwise Postgres error `42P13`.
- In storage policies, qualify `objects.name` (unqualified `name` can resolve to `businesses.name` inside subqueries).
- End migrations with `notify pgrst, 'reload schema';`.
- Anonymous visitors never touch tables directly: only `SECURITY DEFINER` RPCs (`public_business`, `submit_feedback`, `track_event`; owner-only `business_stats` is `authenticated` only) that validate input (slug exists, allowed values, lengths) and `grant execute` to `anon, authenticated` only.

## Hard conventions
- **Bilingual UI**: English default, Romanian second. Every visible string lives in `lib/i18n.tsx` (both `en` and `ro`; `ro` is typed against `en`, so missing keys fail the build). First render (SSR + hydration) is EN everywhere except `/r/*`, where the server picks the language (business `default_lang`, else the visitor's `Accept-Language`, else EN) and the page has its own provider; the saved choice from `localStorage` is applied after mount on both. Never branch on `window` during render, never format dates without a fixed `timeZone` (`Europe/Bucharest`).
- **Look**: clean neutral layout, existing teal palette and CSS variables. Dark tokens live in `html[data-theme=dark]` and in `@media (prefers-color-scheme:dark){html:not([data-theme=light])}`: change both together. No color pickers, color extraction or per-business theming. Respect `prefers-reduced-motion`; no animation libraries.
- **Logos** (`<BusinessLogo />`): plain `<img>`, `object-fit: contain`, natural aspect ratio, max-width/max-height only; no circular crop, box, background, border or shadow on the image. PNG/JPG/WebP only (file signature checked; SVG rejected), max 2 MB, path `business-logos/<business_id>/logo.<ext>`, stale files deleted, `?v=<timestamp>` cache-busting.
- **QR codes**: strictly black on white, generous quiet zone (`marginSize={4}`).
- **Google review access (no review gating)**: `/r/[slug]` shows the *same* neutral invitation line (`googleInvite`) and the *same* filled "Leave a Google review" button with the colour Google "G" (same style, wording and position, outside the rating panel) for every rating 1–5★. Never make it smaller, greyer, later or conditional on the rating, and never write copy (customer page, insights, docs) saying only happy / 4–5★ customers are sent or invited to Google. Copy says "Google review clicks", never claims a review was posted.
- **Accent contrast**: text on teal fills uses `var(--on-accent)` (white in light, dark in dark mode); never hard-code `#fff` on `var(--green)`.
- **Validation** (client and DB): phone digits only, empty or 9–15 digits; feedback message max 1,000 chars; rating 1–5. Long unbroken text must wrap (`overflow-wrap: anywhere; word-break: break-word; white-space: pre-wrap; min-width: 0`).
- **Page titles**: `metadata.title` is English (server); each page's client component calls `useDocTitle(t.docTitle.…)` (`components/useDocTitle.ts`) so the tab title follows EN/RO.
- **Errors**: keep error *keys* in state and translate at render (so EN/RO switching updates them); never show raw Supabase/Postgres messages. Owner updates use `.update(...).select("id")` and treat 0 rows as "session expired" (`app/dashboard/ErrorLine.tsx`), because RLS returns no error for an expired session.
- **Security**: never commit `.env.local` or any key (`.gitignore` covers `.env*.local`). Keep RPCs narrow; no new anon table grants. Every redirect target from a query param goes through `safeNext()`; auth errors are shown only via `t.auth.errors` keys (raw messages to the console).

## Current status
Implemented (see `ROADMAP.md`, Phase 1):
- Public review flow: SVG stars, equal Google review button for all ratings, "Rating saved ✓" / "Rating updated to n★ ✓" (stars stay editable; one row per visit via `p_id`, kept in `sessionStorage` per slug; taps queued), locked stars + "Change rating" after sending 1–3★ feedback, separate 1–2★ / 3★ / 4–5★ copy, phone privacy hint, busy Send button, localized errors only (codes go to the console), honeypot, 45 s cooldown, thank-you state
- Google review link: locked read-only view by default, explicit edit mode, hard `https://` validation + soft warning for non-Google or generic Maps links
- Dashboard: KPIs (total, average, Google review clicks in the last 30 days, unread; from `business_stats`, total/average fall back to loaded rows), feedback rows show date + time (Europe/Bucharest) and clamp long messages to 4 lines with Show more, customer page language setting, missing-Google-link warning, guarded "Create business" form, Unread/Resolved/All tabs (disjoint: unread + resolved + no-message = all; silent ratings render as compact one-line rows under All; breakdown line and "showing latest 200 of N" note), resolve animation
- Results (collapsed by default, below KPIs): 7d/30d/all-time switcher, "From scan to review" bars (visits → ratings → Google clicks + private messages), 5★→1★ distribution, 14-day visits/ratings trend, rule-based EN/RO insight. Data from RPC `business_stats` (migration 005, SECURITY DEFINER with explicit owner check, `authenticated` only); if the RPC fails the section is hidden (no more migration-004/005 fallback)
- Customer page language (2026-12-17): per-business default (Automatic / EN / RO, migration 007) chosen on the server for `/r/*`, browser language as fallback, EN/RO switch kept; neutral Google invitation + filled Google button with the colour G for every rating
- Link & QR: copy link, copy invite message, QR PNG download, printable card (A5 / A4 / 2× A5 with cut guide; 3 styles; neutral headline presets; QR viewfinder corners outside the quiet zone)
- WhatsApp reply drawer with rating-aware EN/RO templates
- Instant email alert (2026-12-17) for 1–3★ feedback with a message: `/api/notify` + Supabase Database Webhook + Resend (setup in `docs/LAUNCH_CHECKLIST.md` §3b; live and verified end-to-end on production 2026-12-17: Resend domain, Vercel env vars, Supabase webhook, migration 008)
- Logo upload/replace/remove; EN/RO toggle everywhere
- QA hardening (2026-12-17): sign-out, reset-password gate, translated/expired-session errors on every dashboard save, star radiogroup arrow keys, field-border and star-edge contrast tokens (`--field-border`, `--star-edge`), WhatsApp 9-digit RO numbers; migration 006
- Auth: redesigned `/login` (sign in / create account / forgot password, Continue with Google, show/hide password, translated errors), `/auth/callback`, `/reset-password`; "Get started" → `/login?mode=signup`. No magic link
- **Not configured yet: Google Cloud Console, Supabase Google OAuth, custom SMTP, final domain.** Live Google sign-in and reliable emails need these; see `docs/LAUNCH_CHECKLIST.md`
- Light/dark toggle on every page (follows OS until the user picks; print card stays paper-white)
- Public site: landing `/` (hero + illustrative CSS preview, how it works, features, roadmap badged "Coming soon", trust strip, footer) and starter `/privacy` + `/terms`, all EN/RO and public (middleware only guards `/dashboard`). Pages with a `.site` root hide the app's `.top` bar and use full width (CSS `:has`). Brand name is e-Kudos, live on `https://e-kudos.com` (Cloudflare DNS → Vercel, `www` 308 → apex); company placeholders and legal text still to be reviewed

SQL to confirm as run in Supabase (user ticks these; 003–008 confirmed 2026-12-17; 005 verified working on `/dashboard` with the SECURITY DEFINER version):
- [x] `supabase/schema.sql` (latest version, incl. `submit_feedback` with `p_id` and limits)
- [x] `supabase/migrations/003_business_logos.sql` (logo column, `public_business` with `logo_url`, bucket + policies)
- [x] `supabase/migrations/004_funnel_events.sql` (`funnel_events`, `track_event`)
- [x] `supabase/migrations/005_business_stats.sql` (`business_stats(uuid)`, SECURITY DEFINER; verified working)
- [x] Dropped leftover overload `submit_feedback(text, smallint, text, text)` returning `void` (unused; `schema.sql` drops it too)
- [x] `supabase/migrations/006_hardening.sql` (QA hardening; run 2026-12-17. `schema.sql` carries the same definitions)
- [x] `supabase/migrations/007_default_lang.sql` (`businesses.default_lang` + `public_business` returns it; run 2026-12-17. `schema.sql` carries the same definitions)
- [x] `supabase/migrations/008_service_role_read_businesses.sql` (read-only grant for `/api/notify`; fixes `42501 permission denied for table businesses`; run 2026-12-17)

## Workflow
- Plans for Phase 2 (AI replies, email alerts) and Phase 3 (QR tags, CRM, rate limiting, GBP API): `ROADMAP.md`.
- Before every push: `npm run build` must pass (dummy `NEXT_PUBLIC_SUPABASE_*` values are fine). `next build` may rewrite `tsconfig.json`; revert that if it is unintended.
- UI testing in the sandbox: Supabase is not reachable, so test with Playwright against a small local fake Supabase HTTP server; check for hydration errors and horizontal scroll on mobile.
- Commit messages describe the change; push only to the working branch.
- After finishing a major feature slice, update **Current status** above (and the SQL checklist if a migration was added).
