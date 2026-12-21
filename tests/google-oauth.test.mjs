// Google OAuth (PKCE, stare, URL, schimb de tokenuri) și rezultatele afișate în panou. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import {
  BUSINESS_SCOPE, CALLBACK_PATH, GOOGLE_SCOPES, STATE_AAD, STATE_TTL_S, buildGoogleAuthUrl, exchangeCodeForTokens,
  fetchGoogleUserEmail, hasBusinessScope, isValidRedirectUri, newOAuthState, openOAuthState, pickRefreshToken,
  pkceChallenge, readOAuthEnv, redirectHostMatches, revokeGoogleToken, safeAppUrl, sameOriginAs, sealOAuthState, statesMatch,
} from "../lib/google-oauth.ts";
import { decryptSecret, encryptSecret } from "../lib/token-crypto.ts";
import { GOOGLE_REASONS, dashboardPath, parseGoogleBanner } from "../lib/google-status.ts";

const REDIRECT = "https://e-kudos.com/api/google/callback";
const ENV = { clientId: "cid.apps.googleusercontent.com", clientSecret: "shh", redirectUri: REDIRECT };
const key = randomBytes(32);
const enc = (s, aad) => encryptSecret(s, key, aad);
const dec = (s, aad) => decryptSecret(s, key, aad);

