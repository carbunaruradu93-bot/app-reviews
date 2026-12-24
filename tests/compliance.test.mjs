// Conformitate: security.txt, politica față de ce face codul, oprirea alertelor pe email. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ORIGIN, captureLogs, json } from "./route-harness.mjs";

const SECRET = "0123456789abcdef0123456789abcdef";
Object.assign(process.env, { NOTIFY_WEBHOOK_SECRET: SECRET, RESEND_API_KEY: "re_key123" });
const { MUTE_TTL_DAYS, muteKey, muteLinks, signMuteToken, verifyMuteToken } = await import("../lib/alert-mute.ts");
const { LEGAL } = await import("../lib/legal.ts");
const entity = await import("../lib/legal-entity.ts");
const { APP_DOMAIN } = await import("../lib/site-config.ts");
const { gateVerdict } = await import("../lib/prelaunch.ts");
const { PREVIEW_COOKIE } = await import("../lib/preview-cookie.ts");
const { renderFeedbackAlert } = await import("../lib/email/feedbackAlert.ts");
const mute = await import("../app/api/alerts/unsubscribe/route.ts");
const notify = await import("../app/api/notify/route.ts");

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const sources = ["app", "lib", "components"].flatMap((d) => readdirSync(join(ROOT, d), { recursive: true }).map((f) => join(d, String(f))))
  .concat("middleware.ts", "next.config.ts").filter((f) => /\.tsx?$/.test(f));
const BIZ = "11111111-1111-4111-8111-111111111111";
const DAY = 86_400_000;

// ---------- security.txt ----------
test("security.txt: RFC 9116 fields, same address and domain as the site, open through the middleware", () => {
  const lines = Object.fromEntries(read("public/.well-known/security.txt").trim().split("\n").map((l) => l.split(/: (.*)/s).slice(0, 2)));
  assert.deepEqual(lines, {
    Contact: `mailto:${entity.SECURITY_EMAIL}`, Expires: "2027-12-23T00:00:00.000Z", "Preferred-Languages": "ro, en",
    Canonical: "https://e-kudos.com/.well-known/security.txt",
  });
  // Cât timp există poarta de dinaintea lansării, middleware-ul rulează pe toate rutele: fișierul rămâne pe lista deschisă
  assert.equal(gateVerdict("/.well-known/security.txt", "GET", false), "pass");
});

// ---------- politica și codul ----------
const blocks = (doc) => doc.sections.flatMap((s) => s.body);
const tables = (doc) => blocks(doc).filter((b) => b.table).map((b) => b.table);

