// GET /auth/callback: un link cu token_hash nu creează sesiunea (login CSRF). npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server.js";
import { ORIGIN } from "./route-harness.mjs";

const { GET } = await import("../app/auth/callback/route.ts");
const go = async (q) => {
  const r = await GET(new NextRequest(`${ORIGIN}/auth/callback?${q}`));
  return { to: new URL(r.headers.get("location")), cookies: r.headers.getSetCookie() };
};

test("a token_hash link only leads to the confirm page: no Supabase call, no cookie", async () => {
  globalThis.__sb = new Proxy({}, { get() { throw new Error("session touched"); } });
  for (const type of ["magiclink", "email", "recovery", "signup"]) {
    const { to, cookies } = await go(`token_hash=abcdef123456&type=${type}&next=${encodeURIComponent("https://evil.test")}`);
    assert.equal(to.origin + to.pathname, `${ORIGIN}/auth/confirm`);
    assert.deepEqual([to.searchParams.get("token_hash"), to.searchParams.get("type"), to.searchParams.get("next")], ["abcdef123456", type, "/dashboard"]);
    assert.deepEqual(cookies, []);
  }
  assert.equal((await go("token_hash=abcdef123456&type=other")).to.pathname, "/login");
});

test("?code= still signs in", async () => {
  let used = "";
  globalThis.__sb = { auth: { exchangeCodeForSession: async (c) => { used = c; return { data: { session: { access_token: "x" } }, error: null }; } } };
  assert.equal((await go("code=abc")).to.pathname, "/dashboard");
  assert.equal(used, "abc");
});
