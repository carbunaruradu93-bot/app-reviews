# Roadmap

## Phase 1 — Prototype slice (done, no external keys)
- Mini-funnel: scans (once per tab session) → ratings → Google clicks, shown on `/dashboard`
- Printable QR card (`/dashboard/print`, A5 / A4, Save as PDF)
- Copy invite message (EN/RO) and WhatsApp reply drawer with editable templates
- Baseline anti-spam: honeypot field + 45 s client-side cooldown per link

## Phase 2 — External keys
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
- IP-based server-side rate limiting for `submit_feedback` / `track_event` (the Phase 1 cooldown is client-side only; can be pulled forward into Phase 2)
- Custom `.com` domain setup
- Google Business Profile API: read public reviews and publish approved replies

## Future (optional)
- White-label / custom accent presets, only if real businesses ask for it
- Subscription billing
