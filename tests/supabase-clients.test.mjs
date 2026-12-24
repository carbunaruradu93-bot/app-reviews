// Clienții Supabase: limită de timp pe server, cookie-uri Secure pe HTTPS, fără supabase-js pe /r/<slug>. npm test
import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { captureLogs, json, post } from "./route-harness.mjs";
import { SUPABASE_TIMEOUT_MS, timedFetch } from "../lib/supabase/fetch.ts";
import { isHttps } from "../lib/supabase/cookies.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (f) => readFileSync(join(ROOT, f), "utf8");
registerHooks({ resolve: (spec, ctx, next) => spec === "next/headers"
  ? { url: "data:text/javascript,export const cookies=async()=>globalThis.__jar;export const headers=async()=>globalThis.__h;", shortCircuit: true } : next(spec, ctx) });

// Un server care nu răspunde niciodată, ca fetch-ul real la abandon
const hang = (calls) => (url, init) => { calls.push(String(url)); const { signal: s } = init; return new Promise((_, no) => (s.aborted ? no(s.reason) : s.addEventListener("abort", () => no(s.reason)))); };

test("timedFetch: a hung Supabase call ends as AbortError, which supabase-js does not retry", async (t) => {
  const alive = setInterval(() => {}, 1000); // timerul lui AbortSignal.timeout nu ține singur procesul pornit
  t.after(() => clearInterval(alive));
  assert.ok(SUPABASE_TIMEOUT_MS >= 8_000 && SUPABASE_TIMEOUT_MS <= 10_000);
  const calls = [];
  await assert.rejects(timedFetch(20, hang(calls))("http://x.test"), { name: "AbortError", message: "supabase_timeout" });
  const sb = createClient("http://supabase.test", "k", { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: timedFetch(20, hang(calls)) } });
  const t0 = Date.now();
  const { data, error } = await sb.from("businesses").select("id");
  assert.equal(data, null);
  assert.match(error.message, /supabase_timeout/);
  assert.deepEqual([calls.length, Date.now() - t0 < 900], [2, true], "one try, no back-off");
  // Limita apelantului (ex. /api/health, 5 s) rămâne a lui
  await assert.rejects(timedFetch(5_000, hang(calls))("http://x.test", { signal: AbortSignal.abort(new Error("mine")) }), /mine/);
});

test("every server-side Supabase client has the time limit", () => {
  const files = ["app", "lib", "components"].flatMap((d) => readdirSync(join(ROOT, d), { recursive: true }).map((f) => join(d, String(f)))).concat("middleware.ts").filter((f) => /\.tsx?$/.test(f));
  const makers = files.filter((f) => /\bcreate(Server)?Client\(\s*\n?\s*\w/.test(read(f)));
  assert.deepEqual(makers.sort(), ["app/api/feedback/route.ts", "app/api/track/route.ts", "lib/supabase/admin.ts", "lib/supabase/server.ts", "middleware.ts"]);
  for (const f of makers) assert.match(read(f), /global: \{ fetch: supabaseFetch \}/, f);
});

test("/api/feedback: a timeout is the generic error, without raw text", async () => {
  const { POST } = await import("../app/api/feedback/route.ts");
  delete process.env.TURNSTILE_SECRET_KEY;
  globalThis.fetch = async () => { throw new DOMException("supabase_timeout", "AbortError"); };
  const { result } = await captureLogs(() => POST(post("/api/feedback", { slug: "shop-a", rating: 5 })));
  assert.equal(result.status, 500);
  assert.deepEqual(await result.json(), { ok: false, error: "save" });
});

test("session cookies: Secure on HTTPS, usable on http://localhost", async () => {
  assert.deepEqual(["https", "HTTPS, http", "http", "", null].map((v) => isHttps({ get: () => v })), [true, true, false, false, false]);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const session = { access_token: `${b64({ alg: "HS256" })}.${b64({ sub: "u", exp })}.x`, refresh_token: "r", expires_in: 3600, expires_at: exp, token_type: "bearer", user: { id: "u" } };
  globalThis.fetch = async () => json(session);
  const { supabaseServer } = await import("../lib/supabase/server.ts");
  for (const [proto, secure] of [["https", true], ["http", false]]) {
    const set = [];
    globalThis.__jar = { getAll: () => [], set: (name, value, options) => set.push({ name, options }) };
    globalThis.__h = new Headers({ "x-forwarded-proto": proto });
    const { error } = await (await supabaseServer()).auth.signInWithPassword({ email: "a@b.test", password: "x" });
    assert.equal(error, null);
    const c = set.find((x) => x.name.endsWith("-auth-token"));
    assert.deepEqual([!!c.options.secure, c.options.sameSite, c.options.path], [secure, "lax", "/"], proto);
  }
  // Aceeași regulă în celelalte două locuri care scriu cookie-ul
  assert.match(read("middleware.ts"), /cookieOptions: \{ secure: isHttps\(req\.headers\) \}/);
  assert.match(read("lib/supabase/client.ts"), /cookieOptions: \{ secure: typeof window !== "undefined" && window\.location\.protocol === "https:" \}/);
});

test("/r/<slug>, /lansare and /acces do not load the Supabase browser client", () => {
  // Importurile statice ale layout-ului și ale paginii (cele din import() se încarcă doar la nevoie)
  const seen = new Set(), queue = ["app/layout.tsx", "app/error.tsx", "app/global-error.tsx", "app/not-found.tsx",
    ...["app/r/[slug]", "app/lansare", "app/acces"].flatMap((d) => readdirSync(join(ROOT, d)).filter((f) => /\.tsx?$/.test(f)).map((f) => `${d}/${f}`))];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const [, spec] of read(f).matchAll(/^(?:import|export)\b[^;]*?from "((?:@\/|\.)[^"]+)"/gm)) {
      const base = spec.startsWith("@/") ? spec.slice(2) : join(dirname(f), spec);
      const hit = ["", ".ts", ".tsx", "/index.ts"].map((e) => base + e).find((p) => /\.tsx?$/.test(p) && existsSync(join(ROOT, p)));
      if (hit) queue.push(hit);
    }
  }
  assert.ok(seen.has("components/SignOutButton.tsx") && seen.has("app/r/[slug]/RatingFlow.tsx") && seen.has("app/lansare/Launch.tsx"), "the walk really follows imports");
  assert.ok(!seen.has("lib/supabase/client.ts"));
  // Linkurile spre /privacy nu preîncarcă pagina (care are bara site-ului, deci supabase-js)
  assert.doesNotMatch(read("app/r/[slug]/RatingFlow.tsx"), /<Link href="\/privacy" (?!prefetch=\{false\})/);
});
