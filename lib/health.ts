import "server-only";
import { resendKey, webhookSecret } from "@/lib/alert-env";
import { isOAuthConfigured } from "@/lib/google-oauth";
import { adminKeyKind, supabaseAdmin } from "@/lib/supabase/admin";
import { tokenKey } from "@/lib/token-crypto";

// Ce poate opri serviciul fără să vadă nimeni: baza de date sau cheia ei (notele nu se mai salvează),
// alertele pe email, anti-botul pornit pe jumătate, cheia tokenurilor Google. Doar nume de componente, niciodată valori.
export type Component = "database" | "alerts" | "turnstile" | "google";
const DB_TIMEOUT_MS = 5000;

export async function failingComponents(env: Record<string, string | undefined> = process.env): Promise<Component[]> {
  const bad: Component[] = [];
  if (!(await databaseOk())) bad.push("database");
  if (!webhookSecret(env) || !resendKey(env)) bad.push("alerts");
  if (!!env.TURNSTILE_SECRET_KEY?.trim() !== !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim()) bad.push("turnstile");
  if (isOAuthConfigured(env)) { try { tokenKey(); } catch { bad.push("google"); } }
  return bad;
}

// O citire cu aceeași cheie de server cu care se salvează notele
async function databaseOk(): Promise<boolean> {
  const kind = adminKeyKind();
  if (kind !== "sb_secret" && kind !== "jwt_service_role") { console.error("health: service role key", kind); return false; }
  try {
    const { error } = await supabaseAdmin().from("businesses").select("id").limit(1).abortSignal(AbortSignal.timeout(DB_TIMEOUT_MS));
    if (error) console.error("health: database", error.code || "unreachable");
    return !error;
  } catch {
    console.error("health: database exception");
    return false;
  }
}
