"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import type { GoogleBanner } from "@/lib/google-status";
import { confirmGuard } from "@/lib/confirm-guard";
import { useInlineConfirm } from "@/components/useInlineConfirm";
import { CONTACT_EMAIL } from "@/lib/site-config";

export type GoogleReviewItem = {
  id: string; name: string | null; rating: number; comment: string | null; translation: string | null; time: string | null;
  reply: string | null; repliedAt: string | null;
};
export type GoogleConn =
  | {
      state: "connected"; email: string | null; since: string | null;
      location: { name: string; title: string } | null;
      syncedAt: string | null; total: number | null; average: number | null;
      reviews: GoogleReviewItem[];
    }
  | { state: "disconnected"; invited: boolean }
  | { state: "unknown" };

const TZ = "Europe/Bucharest";
type Loc = { name: string; title: string; address: string };

// Cod de eroare de la /api/google/* → cheie de text (textul se traduce la randare)
export type ApiErr = "reconnect" | "not_connected" | "no_access" | "rate_limited" | "not_found" | "no_location" | "timeout" | "google_failed" | "generic";
export const apiErr = (code: unknown): ApiErr =>
  typeof code === "string" && ["reconnect", "not_connected", "no_access", "rate_limited", "not_found", "no_location", "timeout", "google_failed"].includes(code)
    ? (code as ApiErr) : "generic";

// Eroarea tradusă; pentru acces expirat / lipsă, și butonul de reconectare (refacerea conexiunii o repară)
export function ApiErrorLine({ err }: { err: ApiErr }) {
  const { t } = useI18n();
  const g = t.gbp;
  return (
    <div role="alert" className="gbp-err">
      <p className="err">{g.apiErrors[err]}</p>
      {(err === "reconnect" || err === "not_connected") && <a className="btn btn-sm" href="/api/google/connect">{g.connect}</a>}
    </div>
  );
}

