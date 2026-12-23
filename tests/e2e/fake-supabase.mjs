// Supabase minimal, în memorie, pentru testele din browser (tests/e2e): PostgREST + Auth, doar ce folosesc paginile.
// Fără rețea externă și fără date reale. `state` se poate citi și schimba din test.
import { createServer } from "node:http";

export const OWNER = "00000000-0000-4000-8000-000000000001";
export const BIZ = "11111111-1111-4111-8111-111111111111";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

export async function startFakeSupabase(port = 0) {
  const user = { id: OWNER, aud: "authenticated", role: "authenticated", email: "owner@example.test", user_metadata: { lang: "ro" }, app_metadata: {} };
  const state = {
    business: { id: BIZ, owner_id: OWNER, name: "Cafeneaua Test", slug: "test-abcd", google_review_url: "https://g.page/r/abc/review", logo_url: null, default_lang: null, email_alerts: true, created_at: "2026-01-01T00:00:00Z" },
    feedback: [
      { id: "22222222-2222-4222-8222-222222222221", business_id: BIZ, rating: 2, message: "A durat cam mult.", contact: "0722123456", status: "new", created_at: "2026-12-20T10:00:00Z" },
      { id: "22222222-2222-4222-8222-222222222222", business_id: BIZ, rating: 5, message: null, contact: null, status: "new", created_at: "2026-12-19T10:00:00Z" },
      { id: "22222222-2222-4222-8222-222222222223", business_id: BIZ, rating: 3, message: "Ok.", contact: null, status: "resolved", created_at: "2026-12-18T10:00:00Z" },
    ],
    saves: [], events: [], mutes: [],
  };
  const range = (n) => ({ scans: n * 3, ratings: n, google: 1, private: 1, dist: [0, 1, 1, 0, n - 2] });
  const rpc = {
    public_business: (a) => (a.p_slug === state.business.slug ? [{ name: state.business.name, google_review_url: state.business.google_review_url, logo_url: state.business.logo_url, default_lang: state.business.default_lang }] : []),
    submit_feedback: (a) => { state.saves.push(a); return a.p_id ?? "33333333-3333-4333-8333-333333333333"; },
    track_event: (a) => { state.events.push(a.p_kind); return null; },
    mute_alerts: (a) => { state.mutes.push(a.p_business_id); if (a.p_business_id !== state.business.id) return false; state.business.email_alerts = false; return true; },
    business_stats: () => ({ ranges: { 7: range(3), 30: range(5), all: range(9) }, daily: Array.from({ length: 14 }, (_, i) => ({ d: `2026-12-${String(i + 5).padStart(2, "0")}`, scans: i % 4, ratings: i % 3 })) }),
  };
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*", "Access-Control-Expose-Headers": "*" };
    const send = (body, status = 200, headers = {}) => { res.writeHead(status, { "Content-Type": "application/json", ...cors, ...headers }); res.end(req.method === "HEAD" || body === undefined ? undefined : JSON.stringify(body)); };
    if (req.method === "OPTIONS") return send(undefined, 204);
    let raw = "";
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {};
    const name = u.pathname.split("/").pop();
    if (u.pathname.startsWith("/auth/v1/user")) return send(user);
    if (u.pathname.startsWith("/auth/v1/")) return send({});
    if (u.pathname.startsWith("/rest/v1/rpc/")) return rpc[name] ? send(rpc[name](body)) : send({ code: "PGRST202", message: "not found" }, 404);
    if (name === "businesses") {
      if (req.method === "PATCH") Object.assign(state.business, body);
      return send(/vnd\.pgrst\.object/.test(req.headers.accept ?? "") ? state.business : [state.business]);
    }
    if (name === "feedback") {
      const st = u.searchParams.get("status"), msg = u.searchParams.get("message");
      const rows = state.feedback.filter((r) => (msg !== "not.is.null" || r.message) && (!st || (st === "eq.new" ? r.status === "new" : r.status !== "new")));
      return send(rows, 200, { "Content-Range": `0-${rows.length}/${rows.length}` });
    }
    return send([], 200, { "Content-Range": "*/0" });
  });
  await new Promise((ok) => server.listen(port, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${server.address().port}`;
  // Sesiunea proprietarului, în formatul @supabase/ssr (cookie citit și de middleware, și de browser)
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: OWNER, email: user.email, exp, role: "authenticated", session_id: OWNER, amr: [{ method: "password" }] })}.${Buffer.from("sig").toString("base64url")}`;
  const session = { access_token: jwt, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user };
  const cookie = { name: "sb-127-auth-token", value: `base64-${b64(session)}` };
  return { url, state, cookie, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }) };
}
