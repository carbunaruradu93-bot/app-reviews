import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

// Auto sign-in, ONLY in `npm run dev`, using the DEV_EMAIL / DEV_PASSWORD account.
export async function GET(req: NextRequest) {
  const email = process.env.DEV_EMAIL;
  const password = process.env.DEV_PASSWORD;
  if (process.env.NODE_ENV !== "development" || !email || !password) {
    return new NextResponse("Not found", { status: 404 });
  }
  const sb = await supabaseServer();
  let { error } = await sb.auth.signInWithPassword({ email, password });
  if (error?.message.toLowerCase().includes("invalid login")) {
    // Test account does not exist yet: create it (requires "Confirm email" to be off)
    const up = await sb.auth.signUp({ email, password });
    error = up.error ?? (up.data.session ? null : { message: "Account created, but it must be confirmed by email." } as typeof error);
  }
  if (error) return new NextResponse(`Dev login failed: ${error.message}`, { status: 500 });
  return NextResponse.redirect(new URL("/dashboard", req.url));
}
