// Google Business Profile API (lib/gbp-api.ts): locații, recenzii, răspunsuri, token nou. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  REPLY_MAX_BYTES, accessTokenFresh, cleanReply, deleteReply, isLocationName, isReviewId, listLocations,
  listReviews, mapLocation, mapReview, putReply, refreshAccessToken, splitTranslation,
} from "../lib/gbp-api.ts";

const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
// fetch fals: răspunsuri pe rând, după un predicat pe URL
const fake = (routes, seen = []) => async (url, init = {}) => {
  seen.push({ url: String(url), method: init.method ?? "GET", body: init.body, auth: init.headers?.Authorization });
  for (const [match, res] of routes) if (match(String(url), init)) return typeof res === "function" ? res(String(url), init) : res.clone();
  return json(404, { error: { status: "NOT_FOUND" } });
};

test("names: location and review ids are validated", () => {
  assert.ok(isLocationName("accounts/123/locations/456"));
  for (const bad of ["locations/456", "accounts/1/locations/2/reviews/3", "accounts/x/locations/2", "accounts/1/locations/2?x", "", null]) assert.ok(!isLocationName(bad), String(bad));
  assert.ok(isReviewId("AbC_-123"));
  for (const bad of ["", "a/b", "a b", "x".repeat(201), "../x"]) assert.ok(!isReviewId(bad), bad);
});

test("mapLocation builds the v4 name and a short address", () => {
  assert.deepEqual(mapLocation("accounts/1", { name: "locations/22", title: "Frizeria X", storefrontAddress: { addressLines: ["Str. Lungă 5", "et. 1"], locality: "Brașov" } }),
    { name: "accounts/1/locations/22", title: "Frizeria X", address: "Str. Lungă 5, Brașov" });
  assert.equal(mapLocation("accounts/1", { name: "accounts/1/locations/22" }), null);
  assert.equal(mapLocation("bad", { name: "locations/22" }), null);
  assert.equal(mapLocation("accounts/1", { name: "locations/9" }).title, "locations/9");
});

test("listLocations walks every account, skips accounts without access", async () => {
  const seen = [];
  const f = fake([
    [(u) => u.startsWith("https://mybusinessaccountmanagement.googleapis.com/v1/accounts"), json(200, { accounts: [{ name: "accounts/1" }, { name: "accounts/2" }, { name: "evil" }] })],
    [(u) => u.includes("/v1/accounts/1/locations"), json(200, { locations: [{ name: "locations/10", title: "A" }, { name: "locations/10", title: "dup" }] })],
    [(u) => u.includes("/v1/accounts/2/locations"), json(403, { error: { status: "PERMISSION_DENIED" } })],
  ], seen);
  const r = await listLocations("at", f);
  assert.deepEqual(r, { ok: true, data: [{ name: "accounts/1/locations/10", title: "A", address: "" }] });
  assert.ok(seen.every((s) => s.auth === "Bearer at"));
  assert.ok(seen[1].url.includes("readMask=name%2Ctitle%2CstorefrontAddress"));
});

test("errors become fixed codes with HTTP status and Google reason only", async () => {
  const f = fake([[() => true, json(403, { error: { code: 403, message: "secret-ish text project 123", status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } })]]);
  assert.deepEqual(await listLocations("at", f), { ok: false, error: "no_access", status: 403, reason: "PERMISSION_DENIED/SERVICE_DISABLED" });
  assert.equal((await listLocations("at", fake([[() => true, json(401, {})]]))).error, "reconnect");
  assert.equal((await listLocations("at", fake([[() => true, json(429, {})]]))).error, "rate_limited");
  assert.equal((await listLocations("at", fake([[() => true, json(500, "x")]]))).error, "google_failed");
  const boom = async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); };
  assert.equal((await listLocations("at", boom)).error, "timeout");
});

