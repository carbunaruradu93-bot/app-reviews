import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseFetch } from "@/lib/supabase/fetch";

// Cheia din env, curățată de spații și ghilimele lipite din greșeală la copiere în Vercel
const serviceKey = () => (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim().replace(/^["']|["']$/g, "").trim();

// Ce fel de cheie e configurată (fără să dezvăluim valoarea), pentru diagnostic în loguri/răspuns.
// Acceptate: cheia nouă `sb_secret_…` sau cheia veche JWT cu rolul `service_role`.
export type AdminKeyKind = "sb_secret" | "jwt_service_role" | "sb_publishable" | "jwt_anon" | "jwt_other" | "missing" | "unknown";
export function adminKeyKind(): AdminKeyKind {
  const k = serviceKey();
  if (!k) return "missing";
  if (k.startsWith("sb_secret_")) return "sb_secret";
  if (k.startsWith("sb_publishable_")) return "sb_publishable";
  const parts = k.split(".");
  if (parts.length === 3) {
    try {
      const role = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"))?.role;
      return role === "service_role" ? "jwt_service_role" : role === "anon" ? "jwt_anon" : "jwt_other";
    } catch { return "unknown"; }
  }
  return "unknown";
}

// Client cu cheia service role / secret: ocolește RLS. Doar pe server (rute API), niciodată în browser.
// `server-only` face build-ul să eșueze dacă fișierul ajunge vreodată într-un bundle de client.
// supabase-js (2.120 în package-lock) știe de cheile noi `sb_secret_…`.
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = serviceKey();
  if (!url || !key) throw new Error("missing_supabase_admin_env");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: supabaseFetch } });
}
