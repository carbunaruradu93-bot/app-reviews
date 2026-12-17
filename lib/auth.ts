// Ajutoare de autentificare folosite și pe server (callback) și în browser (/login, /reset-password).

export const DEFAULT_NEXT = "/dashboard";
export const PASSWORD_MIN = 8;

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
  | "invalidCredentials" | "emailNotConfirmed" | "userExists" | "weakPassword" | "rateLimit"
  | "oauthCancelled" | "oauthUnavailable" | "linkExpired" | "network" | "generic" | "callback";

type AnyErr = { code?: string; status?: number; message?: string; name?: string } | null | undefined;

export function authErrorKey(e: AnyErr): AuthErrorKey {
  if (!e) return "generic";
  const code = (e.code ?? "").toLowerCase();
  const msg = (e.message ?? "").toLowerCase();
  if (code === "invalid_credentials" || msg.includes("invalid login credentials")) return "invalidCredentials";
  if (code === "email_not_confirmed" || msg.includes("email not confirmed")) return "emailNotConfirmed";
  if (code === "user_already_exists" || code === "email_exists" || msg.includes("already registered")) return "userExists";
  if (code === "weak_password" || msg.includes("password should")) return "weakPassword";
  if (code.startsWith("over_") || e.status === 429 || msg.includes("rate limit") || msg.includes("too many")) return "rateLimit";
  if (code === "otp_expired" || code === "flow_state_expired" || code === "flow_state_not_found" || msg.includes("expired")) return "linkExpired";
  if (code === "provider_disabled" || msg.includes("provider is not enabled") || msg.includes("unsupported provider")) return "oauthUnavailable";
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
