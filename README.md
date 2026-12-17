# Recenzii – MVP pas 1
1. `cp .env.example .env.local` și completează cheile din Supabase (Settings > API).
2. În Supabase > SQL Editor, rulează conținutul din `supabase/schema.sql`.
3. `npm install && npm run dev`
4. În Supabase > Authentication, poți dezactiva "Confirm email" pentru teste.
5. Intră pe /login, creează cont, creează afacerea, adaugă linkul Google, deschide /r/<slug>.
Deploy: importă repo-ul în Vercel și adaugă aceleași două variabile de mediu.
