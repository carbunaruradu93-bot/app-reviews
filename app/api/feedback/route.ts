import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { adminKeyKind, supabaseAdmin } from "@/lib/supabase/admin";
import { signVisit, turnstileEnabled, verifyTurnstile, verifyVisit } from "@/lib/turnstile";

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

// Limită simplă per IP, în memoria instanței (fiecare instanță serverless are propria hartă).
// E doar o primă barieră; verificarea Turnstile și limita per afacere din submit_feedback rămân
// protecțiile principale. 40 de cereri/minut ajung și pentru o cafenea cu Wi-Fi comun (același IP).
const WINDOW_MS = 60_000;
const PER_IP = 40;
const hits = new Map<string, { n: number; reset: number }>();
function ipLimited(ip: string): boolean {
  const now = Date.now();
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    if (hits.size > 5000) hits.clear();
  }
  const h = hits.get(ip);
  if (!h || h.reset <= now) { hits.set(ip, { n: 1, reset: now + WINDOW_MS }); return false; }
  h.n += 1;
  return h.n > PER_IP;
}

function clientIp(req: NextRequest): string | null {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || req.headers.get("x-real-ip")?.trim() || null;
}

type Input = { slug: string; rating: number; message: string | null; contact: string | null; id: string | null; visit: unknown; captcha: unknown };

function parse(body: unknown): Input | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const slug = typeof b.slug === "string" ? b.slug.trim() : "";
  if (!slug || slug.length > 120 || /[\u0000-\u001f\u007f]/.test(slug)) return null;
  const rating = b.rating;
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) return null;

  let message: string | null = null;
  if (b.message !== null && b.message !== undefined) {
    if (typeof b.message !== "string") return null;
    message = b.message.trim() || null;
    if (message && [...message].length > MSG_MAX) return null;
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
  return createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }).rpc("submit_feedback", args);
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
  const ip = clientIp(req);
  if (ipLimited(ip ?? "unknown")) return fail("rate_limited", 429);

  const raw = await req.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return fail("too_large", 413);
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return fail("invalid", 400); }
  const input = parse(json);
  if (!input) return fail("invalid", 400);

  // Bot check: o vizită nouă cere un token Turnstile; aceeași vizită continuă cu biletul semnat
  const bot = turnstileEnabled();
  const visitOk = bot && verifyVisit(input.id, input.visit);
  if (bot && !visitOk && !(await verifyTurnstile(input.captcha, ip))) return fail("captcha", 403);

  const { data, error } = await callSubmit({
    p_slug: input.slug, p_rating: input.rating, p_message: input.message, p_contact: input.contact, p_id: input.id,
  });
  if (error) {
    const m = error.message ?? "";
    if (/rate_limited/.test(m)) return fail("rate_limited", 429);
    if (/business not found/.test(m)) return fail("not_found", 404);
    if (/invalid_rating|invalid_phone|message_too_long/.test(m)) return fail("invalid", 400);
    console.error("feedback: submit_feedback failed", error.code, m);
    return fail("save", 500);
  }
  const id = typeof data === "string" ? data : null;
  if (!id) { console.error("feedback: submit_feedback returned no id"); return fail("save", 500); }

  // Bilet nou doar pentru un rând nou (nu se prelungește la actualizări); altfel clientul îl păstrează pe al lui
  const visit = bot && id !== input.id ? signVisit(id) : null;
  return NextResponse.json({ ok: true, id, visit });
}
