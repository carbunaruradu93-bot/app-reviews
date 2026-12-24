import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { gateActive, gateVerdict, prelaunchConfig, retryAfterSeconds, unavailableMessage } from "@/lib/prelaunch";
import { PREVIEW_COOKIE, previewCookieOptions, verifyPreview } from "@/lib/preview-cookie";
import { isHttps } from "@/lib/supabase/cookies";
import { supabasePublicEnv } from "@/lib/supabase/env";
import { supabaseFetch } from "@/lib/supabase/fetch";
import { RECOVERY_COOKIE, readRecovery } from "@/lib/recovery";

// 0. Poarta de dinaintea lansării (temporară, lib/prelaunch.ts): fără cookie-ul `ek_preview`, paginile arată /lansare,
//    iar API-ul răspunde 503. Cu poarta oprită sau cu acces intern, urmează regulile 1 și 2, neschimbate.
// 1. /dashboard/* cere o sesiune; fără ea → /login?next=…
// 2. O sesiune deschisă de un link de resetare a parolei (lib/recovery.ts) nu e o autentificare:
//    cât timp e în cele 15 minute, /, /login și /dashboard/* trimit înapoi la /reset-password
//    (403 pentru cereri care nu sunt GET/HEAD); după ele (sau fără cookie, dacă `amr` spune
//    „recovery”) sesiunea e închisă (signOut) și utilizatorul ajunge pe /login cu „link expirat”.
export async function middleware(req: NextRequest) {
  const gated = await prelaunchGate(req);
  if (gated) return gated;

  const path = req.nextUrl.pathname;
  const isDash = path === "/dashboard" || path.startsWith("/dashboard/");
  // Middleware-ul rulează pe toate rutele doar pentru poartă; regulile de sesiune rămân pe aceste pagini
  if (!isDash && path !== "/" && path !== "/login" && path !== "/reset-password") return NextResponse.next();
  const marker = req.cookies.get(RECOVERY_COOKIE)?.value;
  // „/” e static: fără cookie de resetare nu facem nicio cerere la Supabase
  if (!marker && !isDash && path !== "/reset-password") return NextResponse.next();

  let res = NextResponse.next({ request: req });
  const { url, anonKey } = supabasePublicEnv();
  const supabase = createServerClient(
    url,
    anonKey,
    {
      global: { fetch: supabaseFetch },
      cookieOptions: { secure: isHttps(req.headers) },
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
  const { claims, state } = await readRecovery(supabase, marker);

  // Redirect care păstrează cookie-urile actualizate de Supabase (sesiune reîmprospătată sau ștearsă)
  const redirectTo = (to: URL) => {
    const r = NextResponse.redirect(to);
    res.cookies.getAll().forEach((c) => r.cookies.set(c));
    r.headers.set("Cache-Control", "no-store");
    return r;
  };

  if (state === "active") {
    if (path === "/reset-password") return res;
    if (req.method !== "GET" && req.method !== "HEAD") {
      return NextResponse.json({ error: "password_reset_pending" }, { status: 403, headers: { "Cache-Control": "no-store" } });
    }
    return redirectTo(new URL("/reset-password", req.url));
  }

  if (state === "expired") {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) console.error("recovery signout", error.code ?? error.name);
    const r = redirectTo(new URL("/login?error=link_expired", req.url));
    r.cookies.delete(RECOVERY_COOKIE);
    return r;
  }

  // Cookie rămas de la o sesiune de resetare mai veche (acum altă sesiune): îl ștergem
  if (marker) res.cookies.delete(RECOVERY_COOKIE);

  if (isDash && !claims?.sub) {
    const devLogin = process.env.NODE_ENV === "development" && process.env.DEV_EMAIL && process.env.DEV_PASSWORD;
    const to = new URL(devLogin ? "/api/dev-login" : "/login", req.url);
    // După autentificare revine exact unde voia (ex. /dashboard/print); /login trece `next` prin safeNext
    const dest = req.nextUrl.pathname + req.nextUrl.search;
    if (!devLogin && dest !== "/dashboard") to.searchParams.set("next", dest);
    const r = redirectTo(to);
    if (marker) r.cookies.delete(RECOVERY_COOKIE);
    return r;
  }
  return res;
}

const NO_STORE = "no-store, max-age=0, must-revalidate";

// Răspunsul porții sau null, dacă cererea merge mai departe
async function prelaunchGate(req: NextRequest): Promise<NextResponse | null> {
  const cfg = prelaunchConfig();
  const now = Date.now();
  if (!gateActive(cfg, now)) return null;
  const path = req.nextUrl.pathname;
  const verdict = gateVerdict(path, req.method, cfg.allowPublicR);

  // ?preview=off pe orice pagină: iese din modul intern și curăță adresa
  if (verdict !== "unavailable" && !path.startsWith("/api/") && req.nextUrl.searchParams.get("preview") === "off") {
    const to = req.nextUrl.clone();
    to.searchParams.delete("preview");
    const r = NextResponse.redirect(to);
    r.cookies.set(PREVIEW_COOKIE, "", { ...previewCookieOptions(isHttps(req.headers)), maxAge: 0 });
    r.headers.set("Cache-Control", NO_STORE);
    return r;
  }

  if (verdict === "pass" || await verifyPreview(cfg.pin, req.cookies.get(PREVIEW_COOKIE)?.value, now)) return null;

  if (verdict === "unavailable") {
    return NextResponse.json({ error: unavailableMessage(cfg.launchAt, now) },
      { status: 503, headers: { "Cache-Control": NO_STORE, "Retry-After": String(retryAfterSeconds(cfg.launchAt, now)) } });
  }
  // Rewrite cu 200, nu redirect: browserele și motoarele de căutare nu țin minte nimic după lansare
  const res = NextResponse.rewrite(new URL("/lansare", req.url));
  res.headers.set("Cache-Control", NO_STORE);
  if (path !== "/") res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

// După lansare, odată cu poarta: înapoi la ["/", "/login", "/reset-password", "/dashboard/:path*"]
export const config = { matcher: ["/((?!_next/).*)"] };
