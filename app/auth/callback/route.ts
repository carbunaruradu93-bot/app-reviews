import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { RECOVERY_COOKIE, RECOVERY_MAX_AGE_S, safeNext } from "@/lib/auth";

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
  const recovery = next === "/reset-password";
  // După un link de resetare valid: permisiunea (de scurtă durată) de a seta parola nouă
  const ok = async (userId: string | undefined) => {
    if (recovery && userId) {
      (await cookies()).set(RECOVERY_COOKIE, userId, {
        httpOnly: true, sameSite: "lax", secure: url.protocol === "https:", path: "/", maxAge: RECOVERY_MAX_AGE_S,
      });
    }
    return to(next);
  };
  const fail = (code: string) => to(`/login?error=${code}`);

  if (providerError) {
    console.error("auth_callback provider error", providerError, url.searchParams.get("error_description"));
    if (providerError === "access_denied") return fail("oauth_cancelled");
    return fail(recovery ? "link_expired" : "auth_callback");
  }

  const sb = await supabaseServer();
  if (code) {
    const { data, error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return ok(data.user?.id);
    console.error("auth_callback exchange", error.code, error.message);
    return fail(recovery ? "link_expired" : "auth_callback");
  }
  if (tokenHash && rawType && (OTP_TYPES as string[]).includes(rawType)) {
    const { data, error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type: rawType as EmailOtpType });
    if (!error) return ok(data.user?.id);
    console.error("auth_callback verifyOtp", error.code, error.message);
    return fail("link_expired");
  }
  return fail("auth_callback");
}
