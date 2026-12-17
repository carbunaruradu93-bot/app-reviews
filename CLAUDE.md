# CLAUDE.md — e-Kudos

**e-Kudos** (package `e-kudos`; repo still `app-reviews`) is a review-collection app for local businesses: customers scan a QR code, rate their visit and can leave a private message (1–3★ ask what went wrong); every customer, whatever the rating, sees the same invitation and button to leave a Google review. Owners manage everything on a dashboard.

## Stack
- **Next.js 15** (App Router, React 19, TypeScript), no CSS framework: plain CSS in `app/globals.css`.
- **Supabase**: Auth (email + password), Postgres with RLS, Storage (`business-logos` bucket). Client via `@supabase/ssr`.
- **qrcode.react** for QR codes. No other runtime deps (no AI, analytics or ad SDKs).
- **Deploy**: Vercel, env vars `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`; server-only for email alerts: `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `NOTIFY_WEBHOOK_SECRET`, optional `RESEND_FROM_EMAIL`.
- **Resend** (email alerts): plain `fetch` to `https://api.resend.com/emails`, no SDK.
- **Working branch**: `claude/inspiring-maxwell-gg777b` (GitHub default branch; ignore `claude/eloquent-mayer-bmb6gr`, never create new branches).

## Map
| Path | What |
|---|---|
| `app/r/[slug]/` | Public review page. `page.tsx` calls RPC `public_business`, picks the page language on the server (business `default_lang` → `Accept-Language` → EN), wraps the page in its own `<I18nProvider scope="page">` and renders its own top bar (theme + EN/RO; the global `TopBar` is hidden on `/r/*`); `RatingFlow.tsx` = stars, feedback form, Google CTA, thank-you state, funnel tracking, honeypot, cooldown |
| `app/dashboard/` | Owner dashboard (first business of the user). `DashboardClient.tsx` = KPIs, link/QR/invite, feedback list + tabs; `ImpactStats.tsx` = collapsible Results section (funnel bars, star distribution, 14-day trend, rule-based insight); `stats.ts` = its shared types/helpers (server-safe); `LogoEditor.tsx` = logo dialog; `GoogleLinkEditor.tsx` = Google review link (locked view with Saved/Check link pill + Test/Edit, edit form with https validation, soft non-Google/generic-Maps warning, Escape/Cancel, 2-step remove); `WhatsAppReply.tsx` = reply drawer (has `actions` slot for Phase 2 AI); `PageLangSetting.tsx` = customer page language (Automatic / EN / RO → `businesses.default_lang`); `ClampedMessage.tsx` = feedback text clamped to 4 lines + Show more |
| `app/dashboard/print/` | Owner-only printable QR card: A5 / A4 / 2× A5 on landscape A4, styles Classic / Dark header / Minimal B&W, headline presets, link + app-badge toggles; card always paper-white, `@page` set per format (1 page each) |
| `app/page.tsx` + `app/Landing.tsx` | Public landing page (static; auth-dependent CTAs follow `useSignedIn()`) |
| `app/privacy/`, `app/terms/`, `components/LegalPage.tsx` | Public Privacy Policy and Terms of Service (updated 2026-12-18 for the Google Business Profile API / OAuth review): EN/RO texts in `lib/i18n.tsx` → `privacy` / `terms` as `LegalDoc` (sections with stable `id`s; blocks: paragraph, `{ h3 }`, `{ ul }`, `{ quote }`; tokens `{app}` `{domain}` `{email}`; links `[text](https://…|mailto:…|/path)`), table of contents, SSR in English. Privacy has the verbatim Google API Services **Limited Use** disclosure (keep it in English in both languages), controller/processor roles, subprocessors (Vercel, Supabase, Resend, Cloudflare, Google), cookies as actually used; Google Business Profile and AI drafts are described as **planned** until they ship: update both pages before enabling them (and name any AI provider). Terms forbid review gating. A lawyer review is still recommended before commercial launch |
| `components/SiteNav.tsx` | Public site nav, wordmark, footer, `useSignedIn()` (`null` until the session cookie is read; auth-dependent buttons get `.auth-pending` = hidden with space reserved, so no wrong-button flash on the static page). Signed in: nav + hero say Dashboard, footer shows Sign out (`SignOutButton variant="link" redirectTo="/"`) |
| `lib/site-config.ts` | Brand source of truth: `APP_NAME` (`e-Kudos`), `APP_SLUG`, `APP_DESCRIPTION`, `BRAND_LOGO_SRC` (final logo in `public/brand/`), `APP_DOMAIN` = `https://e-kudos.com` (optional `NEXT_PUBLIC_SITE_URL` override), `CONTACT_EMAIL` = `contact@e-kudos.com` (public in footer + legal pages); `COMPANY_LEGAL_NAME` / `COMPANY_LOCATION` are `null` until the legal entity exists (pages and footer then show `APP_NAME`; never invent them); `LEGAL_UPDATED` = date shown on the legal pages. Never hard-code the brand name or domain elsewhere |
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

