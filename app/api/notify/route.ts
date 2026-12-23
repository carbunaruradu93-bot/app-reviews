import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { adminKeyKind, supabaseAdmin } from "@/lib/supabase/admin";
import { renderFeedbackAlert, type AlertLang } from "@/lib/email/feedbackAlert";
import { ALERTS_PER_BUSINESS_DAY, ALERTS_PER_HOUR, capDecision, capFailureReason, globalDailyCap } from "@/lib/alert-cap";
import { alertFrom, networkDetail, resendKey, webhookSecret } from "@/lib/alert-env";
import { alertLang } from "@/lib/alert-lang";

// Webhook Supabase (Database → Webhooks) pe tabelul `feedback`, la INSERT și UPDATE.
// Trimite proprietarului un e-mail (Resend) când un client lasă un mesaj la o notă de 1–3★.
// De ce și UPDATE: pagina salvează întâi nota (INSERT fără mesaj), iar mesajul vine apoi
// prin submit_feedback cu p_id (UPDATE pe același rând).
//
// Răspunsuri: 401 secret greșit/lipsă; 200 pentru rânduri ignorate; 500 la erori reale (detaliile în log).
// Supabase nu reîncearcă webhookul: trimiterea către Resend se reîncearcă aici, iar eșecurile
// definitive se notează în alert_failures (migrarea 010).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Până la 3 încercări × 8 s către Resend
export const maxDuration = 30;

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
  const expected = webhookSecret(process.env);
  if (!expected || !given) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

