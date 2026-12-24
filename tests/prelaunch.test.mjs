// Poarta de dinaintea lansării: middleware.ts, lib/prelaunch.ts, lib/preview-cookie.ts, app/api/preview/*. npm test
import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server.js";
import { ORIGIN, captureLogs, json } from "./route-harness.mjs";
import { DEFAULT_LAUNCH_AT, configuredPin, gateMode, gateVerdict, launchDate, parseLaunchAt, retryAfterSeconds, unavailableMessage } from "../lib/prelaunch.ts";
import { PREVIEW_COOKIE, previewExpiry, signPreview, verifyPreview } from "../lib/preview-cookie.ts";
import { makeMarker } from "../lib/recovery.ts";

const { middleware, config } = await import("../middleware.ts");
const { POST: unlock } = await import("../app/api/preview/unlock/route.ts");
const { POST: lock } = await import("../app/api/preview/lock/route.ts");

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PIN = "482913";
const LAUNCH = Date.parse("2027-01-04T07:00:00Z"); // 09:00 în România
const DAY = 86_400_000;
const at = (ms) => mock.timers.setTime(ms);

mock.timers.enable({ apis: ["Date"], now: LAUNCH - 10 * DAY });
beforeEach(() => {
  at(LAUNCH - 10 * DAY);
  Object.assign(process.env, { PRELAUNCH_GATE: "auto", PREVIEW_PIN: PIN });
  delete process.env.LAUNCH_AT;
  delete process.env.PRELAUNCH_ALLOW_PUBLIC_R;
  globalThis.fetch = async (u) => { throw new Error(`unexpected request to ${u}`); };
});

// Cererea prin middleware → ce s-a decis
async function go(path, { cookie, method = "GET", headers = {} } = {}) {
  const r = await middleware(new NextRequest(ORIGIN + path, { method, headers: { ...headers, ...(cookie && { cookie }) } }));
  const rewrite = r.headers.get("x-middleware-rewrite");
  return {
    r, status: r.status, location: r.headers.get("location"), setCookie: r.headers.getSetCookie(),
    kind: rewrite ? `rewrite ${new URL(rewrite).pathname}` : r.headers.get("x-middleware-next") ? "next" : r.headers.get("location") ? "redirect" : "answer",
  };
}
const kind = async (path, opt) => (await go(path, opt)).kind;
const TEASER = "rewrite /lansare";
const preview = async (pin = PIN, expires = previewExpiry(LAUNCH, Date.now())) => `${PREVIEW_COOKIE}=${await signPreview(pin, expires)}`;
const enter = (pin, headers = {}) => unlock(new NextRequest(`${ORIGIN}/api/preview/unlock`, { method: "POST", body: new URLSearchParams(pin === undefined ? {} : { pin }), headers }));

// ---------- variabilele de mediu ----------
test("PRELAUNCH_GATE: missing = off, junk = auto (closed before the launch, open after it)", async () => {
  for (const v of [undefined, "", "  ", "off", " OFF "]) assert.equal(gateMode(v), "off", String(v));
  assert.deepEqual([gateMode("auto"), gateMode(" On "), gateMode("AUTO")], ["auto", "on", "auto"]);
  const { result, log } = await captureLogs(() => gateMode("true"));
  assert.equal(result, "auto");
  assert.match(log, /PRELAUNCH_GATE must be/);
});

