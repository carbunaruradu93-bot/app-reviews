// URL-ul și cheia publică Supabase, verificate o singură dată, cu un mesaj clar dacă lipsesc
// (în loc de o eroare criptică din @supabase/ssr). Referințele process.env.NEXT_PUBLIC_* trebuie să
// rămână scrise literal: Next.js le înlocuiește la build în codul pentru browser.
export function supabasePublicEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const missing = [!url && "NEXT_PUBLIC_SUPABASE_URL", !anonKey && "NEXT_PUBLIC_SUPABASE_ANON_KEY"].filter(Boolean);
  if (missing.length) {
    throw new Error(`Missing environment variable(s): ${missing.join(", ")}. Set them in Vercel (or .env.local) and redeploy.`);
  }
  try {
    new URL(url!);
  } catch {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL is not a valid URL (expected https://<project-ref>.supabase.co).");
  }
  return { url: url!, anonKey: anonKey! };
}
