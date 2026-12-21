import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Criptare AES-256-GCM pentru secrete păstrate pe server (tokenuri Google OAuth, cookie-ul de stare OAuth).
// Format: v1:<iv_b64>:<tag_b64>:<cipher_b64> (IV aleator de 12 octeți, tag de autentificare de 16).
// Cheia: TOKEN_ENCRYPTION_KEY = exact 32 de octeți în base64 (`openssl rand -base64 32`), doar pe server.
// `aad` (opțional) leagă textul criptat de un context (ex. ID-ul afacerii): un token copiat
// în rândul altei afaceri sau cookie-ul folosit ca token nu se mai pot decripta.
// Fără importuri din alte fișiere lib/ (testele îl încarcă direct cu Node).
// Mesajele de eroare sunt coduri fixe: nu conțin niciodată cheia sau textul.

export const TOKEN_KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const VERSION = "v1";

// base64 strict: doar forma canonică (Node decodează altfel orice șir, ignorând caracterele invalide)
function strictB64(s: string): Buffer | null {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(s) || s.length % 4 !== 0) return null;
  const buf = Buffer.from(s, "base64");
  return buf.toString("base64") === s ? buf : null;
}

export function parseTokenKey(raw: string | undefined | null): Buffer {
  const v = (raw ?? "").trim();
  if (!v) throw new Error("token_key_missing");
  const key = strictB64(v);
  if (!key || key.length !== TOKEN_KEY_BYTES) throw new Error("token_key_invalid");
  return key;
}

// Cheia din mediu, citită la fiecare apel (fără cache: o cheie schimbată în Vercel intră la următorul deploy)
export const tokenKey = (): Buffer => parseTokenKey(process.env.TOKEN_ENCRYPTION_KEY);

function checkKey(key: Buffer) {
  if (!Buffer.isBuffer(key) || key.length !== TOKEN_KEY_BYTES) throw new Error("token_key_invalid");
}

export function encryptSecret(plaintext: string, key: Buffer = tokenKey(), aad?: string): string {
  checkKey(key);
  if (typeof plaintext !== "string") throw new Error("token_encrypt_failed");
  const iv = randomBytes(IV_BYTES);
  const c = createCipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
  if (aad !== undefined) c.setAAD(Buffer.from(aad, "utf8"));
  const enc = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return [VERSION, iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(":");
}

export function decryptSecret(payload: string, key: Buffer = tokenKey(), aad?: string): string {
  checkKey(key);
  if (typeof payload !== "string") throw new Error("token_format_invalid");
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) throw new Error("token_format_invalid");
  const iv = strictB64(parts[1]);
  const tag = strictB64(parts[2]);
  const enc = strictB64(parts[3]);
  if (!iv || iv.length !== IV_BYTES || !tag || tag.length !== TAG_BYTES || !enc) throw new Error("token_format_invalid");
  try {
    const d = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: TAG_BYTES });
    if (aad !== undefined) d.setAAD(Buffer.from(aad, "utf8"));
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
  } catch {
    throw new Error("token_decrypt_failed");
  }
}
