import { test } from "node:test";
import assert from "node:assert/strict";
import {
  recoveryState, makeMarker, parseMarker, amrHasRecovery, parseOtpType, tokenHashOk,
  sessionIdOf, jwtPayload, RECOVERY_WINDOW_S, markerCookie, RECOVERY_COOKIE_MAX_AGE_S,
} from "../lib/recovery.ts";

const SID = "3f1c2b9a-1d2e-4f5a-8b6c-7d8e9f0a1b2c";
const OTHER = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const USER = "11111111-2222-4333-8444-555555555555";
const NOW = 1_800_000_000;
const pwd = { sub: USER, session_id: SID, amr: [{ method: "password", timestamp: NOW - 100 }] };
const rec = { sub: USER, session_id: SID, amr: [{ method: "recovery", timestamp: NOW - 100 }] };

test("no session is never a recovery session", () => {
  assert.equal(recoveryState(null, makeMarker(SID, NOW), NOW), "none");
  assert.equal(recoveryState({}, undefined, NOW), "none");
});

test("normal session without marker = none", () => {
  assert.equal(recoveryState(pwd, undefined, NOW), "none");
  assert.equal(recoveryState({ ...pwd, amr: ["oauth"] }, null, NOW), "none");
});

test("fresh marker for this session = active (amr recovery or otp)", () => {
  assert.equal(recoveryState(rec, makeMarker(SID, NOW - 60), NOW), "active");
  assert.equal(recoveryState({ ...pwd, amr: [{ method: "otp" }] }, makeMarker(SID, NOW), NOW), "active");
  assert.equal(recoveryState(rec, makeMarker(SID.toUpperCase(), NOW), NOW), "active");
  assert.equal(recoveryState(rec, makeMarker(SID, NOW - RECOVERY_WINDOW_S), NOW), "active");
});

test("marker older than 15 minutes = expired (signed out), not access", () => {
  assert.equal(recoveryState(rec, makeMarker(SID, NOW - RECOVERY_WINDOW_S - 1), NOW), "expired");
  assert.equal(recoveryState(pwd, makeMarker(SID, NOW - 3600), NOW), "expired");
  // Ceas din viitor (cookie falsificat): nu prelungește fereastra
  assert.equal(recoveryState(rec, makeMarker(SID, NOW + 3600), NOW), "expired");
});

test("missing or deleted marker while amr says recovery = expired", () => {
  assert.equal(recoveryState(rec, undefined, NOW), "expired");
  assert.equal(recoveryState(rec, "garbage", NOW), "expired");
  assert.equal(recoveryState({ ...rec, amr: ["recovery"] }, null, NOW), "expired");
});

test("marker from another (older) session does not touch a new normal login", () => {
  assert.equal(recoveryState(pwd, makeMarker(OTHER, NOW), NOW), "none");
  // …dar o sesiune nouă de resetare fără cookie propriu rămâne închisă
  assert.equal(recoveryState(rec, makeMarker(OTHER, NOW), NOW), "expired");
});

test("legacy marker (bare user id, before this version) = expired", () => {
  assert.equal(recoveryState(pwd, USER, NOW), "expired");
  assert.equal(recoveryState(pwd, OTHER, NOW), "none");
});

test("after reset + sign-in with new password: new session, stale marker ignored", () => {
  const fresh = { sub: USER, session_id: OTHER, amr: [{ method: "password" }] };
  assert.equal(recoveryState(fresh, makeMarker(SID, NOW - 30), NOW), "none");
});

test("marker format and cookie options", () => {
  assert.deepEqual(parseMarker(makeMarker(SID, NOW)), { sessionId: SID, issuedAt: NOW });
  for (const bad of ["", "v1.x.1", `v2.${SID}.1`, `v1.${SID}.`, `v1.${SID}.1.2`, `v1.${SID}.-5`]) assert.equal(parseMarker(bad), null, bad);
  const c = markerCookie(SID, true, NOW);
  assert.equal(c.value, makeMarker(SID, NOW));
  assert.deepEqual(c.options, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: RECOVERY_COOKIE_MAX_AGE_S });
  assert.ok(RECOVERY_COOKIE_MAX_AGE_S > RECOVERY_WINDOW_S);
});

test("amr detection accepts objects and strings only", () => {
  assert.equal(amrHasRecovery([{ method: "recovery" }]), true);
  assert.equal(amrHasRecovery(["recovery"]), true);
  assert.equal(amrHasRecovery([{ method: "mfa/recovery_code" }]), false);
  assert.equal(amrHasRecovery("recovery"), false);
  assert.equal(amrHasRecovery([null, 1, {}]), false);
});

test("OTP type allowlist is strict", () => {
  for (const t of ["recovery", "signup", "email", "invite", "email_change", "magiclink"]) assert.equal(parseOtpType(t), t);
  for (const t of [null, undefined, "", "Recovery", "sms", "phone_change", "recovery ", "__proto__", "toString"]) assert.equal(parseOtpType(t), null, String(t));
});

test("token_hash shape check", () => {
  assert.equal(tokenHashOk("a".repeat(56)), true);
  assert.equal(tokenHashOk("pkce_0123456789abcdef"), true);
  for (const t of [null, "", "short", "a".repeat(129), "abc def ghij", "abc/../../x", "<script>alert(1)"]) assert.equal(tokenHashOk(t), false, String(t));
});

test("session id comes from a freshly issued access token", () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const tok = `${b64({ alg: "ES256" })}.${b64({ sub: USER, session_id: SID, note: "ș" })}.sig`;
  assert.equal(sessionIdOf(tok), SID);
  assert.equal(jwtPayload(tok).note, "ș");
  assert.equal(sessionIdOf(`${b64({})}.${b64({ session_id: "nope" })}.x`), null);
  assert.equal(sessionIdOf("not-a-jwt"), null);
  assert.equal(sessionIdOf(undefined), null);
});
