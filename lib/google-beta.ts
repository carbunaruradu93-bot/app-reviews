// Google Business Profile în Beta (audit COMP-001): cine poate porni conectarea Google.
// Fără importuri (testat direct). Aplicația OAuth e în modul Testing: doar utilizatorii de test
// adăugați în Google Cloud se pot conecta (ceilalți văd „Access blocked”), deci butonul „Conectează
// Google” apare doar pentru conturile e-Kudos invitate.
//
// GOOGLE_BETA_ALLOWLIST (doar pe server, în Vercel): adresele de email ale CONTURILOR e-Kudos
// (emailul de login în e-Kudos, nu neapărat contul Google), separate prin virgulă; fără diferență
// între litere mari și mici. Ține-o la fel cu lista „Test users” din Google Auth Platform.
//   - setată: doar acele conturi văd și pot folosi „Conectează Google”;
//   - "*": toată lumea (după verificarea OAuth la Google);
//   - nesetată: deschis pe Preview / local, ÎNCHIS în producție (VERCEL_ENV=production),
//     ca un client nou să nu ajungă la ecranul „Access blocked” al Google.
// O conexiune deja existentă rămâne vizibilă și se poate deconecta oricând, chiar dacă emailul nu e pe listă.

export function googleBetaAllowed(email: string | null | undefined, env: Record<string, string | undefined>): boolean {
  const raw = (env.GOOGLE_BETA_ALLOWLIST ?? "").trim();
  if (!raw) return env.VERCEL_ENV !== "production";
  const list = raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (list.includes("*")) return true;
  const e = (email ?? "").trim().toLowerCase();
  return !!e && list.includes(e);
}
