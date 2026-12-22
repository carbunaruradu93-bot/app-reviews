// POST /api/feedback cu Turnstile pornit: biletul de vizită actualizează doar rândul lui. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { captureLogs, json, post } from "./route-harness.mjs";
import { VISIT_TTL_MS, signVisitTicket, verifyVisitTicket, visitKey } from "../lib/visit-ticket.ts";

process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "site";
process.env.TURNSTILE_SECRET_KEY = "ts-secret";
const { POST } = await import("../app/api/feedback/route.ts");

// submit_feedback / update_feedback_visit în memorie; migrated = false: migrarea 019 nu a fost rulată
function backend({ migrated = true } = {}) {
  const rows = new Map();
  let n = 0, checks = 0;
  globalThis.fetch = async (input, init) => {
    const u = String(input);
    if (u.includes("siteverify")) {
      checks++;
      const ok = new URLSearchParams(init.body).get("response") === "human";
      return json({ success: ok, action: "feedback", hostname: "e-kudos.com" });
    }
    const a = JSON.parse(init.body);
    const own = rows.get(a.p_id)?.slug === a.p_slug;
    if (own) rows.get(a.p_id).rating = a.p_rating;
    if (u.endsWith("/update_feedback_visit")) return migrated ? json(own ? a.p_id : null) : json({ code: "PGRST202", message: "not found" }, 404);
    if (own) return json(a.p_id);
    const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
    rows.set(id, { slug: a.p_slug, rating: a.p_rating });
    return json(id);
  };
  return { rows, checks: () => checks };
}
const save = async (b) => (await captureLogs(async () => { const r = await POST(post("/api/feedback", b)); return { status: r.status, ...(await r.json()) }; })).result;

test("ticket: bound to the business and to the row, expires", () => {
  const k = visitKey("s"), now = 1_000_000, t = signVisitTicket(k, "Shop-A", "id-1", now);
  assert.ok(verifyVisitTicket(k, "shop-a", "id-1", t, now));
  assert.ok(!verifyVisitTicket(k, "shop-b", "id-1", t, now));
  assert.ok(!verifyVisitTicket(k, "shop-a", "id-2", t, now));
  assert.ok(!verifyVisitTicket(k, "shop-a", null, t, now));
  assert.ok(!verifyVisitTicket(visitKey("x"), "shop-a", "id-1", t, now));
  assert.ok(!verifyVisitTicket(k, "shop-a", "id-1", t, now + VISIT_TTL_MS));
});

for (const migrated of [true, false]) {
  test(`one ticket never creates extra rows, on any business (migration 019 ${migrated ? "run" : "not run"})`, async () => {
    const db = backend({ migrated });
    assert.equal((await save({ slug: "shop-a", rating: 4 })).status, 403);
    const first = await save({ slug: "shop-a", rating: 1, captcha: "human" });
    assert.equal(first.ok, true);
    const { id, visit } = first;

    // Aceeași vizită: 1★ → 5★ fără altă verificare, același rând
    const checks = db.checks();
    for (const rating of [2, 3, 4, 5]) assert.equal((await save({ slug: "shop-a", rating, id, visit })).id, id);
    assert.equal(db.checks(), checks);
    assert.deepEqual([...db.rows.values()], [{ slug: "shop-a", rating: 5 }]);

    // Altă afacere / alt id: refuzat
    assert.equal((await save({ slug: "shop-b", rating: 1, id, visit })).error, "captcha");
    assert.equal((await save({ slug: "shop-a", rating: 1, id: id.replace(/.$/, "9"), visit })).error, "captcha");
    assert.equal(db.rows.size, 1);

    // Rândul șters de proprietar: biletul nu mai poate umple afacerea. Fără 019 trece cel mult un rând.
    db.rows.clear();
    for (let i = 0; i < 5; i++) await save({ slug: "shop-a", rating: 1, id, visit });
    assert.equal(db.rows.size, migrated ? 0 : 1);
    // Un client real primește un rând nou după o verificare nouă
    assert.equal((await save({ slug: "shop-a", rating: 2, id, visit: null, captcha: "human" })).ok, true);
  });
}
