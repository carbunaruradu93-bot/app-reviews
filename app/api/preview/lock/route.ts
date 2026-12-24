import { NextResponse, type NextRequest } from "next/server";
import { PREVIEW_COOKIE, previewCookieOptions } from "@/lib/preview-cookie";
import { isHttps } from "@/lib/supabase/cookies";

// Ieșirea din modul intern (butonul de pe /acces). Din bara de adrese: ?preview=off (middleware.ts).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(req: NextRequest) {
  const res = new NextResponse(null, { status: 303, headers: { "Cache-Control": "no-store", Location: "/lansare" } });
  res.cookies.set(PREVIEW_COOKIE, "", { ...previewCookieOptions(isHttps(req.headers)), maxAge: 0 });
  return res;
}
