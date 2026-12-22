// Rutele /api/google/*: ce rămâne și ce se șterge la erori, reîncercare, schimbarea locației, deconectare. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { captureLogs, fakeBackend, json, post, signIn } from "./route-harness.mjs";

const { POST: sync } = await import("../app/api/google/reviews/sync/route.ts");
const { POST: pickLocation } = await import("../app/api/google/locations/route.ts");
const { POST: disconnect } = await import("../app/api/google/disconnect/route.ts");
const { encryptSecret, tokenKey } = await import("../lib/token-crypto.ts");
const { forgetAccessToken } = await import("../lib/google-server.ts");

const LOC = "accounts/1/locations/2", LOC2 = "accounts/1/locations/3";
const enc = (s, id) => encryptSecret(s, tokenKey(), `google_tokens:${id}`);
function token(id, over = {}) {
  forgetAccessToken(id);
  return {
    business_id: id, refresh_token_enc: enc("refresh-secret", id), access_token_enc: enc("access-secret", id),
    expires_at: new Date(Date.now() + 3_600_000).toISOString(), location_name: LOC, sync_started_at: null, reviews_synced_at: null,
    google_email: "owner@example.test", ...over,
  };
}
const review = (id, loc = LOC) => ({ business_id: id, google_review_id: "old", location_name: loc, synced_at: "2026-01-01T00:00:00.000Z" });
const reviewsOk = () => json({ reviews: [{ reviewId: "new", starRating: "FIVE" }], totalReviewCount: 1, averageRating: 5 });
const run = async (route, path, body) => {
  const { result, log } = await captureLogs(() => route(post(path, body)));
  return { status: result.status, body: await result.json(), log };
};
const SYNC = "/api/google/reviews/sync";

test("token refresh: only invalid_grant deletes the connection and the synced reviews", async () => {
  signIn("b1");
  const cases = [
    [() => json({ error: "invalid_client", error_description: "secret text" }, 401), "google_failed"],
    [() => json({ error: "invalid_request" }, 400), "google_failed"],
    [() => new Response("<html>", { status: 400 }), "google_failed"],
    [() => json(null, 401), "google_failed"],
    [() => json({ error: "internal_failure" }, 500), "google_failed"],
    [() => json({ error: "invalid_grant" }, 503), "google_failed"],
    [() => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); }, "timeout"],
  ];
  for (const [google, error] of cases) {
    const db = fakeBackend({ tables: { google_tokens: [token("b1", { expires_at: null })], google_reviews: [review("b1")] }, google });
    const r = await run(sync, SYNC);
    assert.equal(r.status, 502);
    assert.equal(r.body.error, error);
    assert.equal(db.tables.google_tokens.length, 1);
    assert.equal(db.tables.google_reviews.length, 1);
    assert.doesNotMatch(r.log, /secret|description/);
  }
  const gone = fakeBackend({ tables: { google_tokens: [token("b1", { expires_at: null })], google_reviews: [review("b1")] }, google: () => json({ error: "invalid_grant" }, 400) });
  const r = await run(sync, SYNC);
  assert.equal(r.body.error, "reconnect");
  assert.deepEqual([gone.tables.google_tokens.length, gone.tables.google_reviews.length], [0, 0]);
});

test("a failed sync frees the slot: an immediate retry really loads the reviews", async () => {
  signIn("b1");
  let up = false;
  const db = fakeBackend({ tables: { google_tokens: [token("b1")], google_reviews: [] }, google: () => (up ? reviewsOk() : json({}, 503)) });
  assert.equal((await run(sync, SYNC)).body.ok, false);
  assert.equal(db.tables.google_tokens[0].sync_started_at, null);
  up = true;
  const again = await run(sync, SYNC);
  assert.deepEqual([again.body.ok, again.body.skipped, again.body.count], [true, undefined, 1]);
  assert.equal(db.tables.google_reviews.length, 1);
  // După o reușită pauza de un minut rămâne
  assert.equal((await run(sync, SYNC)).body.skipped, true);
});

test("concurrent syncs: one reaches Google; a failure does not free a slot taken by another sync", async () => {
  signIn("b1");
  let db = fakeBackend({ tables: { google_tokens: [token("b1")], google_reviews: [] }, google: reviewsOk });
  const both = await Promise.all([sync(post(SYNC)), sync(post(SYNC))]);
  assert.equal((await Promise.all(both.map((r) => r.json()))).filter((b) => b.skipped).length, 1);
  assert.equal(db.calls.length, 1);

  const other = "2099-01-01T00:00:00.000Z";
  db = fakeBackend({ tables: { google_tokens: [token("b1")], google_reviews: [] }, google: () => { db.tables.google_tokens[0].sync_started_at = other; return json({}, 503); } });
  await run(sync, SYNC);
  assert.equal(db.tables.google_tokens[0].sync_started_at, other);
});

test("changing the location: the new one syncs at once, despite the old location's cooldown", async () => {
  signIn("b1");
  const google = (url) => url.includes("/v4/") ? reviewsOk()
    : url.includes("/accounts?") ? json({ accounts: [{ name: "accounts/1" }] })
    : json({ locations: [{ name: "locations/2", title: "A" }, { name: "locations/3", title: "B" }] });
  const db = fakeBackend({ tables: { google_tokens: [token("b1", { sync_started_at: new Date().toISOString() })], google_reviews: [review("b1")] }, google });
  assert.equal((await run(sync, SYNC)).body.skipped, true);
  assert.equal((await run(pickLocation, "/api/google/locations", { location: LOC2 })).body.ok, true);
  assert.equal((await run(sync, SYNC)).body.count, 1);
  assert.deepEqual(db.tables.google_reviews.map((r) => r.location_name), [LOC2]);
  // Panoul: altă locație = componentă nouă, deci sincronizarea automată pornește din nou
  assert.match(readFileSync(new URL("../app/dashboard/DashboardClient.tsx", import.meta.url), "utf8"), /<GoogleReviews key=\{gconn\.location\.name\}/);
});

test("disconnect: the Google grant is revoked only when no other business uses the same account", async () => {
  signIn("b1");
  const revoked = (db) => db.calls.filter((u) => u.includes("/revoke")).length;
  const tables = () => ({ google_tokens: [token("b1"), token("b2")], google_reviews: [review("b1"), review("b2")] });
  let db = fakeBackend({ tables: tables(), google: () => json({}) });
  assert.equal((await run(disconnect, "/api/google/disconnect")).body.ok, true);
  assert.equal(revoked(db), 0);
  assert.deepEqual([db.tables.google_tokens, db.tables.google_reviews].map((t) => t.map((r) => r.business_id)), [["b2"], ["b2"]]);

  for (const others of [[], [token("b2", { google_email: "other@example.test" })]]) {
    db = fakeBackend({ tables: { google_tokens: [token("b1"), ...others], google_reviews: [] }, google: () => json({}) });
    await run(disconnect, "/api/google/disconnect");
    assert.equal(revoked(db), 1);
    assert.equal(db.tables.google_tokens.length, others.length);
  }
});
