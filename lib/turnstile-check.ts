// Verificarea răspunsului Cloudflare Turnstile (siteverify), fără dependențe de server: o folosește
// lib/turnstile.ts și o testează tests/*.test.mjs.
//
// Pe lângă `success`, cerem:
// - `action` = "feedback" (tokenul a fost emis de widgetul paginii de recenzie, nu de alt formular);
// - `hostname` în lista permisă: implicit domeniul APP_DOMAIN și www.<domeniu>.
//   TURNSTILE_ALLOWED_HOSTNAMES (listă separată prin virgulă) o înlocuiește, ex. ca să adaugi
//   app-reviews-zeta.vercel.app; „*” oprește verificarea de hostname.
// - În afara producției (VERCEL_ENV ≠ production: preview Vercel, next dev / next start local) se
//   acceptă și adresa deploymentului (VERCEL_URL / VERCEL_BRANCH_URL), localhost și example.com
//   (hostname-ul întors de cheile de test Cloudflare), iar `action` poate lipsi (cheile de test).

export const TURNSTILE_ACTION = "feedback";

export type SiteverifyResponse = { success?: boolean; action?: string; hostname?: string; "error-codes"?: string[] };

type Env = Record<string, string | undefined>;

const hostOf = (urlOrHost: string) => {
  try { return new URL(urlOrHost.includes("://") ? urlOrHost : `https://${urlOrHost}`).hostname.toLowerCase(); }
  catch { return ""; }
};

export function allowedHostnames(appDomain: string, env: Env): { any: boolean; hosts: Set<string> } {
  const hosts = new Set<string>();
  const override = env.TURNSTILE_ALLOWED_HOSTNAMES?.trim();
  if (override) {
    if (override === "*") return { any: true, hosts };
    for (const h of override.split(",")) { const v = hostOf(h.trim()); if (v) hosts.add(v); }
  } else {
    const base = hostOf(appDomain).replace(/^www\./, "");
    if (base) { hosts.add(base); hosts.add(`www.${base}`); }
  }
  if (env.VERCEL_ENV !== "production") {
    for (const h of [env.VERCEL_URL, env.VERCEL_BRANCH_URL, "localhost", "127.0.0.1", "example.com"]) {
      const v = h ? hostOf(h) : "";
      if (v) hosts.add(v);
    }
  }
  return { any: false, hosts };
}

export type CheckResult = { ok: true } | { ok: false; reason: "rejected" | "action" | "hostname" };

export function checkSiteverify(data: SiteverifyResponse, appDomain: string, env: Env): CheckResult {
  if (!data || data.success !== true) return { ok: false, reason: "rejected" };
  const prod = env.VERCEL_ENV === "production";
  if (data.action !== TURNSTILE_ACTION && (prod || data.action)) return { ok: false, reason: "action" };
  const allowed = allowedHostnames(appDomain, env);
  if (!allowed.any && !allowed.hosts.has((data.hostname ?? "").toLowerCase())) return { ok: false, reason: "hostname" };
  return { ok: true };
}
