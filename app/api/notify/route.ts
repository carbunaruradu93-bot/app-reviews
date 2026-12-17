import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { adminKeyKind, supabaseAdmin } from "@/lib/supabase/admin";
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
// Plafon pe afacere: un val de feedback fals nu poate umple căsuța proprietarului sau cota Resend
const ALERTS_PER_HOUR = 15;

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
// Detaliile ajung doar la apelantul autentificat (webhookul Supabase, vizibile în net._http_response)
// și în logurile Vercel; niciodată valori de chei sau date ale clienților.
const failed = (reason: string, detail?: Record<string, unknown>) =>
  NextResponse.json({ ok: false, error: reason, ...detail }, { status: 500 });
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

  // Cheia trebuie să fie `sb_secret_…` sau JWT-ul vechi `service_role`; cea publishable/anon nu trece de RLS
  const keyKind = adminKeyKind();
  if (keyKind !== "sb_secret" && keyKind !== "jwt_service_role") {
    console.error("notify: SUPABASE_SERVICE_ROLE_KEY is not a secret/service_role key", keyKind);
    return failed("config", { key_kind: keyKind });
  }
  let sb;
  try { sb = supabaseAdmin(); } catch (e) { console.error("notify: supabase admin env missing", e); return failed("config", { key_kind: keyKind }); }

  // select("*"): nu depinde de coloane anume (default_lang vine din migrarea 007; dacă lipsește, RO)
  const { data: biz, error: bizErr } = await sb
    .from("businesses").select("*").eq("id", rec.business_id).maybeSingle();
  if (bizErr) {
    const detail = { code: bizErr.code, message: bizErr.message, hint: bizErr.hint, key_kind: keyKind };
    console.error("notify: business lookup failed", detail);
    return failed("business_lookup", detail);
  }
  if (!biz) return ignored("business_not_found");
  if (!biz.owner_id || typeof biz.name !== "string") return failed("business_incomplete", { key_kind: keyKind });

  // Plafon de emailuri pe afacere (tabelul alert_log, migrarea 009): cel mult o alertă pe rând de
  // feedback și cel mult ALERTS_PER_HOUR pe oră. Dacă tabelul lipsește încă (009 nerulată), trimitem
  // ca înainte: alerta e mai importantă decât plafonul.
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const [{ count: sentForRow, error: rowErr }, { count: sentLastHour, error: capErr }] = await Promise.all([
    sb.from("alert_log").select("id", { count: "exact", head: true }).eq("feedback_id", rec.id),
    sb.from("alert_log").select("id", { count: "exact", head: true })
      .eq("business_id", rec.business_id).gte("created_at", since),
  ]);
  const capReady = !rowErr && !capErr;
  if (!capReady) console.error("notify: alert_log unavailable, sending without cap", (rowErr ?? capErr)?.code);
  if (capReady && (sentForRow ?? 0) > 0) return ignored("already_alerted");
  if (capReady && (sentLastHour ?? 0) >= ALERTS_PER_HOUR) {
    console.warn("notify: hourly alert cap reached", { business_id: rec.business_id });
    return ignored("hourly_cap");
  }

  const { data: owner, error: ownerErr } = await sb.auth.admin.getUserById(biz.owner_id);
  if (ownerErr) {
    const detail = { status: ownerErr.status, code: ownerErr.code, message: ownerErr.message, key_kind: keyKind };
    console.error("notify: owner lookup failed", detail);
    return failed("owner_lookup", detail);
  }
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
      const body = (await res.text()).slice(0, 500);
      console.error("notify: resend error", res.status, body);
      return failed("send", { status: res.status, resend: body });
    }
    const sent = (await res.json().catch(() => ({}))) as { id?: string };
    if (capReady) {
      const { error: logErr } = await sb.from("alert_log").upsert(
        { business_id: rec.business_id, feedback_id: rec.id },
        { onConflict: "feedback_id", ignoreDuplicates: true },
      );
      if (logErr) console.error("notify: alert_log insert failed", logErr.code);
    }
    return NextResponse.json({ ok: true, sent: sent.id ?? true });
  } catch (e) {
    console.error("notify: resend request failed", e);
    return failed("send");
  }
}
