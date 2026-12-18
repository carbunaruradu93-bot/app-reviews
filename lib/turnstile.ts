import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { APP_DOMAIN } from "@/lib/site-config";
import { checkSiteverify, type SiteverifyResponse } from "@/lib/turnstile-check";

// Cloudflare Turnstile (verificare anti-bot) pentru app/api/feedback.
// Se aplică doar când AMBELE chei sunt setate: cheia publică (inclusă în pagină la build) și secretul
// (doar pe server). Cu una singură, verificarea ar bloca toți clienții, deci o lăsăm oprită și o spunem în log.
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const secret = () => process.env.TURNSTILE_SECRET_KEY?.trim() ?? "";
const siteKey = () => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";

let warned = false;
export function turnstileEnabled(): boolean {
  const on = !!secret() && !!siteKey();
  if (!on && !warned && (secret() || siteKey())) {
    warned = true;
    console.warn("turnstile: only one of NEXT_PUBLIC_TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY is set; bot check is OFF");
  }
  return on;
}

// Tokenul vine din widgetul de pe /r/<slug>; e de unică folosință. La orice eroare: false (nu trece).
export async function verifyTurnstile(token: unknown, ip: string | null): Promise<boolean> {
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret: secret(), response: token });
  if (ip) form.set("remoteip", ip);
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body: form, signal: AbortSignal.timeout(5000) });
    const data = (await res.json()) as SiteverifyResponse;
    // success + action „feedback” + hostname permis (vezi lib/turnstile-check.ts)
    const check = checkSiteverify(data, APP_DOMAIN, process.env);
    if (!check.ok) {
      // Doar coduri și hostname-ul paginii, fără token sau IP
      console.warn("turnstile:", check.reason, check.reason === "rejected" ? data["error-codes"] : data.hostname ?? data.action);
      return false;
    }
    return true;
  } catch (e) {
    console.error("turnstile: verify request failed", e);
    return false;
  }
}

// „Bilet de vizită”: după o verificare reușită, rândul nou de feedback primește un token semnat
// (HMAC, cheie derivată din secret), ca atingerile următoare pe stele și mesajul aceleiași vizite
// să nu mai ceară o verificare nouă. Durează 55 de minute de la crearea rândului (serverul acceptă
// actualizări doar în prima oră) și nu se prelungește, deci nu poate crea rânduri noi fără verificare.
export const VISIT_TTL_MS = 55 * 60 * 1000;
const visitKey = () => createHash("sha256").update(`e-kudos/feedback-visit/${secret()}`).digest();
const visitSig = (id: string, exp: number) => createHmac("sha256", visitKey()).update(`${id}.${exp}`).digest();

export function signVisit(id: string): string {
  const exp = Date.now() + VISIT_TTL_MS;
  return `${exp}.${visitSig(id, exp).toString("base64url")}`;
}

export function verifyVisit(id: string | null, token: unknown): boolean {
  if (!id || typeof token !== "string" || token.length > 200) return false;
  const [expRaw, sigRaw] = token.split(".");
  const exp = Number(expRaw);
  if (!Number.isSafeInteger(exp) || exp <= Date.now() || exp > Date.now() + VISIT_TTL_MS || !sigRaw) return false;
  const given = Buffer.from(sigRaw, "base64url");
  const expected = visitSig(id, exp);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
