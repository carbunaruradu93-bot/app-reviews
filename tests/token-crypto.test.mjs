// AES-256-GCM pentru tokenurile Google și cookie-ul de stare OAuth (lib/token-crypto.ts). npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { TOKEN_KEY_BYTES, decryptSecret, encryptSecret, parseTokenKey } from "../lib/token-crypto.ts";

const key = randomBytes(TOKEN_KEY_BYTES);
const b64 = (s) => Buffer.from(s, "base64");

test("round trip, including empty and non-ASCII text", () => {
  for (const s of ["ya29.a0-token_value", "", "ăîșț 🙂 1//refresh"]) {
    assert.equal(decryptSecret(encryptSecret(s, key), key), s);
  }
});

test("format v1:<iv>:<tag>:<cipher>, random 12-byte IV per call", () => {
  const a = encryptSecret("same", key);
  const b = encryptSecret("same", key);
  assert.notEqual(a, b);
  const [v, iv, tag] = a.split(":");
  assert.equal(v, "v1");
  assert.equal(b64(iv).length, 12);
  assert.equal(b64(tag).length, 16);
  assert.notEqual(a.split(":")[1], b.split(":")[1]);
  assert.ok(!a.includes("same"));
});

test("tampered cipher, tag or IV, wrong key and wrong AAD are rejected", () => {
  const p = encryptSecret("secret-token", key, "ctx-a");
  const parts = p.split(":");
  const flip = (s) => { const x = b64(s); x[0] ^= 1; return x.toString("base64"); };
  for (const i of [1, 2, 3]) {
    const bad = [...parts]; bad[i] = flip(bad[i]);
    assert.throws(() => decryptSecret(bad.join(":"), key, "ctx-a"), /token_decrypt_failed/);
  }
  assert.throws(() => decryptSecret(p, randomBytes(32), "ctx-a"), /token_decrypt_failed/);
  assert.throws(() => decryptSecret(p, key, "ctx-b"), /token_decrypt_failed/);
  assert.throws(() => decryptSecret(p, key), /token_decrypt_failed/);
  assert.equal(decryptSecret(p, key, "ctx-a"), "secret-token");
});

test("invalid version or format is rejected before decrypting", () => {
  const p = encryptSecret("x", key);
  const [, iv, tag, c] = p.split(":");
  for (const bad of ["", "v1", `v2:${iv}:${tag}:${c}`, `v1:${iv}:${tag}`, `v1:${iv}:${tag}:${c}:extra`,
    `v1:${Buffer.alloc(8).toString("base64")}:${tag}:${c}`, `v1:${iv}:${Buffer.alloc(8).toString("base64")}:${c}`,
    `v1:${iv}:${tag}:not*base64`, `v1:${iv}:${tag}:${c}\n`]) {
    assert.throws(() => decryptSecret(bad, key), /token_format_invalid/, bad);
  }
});

test("key must be exactly 32 bytes of canonical base64; errors never contain the key", () => {
  const good = randomBytes(32).toString("base64");
  assert.equal(parseTokenKey(good).length, 32);
  assert.equal(parseTokenKey(`  ${good}\n`).length, 32);
  assert.throws(() => parseTokenKey(undefined), /token_key_missing/);
  assert.throws(() => parseTokenKey(""), /token_key_missing/);
  const short = randomBytes(16).toString("base64");
  const long = randomBytes(48).toString("base64");
  for (const bad of [short, long, "not base64 at all!!", good.slice(0, -1), Buffer.alloc(32).toString("hex")]) {
    assert.throws(() => parseTokenKey(bad), (e) => e.message === "token_key_invalid" && !e.message.includes(bad));
  }
  assert.throws(() => encryptSecret("x", randomBytes(16)), /token_key_invalid/);
  assert.throws(() => decryptSecret("v1:a:b:c", Buffer.alloc(31)), /token_key_invalid/);
});