test("mapReview: stars, anonymous reviewers, missing text, reply", () => {
  const row = mapReview({ reviewId: "r1", reviewer: { displayName: "Ana" }, starRating: "FOUR", comment: " Super! ", createTime: "2026-12-01T10:00:00Z",
    updateTime: "2026-12-02T10:00:00.123456Z", reviewReply: { comment: "Mulțumim!", updateTime: "2026-12-03T09:00:00Z" } });
  assert.deepEqual(row, { google_review_id: "r1", reviewer_name: "Ana", rating: 4, comment: "Super!", comment_translation: null, review_time: "2026-12-01T10:00:00.000Z",
    update_time: "2026-12-02T10:00:00.123Z", reply_text: "Mulțumim!", replied_at: "2026-12-03T09:00:00.000Z" });
  const anon = mapReview({ reviewId: "r2", reviewer: { displayName: "Hidden", isAnonymous: true }, starRating: "ONE" });
  assert.equal(anon.reviewer_name, null); assert.equal(anon.comment, null); assert.equal(anon.reply_text, null); assert.equal(anon.replied_at, null);
  assert.equal(mapReview({ reviewId: "r3", starRating: "STAR_RATING_UNSPECIFIED" }), null);
  assert.equal(mapReview({ reviewId: "bad/id", starRating: "FIVE" }), null);
  const long = mapReview({ reviewId: "r4", starRating: "FIVE", comment: "a".repeat(9999) + "😀" + "b".repeat(50) });
  assert.ok(long.comment.length <= 10_000 && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(long.comment), "cut without a lone surrogate");
});

test("listReviews pages until the end (complete) or the page cap", async () => {
  const seen = [];
  const pages = (u) => {
    const tok = new URL(u).searchParams.get("pageToken");
    if (!tok) return json(200, { reviews: [{ reviewId: "a", starRating: "FIVE" }], nextPageToken: "p2", totalReviewCount: 3, averageRating: 4.666 });
    return json(200, { reviews: [{ reviewId: "b", starRating: "TWO" }, { reviewId: "a", starRating: "FIVE" }], totalReviewCount: 3, averageRating: 4.666 });
  };
  const r = await listReviews("at", "accounts/1/locations/2", fake([[(u) => u.startsWith("https://mybusiness.googleapis.com/v4/accounts/1/locations/2/reviews"), pages]], seen));
  assert.equal(r.ok, true);
  assert.deepEqual(r.data.rows.map((x) => x.google_review_id), ["a", "b"]);
  assert.equal(r.data.complete, true); assert.equal(r.data.total, 3); assert.equal(r.data.average, 4.67);
  assert.ok(seen[0].url.includes("pageSize=50") && seen[0].url.includes("orderBy=updateTime+desc"));
  const endless = fake([[() => true, () => json(200, { reviews: [], nextPageToken: "more" })]]);
  const capped = await listReviews("at", "accounts/1/locations/2", endless);
  assert.equal(capped.ok && capped.data.complete, false);
  assert.equal((await listReviews("at", "locations/2", endless)).error, "not_found");
});

test("cleanReply: trimmed, non-empty, at most 4096 UTF-8 bytes, no lone surrogates", () => {
  assert.equal(cleanReply("  Mulțumim!\r\nRevino  "), "Mulțumim!\nRevino");
  assert.equal(cleanReply("   "), null);
  assert.equal(cleanReply(42), null);
  assert.equal(cleanReply("a".repeat(REPLY_MAX_BYTES)).length, REPLY_MAX_BYTES);
  assert.equal(cleanReply("ă".repeat(2049)), null); // 4098 octeți
  assert.equal(cleanReply("ok\uD800"), "ok");
});

test("putReply / deleteReply hit the v4 reply resource; deleting a missing reply is fine", async () => {
  const seen = [];
  const f = fake([[(u, i) => i.method === "PUT", json(200, { comment: "Mulțumim!", updateTime: "2026-12-21T10:00:00Z" })],
    [(u, i) => i.method === "DELETE", json(404, { error: { status: "NOT_FOUND" } })]], seen);
  assert.deepEqual(await putReply("at", "accounts/1/locations/2", "r1", "Mulțumim!", f), { ok: true, data: { comment: "Mulțumim!", updateTime: "2026-12-21T10:00:00.000Z" } });
  assert.equal(seen[0].url, "https://mybusiness.googleapis.com/v4/accounts/1/locations/2/reviews/r1/reply");
  assert.deepEqual(JSON.parse(seen[0].body), { comment: "Mulțumim!" });
  assert.deepEqual(await deleteReply("at", "accounts/1/locations/2", "r1", f), { ok: true, data: {} });
  assert.equal(seen[1].method, "DELETE");
  assert.equal((await putReply("at", "accounts/1/locations/2", "../x", "hi", f)).error, "not_found");
  assert.equal(seen.length, 2, "an invalid id never reaches Google");
});

