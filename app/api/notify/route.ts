import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { renderFeedbackAlert, type AlertLang } from "@/lib/email/feedbackAlert";

// Webhook Supabase (Database → Webhooks) pe tabelul `feedback`, la INSERT și UPDATE.
// Trimite proprietarului un e-mail (Resend) când un client lasă un mesaj la o notă de 1–3★.
// De ce și UPDATE: pagina salvează întâi nota (INSERT fără mesaj), iar mesajul vine apoi
// prin submit_feedback cu p_id (UPDATE pe același rând).
//
// Răspunsuri: 401 secret greșit/lipsă; 200 pentru rânduri ignorate (ca Supabase să nu le reîncerce);
// 500 la erori reale (detaliile doar în log).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "e-Kudos <noreply@mail.e-kudos.com>";

type FeedbackRow = {
  id?: string;
  business_id?: string;
  rating?: number;
  message?: string | null;
  contact?: string | null;
  created_at?: string;
  is_test?: boolean;
};
type Payload = {
  type?: "INSERT" | "UPDATE" | "DELETE";
  table?: string;
  schema?: string;
  record?: FeedbackRow | null;
  old_record?: FeedbackRow | null;
};

// Comparație în timp constant; hash-ul egalizează lungimile (timingSafeEqual cere lungimi egale)
function secretOk(given: string | null): boolean {
  const expected = process.env.NOTIFY_WEBHOOK_SECRET;
  if (!expected || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

const ignored = (reason: string) => NextResponse.json({ ok: true, skipped: reason });
const failed = (reason: string) => NextResponse.json({ ok: false, error: reason }, { status: 500 });
const clean = (s: string | null | undefined) => (s ?? "").trim();

export async function POST(req: NextRequest) {
  try {
    return await handle(req);
  } catch (e) {
    console.error("notify: unexpected error", e);
    return failed("unexpected");
  }
}

async function handle(req: NextRequest) {
  if (!secretOk(req.headers.get("x-webhook-secret"))) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: Payload;
  try { body = await req.json(); } catch { return ignored("bad_json"); }

  const rec = body.record;
  if (body.schema && body.schema !== "public") return ignored("other_schema");
  if (body.table !== "feedback" || !rec) return ignored("not_feedback");
  if (body.type !== "INSERT" && body.type !== "UPDATE") return ignored("event_type");
  if (rec.is_test === true) return ignored("test_row");
  if (typeof rec.rating !== "number" || rec.rating < 1 || rec.rating > 3) return ignored("rating");
  const message = clean(rec.message);
  if (!message) return ignored("no_message");
  // La UPDATE trimitem doar dacă mesajul e nou sau s-a schimbat (nu la schimbarea notei / statusului)
  if (body.type === "UPDATE" && clean(body.old_record?.message) === message) return ignored("message_unchanged");
  if (!rec.business_id || !rec.id) return ignored("missing_ids");

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) { console.error("notify: RESEND_API_KEY missing"); return failed("config"); }

  let sb;
  try { sb = supabaseAdmin(); } catch (e) { console.error("notify: supabase admin env missing", e); return failed("config"); }

  const { data: biz, error: bizErr } = await sb
    .from("businesses").select("name, owner_id, default_lang").eq("id", rec.business_id).maybeSingle();
  if (bizErr) { console.error("notify: business lookup failed", bizErr.code, bizErr.message); return failed("business_lookup"); }
  if (!biz) return ignored("business_not_found");

  const { data: owner, error: ownerErr } = await sb.auth.admin.getUserById(biz.owner_id);
  if (ownerErr) { console.error("notify: owner lookup failed", ownerErr.status, ownerErr.message); return failed("owner_lookup"); }
  const to = owner.user?.email;
  if (!to) return ignored("owner_without_email");

  const lang: AlertLang = biz.default_lang === "en" ? "en" : "ro";
  const mail = renderFeedbackAlert({
    lang,
    businessName: biz.name,
    rating: rec.rating,
    message,
    createdAt: rec.created_at ?? new Date().toISOString(),
    phone: clean(rec.contact) || null,
  });

  // Aceeași cheie pentru același rând + mesaj: o reîncercare a webhookului nu trimite de două ori
  const idem = `feedback-alert/${rec.id}/${createHash("sha256").update(message).digest("hex").slice(0, 16)}`;
  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idem },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || DEFAULT_FROM,
        to: [to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        tags: [{ name: "kind", value: "feedback_alert" }],
      }),
    });
    if (!res.ok) {
      console.error("notify: resend error", res.status, (await res.text()).slice(0, 500));
      return failed("send");
    }
    const sent = (await res.json().catch(() => ({}))) as { id?: string };
    return NextResponse.json({ ok: true, sent: sent.id ?? true });
  } catch (e) {
    console.error("notify: resend request failed", e);
    return failed("send");
  }
}
