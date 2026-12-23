import { createBrowserClient } from "@supabase/ssr";
import { supabasePublicEnv } from "./env";

export const supabaseBrowser = () => {
  const { url, anonKey } = supabasePublicEnv();
  // Secure doar pe https (vezi lib/supabase/cookies.ts); la SSR clientul nu scrie cookie-uri
  return createBrowserClient(url, anonKey, { cookieOptions: { secure: typeof window !== "undefined" && window.location.protocol === "https:" } });
};
