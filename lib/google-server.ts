import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret, tokenKey } from "@/lib/token-crypto";
import { appOrigin, expiresAtIso, isOAuthConfigured, readOAuthEnv, sameOriginAs, type OAuthEnv } from "@/lib/google-oauth";
import { accessTokenFresh, refreshAccessToken, REVIEW_MAX_PAGES, REVIEW_PAGE_SIZE, type GbpError } from "@/lib/gbp-api";
import { googleBetaAllowed } from "@/lib/google-beta";
import { markerFrom, readRecovery } from "@/lib/recovery";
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
  id: string; name: string | null; rating: number; comment: string | null; translation: string | null; time: string | null;
  reply: string | null; repliedAt: string | null;
};

export type GoogleConnection =
  | {
      state: "connected"; email: string | null; since: string | null;
      location: { name: string; title: string } | null;
      syncedAt: string | null; total: number | null; average: number | null;
      reviews: GoogleReviewItem[];
    }
  // invited = Beta (COMP-001): contul poate porni conectarea (GOOGLE_BETA_ALLOWLIST, lib/google-beta.ts)
  | { state: "disconnected"; invited: boolean }
  | { state: "unknown" };

// Toate recenziile pe care le poate aduce o sincronizare (audit BUG-009: înainte 100 din 200)
export const REVIEWS_SHOWN = REVIEW_MAX_PAGES * REVIEW_PAGE_SIZE;

