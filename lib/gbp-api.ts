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
  // Corp necitibil la un 2xx (HTML, JSON tăiat, timeout la citire): la o citire e o EROARE, niciodată o listă
  // goală (o listă goală ar șterge recenziile sincronizate). La PUT / DELETE Google a executat deja cererea.
  let failed: GbpError = "google_failed";
  try {
    const data: unknown = await res.json();
    // `{ error: … }` cu 200: un eșec, nu o listă goală
    if (data && typeof data === "object" && !Array.isArray(data) && !("error" in data)) return { ok: true, data: data as T };
  } catch (e) {
    if ((e as Error)?.name === "TimeoutError") failed = "timeout";
  }
  if (init.method && init.method !== "GET") return { ok: true, data: {} as T };
  return badBody(res.status, failed);
}

const badBody = (status: number, error: GbpError = "google_failed") => ({ ok: false as const, error, status, reason: "BAD_BODY" });
// Câmpurile goale lipsesc din răspunsurile Google; orice altceva decât o listă e corupt
const badList = (v: unknown) => v !== undefined && !Array.isArray(v);

// --- Token de acces nou din refresh token -------------------------------------------------------------
export type Refreshed = { accessToken: string; expiresIn: number };
export async function refreshAccessToken(p: {
  refreshToken: string; clientId: string; clientSecret: string; fetchImpl?: Fetch;
}): Promise<{ ok: true; data: Refreshed } | { ok: false; error: "reconnect" | "google_failed" | "timeout"; code?: string }> {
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
  if (!res.ok) {
    let err: unknown;
    try { err = ((await res.json()) as { error?: unknown } | null)?.error; } catch { /* corp gol sau nu e JSON */ }
    // DOAR invalid_grant = refresh token revocat sau expirat (în modul Testing: după 7 zile) → reconectare, iar
    // apelantul șterge conexiunea. Orice altceva (ex. invalid_client: secret greșit sau rotit) e problema
    // noastră sau una temporară: conexiunea rămâne. `code` e doar pentru log: status + codul OAuth, fără text liber.
    if ((res.status === 400 || res.status === 401) && err === "invalid_grant") return { ok: false, error: "reconnect" };
    const safe = typeof err === "string" && /^[a-z_]{1,40}$/.test(err) ? `/${err}` : "";
    return { ok: false, error: "google_failed", code: `http_${res.status}${safe}` };
  }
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

// Limitele listei de locații (audit BUG-009: se urmează nextPageToken, conturile se citesc în paralel)
export const ACCOUNT_MAX = 50;          // conturi (personal + grupuri de locații / organizații)
export const ACCOUNT_PAGE_MAX = 5;      // 5 × 20 conturi pe pagină
export const LOCATION_PAGE_MAX = 10;    // per cont: 10 × 100 de locații
export const LOCATIONS_MAX = 1000;      // în total, pentru lista din panou
const PARALLEL = 5;                     // cereri simultane spre Google

const pageToken = (v: unknown) => (typeof v === "string" && v && v.length <= 2048 ? v : "");

// Toate locațiile din toate conturile la care are acces utilizatorul, cu paginare
export async function listLocations(accessToken: string, fetchImpl: Fetch = fetch): Promise<GbpResult<GbpLocation[]>> {
  const accounts: string[] = [];
  let next = "";
  for (let page = 0; page < ACCOUNT_PAGE_MAX && accounts.length < ACCOUNT_MAX; page++) {
    const q = new URLSearchParams({ pageSize: "20" });
    if (next) q.set("pageToken", next);
    const acc = await call<{ accounts?: RawAccount[]; nextPageToken?: unknown }>(`${ACCOUNTS_URL}?${q}`, accessToken, fetchImpl);
    if (!acc.ok) return acc;
    if (badList(acc.data.accounts)) return badBody(200);
    for (const a of acc.data.accounts ?? []) {
      const n = typeof a?.name === "string" ? a.name : "";
      if (/^accounts\/[0-9]{1,30}$/.test(n) && !accounts.includes(n) && accounts.length < ACCOUNT_MAX) accounts.push(n);
    }
    next = pageToken(acc.data.nextPageToken);
    if (!next) break;
  }

  // Locațiile unui cont, toate paginile. null = contul nu are drepturi (nu oprește lista)
  const ofAccount = async (account: string): Promise<GbpResult<GbpLocation[]> | null> => {
    const out: GbpLocation[] = [];
    let tok = "";
    for (let page = 0; page < LOCATION_PAGE_MAX; page++) {
      const q = new URLSearchParams({ readMask: "name,title,storefrontAddress", pageSize: "100" });
      if (tok) q.set("pageToken", tok);
      const r = await call<{ locations?: RawLocation[]; nextPageToken?: unknown }>(`${INFO_BASE}/${account}/locations?${q}`, accessToken, fetchImpl);
      if (!r.ok) {
        if (r.error === "no_access" || r.error === "not_found") return page === 0 ? null : { ok: true, data: out };
        return r;
      }
      if (badList(r.data.locations)) return badBody(200);
      for (const l of r.data.locations ?? []) {
        const m = mapLocation(account, l);
        if (m) out.push(m);
      }
      tok = pageToken(r.data.nextPageToken);
      if (!tok) break;
    }
    return { ok: true, data: out };
  };

  const out: GbpLocation[] = [];
  for (let i = 0; i < accounts.length; i += PARALLEL) {
    const results = await Promise.all(accounts.slice(i, i + PARALLEL).map(ofAccount));
    for (const r of results) {
      if (r === null) continue;
      if (!r.ok) return r;
      for (const m of r.data) if (out.length < LOCATIONS_MAX && !out.some((x) => x.name === m.name)) out.push(m);
    }
  }
  return { ok: true, data: out };
}

// --- Recenzii --------------------------------------------------------------------------------------------
const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export type ReviewRow = {
  google_review_id: string; reviewer_name: string | null; rating: number; comment: string | null;
  comment_translation: string | null;
  review_time: string | null; update_time: string | null; reply_text: string | null; replied_at: string | null;
};

const iso = (v: unknown) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null);

