// app/api/track (F07): IP-ul clientului, limita per fereastră și validarea cererii. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clientIp, ipKey, ipLimitKey, normalizeIp } from "../lib/client-ip.ts";
import { windowLimiter } from "../lib/rate-limit.ts";
import { FUNNEL_KINDS, parseTrackBody, sameOriginOk, trackContentTypeOk, TRACK_MAX_BODY_BYTES } from "../lib/track-input.ts";
import { SLUG_PATTERN } from "../lib/slug.ts";
import { signTrackTicket, trackTicketKey, TRACK_TICKET_TTL_MS, verifyTrackTicket } from "../lib/track-ticket.ts";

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
  assert.deepEqual(p({ slug: "frizeria-k3x9", kind: "google_click", t: "abc.1.x" }), { slug: "frizeria-k3x9", kind: "google_click", ticket: "abc.1.x" });
  assert.deepEqual(p({ slug: "frizeria-k3x9", kind: "view", t: "" }), { slug: "frizeria-k3x9", kind: "view" });
  assert.deepEqual(p({ slug: "frizeria-k3x9", kind: "view", t: null }), { slug: "frizeria-k3x9", kind: "view" });
  assert.equal(p({ slug: "frizeria-k3x9", kind: "view", t: 5 }), null);
  assert.equal(p({ slug: "frizeria-k3x9", kind: "view", t: "x".repeat(201) }), null);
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

