import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { RECOVERY_COOKIE } from "@/lib/auth";

// Deconectare pe server: Supabase șterge cookie-urile de sesiune, iar noi pe cel de resetare.
// Doar POST (un link sau o imagine externă nu poate deconecta pe cineva prin GET).
export async function POST() {
  const sb = await supabaseServer();
  const { error } = await sb.auth.signOut();
  if (error) console.error("signout", error.code, error.message);
  (await cookies()).delete(RECOVERY_COOKIE);
  return NextResponse.json({ ok: !error }, { status: error ? 500 : 200 });
}
