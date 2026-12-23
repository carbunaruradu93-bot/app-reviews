import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { appOrigin, readOAuthEnv, revokeGoogleToken, sameOriginAs } from "@/lib/google-oauth";
import { dropGoogleData, noStore, ownerBusiness, recoveryPending, RESET_PENDING, serverCrypto, tokenAad } from "@/lib/google-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (body: Record<string, unknown>, status = 200) => noStore(NextResponse.json(body, { status }));

// POST /api/google/disconnect: revocă accesul la Google (cât se poate) și șterge rândul din google_tokens
// împreună cu recenziile Google sincronizate (datele de la Google nu rămân după deconectare).
// Doar de pe aceeași origine (Origin / Referer = originea redirect URI-ului), doar proprietarul afacerii.
// Dacă alt rând are același google_email, accesul la Google rămâne (altfel s-ar opri și conexiunea aceea).
// Rândul se șterge și dacă revocarea la Google nu reușește (contul poate scoate accesul și din setările Google).
export async function POST(req: NextRequest) {
  let origin: string;
  try { origin = appOrigin(readOAuthEnv().redirectUri); } catch (e) {
    console.error("google_disconnect", (e as Error).message);
    return json({ ok: false, error: "config" }, 503);
  }
  if (!sameOriginAs(req.headers, origin)) return json({ ok: false, error: "forbidden" }, 403);

  const sb = await supabaseServer();
  const [{ data: { user } }, resetting] = await Promise.all([
    sb.auth.getUser().catch(() => ({ data: { user: null } })), recoveryPending(req, sb),
  ]);
  if (!user) return json({ ok: false, error: "unauthenticated" }, 401);
  if (resetting) return json(RESET_PENDING, 403);

  const biz = await ownerBusiness(sb, user.id);
  if (biz.error) return json({ ok: false, error: "load_failed" }, 500);
  if (!biz.id) return json({ ok: false, error: "no_business" }, 404);

  let admin: ReturnType<typeof supabaseAdmin>;
  try { admin = supabaseAdmin(); } catch { return json({ ok: false, error: "config" }, 503); }

  const { data: row, error: readErr } = await admin.from("google_tokens")
    .select("refresh_token_enc, access_token_enc, google_email").eq("business_id", biz.id).maybeSingle();
  if (readErr) { console.error("google_disconnect", "token_row_read", readErr.code); return json({ ok: false, error: "failed" }, 500); }

  // Revocarea la Google închide accesul e-Kudos pentru TOT contul Google. Dacă altă afacere e conectată cu
  // același cont, nu revocăm: ștergem doar rândul și recenziile acestei afaceri.
  let shared = false;
  if (row?.google_email) {
    const { data: others, error: sharedErr } = await admin.from("google_tokens").select("business_id")
      .eq("google_email", row.google_email).neq("business_id", biz.id).limit(1);
    if (sharedErr) { console.error("google_disconnect", "shared_read", sharedErr.code); return json({ ok: false, error: "failed" }, 500); }
    shared = !!others?.length;
  }

  if (row && !shared) {
    // Revocarea refresh token-ului închide și tokenurile de acces emise din el
    const aad = tokenAad(biz.id);
    let token = "";
    try {
      const c = serverCrypto();
      for (const enc of [row.refresh_token_enc, row.access_token_enc] as (string | null)[]) {
        if (!enc) continue;
        try { token = c.decrypt(enc, aad); break; } catch { /* următorul */ }
      }
    } catch (e) { console.error("google_disconnect", (e as Error).message); }
    const revoked = token ? await revokeGoogleToken(token) : false;
    if (!revoked) console.error("google_disconnect", "revoke_not_confirmed");
  }
  // Conexiunea și tot ce am preluat de la Google (recenziile sincronizate)
  if ((await dropGoogleData({ admin, businessId: biz.id })) !== "ok") return json({ ok: false, error: "failed" }, 500);
  return json({ ok: true });
}
