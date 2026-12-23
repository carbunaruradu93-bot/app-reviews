import type { NextRequest } from "next/server";
import { listReviews } from "@/lib/gbp-api";
import { gbpStatus, jsonNoStore, requireOwner, withGoogle } from "@/lib/google-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOLDOWN_MS = 60_000; // cel mult o sincronizare pe minut per afacere

// POST /api/google/reviews/sync: citește de la Google cele mai noi recenzii ale locației alese
// (până la 200) și le salvează în google_reviews, cu locația lor (migrarea 017). Dacă am citit toată
// lista, recenziile care nu mai există la Google se șterg și la noi. Rezumatul (total, medie) merge în google_tokens.
//
// BUG-008: locul de sincronizare se ia ATOMIC, înaintea oricărui refresh de token sau apel Google:
// UPDATE … WHERE sync_started_at IS NULL (apoi, dacă nu, < acum - 1 min) … RETURNING. Postgres blochează
// rândul, deci din două cereri simultane doar una primește rândul înapoi; cealaltă primește skipped.
// Două UPDATE-uri cu filtre simple, nu unul cu .or(): PostgREST 12.0–14.1 respinge .or() pe UPDATE + select
// (42703 „column google_tokens.sync_started_at does not exist”), deci ar pica orice sincronizare.
// BUG-010: înainte de salvare verificăm că locul și locația sunt tot ale noastre, iar după salvare că mai
// există conexiunea cu locația asta: dacă proprietarul s-a deconectat sau a schimbat locația în timp ce
// scriam, ștergem ce am scris (ambele rute schimbă întâi google_tokens, apoi șterg recenziile).
export async function POST(req: NextRequest) {
  const o = await requireOwner(req, { sameOrigin: true });
  if (!o.ok) return o.res;
  const { admin, businessId } = o.ctx;

  const started = new Date();
  const now = started.toISOString();
  const take = () => admin.from("google_tokens").update({ sync_started_at: now })
    .eq("business_id", businessId).not("refresh_token_enc", "is", null);
  let claim = await take().is("sync_started_at", null).select("location_name").maybeSingle();
  if (!claim.error && !claim.data) {
    claim = await take().lt("sync_started_at", new Date(started.getTime() - COOLDOWN_MS).toISOString()).select("location_name").maybeSingle();
  }
  if (claim.error) { console.error("google_sync", "claim", claim.error.code); return jsonNoStore({ ok: false, error: "save_failed" }, 500); }
  if (!claim.data) {
    // Fie o sincronizare a pornit în ultimul minut, fie nu există conexiune (ex. ștearsă după invalid_grant)
    const { data: row, error } = await admin.from("google_tokens").select("refresh_token_enc").eq("business_id", businessId).maybeSingle();
    if (error) { console.error("google_sync", "row_read", error.code); return jsonNoStore({ ok: false, error: "load_failed" }, 500); }
    if (!row?.refresh_token_enc) return jsonNoStore({ ok: false, error: "not_connected" }, gbpStatus("not_connected"));
    return jsonNoStore({ ok: true, skipped: true });
  }
  // Eșec: eliberăm locul, ca „Reîmprospătează” să poată reîncerca imediat (altfel ar primi `skipped` un minut).
  // Doar dacă e tot al nostru: o altă sincronizare pornită între timp își păstrează locul.
  const fail = async (body: Record<string, unknown>, status: number) => {
    const { error } = await admin.from("google_tokens").update({ sync_started_at: null }).eq("business_id", businessId).eq("sync_started_at", now);
    if (error) console.error("google_sync", "release", error.code);
    return jsonNoStore({ ok: false, ...body }, status);
  };
  const location = claim.data.location_name as string | null;
  if (!location) return fail({ error: "no_location", reason: "no_location" }, 409);

  const r = await withGoogle(o.ctx, (token) => listReviews(token, location));
  if (!r.ok) return fail({ error: r.error, reason: r.reason ?? "" }, gbpStatus(r.error));

  // Cât am citit de la Google s-a schimbat locația, s-a închis conexiunea sau a pornit altă sincronizare: nu scriem
  const { data: still, error: stillErr } = await admin.from("google_tokens").select("business_id")
    .eq("business_id", businessId).eq("location_name", location).eq("sync_started_at", now).maybeSingle();
  if (stillErr) { console.error("google_sync", "recheck", stillErr.code); return fail({ error: "load_failed" }, 500); }
  if (!still) return jsonNoStore({ ok: true, skipped: true, reason: "changed" });

  const { rows, complete, total, average, oldest } = r.data;
  if (!rows.length && !complete) {
    // Nicio recenzie, dar Google nu spune „0”: dacă avem deja recenzii, le păstrăm cu tot cu total, medie și data
    // ultimei actualizări (răspunsul nu confirmă nimic). O locație nouă, fără rânduri, trece mai departe.
    const { count, error } = await admin.from("google_reviews").select("google_review_id", { count: "exact", head: true })
      .eq("business_id", businessId).eq("location_name", location);
    if (error) { console.error("google_sync", "count", error.code); return fail({ error: "load_failed" }, 500); }
    if (count) {
      console.warn("google_sync", "empty_answer_kept", count);
      return jsonNoStore({ ok: true, count: 0, complete: false });
    }
  }
  if (rows.length) {
    const { error } = await admin.from("google_reviews")
      .upsert(rows.map((x) => ({ ...x, business_id: businessId, location_name: location, synced_at: now })), { onConflict: "business_id,google_review_id" });
    if (error) { console.error("google_sync", "upsert", error.code); return fail({ error: "save_failed" }, 500); }
    const { data: kept, error: keptErr } = await admin.from("google_tokens").select("business_id")
      .eq("business_id", businessId).eq("location_name", location).maybeSingle();
    if (keptErr) { console.error("google_sync", "recheck_after", keptErr.code); return fail({ error: "load_failed" }, 500); }
    if (!kept) {
      const { error: undoErr } = await admin.from("google_reviews").delete()
        .eq("business_id", businessId).eq("location_name", location).eq("synced_at", now);
      if (undoErr) console.error("google_sync", "undo", undoErr.code);
      return jsonNoStore({ ok: true, skipped: true, reason: "changed" });
    }
  }
  if (complete) {
    // Tot ce n-a venit de la Google la această sincronizare a fost șters acolo (sau e din altă locație)
    const { error } = await admin.from("google_reviews").delete().eq("business_id", businessId).lt("synced_at", now);
    if (error) console.error("google_sync", "prune", error.code);
  } else if (oldest) {
    // Peste 200 de recenzii: știm sigur doar despre cele mai noi decât ultima citită
    const { error } = await admin.from("google_reviews").delete()
      .eq("business_id", businessId).lt("synced_at", now).gt("update_time", oldest);
    if (error) console.error("google_sync", "prune_partial", error.code);
  }
  const { error: sErr } = await admin.from("google_tokens").update({
    reviews_synced_at: now, review_count: total, average_rating: average,
  }).eq("business_id", businessId).eq("location_name", location);
  if (sErr) console.error("google_sync", "summary", sErr.code);
  return jsonNoStore({ ok: true, count: rows.length, complete });
}
