import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { RECOVERY_COOKIE } from "@/lib/recovery";
import { sameSitePost } from "@/lib/auth-landing";

// Deconectare pe server: Supabase șterge cookie-urile de sesiune, iar noi pe cel de resetare.
// Doar POST (un link sau o imagine externă nu poate deconecta pe cineva prin GET) și doar de pe
// același site (Origin). ?scope=local = doar sesiunea acestui browser (ex. „Renunță” pe
// /reset-password); implicit Supabase închide toate sesiunile utilizatorului (global).
export async function POST(req: NextRequest) {
  if (!sameSitePost(req)) {
    return NextResponse.json({ ok: false }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  const scope = req.nextUrl.searchParams.get("scope") === "local" ? "local" : "global";
  const sb = await supabaseServer();
  const { error } = await sb.auth.signOut({ scope });
  if (error) console.error("signout", error.code, error.message);
  (await cookies()).delete(RECOVERY_COOKIE);
  return NextResponse.json({ ok: !error }, { status: error ? 500 : 200, headers: { "Cache-Control": "no-store" } });
}
