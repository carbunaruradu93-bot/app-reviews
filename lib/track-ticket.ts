// „Bilet de vizită” pentru app/api/track (SEC-002): /r/<slug> îl pune în HTML-ul randat pe server,
// iar /api/track îl cere pentru google_click. Un clic „Google” falsificat cu curl trebuie deci să
// încarce întâi pagina, iar fiecare bilet e limitat (vezi route.ts). Fără importuri „@/” (testat direct).
//
// Format: <nonce>.<exp>.<sig>, sig = HMAC-SHA256(key, "track/v1|<slug>|<nonce>|<exp>") în base64url.
// Legat de slug (lowercase): nu poate fi folosit pentru altă afacere. Fără date despre vizitator.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const TRACK_TICKET_TTL_MS = 2 * 60 * 60 * 1000; // o vizită lungă (pagina lăsată deschisă) încă se numără
export const TRACK_TICKET_MAX_LEN = 200;
const NONCE = /^[A-Za-z0-9_-]{16,32}$/;

const sig = (key: Buffer, slug: string, nonce: string, exp: number) =>
  createHmac("sha256", key).update(`track/v1|${slug.toLowerCase()}|${nonce}|${exp}`).digest();

export function signTrackTicket(key: Buffer, slug: string, now: number = Date.now(), nonce?: string): string {
  const n = nonce ?? randomBytes(12).toString("base64url");
  const exp = now + TRACK_TICKET_TTL_MS;
  return `${n}.${exp}.${sig(key, slug, n, exp).toString("base64url")}`;
}

// Nonce-ul biletului valid (pentru limita per bilet), sau null
export function verifyTrackTicket(key: Buffer, slug: string, ticket: unknown, now: number = Date.now()): string | null {
  if (typeof ticket !== "string" || !ticket || ticket.length > TRACK_TICKET_MAX_LEN) return null;
  const parts = ticket.split(".");
  if (parts.length !== 3) return null;
  const [nonce, expRaw, sigRaw] = parts;
  if (!NONCE.test(nonce) || !/^\d{1,15}$/.test(expRaw) || !sigRaw) return null;
  const exp = Number(expRaw);
  if (!Number.isSafeInteger(exp) || exp <= now || exp > now + TRACK_TICKET_TTL_MS) return null;
  const given = Buffer.from(sigRaw, "base64url");
  const expected = sig(key, slug, nonce, exp);
  return given.length === expected.length && timingSafeEqual(given, expected) ? nonce : null;
}

// Cheia: TRACK_TICKET_SECRET dacă e setat, altfel derivată (domeniu separat) din SUPABASE_SERVICE_ROLE_KEY,
// care e oricum obligatorie pentru /api/track. Fără niciuna: în producție null (fail-closed: clicurile
// Google nu se mai numără, dar pagina merge); local / preview o cheie fixă de dezvoltare.
const hash = (s: string) => createHash("sha256").update(s).digest();

export function trackTicketKey(env: Record<string, string | undefined>): Buffer | null {
  const own = env.TRACK_TICKET_SECRET?.trim();
  if (own) return hash(`e-kudos/track-ticket/own/${own}`);
  const svc = env.SUPABASE_SERVICE_ROLE_KEY?.trim().replace(/^["']|["']$/g, "");
  if (svc) return hash(`e-kudos/track-ticket/svc/${svc}`);
  if (env.VERCEL_ENV === "production") return null;
  return hash("e-kudos/track-ticket/dev-only");
}
