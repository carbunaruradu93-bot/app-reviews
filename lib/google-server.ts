import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret, encryptSecret, tokenKey } from "@/lib/token-crypto";
import { isOAuthConfigured } from "@/lib/google-oauth";
import { supabaseAdmin } from "@/lib/supabase/admin";

// Legătura dintre rutele /api/google/* și panou: cheia de criptare din mediu, afacerea proprietarului,
// starea conexiunii. Tokenurile (criptate sau nu) nu ies niciodată de aici spre browser.

export const tokenAad = (businessId: string) => `google_tokens:${businessId}`;

// Funcțiile de criptare cu cheia din mediu (aruncă token_key_missing / token_key_invalid dacă lipsește)
export function serverCrypto() {
  const key = tokenKey();
  return {
    encrypt: (plaintext: string, aad: string) => encryptSecret(plaintext, key, aad),
    decrypt: (payload: string, aad: string) => decryptSecret(payload, key, aad),
  };
}

export const noStore = <T extends NextResponse>(r: T): T => {
  r.headers.set("Cache-Control", "no-store");
  return r;
};

// Afacerea utilizatorului autentificat (prima, ca /dashboard), citită cu sesiunea lui (RLS).
// `businessId` dat: trebuie să fie a lui. error = citirea a eșuat (nu „fără afacere”).
export async function ownerBusiness(sb: SupabaseClient, userId: string, businessId?: string) {
  let q = sb.from("businesses").select("id").eq("owner_id", userId);
  if (businessId) q = q.eq("id", businessId);
  const { data, error } = await q.order("created_at").limit(1).maybeSingle();
  if (error) return { id: null, error: true as const };
  return { id: (data?.id as string | undefined) ?? null, error: false as const };
}

export type GoogleConnection =
  | { state: "connected"; email: string | null; since: string | null }
  | { state: "disconnected" }
  | { state: "unknown" };

// Doar pentru panou: dacă afacerea are o conexiune salvată, emailul contului și de când.
// null = conectarea Google nu e configurată pe acest mediu (cardul nu se afișează).
export async function loadGoogleConnection(businessId: string): Promise<GoogleConnection | null> {
  if (!isOAuthConfigured()) return null;
  try {
    const { data, error } = await supabaseAdmin().from("google_tokens")
      .select("refresh_token_enc, google_email, created_at").eq("business_id", businessId).maybeSingle();
    if (error) {
      console.error("google_status_load", error.code);
      return { state: "unknown" };
    }
    if (!data?.refresh_token_enc) return { state: "disconnected" };
    return { state: "connected", email: (data.google_email as string | null) ?? null, since: (data.created_at as string | null) ?? null };
  } catch (e) {
    console.error("google_status_load", (e as Error)?.message === "missing_supabase_admin_env" ? "admin_env_missing" : "exception");
    return { state: "unknown" };
  }
}
