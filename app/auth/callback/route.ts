import type { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth";
import { parseOtpType, tokenHashOk } from "@/lib/recovery";
import { authFail, landAfterAuth } from "@/lib/auth-landing";

// Întoarcerea din Google OAuth, din emailul de confirmare și din linkul de resetare a parolei.
// PKCE (?code=) → exchangeCodeForSession; link cu ?token_hash=&type= → verifyOtp.
// `next` acceptă doar căi interne (safeNext), ca să nu poată fi folosit pentru redirect extern.
// Emailurile noi pot trimite la /auth/confirm (cere un clic, ca scannerele de linkuri să nu
// consume tokenul); acest GET rămâne pentru OAuth și pentru emailurile deja trimise.
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const rawType = url.searchParams.get("type");
  const providerError = url.searchParams.get("error");
  let next = safeNext(url.searchParams.get("next"));
  // Linkul de resetare cu token_hash poartă type=recovery; cel PKCE (?code=) nu are type,
  // dar Supabase confirmă recuperarea prin data.redirectType === "recovery" (vezi mai jos).
  const otpRecovery = rawType === "recovery";
  // `next=/reset-password` singur nu dă permisiunea de a schimba parola
  if (!otpRecovery && next === "/reset-password") next = "/dashboard";
  const expectRecovery = otpRecovery || url.searchParams.get("next") === "/reset-password";
  const fail = (c: string) => authFail(url.origin, c);

  if (providerError) {
    console.error("auth_callback provider error", providerError, url.searchParams.get("error_description"));
    if (providerError === "access_denied") return fail("oauth_cancelled");
    return fail(expectRecovery ? "link_expired" : "auth_callback");
  }

  const sb = await supabaseServer();
  if (code) {
    const { data, error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) {
      // auth-js întoarce redirectType ("recovery" după resetPasswordForEmail), dar tipul nu-l declară
      const redirectType = (data as { redirectType?: string | null }).redirectType;
      return landAfterAuth(url.origin, data.session?.access_token, redirectType === "recovery", next);
    }
    console.error("auth_callback exchange", error.code, error.message);
    return fail(expectRecovery ? "link_expired" : "auth_callback");
  }
  const type = parseOtpType(rawType);
  if (tokenHashOk(tokenHash) && type) {
    const { data, error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return landAfterAuth(url.origin, data.session?.access_token, otpRecovery, next);
    console.error("auth_callback verifyOtp", error.code, error.message);
    return fail("link_expired");
  }
  return fail("auth_callback");
}
