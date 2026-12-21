// Google Business Profile: conturi, locații, recenzii și răspunsuri (doar pe server).
// - Conturi: My Business Account Management API v1
// - Locații: My Business Business Information API v1
// - Recenzii și răspunsuri: Google My Business API v4 (accounts/<id>/locations/<id>/reviews)
// Fără importuri din alte fișiere lib/ (testele îl încarcă direct cu Node); `fetch` se poate înlocui în teste.
// Nimic de aici nu scrie în loguri tokenuri sau texte de la Google: erorile devin coduri fixe,
// cu statusul HTTP și motivul Google (ex. SERVICE_DISABLED), care nu sunt secrete.

const ACCOUNTS_URL = "https://mybusinessaccountmanagement.googleapis.com/v1/accounts";
const INFO_BASE = "https://mybusinessbusinessinformation.googleapis.com/v1";
const V4_BASE = "https://mybusiness.googleapis.com/v4";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const TIMEOUT_MS = 10_000;

type Fetch = typeof fetch;

export const REVIEW_PAGE_SIZE = 50;   // maximul permis de API
export const REVIEW_MAX_PAGES = 4;    // cel mult 200 de recenzii, cele mai noi, la o sincronizare
export const REPLY_MAX_BYTES = 4096;  // limita Google pentru un răspuns
export const COMMENT_MAX = 10_000;    // ca google_reviews_text_len (014)

export const LOCATION_RE = /^accounts\/[0-9]{1,30}\/locations\/[0-9]{1,30}$/;
export const REVIEW_ID_RE = /^[A-Za-z0-9_-]{1,200}$/;
export const isLocationName = (v: unknown): v is string => typeof v === "string" && LOCATION_RE.test(v);
export const isReviewId = (v: unknown): v is string => typeof v === "string" && REVIEW_ID_RE.test(v);

export type GbpError = "reconnect" | "no_access" | "rate_limited" | "not_found" | "google_failed" | "timeout";
export type GbpResult<T> = { ok: true; data: T } | { ok: false; error: GbpError; status: number; reason: string };

// Cod fix din răspunsul de eroare Google: statusul HTTP + error.status / details[].reason (fără mesajul liber)
async function failure(res: Response): Promise<{ ok: false; error: GbpError; status: number; reason: string }> {
  let reason = "";
  try {
    const j = (await res.json()) as { error?: { status?: unknown; details?: { reason?: unknown }[] } };
    const det = Array.isArray(j?.error?.details) ? j.error.details.find((d) => typeof d?.reason === "string")?.reason : undefined;
    reason = [j?.error?.status, det].filter((x) => typeof x === "string" && /^[A-Z_]{1,60}$/.test(x)).join("/");
  } catch { /* corp gol sau nu e JSON */ }
  const error: GbpError =
    res.status === 401 ? "reconnect" :
    res.status === 403 ? "no_access" :
    res.status === 404 ? "not_found" :
    res.status === 429 ? "rate_limited" : "google_failed";
  return { ok: false, error, status: res.status, reason };
}

async function call<T>(url: string, accessToken: string, f: Fetch, init: RequestInit = {}): Promise<GbpResult<T>> {
  let res: Response;
  try {
    res = await f(url, {
      ...init,
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    return { ok: false, error: (e as Error)?.name === "TimeoutError" ? "timeout" : "google_failed", status: 0, reason: "" };
  }
  if (!res.ok) return failure(res);
  if (res.status === 204) return { ok: true, data: {} as T };
  try { return { ok: true, data: (await res.json()) as T }; } catch { return { ok: true, data: {} as T }; }
}

// --- Token de acces nou din refresh token -------------------------------------------------------------
export type Refreshed = { accessToken: string; expiresIn: number };
export async function refreshAccessToken(p: {
  refreshToken: string; clientId: string; clientSecret: string; fetchImpl?: Fetch;
}): Promise<{ ok: true; data: Refreshed } | { ok: false; error: "reconnect" | "google_failed" | "timeout" }> {
  const f = p.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await f(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: p.refreshToken, client_id: p.clientId, client_secret: p.clientSecret }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    return { ok: false, error: (e as Error)?.name === "TimeoutError" ? "timeout" : "google_failed" };
  }
  // 400 invalid_grant = refresh token revocat sau expirat (în modul Testing: după 7 zile) → reconectare
  if (res.status === 400 || res.status === 401) return { ok: false, error: "reconnect" };
  if (!res.ok) return { ok: false, error: "google_failed" };
  try {
    const j = (await res.json()) as Record<string, unknown>;
    const at = j.access_token;
    if (typeof at !== "string" || !at || at.length > 8192) return { ok: false, error: "google_failed" };
    const exp = typeof j.expires_in === "number" && j.expires_in > 0 && j.expires_in < 86_400 ? Math.floor(j.expires_in) : 3600;
    return { ok: true, data: { accessToken: at, expiresIn: exp } };
  } catch {
    return { ok: false, error: "google_failed" };
  }
}

// Token de acces încă bun (cu o marjă de 60 s)?
export const accessTokenFresh = (expiresAt: string | null | undefined, now = Date.now()) =>
  !!expiresAt && Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt) - now > 60_000;

