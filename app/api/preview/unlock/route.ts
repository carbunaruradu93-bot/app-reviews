import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { prelaunchConfig } from "@/lib/prelaunch";
import { PREVIEW_COOKIE, previewCookieOptions, previewExpiry, signPreview } from "@/lib/preview-cookie";
import { isHttps } from "@/lib/supabase/cookies";

// PIN-ul de pe /acces → cookie-ul semnat `ek_preview` (temporar: docs/LAUNCH_CHECKLIST.md §0).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1024;
const WRONG_PIN_DELAY_MS = 500;
const NO_STORE = { "Cache-Control": "no-store" };

const sha256 = (s: string) => createHash("sha256").update(s).digest();

export async function POST(req: NextRequest) {
  const { pin, launchAt } = prelaunchConfig();
  if (!pin) {
    console.error("preview: PREVIEW_PIN is missing or not 4-8 digits; access is refused");
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers: NO_STORE });
  }
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413, headers: NO_STORE });
  let given: unknown = null;
  try { given = (await req.formData()).get("pin"); } catch { /* corp invalid = PIN greșit */ }

  if (typeof given !== "string" || !timingSafeEqual(sha256(given), sha256(pin))) {
    await new Promise((r) => setTimeout(r, WRONG_PIN_DELAY_MS));
    return NextResponse.json({ error: "invalid" }, { status: 401, headers: NO_STORE });
  }
  const expires = previewExpiry(launchAt, Date.now());
  // Location relativ: rămâne pe aceeași gazdă
  const res = new NextResponse(null, { status: 303, headers: { ...NO_STORE, Location: "/" } });
  res.cookies.set(PREVIEW_COOKIE, await signPreview(pin, expires), { ...previewCookieOptions(isHttps(req.headers)), expires: new Date(expires * 1000) });
  return res;
}
