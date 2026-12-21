import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret, tokenKey } from "@/lib/token-crypto";
import { appOrigin, expiresAtIso, isOAuthConfigured, readOAuthEnv, sameOriginAs, type OAuthEnv } from "@/lib/google-oauth";
import { accessTokenFresh, refreshAccessToken, type GbpError } from "@/lib/gbp-api";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

// Legătura dintre rutele /api/google/* și panou: cheia de criptare din mediu, afacerea proprietarului,
// starea conexiunii. Tokenurile (criptate sau nu) nu ies niciodată de aici spre browser.

export const tokenAad = (businessId: string) => `google_tokens:${businessId}`;

// Funcțiile de criptare cu cheia din mediu (aruncă token_key_missing / token_key_invalid dacă lipsește)
export function serverCrypto() {
  const key = tokenKey();
  return {
    encrypt: (plaintext: string, aad: string) => encryptSecret(plaintext, key, aad),
    decrypt: (payload: string, aad: string) => decryptSecret(payload, key, aad),
  };
}

export const noStore = <T extends NextResponse>(r: T): T => {
  r.headers.set("Cache-Control", "no-store");
  return r;
};

// Afacerea utilizatorului autentificat (prima, ca /dashboard), citită cu sesiunea lui (RLS).
// `businessId` dat: trebuie să fie a lui. error = citirea a eșuat (nu „fără afacere”).
export async function ownerBusiness(sb: SupabaseClient, userId: string, businessId?: string) {
  let q = sb.from("businesses").select("id").eq("owner_id", userId);
  if (businessId) q = q.eq("id", businessId);
  const { data, error } = await q.order("created_at").limit(1).maybeSingle();
  if (error) return { id: null, error: true as const };
  return { id: (data?.id as string | undefined) ?? null, error: false as const };
}

export type GoogleReviewItem = {
  id: string; name: string | null; rating: number; comment: string | null; time: string | null;
  reply: string | null; repliedAt: string | null;
};

export type GoogleConnection =
  | {
      state: "connected"; email: string | null; since: string | null;
      location: { name: string; title: string } | null;
      syncedAt: string | null; total: number | null; average: number | null;
      reviews: GoogleReviewItem[];
    }
  | { state: "disconnected" }
  | { state: "unknown" };

export const REVIEWS_SHOWN = 100;

// Doar pentru panou: dacă afacerea are o conexiune salvată, emailul contului, de când, locația aleasă
// și ultimele recenzii Google sincronizate. Niciun token nu iese de aici.
// null = conectarea Google nu e configurată pe acest mediu (cardul nu se afișează).
export async function loadGoogleConnection(businessId: string): Promise<GoogleConnection | null> {
  if (!isOAuthConfigured()) return null;
  try {
    const admin = supabaseAdmin();
    const { data, error } = await admin.from("google_tokens")
      .select("refresh_token_enc, google_email, created_at, location_name, location_title, reviews_synced_at, review_count, average_rating")
      .eq("business_id", businessId).maybeSingle();
    if (error) {
      console.error("google_status_load", error.code);
      return { state: "unknown" };
    }
    if (!data?.refresh_token_enc) return { state: "disconnected" };
    const location = data.location_name ? { name: data.location_name as string, title: (data.location_title as string | null) ?? "" } : null;
    let reviews: GoogleReviewItem[] = [];
    if (location) {
      const { data: rows, error: rErr } = await admin.from("google_reviews")
        .select("google_review_id, reviewer_name, rating, comment, review_time, reply_text, replied_at")
        .eq("business_id", businessId).order("review_time", { ascending: false, nullsFirst: false }).limit(REVIEWS_SHOWN);
      if (rErr) console.error("google_reviews_load", rErr.code);
      reviews = (rows ?? []).map((r) => ({
        id: r.google_review_id as string, name: (r.reviewer_name as string | null) ?? null, rating: r.rating as number,
        comment: (r.comment as string | null) ?? null, time: (r.review_time as string | null) ?? null,
        reply: (r.reply_text as string | null) ?? null, repliedAt: (r.replied_at as string | null) ?? null,
      }));
    }
    return {
      state: "connected",
      email: (data.google_email as string | null) ?? null,
      since: (data.created_at as string | null) ?? null,
      location,
      syncedAt: (data.reviews_synced_at as string | null) ?? null,
      total: (data.review_count as number | null) ?? null,
      average: data.average_rating === null || data.average_rating === undefined ? null : Number(data.average_rating),
      reviews,
    };
  } catch (e) {
    console.error("google_status_load", (e as Error)?.message === "missing_supabase_admin_env" ? "admin_env_missing" : "exception");
    return { state: "unknown" };
  }
}

// --- Rutele /api/google/* de după conectare ------------------------------------------------------------
export const jsonNoStore = (body: Record<string, unknown>, status = 200) => noStore(NextResponse.json(body, { status }));

export type OwnerCtx = { env: OAuthEnv; userId: string; businessId: string; admin: ReturnType<typeof supabaseAdmin> };

