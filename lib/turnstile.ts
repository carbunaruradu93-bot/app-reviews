import "server-only";
import { APP_DOMAIN } from "@/lib/site-config";
import { checkSiteverify, type SiteverifyResponse } from "@/lib/turnstile-check";
import { signVisitTicket, verifyVisitTicket, visitKey } from "@/lib/visit-ticket";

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

// Biletul de vizită (lib/visit-ticket.ts), cu cheia derivată din secretul Turnstile
export const signVisit = (slug: string, id: string) => signVisitTicket(visitKey(secret()), slug, id);
export const verifyVisit = (slug: string, id: string | null, ticket: unknown) => verifyVisitTicket(visitKey(secret()), slug, id, ticket);
