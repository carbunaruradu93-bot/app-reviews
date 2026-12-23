// Plafoanele alertelor (SEC-01 / A1): locul se rezervă înainte de Resend. npm test
// Ultimele două teste rulează migrările 020 și 021 pe un Postgres real: doar cu TEST_DATABASE_URL (CI îl setează;
// baza trebuie să fie de unică folosință: testul creează și șterge tabele).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { ORIGIN, captureLogs, json } from "./route-harness.mjs";
import { ALERTS_PER_BUSINESS_DAY, ALERTS_PER_HOUR, ALERTS_RESERVED_PER_BUSINESS, globalHardCap } from "../lib/alert-cap.ts";

Object.assign(process.env, { NOTIFY_WEBHOOK_SECRET: "hook", RESEND_API_KEY: "re_key123" });
const { POST } = await import("../app/api/notify/route.ts");

// alert_log în memorie; `reserve(args, log)` = răspunsul lui reserve_alert
function backend({ reserve, resend = () => json({ id: "m" }) }) {
  const b = { log: new Map(), failures: [], sent: 0, released: [] };
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input), body = init.body ? JSON.parse(init.body) : null;
    await new Promise((r) => setTimeout(r, 1));
    if (u.includes("resend.com")) { const r = resend(); if (r.ok) b.sent++; return r; }
    if (u.includes("/auth/v1/admin/users")) return json({ id: "o", email: "owner@example.test", user_metadata: {} });
    if (u.includes("/businesses")) return json([{ id: "b1", owner_id: "00000000-0000-4000-8000-000000000001", name: "Biz" }]);
    if (u.endsWith("/rpc/reserve_alert")) return reserve(body, b.log);
    if (u.endsWith("/rpc/release_alert")) { b.released.push(body.p_id); b.log.delete(body.p_id); return new Response(null, { status: 204 }); }
    if (u.includes("/alert_failures")) { b.failures.push(body.reason); return json([], 201); }
    if (init.method === "HEAD") return new Response(null, { headers: { "content-range": `*/${b.log.size}` } });
    if (u.includes("/alert_log")) { b.log.set(body.feedback_id, 1); return json([], 201); }
    throw new Error(`unexpected ${u}`);
  };
  return b;
}
const notify = async (id = "f1") => {
  const r = await POST(new Request(`${ORIGIN}/api/notify`, { method: "POST", headers: { "x-webhook-secret": "hook", "content-type": "application/json" },
    body: JSON.stringify({ type: "INSERT", table: "feedback", schema: "public", record: { id, business_id: "b1", rating: 1, message: "slab" } }) }));
  return { status: r.status, ...(await r.json()) };
};
const quiet = async (fn) => (await captureLogs(fn)).result;
const atomic = (a, log) => { if (log.size >= a.p_per_hour) return json("hourly_cap"); log.set(a.p_id, a); return json("reserved"); };

test("60 webhooks at once: only as many emails as reserved slots, the rest recorded", async () => {
  const b = backend({ reserve: atomic });
  await quiet(() => Promise.all(Array.from({ length: 60 }, (_, i) => notify(`f${i}`))));
  assert.equal(b.sent, ALERTS_PER_HOUR);
  assert.deepEqual(b.failures, Array(60 - ALERTS_PER_HOUR).fill("cap:hourly_cap"));
  const { p_id, p_business_id, p_feedback_id, ...caps } = [...b.log.values()][0];
  assert.ok(p_id && p_business_id === "b1" && p_feedback_id.startsWith("f"));
  assert.deepEqual(caps, { p_per_hour: ALERTS_PER_HOUR, p_per_day: ALERTS_PER_BUSINESS_DAY, p_reserved_per_day: ALERTS_RESERVED_PER_BUSINESS, p_global_day: 70, p_global_hard: globalHardCap(70) });
});

test("a failed email gives its slot back and is recorded", async () => {
  const b = backend({ reserve: atomic, resend: () => json({ message: "bad" }, 422) });
  assert.equal((await quiet(notify)).error, "send");
  assert.deepEqual([b.log.size, b.released.length, b.failures.length], [0, 1, 1]);
});

test("no confirmed slot, no email", async () => {
  for (const reserve of [() => json({ code: "57014", message: "canceling statement" }, 500), () => json(null), () => { throw new DOMException("supabase_timeout", "AbortError"); }]) {
    const b = backend({ reserve });
    const r = await quiet(notify);
    assert.deepEqual([r.status, r.error, b.sent, b.failures.length], [500, "reserve", 0, 1]);
    assert.doesNotMatch(JSON.stringify(r) + b.failures, /canceling|supabase_timeout/);
  }
  const gone = backend({ reserve: () => json("feedback_deleted") });
  assert.equal((await quiet(notify)).skipped, "feedback_deleted");
  assert.deepEqual([gone.sent, gone.failures.length], [0, 0]);
});

