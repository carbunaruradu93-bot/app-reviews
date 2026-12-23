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
    updated_at: "2026-12-01T00:00:00.000Z",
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

test("sync: an unreadable or contradictory Google answer keeps the synced reviews", async () => {
  signIn("b1");
  const cut = () => new Response('{"reviews":[{"reviewId":"new","starRa', { status: 200 });
  const hung = () => ({ ok: true, status: 200, json: async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); } });
  for (const [google, error] of [[() => new Response("<html>oops</html>", { status: 200 }), "google_failed"], [cut, "google_failed"],
    [() => json(null), "google_failed"], [() => json({ reviews: "x" }), "google_failed"], [hung, "timeout"]]) {
    const db = fakeBackend({ tables: { google_tokens: [token("b1")], google_reviews: [review("b1")] }, google });
    const r = await run(sync, SYNC);
    assert.deepEqual([r.status, r.body.error], [502, error]);
    assert.equal(db.tables.google_reviews.length, 1);
    assert.equal(db.tables.google_tokens[0].sync_started_at, null, "the slot is free for a retry");
  }
  const failed = fakeBackend({ tables: { google_tokens: [token("b1")], google_reviews: [review("b1")] }, google: () => json({ error: { code: 500 } }) });
  assert.equal((await run(sync, SYNC)).status, 502);
  assert.equal(failed.tables.google_reviews.length, 1);
});

test("sync: no reviews in the answer empties the list only when Google says the total is 0", async () => {
  signIn("b1");
  const before = { review_count: 14, average_rating: 4.5, reviews_synced_at: "2026-12-01T00:00:00.000Z" };
  const go = async (answer, stored) => {
    const db = fakeBackend({ tables: { google_tokens: [token("b1", before)], google_reviews: stored }, google: () => json(answer) });
    const r = await run(sync, SYNC);
    const { review_count, average_rating, reviews_synced_at } = db.tables.google_tokens[0];
    return { ok: r.body.ok, complete: r.body.complete, left: db.tables.google_reviews.length, summary: { review_count, average_rating, reviews_synced_at } };
  };
  // `{}` sau un total care se contrazice: păstrăm recenziile, totalul, media și data ultimei actualizări
  for (const answer of [{}, { totalReviewCount: 9 }]) assert.deepEqual(await go(answer, [review("b1")]), { ok: true, complete: false, left: 1, summary: before });
  const zero = await go({ totalReviewCount: 0 }, [review("b1")]);
  assert.deepEqual([zero.complete, zero.left, zero.summary.review_count], [true, 0, 0]);
  // Locație nouă, fără recenzii: `{}` contează ca sincronizare făcută (panoul arată „nicio recenzie”)
  const fresh = await go({}, []);
  assert.deepEqual([fresh.ok, fresh.left], [true, 0]);
  assert.notEqual(fresh.summary.reviews_synced_at, before.reviews_synced_at);
});

test("a password reset session (ek_recovery) opens none of the /api/google/* routes", async () => {
  const { GET: locations } = await import("../app/api/google/locations/route.ts");
  const { PUT, DELETE } = await import("../app/api/google/reviews/reply/route.ts");
  const { GET: connect } = await import("../app/api/google/connect/route.ts");
  const { GET: callback } = await import("../app/api/google/callback/route.ts");
  const { NextRequest } = await import("next/server.js");
  const { makeMarker } = await import("../lib/recovery.ts");
  const { STATE_AAD, newOAuthState } = await import("../lib/google-oauth.ts");
  const SID = "3f1c2b9a-1d2e-4f5a-8b6c-7d8e9f0a1b2c", nowS = Date.now() / 1000;
  const st = newOAuthState("owner", "b1");
  const CALLBACK = `/api/google/callback?code=c&state=${st.state}`, goauth = `ek_goauth=${encryptSecret(JSON.stringify(st), tokenKey(), STATE_AAD)}`;
  const routes = [["sync", sync, SYNC], ["pick", pickLocation, "/api/google/locations"], ["disconnect", disconnect, "/api/google/disconnect"],
    ["list", locations, "/api/google/locations"], ["reply", PUT, "/api/google/reviews/reply"], ["unreply", DELETE, "/api/google/reviews/reply"],
    ["connect", connect, "/api/google/connect"], ["callback", callback, CALLBACK]];
  const db = () => fakeBackend({ tables: { google_tokens: [token("b1")], google_reviews: [review("b1")] }, google: () => json({}) });
  // în curs · expirată · cookie șters, dar JWT-ul spune „recovery”
  for (const [what, claims, marker] of [["active", { session_id: SID }, makeMarker(SID, nowS)], ["expired", { session_id: SID }, makeMarker(SID, nowS - 3600)], ["amr", { session_id: SID, amr: [{ method: "recovery" }] }, null]]) {
    signIn("b1", claims);
    for (const [name, route, path] of routes) {
      const b = db();
      const req = new NextRequest(post(path, { location: LOC2, reviewId: "old", comment: "x" }, { "x-forwarded-host": "localhost:3000", cookie: [marker && `ek_recovery=${marker}`, goauth].filter(Boolean).join("; ") }));
      const { result: r } = await captureLogs(() => route(req));
      if (name === "connect" || name === "callback") assert.equal(new URL(r.headers.get("location")).pathname, "/reset-password", `${name} ${what}`);
      else assert.deepEqual([r.status, (await r.json()).error], [403, "password_reset_pending"], `${name} ${what}`);
      assert.deepEqual([b.calls.length, b.tables.google_tokens.length, b.tables.google_reviews.length], [0, 1, 1], `${name} ${what}`);
    }
  }
  // Un cookie rămas de la o resetare veche nu blochează o autentificare normală
  signIn("b1", { session_id: SID, amr: [{ method: "password" }] });
  db();
  const old = makeMarker("aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", nowS);
  const { result } = await captureLogs(() => disconnect(new NextRequest(post("/api/google/disconnect", {}, { cookie: `ek_recovery=${old}` }))));
  assert.equal(result.status, 200);
});