test("LAUNCH_AT: offset, Romanian time without one (winter and summer), date only, junk falls back to the default", async () => {
  assert.equal(Date.parse(DEFAULT_LAUNCH_AT), LAUNCH);
  assert.equal(new Date(LAUNCH).getUTCDay(), 1, "Monday");
  const iso = (v) => new Date(parseLaunchAt(v)).toISOString();
  assert.equal(parseLaunchAt(undefined), LAUNCH);
  assert.equal(iso("2027-01-11T09:00:00+02:00"), "2027-01-11T07:00:00.000Z");
  assert.equal(iso("2027-01-11T09:00+0200"), "2027-01-11T07:00:00.000Z");
  assert.equal(iso("2027-01-11T09:00Z"), "2027-01-11T09:00:00.000Z");
  assert.equal(iso(" 2027-01-11T09:00 "), "2027-01-11T07:00:00.000Z");
  assert.equal(iso("2027-01-11 18:30"), "2027-01-11T16:30:00.000Z");
  assert.equal(iso("2027-07-01T09:00:00"), "2027-07-01T06:00:00.000Z");
  assert.equal(iso("2027-01-11"), "2027-01-11T07:00:00.000Z");
  const { log } = await captureLogs(() => { for (const v of ["mâine", "11.01.2027", "2027-13-45T09:00"]) assert.equal(parseLaunchAt(v), LAUNCH, v); });
  assert.match(log, /LAUNCH_AT is not a valid date/);
});

test("PREVIEW_PIN: 4 to 8 digits, anything else counts as missing", () => {
  assert.deepEqual(["1234", " 12345678 "].map(configuredPin), ["1234", "12345678"]);
  for (const v of [undefined, "", " ", "123", "123456789", "abcd", "12 34"]) assert.equal(configuredPin(v), null, String(v));
});

test("the date shown on the page and in the API answer follows LAUNCH_AT, in Romanian time", () => {
  assert.deepEqual(launchDate(LAUNCH, "ro"), { label: "4 ianuarie", weekday: "Luni", day: "4", month: "ianuarie", year: "2027" });
  assert.deepEqual(launchDate(LAUNCH, "en"), { label: "January 4", weekday: "Monday", day: "4", month: "January", year: "2027" });
  assert.equal(launchDate(Date.parse("2027-01-11T23:30:00Z"), "ro").label, "12 ianuarie");
  assert.equal(unavailableMessage(LAUNCH, LAUNCH - 1), "Launching on January 4, 2027");
  assert.equal(unavailableMessage(LAUNCH, LAUNCH), "Launching soon");
  assert.deepEqual([retryAfterSeconds(LAUNCH, LAUNCH - 1500), retryAfterSeconds(LAUNCH, LAUNCH)], [2, 3600]);
});

// ---------- poarta ----------
test("before LAUNCH_AT: every page is /lansare with 200 and no-store; noindex everywhere except /", async () => {
  for (const path of ["/", "/pricing", "/login", "/dashboard", "/dashboard/print", "/reset-password", "/auth/confirm?token_hash=x&type=recovery", "/auth/callback?code=x", "/r/test-abcd", "/anything", "/privacy.html", "/lansare/x", "/preview"]) {
    const { r, status, kind, location } = await go(path);
    assert.deepEqual([kind, status, location, r.headers.get("cache-control")], [TEASER, 200, null, "no-store, max-age=0, must-revalidate"], path);
    assert.equal(r.headers.get("x-robots-tag"), path === "/" ? null : "noindex, nofollow", path);
  }
  assert.equal(await kind("/", { method: "HEAD" }), TEASER);
});

test("before LAUNCH_AT: the API answers 503 JSON with Retry-After, never HTML", async () => {
  for (const [path, method] of [["/api/google/connect", "GET"], ["/api/google/reviews/sync", "POST"], ["/api/feedback", "POST"], ["/api/track", "POST"], ["/api/notify", "POST"], ["/api/dev-login", "GET"], ["/api", "GET"], ["/auth/verify", "POST"], ["/auth/signout", "POST"]]) {
    const { r, status, kind } = await go(path, { method });
    assert.deepEqual([kind, status, r.headers.get("retry-after"), r.headers.get("cache-control")], ["answer", 503, String(10 * 86_400), "no-store, max-age=0, must-revalidate"], path);
    assert.match(r.headers.get("content-type"), /^application\/json/);
    assert.deepEqual(await r.json(), { error: "Launching on January 4, 2027" });
  }
});