test("refreshAccessToken: new token, invalid_grant means reconnect", async () => {
  const seen = [];
  const ok = await refreshAccessToken({ refreshToken: "rt", clientId: "cid", clientSecret: "sec", fetchImpl: fake([[() => true, json(200, { access_token: "new", expires_in: 3599 })]], seen) });
  assert.deepEqual(ok, { ok: true, data: { accessToken: "new", expiresIn: 3599 } });
  assert.deepEqual(Object.fromEntries(new URLSearchParams(seen[0].body)), { grant_type: "refresh_token", refresh_token: "rt", client_id: "cid", client_secret: "sec" });
  assert.deepEqual(await refreshAccessToken({ refreshToken: "rt", clientId: "c", clientSecret: "s", fetchImpl: fake([[() => true, json(400, { error: "invalid_grant" })]]) }), { ok: false, error: "reconnect" });
  assert.deepEqual(await refreshAccessToken({ refreshToken: "rt", clientId: "c", clientSecret: "s", fetchImpl: fake([[() => true, json(503, {})]]) }), { ok: false, error: "google_failed", code: "http_503" });
  assert.deepEqual(await refreshAccessToken({ refreshToken: "rt", clientId: "c", clientSecret: "s", fetchImpl: fake([[() => true, json(401, { error: "invalid_client" })]]) }), { ok: false, error: "google_failed", code: "http_401/invalid_client" });
});

test("access token is reused only with more than a minute left", () => {
  const now = Date.parse("2026-12-21T10:00:00Z");
  assert.ok(accessTokenFresh("2026-12-21T10:05:00Z", now));
  assert.ok(!accessTokenFresh("2026-12-21T10:00:30Z", now));
  assert.ok(!accessTokenFresh(null, now));
  assert.ok(!accessTokenFresh("nope", now));
});

test("migration 014: Google review data stays server-only", async () => {
  const { readFile } = await import("node:fs/promises");
  const sql = (await readFile(new URL("../supabase/migrations/014_google_reviews_sync.sql", import.meta.url), "utf8"))
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").toLowerCase();
  assert.match(sql, /revoke all on table public\.google_reviews from public, anon, authenticated, service_role;/);
  assert.match(sql, /grant select, insert, update, delete on table public\.google_reviews to service_role;/);
  assert.doesNotMatch(sql, /grant [^;]* to [^;]*\b(anon|authenticated)\b/);
  assert.doesNotMatch(sql, /drop (table|column)|truncate|delete from/);
  // același format ca isLocationName / isReviewId
  assert.ok(sql.includes("'^accounts/[0-9]{1,30}/locations/[0-9]{1,30}$'"));
  assert.ok(sql.includes("'^[a-za-z0-9_-]{1,200}$'"));
  assert.match(sql, /notify pgrst, 'reload schema';\s*$/);
});

test("splitTranslation / mapReview (BUG-009): original text shown, Google translation kept apart", () => {
  assert.deepEqual(splitTranslation("(Translated by Google) Great place\n\n(Original)\nLoc grozav"), { original: "Loc grozav", translation: "Great place" });
  assert.deepEqual(splitTranslation("Loc grozav, revin!\n\n(Translated by Google)\nGreat place, I'll be back!"),
    { original: "Loc grozav, revin!", translation: "Great place, I'll be back!" });
  assert.deepEqual(splitTranslation("Just text"), { original: "Just text", translation: null });
  // marcaj fără cealaltă parte: textul rămâne întreg
  assert.deepEqual(splitTranslation("(Translated by Google) only this"), { original: "(Translated by Google) only this", translation: null });
  assert.deepEqual(splitTranslation("(Translated by Google)\n\n(Original)\nOrig"), { original: "(Translated by Google)\n\n(Original)\nOrig", translation: null });
  assert.deepEqual(splitTranslation("(Translated by Google) x"), { original: "(Translated by Google) x", translation: null });
  // „(Original)” în textul clientului nu e marcajul: acela stă singur pe rând
  assert.deepEqual(splitTranslation("(Translated by Google) He said (Original) twice, nice\n\n(Original)\nA zis (Original) de două ori"),
    { original: "A zis (Original) de două ori", translation: "He said (Original) twice, nice" });
  const row = mapReview({ reviewId: "t1", starRating: "FIVE", comment: "(Translated by Google) Very good\n\n(Original)\nFoarte bun 👍" });
  assert.equal(row.comment, "Foarte bun 👍");
  assert.equal(row.comment_translation, "Very good");
  assert.equal(mapReview({ reviewId: "t2", starRating: "FIVE", comment: "Bun" }).comment_translation, null);
});