type RawReview = {
  reviewId?: unknown; reviewer?: { displayName?: unknown; isAnonymous?: unknown }; starRating?: unknown;
  comment?: unknown; createTime?: unknown; updateTime?: unknown; reviewReply?: { comment?: unknown; updateTime?: unknown };
};

// Textul unei recenzii din API-ul v4 poate conține și traducerea automată Google, în două forme:
//   "(Translated by Google) <traducere>\n\n(Original)\n<original>"   sau
//   "<original>\n\n(Translated by Google)\n<traducere>"
// Le separăm (audit BUG-009): panoul arată originalul, iar traducerea doar la cerere.
// Fără marcaje (sau o parte goală): textul rămâne întreg, fără traducere.
const TR = "(Translated by Google)";
const ORIG = "(Original)";
export function splitTranslation(text: string): { original: string; translation: string | null } {
  const t = text.trim();
  if (t.startsWith(TR)) {
    // Marcajul adevărat stă singur pe rând; „(Original)” poate apărea și în textul clientului
    const own = /\n[ \t]*\(Original\)[ \t]*\r?\n/.exec(t);
    const i = own ? t.indexOf(ORIG, own.index) : t.indexOf(ORIG, TR.length);
    if (i > 0) {
      const translation = t.slice(TR.length, i).trim();
      const original = t.slice(i + ORIG.length).trim();
      if (original && translation) return { original, translation };
    }
    return { original: t, translation: null };
  }
  const j = t.indexOf(TR);
  if (j > 0) {
    const original = t.slice(0, j).trim();
    const translation = t.slice(j + TR.length).trim();
    if (original && translation) return { original, translation };
  }
  return { original: t, translation: null };
}

