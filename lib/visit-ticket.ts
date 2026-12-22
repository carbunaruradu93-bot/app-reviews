// „Biletul de vizită” al lui app/api/feedback: după o verificare Turnstile reușită, rândul nou primește
// un token semnat (HMAC), ca atingerile următoare pe stele și mesajul aceleiași vizite să nu mai ceară
// o verificare. Fără importuri „@/” (testat direct).
//
// Format: <exp>.<sig>, sig = HMAC-SHA256(key, "visit/v2|<slug>|<id>|<exp>") în base64url.
// Legat de afacere (slug, lowercase) ȘI de rând: nu trece pentru altă afacere sau alt id. Durează 55 de
// minute (serverul acceptă actualizări doar în prima oră) și nu se prelungește.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const VISIT_TTL_MS = 55 * 60 * 1000;

export const visitKey = (secret: string): Buffer => createHash("sha256").update(`e-kudos/feedback-visit/${secret}`).digest();

const sig = (key: Buffer, slug: string, id: string, exp: number) =>
  createHmac("sha256", key).update(`visit/v2|${slug.toLowerCase()}|${id.toLowerCase()}|${exp}`).digest();

export function signVisitTicket(key: Buffer, slug: string, id: string, now: number = Date.now()): string {
  const exp = now + VISIT_TTL_MS;
  return `${exp}.${sig(key, slug, id, exp).toString("base64url")}`;
}

export function verifyVisitTicket(key: Buffer, slug: string, id: string | null, ticket: unknown, now: number = Date.now()): boolean {
  if (!id || typeof ticket !== "string" || ticket.length > 200) return false;
  const [expRaw, sigRaw] = ticket.split(".");
  const exp = Number(expRaw);
  if (!Number.isSafeInteger(exp) || exp <= now || exp > now + VISIT_TTL_MS || !sigRaw) return false;
  const given = Buffer.from(sigRaw, "base64url");
  const expected = sig(key, slug, id, exp);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
