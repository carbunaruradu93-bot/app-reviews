// Cookie-ul `ek_preview`: accesul intern cât timp poarta de dinaintea lansării e activă (lib/prelaunch.ts).
// Îl primește doar cine introduce PIN-ul pe /acces; vizitatorii nu îl au niciodată.
// Valoare: v1.<expiră, secunde>.<HMAC-SHA256, base64url>. Cheia se derivă din PREVIEW_PIN, deci un PIN nou
// invalidează cookie-urile vechi. Web Crypto: aceeași funcție semnează în ruta Node și verifică în middleware (Edge).

export const PREVIEW_COOKIE = "ek_preview";
const KEY_CONTEXT = "e-kudos:ek_preview:v1";
const DAY_MS = 86_400_000;

const enc = new TextEncoder();
const hmacKey = (raw: BufferSource) => crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

async function cookieKey(pin: string): Promise<CryptoKey> {
  return hmacKey(await crypto.subtle.sign("HMAC", await hmacKey(enc.encode(pin)), enc.encode(KEY_CONTEXT)));
}

const toBase64Url = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64Url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

// O zi după lansare: 5 ianuarie 2027 cu data implicită. Urmează LAUNCH_AT, iar cu poarta forțată după acea dată
// rămân 24 h de acum; altfel, după o amânare, PIN-ul corect ar da un cookie deja expirat.
export const previewExpiry = (launchAt: number, now: number): number => Math.floor((Math.max(launchAt, now) + DAY_MS) / 1000);

export async function signPreview(pin: string, expires: number): Promise<string> {
  const body = `v1.${expires}`;
  return `${body}.${toBase64Url(await crypto.subtle.sign("HMAC", await cookieKey(pin), enc.encode(body)))}`;
}

// Fără PIN configurat, lipsă, expirat, alterat sau nesemnat (ex. „true”): fals
export async function verifyPreview(pin: string | null, value: string | undefined, now: number): Promise<boolean> {
  const m = /^(v1\.(\d{1,12}))\.([A-Za-z0-9_-]{43})$/.exec(value ?? "");
  if (!pin || !m || Number(m[2]) * 1000 <= now) return false;
  return crypto.subtle.verify("HMAC", await cookieKey(pin), fromBase64Url(m[3]), enc.encode(m[1]));
}

export const previewCookieOptions = (secure: boolean) => ({ httpOnly: true, secure, sameSite: "lax" as const, path: "/" });
