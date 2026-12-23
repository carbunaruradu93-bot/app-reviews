import { NextResponse } from "next/server";
import { failingComponents, type Component } from "@/lib/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_MS = 30_000; // per instanță: oricâte cereri, cel mult o citire din baza de date la 30 s
let last: { at: number; result: Promise<Component[]> } | null = null;

// GET /api/health, pentru monitorizare (.github/workflows/health.yml): 200 { ok: true } sau
// 503 { ok: false, failing: ["database", …] }. Public, deci fără detalii; cauza e în logurile Vercel.
export async function GET() {
  if (!last || Date.now() - last.at > CACHE_MS) last = { at: Date.now(), result: failingComponents() };
  const failing = await last.result;
  return NextResponse.json(failing.length ? { ok: false, failing } : { ok: true },
    { status: failing.length ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
