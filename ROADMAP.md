# Roadmap

## Phase 1 — Prototype slice (done, no external keys)
- Mini-funnel: scans (once per tab session) → ratings → Google clicks, shown on `/dashboard`
- Printable QR card (`/dashboard/print`, A5 / A4, Save as PDF)
- Copy invite message (EN/RO) and WhatsApp reply drawer with editable templates
- Baseline anti-spam: honeypot field + 45 s client-side cooldown per link

### Phase 1 — shipped feature detail (moved from CLAUDE.md, Dec 2026)
- Public review flow: SVG stars, equal Google review button for all ratings, "Rating saved ✓" / "Rating updated to n★ ✓" (stars stay editable; one row per visit via `p_id`, kept in `sessionStorage` per slug; taps queued), locked stars + "Change rating" after sending 1–3★ feedback, separate 1–2★ / 3★ / 4–5★ copy, phone privacy hint, busy Send button, localized errors only (codes go to the console), honeypot, 45 s cooldown, thank-you state
- Google review link: locked read-only view by default, explicit edit mode, hard `https://` + Google-host validation (UI and DB, migration 009), soft warning for generic Maps links
- Dashboard: KPIs (total, average, Google review clicks in the last 30 days, unread; from `business_stats`, total/average fall back to loaded rows), feedback rows show date + time (Europe/Bucharest) and clamp long messages to 4 lines with Show more, customer page language setting, missing-Google-link warning, guarded "Create business" form, Unread/Resolved/All tabs (disjoint: unread + resolved + no-message = all; silent ratings render as compact one-line rows under All; breakdown line and "showing latest 200 of N" note), resolve animation
- Results (collapsed by default, below KPIs): 7d/30d/all-time switcher, "From scan to review" bars (visits → ratings → Google clicks + private messages), 5★→1★ distribution, 14-day visits/ratings trend, rule-based EN/RO insight. Data from RPC `business_stats` (migration 005, SECURITY DEFINER with explicit owner check, `authenticated` only); if the RPC fails the section is hidden (no more migration-004/005 fallback)
- Customer page language (2026-12-17): per-business default (Automatic / EN / RO, migration 007) chosen on the server for `/r/*`, browser language as fallback, EN/RO switch kept; neutral Google invitation + filled Google button with the colour G for every rating
- Link & QR: copy link, copy invite message, QR PNG download, printable card (A5 / A4 / 2× A5 with cut guide; 3 styles; neutral headline presets; QR viewfinder corners outside the quiet zone)
- WhatsApp reply drawer with rating-aware EN/RO templates
- Instant email alert (2026-12-17) for 1–3★ feedback with a message: `/api/notify` + Supabase Database Webhook + Resend (setup in `docs/LAUNCH_CHECKLIST.md` §3b; live and verified end-to-end on production 2026-12-17: Resend domain, Vercel env vars, Supabase webhook, migration 008)
- Logo upload/replace/remove; EN/RO toggle everywhere
- QA hardening (2026-12-17): sign-out, reset-password gate, translated/expired-session errors on every dashboard save, star radiogroup arrow keys, field-border and star-edge contrast tokens (`--field-border`, `--star-edge`), WhatsApp 9-digit RO numbers; migration 006
- Auth: redesigned `/login` (sign in / create account / forgot password, Continue with Google, show/hide password, translated errors), `/auth/callback`, `/reset-password`; "Get started" → `/login?mode=signup`. No magic link
- Phase 1 hardening (2026-12-17/18, migrations 009 + 010, all run and verified on production): ratings saved only through `/api/feedback` (server-side validation, per-IP limit, Cloudflare Turnstile, service-role RPC; anon execute revoked), message/phone set once per visit, lower per-business ceiling, alert cap (1 per row, 15/h per business) with Resend retries and `alert_failures`, security headers + CSP, case-insensitive slugs, dashboard Retry screen instead of the create form, owner Delete on feedback, translated error pages and loading skeletons, print card language follows the business, OG image + manifest + `noindex` headers, "Continue with Google" behind a flag, ESLint + unit tests
- Light/dark toggle on every page (follows OS until the user picks; print card stays paper-white)
- Public site: landing `/` (hero + illustrative CSS preview, how it works, features, roadmap badged "Coming soon", trust strip, footer) and starter `/privacy` + `/terms`, all EN/RO and public (middleware only guards `/dashboard`). Pages with a `.site` root hide the app's `.top` bar and use full width (CSS `:has`). Brand name is e-Kudos, live on `https://e-kudos.com` (Cloudflare DNS → Vercel, `www` 308 → apex); Privacy Policy and Terms rewritten 2026-12-18 for Google review (legal entity still to be added; lawyer review recommended)

## Phase 2 — External keys
- **DB backlog**:
  - Done in migration 013 (Phase 2 PR 1, applied 2026-12-21): `ON DELETE CASCADE` FKs from the 4 Google tables to `businesses`, index on `reply_drafts.google_review_row`, `google_tokens` OAuth columns, service_role-only access to `google_tokens`. The 4 tables were created by hand in production; their full columns are still not in a repo migration (014, applied 2026-12-21, adds the `google_reviews` columns used by the sync; `reply_drafts` and `review_requests` are still unused).
  - Cleanup candidates (migration 015+): drop the redundant `businesses_google_url_https` (011 allowlist is stricter), `businesses_logo_url_http` (NOT VALID; `businesses_logo_url_storage` covers it) and `businesses_slug_key` (`lower(slug)` index + lowercase format check cover it); keep `businesses_owner_id_idx` if multi-location is planned; revoke the unused `INSERT` on `feedback` and `DELETE` on `businesses` from `authenticated` (no RLS policy allows them); re-scope the `{public}` policies on `businesses` / `feedback` to `authenticated`; add `feedback_contact_phone` (NOT VALID, then validate) after the F04 test-row cleanup.
- **Google reviews backlog** (after PR 2, verified live 2026-12-21):
  - Performance: publishing / deleting a reply feels slow (Google round trip, then `router.refresh()` reloads the whole dashboard). Update the review in place from the API response instead of a full refresh; consider an optimistic state.
  - Reviews in another language come as `(Translated by Google) … (Original) …`: show only the original text (optionally a toggle for the translation).
- **AI reply generator** in the WhatsApp reply drawer (`WhatsAppReply` already has an `actions` slot for the button)
  - Tone selector: Friendly / Professional / Short
  - Replies automatically in the customer's language
  - Prompt-injection safe: feedback text treated as data only, never as instructions
  - Always editable before sending; nothing is sent automatically
  - Daily generation limit per business
- ~~**Instant email alerts** (Resend or a webhook) for 1–2 star feedback~~ Done (pre-pilot): 1–3★ feedback with a message, via `/api/notify` + Supabase Database Webhook + Resend

## Phase 3 — Commercial / Pro
- Multi-location, staff and table QR tags (`/r/<slug>?src=table-4`), with funnel stats per tag
- Feedback CRM statuses `New` / `Contacted` / `Resolved` + internal notes
- AI monthly trend summary
- ~~IP-based server-side rate limiting for `submit_feedback`~~ Done in Phase 1 hardening (`/api/feedback` + Turnstile); funnel events go through `/api/track` (per-IP limit, same-origin check; `track_event` service_role only after migration 012)
- Custom `.com` domain setup
- Google Business Profile API: read public reviews and publish approved replies

## Future (optional)
- White-label / custom accent presets, only if real businesses ask for it
- Subscription billing
