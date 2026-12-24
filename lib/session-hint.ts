// Site-ul public nu încarcă supabase-js pentru vizitatori: întâi ne uităm dacă există cookie-ul de sesiune pus de
// @supabase/ssr („sb-<proiect>-auth-token”, eventual împărțit în bucăți „.0”, „.1”). E doar un indiciu pentru
// textul butoanelor (Autentificare / Panou), nu o verificare: accesul la panou se verifică pe server (middleware + RLS).
export const hasSessionCookie = (cookies = document.cookie) => /(?:^|;\s*)sb-[^=;]+-auth-token(?:\.\d+)?=/.test(cookies);