// Configurare + aceeași origine (pentru POST) + sesiune + afacerea proprietarului. Eroare = răspuns JSON gata de trimis.
export async function requireOwner(req: Request, opts: { sameOrigin: boolean }): Promise<{ ok: true; ctx: OwnerCtx } | { ok: false; res: NextResponse }> {
  let env: OAuthEnv;
  try { env = readOAuthEnv(); } catch { return { ok: false, res: jsonNoStore({ ok: false, error: "config" }, 503) }; }
  if (opts.sameOrigin && !sameOriginAs(req.headers, appOrigin(env.redirectUri))) return { ok: false, res: jsonNoStore({ ok: false, error: "forbidden" }, 403) };
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser().catch(() => ({ data: { user: null } }));
  if (!user) return { ok: false, res: jsonNoStore({ ok: false, error: "unauthenticated" }, 401) };
  const biz = await ownerBusiness(sb, user.id);
  if (biz.error) return { ok: false, res: jsonNoStore({ ok: false, error: "load_failed" }, 500) };
  if (!biz.id) return { ok: false, res: jsonNoStore({ ok: false, error: "no_business" }, 404) };
  try {
    return { ok: true, ctx: { env, userId: user.id, businessId: biz.id, admin: supabaseAdmin() } };
  } catch {
    return { ok: false, res: jsonNoStore({ ok: false, error: "config" }, 503) };
  }
}

export type TokenRow = { refresh_token_enc: string | null; access_token_enc: string | null; expires_at: string | null; location_name: string | null; reviews_synced_at: string | null };

// Tokenul de acces al afacerii: cel salvat dacă mai e valabil, altfel unul nou din refresh token
// (salvat criptat). Refresh token revocat / expirat → "reconnect" (conexiunea se șterge: proprietarul reconectează).
export async function googleAccess(ctx: OwnerCtx): Promise<{ ok: true; token: string; row: TokenRow } | { ok: false; error: GbpError | "not_connected" | "config" }> {
  const { data: row, error } = await ctx.admin.from("google_tokens")
    .select("refresh_token_enc, access_token_enc, expires_at, location_name, reviews_synced_at").eq("business_id", ctx.businessId).maybeSingle();
  if (error) { console.error("google_access", "token_row_read", error.code); return { ok: false, error: "google_failed" }; }
  if (!row?.refresh_token_enc) return { ok: false, error: "not_connected" };
  let c: ReturnType<typeof serverCrypto>;
  try { c = serverCrypto(); } catch { return { ok: false, error: "config" }; }
  const aad = tokenAad(ctx.businessId);
  if (row.access_token_enc && accessTokenFresh(row.expires_at as string | null)) {
    try { return { ok: true, token: c.decrypt(row.access_token_enc as string, aad), row: row as TokenRow }; } catch { /* cerem altul */ }
  }
  let refresh: string;
  try { refresh = c.decrypt(row.refresh_token_enc as string, aad); } catch {
    console.error("google_access", "refresh_decrypt_failed");
    return { ok: false, error: "reconnect" };
  }
  const r = await refreshAccessToken({ refreshToken: refresh, clientId: ctx.env.clientId, clientSecret: ctx.env.clientSecret });
  if (!r.ok) {
    console.error("google_access", "refresh", r.error);
    if (r.error === "reconnect") await dropGoogleData(ctx);
    return { ok: false, error: r.error };
  }
  const { error: saveErr } = await ctx.admin.from("google_tokens").update({
    access_token_enc: c.encrypt(r.data.accessToken, aad), expires_at: expiresAtIso(r.data.expiresIn), updated_at: new Date().toISOString(),
  }).eq("business_id", ctx.businessId);
  if (saveErr) console.error("google_access", "token_save", saveErr.code); // tokenul merge oricum pentru cererea asta
  return { ok: true, token: r.data.accessToken, row: row as TokenRow };
}

// Șterge conexiunea și tot ce am preluat de la Google pentru afacere (deconectare, acces revocat)
export async function dropGoogleData(ctx: Pick<OwnerCtx, "admin" | "businessId">) {
  const a = await ctx.admin.from("google_reviews").delete().eq("business_id", ctx.businessId);
  if (a.error) console.error("google_drop", "reviews", a.error.code);
  const b = await ctx.admin.from("google_tokens").delete().eq("business_id", ctx.businessId);
  if (b.error) console.error("google_drop", "tokens", b.error.code);
  return !a.error && !b.error;
}

// Eroare Google → status HTTP pentru panou (codul rămâne în JSON, textul se traduce în browser)
export const gbpStatus = (e: string) =>
  e === "reconnect" || e === "not_connected" ? 409 : e === "no_access" ? 403 : e === "rate_limited" ? 429 : e === "config" ? 503 : e === "not_found" ? 404 : 502;

// Rulează un apel Google cu tokenul afacerii. Dacă Google respinge tokenul (401) deși părea valabil,
// îl marcăm expirat, cerem altul din refresh token și mai încercăm o dată.
export async function withGoogle<T>(ctx: OwnerCtx, fn: (token: string, row: TokenRow) => Promise<
  { ok: true; data: T } | { ok: false; error: GbpError; status: number; reason: string }>,
): Promise<{ ok: true; data: T; row: TokenRow } | { ok: false; error: string; status?: number; reason?: string }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const a = await googleAccess(ctx);
    if (!a.ok) return { ok: false, error: a.error };
    const r = await fn(a.token, a.row);
    if (r.ok) return { ok: true, data: r.data, row: a.row };
    if (r.error === "reconnect" && attempt === 0) {
      await ctx.admin.from("google_tokens").update({ expires_at: null }).eq("business_id", ctx.businessId);
      continue;
    }
    console.error("google_api", r.error, r.status, r.reason || "-");
    return { ok: false, error: r.error, status: r.status, reason: r.reason };
  }
  return { ok: false, error: "google_failed" };
}

// Corp JSON mic (obiect), sau null
export async function readJsonBody(req: Request, max = 16_384): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > max) return null;
  let text: string;
  try { text = await req.text(); } catch { return null; }
  if (text.length > max) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}