test("before migration 020: alerts still go out, counted as before", async () => {
  const missing = () => json({ code: "PGRST202", message: "not found" }, 404);
  const b = backend({ reserve: missing });
  assert.equal((await quiet(notify)).ok, true);
  assert.deepEqual([b.sent, b.log.has("f1")], [1, true]);
  assert.equal((await quiet(notify)).skipped, "already_alerted");
});

const DB = process.env.TEST_DATABASE_URL;
test("migration 020 on Postgres: the caps hold with simultaneous connections", { skip: DB ? false : "set TEST_DATABASE_URL to a throwaway database" }, async () => {
  const args = (sql) => [DB, "-v", "ON_ERROR_STOP=1", "-qAtc", sql];
  const sql = (s) => execFileSync("psql", args(s), { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  sql(`do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role'] loop
         if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if; end loop; end $$;
       drop table if exists public.alert_log, public.feedback, public.businesses cascade;
       create table public.businesses (id uuid primary key);
       create table public.feedback (id uuid primary key, business_id uuid not null references public.businesses(id) on delete cascade);`);
  const m9 = readFileSync(new URL("../supabase/migrations/009_phase1_hardening.sql", import.meta.url), "utf8");
  sql(m9.slice(m9.indexOf("create table if not exists public.alert_log"), m9.indexOf("grant select, insert on public.alert_log")));
  execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-q", "-f", new URL("../supabase/migrations/020_reserve_alert.sql", import.meta.url).pathname]);
  sql(`insert into public.businesses select ('00000000-0000-4000-8000-' || lpad(b::text, 12, '0'))::uuid from generate_series(1, 9) b;
       insert into public.feedback select ('00000000-0000-4000-8000-' || lpad((b * 1000 + f)::text, 12, '0'))::uuid, ('00000000-0000-4000-8000-' || lpad(b::text, 12, '0'))::uuid
         from generate_series(1, 9) b, generate_series(1, 60) f;`);
  const run = promisify(execFile);
  // Fiecare psql = o conexiune; pornesc împreună și cer câte `each` locuri, fiecare în tranzacția lui
  const burst = async (calls, conns = 20) => {
    const parts = Array.from({ length: conns }, (_, c) => calls.filter((_, i) => i % conns === c)).filter((p) => p.length);
    const out = await Promise.all(parts.map((p) => run("psql", [DB, "-v", "ON_ERROR_STOP=1", "-qAt", ...p.flatMap(([b, f]) =>
      ["-c", `select public.reserve_alert(gen_random_uuid(), '${id(b)}', '${id(b * 1000 + f)}', 15, 30, 5, 70, 91)`])])));
    return out.flatMap((o) => o.stdout.trim().split("\n")).reduce((n, r) => ({ ...n, [r]: (n[r] ?? 0) + 1 }), {});
  };
  const all = (b, n) => Array.from({ length: n }, (_, i) => [b, i + 1]);
  assert.deepEqual(await burst(all(1, 60)), { reserved: 15, hourly_cap: 45 });
  assert.deepEqual(await burst(Array(40).fill([2, 1])), { reserved: 1, already_alerted: 39 });
  // Plafonul global sub rafală: 9 afaceri × 60 deodată → fiecare își primește cel puțin cele 5 rezervate, total cel mult 91
  const mixed = await burst(Array.from({ length: 60 }, (_, i) => Array.from({ length: 9 }, (_, b) => [b + 1, i + 1])).flat());
  const total = Number(sql("select count(*) from public.alert_log"));
  assert.ok(total >= 70 && total <= 91, `total ${total}, ${JSON.stringify(mixed)}`);
  assert.ok(Number(sql("select min(n) from (select count(*) n from public.alert_log group by business_id) x")) >= 5);
  // Eliberarea șterge doar rezervarea ei; feedback șters = nimic de trimis
  const [row] = sql("select id from public.alert_log limit 1").split("\n");
  sql(`select public.release_alert('${row}'); select public.release_alert(gen_random_uuid());`);
  assert.equal(Number(sql("select count(*) from public.alert_log")), total - 1);
  sql("delete from public.alert_log");
  assert.equal(sql(`select public.reserve_alert(gen_random_uuid(), '${id(3)}', gen_random_uuid(), 15, 30, 5, 70, 91)`), "feedback_deleted");
  assert.equal(sql(`select string_agg(r.rolname, ',') from pg_roles r where r.rolname in ('anon','authenticated','service_role')
    and has_function_privilege(r.oid, 'public.reserve_alert(uuid,uuid,uuid,int,int,int,int,int)', 'execute')`), "service_role");
  sql("drop table public.alert_log, public.feedback, public.businesses cascade; drop function public.release_alert(uuid); drop function public.reserve_alert(uuid,uuid,uuid,int,int,int,int,int);");
});

// Aici, nu în alt fișier: ambele teste folosesc tabelul public.businesses, iar fișierele de test rulează în paralel
test("migration 021 on Postgres: owners switch their own alerts, the email link can only turn them off", { skip: DB ? false : "set TEST_DATABASE_URL to a throwaway database" }, () => {
  const file = new URL("../supabase/migrations/021_mute_alert_emails.sql", import.meta.url).pathname;
  const sql = (s) => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-qAtc", s], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  // Rolul și utilizatorul (test.uid, în locul lui auth.uid()) durează cât tranzacția
  const as = (role, uid, s) => sql(`begin; set local role ${role}; set local test.uid = '${uid}'; ${s}; commit;`);
  const denied = (fn) => assert.throws(fn, /permission denied/);
  // Interogările read-only din antetul migrării, exact cum le lipește proprietarul
  const header = readFileSync(file, "utf8").split("\nbegin;")[0].split("\n").map((l) => l.replace(/^--\s?/, ""));
  const query = (from) => { const a = header.findIndex((l) => l.startsWith(from)); const b = header.findIndex((l, i) => i > a && /^\s+select /.test(l)); return header.slice(b, header.findIndex((l, i) => i >= b && l.endsWith(";")) + 1).join("\n"); };
  const [a, b] = ["00000000-0000-4000-8000-00000000000a", "00000000-0000-4000-8000-00000000000b"];
  sql(`do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role'] loop
         if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if; end loop; end $$;
       drop table if exists public.alert_log, public.feedback, public.businesses cascade;
       create table public.businesses (id uuid primary key, owner_id uuid, name text, google_review_url text, logo_url text, default_lang text);
       alter table public.businesses enable row level security;
       create policy sel on public.businesses for select using (owner_id::text = current_setting('test.uid', true));
       create policy upd on public.businesses for update using (owner_id::text = current_setting('test.uid', true));
       grant usage on schema public to anon, authenticated, service_role;
       grant select on public.businesses to authenticated, service_role;
       grant update (google_review_url, logo_url, default_lang) on public.businesses to authenticated;
       insert into public.businesses (id, owner_id, name) values ('${a}', '${a}', 'A'), ('${b}', '${b}', 'B');`);
  assert.equal(sql(query("READ-ONLY CHECK FIRST")), "businesses|f|f|{default_lang,google_review_url,logo_url}|f");
  const run = () => execFileSync("psql", [DB, "-v", "ON_ERROR_STOP=1", "-q", "-f", file], { stdio: ["ignore", "ignore", "pipe"] });
  run();
  assert.equal(sql(query("VERIFY AFTERWARDS")), "boolean|t|true|0|{default_lang,email_alerts,google_review_url,logo_url}|f|f|t|{service_role}");
  const state = () => sql("select string_agg(name || email_alerts::text, ',' order by name) from public.businesses");
  // Linkul din email: doar service_role, doar oprire
  denied(() => as("anon", a, `select public.mute_alerts('${a}')`));
  denied(() => as("authenticated", a, `select public.mute_alerts('${b}')`));
  denied(() => as("service_role", "", "update public.businesses set email_alerts = true"));
  assert.equal(as("service_role", "", `select public.mute_alerts('${a}')`), "t");
  assert.equal(as("service_role", "", `select public.mute_alerts('${a.replace("a", "f")}')`), "f");
  assert.equal(state(), "Afalse,Btrue");
  run(); // rulată din nou: nu repornește alertele nimănui
  assert.equal(state(), "Afalse,Btrue");
  // Panoul: doar rândul lui și doar coloanele permise
  as("authenticated", a, "update public.businesses set email_alerts = true");
  assert.equal(state(), "Atrue,Btrue");
  as("authenticated", a, `update public.businesses set email_alerts = false where id = '${b}'`);
  assert.equal(state(), "Atrue,Btrue");
  denied(() => as("authenticated", a, "update public.businesses set name = 'x'"));
  denied(() => as("anon", a, "update public.businesses set email_alerts = false"));
  sql("drop table public.businesses cascade; drop function public.mute_alerts(uuid);");
});
