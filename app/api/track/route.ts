import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { adminKeyKind, supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseFetch } from "@/lib/supabase/fetch";
import { ipKey } from "@/lib/client-ip";
import { windowLimiter } from "@/lib/rate-limit";
import { SLUG_PATTERN } from "@/lib/slug";
import { parseTrackBody, sameOriginOk, trackContentTypeOk, TRACK_MAX_BODY_BYTES, type TrackInput } from "@/lib/track-input";
import { checkTrackTicket } from "@/lib/track-ticket-server";
import { TRACK_TICKET_TTL_MS } from "@/lib/track-ticket";

// Evenimentele de funnel de pe /r/<slug> (vizualizare, clic pe „Lasă o recenzie Google”).
// Înlocuiește apelul direct al RPC-ului track_event din browser (cheia publică): validează pe server,
// limitează per IP și per afacere, apoi apelează track_event cu service_role. După migrarea 012,
// anon/authenticated nu mai pot apela track_event deloc.
//
// Fără Turnstile: clicul spre Google nu trebuie să aștepte nimic. Erorile nu strică pagina
// (clientul ignoră răspunsul) și nu dezvăluie nimic: doar coduri generice.
// SEC-002: doar de pe același site (Sec-Fetch-Site / Origin obligatorii), iar google_click cere biletul
// de vizită semnat din HTML-ul /r/<slug> (lib/track-ticket.ts), cu cel mult TICKET_CLICKS clicuri per bilet.
// Răspunsuri: 204 ok (și slug necunoscut, ignorat de RPC) · 400 invalid · 403 alt site / bilet lipsă ·
// 405 · 413 prea mare · 415 tip · 429 prea multe · 503 analytics indisponibil.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Limitele din memorie sunt doar un filtru rapid, per instanță serverless (SEC-004). Sursa durabilă e
// track_event (migrarea 015): plafoane separate per afacere pentru view și google_click.
// 120/min per IP (IPv6: per /64): o vizită trimite cel mult 2 evenimente, dar operatorii mobili din RO
// pun mulți clienți în spatele aceluiași IP (CGNAT). Per afacere: aceleași plafoane ca în track_event.
const perIp = windowLimiter(120, 60_000);
const perBiz = { view: windowLimiter(120, 60_000), google_click: windowLimiter(60, 60_000) };
// Un bilet = o vizită: trackOnce trimite clicul o dată pe tab; 3 lasă loc pentru un tab duplicat
const TICKET_CLICKS = 3;
const perTicket = windowLimiter(TICKET_CLICKS, TRACK_TICKET_TTL_MS);

const noContent = () => new NextResponse(null, { status: 204 });
const fail = (error: string, status: number, headers?: HeadersInit) =>
  NextResponse.json({ ok: false, error }, { status, headers });

// Cu service_role. Până la migrarea 011/012 (care îi dau drept de execuție explicit), sau local fără
// cheie secretă, cade pe cheia publică (anon are încă dreptul, până la 012).
async function callTrack(input: TrackInput) {
  const args = { p_slug: input.slug, p_kind: input.kind };
  const kind = adminKeyKind();
  if (kind === "sb_secret" || kind === "jwt_service_role") {
    const res = await supabaseAdmin().rpc("track_event", args);
    if (res.error?.code !== "42501") return res;
    console.warn("track: service_role cannot execute track_event yet (run migration 011); using the public key");
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anon) throw new Error("missing_supabase_env");
  return createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: supabaseFetch } }).rpc("track_event", args);
}

export async function POST(req: NextRequest) {
  try {
    return await handle(req);
  } catch (e) {
    console.error("track: unexpected error", e instanceof Error ? e.message : "unknown");
    return fail("unavailable", 503);
  }
}

async function handle(req: NextRequest) {
  if (!sameOriginOk(req.headers)) return fail("forbidden", 403);
  if (!trackContentTypeOk(req.headers.get("content-type"))) return fail("unsupported", 415);
  if (Number(req.headers.get("content-length") ?? 0) > TRACK_MAX_BODY_BYTES) return fail("too_large", 413);
  if (perIp(ipKey(req.headers))) return fail("rate_limited", 429);

  const raw = await req.text();
  if (Buffer.byteLength(raw) > TRACK_MAX_BODY_BYTES) return fail("too_large", 413);
  const input = parseTrackBody(raw, SLUG_PATTERN);
  if (!input) return fail("invalid", 400);
  if (input.kind === "google_click") {
    const nonce = checkTrackTicket(input.slug, input.ticket);
    if (!nonce) return fail("forbidden", 403);
    if (perTicket(nonce)) return noContent(); // același bilet reluat: ignorat în tăcere
  }
  // Peste plafon: ignorat în tăcere (track_event ar face la fel), fără drum până la baza de date
  if (perBiz[input.kind](input.slug)) return noContent();

  const { error } = await callTrack(input);
  if (error) {
    console.error("track: track_event failed", error.code);
    return fail("unavailable", 503);
  }
  return noContent();
}

const notAllowed = () => fail("method_not_allowed", 405, { Allow: "POST" });
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
