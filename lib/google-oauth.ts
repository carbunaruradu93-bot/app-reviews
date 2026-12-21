import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

// Google OAuth 2.0 (Authorization Code + PKCE S256) pentru Google Business Profile.
// Doar pe server. Fără importuri din alte fișiere lib/ (testele îl încarcă direct cu Node):
// criptarea cookie-ului de stare primește funcțiile din lib/token-crypto.ts ca parametri.
// Nimic de aici nu scrie în loguri tokenuri, coduri, verificatorul PKCE sau răspunsuri brute de la Google.

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/business.manage",
  "https://www.googleapis.com/auth/userinfo.email",
] as const;
export const BUSINESS_SCOPE = GOOGLE_SCOPES[0];

export const CALLBACK_PATH = "/api/google/callback";
export const STATE_COOKIE = "ek_goauth";
export const STATE_TTL_S = 600; // 10 minute
export const STATE_AAD = "google-oauth-state";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const TIMEOUT_MS = 10_000;

export type OAuthEnv = { clientId: string; clientSecret: string; redirectUri: string };
type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

// --- Configurare --------------------------------------------------------------------------------
// Doar variabile de server (fără NEXT_PUBLIC_) și fără să ghicim adresa din antetul Host:
// redirect URI-ul e fix, exact cel înregistrat în Google Auth Platform.
export function readOAuthEnv(env: Env = process.env): OAuthEnv {
  const clientId = (env.GOOGLE_OAUTH_CLIENT_ID ?? "").trim();
  const clientSecret = (env.GOOGLE_OAUTH_CLIENT_SECRET ?? "").trim();
  const redirectUri = (env.GOOGLE_OAUTH_REDIRECT_URI ?? "").trim();
  if (!clientId || !clientSecret || !redirectUri) throw new Error("google_oauth_env_missing");
  if (!isValidRedirectUri(redirectUri)) throw new Error("google_oauth_redirect_invalid");
  return { clientId, clientSecret, redirectUri };
}

export const isOAuthConfigured = (env: Env = process.env) => {
  try { readOAuthEnv(env); return true; } catch { return false; }
};

// https (sau http doar pe localhost), fără utilizator/parolă, query sau fragment, calea exactă a callback-ului
export function isValidRedirectUri(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(u.protocol === "http:" && local)) return false;
  if (u.username || u.password || u.search || u.hash) return false;
  return u.pathname === CALLBACK_PATH;
}

export const appOrigin = (redirectUri: string) => new URL(redirectUri).origin;

// Redirect URI-ul trebuie să fie pe aceeași gazdă ca cererea: altfel Google întoarce utilizatorul pe alt
// site (ex. producția în loc de preview), unde cookie-ul de stare nu există. Comparăm doar gazda.
export function redirectHostMatches(redirectUri: string, requestHost: string | null | undefined): boolean {
  if (!requestHost) return false;
  try { return new URL(redirectUri).host.toLowerCase() === requestHost.trim().toLowerCase(); } catch { return false; }
}

// URL absolut pe aceeași origine ca redirect URI-ul. Doar căi interne: altfel /dashboard.
export function safeAppUrl(redirectUri: string, path: string): URL {
  const origin = appOrigin(redirectUri);
  const p = typeof path === "string" && path.startsWith("/") && !path.startsWith("//") && !path.includes("\\") ? path : "/dashboard";
  const u = new URL(p, origin);
  return u.origin === origin ? u : new URL("/dashboard", origin);
}

// --- PKCE și stare -------------------------------------------------------------------------------
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const pkceChallenge = (verifier: string) => createHash("sha256").update(verifier, "ascii").digest("base64url");

export type OAuthState = { state: string; codeVerifier: string; userId: string; businessId: string; exp: number };

type Encrypt = (plaintext: string, aad: string) => string;
type Decrypt = (payload: string, aad: string) => string;

export function newOAuthState(userId: string, businessId: string, now = Date.now()): OAuthState {
  return { state: randomToken(), codeVerifier: randomToken(), userId, businessId, exp: now + STATE_TTL_S * 1000 };
}

// Cookie-ul e criptat autentificat (AES-GCM): conținutul nu se poate citi și nici modifica.
export const sealOAuthState = (s: OAuthState, encrypt: Encrypt) => encrypt(JSON.stringify(s), STATE_AAD);

export function openOAuthState(raw: string | undefined | null, decrypt: Decrypt, now = Date.now()): OAuthState | null {
  if (!raw || raw.length > 2048) return null;
  let v: unknown;
  try { v = JSON.parse(decrypt(raw, STATE_AAD)); } catch { return null; }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const str = (x: unknown) => typeof x === "string" && x.length > 0 && x.length <= 256;
  if (!str(o.state) || !str(o.codeVerifier) || !str(o.userId) || !str(o.businessId)) return null;
  if (typeof o.exp !== "number" || !Number.isFinite(o.exp)) return null;
  if (o.exp <= now || o.exp > now + STATE_TTL_S * 1000) return null;
  return { state: o.state as string, codeVerifier: o.codeVerifier as string, userId: o.userId as string, businessId: o.businessId as string, exp: o.exp };
}

