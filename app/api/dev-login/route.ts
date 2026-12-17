import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Autentificare automată, DOAR în `npm run dev`, cu contul din DEV_EMAIL / DEV_PASSWORD.
export async function GET(req: NextRequest) {
  const email = process.env.DEV_EMAIL;
  const password = process.env.DEV_PASSWORD;
  if (process.env.NODE_ENV !== "development" || !email || !password) {
    return new NextResponse("Not found", { status: 404 });
  }
  const sb = await supabaseServer();
  let { error } = await sb.auth.signInWithPassword({ email, password });
  if (error?.message.toLowerCase().includes("invalid login")) {
    // Contul de test nu există încă: îl creăm (necesită "Confirm email" dezactivat)
    const up = await sb.auth.signUp({ email, password });
    error = up.error ?? (up.data.session ? null : { message: "Contul a fost creat, dar trebuie confirmat pe email." } as typeof error);
  }
  if (error) return new NextResponse(`Dev login a eșuat: ${error.message}`, { status: 500 });
  return NextResponse.redirect(new URL("/dashboard", req.url));
}
