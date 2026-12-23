// PR 2 (audit COMP-001, PERF-001, BUG-008, BUG-010, PERF-004): Beta, sincronizare, răspunsuri, statistici. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { googleBetaAllowed } from "../lib/google-beta.ts";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const code = (p) => src(p).split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

test("googleBetaAllowed: allowlist by e-Kudos email; unset = open on preview/local, closed in production; * = all", () => {
  const list = { GOOGLE_BETA_ALLOWLIST: " Pilot@Example.com , second@example.com,", VERCEL_ENV: "production" };
  assert.ok(googleBetaAllowed("pilot@example.com", list));
  assert.ok(googleBetaAllowed(" PILOT@example.COM ", list));
  assert.ok(googleBetaAllowed("second@example.com", list));
  assert.ok(!googleBetaAllowed("other@example.com", list));
  assert.ok(!googleBetaAllowed("", list));
  assert.ok(!googleBetaAllowed(null, list));
  assert.ok(!googleBetaAllowed("pilot@example.com.evil", list));
  assert.ok(!googleBetaAllowed("x@example.com", { VERCEL_ENV: "production" }));
  assert.ok(!googleBetaAllowed("x@example.com", { VERCEL_ENV: "production", GOOGLE_BETA_ALLOWLIST: "  " }));
  assert.ok(googleBetaAllowed("x@example.com", { VERCEL_ENV: "preview" }));
  assert.ok(googleBetaAllowed("x@example.com", {}));
  assert.ok(googleBetaAllowed("anyone@x.ro", { VERCEL_ENV: "production", GOOGLE_BETA_ALLOWLIST: "*" }));
  assert.ok(googleBetaAllowed(null, { VERCEL_ENV: "production", GOOGLE_BETA_ALLOWLIST: "a@b.c, *" }));
});

test("connect route enforces the Beta allowlist server-side; the card hides Connect for non-invited owners", () => {
  const connect = src("app/api/google/connect/route.ts");
  assert.match(connect, /if \(!googleBetaAllowed\(user\.email, process\.env\)\) return fail\("not_invited"\);/);
  assert.ok(connect.indexOf("googleBetaAllowed(") < connect.indexOf("newOAuthState("), "checked before the OAuth state is created");
  const card = src("app/dashboard/GoogleConnectCard.tsx");
  assert.match(card, /conn\.state === "disconnected" && conn\.invited &&/);
  assert.match(card, /conn\.state === "disconnected" && !conn\.invited &&/);
  assert.match(src("lib/google-status.ts"), /"not_invited",/);
});

