# e-Kudos (local)
1. `cp .env.example .env.local` și completează cheile din Supabase (Settings > API).
2. În Supabase > SQL Editor: `supabase/schema.sql`, apoi `supabase/migrations/003`–`011` în ordine, apoi deploy-ul aplicației, abia apoi `012` (blochează `track_event` pentru browser; pagina publică trimite evenimentele prin `/api/track`). Proiect existent: doar migrările care lipsesc, în aceeași ordine (vezi `docs/LAUNCH_CHECKLIST.md`).
3. `npm install && npm run dev`
4. În Supabase > Authentication, poți dezactiva "Confirm email" pentru teste. Linkurile din emailuri (șabloanele Supabase) duc la `/auth/confirm?token_hash=…&type=…`; tokenul e verificat abia la clic (POST `/auth/verify`).
5. Intră pe /login, creează cont, creează afacerea (una pe cont în pilot: `unique(owner_id)` din migrarea 011), adaugă linkul Google, deschide /r/<slug>.
Testare fără login: pune `DEV_EMAIL` și `DEV_PASSWORD` în `.env.local` (vezi `.env.example`), repornește `npm run dev` și deschide /dashboard: intri direct. Merge doar în dev.

Verificări: `npm test`, `npm run test:e2e` (în Chrome, cu un Supabase fals local; înainte de build), `npm run lint`, `npm run build`.

Deploy: importă repo-ul în Vercel și adaugă variabilele din `.env.example`: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`; doar pe server `SUPABASE_SERVICE_ROLE_KEY` (necesară pentru `/api/feedback`, `/api/track`, `/api/notify`), `RESEND_API_KEY`, `NOTIFY_WEBHOOK_SECRET`; opțional `RESEND_FROM_EMAIL`, `ALERT_GLOBAL_DAILY_CAP`, `TRACK_TICKET_SECRET`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`, `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED`.