// --- Locații ---------------------------------------------------------------------------------------------
export type GbpLocation = { name: string; title: string; address: string };

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;
// Text de la Google: tăiat la `max` și fără surogate rămase singure (Postgres le-ar respinge)
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max).replace(LONE_SURROGATE, "") : "");

type RawAccount = { name?: unknown };
type RawLocation = { name?: unknown; title?: unknown; storefrontAddress?: { addressLines?: unknown; locality?: unknown } };

export function mapLocation(account: string, l: RawLocation): GbpLocation | null {
  const loc = typeof l?.name === "string" ? l.name : "";
  const m = /^locations\/([0-9]{1,30})$/.exec(loc);
  if (!/^accounts\/[0-9]{1,30}$/.test(account) || !m) return null;
  const lines = Array.isArray(l.storefrontAddress?.addressLines) ? l.storefrontAddress!.addressLines as unknown[] : [];
  const address = [str(lines[0], 120), str(l.storefrontAddress?.locality, 80)].filter(Boolean).join(", ");
  return { name: `${account}/locations/${m[1]}`, title: str(l.title, 300) || loc, address };
}

// Toate locațiile din toate conturile la care are acces utilizatorul (cel mult 10 conturi × 100 de locații)
export async function listLocations(accessToken: string, fetchImpl: Fetch = fetch): Promise<GbpResult<GbpLocation[]>> {
  const acc = await call<{ accounts?: RawAccount[] }>(`${ACCOUNTS_URL}?pageSize=20`, accessToken, fetchImpl);
  if (!acc.ok) return acc;
  const accounts = (acc.data.accounts ?? []).map((a) => (typeof a?.name === "string" ? a.name : "")).filter((n) => /^accounts\/[0-9]{1,30}$/.test(n)).slice(0, 10);
  const out: GbpLocation[] = [];
  for (const account of accounts) {
    const q = new URLSearchParams({ readMask: "name,title,storefrontAddress", pageSize: "100" });
    const r = await call<{ locations?: RawLocation[] }>(`${INFO_BASE}/${account}/locations?${q}`, accessToken, fetchImpl);
    if (!r.ok) {
      if (r.error === "no_access" || r.error === "not_found") continue; // un cont fără drepturi nu oprește lista
      return r;
    }
    for (const l of r.data.locations ?? []) {
      const m = mapLocation(account, l);
      if (m && !out.some((x) => x.name === m.name)) out.push(m);
    }
  }
  return { ok: true, data: out };
}

// --- Recenzii --------------------------------------------------------------------------------------------
const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export type ReviewRow = {
  google_review_id: string; reviewer_name: string | null; rating: number; comment: string | null;
  review_time: string | null; update_time: string | null; reply_text: string | null; replied_at: string | null;
};

const iso = (v: unknown) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null);

type RawReview = {
  reviewId?: unknown; reviewer?: { displayName?: unknown; isAnonymous?: unknown }; starRating?: unknown;
  comment?: unknown; createTime?: unknown; updateTime?: unknown; reviewReply?: { comment?: unknown; updateTime?: unknown };
};