test("env: server-only names, fixed redirect URI with the exact callback path", () => {
  const e = { GOOGLE_OAUTH_CLIENT_ID: " cid ", GOOGLE_OAUTH_CLIENT_SECRET: "sec", GOOGLE_OAUTH_REDIRECT_URI: REDIRECT };
  assert.deepEqual(readOAuthEnv(e), { clientId: "cid", clientSecret: "sec", redirectUri: REDIRECT });
  assert.throws(() => readOAuthEnv({ ...e, GOOGLE_OAUTH_CLIENT_SECRET: "" }), /google_oauth_env_missing/);
  assert.throws(() => readOAuthEnv({ GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", GOOGLE_OAUTH_REDIRECT_URI: REDIRECT }), /env_missing/);
  assert.throws(() => readOAuthEnv({ ...e, GOOGLE_OAUTH_REDIRECT_URI: "http://e-kudos.com/api/google/callback" }), /redirect_invalid/);
  assert.ok(isValidRedirectUri("http://localhost:3000/api/google/callback"));
  for (const bad of ["https://e-kudos.com/api/google/callback?x=1", "https://e-kudos.com/api/google/callback#a",
    "https://u:p@e-kudos.com/api/google/callback", "https://e-kudos.com/other", "javascript:alert(1)", "not a url"]) {
    assert.ok(!isValidRedirectUri(bad), bad);
  }
  assert.equal(CALLBACK_PATH, "/api/google/callback");
});

test("auth URL carries offline access, consent, PKCE S256, exact scopes and the fixed redirect URI", () => {
  const u = new URL(buildGoogleAuthUrl({ clientId: ENV.clientId, redirectUri: REDIRECT, state: "st4te", codeChallenge: "ch" }));
  assert.equal(u.origin + u.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  const p = Object.fromEntries(u.searchParams);
  assert.deepEqual(p, {
    client_id: ENV.clientId, redirect_uri: REDIRECT, response_type: "code",
    scope: "https://www.googleapis.com/auth/business.manage https://www.googleapis.com/auth/userinfo.email",
    access_type: "offline", prompt: "consent", include_granted_scopes: "false",
    code_challenge: "ch", code_challenge_method: "S256", state: "st4te",
  });
  assert.deepEqual([...GOOGLE_SCOPES], p.scope.split(" "));
});

test("PKCE S256 matches RFC 7636 appendix B and sha256/base64url", () => {
  assert.equal(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  const st = newOAuthState("u", "b");
  assert.match(st.codeVerifier, /^[A-Za-z0-9_-]{43}$/);
  assert.match(st.state, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(pkceChallenge(st.codeVerifier), createHash("sha256").update(st.codeVerifier).digest("base64url"));
  assert.notEqual(newOAuthState("u", "b").state, st.state);
});

test("state cookie: sealed round trip, expiry, tampering, other AAD", () => {
  const now = 1_800_000_000_000;
  const st = newOAuthState("user-1", "biz-1", now);
  assert.equal(st.exp, now + STATE_TTL_S * 1000);
  const raw = sealOAuthState(st, enc);
  assert.ok(!raw.includes("user-1") && !raw.includes(st.codeVerifier));
  assert.deepEqual(openOAuthState(raw, dec, now + 1000), st);
  assert.equal(openOAuthState(raw, dec, st.exp), null);           // expirat exact la limită
  assert.equal(openOAuthState(raw, dec, now + 11 * 60_000), null);
  assert.equal(openOAuthState(raw.slice(0, -2) + "AA", dec, now), null);
  assert.equal(openOAuthState(enc(JSON.stringify(st), "google_tokens:biz-1"), dec, now), null); // un token nu e cookie
  assert.equal(openOAuthState(enc(JSON.stringify({ ...st, exp: now + 3_600_000 }), STATE_AAD), dec, now), null); // expirare prea lungă
  assert.equal(openOAuthState(enc(JSON.stringify({ ...st, userId: 5 }), STATE_AAD), dec, now), null);
  assert.equal(openOAuthState(undefined, dec, now), null);
  assert.equal(openOAuthState("x".repeat(5000), dec, now), null);
});

test("state comparison: equal only for identical strings", () => {
  assert.ok(statesMatch("abc", "abc"));
  assert.ok(!statesMatch("abc", "abd"));
  assert.ok(!statesMatch("abc", "abcd"));
  assert.ok(!statesMatch("", ""));
  assert.ok(!statesMatch(null, "abc"));
  assert.ok(!statesMatch(["abc"], "abc"));
});

test("refresh token kept when Google omits it on re-consent", () => {
  assert.equal(pickRefreshToken("v1:new", "v1:old"), "v1:new");
  assert.equal(pickRefreshToken(null, "v1:old"), "v1:old");
  assert.equal(pickRefreshToken(null, null), null);
  assert.equal(pickRefreshToken(null, ""), null);
  assert.equal(pickRefreshToken(null, undefined), null);
});

test("redirect targets stay on the app origin", () => {
  assert.equal(safeAppUrl(REDIRECT, "/dashboard?google=connected").href, "https://e-kudos.com/dashboard?google=connected");
  for (const evil of ["//evil.example/x", "https://evil.example/", "/\\evil.example", "javascript:alert(1)", "dashboard", ""]) {
    assert.equal(safeAppUrl(REDIRECT, evil).href, "https://e-kudos.com/dashboard", evil);
  }
  assert.equal(safeAppUrl("http://localhost:3000/api/google/callback", "/login?next=/dashboard").href, "http://localhost:3000/login?next=/dashboard");
});

test("same-origin check for disconnect: Origin first, Referer fallback, none = rejected", () => {
  const h = (o) => new Headers(o);
  const app = "https://e-kudos.com";
  assert.ok(sameOriginAs(h({ origin: app }), app));
  assert.ok(!sameOriginAs(h({ origin: "https://evil.example" }), app));
  assert.ok(!sameOriginAs(h({ origin: "null" }), app));
  assert.ok(!sameOriginAs(h({ origin: "https://evil.example", referer: app + "/dashboard" }), app));
  assert.ok(sameOriginAs(h({ referer: app + "/dashboard" }), app));
  assert.ok(!sameOriginAs(h({ referer: "https://e-kudos.com.evil.example/" }), app));
  assert.ok(!sameOriginAs(h({}), app));
});

const fakeFetch = (status, body, seen) => async (url, init) => {
  seen?.push({ url: String(url), init });
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
};

test("token exchange: form POST with PKCE verifier; sanitized errors", async () => {
  const seen = [];
  const ok = await exchangeCodeForTokens({ code: "4/abc", codeVerifier: "ver", env: ENV,
    fetchImpl: fakeFetch(200, { access_token: "at", refresh_token: "rt", expires_in: 3599, scope: `${BUSINESS_SCOPE} openid` }, seen) });
  assert.deepEqual(ok, { ok: true, tokens: { accessToken: "at", refreshToken: "rt", expiresIn: 3599, scope: `${BUSINESS_SCOPE} openid` } });
  assert.equal(seen[0].url, "https://oauth2.googleapis.com/token");
  const form = Object.fromEntries(new URLSearchParams(seen[0].init.body));
  assert.deepEqual(form, { grant_type: "authorization_code", code: "4/abc", code_verifier: "ver", client_id: ENV.clientId, client_secret: "shh", redirect_uri: REDIRECT });

  const noRt = await exchangeCodeForTokens({ code: "c", codeVerifier: "v", env: ENV, fetchImpl: fakeFetch(200, { access_token: "at", scope: "" }) });
  assert.equal(noRt.ok && noRt.tokens.refreshToken, null);
  assert.equal(noRt.ok && noRt.tokens.expiresIn, 3600);

  const bad = await exchangeCodeForTokens({ code: "c", codeVerifier: "v", env: ENV,
    fetchImpl: fakeFetch(400, { error: "invalid_grant", error_description: "secret-ish detail shh" }) });
  assert.deepEqual(bad, { ok: false, error: "token_exchange_failed" });
  assert.deepEqual(await exchangeCodeForTokens({ code: "c", codeVerifier: "v", env: ENV, fetchImpl: fakeFetch(200, "not json") }),
    { ok: false, error: "token_invalid_response" });
  assert.deepEqual(await exchangeCodeForTokens({ code: "c", codeVerifier: "v", env: ENV, fetchImpl: fakeFetch(200, { token_type: "Bearer" }) }),
    { ok: false, error: "token_invalid_response" });
  const boom = async () => { throw Object.assign(new Error("x"), { name: "TimeoutError" }); };
  assert.deepEqual(await exchangeCodeForTokens({ code: "c", codeVerifier: "v", env: ENV, fetchImpl: boom }), { ok: false, error: "token_timeout" });
});

test("scope check, email lookup and revoke never throw", async () => {
  assert.ok(hasBusinessScope(`openid ${BUSINESS_SCOPE} https://www.googleapis.com/auth/userinfo.email`));
  assert.ok(!hasBusinessScope("https://www.googleapis.com/auth/userinfo.email"));
  assert.ok(!hasBusinessScope(`${BUSINESS_SCOPE}.readonly`));
  assert.equal(await fetchGoogleUserEmail("at", fakeFetch(200, { email: "owner@example.com" })), "owner@example.com");
  assert.equal(await fetchGoogleUserEmail("at", fakeFetch(401, { error: "x" })), null);
  assert.equal(await fetchGoogleUserEmail("at", fakeFetch(200, { email: "<script>" })), null);
  assert.equal(await fetchGoogleUserEmail("at", async () => { throw new Error("net"); }), null);
  assert.equal(await revokeGoogleToken("t", fakeFetch(200, {})), true);
  assert.equal(await revokeGoogleToken("t", fakeFetch(400, { error: "invalid_token" })), true);
  assert.equal(await revokeGoogleToken("t", fakeFetch(503, {})), false);
  assert.equal(await revokeGoogleToken("t", async () => { throw new Error("net"); }), false);
  assert.equal(await revokeGoogleToken("", fakeFetch(200, {})), false);
});

test("dashboard banner accepts only listed values; reasons have both languages", async () => {
  assert.deepEqual(parseGoogleBanner("connected", undefined), { status: "connected", reason: null });
  assert.deepEqual(parseGoogleBanner("error", "scope_missing"), { status: "error", reason: "scope_missing" });
  assert.deepEqual(parseGoogleBanner("error", "<img onerror=x>"), { status: "error", reason: null });
  assert.deepEqual(parseGoogleBanner("cancelled", "scope_missing"), { status: "cancelled", reason: null });
  assert.equal(parseGoogleBanner("hacked", "x"), null);
  assert.equal(parseGoogleBanner(undefined, undefined), null);
  assert.deepEqual(parseGoogleBanner(["error", "connected"], ["config"]), { status: "error", reason: "config" });
  assert.equal(dashboardPath("error", "state_invalid"), "/dashboard?google=error&reason=state_invalid");
  assert.equal(dashboardPath("connected", "config"), "/dashboard?google=connected");
  // Fiecare motiv are text EN și RO (lib/i18n.tsx nu poate fi importat aici: verificăm sursa)
  const { readFile } = await import("node:fs/promises");
  const src = await readFile(new URL("../lib/i18n.tsx", import.meta.url), "utf8");
  for (const r of GOOGLE_REASONS) assert.equal(src.split(`\n      ${r}: "`).length - 1, 2, r);
});

test("migration 013 locks google_tokens to service_role and destroys nothing", async () => {
  const { readFile } = await import("node:fs/promises");
  const sql = (await readFile(new URL("../supabase/migrations/013_google_oauth_foundation.sql", import.meta.url), "utf8"))
    .split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").toLowerCase();
  assert.match(sql, /revoke all on table public\.%i from public, anon, authenticated, service_role/);
  assert.match(sql, /google_tokens_no_plain_/);
  assert.match(sql, /grant select, insert, update, delete on table public\.google_tokens to service_role;/);
  assert.doesNotMatch(sql, /grant [^;]* to [^;]*\b(anon|authenticated)\b/);
  assert.doesNotMatch(sql, /drop (table|column)|truncate|delete from/);
  assert.match(sql, /on delete cascade/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /reply_drafts_google_review_row_idx/);
  assert.match(sql, /notify pgrst, 'reload schema';\s*$/);
});

test("redirect URI must be on the host that started the flow", () => {
  assert.ok(redirectHostMatches(REDIRECT, "e-kudos.com"));
  assert.ok(redirectHostMatches(REDIRECT, "E-Kudos.com "));
  assert.ok(!redirectHostMatches(REDIRECT, "app-reviews-git-x-crb93.vercel.app"));
  assert.ok(!redirectHostMatches(REDIRECT, "www.e-kudos.com"));
  assert.ok(!redirectHostMatches(REDIRECT, null));
  assert.ok(redirectHostMatches("http://localhost:3000/api/google/callback", "localhost:3000"));
});
