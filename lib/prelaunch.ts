// Poarta temporară de dinaintea lansării (middleware.ts): cât timp e activă, publicul vede /lansare, iar API-ul
// răspunde 503. Se șterge după lansare (docs/LAUNCH_CHECKLIST.md §0). Fără importuri: rulează în middleware (Edge)
// și e testată direct. Nu e o frontieră de securitate: datele rămân apărate de login + RLS.

export const DEFAULT_LAUNCH_AT = "2027-01-04T09:00:00+02:00";
const TIME_ZONE = "Europe/Bucharest";
const DEFAULT_HOUR = "09:00";

export type GateMode = "auto" | "on" | "off";
export type PrelaunchConfig = { mode: GateMode; launchAt: number; pin: string | null; allowPublicR: boolean };

// O valoare greșită în Vercel se vede în loguri, o singură dată pe instanță
const warned = new Set<string>();
function warnOnce(message: string) {
  if (warned.has(message)) return;
  warned.add(message);
  console.error(`prelaunch: ${message}`);
}

// Lipsă = off (dezvoltarea locală și preview-urile nu sunt blocate). O valoare scrisă greșit = auto:
// înainte de lansare rămâne închis, după lansare rămâne deschis.
export function gateMode(raw: string | undefined): GateMode {
  const v = raw?.trim().toLowerCase();
  if (!v) return "off";
  if (v === "auto" || v === "on" || v === "off") return v;
  warnOnce("PRELAUNCH_GATE must be auto, on or off; using auto");
  return "auto";
}

// Diferența față de UTC în România, la momentul dat (EET/EEST), în ms
function bucharestOffset(utc: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(utc);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - utc;
}

// Fără fus orar („2027-01-11T09:00”) = ora României, altfel Vercel (UTC) ar deschide site-ul cu 2–3 ore mai târziu.
// Doar data = ora 09:00. O valoare de necitit = data implicită (niciodată „deja lansat”).
export function parseLaunchAt(raw: string | undefined): number {
  const v = raw?.trim();
  if (v) {
    const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2})?))?(Z|[+-]\d{2}:?\d{2})?$/i.exec(v);
    const zone = m?.[3]?.toUpperCase().replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
    const at = m ? Date.parse(`${m[1]}T${m[2] ?? DEFAULT_HOUR}${zone ?? "Z"}`) : NaN;
    if (!Number.isNaN(at)) return zone ? at : at - bucharestOffset(at);
    warnOnce("LAUNCH_AT is not a valid date; using the default");
  }
  return Date.parse(DEFAULT_LAUNCH_AT);
}

// PIN-ul configurat: 4–8 cifre; orice altceva = fără PIN, deci fără acces
export function configuredPin(raw: string | undefined): string | null {
  const v = raw?.trim() ?? "";
  return /^\d{4,8}$/.test(v) ? v : null;
}

// Referințe directe la process.env.X: așa sunt variabilele disponibile și în middleware (Edge)
export const prelaunchConfig = (): PrelaunchConfig => ({
  mode: gateMode(process.env.PRELAUNCH_GATE),
  launchAt: parseLaunchAt(process.env.LAUNCH_AT),
  pin: configuredPin(process.env.PREVIEW_PIN),
  allowPublicR: process.env.PRELAUNCH_ALLOW_PUBLIC_R?.trim().toLowerCase() === "true",
});

export const gateActive = ({ mode, launchAt }: Pick<PrelaunchConfig, "mode" | "launchAt">, now: number): boolean =>
  mode === "on" || (mode === "auto" && now < launchAt);

// Rămân deschise mereu. Fișierele din public/ sunt pe foldere: tests/prelaunch.test.mjs cade dacă apare unul neacoperit.
// robots.txt, sitemap.xml și manifestul nu au voie să devină HTML (erori în Search Console și în consola browserului).
const OPEN = new Set([
  "/lansare", "/acces", "/api/preview/unlock", "/api/preview/lock", "/api/health",
  "/alerts/unsubscribe", "/api/alerts/unsubscribe", "/privacy", "/terms", "/accessibility",
  "/robots.txt", "/sitemap.xml", "/manifest.webmanifest",
]);
const OPEN_FILES = /^\/(?:_next\/.*|\.well-known\/.*|brand\/.*|(?:favicon|icon|opengraph-image)[^/]*)$/;
// Pagina clientului are nevoie și de rutele ei: salvarea notei, evenimentele și alerta pe email (webhook Supabase)
const PUBLIC_R = /^\/(?:r\/[^/]+|api\/(?:feedback|track|notify))$/;

export type Verdict = "pass" | "teaser" | "unavailable";

// Ce primește un vizitator fără PIN: pagina cerută, /lansare (doar pentru vizitarea unei pagini) sau 503
export function gateVerdict(path: string, method: string, allowPublicR: boolean): Verdict {
  const p = path.length > 1 ? path.replace(/\/+$/, "") : path;
  if (OPEN.has(p) || OPEN_FILES.test(p) || (allowPublicR && PUBLIC_R.test(p))) return "pass";
  const isPage = p !== "/api" && !p.startsWith("/api/") && (method === "GET" || method === "HEAD");
  return isPage ? "teaser" : "unavailable";
}

// Poarta forțată (on) după data lansării nu mai are un termen: o oră
export const retryAfterSeconds = (launchAt: number, now: number): number =>
  launchAt > now ? Math.ceil((launchAt - now) / 1000) : 3600;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Data lansării, în ora României: „4 ianuarie” / „January 4” în text, pe bucăți pe card.
// Formatată doar pe server (paginile o primesc ca prop), ca browserul să nu poată afișa altceva la hidratare.
export type LaunchDate = { label: string; weekday: string; day: string; month: string; year: string };
export function launchDate(at: number, lang: "en" | "ro"): LaunchDate {
  const locale = lang === "ro" ? "ro-RO" : "en-US";
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone: TIME_ZONE, ...o }).format(at);
  return {
    label: f({ day: "numeric", month: "long" }), weekday: capital(f({ weekday: "long" })),
    day: f({ day: "numeric" }), month: f({ month: "long" }), year: f({ year: "numeric" }),
  };
}

export function unavailableMessage(launchAt: number, now: number): string {
  if (now >= launchAt) return "Launching soon";
  const d = launchDate(launchAt, "en");
  return `Launching on ${d.label}, ${d.year}`;
}