test("sameOriginOk (SEC-002): same origin passes; other sites and requests with neither header are refused", () => {
  assert.ok(sameOriginOk(h({ host: "e-kudos.com", origin: "https://e-kudos.com", "sec-fetch-site": "same-origin" })));
  assert.ok(sameOriginOk(h({ host: "localhost:3000", origin: "http://localhost:3000" })));
  assert.ok(sameOriginOk(h({ host: "e-kudos.com", "sec-fetch-site": "same-origin" }))); // fără Origin
  assert.ok(!sameOriginOk(h({ host: "e-kudos.com" }))); // curl simplu: niciun antet de browser
  assert.ok(!sameOriginOk(h({ host: "e-kudos.com", "sec-fetch-site": "none" })));
  assert.ok(!sameOriginOk(h({ host: "e-kudos.com", "sec-fetch-site": "same-origin", origin: "https://evil.com" })));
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

test("ipLimitKey (SEC-004): IPv6 grouped by /64, mapped IPv4 unwrapped, odd input kept whole", () => {
  assert.equal(ipLimitKey("203.0.113.7"), "203.0.113.7");
  assert.equal(ipLimitKey("::ffff:192.0.2.1"), "192.0.2.1");
  assert.equal(ipLimitKey("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(ipLimitKey("2001:db8:0:0:ffff::9"), "2001:db8:0:0::/64"); // același /64
  assert.equal(ipLimitKey("2001:0db8:00ab:0001:1:2:3:4"), "2001:db8:ab:1::/64");
  assert.notEqual(ipLimitKey("2001:db8:0:1::1"), ipLimitKey("2001:db8:0:2::1"));
  assert.equal(ipLimitKey("2001:db8::1::2"), "2001:db8::1::2");
  assert.equal(ipKey(h({ "x-real-ip": "2001:DB8::abcd" })), "2001:db8:0:0::/64");
  assert.equal(ipKey(h({ "x-real-ip": "2001:db8::1" })), ipKey(h({ "x-real-ip": "2001:db8::2" })));
});

test("track ticket (SEC-002): valid for its slug and 2 h, rejects forgeries, other slugs, expiry and junk", () => {
  const key = trackTicketKey({ TRACK_TICKET_SECRET: "test-secret" });
  const now = 1_800_000_000_000;
  const tk = signTrackTicket(key, "frizeria-k3x9", now, "abcdefghijklmnop");
  assert.equal(verifyTrackTicket(key, "frizeria-k3x9", tk, now), "abcdefghijklmnop");
  assert.equal(verifyTrackTicket(key, "Frizeria-K3X9", tk, now + 1000), "abcdefghijklmnop"); // slug lowercase
  assert.equal(verifyTrackTicket(key, "alta-afacere", tk, now), null);
  assert.equal(verifyTrackTicket(key, "frizeria-k3x9", tk, now + TRACK_TICKET_TTL_MS), null); // expirat
  const other = trackTicketKey({ TRACK_TICKET_SECRET: "other" });
  assert.equal(verifyTrackTicket(other, "frizeria-k3x9", tk, now), null);
  const [n, exp, sig] = tk.split(".");
  // exp prelungit, nonce schimbat, semnătură modificată
  assert.equal(verifyTrackTicket(key, "frizeria-k3x9", `${n}.${Number(exp) + 1}.${sig}`, now), null);
  assert.equal(verifyTrackTicket(key, "frizeria-k3x9", `zzzzzzzzzzzzzzzz.${exp}.${sig}`, now), null);
  assert.equal(verifyTrackTicket(key, "frizeria-k3x9", `${n}.${exp}.${sig.slice(0, -2)}AA`, now), null);
  // exp prea departe în viitor (semnat de altcineva cu TTL mai mare) — refuzat
  const far = signTrackTicket(key, "frizeria-k3x9", now + TRACK_TICKET_TTL_MS, "abcdefghijklmnop");
  assert.equal(verifyTrackTicket(key, "frizeria-k3x9", far, now - 1), null);
  for (const bad of [undefined, null, 5, "", "a.b", "a.b.c.d", `${n}.${exp}`, "x".repeat(201), `${n}.-1.${sig}`, `${n}.1e20.${sig}`]) {
    assert.equal(verifyTrackTicket(key, "frizeria-k3x9", bad, now), null, String(bad));
  }
  // Nonce-uri aleatorii diferite pentru fiecare pagină
  assert.notEqual(signTrackTicket(key, "frizeria-k3x9", now).split(".")[0], signTrackTicket(key, "frizeria-k3x9", now).split(".")[0]);
});

test("trackTicketKey: own secret, else derived from the service role key, fail-closed in production", () => {
  const a = trackTicketKey({ TRACK_TICKET_SECRET: "s1" });
  const b = trackTicketKey({ SUPABASE_SERVICE_ROLE_KEY: "s1" });
  assert.ok(a && b && !a.equals(b)); // domenii separate, nici măcar același secret nu dă aceeași cheie
  assert.ok(!b.toString("hex").includes(Buffer.from("s1").toString("hex")));
  assert.ok(trackTicketKey({ SUPABASE_SERVICE_ROLE_KEY: '"s1"' }).equals(b)); // ghilimele din Vercel ignorate
  assert.equal(trackTicketKey({ VERCEL_ENV: "production" }), null);
  assert.ok(trackTicketKey({ VERCEL_ENV: "preview" }));
  assert.ok(trackTicketKey({}));
});

test("track route: google_click needs a valid ticket, separate in-memory caps per event", () => {
  const src = readFileSync(new URL("../app/api/track/route.ts", import.meta.url), "utf8");
  assert.match(src, /if \(!sameOriginOk\(req\.headers\)\) return fail\("forbidden", 403\)/);
  assert.match(src, /input\.kind === "google_click"[\s\S]*checkTrackTicket\(input\.slug, input\.ticket\)[\s\S]*fail\("forbidden", 403\)/);
  assert.match(src, /view: windowLimiter\(120, 60_000\), google_click: windowLimiter\(60, 60_000\)/);
  const page = readFileSync(new URL("../app/r/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /trackTicket=\{issueTrackTicket\(slug\)\}/);
});

test("migrations 015/016: per-kind caps in track_event, service_role only; concurrent index on its own", () => {
  const m015 = readFileSync(new URL("../supabase/migrations/015_track_event_split_caps.sql", import.meta.url), "utf8");
  assert.match(m015, /v_cap := case p_kind when 'google_click' then 60 else 120 end;/);
  assert.match(m015, /where business_id = v_biz and kind = p_kind and created_at > now\(\) - interval '1 minute'/);
  assert.match(m015, /revoke execute on function public\.track_event\(text, text\) from anon, authenticated;/);
  assert.match(m015, /grant execute on function public\.track_event\(text, text\) to service_role;/);
  assert.doesNotMatch(m015, /grant execute on function public\.track_event\(text, text\) to (anon|authenticated)/);
  assert.match(m015, /notify pgrst, 'reload schema';/);
  const m016 = readFileSync(new URL("../supabase/migrations/016_funnel_events_business_created_idx.sql", import.meta.url), "utf8");
  const code = m016.split("\n").filter((l) => !l.startsWith("--")).join("\n");
  assert.match(code, /create index concurrently if not exists funnel_events_business_created_idx\s+on public\.funnel_events \(business_id, created_at desc\);/);
  assert.doesNotMatch(code, /\b(begin|commit)\b/i); // CONCURRENTLY nu merge într-o tranzacție
});
