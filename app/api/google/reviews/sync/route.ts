import type { NextRequest } from "next/server";
import { listReviews } from "@/lib/gbp-api";
import { gbpStatus, jsonNoStore, requireOwner, withGoogle } from "@/lib/google-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOLDOWN_MS = 60_000; // cel mult o sincronizare pe minut per afacere

// POST /api/google/reviews/sync: citește de la Google cele mai noi recenzii ale locației alese
// (până la 200) și le salvează în google_reviews. Dacă am citit toată lista, recenziile care nu mai
// există la Google se șterg și la noi. Rezumatul (număr total, medie) se salvează în google_tokens.
export async function POST(req: NextRequest) {
  const o = await requireOwner(req, { sameOrigin: true });
  if (!o.ok) return o.res;
  const { admin, businessId } = o.ctx;

  const started = new Date();
  const r = await withGoogle(o.ctx, async (token, row) => {
    if (!row.location_name) return { ok: false as const, error: "not_found" as const, status: 0, reason: "no_location" };
    if (row.reviews_synced_at && started.getTime() - Date.parse(row.reviews_synced_at) < COOLDOWN_MS) {
      return { ok: true as const, data: null };
    }
    return listReviews(token, row.location_name);
  });
  if (!r.ok) {
    const error = r.reason === "no_location" ? "no_location" : r.error;
    return jsonNoStore({ ok: false, error, reason: r.reason ?? "" }, error === "no_location" ? 409 : gbpStatus(error));
  }
  if (!r.data) return jsonNoStore({ ok: true, skipped: true });

  const now = started.toISOString();
  const { rows, complete, total, average } = r.data;
  if (rows.length) {
    const { error } = await admin.from("google_reviews")
      .upsert(rows.map((x) => ({ ...x, business_id: businessId, synced_at: now })), { onConflict: "business_id,google_review_id" });
    if (error) { console.error("google_sync", "upsert", error.code); return jsonNoStore({ ok: false, error: "save_failed" }, 500); }
  }
  if (complete) {
    // Tot ce n-a venit de la Google la această sincronizare a fost șters acolo
    const { error } = await admin.from("google_reviews").delete().eq("business_id", businessId).lt("synced_at", now);
    if (error) console.error("google_sync", "prune", error.code);
  }
  const { error: sErr } = await admin.from("google_tokens").update({
    reviews_synced_at: now, review_count: total, average_rating: average,
  }).eq("business_id", businessId);
  if (sErr) console.error("google_sync", "summary", sErr.code);
  return jsonNoStore({ ok: true, count: rows.length, complete });
}
