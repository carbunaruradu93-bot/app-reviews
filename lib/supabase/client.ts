import { createBrowserClient } from "@supabase/ssr";
import { supabasePublicEnv } from "./env";

export const supabaseBrowser = () => {
  const { url, anonKey } = supabasePublicEnv();
  return createBrowserClient(url, anonKey);
};