test("pricing and landing show Beta for Google Business Profile, never 'Available' without a label", () => {
  const pricing = src("app/pricing/Pricing.tsx");
  assert.match(pricing, /FEATURE_LIVE\[f\] === "beta" && <> <span className="soon beta">\{p\.beta\}<\/span><\/>/);
  assert.match(pricing, /\{p\.betaNote\}/);
  const i18n = src("lib/i18n.tsx");
  assert.equal((i18n.match(/\{ h: "(Google reviews in your dashboard|Recenziile Google în panou)", beta: true,/g) ?? []).length, 2);
  assert.match(src("app/Landing.tsx"), /"beta" in x && x\.beta/);
});

test("sync (BUG-008): the slot is claimed atomically BEFORE any token refresh or Google call", () => {
  const s = src("app/api/google/reviews/sync/route.ts");
  const claim = s.indexOf('update({ sync_started_at: now })');
  assert.ok(claim > 0);
  assert.ok(claim < s.indexOf("withGoogle("), "claim before withGoogle/googleAccess");
  // Filtre simple, fără .or(): PostgREST 12.0–14.1 respinge .or() pe UPDATE + select (42703)
  assert.match(s, /take\(\)\.is\("sync_started_at", null\)\.select\("location_name"\)\.maybeSingle\(\)/);
  assert.match(s, /take\(\)\.lt\("sync_started_at", new Date\(started\.getTime\(\) - COOLDOWN_MS\)\.toISOString\(\)\)/);
  assert.doesNotMatch(s.replace(/^\s*\/\/.*$/gm, ""), /\.or\(/);
  // BUG-010: re-check of the slot and the location before writing, rows carry their location
  assert.match(s, /\.eq\("location_name", location\)\.eq\("sync_started_at", now\)\.maybeSingle\(\)/);
  assert.match(s, /location_name: location, synced_at: now/);
  assert.doesNotMatch(s, /reviews_synced_at && started\.getTime\(\)/); // vechea verificare după refresh
});

test("dashboard reads only the current location's reviews, all 200; reply route checks the location", () => {
  const gs = src("lib/google-server.ts");
  assert.match(gs, /\.eq\("business_id", businessId\)\.eq\("location_name", location\.name\)/);
  assert.match(gs, /export const REVIEWS_SHOWN = REVIEW_MAX_PAGES \* REVIEW_PAGE_SIZE;/);
  const reply = src("app/api/google/reviews/reply/route.ts");
  assert.match(reply, /review\.data\.location_name !== access\.row\.location_name/);
  assert.match(reply, /Promise\.all\(\[/);
  assert.match(reply, /return jsonNoStore\(\{ ok: true, reply, repliedAt \}\);/);
  assert.match(reply, /return jsonNoStore\(\{ ok: true, reply: null, repliedAt: null \}\);/);
});

test("PERF-001: reply/delete update the review locally, no router.refresh() for a reply", () => {
  const ui = src("app/dashboard/GoogleReviews.tsx");
  const item = ui.slice(ui.indexOf("function ReviewItem"));
  assert.doesNotMatch(item, /router\.refresh|onChanged/);
  assert.match(item, /setCur\(\{ reply, repliedAt \}\)/);
  const gs = src("lib/google-server.ts");
  assert.match(gs, /sb\.auth\.getClaims\(\)/);
  assert.match(gs, /forgetAccessToken\(ctx\.businessId\);\n\s+await ctx\.admin\.from\("google_tokens"\)\.update\(\{ expires_at: null \}\)/); // 401 → cache cleared
  assert.match(gs, /export async function dropGoogleData[^{]*\{\n\s+forgetAccessToken\(ctx\.businessId\);/);
  assert.doesNotMatch(gs, /console\.[a-z]+\([^)]*token[^)]*\.token/i); // no token values in logs
});

test("migration 017: additive, service_role only, location format same as the app", () => {
  const sql = code("supabase/migrations/017_google_sync_lock_location_scope.sql").toLowerCase();
  assert.match(sql, /add column if not exists sync_started_at timestamptz/);
  assert.match(sql, /add column if not exists location_name text/);
  assert.match(sql, /add column if not exists comment_translation text/);
  assert.ok(sql.includes("'^accounts/[0-9]{1,30}/locations/[0-9]{1,30}$'"));
  assert.doesNotMatch(sql, /drop (table|column)|truncate/);
  assert.doesNotMatch(sql, /grant [^;]* to [^;]*\b(anon|authenticated)\b/);
  assert.match(sql, /notify pgrst, 'reload schema';/);
});

test("migration 018: business_stats single pass, same owner check and grants; schema.sql carries the same body", () => {
  const m = src("supabase/migrations/018_business_stats_single_pass.sql");
  const body = (s) => s.slice(s.indexOf("returns jsonb"), s.indexOf("$$;", s.indexOf("returns jsonb")));
  assert.equal(body(src("supabase/schema.sql").slice(src("supabase/schema.sql").indexOf("function public.business_stats("))), body(m));
  assert.match(m, /raise exception 'not_found' using errcode = '42501';/);
  assert.match(m, /revoke execute on function public\.business_stats\(uuid\) from public, anon;/);
  assert.match(m, /grant execute on function public\.business_stats\(uuid\) to authenticated;/);
  assert.match(m, /created_at >= v_day0/);
  assert.doesNotMatch(body(m), /\)::date = days\.d/); // nu mai e filtrul pe zi, non-sargable
});