test("at and after LAUNCH_AT traffic is normal; the last millisecond before it is still closed", async () => {
  at(LAUNCH - 1);
  assert.equal(await kind("/pricing"), TEASER);
  for (const now of [LAUNCH, LAUNCH + 1, LAUNCH + 30 * DAY]) {
    at(now);
    for (const p of ["/", "/pricing", "/login", "/r/test-abcd", "/api/feedback", "/api/google/connect"]) assert.equal(await kind(p), "next", p);
    assert.equal((await go("/dashboard")).location, `${ORIGIN}/login`, "the normal sign-in rule");
  }
});

test("LAUNCH_AT moves the gate; off opens it at any date; on closes it at any date", async () => {
  at(LAUNCH + DAY);
  process.env.LAUNCH_AT = "2027-01-11T09:00:00+02:00";
  assert.equal(await kind("/"), TEASER);
  assert.deepEqual(await (await go("/api/track", { method: "POST" })).r.json(), { error: "Launching on January 11, 2027" });
  delete process.env.LAUNCH_AT;
  process.env.PRELAUNCH_GATE = "on";
  assert.equal(await kind("/"), TEASER);
  assert.equal((await go("/api/track", { method: "POST" })).status, 503);
  for (const now of [LAUNCH - 10 * DAY, LAUNCH + DAY]) {
    at(now);
    for (const v of ["off", undefined]) {
      if (v) process.env.PRELAUNCH_GATE = v; else delete process.env.PRELAUNCH_GATE;
      for (const p of ["/", "/pricing", "/api/feedback", "/r/x", "/?preview=off"]) assert.equal(await kind(p), "next", `${v} ${p}`);
    }
  }
});

test("the allowlist stays open, every file in public/ included", async () => {
  const files = readdirSync(join(ROOT, "public"), { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name).slice(join(ROOT, "public").length));
  assert.ok(files.includes("/.well-known/security.txt"));
  for (const path of [...files, "/api/health", "/privacy", "/privacy/", "/terms", "/accessibility", "/lansare", "/acces", "/alerts/unsubscribe?token=x", "/api/alerts/unsubscribe?token=x",
    "/favicon.ico", "/icon.svg", "/opengraph-image", "/robots.txt", "/sitemap.xml", "/manifest.webmanifest", "/_next/static/x.js"]) assert.equal(await kind(path), "next", path);
  for (const path of ["/api/preview/unlock", "/api/preview/lock", "/api/alerts/unsubscribe"]) assert.equal(await kind(path, { method: "POST" }), "next", path);
  // Doar potriviri exacte: un nume asemănător nu trece
  for (const path of ["/privacyx", "/terms/x", "/api/health/x", "/api/preview", "/alerts", "/icon/x"]) assert.notEqual(gateVerdict(path, "GET", true), "pass", path);
});

test("PRELAUNCH_ALLOW_PUBLIC_R: /r/<slug> together with the routes it needs, nothing else", async () => {
  for (const v of [undefined, "false", "1", "yes"]) {
    if (v) process.env.PRELAUNCH_ALLOW_PUBLIC_R = v;
    assert.equal(await kind("/r/test-abcd"), TEASER, String(v));
    assert.equal((await go("/api/feedback", { method: "POST" })).status, 503);
  }
  process.env.PRELAUNCH_ALLOW_PUBLIC_R = "true";
  assert.equal(await kind("/r/test-abcd"), "next");
  for (const p of ["/api/feedback", "/api/track", "/api/notify"]) assert.equal(await kind(p, { method: "POST" }), "next", p);
  assert.equal(await kind("/"), TEASER);
  assert.equal(await kind("/dashboard"), TEASER);
  assert.equal((await go("/api/google/reviews/sync", { method: "POST" })).status, 503);
});

// ---------- PIN-ul ----------
test("unlock: without a valid PREVIEW_PIN nothing opens, not even with an empty PIN", async () => {
  for (const v of [undefined, "", "   ", "12", "abcdef"]) {
    if (v === undefined) delete process.env.PREVIEW_PIN; else process.env.PREVIEW_PIN = v;
    for (const given of [undefined, "", v ?? "undefined"]) {
      const { result: r, log } = await captureLogs(() => enter(given));
      assert.deepEqual([r.status, r.headers.getSetCookie()], [503, []], `${v} / ${given}`);
      assert.match(log, /PREVIEW_PIN is missing/);
      if (v) assert.ok(!log.includes(v) || !v.trim(), "the value is never logged");
    }
    assert.equal(await kind("/", { cookie: await preview("0000") }), TEASER);
  }
});

