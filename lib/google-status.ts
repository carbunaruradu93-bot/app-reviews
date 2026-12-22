// Rezultatele conectării Google Business Profile, transmise prin /dashboard?google=…&reason=….
// Doar valori din listele de mai jos ajung în pagină (niciodată textul din URL), ca un link
// fabricat să nu poată afișa un mesaj inventat. Fișier fără dependențe: îl folosesc și rutele
// /api/google/*, și panoul (client), și testele.

export const GOOGLE_STATUSES = ["connected", "cancelled", "error"] as const;
export type GoogleStatus = (typeof GOOGLE_STATUSES)[number];

export const GOOGLE_REASONS = [
  "config",                // lipsesc variabilele de mediu / cheia de criptare
  "load_failed",           // afacerea nu s-a putut citi
  "no_business",           // utilizatorul nu are afacere (sau nu e a lui)
  "state_invalid",         // cookie de stare lipsă, expirat sau alt `state`
  "session_mismatch",      // altă sesiune decât cea care a pornit conectarea
  "google_error",          // Google a întors altă eroare decât refuzul utilizatorului
  "token_exchange_failed", // schimbul codului pe tokenuri a eșuat
  "scope_missing",         // utilizatorul n-a bifat accesul la Business Profile
  "missing_refresh_token", // Google n-a dat refresh token și nu avem unul salvat
  "save_failed",           // salvarea în baza de date a eșuat
  "not_invited",           // Beta: contul e-Kudos nu e pe GOOGLE_BETA_ALLOWLIST (lib/google-beta.ts)
] as const;
export type GoogleReason = (typeof GOOGLE_REASONS)[number];

export type GoogleBanner = { status: GoogleStatus; reason: GoogleReason | null };

const isIn = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

export const isGoogleStatus = (v: unknown): v is GoogleStatus => isIn(GOOGLE_STATUSES, v);
export const isGoogleReason = (v: unknown): v is GoogleReason => isIn(GOOGLE_REASONS, v);

// Parametrii din URL → mesaj de afișat (sau nimic). Un motiv necunoscut devine eroare generică.
export function parseGoogleBanner(status: unknown, reason: unknown): GoogleBanner | null {
  const s = Array.isArray(status) ? status[0] : status;
  const r = Array.isArray(reason) ? reason[0] : reason;
  if (!isGoogleStatus(s)) return null;
  return { status: s, reason: s === "error" && isGoogleReason(r) ? r : null };
}

// Calea relativă spre panou cu rezultatul (folosită de rute împreună cu o origine fixă)
export function dashboardPath(status: GoogleStatus, reason?: GoogleReason): string {
  const q = new URLSearchParams({ google: status });
  if (status === "error" && reason) q.set("reason", reason);
  return `/dashboard?${q.toString()}`;
}
