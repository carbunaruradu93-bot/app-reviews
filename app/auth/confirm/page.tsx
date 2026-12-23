import type { Metadata } from "next";
import { safeNext } from "@/lib/auth";
import { parseOtpType, tokenHashOk } from "@/lib/recovery";
import { sessionClaims } from "@/lib/google-server";
import { supabaseServer } from "@/lib/supabase/server";
import ConfirmClient from "./ConfirmClient";

export const metadata: Metadata = { title: "Confirm", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type SP = Promise<{ token_hash?: string; type?: string; next?: string }>;

// Linkul din email (șabloanele Supabase: {{ .SiteURL }}/auth/confirm?token_hash=…&type=…).
// GET nu consumă tokenul: scannerele de linkuri (Outlook Safe Links, Defender) care deschid linkul
// înainte de utilizator nu-l mai pot „arde”. Tokenul e verificat abia la clic (POST /auth/verify).
export default async function ConfirmPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const type = parseOtpType(sp.type);
  const ok = !!type && tokenHashOk(sp.token_hash);
  // Deja autentificat: linkul poate fi al altui cont (nu știm al cui înainte de verificare), deci îl prevenim
  const signedInAs = ok ? (await sessionClaims(await supabaseServer()))?.email ?? null : null;
  return <ConfirmClient signedInAs={signedInAs} tokenHash={ok ? sp.token_hash! : null} type={ok ? type : null}
    next={safeNext(sp.next)} />;
}
