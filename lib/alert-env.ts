// Variabilele de mediu ale alertelor, curățate de ce se lipește din greșeală în Vercel (spații, newline, ghilimele).
// Fără importuri (testat direct). Valorile nu ajung niciodată în loguri sau răspunsuri.
type Env = Record<string, string | undefined>;

// Doar trim: antetul HTTP vine oricum fără spații la capete; ghilimelele ar putea fi chiar în secret
export const webhookSecret = (env: Env): string => (env.NOTIFY_WEBHOOK_SECRET ?? "").trim();

// "" = lipsă sau inutilizabilă (un caracter invalid ar face fetch() să arunce o eroare care conține cheia)
export function resendKey(env: Env): string {
  const k = (env.RESEND_API_KEY ?? "").trim().replace(/^["']|["']$/g, "").trim();
  return /^[\x21-\x7e]+$/.test(k) ? k : "";
}

export const alertFrom = (env: Env, fallback: string): string => (env.RESEND_FROM_EMAIL ?? "").trim() || fallback;

// Eroare de rețea → text fără mesajul original (poate conține antetele cererii, deci și cheia)
export function networkDetail(e: unknown): string {
  if (!(e instanceof Error)) return "network";
  const code = (e.cause as { code?: unknown } | undefined)?.code;
  return `network: ${e.name}${typeof code === "string" && /^[A-Z0-9_]{1,40}$/.test(code) ? ` ${code}` : ""}`;
}