test("the privacy policy lists exactly the cookies and browser storage the code uses, in both languages", () => {
  // Orice fișier nou care atinge stocarea browserului trebuie trecut aici și în lib/legal.ts (STORAGE)
  const users = sources.filter((f) => /\b(localStorage|sessionStorage)\.|document\.cookie|cookies\.set\(|createBrowserClient\(|createServerClient\(/.test(read(f)));
  assert.deepEqual(users.sort(), [
    "app/api/google/callback/route.ts", "app/api/google/connect/route.ts", "app/api/preview/lock/route.ts", "app/api/preview/unlock/route.ts", "app/layout.tsx", "app/r/[slug]/RatingFlow.tsx",
    "components/ThemeToggle.tsx", "lib/auth-landing.ts", "lib/i18n.tsx", "lib/session-hint.ts", "lib/supabase/client.ts", "lib/supabase/server.ts", "lib/track.ts", "middleware.ts",
  ]);
  const flow = read("app/r/[slug]/RatingFlow.tsx");
  const inCode = [
    "sb-<project>-auth-token", "sb-<project>-auth-token-…-code-verifier", // @supabase/ssr
    /RECOVERY_COOKIE = "([^"]+)"/.exec(read("lib/recovery.ts"))[1], /STATE_COOKIE = "([^"]+)"/.exec(read("lib/google-oauth.ts"))[1],
    /STORAGE_KEY = "([^"]+)"/.exec(read("lib/i18n.tsx"))[1], /setItem\("([^"]+)"/.exec(read("components/ThemeToggle.tsx"))[1],
    ...[...flow.matchAll(/`(feedback-[a-z]+):\$\{slug\}`/g)].map((m) => `${m[1]}:<slug>`),
    ...["view", "google_click"].map((k) => `${/`(funnel):\$\{kind\}:\$\{slug\}`/.exec(read("lib/track.ts"))[1]}:${k}:<slug>`),
  ];
  for (const lang of ["en", "ro"]) assert.deepEqual(tables(LEGAL[lang].privacy)[0].rows.map((r) => r[0]).sort(), [...new Set(inCode)].sort(), lang);
  // `ek_preview` nu e în politică, intenționat: îl primește doar echipa e-Kudos, după PIN-ul de pe /acces, până la lansare
  // (lib/preview-cookie.ts). Niciun vizitator sau client nu îl are. Dacă devine permanent, trece-l în STORAGE.
  assert.equal(PREVIEW_COOKIE, "ek_preview");
  assert.deepEqual(users.filter((f) => /cookies\.set\(PREVIEW_COOKIE, (?!"")/.test(read(f))), ["app/api/preview/unlock/route.ts"], "set only after the PIN");
  assert.ok(!inCode.includes(PREVIEW_COOKIE));
});

test("every external host in the code belongs to a provider named in the privacy policy", () => {
  const provider = { "supabase.co": "Supabase", "resend.com": "Resend", "cloudflare.com": "Cloudflare", "google.com": "Google", "googleapis.com": "Google", "g.page": "Google", "goo.gl": "Google", "wa.me": "WhatsApp" };
  const own = /^(e-kudos\.com|internal\.invalid|localhost)$/;
  const found = new Set();
  for (const f of sources.filter((f) => f !== "lib/legal.ts")) {
    // doar cod, nu comentarii
    const code = read(f).replace(/^\s*(\/\/|\*|\/\*).*$/gm, "").replace(/\s\/\/ .*$/gm, "");
    for (const [, h] of code.matchAll(/https?:\/\/(?:\*\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*)/gi)) if (!own.test(h)) found.add(h.split(".").slice(-2).join("."));
  }
  assert.ok(found.has("resend.com") && found.has("googleapis.com"), [...found].join());
  for (const lang of ["en", "ro"]) {
    const text = JSON.stringify(LEGAL[lang].privacy);
    for (const h of found) assert.ok(provider[h] && text.includes(provider[h]), `${h} is not in the ${lang} policy`);
    assert.deepEqual(tables(LEGAL[lang].privacy)[1].rows.map((r) => /\[([^\]]+)\]/.exec(r[0])[1]), ["Vercel", "Supabase", "Resend", "Cloudflare", "Google"]);
  }
});

test("legal pages: same sections in EN and RO, ANSPDCP, B2B, Beta, independence from Google, no dead ODR link", () => {
  for (const kind of ["privacy", "terms", "accessibility"]) {
    assert.deepEqual(LEGAL.en[kind].sections.map((s) => [s.id, s.body.length]), LEGAL.ro[kind].sections.map((s) => [s.id, s.body.length]), kind);
  }
  for (const lang of ["en", "ro"]) {
    const [privacy, terms] = [JSON.stringify(LEGAL[lang].privacy), JSON.stringify(LEGAL[lang].terms)];
    assert.match(privacy, /ANSPDCP.*https:\/\/www\.dataprotection\.ro/);
    assert.match(terms, /B2B/);
    assert.match(terms, /Beta.*7/);
    assert.match(terms, lang === "en" ? /not affiliated with/ : /Nu este afiliat/);
    assert.match(terms, /review gating/);
  }
  for (const f of sources) assert.doesNotMatch(read(f), /consumers\/odr/, f);
});

test("company data: complete, and the same on the site and in emails", () => {
  for (const f of sources) assert.doesNotMatch(read(f), /\[COMPLETAȚI/, f);
  const { name, cui, tradeRegister } = entity.LEGAL_ENTITY;
  // Cifra de control a CUI-ului: o cifră greșită ar ajunge pe toate paginile
  const sum = [...cui.slice(0, -1).padStart(9, "0")].reduce((s, d, i) => s + d * [7, 5, 3, 2, 1, 7, 5, 3, 2][i], 0);
  assert.equal(((sum * 10) % 11) % 10, Number(cui.at(-1)));
  assert.match(tradeRegister, /^J\d{13}$/);
  for (const lang of ["en", "ro"]) {
    const line = entity.companyLine(lang);
    for (const v of [name, cui, tradeRegister]) assert.ok(line.includes(v), v);
    const mail = alertMail(lang, null);
    assert.ok(mail.html.includes(line) && mail.text.endsWith(line));
  }
});

test("prices never claim that VAT is included while the company is not registered for VAT", () => {
  assert.equal(entity.LEGAL_ENTITY.vat.ro, "neplătitor de TVA");
  for (const f of ["lib/i18n.tsx", "app/pricing/page.tsx", "app/pricing/Pricing.tsx"]) assert.doesNotMatch(read(f), /VAT included|includes? VAT|TVA inclus|includ TVA/i, f);
});

// ---------- oprirea alertelor: tokenul ----------
test("mute token: bound to the business, signed, expires", () => {
  const key = muteKey(process.env);
  const now = Date.UTC(2026, 11, 23, 15);
  const tok = signMuteToken(key, BIZ, now);
  assert.equal(verifyMuteToken(key, tok, now), BIZ);
  assert.equal(signMuteToken(key, BIZ, now + 3_600_000), tok, "same day, same link (Resend Idempotency-Key)");
  assert.equal(verifyMuteToken(key, tok, now + MUTE_TTL_DAYS * DAY), BIZ);
  assert.equal(verifyMuteToken(key, tok, now + (MUTE_TTL_DAYS + 1) * DAY), null, "expired");
  const [id, exp, sig] = tok.split(".");
  const other = BIZ.replace("1", "2");
  for (const bad of [`${other}.${exp}.${sig}`, `${id}.${Number(exp) + DAY}.${sig}`, `${id}.${exp}.${sig.slice(0, -2)}AA`, `${id}.${exp}`, `${tok}.x`, `${id}.${exp}.`, "", null, 7, "x".repeat(500)]) {
    assert.equal(verifyMuteToken(key, bad, now), null, String(bad));
  }
  assert.equal(verifyMuteToken(muteKey({ NOTIFY_WEBHOOK_SECRET: `${SECRET}x` }), tok, now), null, "other secret");
});

test("mute links fail closed: no secret, or one short enough to guess, means no link and no access", () => {
  for (const s of [undefined, "", "   ", "hook", "123456789012345"]) assert.equal(muteKey({ NOTIFY_WEBHOOK_SECRET: s }), null);
  assert.equal(verifyMuteToken(null, signMuteToken(muteKey(process.env), BIZ)), null);
});

// ---------- oprirea alertelor: ruta ----------
const token = () => signMuteToken(muteKey(process.env), BIZ);
let ip = 0;
const call = (body, { tok = token(), headers = {}, method = "POST" } = {}) => mute[method](new Request(`${ORIGIN}/api/alerts/unsubscribe?token=${tok}&lang=ro`, {
  method, ...(method === "POST" && { body: new URLSearchParams(body) }), headers: { "x-real-ip": `10.0.${ip++ >> 8}.${ip & 255}`, ...headers },
}));
function rpc(answer = () => json(true)) {
  const calls = [];
  globalThis.fetch = async (input, init) => { calls.push([new URL(String(input)).pathname, JSON.parse(init.body)]); return answer(); };
  return calls;
}
const ONE_CLICK = { "List-Unsubscribe": "One-Click" };

test("GET never turns alerts off: it only leads to the confirmation page", async () => {
  const calls = rpc();
  const r = await call(null, { method: "GET" });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get("location"), `/alerts/unsubscribe?token=${token()}&lang=ro`);
  assert.deepEqual(calls, []);
  // Pagina doar verifică semnătura; nu atinge baza de date
  assert.doesNotMatch(read("app/alerts/unsubscribe/page.tsx") + read("app/alerts/unsubscribe/MuteClient.tsx"), /supabase|mute_alerts/i);
});

test("POST from the page turns alerts off and returns to the page", async () => {
  const calls = rpc();
  const r = await call({ confirm: "1" });
  assert.deepEqual([r.status, r.headers.get("location"), r.headers.get("cache-control")], [303, "/alerts/unsubscribe?status=done&lang=ro", "no-store"]);
  assert.deepEqual(calls, [["/rest/v1/rpc/mute_alerts", { p_business_id: BIZ }]]);
});

test("RFC 8058 one-click POST: 200 without a redirect, form or multipart body", async () => {
  const calls = rpc();
  const r = await call(ONE_CLICK);
  assert.deepEqual([r.status, r.headers.get("location")], [200, null]);
  const form = new FormData();
  form.set("List-Unsubscribe", "One-Click");
  const m = await mute.POST(new Request(`${ORIGIN}/api/alerts/unsubscribe?token=${token()}`, { method: "POST", body: form, headers: { "x-real-ip": "10.9.9.9" } }));
  assert.equal(m.status, 200);
  assert.equal(calls.length, 2);
});

test("a bad token, an unknown body or a failing database never reports success", async () => {
  const calls = rpc();
  const { result } = await captureLogs(async () => {
    const out = [(await call(ONE_CLICK, { tok: "x" })).status, (await call({ confirm: "1" }, { tok: `${token()}x` })).headers.get("location"),
      (await call({})).status, (await call({ "List-Unsubscribe": "yes" })).status, (await call({ confirm: "1" }, { headers: { "content-length": "9999" } })).status];
    assert.deepEqual(calls, []);
    rpc(() => json({ code: "PGRST202", message: "not found" }, 404));
    return [...out, (await call(ONE_CLICK)).status, (await call({ confirm: "1" })).headers.get("location")];
  });
  assert.deepEqual(result, [403, "/alerts/unsubscribe?status=invalid&lang=ro", 400, 400, 413, 503, `/alerts/unsubscribe?status=error&lang=ro&token=${token()}`]);
});

test("the mute route is rate limited per IP and per business", async () => {
  rpc();
  const status = [];
  for (let i = 0; i < 130; i++) status.push((await call(ONE_CLICK, { tok: "x", headers: { "x-real-ip": "10.8.8.8" } })).status);
  assert.deepEqual([status.indexOf(429), status.filter((s) => s === 403).length], [120, 120]);
  let last;
  for (let i = 0; i < 15; i++) last = (await call(ONE_CLICK)).status;
  assert.equal(last, 429);
});

// ---------- oprirea alertelor: emailul ----------
function alertMail(lang, muteUrl) {
  return renderFeedbackAlert({ lang, businessName: "Biz <b>", rating: 2, message: "slab", createdAt: "2026-12-23T10:00:00Z", phone: null, muteUrl });
}
test("alert email: footer link in HTML and text, only when there is a signed link", () => {
  const { page } = muteLinks(APP_DOMAIN, token(), "ro");
  const m = alertMail("ro", page);
  assert.ok(m.html.includes(`<a href="${page.replace("&", "&amp;")}"`) && m.html.includes("Oprește aceste alerte"));
  assert.ok(m.text.includes(`Oprește aceste alerte: ${page}`));
  assert.doesNotMatch(alertMail("ro", null).html + alertMail("en", null).text, /unsubscribe|Turn off/);
});

// /api/notify cu afacerea dată; întoarce răspunsul și ce a plecat spre Resend
async function send(biz) {
  let sent = null;
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input);
    if (u.includes("resend.com")) { sent = JSON.parse(init.body); return json({ id: "m" }); }
    if (u.includes("/auth/v1/admin/users")) return json({ id: "o", email: "owner@example.test", user_metadata: { lang: "en" } });
    if (u.includes("/businesses")) return json([{ id: BIZ, owner_id: "00000000-0000-4000-8000-000000000001", name: "Biz", ...biz }]);
    if (u.endsWith("/rpc/reserve_alert")) return json("reserved");
    throw new Error(`unexpected ${u}`);
  };
  const r = await notify.POST(new Request(`${ORIGIN}/api/notify`, { method: "POST", headers: { "x-webhook-secret": process.env.NOTIFY_WEBHOOK_SECRET, "content-type": "application/json" },
    body: JSON.stringify({ type: "INSERT", table: "feedback", schema: "public", record: { id: "f1", business_id: BIZ, rating: 1, message: "slab" } }) }));
  return { body: await r.json(), sent };
}
test("notify: one-click headers point at the POST endpoint with a valid token", async () => {
  const { sent } = await send({ email_alerts: true });
  const url = new URL(/^<(.+)>$/.exec(sent.headers["List-Unsubscribe"])[1]);
  assert.equal(`${url.origin}${url.pathname}`, `${APP_DOMAIN}/api/alerts/unsubscribe`);
  assert.equal(verifyMuteToken(muteKey(process.env), url.searchParams.get("token")), BIZ);
  assert.equal(sent.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.ok(sent.text.includes(`${APP_DOMAIN}/alerts/unsubscribe?token=`));
});
test("notify: alerts turned off are not sent; before migration 021 they go out without a link", async () => {
  const off = await send({ email_alerts: false });
  assert.deepEqual([off.body.skipped, off.sent], ["alerts_muted", null]);
  const old = await send({});
  assert.equal(old.sent.headers, undefined);
  assert.doesNotMatch(old.sent.html, /unsubscribe/);
});
test("notify: a secret too short to sign still sends the alert, without a link", async () => {
  process.env.NOTIFY_WEBHOOK_SECRET = "hook";
  try {
    const { result, log } = await captureLogs(() => send({ email_alerts: true }));
    assert.equal(result.sent.headers, undefined);
    assert.match(log, /too short to sign/);
  } finally { process.env.NOTIFY_WEBHOOK_SECRET = SECRET; }
});