// Recenzia Google → rândul din google_reviews (null = nu o putem păstra: fără ID valid sau fără stele)
export function mapReview(r: RawReview): ReviewRow | null {
  if (!isReviewId(r?.reviewId)) return null;
  const rating = typeof r.starRating === "string" ? STARS[r.starRating] : undefined;
  if (!rating) return null;
  const name = r.reviewer?.isAnonymous === true ? "" : str(r.reviewer?.displayName, 200);
  const split = splitTranslation(typeof r.comment === "string" ? r.comment.replace(LONE_SURROGATE, "") : "");
  const comment = str(split.original, COMMENT_MAX);
  const translation = split.translation ? str(split.translation, COMMENT_MAX) : "";
  const reply = str(r.reviewReply?.comment, REPLY_MAX_BYTES);
  return {
    google_review_id: r.reviewId,
    reviewer_name: name || null,
    rating,
    comment: comment || null,
    comment_translation: translation || null,
    review_time: iso(r.createTime),
    update_time: iso(r.updateTime),
    reply_text: reply || null,
    replied_at: reply ? iso(r.reviewReply?.updateTime) : null,
  };
}

export type ReviewPage = { rows: ReviewRow[]; complete: boolean; total: number | null; average: number | null; oldest: string | null };

// Cea mai veche dată de actualizare citită, pentru o listă incompletă: ce avem salvat mai nou decât ea și n-a
// venit de la Google a fost șters acolo. null dacă datele lipsesc sau nu vin descrescător (nu ne bazăm pe ordine).
export function oldestRead(rows: readonly ReviewRow[]): string | null {
  for (let i = 0; i < rows.length; i++) {
    const t = rows[i].update_time;
    if (!t || (i > 0 && t > rows[i - 1].update_time!)) return null;
  }
  return rows.length ? rows[rows.length - 1].update_time : null;
}

// Cele mai noi recenzii (după data actualizării), până la REVIEW_MAX_PAGES pagini.
// complete = am citit sigur tot (doar atunci se pot șterge din baza noastră recenziile care nu mai există la Google):
// „0 recenzii” doar dacă Google o spune (totalReviewCount: 0), iar o listă doar dacă nu e mai scurtă decât totalul.
// `{}` poate fi și un răspuns incomplet, deci nu șterge nimic (reviews/sync păstrează ce avem).
export async function listReviews(accessToken: string, location: string, fetchImpl: Fetch = fetch): Promise<GbpResult<ReviewPage>> {
  if (!isLocationName(location)) return { ok: false, error: "not_found", status: 0, reason: "" };
  const rows: ReviewRow[] = [];
  let token = "";
  let seen = 0;
  let total: number | null = null;
  let average: number | null = null;
  for (let page = 0; page < REVIEW_MAX_PAGES; page++) {
    const q = new URLSearchParams({ pageSize: String(REVIEW_PAGE_SIZE), orderBy: "updateTime desc" });
    if (token) q.set("pageToken", token);
    const r = await call<{ reviews?: RawReview[]; nextPageToken?: unknown; totalReviewCount?: unknown; averageRating?: unknown }>(
      `${V4_BASE}/${location}/reviews?${q}`, accessToken, fetchImpl);
    if (!r.ok) return r;
    if (badList(r.data.reviews)) return badBody(200);
    for (const raw of r.data.reviews ?? []) {
      const m = mapReview(raw);
      if (m && !rows.some((x) => x.google_review_id === m.google_review_id)) rows.push(m);
    }
    if (typeof r.data.totalReviewCount === "number" && r.data.totalReviewCount >= 0) total = Math.floor(r.data.totalReviewCount);
    if (typeof r.data.averageRating === "number" && r.data.averageRating >= 0 && r.data.averageRating <= 5) average = Math.round(r.data.averageRating * 100) / 100;
    const got = r.data.reviews?.length ?? 0;
    seen += got;
    token = pageToken(r.data.nextPageToken);
    // Nu e completă nici lista cu un nextPageToken pe care nu-l putem folosi, nici cea cu o ultimă pagină goală
    if (!token) {
      const complete = !r.data.nextPageToken && (total === null ? got > 0 : seen >= total && (got > 0 || total === 0));
      return { ok: true, data: { rows, complete, total, average, oldest: oldestRead(rows) } };
    }
  }
  return { ok: true, data: { rows, complete: false, total, average, oldest: oldestRead(rows) } };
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
