import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth";

// Întoarcerea din Google OAuth, din emailul de confirmare și din linkul de resetare a parolei.
// PKCE (?code=) → exchangeCodeForSession; link cu ?token_hash=&type= → verifyOtp.
// `next` acceptă doar căi interne (safeNext), ca să nu poată fi folosit pentru redirect extern.
const OTP_TYPES: EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const rawType = url.searchParams.get("type");
  const providerError = url.searchParams.get("error");
  let next = safeNext(url.searchParams.get("next"));
  if (rawType === "recovery") next = "/reset-password";

  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin));
  const fail = (code: string) => to(`/login?error=${code}`);

  if (providerError) {
    console.error("auth_callback provider error", providerError, url.searchParams.get("error_description"));
    if (providerError === "access_denied") return fail("oauth_cancelled");
    return fail(next === "/reset-password" ? "link_expired" : "auth_callback");
  }

  const sb = await supabaseServer();
  if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return to(next);
    console.error("auth_callback exchange", error.code, error.message);
    return fail(next === "/reset-password" ? "link_expired" : "auth_callback");
  }
  if (tokenHash && rawType && (OTP_TYPES as string[]).includes(rawType)) {
    const { error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: rawType as EmailOtpType });
    if (!error) return to(next);
    console.error("auth_callback verifyOtp", error.code, error.message);
    return fail("link_expired");
  }
  return fail("auth_callback");
}