// Comparație în timp constant (lungimi diferite = diferite, fără să comparăm octeții)
export function statesMatch(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}

// --- Cereri spre Google ----------------------------------------------------------------------------
export function buildGoogleAuthUrl(p: { clientId: string; redirectUri: string; state: string; codeChallenge: string }): string {
  const u = new URL(AUTH_URL);
  u.search = new URLSearchParams({
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    code_challenge: p.codeChallenge,
    code_challenge_method: "S256",
    state: p.state,
  }).toString();
  return u.toString();
}

export type GoogleTokens = { accessToken: string; refreshToken: string | null; expiresIn: number; scope: string };
export type ExchangeResult =
  | { ok: true; tokens: GoogleTokens }
  | { ok: false; error: "token_exchange_failed" | "token_timeout" | "token_invalid_response" };

// Schimbă codul pe tokenuri. Erorile devin coduri fixe: răspunsul Google nu se întoarce și nu se scrie în loguri.
export async function exchangeCodeForTokens(p: {
  code: string; codeVerifier: string; env: OAuthEnv; fetchImpl?: Fetch; timeoutMs?: number;
}): Promise<ExchangeResult> {
  const f = p.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: p.code,
        code_verifier: p.codeVerifier,
        client_id: p.env.clientId,
        client_secret: p.env.clientSecret,
        redirect_uri: p.env.redirectUri,
      }).toString(),
      signal: AbortSignal.timeout(p.timeoutMs ?? TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    return { ok: false, error: (e as Error)?.name === "TimeoutError" ? "token_timeout" : "token_exchange_failed" };
  }
  if (!res.ok) return { ok: false, error: "token_exchange_failed" };
  let j: Record<string, unknown>;
  try { j = (await res.json()) as Record<string, unknown>; } catch { return { ok: false, error: "token_invalid_response" }; }
  const at = j?.access_token;
  if (typeof at !== "string" || !at || at.length > 8192) return { ok: false, error: "token_invalid_response" };
  const rt = typeof j.refresh_token === "string" && j.refresh_token && j.refresh_token.length <= 8192 ? j.refresh_token : null;
  const exp = typeof j.expires_in === "number" && j.expires_in > 0 && j.expires_in < 86_400 * 30 ? Math.floor(j.expires_in) : 3600;
  const scope = typeof j.scope === "string" ? j.scope.slice(0, 2000) : "";
  return { ok: true, tokens: { accessToken: at, refreshToken: rt, expiresIn: exp, scope } };
}

// Google are consimțământ granular: utilizatorul poate debifa accesul la Business Profile
export const hasBusinessScope = (scope: string) => scope.split(/\s+/).includes(BUSINESS_SCOPE);

export const expiresAtIso = (expiresIn: number, now = Date.now()) => new Date(now + expiresIn * 1000).toISOString();

// Google omite adesea refresh_token la o reconectare: păstrăm cel salvat (deja criptat), nu-l înlocuim cu null
export const pickRefreshToken = (freshEnc: string | null, storedEnc: string | null | undefined): string | null =>
  freshEnc ?? (storedEnc || null);

// Emailul contului Google (doar afișat proprietarului). La orice eroare: null, conectarea continuă.
export async function fetchGoogleUserEmail(accessToken: string, fetchImpl: Fetch = fetch, timeoutMs = TIMEOUT_MS): Promise<string | null> {
  try {
    const res = await fetchImpl(USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const j = (await res.json()) as Record<string, unknown>;
    const email = j?.email;
    return typeof email === "string" && email.length <= 320 && /^[^\s@]+@[^\s@]+$/.test(email) ? email : null;
  } catch {
    return null;
  }
}

// Revocare la Google, cât se poate: nu aruncă niciodată (token deja revocat / expirat = în regulă)
export async function revokeGoogleToken(token: string, fetchImpl: Fetch = fetch, timeoutMs = TIMEOUT_MS): Promise<boolean> {
  if (!token) return false;
  try {
    const res = await fetchImpl(REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString(),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    return res.ok || res.status === 400; // 400 invalid_token = deja revocat
  } catch {
    return false;
  }
}

// POST de pe aceeași origine ca aplicația (redirect URI-ul configurat), contra CSRF.
// Origin e trimis de browsere la orice POST din fetch; Referer doar ca rezervă. Fără niciunul: refuzat.
export function sameOriginAs(h: Headers, expectedOrigin: string): boolean {
  const o = h.get("origin");
  if (o) return o === expectedOrigin;
  const r = h.get("referer");
  if (!r) return false;
  try { return new URL(r).origin === expectedOrigin; } catch { return false; }
}
