import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { adminKeyKind, supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseFetch } from "@/lib/supabase/fetch";
import { signVisit, turnstileEnabled, verifyTurnstile, verifyVisit } from "@/lib/turnstile";
import { clientIp, ipLimitKey } from "@/lib/client-ip";
import { windowLimiter } from "@/lib/rate-limit";
import { cpLength, hasLoneSurrogate, stripLoneSurrogates } from "@/lib/text";

// Salvarea notei / mesajului de pe /r/<slug>. Înlocuiește apelul direct al RPC-ului din browser:
// validează pe server, limitează mărimea cererii și ritmul per IP, verifică Cloudflare Turnstile
// (dacă e configurat) și apelează submit_feedback cu cheia service_role.
//
// Răspunsuri: 200 { ok, id, visit } · 400 invalid · 403 captcha · 404 not_found · 413 too_large ·
// 429 rate_limited · 500 save. Clientul arată doar mesaje traduse, după `error`.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8 * 1024;
const MSG_MAX = 1000; // caractere (puncte de cod), ca char_length din Postgres
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ErrorKey = "invalid" | "captcha" | "not_found" | "too_large" | "rate_limited" | "save";
const fail = (error: ErrorKey, status: number) => NextResponse.json({ ok: false, error }, { status });

// Limită simplă per IP, în memoria instanței (lib/rate-limit.ts; SEC-004): doar un filtru rapid, per
// instanță serverless. Sursa durabilă sunt limitele din submit_feedback (baza de date) și Turnstile.
// 120 de cereri/minut per IP (IPv6: per /64): o vizită face câteva salvări (stele + mesaj), iar
// operatorii mobili din RO pun mulți clienți în spatele aceluiași IP (CGNAT), ca și un Wi-Fi comun.
const ipLimited = windowLimiter(120, 60_000);

type Input = { slug: string; rating: number; message: string | null; contact: string | null; id: string | null; visit: unknown; captcha: unknown };

function parse(body: unknown): Input | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const slug = typeof b.slug === "string" ? b.slug.trim() : "";
  if (!slug || slug.length > 120 || /[\u0000-\u001f\u007f]/.test(slug) || hasLoneSurrogate(slug)) return null;
  const rating = b.rating;
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) return null;

  let message: string | null = null;
  if (b.message !== null && b.message !== undefined) {
    if (typeof b.message !== "string") return null;
    // Surogatele fără pereche ar da eroare 500 în Postgres: le scoatem (restul mesajului rămâne)
    message = stripLoneSurrogates(b.message).trim() || null;
    if (message && cpLength(message) > MSG_MAX) return null;
  }
  let contact: string | null = null;
  if (b.contact !== null && b.contact !== undefined) {
    if (typeof b.contact !== "string") return null;
    contact = b.contact.trim() || null;
    if (contact && !/^[0-9]{9,15}$/.test(contact)) return null;
  }
  let id: string | null = null;
  if (b.id !== null && b.id !== undefined) {
    if (typeof b.id !== "string" || !UUID.test(b.id)) return null;
    id = b.id;
  }
  return { slug, rating, message, contact, id, visit: b.visit, captcha: b.captcha };
}

type RpcArgs = { p_slug: string; p_rating: number; p_message: string | null; p_contact: string | null; p_id: string | null };

// Cu service_role (după migrarea 009, care îi dă drept de execuție). Până atunci, sau local fără
// cheie secretă, cade pe cheia publică (rolul anon are încă dreptul, până la pasul final din 009).
async function callSubmit(args: RpcArgs) {
  const kind = adminKeyKind();
  if (kind === "sb_secret" || kind === "jwt_service_role") {
    const res = await supabaseAdmin().rpc("submit_feedback", args);
    if (res.error?.code !== "42501") return res;
    console.warn("feedback: service_role cannot execute submit_feedback yet (run migration 009); using the public key");
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anon) throw new Error("missing_supabase_env");
  return createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: supabaseFetch } }).rpc("submit_feedback", args);
}

// O salvare cu bilet de vizită (fără Turnstile) poate doar să ACTUALIZEZE rândul vizitei, niciodată să creeze
// unul (update_feedback_visit, migrarea 019). null = rândul nu mai există (ex. șters de proprietar).
// Până la rularea migrării 019: submit_feedback, iar un bilet care a creat un rând nou e consumat
// (în memoria instanței), deci reluarea lui cere din nou verificarea.
const spentTickets = new Set<string>();
async function callVisitUpdate(args: RpcArgs, ticket: string) {
  const kind = adminKeyKind();
  if (kind === "sb_secret" || kind === "jwt_service_role") {
    const res = await supabaseAdmin().rpc("update_feedback_visit", args);
    if (res.error?.code !== "PGRST202") return res;
    console.warn("feedback: update_feedback_visit is missing (run migration 019); using submit_feedback");
  }
  if (spentTickets.has(ticket)) return { data: null, error: null };
  const res = await callSubmit(args);
  if (!res.error && res.data !== args.p_id) {
    if (spentTickets.size >= 5000) spentTickets.clear();
    spentTickets.add(ticket);
  }
  return res;
}

export async function POST(req: NextRequest) {
  try {
    return await handle(req);
  } catch (e) {
    console.error("feedback: unexpected error", e);
    return fail("save", 500);
  }
}

async function handle(req: NextRequest) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return fail("too_large", 413);
  const ip = clientIp(req.headers);
  if (ipLimited(ip ? ipLimitKey(ip) : "unknown")) return fail("rate_limited", 429);

  const raw = await req.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return fail("too_large", 413);
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return fail("invalid", 400); }
  const input = parse(json);
  if (!input) return fail("invalid", 400);

  // Bot check: o vizită nouă cere un token Turnstile; aceeași vizită continuă cu biletul semnat
  const bot = turnstileEnabled();
  const visitOk = bot && verifyVisit(input.slug, input.id, input.visit);
  if (bot && !visitOk && !(await verifyTurnstile(input.captcha, ip))) return fail("captcha", 403);

  const args: RpcArgs = { p_slug: input.slug, p_rating: input.rating, p_message: input.message, p_contact: input.contact, p_id: input.id };
  const { data, error } = visitOk ? await callVisitUpdate(args, input.visit as string) : await callSubmit(args);
  if (error) {
    const m = error.message ?? "";
    if (/rate_limited/.test(m)) return fail("rate_limited", 429);
    if (/business not found/.test(m)) return fail("not_found", 404);
    if (/invalid_rating|invalid_phone|message_too_long/.test(m)) return fail("invalid", 400);
    console.error("feedback: submit_feedback failed", error.code, m);
    return fail("save", 500);
  }
  // Rândul biletului nu mai există: clientul cere un token nou și reîncearcă o dată (RatingFlow.tsx)
  if (visitOk && data === null) return fail("captcha", 403);
  const id = typeof data === "string" ? data : null;
  if (!id) { console.error("feedback: submit_feedback returned no id"); return fail("save", 500); }

  // Bilet nou doar pentru un rând nou (nu se prelungește la actualizări); altfel clientul îl păstrează pe al lui
  const visit = bot && id !== input.id ? signVisit(input.slug, id) : null;
  return NextResponse.json({ ok: true, id, visit });
}
