// Ajutoare de autentificare folosite și pe server (callback) și în browser (/login, /reset-password).

export const DEFAULT_NEXT = "/dashboard";
export const PASSWORD_MIN = 8;
// Supabase (bcrypt) folosește doar primii 72 de octeți; peste ei, restul parolei ar fi ignorat
export const PASSWORD_MAX_BYTES = 72;
export const passwordTooLong = (p: string) => new TextEncoder().encode(p).length > PASSWORD_MAX_BYTES;

// Doar căi interne relative: „/ceva”, nu „//domeniu”, nu „https://…”, fără backslash
// sau caractere de control (care unele browsere le transformă în „/”). Altfel: /dashboard.
export function safeNext(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return DEFAULT_NEXT;
  if (!raw.startsWith("/") || raw.startsWith("//")) return DEFAULT_NEXT;
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return DEFAULT_NEXT;
  try {
    const u = new URL(raw, "http://internal.invalid");
    if (u.origin !== "http://internal.invalid") return DEFAULT_NEXT;
    const out = u.pathname + u.search + u.hash;
    // După normalizare („/..//x” devine „//x”) verificăm din nou: „//” ar duce pe alt domeniu
    return out.startsWith("//") || out.includes("\\") ? DEFAULT_NEXT : out;
  } catch {
    return DEFAULT_NEXT;
  }
}

// Erorile ajung la utilizator doar ca o cheie tradusă; textul brut merge în consolă.
export type AuthErrorKey =
  | "invalidCredentials" | "emailNotConfirmed" | "userExists" | "weakPassword" | "samePassword"
  | "emailInvalid" | "signupDisabled" | "rateLimit"
  | "oauthCancelled" | "oauthUnavailable" | "linkExpired" | "network" | "generic" | "callback";

type AnyErr = { code?: string; status?: number; message?: string; name?: string } | null | undefined;

// Codurile Supabase Auth (error.code) au prioritate; textul mesajului e doar plasă de siguranță
// pentru versiuni mai vechi care nu trimit codul.
const CODE_KEYS: Record<string, AuthErrorKey> = {
  invalid_credentials: "invalidCredentials",
  email_not_confirmed: "emailNotConfirmed",
  user_already_exists: "userExists",
  email_exists: "userExists",
  same_password: "samePassword",
  weak_password: "weakPassword",
  email_address_invalid: "emailInvalid",
  email_address_not_authorized: "emailInvalid",
  validation_failed: "emailInvalid",
  signup_disabled: "signupDisabled",
  email_provider_disabled: "signupDisabled",
  otp_expired: "linkExpired",
  flow_state_expired: "linkExpired",
  flow_state_not_found: "linkExpired",
  bad_code_verifier: "linkExpired",
  provider_disabled: "oauthUnavailable",
};

export function authErrorKey(e: AnyErr): AuthErrorKey {
  if (!e) return "generic";
  const code = (e.code ?? "").toLowerCase();
  const msg = (e.message ?? "").toLowerCase();
  if (CODE_KEYS[code]) return CODE_KEYS[code];
  if (code.startsWith("over_") || e.status === 429 || msg.includes("rate limit") || msg.includes("too many")) return "rateLimit";
  if (msg.includes("invalid login credentials")) return "invalidCredentials";
  if (msg.includes("email not confirmed")) return "emailNotConfirmed";
  if (msg.includes("already registered")) return "userExists";
  // „New password should be different from the old password” trebuie verificat înainte de „password should”
  if (msg.includes("should be different")) return "samePassword";
  if (msg.includes("password should")) return "weakPassword";
  if (msg.includes("signups not allowed")) return "signupDisabled";
  if (msg.includes("email address") && msg.includes("invalid")) return "emailInvalid";
  if (msg.includes("provider is not enabled") || msg.includes("unsupported provider")) return "oauthUnavailable";
  if (msg.includes("link is invalid or has expired") || msg.includes("token has expired")) return "linkExpired";
  if (e.name === "AuthRetryableFetchError" || e.status === 0 || msg.includes("failed to fetch") || msg.includes("network")) return "network";
  return "generic";
}

// Codurile pe care /auth/callback le pune în ?error= la întoarcerea pe /login
export const CALLBACK_ERRORS: Record<string, AuthErrorKey> = {
  auth_callback: "callback",
  oauth_cancelled: "oauthCancelled",
  oauth_unavailable: "oauthUnavailable",
  link_expired: "linkExpired",
};

export const emailLooksValid = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

// Fără sesiune validă, RLS nu întoarce eroare la UPDATE: pur și simplu nu modifică niciun rând.
// Cerem rândurile modificate (.select("id")) și tratăm „0 rânduri” ca sesiune expirată.
export const isAuthExpiredError = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "PGRST301" || e.code === "PGRST302" || /jwt|expired/i.test(e.message ?? ""));

// Setat de /auth/callback doar după un link real de resetare (valoare = id-ul utilizatorului, httpOnly,
// 15 minute). /reset-password arată formularul doar cu acest cookie: o sesiune obișnuită (ex. un
// laptop lăsat deschis) nu poate schimba parola fără linkul din email. Șters la deconectare.
export const RECOVERY_COOKIE = "ek_recovery";
export const RECOVERY_MAX_AGE_S = 15 * 60;