// Doar pentru panou: dacă afacerea are o conexiune salvată, emailul contului, de când, locația aleasă
// și ultimele recenzii Google sincronizate ALE ACELEI LOCAȚII (migrarea 017). Niciun token nu iese de aici.
// null = conectarea Google nu e configurată pe acest mediu (cardul nu se afișează).
// ownerEmail = emailul contului e-Kudos, doar pentru lista de invitați la Beta.
export async function loadGoogleConnection(businessId: string, ownerEmail: string | null): Promise<GoogleConnection | null> {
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
    if (!data?.refresh_token_enc) return { state: "disconnected", invited: googleBetaAllowed(ownerEmail, process.env) };
    const location = data.location_name ? { name: data.location_name as string, title: (data.location_title as string | null) ?? "" } : null;
    let reviews: GoogleReviewItem[] = [];
    if (location) {
      const { data: rows, error: rErr } = await admin.from("google_reviews")
        .select("google_review_id, reviewer_name, rating, comment, comment_translation, review_time, reply_text, replied_at")
        .eq("business_id", businessId).eq("location_name", location.name)
        .order("review_time", { ascending: false, nullsFirst: false }).limit(REVIEWS_SHOWN);
      if (rErr) console.error("google_reviews_load", rErr.code);
      reviews = (rows ?? []).map((r) => ({
        id: r.google_review_id as string, name: (r.reviewer_name as string | null) ?? null, rating: r.rating as number,
        comment: (r.comment as string | null) ?? null, translation: (r.comment_translation as string | null) ?? null,
        time: (r.review_time as string | null) ?? null,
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

// Utilizatorul din JWT-ul verificat. auth.getClaims() (supabase-js 2.120, folosit deja de middleware.ts):
// cu chei de semnare asimetrice (JWKS) verifică local, fără drum la Supabase Auth; cu secretul vechi
// HS256 cade singur pe getUser() (o cerere de rețea, ca înainte). Diferența față de getUser(): o sesiune
// închisă din alt loc rămâne valabilă până expiră JWT-ul (~1 h), ca și accesul la /dashboard din middleware.
export async function sessionClaims(sb: Awaited<ReturnType<typeof supabaseServer>>): Promise<{ sub: string; email: string | null } | null> {
  try {
    const { data, error } = await sb.auth.getClaims();
    const c = data?.claims as { sub?: unknown; email?: unknown } | undefined;
    if (error || typeof c?.sub !== "string" || !c.sub) return null;
    return { sub: c.sub, email: typeof c.email === "string" ? c.email : null };
  } catch {
    return null;
  }
}

// Resetare de parolă nefinalizată (lib/recovery.ts): linkul din email nu e o autentificare, deci nu deschide nici
// /api/google/*, nu doar paginile oprite de middleware.ts. requireOwner() verifică singur; celelalte rute, cu asta.
export const recoveryPending = async (req: Request, sb: Awaited<ReturnType<typeof supabaseServer>>): Promise<boolean> =>
  (await readRecovery(sb, markerFrom(req.headers.get("cookie")))).state !== "none";
export const RESET_PENDING = { ok: false, error: "password_reset_pending" };

// Configurare + aceeași origine (pentru POST) + sesiune + afacerea proprietarului. Eroare = răspuns JSON gata de trimis.
// Sesiunea și afacerea se citesc în paralel (PERF-001): RLS („owner select”) dă doar afacerile utilizatorului,
// iar owner_id se compară oricum cu `sub` din JWT.
export async function requireOwner(req: Request, opts: { sameOrigin: boolean }): Promise<{ ok: true; ctx: OwnerCtx } | { ok: false; res: NextResponse }> {
  let env: OAuthEnv;
  try { env = readOAuthEnv(); } catch { return { ok: false, res: jsonNoStore({ ok: false, error: "config" }, 503) }; }
  if (opts.sameOrigin && !sameOriginAs(req.headers, appOrigin(env.redirectUri))) return { ok: false, res: jsonNoStore({ ok: false, error: "forbidden" }, 403) };
  const sb = await supabaseServer();
  const [{ claims, state }, bizQ] = await Promise.all([
    readRecovery(sb, markerFrom(req.headers.get("cookie"))),
    sb.from("businesses").select("id, owner_id").order("created_at").limit(1).maybeSingle(),
  ]);
  if (!claims?.sub) return { ok: false, res: jsonNoStore({ ok: false, error: "unauthenticated" }, 401) };
  if (state !== "none") return { ok: false, res: jsonNoStore(RESET_PENDING, 403) };
  let businessId: string | null = null;
  if (!bizQ.error && bizQ.data && bizQ.data.owner_id === claims.sub) {
    businessId = bizQ.data.id as string;
  } else {
    // Citirea în paralel a eșuat sau a întors altceva: varianta sigură, filtrată pe utilizator
    const biz = await ownerBusiness(sb, claims.sub);
    if (biz.error) return { ok: false, res: jsonNoStore({ ok: false, error: "load_failed" }, 500) };
    businessId = biz.id;
  }
  if (!businessId) return { ok: false, res: jsonNoStore({ ok: false, error: "no_business" }, 404) };
  try {
    return { ok: true, ctx: { env, userId: claims.sub, businessId, admin: supabaseAdmin() } };
  } catch {
    return { ok: false, res: jsonNoStore({ ok: false, error: "config" }, 503) };
  }
}

// Cache per instanță pentru tokenurile de acces decriptate (PERF-001): businessId → token, până cu 60 s
// înainte de expirare, legat de valoarea criptată din baza de date (un token nou / șters îl invalidează).
// Doar în memorie, niciodată în loguri. Se șterge la 401 de la Google, invalid_grant și deconectare.
type CachedToken = { enc: string; token: string; expMs: number };
const tokenCache = new Map<string, CachedToken>();
const TOKEN_CACHE_MAX = 500;
export function forgetAccessToken(businessId: string) { tokenCache.delete(businessId); }
function rememberAccessToken(businessId: string, enc: string, token: string, expiresAt: string | null) {
  const expMs = expiresAt ? Date.parse(expiresAt) : NaN;
  if (!Number.isFinite(expMs)) return;
  if (tokenCache.size >= TOKEN_CACHE_MAX) tokenCache.clear();
  tokenCache.set(businessId, { enc, token, expMs });
}

export type TokenRow = {
  refresh_token_enc: string | null; access_token_enc: string | null; expires_at: string | null;
  location_name: string | null; reviews_synced_at: string | null; updated_at: string;
};

// Tokenul de acces al afacerii: cel salvat dacă mai e valabil, altfel unul nou din refresh token
// (salvat criptat). Refresh token revocat / expirat → "reconnect" (conexiunea se șterge: proprietarul reconectează).
// Răspunsul Google poate sosi după ce proprietarul a reconectat: scriem și ștergem doar rândul citit aici
// (același updated_at). Dacă rândul s-a schimbat între timp, îl citim din nou o dată.
export async function googleAccess(ctx: OwnerCtx, retried = false): Promise<{ ok: true; token: string; row: TokenRow } | { ok: false; error: GbpError | "not_connected" | "config" }> {
  const { data: row, error } = await ctx.admin.from("google_tokens")
    .select("refresh_token_enc, access_token_enc, expires_at, location_name, reviews_synced_at, updated_at").eq("business_id", ctx.businessId).maybeSingle();
  if (error) { console.error("google_access", "token_row_read", error.code); return { ok: false, error: "google_failed" }; }
  if (!row?.refresh_token_enc) return { ok: false, error: "not_connected" };
  let c: ReturnType<typeof serverCrypto>;
  try { c = serverCrypto(); } catch { return { ok: false, error: "config" }; }
  const aad = tokenAad(ctx.businessId);
  if (row.access_token_enc && accessTokenFresh(row.expires_at as string | null)) {
    const hit = tokenCache.get(ctx.businessId);
    if (hit && hit.enc === row.access_token_enc && hit.expMs - Date.now() > 60_000) return { ok: true, token: hit.token, row: row as TokenRow };
    try {
      const token = c.decrypt(row.access_token_enc as string, aad);
      rememberAccessToken(ctx.businessId, row.access_token_enc as string, token, row.expires_at as string | null);
      return { ok: true, token, row: row as TokenRow };
    } catch { /* cerem altul */ }
  }
  forgetAccessToken(ctx.businessId);
  let refresh: string;
  try { refresh = c.decrypt(row.refresh_token_enc as string, aad); } catch {
    console.error("google_access", "refresh_decrypt_failed");
    return { ok: false, error: "reconnect" };
  }
  const r = await refreshAccessToken({ refreshToken: refresh, clientId: ctx.env.clientId, clientSecret: ctx.env.clientSecret });
  if (!r.ok) {
    console.error("google_access", "refresh", r.error, r.code ?? "-");
    if (r.error !== "reconnect") return { ok: false, error: r.error };
    if ((await dropGoogleData(ctx, row.updated_at as string)) !== "changed") return { ok: false, error: "reconnect" };
    return retried ? { ok: false, error: "google_failed" } : googleAccess(ctx, true);
  }
  const enc = c.encrypt(r.data.accessToken, aad);
  const expiresAt = expiresAtIso(r.data.expiresIn);
  const { data: saved, error: saveErr } = await ctx.admin.from("google_tokens").update({
    access_token_enc: enc, expires_at: expiresAt, updated_at: new Date().toISOString(),
  }).eq("business_id", ctx.businessId).eq("updated_at", row.updated_at).select("business_id");
  if (saveErr) console.error("google_access", "token_save", saveErr.code); // tokenul merge oricum pentru cererea asta
  else if (saved?.length) rememberAccessToken(ctx.businessId, enc, r.data.accessToken, expiresAt);
  return { ok: true, token: r.data.accessToken, row: row as TokenRow };
}

// Șterge conexiunea și tot ce am preluat de la Google pentru afacere (deconectare, acces revocat).
// ÎNTÂI conexiunea, APOI recenziile: o sincronizare în curs verifică conexiunea după ce scrie (reviews/sync),
// deci fie își vede conexiunea dispărută și își șterge rândurile, fie rândurile ei sunt șterse aici.
// `updatedAt` dat: doar dacă rândul e tot cel citit de apelant; altfel "changed" și nu se șterge nimic.
export async function dropGoogleData(ctx: Pick<OwnerCtx, "admin" | "businessId">, updatedAt?: string): Promise<"ok" | "failed" | "changed"> {
  forgetAccessToken(ctx.businessId);
  let del = ctx.admin.from("google_tokens").delete().eq("business_id", ctx.businessId);
  if (updatedAt !== undefined) del = del.eq("updated_at", updatedAt);
  const a = await del.select("business_id");
  if (a.error) { console.error("google_drop", "tokens", a.error.code); return "failed"; }
  if (updatedAt !== undefined && !a.data?.length) return "changed";
  const b = await ctx.admin.from("google_reviews").delete().eq("business_id", ctx.businessId);
  if (b.error) { console.error("google_drop", "reviews", b.error.code); return "failed"; }
  return "ok";
}

// Eroare Google → status HTTP pentru panou (codul rămâne în JSON, textul se traduce în browser)
export const gbpStatus = (e: string) =>
  e === "reconnect" || e === "not_connected" ? 409 : e === "no_access" ? 403 : e === "rate_limited" ? 429 : e === "config" ? 503 : e === "not_found" ? 404 : 502;

// Rulează un apel Google cu tokenul afacerii. Dacă Google respinge tokenul (401) deși părea valabil,
// îl marcăm expirat, cerem altul din refresh token și mai încercăm o dată.
// `first`: un googleAccess() pornit deja de apelant (ex. în paralel cu altă citire), folosit la prima încercare.
export type AccessResult = Awaited<ReturnType<typeof googleAccess>>;
export async function withGoogle<T>(ctx: OwnerCtx, fn: (token: string, row: TokenRow) => Promise<
  { ok: true; data: T } | { ok: false; error: GbpError; status: number; reason: string }>, first?: AccessResult,
): Promise<{ ok: true; data: T; row: TokenRow } | { ok: false; error: string; status?: number; reason?: string }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const a = attempt === 0 && first ? first : await googleAccess(ctx);
    if (!a.ok) return { ok: false, error: a.error };
    const r = await fn(a.token, a.row);
    if (r.ok) return { ok: true, data: r.data, row: a.row };
    if (r.error === "reconnect" && attempt === 0) {
      forgetAccessToken(ctx.businessId);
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
