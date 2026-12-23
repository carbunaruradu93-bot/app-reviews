import type { NextRequest } from "next/server";
import { isLocationName, listLocations } from "@/lib/gbp-api";
import { gbpStatus, jsonNoStore, readJsonBody, requireOwner, withGoogle } from "@/lib/google-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/google/locations: locațiile Google Business Profile la care are acces contul conectat
// (nume intern, titlu, adresă scurtă). POST { location }: alege una pentru afacere.
// Locația aleasă se verifică din nou la Google (nu se acceptă un nume trimis de browser fără verificare).
export async function GET(req: NextRequest) {
  const o = await requireOwner(req, { sameOrigin: false });
  if (!o.ok) return o.res;
  const r = await withGoogle(o.ctx, (token) => listLocations(token));
  if (!r.ok) return jsonNoStore({ ok: false, error: r.error, reason: r.reason ?? "" }, gbpStatus(r.error));
  return jsonNoStore({ ok: true, locations: r.data, current: r.row.location_name });
}

export async function POST(req: NextRequest) {
  const o = await requireOwner(req, { sameOrigin: true });
  if (!o.ok) return o.res;
  const body = await readJsonBody(req);
  const location = body?.location;
  if (!isLocationName(location)) return jsonNoStore({ ok: false, error: "bad_request" }, 400);

  const r = await withGoogle(o.ctx, (token) => listLocations(token));
  if (!r.ok) return jsonNoStore({ ok: false, error: r.error, reason: r.reason ?? "" }, gbpStatus(r.error));
  const picked = r.data.find((l) => l.name === location);
  if (!picked) return jsonNoStore({ ok: false, error: "not_found" }, 404);

  const { admin, businessId } = o.ctx;
  // Altă locație: sync_started_at = null, ca prima sincronizare a noii locații să poată porni imediat
  // (o sincronizare a vechii locații încă în curs nu-și mai salvează recenziile: vezi reviews/sync)
  const { error } = await admin.from("google_tokens").update({
    location_name: picked.name, location_title: picked.title.slice(0, 300),
    reviews_synced_at: r.row.location_name === picked.name ? r.row.reviews_synced_at : null,
    ...(r.row.location_name === picked.name ? {} : { review_count: null, average_rating: null, sync_started_at: null }),
    updated_at: new Date().toISOString(),
  }).eq("business_id", businessId);
  if (error) { console.error("google_location", "save", error.code); return jsonNoStore({ ok: false, error: "save_failed" }, 500); }
  if (r.row.location_name !== picked.name) {
    // Recenziile locației vechi se șterg DUPĂ salvarea celei noi: o sincronizare în curs vede schimbarea și își
    // retrage rândurile. Dacă ștergerea eșuează, rămân ascunse (panoul arată doar locația curentă) și le
    // curăță următoarea sincronizare completă.
    const del = await admin.from("google_reviews").delete().eq("business_id", businessId).neq("location_name", picked.name);
    if (del.error) console.error("google_location", "reviews_delete", del.error.code);
  }
  return jsonNoStore({ ok: true });
}