// Recenzia Google → rândul din google_reviews (null = nu o putem păstra: fără ID valid sau fără stele)
export function mapReview(r: RawReview): ReviewRow | null {
  if (!isReviewId(r?.reviewId)) return null;
  const rating = typeof r.starRating === "string" ? STARS[r.starRating] : undefined;
  if (!rating) return null;
  const name = r.reviewer?.isAnonymous === true ? "" : str(r.reviewer?.displayName, 200);
  const comment = str(r.comment, COMMENT_MAX);
  const reply = str(r.reviewReply?.comment, REPLY_MAX_BYTES);
  return {
    google_review_id: r.reviewId,
    reviewer_name: name || null,
    rating,
    comment: comment || null,
    review_time: iso(r.createTime),
    update_time: iso(r.updateTime),
    reply_text: reply || null,
    replied_at: reply ? iso(r.reviewReply?.updateTime) : null,
  };
}

export type ReviewPage = { rows: ReviewRow[]; complete: boolean; total: number | null; average: number | null };

// Cele mai noi recenzii (după data actualizării), până la REVIEW_MAX_PAGES pagini.
// complete = am citit tot (doar atunci se pot șterge din baza noastră recenziile care nu mai există la Google).
export async function listReviews(accessToken: string, location: string, fetchImpl: Fetch = fetch): Promise<GbpResult<ReviewPage>> {
  if (!isLocationName(location)) return { ok: false, error: "not_found", status: 0, reason: "" };
  const rows: ReviewRow[] = [];
  let token = "";
  let total: number | null = null;
  let average: number | null = null;
  for (let page = 0; page < REVIEW_MAX_PAGES; page++) {
    const q = new URLSearchParams({ pageSize: String(REVIEW_PAGE_SIZE), orderBy: "updateTime desc" });
    if (token) q.set("pageToken", token);
    const r = await call<{ reviews?: RawReview[]; nextPageToken?: unknown; totalReviewCount?: unknown; averageRating?: unknown }>(
      `${V4_BASE}/${location}/reviews?${q}`, accessToken, fetchImpl);
    if (!r.ok) return r;
    for (const raw of r.data.reviews ?? []) {
      const m = mapReview(raw);
      if (m && !rows.some((x) => x.google_review_id === m.google_review_id)) rows.push(m);
    }
    if (typeof r.data.totalReviewCount === "number" && r.data.totalReviewCount >= 0) total = Math.floor(r.data.totalReviewCount);
    if (typeof r.data.averageRating === "number" && r.data.averageRating >= 0 && r.data.averageRating <= 5) average = Math.round(r.data.averageRating * 100) / 100;
    token = typeof r.data.nextPageToken === "string" && r.data.nextPageToken.length <= 2048 ? r.data.nextPageToken : "";
    if (!token) return { ok: true, data: { rows, complete: true, total, average } };
  }
  return { ok: true, data: { rows, complete: false, total, average } };
}

// --- Răspunsuri (publicate doar la cererea explicită a proprietarului, din panou) -----------------------
// Textul răspunsului curățat, sau null dacă e gol / prea lung pentru Google
export function cleanReply(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(LONE_SURROGATE, "").replace(/\r\n?/g, "\n").trim();
  if (!s || Buffer.byteLength(s, "utf8") > REPLY_MAX_BYTES) return null;
  return s;
}

export const reviewPath = (location: string, reviewId: string) => `${location}/reviews/${reviewId}`;

export async function putReply(accessToken: string, location: string, reviewId: string, comment: string, fetchImpl: Fetch = fetch)
  : Promise<GbpResult<{ comment: string; updateTime: string | null }>> {
  if (!isLocationName(location) || !isReviewId(reviewId)) return { ok: false, error: "not_found", status: 0, reason: "" };
  const r = await call<{ comment?: unknown; updateTime?: unknown }>(`${V4_BASE}/${reviewPath(location, reviewId)}/reply`, accessToken, fetchImpl,
    { method: "PUT", body: JSON.stringify({ comment }) });
  if (!r.ok) return r;
  return { ok: true, data: { comment: str(r.data.comment, REPLY_MAX_BYTES) || comment, updateTime: iso(r.data.updateTime) } };
}

export async function deleteReply(accessToken: string, location: string, reviewId: string, fetchImpl: Fetch = fetch): Promise<GbpResult<object>> {
  if (!isLocationName(location) || !isReviewId(reviewId)) return { ok: false, error: "not_found", status: 0, reason: "" };
  const r = await call<object>(`${V4_BASE}/${reviewPath(location, reviewId)}/reply`, accessToken, fetchImpl, { method: "DELETE" });
  // Răspuns deja șters la Google = rezultatul dorit
  if (!r.ok && r.error === "not_found") return { ok: true, data: {} };
  return r;
}
