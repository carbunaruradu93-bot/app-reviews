import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  CALLBACK_PATH, STATE_COOKIE, exchangeCodeForTokens, expiresAtIso, fetchGoogleUserEmail, hasBusinessScope,
  openOAuthState, pickRefreshToken, readOAuthEnv, revokeGoogleToken, safeAppUrl, statesMatch, type OAuthEnv,
} from "@/lib/google-oauth";
import { dashboardPath, type GoogleReason, type GoogleStatus } from "@/lib/google-status";
import { noStore, ownerBusiness, recoveryPending, serverCrypto, tokenAad } from "@/lib/google-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/google/callback: revenirea de la Google. Verifică cookie-ul de stare (criptat, 10 min),
// `state` (timp constant), sesiunea și proprietarul afacerii, apoi schimbă codul (PKCE) pe tokenuri,
// le criptează (AES-256-GCM, legate de ID-ul afacerii) și le salvează cu service_role.
// Cookie-ul de stare se șterge la orice rezultat. În loguri: doar coduri fixe, niciodată tokenuri sau codul.
export async function GET(req: NextRequest) {
  const clearState = (r: NextResponse) => {
    r.cookies.set(STATE_COOKIE, "", { httpOnly: true, sameSite: "lax", path: CALLBACK_PATH, maxAge: 0, secure: req.nextUrl.protocol === "https:" });
    return noStore(r);
  };

  let env: OAuthEnv;
  try { env = readOAuthEnv(); } catch (e) {
    console.error("google_callback", (e as Error).message);
    return clearState(NextResponse.redirect(new URL(dashboardPath("error", "config"), req.url), 302));
  }
  const go = (status: GoogleStatus, reason?: GoogleReason) =>
    clearState(NextResponse.redirect(safeAppUrl(env.redirectUri, dashboardPath(status, reason)), 302));
  const fail = (reason: GoogleReason) => {
    console.error("google_callback", reason);
    return go("error", reason);
  };

  const q = req.nextUrl.searchParams;
  const gErr = q.get("error");
  if (gErr) return gErr === "access_denied" ? go("cancelled") : fail("google_error");

  const code = q.get("code");
  const state = q.get("state");
  if (!code || code.length > 2048 || !state || state.length > 256) return fail("state_invalid");

  let crypto: ReturnType<typeof serverCrypto>;
  try { crypto = serverCrypto(); } catch (e) {
    console.error("google_callback", (e as Error).message);
    return go("error", "config");
  }

  const saved = openOAuthState(req.cookies.get(STATE_COOKIE)?.value, crypto.decrypt);
  if (!saved || !statesMatch(state, saved.state)) return fail("state_invalid");

  const sb = await supabaseServer();
  const [{ data: { user } }, resetting] = await Promise.all([
    sb.auth.getUser().catch(() => ({ data: { user: null } })), recoveryPending(req, sb),
  ]);
  if (!user) return clearState(NextResponse.redirect(safeAppUrl(env.redirectUri, "/login?next=/dashboard"), 302));
  if (resetting) return clearState(NextResponse.redirect(safeAppUrl(env.redirectUri, "/reset-password"), 302));
  if (user.id !== saved.userId) return fail("session_mismatch");

  const biz = await ownerBusiness(sb, user.id, saved.businessId);
  if (biz.error) return fail("load_failed");
  if (biz.id !== saved.businessId) return fail("no_business");

  const ex = await exchangeCodeForTokens({ code, codeVerifier: saved.codeVerifier, env });
  if (!ex.ok) { console.error("google_callback", ex.error); return go("error", "token_exchange_failed"); }
  const t = ex.tokens;
  if (!hasBusinessScope(t.scope)) {
    // Doar numele permisiunilor acordate (publice, fără tokenuri), ca să se vadă ce a bifat utilizatorul
    console.error("google_callback", "granted_scopes", t.scope.split(/\s+/).map((x) => x.replace(/^https:\/\/www\.googleapis\.com\/auth\//, "")).join(",") || "none");
    await revokeGoogleToken(t.refreshToken ?? t.accessToken); // nu păstrăm un acces parțial, inutil
    return fail("scope_missing");
  }

  let admin: ReturnType<typeof supabaseAdmin>;
  try { admin = supabaseAdmin(); } catch { return fail("config"); }

  const { data: existing, error: readErr } = await admin.from("google_tokens")
    .select("refresh_token_enc").eq("business_id", biz.id).maybeSingle();
  if (readErr) { console.error("google_callback", "token_row_read", readErr.code); return go("error", "save_failed"); }

  const aad = tokenAad(biz.id);
  const refreshEnc = pickRefreshToken(t.refreshToken ? crypto.encrypt(t.refreshToken, aad) : null, existing?.refresh_token_enc as string | null);
  if (!refreshEnc) {
    await revokeGoogleToken(t.accessToken);
    return fail("missing_refresh_token");
  }

  const email = await fetchGoogleUserEmail(t.accessToken);
  const row: Record<string, string> = {
    business_id: biz.id,
    access_token_enc: crypto.encrypt(t.accessToken, aad),
    refresh_token_enc: refreshEnc,
    expires_at: expiresAtIso(t.expiresIn),
    scope: t.scope,
    updated_at: new Date().toISOString(),
  };
  if (email) row.google_email = email; // emailul nu s-a putut citi: îl păstrăm pe cel salvat
  const { error: saveErr } = await admin.from("google_tokens").upsert(row, { onConflict: "business_id" });
  if (saveErr) {
    console.error("google_callback", "token_row_save", saveErr.code);
    if (t.refreshToken) await revokeGoogleToken(t.refreshToken); // un token nou nesalvat nu rămâne activ la Google
    return go("error", "save_failed");
  }
  return go("connected");
}
