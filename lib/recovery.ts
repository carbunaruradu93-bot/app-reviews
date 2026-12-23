// Sesiunea creată de un link de resetare a parolei e „doar pentru resetare”: până la schimbarea parolei
// nu deschide panoul. Fără importuri „@/”: folosit în middleware (Edge), pe server și în teste.
//
// Cum o recunoaștem:
// 1. cookie-ul httpOnly `ek_recovery` = "v1.<session_id>.<emis la, secunde>", pus de /auth/callback și
//    /auth/confirm după un link de resetare real; e legat de ID-ul sesiunii Supabase (claim-ul
//    `session_id` din JWT-ul verificat), deci nu se aplică unei sesiuni create altfel, mai târziu;
// 2. claim-ul `amr` al sesiunii, dacă Supabase pune metoda "recovery" (fluxul PKCE): atunci și fără
//    cookie (șters sau expirat) sesiunea rămâne una de resetare și e închisă, nu primește acces.
// Cookie-ul trăiește mult (RECOVERY_COOKIE_MAX_AGE_S); fereastra de 15 minute e data din valoare.

export const RECOVERY_COOKIE = "ek_recovery";
export const RECOVERY_WINDOW_S = 15 * 60;
// Mai mult decât fereastra, ca o sesiune de resetare nefolosită să fie închisă la următoarea vizită,
// nu „uitată” odată cu cookie-ul
export const RECOVERY_COOKIE_MAX_AGE_S = 30 * 24 * 60 * 60;

export type RecoveryClaims = { sub?: string; session_id?: string; amr?: unknown } | null | undefined;
// none = sesiune obișnuită sau niciuna; active = resetare în curs (doar /reset-password);
// expired = sesiune de resetare prea veche sau fără cookie: o închidem (signOut) și cerem un link nou
export type RecoveryState = "none" | "active" | "expired";

export const makeMarker = (sessionId: string, nowS: number) => `v1.${sessionId}.${Math.floor(nowS)}`;

export function parseMarker(raw: string | null | undefined): { sessionId: string; issuedAt: number } | null {
  if (!raw) return null;
  const m = /^v1\.([0-9a-f-]{36})\.(\d{1,12})$/i.exec(raw);
  return m ? { sessionId: m[1].toLowerCase(), issuedAt: Number(m[2]) } : null;
}

export function amrHasRecovery(amr: unknown): boolean {
  if (!Array.isArray(amr)) return false;
  return amr.some((e) => (typeof e === "string" ? e : (e as { method?: unknown } | null)?.method) === "recovery");
}

// Matricea de decizie. `marker` = valoarea cookie-ului; `claims` = din JWT-ul verificat (getClaims)
export function recoveryState(claims: RecoveryClaims, marker: string | null | undefined, nowS: number): RecoveryState {
  if (!claims?.sub) return "none";
  const amr = amrHasRecovery(claims.amr);
  const sid = typeof claims.session_id === "string" ? claims.session_id.toLowerCase() : "";
  const m = parseMarker(marker);
  if (m && sid && m.sessionId === sid) {
    const age = nowS - m.issuedAt;
    return age >= -60 && age <= RECOVERY_WINDOW_S ? "active" : "expired";
  }
  // Cookie de formă veche (doar ID-ul utilizatorului, înainte de această versiune): nu știm vârsta
  if (marker && !m && marker === claims.sub) return "expired";
  return amr ? "expired" : "none";
}

// Payload-ul unui JWT primit chiar acum de la Supabase (ex. data.session după exchange/verify).
// Nu verifică semnătura: folosit doar pe token-uri emise în aceeași cerere, nu pe cele din cookie.
export function jwtPayload(token: string | null | undefined): Record<string, unknown> | null {
  const part = token?.split(".")[1];
  if (!part) return null;
  try {
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((part.length + 3) % 4);
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

export const sessionIdOf = (accessToken: string | null | undefined): string | null => {
  const sid = jwtPayload(accessToken)?.session_id;
  return typeof sid === "string" && /^[0-9a-f-]{36}$/i.test(sid) ? sid : null;
};

// Tipurile de link din email acceptate de /auth/callback și /auth/confirm (orice altceva e respins)
export const OTP_TYPES = ["signup", "invite", "magiclink", "recovery", "email_change", "email"] as const;
export type OtpType = (typeof OTP_TYPES)[number];
export const parseOtpType = (raw: string | null | undefined): OtpType | null =>
  (OTP_TYPES as readonly string[]).includes(raw ?? "") ? (raw as OtpType) : null;
// token_hash din email: hex (Supabase) — acceptăm doar caractere sigure și o lungime rezonabilă
export const tokenHashOk = (raw: string | null | undefined): raw is string =>
  !!raw && /^[A-Za-z0-9_-]{8,128}$/.test(raw);

// Valoarea cookie-ului din antetul Cookie al unei cereri (rutele /api, fără next/headers)
export const markerFrom = (cookieHeader: string | null | undefined): string | null =>
  new RegExp(`(?:^|;\\s*)${RECOVERY_COOKIE}=([^;]*)`).exec(cookieHeader ?? "")?.[1] ?? null;

type ClaimsClient = { auth: { getClaims(): Promise<{ data: { claims: unknown } | null; error: unknown }> } };

// Citește starea pentru cererea curentă: claims verificate de Supabase (JWKS sau getUser)
export async function readRecovery(sb: ClaimsClient, marker: string | null | undefined, nowS = Date.now() / 1000) {
  let claims: RecoveryClaims = null;
  try {
    const { data, error } = await sb.auth.getClaims();
    if (!error) claims = (data?.claims ?? null) as RecoveryClaims;
  } catch { /* fără sesiune validă */ }
  return { claims, state: recoveryState(claims, marker, nowS) };
}

export const markerCookie = (sessionId: string, secure: boolean, nowS = Date.now() / 1000) => ({
  name: RECOVERY_COOKIE,
  value: makeMarker(sessionId, nowS),
  options: { httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: RECOVERY_COOKIE_MAX_AGE_S },
});
