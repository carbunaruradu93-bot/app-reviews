import "server-only";
import { createClient } from "@supabase/supabase-js";

// Client cu cheia service role: ocolește RLS. Doar pe server (rute API), niciodată în browser.
// `server-only` face build-ul să eșueze dacă fișierul ajunge vreodată într-un bundle de client.
export function supabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("missing_supabase_admin_env");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
