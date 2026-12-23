import type { NextRequest } from "next/server";
import { MUTE_ACTION, MUTE_PAGE, muteKey, verifyMuteToken } from "@/lib/alert-mute";
import { ipKey } from "@/lib/client-ip";
import { isLang } from "@/lib/lang";
import { windowLimiter } from "@/lib/rate-limit";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Oprirea alertelor din emailul de alertă, fără autentificare: tokenul semnat (lib/alert-mute.ts) e singura dovadă.
// Doar POST schimbă ceva. GET (scannere de linkuri ca Outlook Safe Links, sau un client de email fără „one-click”)
// duce la pagina de confirmare. Două feluri de POST, după corp:
//   List-Unsubscribe=One-Click (RFC 8058, trimis de serviciul de email): răspuns simplu, fără redirect;
//   confirm=1 (butonul din pagină): 303 înapoi la pagină, cu rezultatul.
// Fără verificarea Origin: serviciul de email nu trimite una, iar cererea nu folosește cookie-uri.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2 * 1024;
const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" };
// Per instanță, ca la celelalte rute publice. Serviciile de email trimit cereri pentru mulți utilizatori de pe același IP.
const ipLimited = windowLimiter(120, 60_000);
const businessLimited = windowLimiter(10, 60_000);

type Result = "done" | "invalid" | "busy" | "error";
const STATUS: Record<Result, number> = { done: 200, invalid: 403, busy: 429, error: 503 };

// Location relativ: rămâne pe aceeași gazdă (CSP form-action 'self')
const toPage = (params: Record<string, string>) =>
  new Response(null, { status: 303, headers: { ...NO_STORE, Location: `${MUTE_PAGE}?${new URLSearchParams(params)}` } });

const langOf = (req: NextRequest) => {
  const l = new URL(req.url).searchParams.get("lang");
  return isLang(l) ? l : "ro";
};
const tokenOf = (req: NextRequest) => new URL(req.url).searchParams.get("token") ?? "";

export function GET(req: NextRequest) {
  return toPage({ token: tokenOf(req).slice(0, 200), lang: langOf(req) });
}

export async function POST(req: NextRequest) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return new Response("Too large", { status: 413, headers: NO_STORE });
  let form: FormData;
  try { form = await req.formData(); } catch { return new Response("Bad request", { status: 400, headers: NO_STORE }); }
  const oneClick = form.get("List-Unsubscribe") === "One-Click";
  if (!oneClick && form.get("confirm") !== "1") return new Response("Bad request", { status: 400, headers: NO_STORE });

  const result = await mute(req);
  if (oneClick) return new Response(result === "done" ? "Alerts are off" : result, { status: STATUS[result], headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" } });
  // La o eroare temporară păstrăm tokenul, ca butonul să poată fi apăsat din nou
  const retry = result === "busy" || result === "error";
  return toPage({ status: result, lang: langOf(req), ...(retry ? { token: tokenOf(req).slice(0, 200) } : {}) });
}

async function mute(req: NextRequest): Promise<Result> {
  if (ipLimited(ipKey(req.headers))) return "busy";
  const key = muteKey(process.env);
  if (!key) console.error(`${MUTE_ACTION}: NOTIFY_WEBHOOK_SECRET missing or too short; links are refused`);
  const businessId = verifyMuteToken(key, tokenOf(req));
  if (!businessId) return "invalid";
  if (businessLimited(businessId)) return "busy";
  try {
    // Dreptul minim: service_role nu poate modifica tabelul businesses, doar apela mute_alerts (migrarea 021).
    // false = afacerea nu mai există, deci oricum nu mai pleacă alerte.
    const { error } = await supabaseAdmin().rpc("mute_alerts", { p_business_id: businessId });
    if (!error) return "done";
    console.error("alerts: mute_alerts failed", error.code || "unreachable");
  } catch (e) {
    console.error("alerts: mute_alerts threw", e instanceof Error ? e.name : "unknown");
  }
  return "error";
}