// Un secret greșit oprește TOATE alertele, deci trebuie să se vadă în log. Cel mult o dată pe minut
// per instanță: ruta e publică și oricine poate provoca un 401.
let lastAuthLog = 0;
function logUnauthorized(given: string | null) {
  if (Date.now() - lastAuthLog < 60_000) return;
  lastAuthLog = Date.now();
  console.error("notify: 401, no alert sent:",
    !webhookSecret(process.env) ? "NOTIFY_WEBHOOK_SECRET missing" : given ? "x-webhook-secret does not match NOTIFY_WEBHOOK_SECRET" : "x-webhook-secret header missing");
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
  const given = req.headers.get("x-webhook-secret");
  if (!secretOk(given)) {
    logUnauthorized(given);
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

  // Cheia trebuie să fie `sb_secret_…` sau JWT-ul vechi `service_role`; cea publishable/anon nu trece de RLS
  const keyKind = adminKeyKind();
  if (keyKind !== "sb_secret" && keyKind !== "jwt_service_role") {
    console.error("notify: SUPABASE_SERVICE_ROLE_KEY is not a secret/service_role key", keyKind);
    return failed("config", { key_kind: keyKind });
  }
  let sb;
  try { sb = supabaseAdmin(); } catch (e) { console.error("notify: supabase admin env missing", e); return failed("config", { key_kind: keyKind }); }

  const apiKey = resendKey(process.env);
  if (!apiKey) {
    console.error("notify: RESEND_API_KEY missing or invalid");
    await recordFailure(sb, rec.business_id, rec.id, undefined, "config: RESEND_API_KEY missing or invalid");
    return failed("config", { missing: "RESEND_API_KEY" });
  }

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

  // Plafoane (tabelul alert_log, migrarea 009; regulile în lib/alert-cap.ts): o alertă pe rând de
  // feedback, ALERTS_PER_HOUR pe oră și ALERTS_PER_BUSINESS_DAY în 24 h per afacere, plus întrerupătorul
  // global ALERT_GLOBAL_DAILY_CAP (implicit 70, loc în cota Resend pentru emailurile Supabase Auth).
  // O alertă oprită de un plafon se notează în alert_failures (nu dispare în tăcere). Dacă tabelul
  // lipsește încă (009 nerulată), trimitem ca înainte: alerta e mai importantă decât plafonul.
  const now = Date.now();
  const hourAgo = new Date(now - 60 * 60 * 1000).toISOString();
  const dayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const head = { count: "exact" as const, head: true };
  const [rowQ, hourQ, bizDayQ, dayQ] = await Promise.all([
    sb.from("alert_log").select("id", head).eq("feedback_id", rec.id),
    sb.from("alert_log").select("id", head).eq("business_id", rec.business_id).gte("created_at", hourAgo),
    sb.from("alert_log").select("id", head).eq("business_id", rec.business_id).gte("created_at", dayAgo),
    sb.from("alert_log").select("id", head).gte("created_at", dayAgo),
  ]);
  const capErr = rowQ.error ?? hourQ.error ?? bizDayQ.error ?? dayQ.error;
  const capReady = !capErr;
  if (!capReady) console.error("notify: alert_log unavailable, sending without cap", capErr?.code);
  if (capReady) {
    const skip = capDecision(
      { forRow: rowQ.count ?? 0, businessLastHour: hourQ.count ?? 0, businessLastDay: bizDayQ.count ?? 0, allLastDay: dayQ.count ?? 0 },
      { perHour: ALERTS_PER_HOUR, perBusinessDay: ALERTS_PER_BUSINESS_DAY, globalDay: globalDailyCap(process.env) },
    );
    if (skip) {
      const reason = capFailureReason(skip);
      if (reason) {
        console.warn("notify: alert cap reached", { reason, business_id: rec.business_id });
        await recordFailure(sb, rec.business_id, rec.id, undefined, reason);
      }
      return ignored(skip);
    }
  }

  const { data: owner, error: ownerErr } = await sb.auth.admin.getUserById(biz.owner_id);
  if (ownerErr) {
    const detail = { status: ownerErr.status, code: ownerErr.code, message: ownerErr.message, key_kind: keyKind };
    console.error("notify: owner lookup failed", detail);
    await recordFailure(sb, rec.business_id, rec.id, ownerErr.status, `owner_lookup: ${ownerErr.code ?? "error"}`);
    return failed("owner_lookup", detail);
  }
  const to = owner.user?.email;
  if (!to) return ignored("owner_without_email");

  // Limba proprietarului (aleasă în panou, salvată în user_metadata.lang), nu limba paginii clientului
  const lang: AlertLang = alertLang(owner.user?.user_metadata?.lang, biz.default_lang);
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
  const payload = JSON.stringify({
    from: alertFrom(process.env, DEFAULT_FROM),
    to: [to],
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    tags: [{ name: "kind", value: "feedback_alert" }],
  });
  // Webhookul Supabase (pg_net) nu reîncearcă: reîncercăm aici la erori temporare (rețea, timeout,
  // 429, 5xx). Aceeași Idempotency-Key, deci Resend nu trimite de două ori.
  const result = await sendWithRetry(apiKey, idem, payload);
  if (!result.ok) {
    console.error("notify: resend failed", result.status ?? "network", result.detail);
    await recordFailure(sb, rec.business_id, rec.id, result.status, result.detail);
    return failed("send", { status: result.status, resend: result.detail });
  }
  if (capReady) {
    const { error: logErr } = await sb.from("alert_log").upsert(
      { business_id: rec.business_id, feedback_id: rec.id },
      { onConflict: "feedback_id", ignoreDuplicates: true },
    );
    if (logErr) console.error("notify: alert_log insert failed", logErr.code);
  }
  return NextResponse.json({ ok: true, sent: result.id ?? true });
}

const RETRY_DELAYS_MS = [0, 600, 2000];
const SEND_TIMEOUT_MS = 8000;

type SendResult = { ok: true; id?: string } | { ok: false; status?: number; detail: string };

async function sendWithRetry(apiKey: string, idem: string, payload: string): Promise<SendResult> {
  let last: SendResult = { ok: false, detail: "not_sent" };
  for (const delay of RETRY_DELAYS_MS) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    try {
      const res = await fetch(RESEND_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": idem },
        body: payload,
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      if (res.ok) {
        const sent = (await res.json().catch(() => ({}))) as { id?: string };
        return { ok: true, id: sent.id };
      }
      last = { ok: false, status: res.status, detail: (await res.text()).slice(0, 500) };
      // 4xx (în afară de 429) = cerere greșită / adresă invalidă: o reîncercare nu ajută
      if (res.status !== 429 && res.status < 500) return last;
    } catch (e) {
      last = { ok: false, detail: networkDetail(e) };
    }
  }
  return last;
}

// Alertele care n-au plecat rămân în alert_failures (migrarea 010, doar service_role), ca să poată fi
// văzute și retrimise; fără conținutul mesajului. Dacă tabelul lipsește, rămâne doar logul Vercel.
async function recordFailure(
  sb: ReturnType<typeof supabaseAdmin>, businessId: string, feedbackId: string, status: number | undefined, detail: string,
) {
  const { error } = await sb.from("alert_failures").insert({
    business_id: businessId, feedback_id: feedbackId, http_status: status ?? null, reason: detail.slice(0, 300),
  });
  if (error) console.error("notify: alert_failures insert failed", error.code);
}
