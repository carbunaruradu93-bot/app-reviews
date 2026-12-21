import type { NextRequest } from "next/server";
import { cleanReply, deleteReply, isReviewId, putReply } from "@/lib/gbp-api";
import { gbpStatus, jsonNoStore, readJsonBody, requireOwner, withGoogle, type OwnerCtx } from "@/lib/google-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// PUT /api/google/reviews/reply { reviewId, comment }: publică (sau modifică) răspunsul proprietarului
// la o recenzie Google. DELETE { reviewId }: șterge răspunsul. Ambele vin doar dintr-o confirmare
// explicită în panou; nimic nu se publică automat. Recenzia trebuie să fie a afacerii (rând în google_reviews).
async function load(req: NextRequest) {
  const o = await requireOwner(req, { sameOrigin: true });
  if (!o.ok) return { res: o.res } as const;
  const body = await readJsonBody(req);
  const reviewId = body?.reviewId;
  if (!isReviewId(reviewId)) return { res: jsonNoStore({ ok: false, error: "bad_request" }, 400) } as const;
  const { data, error } = await o.ctx.admin.from("google_reviews").select("id")
    .eq("business_id", o.ctx.businessId).eq("google_review_id", reviewId).maybeSingle();
  if (error) { console.error("google_reply", "review_read", error.code); return { res: jsonNoStore({ ok: false, error: "load_failed" }, 500) } as const; }
  if (!data) return { res: jsonNoStore({ ok: false, error: "not_found" }, 404) } as const;
  return { ctx: o.ctx, reviewId, body: body! } as const;
}

async function dropMissing(ctx: OwnerCtx, reviewId: string) {
  // Recenzia nu mai există la Google: o scoatem și din lista noastră
  await ctx.admin.from("google_reviews").delete().eq("business_id", ctx.businessId).eq("google_review_id", reviewId);
}

export async function PUT(req: NextRequest) {
  const l = await load(req);
  if ("res" in l) return l.res;
  const comment = cleanReply(l.body.comment);
  if (!comment) return jsonNoStore({ ok: false, error: "bad_reply" }, 400);
  const r = await withGoogle(l.ctx, (token, row) =>
    row.location_name ? putReply(token, row.location_name, l.reviewId, comment) : Promise.resolve({ ok: false as const, error: "not_found" as const, status: 0, reason: "no_location" }));
  if (!r.ok) {
    if (r.error === "not_found" && r.reason !== "no_location") await dropMissing(l.ctx, l.reviewId);
    return jsonNoStore({ ok: false, error: r.error }, gbpStatus(r.error));
  }
  const { error } = await l.ctx.admin.from("google_reviews").update({
    reply_text: r.data.comment, replied_at: r.data.updateTime ?? new Date().toISOString(),
  }).eq("business_id", l.ctx.businessId).eq("google_review_id", l.reviewId);
  if (error) console.error("google_reply", "save", error.code); // publicat la Google; lista se reface la sincronizare
  return jsonNoStore({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const l = await load(req);
  if ("res" in l) return l.res;
  const r = await withGoogle(l.ctx, (token, row) =>
    row.location_name ? deleteReply(token, row.location_name, l.reviewId) : Promise.resolve({ ok: false as const, error: "not_found" as const, status: 0, reason: "no_location" }));
  if (!r.ok) return jsonNoStore({ ok: false, error: r.error }, gbpStatus(r.error));
  const { error } = await l.ctx.admin.from("google_reviews").update({ reply_text: null, replied_at: null })
    .eq("business_id", l.ctx.businessId).eq("google_review_id", l.reviewId);
  if (error) console.error("google_reply", "clear", error.code);
  return jsonNoStore({ ok: true });
}