// Starea conexiunii Google Business Profile. Primește de la server doar: conectat / email / de când / locația.
// „Conectează” e un link simplu (navigare completă, fără prefetch) spre /api/google/connect.
// „Deconectează” are confirmare în 2 pași, apoi POST /api/google/disconnect. La succes, onDisconnected()
// trece cardul ȘI panoul de recenzii în starea deconectată în aceeași randare (DashboardClient ține starea);
// reîncărcarea datelor de pe server rulează doar în fundal și nu mai poate readuce UI-ul conectat.
// Locația: lista vine de la Google (GET /api/google/locations), alegerea se salvează cu POST.
export default function GoogleConnectCard({ conn, banner, onDisconnected }: {
  conn: GoogleConn; banner: GoogleBanner | null; onDisconnected: () => void;
}) {
  const { t } = useI18n();
  const g = t.gbp;
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [guard] = useState(() => confirmGuard());
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [failed, setFailed] = useState(false);
  const [msg, setMsg] = useState<GoogleBanner | "disconnected" | null>(banner);
  const [picking, setPicking] = useState(false);
  const closeConfirm = () => { if (!busy) { setConfirm(false); setFailed(false); } };
  const { box, onKeyDown } = useInlineConfirm<HTMLDivElement>(confirm, closeConfirm);

  // Rezultatul din URL se arată o dată: scoatem ?google=… ca reîncărcarea să nu-l repete
  useEffect(() => { if (banner) clearGoogleParams(); }, [banner]);

  async function disconnect() {
    if (sending.current || !guard.ready()) return;
    sending.current = true;
    setBusy(true); setFailed(false);
    let ok = false;
    try {
      const r = await fetch("/api/google/disconnect", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const j = await r.json().catch(() => null);
      ok = r.ok && j?.ok === true;
    } catch {
      ok = false;
    }
    // Toate schimbările de stare de aici intră în aceeași randare (React grupează actualizările):
    // pastila, textul, butonul „Conectează”, bannerul și dispariția recenziilor apar odată.
    sending.current = false;
    setBusy(false);
    if (!ok) { setFailed(true); return; }
    setConfirm(false);
    setPicking(false);
    setMsg("disconnected");
    clearGoogleParams();
    onDisconnected();
  }

  const connected = conn.state === "connected";
  const since = connected && conn.since
    ? new Date(conn.since).toLocaleDateString(t.dateLocale, { timeZone: TZ, day: "numeric", month: "short", year: "numeric" })
    : null;

  let bannerText: string | null = null;
  let bannerErr = false;
  if (msg === "disconnected") bannerText = g.banner.disconnected;
  else if (msg) {
    bannerErr = msg.status === "error";
    bannerText = msg.status === "error" && msg.reason ? g.reasons[msg.reason] : g.banner[msg.status];
  }

  return (
    <div className="card gbp-card">
      <div className="gl-head">
        <h2 className="gbp-title">{g.title} <span className="soon beta">{g.beta}</span></h2>
        {conn.state !== "unknown" && (
          <span className={`gl-pill ${connected ? "ok" : "off"}`}>{connected ? g.connected : g.notConnected}</span>
        )}
      </div>

      {bannerText && (
        <p role={bannerErr ? "alert" : "status"} className={`gbp-banner${bannerErr ? " is-err" : ""}`}>{bannerText}</p>
      )}

      {conn.state === "unknown" && <p className="muted gbp-text">{g.unknown}</p>}

      {conn.state === "disconnected" && conn.invited && (
        <>
          <p className="muted gbp-text">{g.introOff}</p>
          <div className="gbp-actions">
            {/* <a>, nu <Link>: fără prefetch spre o rută care pornește OAuth */}
            <a className="btn btn-sm" href="/api/google/connect">{g.connect}</a>
          </div>
          <p className="muted hint">{g.connectTip}</p>
        </>
      )}
      {/* Beta pe bază de invitație (COMP-001): fără buton, ca un cont neinvitat să nu ajungă la „Access blocked” */}
      {conn.state === "disconnected" && !conn.invited && (
        <p className="muted gbp-text">{g.notInvited} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
      )}

      {conn.state === "connected" && (
        <>
          <p className="muted gbp-text">{g.introOn}</p>
          <dl className="gbp-meta">
            {conn.email && <div><dt>{g.account}</dt><dd>{conn.email}</dd></div>}
            {since && <div><dt>{g.since}</dt><dd>{since}</dd></div>}
            {conn.location && !picking && (
              <div>
                <dt>{g.location}</dt>
                <dd className="gbp-loc">
                  <span className="gbp-loc-name">{conn.location.title || conn.location.name}</span>
                  <button type="button" className="gl-text" onClick={() => setPicking(true)}>{g.changeLocation}</button>
                </dd>
              </div>
            )}
          </dl>

          {(!conn.location || picking) && (
            <LocationPicker current={conn.location?.name ?? null} onCancel={conn.location ? () => setPicking(false) : undefined}
              onSaved={() => { setPicking(false); router.refresh(); }} />
          )}

          <div className="gbp-actions" ref={box} onKeyDown={onKeyDown}>
            {confirm ? (
              <>
                <button key="confirm" type="button" className="gl-text danger" onClick={disconnect} disabled={busy} aria-busy={busy}>
                  {busy ? g.disconnecting : g.confirmDisconnect}
                </button>
                <button key="cancel" type="button" className="gl-text" data-cancel onClick={closeConfirm} disabled={busy}>{g.cancel}</button>
              </>
            ) : (
              <button key="ask" type="button" className="btn alt btn-sm" data-ask onClick={() => { setConfirm(true); setMsg(null); guard.open(); }}>{g.disconnect}</button>
            )}
          </div>
          {confirm && <p className="muted hint">{g.disconnectHint}</p>}
          {failed && <p role="alert" className="err">{g.disconnectFailed}</p>}
        </>
      )}

      {conn.state !== "unknown" && <p className="muted hint gbp-beta">{g.betaNote}</p>}
      <p className="muted gbp-fine">{g.notAffiliated}</p>
    </div>
  );
}

// Scoate ?google=…&reason=… din adresă (fără navigare), ca o reîncărcare să nu repete un banner vechi
function clearGoogleParams() {
  const u = new URL(window.location.href);
  if (!u.searchParams.has("google") && !u.searchParams.has("reason")) return;
  u.searchParams.delete("google");
  u.searchParams.delete("reason");
  window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
}

// Lista locațiilor Business Profile ale contului conectat; alegerea se verifică din nou pe server
function LocationPicker({ current, onSaved, onCancel }: { current: string | null; onSaved: () => void; onCancel?: () => void }) {
  const { t } = useI18n();
  const g = t.gbp;
  const [locs, setLocs] = useState<Loc[] | null>(null);
  const [pick, setPick] = useState(current ?? "");
  const [err, setErr] = useState<ApiErr | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const r = await fetch("/api/google/locations", { cache: "no-store" });
        const j = await r.json().catch(() => null);
        if (!live) return;
        if (!r.ok || !j?.ok || !Array.isArray(j.locations)) { setErr(apiErr(j?.error)); setLocs([]); return; }
        setLocs(j.locations as Loc[]);
        if (!current && j.locations.length === 1) setPick(j.locations[0].name);
      } catch {
        if (live) { setErr("generic"); setLocs([]); }
      }
    })();
    return () => { live = false; };
  }, [current]);

  async function save() {
    if (!pick || saving) return;
    setSaving(true); setErr(null);
    try {
      const r = await fetch("/api/google/locations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ location: pick }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) { setErr(apiErr(j?.error)); return; }
      onSaved();
    } catch {
      setErr("generic");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="gbp-picker">
      <p className="muted gbp-text">{g.chooseLocationIntro}</p>
      {locs === null && <p className="muted gbp-text" aria-live="polite">{g.loadingLocations}</p>}
      {locs && locs.length === 0 && !err && <p className="gbp-note">{g.noLocations}</p>}
      {locs && locs.length > 0 && (
        <>
          <label htmlFor="gbp-loc" className="sr-only">{g.locationSelect}</label>
          <select id="gbp-loc" className="pt-select gbp-select" value={pick} onChange={(e) => setPick(e.target.value)} disabled={saving}>
            {!pick && <option value="">{g.chooseLocation}</option>}
            {locs.map((l) => <option key={l.name} value={l.name}>{l.address ? `${l.title} — ${l.address}` : l.title}</option>)}
          </select>
          <div className="gbp-actions">
            <button type="button" className="btn btn-sm" onClick={save} disabled={!pick || saving}>{saving ? g.saving : g.useLocation}</button>
            {onCancel && <button type="button" className="gl-text" onClick={onCancel} disabled={saving}>{g.cancel}</button>}
          </div>
        </>
      )}
      {err && <ApiErrorLine err={err} />}
    </div>
  );
}
