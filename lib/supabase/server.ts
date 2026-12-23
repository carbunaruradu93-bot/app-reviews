import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { isHttps } from "@/lib/supabase/cookies";
import { supabasePublicEnv } from "@/lib/supabase/env";
import { supabaseFetch } from "@/lib/supabase/fetch";

export async function supabaseServer() {
  const [store, h] = await Promise.all([cookies(), headers()]);
  const { url, anonKey } = supabasePublicEnv();
  return createServerClient(
    url,
    anonKey,
    {
      global: { fetch: supabaseFetch },
      cookieOptions: { secure: isHttps(h) },
      cookies: {
        getAll: () => store.getAll(),
        setAll(list: { name: string; value: string; options: CookieOptions }[]) {
          try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch {}
        },
      },
    }
  );
}