test("unlock: a wrong PIN gets a delayed generic 401 and no cookie", async () => {
  await Promise.all(["482914", "", undefined, "4829130", " 482913", "x".repeat(300)].map(async (pin) => {
    const t0 = performance.now();
    const r = await enter(pin);
    assert.ok(performance.now() - t0 >= 480, "delay");
    assert.deepEqual([r.status, r.headers.getSetCookie(), r.headers.get("location"), await r.json()], [401, [], null, { error: "invalid" }], String(pin));
  }));
  assert.equal((await enter("x".repeat(2000), { "content-length": "2004" })).status, 413);
});

test("unlock: the right PIN sets a signed HttpOnly cookie until January 5 and opens the real site", async () => {
  const r = await enter(PIN, { "x-forwarded-proto": "https" });
  assert.deepEqual([r.status, r.headers.get("location"), r.headers.get("cache-control")], [303, "/", "no-store"]);
  const [set] = r.headers.getSetCookie();
  assert.match(set, /^ek_preview=v1\.\d+\.[A-Za-z0-9_-]{43};/);
  assert.match(set, /Path=\/; Expires=Tue, 05 Jan 2027 07:00:00 GMT; Secure; HttpOnly; SameSite=lax$/i);
  assert.ok(!set.includes(PIN));
  assert.doesNotMatch((await enter(PIN)).headers.getSetCookie()[0], /Secure/, "http://localhost stays usable");

  const cookie = set.split(";")[0];
  for (const p of ["/", "/login", "/pricing", "/r/test-abcd", "/api/google/connect"]) assert.equal(await kind(p, { cookie }), "next", p);
  assert.equal(await kind("/api/feedback", { cookie, method: "POST" }), "next");
  assert.equal((await go("/dashboard/print", { cookie })).location, `${ORIGIN}/login?next=%2Fdashboard%2Fprint`, "the dashboard keeps its own sign-in");
});

test("a missing, forged, altered, expired or old-PIN cookie stays on /lansare", async () => {
  const good = await signPreview(PIN, previewExpiry(LAUNCH, Date.now()));
  const [v, exp, sig] = good.split(".");
  for (const bad of ["true", "1", "", PIN, `${v}.${exp}`, `${v}.${Number(exp) + 1}.${sig}`, `${v}.${exp}.${sig[0] === "A" ? "B" : "A"}${sig.slice(1)}`, `v2.${exp}.${sig}`, `${good}x`, `${v}.${exp}.${"*".repeat(43)}`,
    await signPreview("482914", Number(exp)), await signPreview(PIN, Math.floor(Date.now() / 1000) - 1)]) {
    assert.equal(await kind("/", { cookie: `${PREVIEW_COOKIE}=${bad}` }), TEASER, bad);
    assert.equal((await go("/api/feedback", { cookie: `${PREVIEW_COOKIE}=${bad}`, method: "POST" })).status, 503, bad);
  }
  assert.equal(await kind("/", { cookie: `${PREVIEW_COOKIE}=${good}` }), "next");
  process.env.PREVIEW_PIN = "7777";
  assert.equal(await kind("/", { cookie: `${PREVIEW_COOKIE}=${good}` }), TEASER, "a new PIN ends old access");
  assert.equal(await verifyPreview(null, good, Date.now()), false);
});

test("access never ends before the launch does: the cookie follows LAUNCH_AT and a forced gate", async () => {
  assert.equal(previewExpiry(LAUNCH, LAUNCH - 10 * DAY) * 1000, LAUNCH + DAY);
  at(LAUNCH + 5 * DAY);
  process.env.PRELAUNCH_GATE = "on";
  const cookie = (await enter(PIN)).headers.getSetCookie()[0].split(";")[0];
  assert.equal(await kind("/", { cookie }), "next");
  at(LAUNCH + 6 * DAY + 1000);
  assert.equal(await kind("/", { cookie }), TEASER);
});

