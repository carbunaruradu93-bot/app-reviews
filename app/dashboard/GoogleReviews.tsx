"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import { confirmGuard } from "@/lib/confirm-guard";
import { useInlineConfirm } from "@/components/useInlineConfirm";
import { StarsRow } from "@/components/icons";
import ClampedMessage from "./ClampedMessage";
import { ApiErrorLine, apiErr, type ApiErr, type GoogleReviewItem } from "./GoogleConnectCard";

const TZ = "Europe/Bucharest";
const PAGE = 20;
const STALE_MS = 10 * 60_000; // la deschiderea panoului, recenziile mai vechi de 10 minute se reîncarcă singure
const REPLY_MAX_BYTES = 4096;  // ca în lib/gbp-api.ts

const fmtDate = (d: string, locale: string) =>
  new Date(d).toLocaleDateString(locale, { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const fmtDateTime = (d: string, locale: string) => {
  const x = new Date(d);
  return `${fmtDate(d, locale)} · ${x.toLocaleTimeString(locale, { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false })}`;
};
const byteLen = (s: string) => new TextEncoder().encode(s.trim()).length;

// Recenziile Google ale locației alese (din google_reviews, citite pe server) + răspunsurile proprietarului.
// Sincronizarea (POST /api/google/reviews/sync) pornește singură dacă datele sunt vechi, sau din „Reîmprospătează”.
// Un răspuns se publică pe Google doar după confirmarea explicită în 2 pași; nimic nu pleacă automat.
export default function GoogleReviews({ reviews, syncedAt, total, average }: {
  reviews: GoogleReviewItem[]; syncedAt: string | null; total: number | null; average: number | null;
}) {
  const { t } = useI18n();
  const g = t.gbp;
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [err, setErr] = useState<ApiErr | null>(null);
  const [shown, setShown] = useState(PAGE);
  const auto = useRef(false);

  async function sync() {
    if (syncing) return;
    setSyncing(true); // eroarea anterioară rămâne până la o sincronizare chiar reușită
    try {
      const r = await fetch("/api/google/reviews/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) { setErr(apiErr(j?.error)); return; }
      // skipped = o altă sincronizare a pornit în ultimul minut (alt tab): nimic nou de reîncărcat
      if (j.skipped) return;
      setErr(null);
      router.refresh();
    } catch {
      setErr("generic");
    } finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (auto.current) return;
    auto.current = true;
    if (!syncedAt || Date.now() - Date.parse(syncedAt) > STALE_MS) void sync();
    // doar la prima afișare; altă locație = componentă nouă (key în DashboardClient), deci sincronizare nouă
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const avg = average !== null ? average.toFixed(1) : null;

  return (
    <div className="card gbr-card">
      <div className="gl-head">
        <h2 className="gbp-title">{g.reviewsTitle}</h2>
        <button type="button" className="btn alt btn-sm" onClick={sync} disabled={syncing}>{syncing ? g.refreshing : g.refresh}</button>
      </div>
      <p className="muted gbp-text" aria-live="polite">
        {avg !== null && total !== null && <>{g.summary(avg, total)} · </>}
        {syncedAt ? g.lastSync(fmtDateTime(syncedAt, t.dateLocale)) : g.neverSynced}
      </p>
      {err && <ApiErrorLine err={err} />}

      {reviews.length === 0 && syncedAt && !syncing && <p className="muted gbp-text">{g.noReviews}</p>}

      {reviews.length > 0 && (
        <ul className="gbr-list">
          {reviews.slice(0, shown).map((r) => <ReviewItem key={r.id} r={r} />)}
        </ul>
      )}
      {reviews.length > shown && (
        <div className="gbp-actions">
          <button type="button" className="btn alt btn-sm" onClick={() => setShown((n) => n + PAGE)}>{g.showMore}</button>
        </div>
      )}
    </div>
  );
}

// Răspunsul publicat stă în starea locală (PERF-001): după PUT / DELETE, serverul întoarce
// { reply, repliedAt } și recenzia se actualizează imediat, fără router.refresh() (care ar reface
// tot /dashboard, inclusiv business_stats). Datele noi de la o sincronizare înlocuiesc starea locală.
function ReviewItem({ r }: { r: GoogleReviewItem }) {
  const { t } = useI18n();
  const g = t.gbp;
  const [cur, setCur] = useState<{ reply: string | null; repliedAt: string | null }>({ reply: r.reply, repliedAt: r.repliedAt });
  useEffect(() => { setCur({ reply: r.reply, repliedAt: r.repliedAt }); }, [r.reply, r.repliedAt]);
  const [showTr, setShowTr] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(r.reply ?? "");
  const [step, setStep] = useState<"" | "publish" | "delete">("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // două clicuri în aceeași randare: starea `busy` nu e încă actualizată
  const [guard] = useState(() => confirmGuard());
  const [err, setErr] = useState<ApiErr | "replyTooLong" | "replyEmpty" | null>(null);
  const tone = r.rating >= 4 ? "good" : r.rating === 3 ? "mid" : "bad";
  const closeStep = () => { if (!busy) setStep(""); };
  const pub = useInlineConfirm<HTMLDivElement>(step === "publish", closeStep);
  const del = useInlineConfirm<HTMLDivElement>(step === "delete", closeStep);

  async function send(method: "PUT" | "DELETE") {
    if (sending.current || !guard.ready()) return;
    sending.current = true;
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/google/reviews/reply", {
        method, headers: { "Content-Type": "application/json" },
        body: JSON.stringify(method === "PUT" ? { reviewId: r.id, comment: text.trim() } : { reviewId: r.id }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.ok) { setErr(j?.error === "bad_reply" ? "replyEmpty" : apiErr(j?.error)); return; }
      const reply = method === "PUT" && typeof j.reply === "string" ? j.reply : method === "PUT" ? text.trim() : null;
      const repliedAt = method === "PUT" ? (typeof j.repliedAt === "string" ? j.repliedAt : new Date().toISOString()) : null;
      setCur({ reply, repliedAt });
      setEditing(false); setStep("");
      setText(reply ?? "");
    } catch {
      setErr("generic");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  function askPublish() {
    if (!text.trim()) { setErr("replyEmpty"); return; }
    if (byteLen(text) > REPLY_MAX_BYTES) { setErr("replyTooLong"); return; }
    setErr(null); setStep("publish"); guard.open();
  }

  const localErr = err === "replyTooLong" ? g.replyTooLong : err === "replyEmpty" ? g.replyEmpty : null;

  return (
    <li className={`fb gbr ${tone}`}>
      <div className="fb-head">
        <StarsRow value={r.rating} />
        <span className="gbr-name">{r.name ?? g.anonymous}</span>
        {r.time && <time className="muted fb-date" dateTime={r.time}>{fmtDate(r.time, t.dateLocale)}</time>}
      </div>
      {/* Originalul clientului; traducerea Google doar la cerere (BUG-009) */}
      {r.comment && <ClampedMessage key={showTr ? "tr" : "orig"} text={showTr && r.translation ? r.translation : r.comment} />}
      {r.translation && (
        <p className="gbr-tr">
          {showTr && <span className="muted">{g.translatedLabel} · </span>}
          <button type="button" className="gl-text" aria-pressed={showTr} onClick={() => setShowTr((v) => !v)}>
            {showTr ? g.showOriginal : g.showTranslation}
          </button>
        </p>
      )}

      {cur.reply && !editing && (
        <div className="gbr-reply">
          <span className="gbr-reply-label">{g.yourReply}{cur.repliedAt ? ` · ${fmtDate(cur.repliedAt, t.dateLocale)}` : ""}</span>
          <p className="gbr-reply-text">{cur.reply}</p>
        </div>
      )}

      {editing ? (
        <div className="gbr-form">
          <label htmlFor={`gbr-${r.id}`}>{g.replyLabel}</label>
          {/* Formularul înlocuiește butonul apăsat: focusul trece în câmp */}
          <textarea id={`gbr-${r.id}`} autoFocus value={text} onChange={(e) => { setText(e.target.value); setStep(""); }} disabled={busy} rows={4} />
          <p className="muted hint">{g.replyHint}</p>
          {/* `key`: butonul de confirmare e un element nou, deci nu moștenește focusul celui apăsat */}
          <div className="gbp-actions" ref={pub.box} onKeyDown={pub.onKeyDown}>
            {step === "publish" ? (
              <>
                <button key="confirm" type="button" className="btn btn-sm" onClick={() => send("PUT")} disabled={busy}>{busy ? g.publishing : g.confirmPublish}</button>
                <button key="cancel" type="button" className="gl-text" data-cancel onClick={closeStep} disabled={busy}>{g.cancel}</button>
              </>
            ) : (
              <>
                <button key="ask" type="button" className="btn btn-sm" data-ask onClick={askPublish} disabled={busy}>{g.publish}</button>
                <button type="button" className="gl-text" onClick={() => { setEditing(false); setText(cur.reply ?? ""); setErr(null); }} disabled={busy}>{g.cancel}</button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="gbp-actions gbr-actions" ref={del.box} onKeyDown={del.onKeyDown}>
          {step === "delete" ? (
            <>
              <button key="confirm" type="button" className="gl-text danger" onClick={() => send("DELETE")} disabled={busy}>{g.confirmDeleteReply}</button>
              <button key="cancel" type="button" className="gl-text" data-cancel onClick={closeStep} disabled={busy}>{g.cancel}</button>
            </>
          ) : (
            <>
              <button type="button" className="btn alt btn-sm" onClick={() => { setEditing(true); setText(cur.reply ?? ""); }}>{cur.reply ? g.editReply : g.reply}</button>
              {cur.reply && <button key="ask" type="button" className="gl-text" data-ask onClick={() => { setStep("delete"); guard.open(); }}>{g.deleteReply}</button>}
            </>
          )}
        </div>
      )}
      {localErr && <p role="alert" className="err">{localErr}</p>}
      {err && err !== "replyTooLong" && err !== "replyEmpty" && <ApiErrorLine err={err} />}
    </li>
  );
}
