// Configurare greșită: se vede în log / alert_failures / /api/health, fără să scape chei. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { ORIGIN, captureLogs, json } from "./route-harness.mjs";
import { alertFrom, networkDetail, resendKey } from "../lib/alert-env.ts";

const { POST } = await import("../app/api/notify/route.ts");
const { failingComponents } = await import("../lib/health.ts");
const BASE = { NOTIFY_WEBHOOK_SECRET: "s3cr3t-hook", RESEND_API_KEY: "re_key123" };

async function notify(env, { given = "s3cr3t-hook", resend = () => json({ id: "m1" }) } = {}) {
  Object.assign(process.env, BASE, env);
  const failures = [], auth = [];
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input);
    if (u.includes("resend.com")) { auth.push(new Headers(init.headers).get("authorization")); return resend(); }
    if (u.includes("/auth/v1/admin/users")) return json({ id: "o", email: "owner@example.test", user_metadata: {} });
    if (u.includes("/businesses")) return json([{ id: "b1", owner_id: "00000000-0000-4000-8000-000000000001", name: "Biz" }]);
    if (u.endsWith("/rpc/reserve_alert")) return json("reserved");
    if (u.includes("/alert_failures")) { failures.push(JSON.parse(init.body)); return json([], 201); }
    if (init.method === "HEAD") return new Response(null, { headers: { "content-range": "*/0" } });
    return json([], 201);
  };
  const req = new Request(`${ORIGIN}/api/notify`, { method: "POST", headers: { "x-webhook-secret": given, "content-type": "application/json" },
    body: JSON.stringify({ type: "INSERT", table: "feedback", schema: "public", record: { id: "f1", business_id: "b1", rating: 1, message: "slab" } }) });
  const { result, log } = await captureLogs(() => POST(req));
  return { status: result.status, text: await result.text(), log, failures, auth };
}

test("notify: a pasted newline in the settings does not stop the alerts", async () => {
  const r = await notify({ NOTIFY_WEBHOOK_SECRET: "s3cr3t-hook\n", RESEND_API_KEY: ' "re_key123"\n' });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.auth, ["Bearer re_key123"]);
  assert.equal(alertFrom({ RESEND_FROM_EMAIL: " " }, "default"), "default");
});

test("notify: a wrong secret is logged (at most once a minute), without values", async () => {
  const a = await notify({}, { given: "wrong-value" });
  assert.equal(a.status, 401);
  assert.match(a.log, /does not match NOTIFY_WEBHOOK_SECRET/);
  assert.doesNotMatch(a.log, /s3cr3t-hook|wrong-value/);
  assert.equal((await notify({}, { given: "wrong-value" })).log, "");
});

test("notify: a missing or broken Resend key is recorded and never leaks", async () => {
  for (const key of ["", "re_abc\ndef"]) {
    const r = await notify({ RESEND_API_KEY: key });
    assert.equal(r.status, 500);
    assert.match(r.failures[0].reason, /^config: RESEND_API_KEY/);
    assert.doesNotMatch(r.text + r.log + JSON.stringify(r.failures), /re_abc/);
  }
  assert.equal(resendKey({ RESEND_API_KEY: "re_abc\ndef" }), "");
  assert.equal(networkDetail(new TypeError('Headers.append: "Bearer re_abc" is invalid')), "network: TypeError");
  assert.equal(networkDetail(Object.assign(new TypeError("x"), { cause: { code: "ECONNRESET" } })), "network: TypeError ECONNRESET");
});

test("health: names the failing component", async () => {
  const run = async (env, db) => {
    globalThis.fetch = async () => db();
    return (await captureLogs(() => failingComponents({ ...process.env, ...BASE, TURNSTILE_SECRET_KEY: "", ...env }))).result;
  };
  delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const up = () => json([]);
  assert.deepEqual(await run({}, up), []);
  assert.deepEqual(await run({}, () => json({ message: "Invalid API key" }, 401)), ["database"]);
  assert.deepEqual(await run({ RESEND_API_KEY: "" }, up), ["alerts"]);
  assert.deepEqual(await run({ TURNSTILE_SECRET_KEY: "s" }, up), ["turnstile"]);
});
