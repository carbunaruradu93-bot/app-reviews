import "server-only";
import { NextResponse } from "next/server";
import { RECOVERY_COOKIE, markerCookie, sessionIdOf } from "@/lib/recovery";

// Pasul final comun pentru /auth/callback și /auth/confirm, după ce Supabase a creat sesiunea.
// Resetare: cookie-ul legat de ID-ul acestei sesiuni (lib/recovery.ts) → /reset-password.
// Altfel: `next` (deja trecut prin safeNext) și ștergem un eventual cookie de resetare rămas.
// 303: după un POST (/auth/confirm) browserul face GET la destinație.
export function landAfterAuth(origin: string, accessToken: string | null | undefined, recovery: boolean, next: string) {
  const go = (path: string) => {
    const r = NextResponse.redirect(new URL(path, origin), 303);
    r.headers.set("Cache-Control", "no-store");
    return r;
  };
  if (recovery) {
    const sid = sessionIdOf(accessToken);
    if (!sid) return go("/login?error=link_expired");
    const c = markerCookie(sid, origin.startsWith("https:"));
    const r = go("/reset-password");
    r.cookies.set(c.name, c.value, c.options);
    return r;
  }
  const r = go(next);
  r.cookies.delete(RECOVERY_COOKIE);
  return r;
}

export const authFail = (origin: string, code: string) => {
  const r = NextResponse.redirect(new URL(`/login?error=${code}`, origin), 303);
  r.headers.set("Cache-Control", "no-store");
  return r;
};

// POST de pe același site: Origin (sau, fără el, Sec-Fetch-Site) trebuie să fie gazda cererii.
// Comparăm cu antetul Host (pe Vercel: domeniul real), nu cu req.nextUrl, care poate fi normalizat.
export function sameSitePost(req: Request): boolean {
  const from = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (from) {
    try { return !!host && new URL(from).host === host; } catch { return false; }
  }
  const site = req.headers.get("sec-fetch-site");
  return !site || site === "same-origin" || site === "none";
}
