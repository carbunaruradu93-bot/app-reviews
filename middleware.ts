import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabasePublicEnv } from "@/lib/supabase/env";

export async function middleware(req: NextRequest) {
  let res = NextResponse.next({ request: req });
  const { url, anonKey } = supabasePublicEnv();
  const supabase = createServerClient(
    url,
    anonKey,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll(list: { name: string; value: string; options: CookieOptions }[]) {
          list.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    }
  );
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const devLogin = process.env.NODE_ENV === "development" && process.env.DEV_EMAIL && process.env.DEV_PASSWORD;
    const to = new URL(devLogin ? "/api/dev-login" : "/login", req.url);
    // După autentificare revine exact unde voia (ex. /dashboard/print); /login trece `next` prin safeNext
    const dest = req.nextUrl.pathname + req.nextUrl.search;
    if (!devLogin && dest !== "/dashboard") to.searchParams.set("next", dest);
    const redirect = NextResponse.redirect(to);
    // Cookie-urile actualizate de Supabase (ex. sesiune expirată ștearsă) trebuie să ajungă și pe redirect
    res.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return res;
}

export const config = { matcher: ["/dashboard/:path*"] };