## Current Status & External Setup (Dec 2026)
Trust this section; don't re-verify done items or re-scan docs. Repo is **public**: never commit secrets, case IDs or pilot-client names.
- **Live**: `https://e-kudos.com` (Cloudflare DNS → Vercel, `www` → apex; legacy `app-reviews-zeta.vercel.app`). Phase 1 is shipped (feature detail: `ROADMAP.md`).
- **Verified on production (don't rebuild)**: password reset flow; 1–3★ email alerts (`/api/notify` + Supabase webhook + Resend, `mail.e-kudos.com`); `/privacy` + `/terms` rewritten 2026-12-18 for Google review (Limited Use disclosure; GBP and AI drafts described as *planned*).
- **SQL**: `schema.sql` + migrations 003–008 all run in Supabase (2026-12-17). Next DB change = migration 009.
- **Google identity**: `contact@e-kudos.com` (account name e-Kudos) owns everything Google-side.
- **Google Cloud project**: name/ID `e-kudos`, number `648376524961`, no organization.
- **GBP access**: `contact@e-kudos.com` is Manager on a verified pilot Business Profile (RO barbershop, verified >60 days).
- **GBP API Basic Access**: requested Dec 2026, under review (~7–10 business days); case ID is in the `contact@e-kudos.com` inbox. **Do not submit a duplicate request.**
- **OAuth consent screen** (Google Auth Platform, project `e-kudos`): External, **Testing** (test users incl. `contact@e-kudos.com`); branding = e-Kudos, `contact@e-kudos.com`, privacy/terms URLs, authorized domain `e-kudos.com`. Web OAuth client created. To verify when implementing: redirect URI matches our callback route; `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` set in Vercel only (placeholders in `.env.example`). Scope `business.manage` **not added yet** (needs API approval).
- **Not confirmed**: Supabase "Continue with Google" provider (separate from the GBP client); in-app Google disconnect (doesn't exist yet).

**Next steps (blocked on Google approval)**
1. Wait for the approval email at `contact@e-kudos.com`.
2. Enable the Business Profile APIs (APIs & Services → Library) in project `e-kudos`.
3. Add scope `https://www.googleapis.com/auth/business.manage` (Google Auth Platform → Data Access).
4. Build the Next.js OAuth 2.0 flow (tokens server-side only), test reading reviews and posting owner-approved replies on the pilot profile; update `/privacy` + `/terms` from "planned" to live before enabling.
5. Before OAuth "In production": Google OAuth verification (+ Search Console domain verification if asked) and real legal entity (name, CUI, address) in `lib/site-config.ts` and the legal pages before billing.

**Guardrails**: no review gating (same neutral Google invitation for every rating; never block, filter or discourage 1–3★ customers); AI replies are drafts only, never posted without explicit owner approval; keep updates to this file concise and in place.

## Workflow
- Read `ROADMAP.md` only for planning/roadmap tasks (shipped Phase 1 detail, Phase 2 AI replies, Phase 3 QR tags, CRM, rate limiting, GBP API). Launch/setup steps: `docs/LAUNCH_CHECKLIST.md`.
- Before every push: `npm run build` must pass (dummy `NEXT_PUBLIC_SUPABASE_*` values are fine). `next build` may rewrite `tsconfig.json`; revert that if it is unintended.
- UI testing in the sandbox: Supabase is not reachable, so test with Playwright against a small local fake Supabase HTTP server; check for hydration errors and horizontal scroll on mobile.
- Commit messages describe the change; push only to the working branch.
- After finishing a major feature slice, update **Current Status & External Setup** in place (and `ROADMAP.md` if a feature shipped).
