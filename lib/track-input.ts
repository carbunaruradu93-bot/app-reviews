// Validarea cererilor către app/api/track (evenimentele de funnel de pe /r/<slug>).
// Fără importuri (testat direct din tests/*.test.mjs): tiparul slug-ului vine ca parametru
// (SLUG_PATTERN din lib/slug.ts, același ca businesses_slug_format din migrarea 011).

// Exact valorile acceptate de public.track_event (migrările 004 / 009 / 011)
export const FUNNEL_KINDS = ["view", "google_click"] as const;
export type FunnelKind = (typeof FUNNEL_KINDS)[number];
export const TRACK_MAX_BODY_BYTES = 2 * 1024;
export const TRACK_SLUG_MAX = 120;

export const TRACK_TICKET_FIELD_MAX = 200;

// ticket = biletul de vizită din HTML-ul /r/<slug> (lib/track-ticket.ts); obligatoriu pentru google_click
export type TrackInput = { slug: string; kind: FunnelKind; ticket?: string };

const isKind = (v: unknown): v is FunnelKind => typeof v === "string" && (FUNNEL_KINDS as readonly string[]).includes(v);

// Slug: litere mici (căutarea din baza de date e oricum lower(slug)), formatul din lib/slug.ts.
// Orice alt câmp e ignorat (nu ajunge mai departe); doar slug + kind (+ biletul `t`, dacă e un șir scurt) trec.
export function parseTrackBody(raw: string, slugPattern: RegExp): TrackInput | null {
  if (typeof raw !== "string" || !raw || raw.length > TRACK_MAX_BODY_BYTES) return null;
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return null; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.slug !== "string" || !isKind(b.kind)) return null;
  const slug = b.slug.trim().toLowerCase();
  if (!slug || slug.length > TRACK_SLUG_MAX || !slugPattern.test(slug)) return null;
  if (b.t !== undefined && b.t !== null && (typeof b.t !== "string" || b.t.length > TRACK_TICKET_FIELD_MAX)) return null;
  return typeof b.t === "string" && b.t ? { slug, kind: b.kind, ticket: b.t } : { slug, kind: b.kind };
}

// text/plain = navigator.sendBeacon cu un string; application/json = fetch. Restul (formulare) nu.
export function trackContentTypeOk(ct: string | null): boolean {
  if (!ct) return true; // unele browsere vechi trimit beaconul fără tip
  const t = ct.split(";")[0].trim().toLowerCase();
  return t === "application/json" || t === "text/plain";
}

type HeaderSource = { get(name: string): string | null };

// Doar de pe același site (SEC-002): Sec-Fetch-Site, când există, trebuie să fie same-origin, iar Origin,
// când există, trebuie să aibă aceeași gazdă ca cererea. Fără niciunul dintre ele cererea e refuzată:
// orice browser actual trimite cel puțin unul la un POST (sendBeacon sau fetch). Antetele pot fi
// falsificate cu curl, deci asta oprește doar alte site-uri; biletul de vizită oprește restul.
export function sameOriginOk(headers: HeaderSource): boolean {
  const site = headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = headers.get("origin");
  if (!origin) return site === "same-origin";
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").split(",")[0].trim().toLowerCase();
  try {
    return !!host && new URL(origin).host.toLowerCase() === host;
  } catch {
    return false; // „null” sau ceva invalid
  }
}
