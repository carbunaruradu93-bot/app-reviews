// Evenimente de funnel trimise la app/api/track (care apelează track_event pe server, cu service_role).
// sendBeacon: cererea pleacă și când pagina se închide sau navighează imediat după clic (linkul
// Google se deschide fără să aștepte nimic). Un string → Content-Type text/plain, acceptat de server.
// Fallback: fetch cu keepalive. Metricile nu au voie să blocheze sau să strice pagina.
export type FunnelKind = "view" | "google_click";

// ticket = biletul de vizită semnat pe server (/r/<slug>), cerut de /api/track pentru google_click
export function trackEvent(slug: string, kind: FunnelKind, ticket?: string | null) {
  const body = JSON.stringify(ticket ? { slug, kind, t: ticket } : { slug, kind });
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/track", body)) return;
  } catch {}
  try {
    fetch("/api/track", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body,
    }).catch(() => {});
  } catch {}
}

// O singură înregistrare per tab/sesiune (refresh-ul nu umflă cifrele)
export function trackOnce(slug: string, kind: FunnelKind, ticket?: string | null) {
  const k = `funnel:${kind}:${slug}`;
  try {
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
  } catch {}
  trackEvent(slug, kind, ticket);
}

// Vizită nouă în aceeași filă (alt client pe aceeași tabletă): se numără din nou
export function forgetTracked(slug: string) {
  try { for (const kind of ["view", "google_click"]) sessionStorage.removeItem(`funnel:${kind}:${slug}`); } catch {}
}