test("sync racing with disconnect or a location change leaves no reviews behind", async () => {
  signIn("b1");
  const LOCS = (url) => url.includes("/v4/") ? reviewsOk() : url.includes("/accounts?") ? json({ accounts: [{ name: "accounts/1" }] })
    : json({ locations: [{ name: "locations/2", title: "A" }, { name: "locations/3", title: "B" }] });
  const other = { disconnect: () => disconnect(post("/api/google/disconnect")), location: () => pickLocation(post("/api/google/locations", { location: LOC2 })) };
  // Una dintre rute rulează complet înaintea fiecărei cereri spre baza de date a celeilalte, în ambele sensuri
  for (const [kind, order] of [["disconnect", "in sync"], ["disconnect", "around sync"], ["location", "in sync"], ["location", "around sync"]]) {
    const doSync = () => sync(post(SYNC));
    const [outer, inner] = order === "in sync" ? [doSync, other[kind]] : [other[kind], doSync];
    for (let at = 1; at <= 7; at++) {
      let n = 0, inside = false, ran = false;
      const db = fakeBackend({
        tables: { google_tokens: [token("b1")], google_reviews: [review("b1")] }, google: LOCS,
        onQuery: async () => {
          if (inside || ++n !== at) return;
          inside = ran = true;
          await inner();
          inside = false;
        },
      });
      await captureLogs(() => outer());
      if (!ran) continue;
      assert.deepEqual(db.tables.google_reviews.filter((r) => r.location_name === LOC), [], `${kind}, order ${order}, query ${at}`);
      assert.equal(db.tables.google_tokens.length, kind === "disconnect" ? 0 : 1);
    }
  }
});

test("a late answer for the old refresh token does not touch a connection made in the meantime", async () => {
  signIn("b1");
  for (const answer of [() => json({ error: "invalid_grant" }, 400), () => json({ access_token: "old-account-access", expires_in: 3600 })]) {
    let first = true;
    const fresh = token("b1", { access_token_enc: enc("new-access", "b1"), refresh_token_enc: enc("new-refresh", "b1"), updated_at: "2026-12-02T00:00:00.000Z" });
    const db = fakeBackend({
      tables: { google_tokens: [token("b1", { expires_at: null })], google_reviews: [review("b1")] },
      google: (url) => {
        if (!url.includes("oauth2")) return reviewsOk();
        if (first) { first = false; db.tables.google_tokens[0] = fresh; } // proprietarul a reconectat între timp
        return answer();
      },
    });
    await run(sync, SYNC);
    assert.equal(db.tables.google_tokens.length, 1);
    assert.equal(db.tables.google_tokens[0].access_token_enc, fresh.access_token_enc);
    assert.equal(db.tables.google_reviews.length >= 1, true);
  }
});

test("more than 200 reviews: one deleted at Google disappears, older ones we did not read stay", async () => {
  signIn("b1");
  const day = (n) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString();
  // 230 la Google (r229 = cea mai nouă), fără r200; citim r229 … r29
  const all = Array.from({ length: 230 }, (_, i) => 229 - i).filter((n) => n !== 200).map((n) => ({ reviewId: `r${n}`, starRating: "FIVE", updateTime: day(n) }));
  const page = (list) => (url) => { const off = Number(new URL(url).searchParams.get("pageToken") ?? 0); return json({ reviews: list.slice(off, off + 50), totalReviewCount: list.length, nextPageToken: off + 50 < list.length ? String(off + 50) : undefined }); };
  const old = (n) => ({ ...review("b1"), google_review_id: `r${n}`, update_time: day(n) });
  const run1 = async (list) => {
    const db = fakeBackend({ tables: { google_tokens: [token("b1")], google_reviews: [old(200), old(5)] }, google: page(list) });
    assert.equal((await run(sync, SYNC)).body.complete, false);
    return db.tables.google_reviews.map((r) => r.google_review_id);
  };
  const ids = await run1(all);
  assert.deepEqual([ids.includes("r200"), ids.includes("r5"), ids.length], [false, true, 201]);
  // Ordine neașteptată de la Google: nu ștergem nimic
  assert.ok((await run1([all[1], all[0], ...all.slice(2)])).includes("r200"));
});
