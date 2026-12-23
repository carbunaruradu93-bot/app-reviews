// Linkul „Oprește alertele” din emailurile de alertă (app/api/notify): merge fără autentificare, deci e semnat (HMAC).
// Poate doar să OPREASCĂ alertele unei afaceri; pornirea se face numai din panou. Fără importuri „@/” (testat direct).
//
// Token: <businessId>.<exp>.<sig>, sig = HMAC-SHA256(key, "alert-mute/v1|<businessId>|<exp>") în base64url.
// Cheia se derivă (domeniu separat) din NOTIFY_WEBHOOK_SECRET, secretul deja dedicat alertelor: fără el nu pleacă nici
// alertele. Lipsă sau prea scurt (ghicibil offline din tokenul primit pe email) = nu semnăm și nu acceptăm nimic.
// Schimbarea secretului invalidează linkurile din emailurile vechi; panoul rămâne mereu disponibil.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const DAY_MS = 24 * 60 * 60 * 1000;
export const MUTE_TTL_DAYS = 90;
export const MUTE_MIN_SECRET = 16;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function muteKey(env: Record<string, string | undefined>): Buffer | null {
  const s = (env.NOTIFY_WEBHOOK_SECRET ?? "").trim();
  return s.length >= MUTE_MIN_SECRET ? createHash("sha256").update(`e-kudos/alert-mute/${s}`).digest() : null;
}

const sig = (key: Buffer, id: string, exp: number) => createHmac("sha256", key).update(`alert-mute/v1|${id}|${exp}`).digest();

// Expirarea e rotunjită la zi: aceeași alertă retrimisă în aceeași zi are același conținut, cum cere Idempotency-Key la Resend
export function signMuteToken(key: Buffer, businessId: string, now: number = Date.now()): string {
  const id = businessId.toLowerCase();
  const exp = (Math.ceil(now / DAY_MS) + MUTE_TTL_DAYS) * DAY_MS;
  return `${id}.${exp}.${sig(key, id, exp).toString("base64url")}`;
}

// Id-ul afacerii pentru un token valid, altfel null
export function verifyMuteToken(key: Buffer | null, token: unknown, now: number = Date.now()): string | null {
  if (!key || typeof token !== "string" || token.length > 200) return null;
  const [id, expRaw, sigRaw, ...rest] = token.split(".");
  if (rest.length || !UUID.test(id) || !/^\d{1,15}$/.test(expRaw ?? "") || !sigRaw) return null;
  const exp = Number(expRaw);
  if (exp <= now || exp > now + (MUTE_TTL_DAYS + 1) * DAY_MS) return null;
  const given = Buffer.from(sigRaw, "base64url");
  const expected = sig(key, id, exp);
  return given.length === expected.length && timingSafeEqual(given, expected) ? id : null;
}

export const MUTE_PAGE = "/alerts/unsubscribe";       // GET: doar pagina de confirmare
export const MUTE_ACTION = "/api/alerts/unsubscribe"; // POST: oprește alertele (butonul din pagină și RFC 8058)

export function muteLinks(origin: string, token: string, lang: "en" | "ro") {
  const q = `?token=${token}&lang=${lang}`;
  return {
    page: `${origin}${MUTE_PAGE}${q}`,
    // Clientul de email trimite singur POST la adresa din List-Unsubscribe (RFC 8058, „one-click”)
    headers: { "List-Unsubscribe": `<${origin}${MUTE_ACTION}${q}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}
