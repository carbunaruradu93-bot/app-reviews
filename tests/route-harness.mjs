// Încarcă rutele reale din app/api cu Node: „@/” → fișierele .ts, „server-only” și sesiunea Supabase
// înlocuite, iar `fetch` spre Supabase (PostgREST) și Google e simulat de fiecare test.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const mod = (src) => `data:text/javascript,${encodeURIComponent(src)}`;
const STUBS = {
  "server-only": mod("export {}"),
  "@/lib/supabase/server": mod("export const supabaseServer = async () => globalThis.__sb;"),
};
registerHooks({
  resolve(spec, ctx, next) {
    if (STUBS[spec]) return { url: STUBS[spec], shortCircuit: true };
    if (spec === "next/server") return next("next/server.js", ctx);
    if (spec.startsWith("@/")) {
      const f = join(ROOT, `${spec.slice(2)}.ts`);
      if (existsSync(f)) return { url: pathToFileURL(f).href, shortCircuit: true };
    }
    return next(spec, ctx);
  },
});

export const ORIGIN = "http://localhost:3000";
Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: "http://supabase.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  GOOGLE_OAUTH_CLIENT_ID: "cid", GOOGLE_OAUTH_CLIENT_SECRET: "client-secret-value", GOOGLE_OAUTH_REDIRECT_URI: `${ORIGIN}/api/google/callback`,
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
});

export const json = (body, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
export const post = (path, body = {}, headers = {}) => new Request(ORIGIN + path, {
  method: "POST", headers: { "Content-Type": "application/json", Origin: ORIGIN, ...headers }, body: JSON.stringify(body),
});

// Sesiunea proprietarului afacerii `id` (claims = ce mai conține JWT-ul)
export function signIn(id, claims = {}) {
  const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: { id, owner_id: "owner" }, error: null }) };
  globalThis.__sb = { from: () => q, auth: { getClaims: async () => ({ data: { claims: { sub: "owner", ...claims } }, error: null }), getUser: async () => ({ data: { user: { id: "owner" } } }) } };
}

// PostgREST minimal în memorie (filtrele folosite de rutele Google) + răspunsurile Google date de test.
// `google(url, init)` întoarce un Response; `calls` = URL-urile Google cerute.
// `onQuery({ name, method, tables })` rulează înaintea fiecărei cereri spre baza de date (curse între rute).
export function fakeBackend({ tables, google, onQuery }) {
  const calls = [];
  const match = (row, params) => [...params].every(([k, v]) => {
    if (["select", "limit", "order", "columns", "on_conflict"].includes(k)) return true;
    if (v === "not.is.null") return row[k] != null;
    if (v === "is.null") return row[k] == null;
    const [, op, val] = /^(eq|neq|lt|gt)\.(.*)$/s.exec(v);
    return op === "eq" ? String(row[k]) === val : op === "neq" ? String(row[k]) !== val : op === "gt" ? row[k] != null && row[k] > val : row[k] < val;
  });
  globalThis.fetch = async (input, init = {}) => {
    const u = new URL(typeof input === "string" ? input : input.url ?? input);
    if (u.origin !== "http://supabase.test") { calls.push(u.href); return google(u.href, init); }
    const name = u.pathname.split("/").pop();
    const method = init.method ?? "GET";
    await onQuery?.({ name, method, tables });
    const rows = tables[name]; // de aici fără await: filtrarea și scrierea sunt atomice, ca un UPDATE în Postgres
    // Ca PostgREST 12.0–14.1: .or() pe o scriere cu return=representation dă 42703 (G2), deci rutele nu îl folosesc
    if (u.searchParams.has("or")) return json({ code: "42703", message: "column does not exist" }, 400);
    const hit = rows.filter((r) => match(r, u.searchParams));
    if (method === "HEAD") return new Response(null, { headers: { "content-range": `*/${hit.length}` } });
    if (method === "PATCH") hit.forEach((r) => Object.assign(r, JSON.parse(init.body)));
    if (method === "DELETE") tables[name] = rows.filter((r) => !hit.includes(r));
    if (method === "POST") {
      for (const n of [JSON.parse(init.body)].flat()) {
        const old = rows.find((r) => r.business_id === n.business_id && r.google_review_id === n.google_review_id);
        if (old) Object.assign(old, n); else rows.push(n);
      }
    }
    return json(method === "POST" ? [] : hit, method === "POST" ? 201 : 200);
  };
  return { calls, tables };
}

// Rulează fn cu console.error / warn captate (testele verifică și că logul nu conține secrete)
export async function captureLogs(fn) {
  const lines = [], { error, warn } = console;
  console.error = console.warn = (...a) => { lines.push(a.map(String).join(" ")); };
  try { return { result: await fn(), log: lines.join("\n") }; } finally { Object.assign(console, { error, warn }); }
}