test("listLocations (BUG-009) follows nextPageToken for accounts and locations, accounts read in parallel", async () => {
  const seen = [];
  let inFlight = 0; let maxInFlight = 0;
  const slow = (body) => async () => { inFlight++; maxInFlight = Math.max(maxInFlight, inFlight); await new Promise((r) => setTimeout(r, 20)); inFlight--; return json(200, body); };
  const f = fake([
    [(u) => u.startsWith("https://mybusinessaccountmanagement.googleapis.com/v1/accounts?") && !u.includes("pageToken"),
      json(200, { accounts: [{ name: "accounts/1" }, { name: "accounts/2" }, { name: "accounts/3" }], nextPageToken: "acc2" })],
    [(u) => u.includes("/v1/accounts?") && u.includes("pageToken=acc2"), json(200, { accounts: [{ name: "accounts/4" }, { name: "accounts/1" }] })],
    [(u) => u.includes("/v1/accounts/1/locations") && !u.includes("pageToken"), json(200, { locations: [{ name: "locations/10", title: "A" }], nextPageToken: "p2" })],
    [(u) => u.includes("/v1/accounts/1/locations") && u.includes("pageToken=p2"), json(200, { locations: [{ name: "locations/11", title: "B" }] })],
    [(u) => u.includes("/v1/accounts/2/locations"), slow({ locations: [{ name: "locations/20", title: "C" }] })],
    [(u) => u.includes("/v1/accounts/3/locations"), slow({ locations: [{ name: "locations/30", title: "D" }] })],
    [(u) => u.includes("/v1/accounts/4/locations"), json(403, { error: { status: "PERMISSION_DENIED" } })],
  ], seen);
  const r = await listLocations("at", f);
  assert.ok(r.ok);
  assert.deepEqual(r.data.map((l) => l.name), ["accounts/1/locations/10", "accounts/1/locations/11", "accounts/2/locations/20", "accounts/3/locations/30"]);
  assert.ok(maxInFlight >= 2, "accounts are fetched in parallel");
  assert.equal(seen.filter((s) => s.url.includes("accounts/1/locations")).length, 2);
});

test("a 2xx answer that is not readable JSON: an error when reading, a success when writing", async () => {
  const html = fake([[() => true, () => new Response("<html>", { status: 200 })]]);
  const loc = "accounts/1/locations/2", bad = { ok: false, error: "google_failed", status: 200, reason: "BAD_BODY" };
  assert.deepEqual(await listReviews("at", loc, html), bad);
  assert.deepEqual(await listLocations("at", html), bad);
  // Google a publicat / șters deja răspunsul: o eroare l-ar face pe proprietar să creadă că nu s-a publicat
  assert.deepEqual(await putReply("at", loc, "r1", "Mulțumim!", html), { ok: true, data: { comment: "Mulțumim!", updateTime: null } });
  assert.equal((await deleteReply("at", loc, "r1", html)).ok, true);
  // Pagina 2 coruptă: nu întoarcem o listă parțială ca și cum ar fi completă
  const page2 = fake([[(u) => u.includes("pageToken="), () => new Response("{", { status: 200 })],
    [() => true, () => json(200, { reviews: [{ reviewId: "a", starRating: "FIVE" }], nextPageToken: "p2" })]]);
  assert.deepEqual(await listReviews("at", loc, page2), bad);
  const longToken = fake([[() => true, () => json(200, { reviews: [{ reviewId: "a", starRating: "FIVE" }], nextPageToken: "x".repeat(3000) })]]);
  assert.equal((await listReviews("at", loc, longToken)).data.complete, false);
});

test("listReviews is complete only when nothing can be missing", async () => {
  const read = async (...pages) => {
    let n = 0;
    const r = await listReviews("at", "accounts/1/locations/2", async () => json(200, pages[Math.min(n++, pages.length - 1)]));
    return r.ok ? r.data.complete : r.reason;
  };
  const a = { reviewId: "a", starRating: "FIVE" }, b = { reviewId: "b", starRating: "ONE" };
  assert.equal(await read({ reviews: [a, b], totalReviewCount: 2 }), true);
  assert.equal(await read({ reviews: [a] }), true); // fără total: lista nu e goală și nu mai are pagini
  assert.equal(await read({ totalReviewCount: 0 }), true);
  assert.equal(await read({}), false);
  assert.equal(await read({ reviews: [], totalReviewCount: 3 }), false);
  assert.equal(await read({ reviews: [a], totalReviewCount: 5 }), false); // mai puține decât totalul
  assert.equal(await read({ reviews: [a], nextPageToken: "p2" }, {}), false); // ultima pagină goală
  assert.equal(await read({ error: { code: 500, status: "INTERNAL" } }), "BAD_BODY");
});
