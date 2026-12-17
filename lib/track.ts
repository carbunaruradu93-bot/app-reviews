// Evenimente de funnel trimise prin RPC-ul track_event (SECURITY DEFINER).
// fetch cu keepalive: cererea pleacă chiar dacă pagina se închide imediat după click.
export type FunnelKind = "view" | "google_click";

export function trackEvent(slug: string, kind: FunnelKind) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return;
  try {
    fetch(`${url}/rest/v1/rpc/track_event`, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ p_slug: slug, p_kind: kind }),
    }).catch(() => {}); // metricile nu au voie să blocheze sau să strice pagina
  } catch {}
}

// O singură înregistrare per tab/sesiune (refresh-ul nu umflă cifrele)
export function trackOnce(slug: string, kind: FunnelKind) {
  const k = `funnel:${kind}:${slug}`;
  try {
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, "1");
  } catch {}
  trackEvent(slug, kind);
}
