// Atributul `Secure` al cookie-ului de sesiune Supabase: @supabase/ssr nu îl pune singur (implicit doar
// path, SameSite=Lax și durata). Îl pornim după protocolul real al cererii, nu după NODE_ENV: `next start` pe
// http://localhost rămâne utilizabil și în Safari. Vercel setează x-forwarded-proto la fiecare cerere.
// HttpOnly nu se poate: clientul din browser (lib/supabase/client.ts) citește sesiunea. Fără importuri (testat direct).
export const isHttps = (h: { get(name: string): string | null }): boolean =>
  (h.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase() === "https";
