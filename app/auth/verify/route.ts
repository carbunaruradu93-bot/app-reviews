import type { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth";
import { parseOtpType, tokenHashOk } from "@/lib/recovery";
import { authFail, landAfterAuth, sameSitePost } from "@/lib/auth-landing";

// POST din /auth/confirm: abia acum verificăm tokenul din email (verifyOtp) și creăm sesiunea.
// Doar de pe același site (Origin), ca o pagină străină să nu poată autentifica pe cineva în
// contul altcuiva (login CSRF). Tip de link strict din listă; `next` doar intern (safeNext).
export async function POST(req: NextRequest) {
  const origin = req.nextUrl.origin;
  if (!sameSitePost(req)) return authFail(origin, "auth_callback");

  let form: FormData;
  try { form = await req.formData(); } catch { return authFail(origin, "link_expired"); }
  const str = (k: string) => { const v = form.get(k); return typeof v === "string" ? v : null; };
  const tokenHash = str("token_hash");
  const type = parseOtpType(str("type"));
  if (!type || !tokenHashOk(tokenHash)) return authFail(origin, "link_expired");
  const recovery = type === "recovery";
  let next = safeNext(str("next"));
  if (!recovery && next === "/reset-password") next = "/dashboard";

  const sb = await supabaseServer();
  const { data, error } = await sb.auth.verifyOtp({ token_hash: tokenHash, type });
  if (error) {
    console.error("auth_verify", error.code ?? error.name);
    return authFail(origin, "link_expired");
  }
  return landAfterAuth(origin, data.session?.access_token, recovery, next);
}
