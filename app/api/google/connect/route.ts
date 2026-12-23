import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import {
  CALLBACK_PATH, STATE_COOKIE, STATE_TTL_S, buildGoogleAuthUrl, newOAuthState, pkceChallenge,
  readOAuthEnv, redirectHostMatches, safeAppUrl, sealOAuthState, type OAuthEnv,
} from "@/lib/google-oauth";
import { dashboardPath, type GoogleReason } from "@/lib/google-status";
import { noStore, ownerBusiness, recoveryPending, serverCrypto } from "@/lib/google-server";
import { googleBetaAllowed } from "@/lib/google-beta";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/google/connect: pornește conectarea Google Business Profile pentru afacerea proprietarului.
// Starea (state + verificatorul PKCE + utilizator + afacere + expirare) stă într-un cookie criptat,
// HttpOnly, trimis doar spre /api/google/callback, valabil 10 minute. Nimic nu se scrie în baza de date aici.
export async function GET(req: NextRequest) {
  let env: OAuthEnv;
  try { env = readOAuthEnv(); } catch (e) {
    console.error("google_connect", (e as Error).message);
    // Fără configurare nu avem o origine fixă: rămânem pe aceeași gazdă, cu o cale fixă
    return noStore(NextResponse.redirect(new URL(dashboardPath("error", "config"), req.url), 302));
  }
  const fail = (reason: GoogleReason) => noStore(NextResponse.redirect(safeAppUrl(env.redirectUri, dashboardPath("error", reason)), 302));

  // GOOGLE_OAUTH_REDIRECT_URI pentru alt mediu (ex. valoarea de producție pe un preview): oprim aici,
  // pe gazda curentă, și scriem în log ambele gazde (nu sunt secrete), ca greșeala să se vadă imediat.
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!redirectHostMatches(env.redirectUri, host)) {
    console.error("google_connect", "redirect_host_mismatch", `request=${host ?? "none"}`, `redirect_uri_host=${new URL(env.redirectUri).host}`);
    return noStore(NextResponse.redirect(new URL(dashboardPath("error", "config"), req.url), 302));
  }

  const sb = await supabaseServer();
  const [{ data: { user } }, resetting] = await Promise.all([
    sb.auth.getUser().catch(() => ({ data: { user: null } })), recoveryPending(req, sb),
  ]);
  if (!user) return noStore(NextResponse.redirect(safeAppUrl(env.redirectUri, "/login?next=/dashboard"), 302));
  if (resetting) return noStore(NextResponse.redirect(safeAppUrl(env.redirectUri, "/reset-password"), 302));
  // Beta pe bază de invitație (COMP-001, lib/google-beta.ts): verificat și aici, nu doar ascuns în panou
  if (!googleBetaAllowed(user.email, process.env)) return fail("not_invited");

  const biz = await ownerBusiness(sb, user.id, req.nextUrl.searchParams.get("businessId") ?? undefined);
  if (biz.error) { console.error("google_connect", "business_load_failed"); return fail("load_failed"); }
  if (!biz.id) return fail("no_business");

  let crypto: ReturnType<typeof serverCrypto>;
  try { crypto = serverCrypto(); } catch (e) {
    console.error("google_connect", (e as Error).message);
    return fail("config");
  }

  const st = newOAuthState(user.id, biz.id);
  const res = NextResponse.redirect(buildGoogleAuthUrl({
    clientId: env.clientId, redirectUri: env.redirectUri, state: st.state, codeChallenge: pkceChallenge(st.codeVerifier),
  }), 302);
  res.cookies.set(STATE_COOKIE, sealOAuthState(st, crypto.encrypt), {
    httpOnly: true,
    sameSite: "lax", // revenirea de la Google e o navigare GET de pe alt site: Lax trimite cookie-ul
    path: CALLBACK_PATH,
    secure: process.env.NODE_ENV === "production" || env.redirectUri.startsWith("https:"),
    maxAge: STATE_TTL_S,
  });
  return noStore(res);
}
