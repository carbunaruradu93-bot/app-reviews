# Recenzii – MVP pas 1
1. `cp .env.example .env.local` și completează cheile din Supabase (Settings > API).
2. În Supabase > SQL Editor, rulează `supabase/schema.sql`, apoi fișierele din `supabase/migrations/` în ordine (003 logouri, 004 funnel).
3. `npm install && npm run dev`
4. În Supabase > Authentication, poți dezactiva "Confirm email" pentru teste.
5. Intră pe /login, creează cont, creează afacerea, adaugă linkul Google, deschide /r/<slug>.
Testare fără login: pune `DEV_EMAIL` și `DEV_PASSWORD` în `.env.local` (vezi `.env.example`), repornește `npm run dev` și deschide /dashboard: intri direct. Merge doar în dev.

Deploy: importă repo-ul în Vercel și adaugă aceleași două variabile de mediu.
