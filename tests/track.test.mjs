// app/api/track (F07): IP-ul clientului, limita per fereastră și validarea cererii. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clientIp, ipKey, normalizeIp } from "../lib/client-ip.ts";
import { windowLimiter } from "../lib/rate-limit.ts";
import { FUNNEL_KINDS, parseTrackBody, sameOriginOk, trackContentTypeOk, TRACK_MAX_BODY_BYTES } from "../lib/track-input.ts";
import { SLUG_PATTERN } from "../lib/slug.ts";

const h = (o) => ({ get: (k) => o[k.toLowerCase()] ?? null });

test("clientIp prefers x-real-ip, falls back to the first valid x-forwarded-for entry", () => {
  assert.equal(clientIp(h({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1, 10.0.0.1" })), "203.0.113.7");
  assert.equal(clientIp(h({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" })), "198.51.100.1");
  assert.equal(clientIp(h({ "x-forwarded-for": " 198.51.100.1 " })), "198.51.100.1");
  assert.equal(clientIp(h({ "x-real-ip": "garbage", "x-forwarded-for": "unknown, 198.51.100.2" })), "198.51.100.2");
  assert.equal(clientIp(h({ "x-real-ip": "2001:DB8::1" })), "2001:db8::1");
  assert.equal(clientIp(h({ "x-forwarded-for": "[2001:db8::2]:443" })), "2001:db8::2");
  assert.equal(clientIp(h({ "x-forwarded-for": "198.51.100.3:5678" })), "198.51.100.3");
  assert.equal(clientIp(h({ "x-real-ip": "::ffff:192.0.2.1" })), "::ffff:192.0.2.1");
});

test("clientIp: malformed, empty or missing headers give null; ipKey gives a shared fallback", () => {
  for (const o of [{}, { "x-real-ip": "" }, { "x-real-ip": "   " }, { "x-forwarded-for": "," },
    { "x-forwarded-for": "not-an-ip" }, { "x-real-ip": "999.1.1.1" }, { "x-real-ip": "1.2.3" },
    { "x-real-ip": "<script>" }, { "x-real-ip": "1".repeat(100) }, { "x-real-ip": "1.2.3.4; DROP" }]) {
    assert.equal(clientIp(h(o)), null, JSON.stringify(o));
  }
  assert.equal(ipKey(h({})), "unknown");
  assert.equal(normalizeIp(undefined), null);
});

test("windowLimiter: limit per key inside the window, reset after it", () => {
  const lim = windowLimiter(3, 1000);
  assert.deepEqual([1, 2, 3, 4].map(() => lim("a", 0)), [false, false, false, true]);
  assert.equal(lim("b", 0), false); // alt key, alt contor
  assert.equal(lim("a", 1000), false); // fereastră nouă
});

test("parseTrackBody: event allowlist, slug format, extra fields stripped", () => {
  assert.deepEqual(FUNNEL_KINDS, ["view", "google_click"]);
  const p = (o) => parseTrackBody(JSON.stringify(o), SLUG_PATTERN);
  assert.deepEqual(p({ slug: "frizeria-stefan-k3x9", kind: "view" }), { slug: "frizeria-stefan-k3x9", kind: "view" });
  assert.deepEqual(p({ slug: "Frizeria-Stefan-K3X9", kind: "google_click", extra: 1, __proto__x: "y", ip: "1.2.3.4" }),
    { slug: "frizeria-stefan-k3x9", kind: "google_click" });
  for (const bad of [
    { slug: "frizeria-k3x9", kind: "rating" }, { slug: "frizeria-k3x9", kind: "VIEW" }, { slug: "frizeria-k3x9" },
    { slug: "frizeria-k3x9", kind: ["view"] }, { kind: "view" }, { slug: 5, kind: "view" }, { slug: "", kind: "view" },
    { slug: "-bad-", kind: "view" }, { slug: "a b", kind: "view" }, { slug: "x/../y", kind: "view" },
    { slug: "ab", kind: "view" }, { slug: "a".repeat(61), kind: "view" }, { slug: "a".repeat(121), kind: "view" },
    { slug: "ștefan-k3x9", kind: "view" }, { slug: "frizeria\u0000-k3x9", kind: "view" }, { slug: "\ud800ab", kind: "view" },
  ]) {
    assert.equal(p(bad), null, JSON.stringify(bad));
  }
  for (const raw of ["", "null", "[]", '["view"]', "1", '"view"', "{", "{'slug':1}",
    JSON.stringify({ slug: "frizeria-k3x9", kind: "view", pad: "x".repeat(TRACK_MAX_BODY_BYTES) })]) {
    assert.equal(parseTrackBody(raw, SLUG_PATTERN), null, raw.slice(0, 40));
  }
  assert.equal(TRACK_MAX_BODY_BYTES, 2048);
});

test("trackContentTypeOk: JSON and sendBeacon text/plain only", () => {
  for (const ok of [null, "application/json", "application/json; charset=utf-8", "text/plain;charset=UTF-8", "TEXT/PLAIN"]) {
    assert.ok(trackContentTypeOk(ok), String(ok));
  }
  for (const bad of ["application/x-www-form-urlencoded", "multipart/form-data; boundary=x", "text/html", "application/xml"]) {
    assert.ok(!trackContentTypeOk(bad), bad);
  }
});

test("sameOriginOk: same origin passes, other sites are refused, missing headers tolerated", () => {
  assert.ok(sameOriginOk(h({ host: "e-kudos.com", origin: "https://e-kudos.com", "sec-fetch-site": "same-origin" })));
  assert.ok(sameOriginOk(h({ host: "localhost:3000", origin: "http://localhost:3000" })));
  assert.ok(sameOriginOk(h({ host: "e-kudos.com" }))); // browser vechi, fără Origin / Sec-Fetch-Site
  assert.ok(sameOriginOk(h({ host: "internal", "x-forwarded-host": "e-kudos.com", origin: "https://e-kudos.com" })));
  assert.ok(!sameOriginOk(h({ host: "e-kudos.com", origin: "https://evil.com" })));
  assert.ok(!sameOriginOk(h({ host: "e-kudos.com", origin: "https://e-kudos.com.evil.com" })));
  assert.ok(!sameOriginOk(h({ host: "e-kudos.com", "sec-fetch-site": "cross-site" })));
  assert.ok(!sameOriginOk(h({ host: "e-kudos.com", "sec-fetch-site": "same-site", origin: "https://mail.e-kudos.com" })));
  assert.ok(!sameOriginOk(h({ host: "e-kudos.com", origin: "null" })));
  assert.ok(!sameOriginOk(h({ origin: "https://e-kudos.com" }))); // fără host: nu putem compara
});

test("migration 012 revokes track_event from anon/authenticated and keeps service_role", () => {
  const sql = readFileSync(new URL("../supabase/migrations/012_lock_track_event.sql", import.meta.url), "utf8");
  assert.match(sql, /^-- ⚠ RUN ONLY AFTER Vercel deploy with \/api\/track is live/);
  assert.match(sql, /revoke execute on function public\.track_event\(text, text\) from anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.track_event\(text, text\) to service_role;/);
  assert.match(sql, /notify pgrst, 'reload schema';/);
  // 011 nu trebuie să blocheze track_event (pagina live îl apelează încă din browser până la deploy)
  const m011 = readFileSync(new URL("../supabase/migrations/011_consolidate_and_lock_businesses.sql", import.meta.url), "utf8");
  assert.doesNotMatch(m011, /revoke execute on function public\.track_event/);
  assert.match(m011, /grant execute on function public\.track_event\(text, text\) to anon, authenticated, service_role;/);
});