test("leaving preview: POST /api/preview/lock and ?preview=off both clear the cookie", async () => {
  const r = lock(new NextRequest(`${ORIGIN}/api/preview/lock`, { method: "POST" }));
  assert.deepEqual([r.status, r.headers.get("location")], [303, "/lansare"]);
  assert.match(r.headers.getSetCookie()[0], /^ek_preview=; Path=\/;.*Max-Age=0; HttpOnly; SameSite=lax$/i);
  const cookie = await preview();
  const off = await go("/pricing?a=1&preview=off", { cookie });
  assert.deepEqual([off.status, off.location, off.r.headers.get("cache-control")], [307, `${ORIGIN}/pricing?a=1`, "no-store, max-age=0, must-revalidate"]);
  assert.match(off.setCookie[0], /^ek_preview=;.*Max-Age=0/i);
  assert.equal(await kind("/pricing?a=1"), TEASER);
  for (const p of ["/?preview=on", "/?preview=", "/api/google/connect?preview=off"]) assert.equal(await kind(p, { cookie }), "next", p);
});

// ---------- regulile de sesiune existente ----------
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const SID = "3f1c2b9a-1d2e-4f5a-8b6c-7d8e9f0a1b2c";
function recoverySession() {
  const now = Math.floor(Date.now() / 1000);
  const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "u", exp: now + 3600, session_id: SID, amr: [{ method: "recovery" }] })}.c2ln`;
  const session = { access_token: token, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: now + 3600, user: { id: "u" } };
  return `sb-supabase-auth-token=base64-${b64(session)}; ek_recovery=${makeMarker(SID, now)}`;
}
test("the password-reset rules are the same behind the PIN and with the gate off, on the same paths only", async () => {
  const session = recoverySession();
  const calls = [];
  globalThis.fetch = async (u) => { calls.push(String(u)); return json({ id: "u" }); };
  for (const [gate, cookie] of [["auto", `${session}; ${await preview()}`], ["off", session]]) {
    process.env.PRELAUNCH_GATE = gate;
    for (const p of ["/", "/login", "/dashboard"]) assert.equal((await go(p, { cookie })).location, `${ORIGIN}/reset-password`, `${gate} ${p}`);
    assert.equal(await kind("/reset-password", { cookie }), "next");
    const post = await go("/dashboard", { cookie, method: "POST" });
    assert.deepEqual([post.status, await post.r.json()], [403, { error: "password_reset_pending" }]);
    // Middleware-ul rulează acum pe toate rutele, dar pe celelalte nu întreabă nimic la Supabase
    calls.length = 0;
    for (const p of ["/pricing", "/auth/callback?code=x", "/auth/confirm", "/r/test-abcd", "/api/google/connect"]) assert.equal(await kind(p, { cookie }), "next", p);
    assert.deepEqual(calls, []);
  }
  // Fără PIN, poarta răspunde înaintea lor și nu atinge sesiunea
  process.env.PRELAUNCH_GATE = "auto";
  const closed = await go("/dashboard", { cookie: session });
  assert.deepEqual([closed.kind, closed.setCookie, calls], [TEASER, [], []]);
});

// ---------- secrete și configurare ----------
test("the PIN stays on the server, and the middleware covers everything except Next's own files", () => {
  assert.deepEqual(config.matcher, ["/((?!_next/).*)"]);
  const files = ["app", "components"].flatMap((d) => readdirSync(join(ROOT, d), { recursive: true }).map((f) => join(d, String(f)))).filter((f) => /\.tsx?$/.test(f));
  const client = files.filter((f) => readFileSync(join(ROOT, f), "utf8").startsWith('"use client"'));
  assert.ok(client.includes("app/acces/AccessForm.tsx"));
  for (const f of client) assert.doesNotMatch(readFileSync(join(ROOT, f), "utf8"), /PREVIEW_PIN|import (?!type)[^;]*lib\/(prelaunch|preview-cookie)"/, f);
});
