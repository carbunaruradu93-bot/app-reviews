"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";
import type { GoogleBanner } from "@/lib/google-status";

export type GoogleConn =
  | { state: "connected"; email: string | null; since: string | null }
  | { state: "disconnected" }
  | { state: "unknown" };

const TZ = "Europe/Bucharest";

// Starea conexiunii Google Business Profile. Primește de la server doar: conectat / email / de când.
// „Conectează” e un link simplu (navigare completă, fără prefetch) spre /api/google/connect.
// „Deconectează” are confirmare în 2 pași, apoi POST /api/google/disconnect și reîncărcarea datelor.
export default function GoogleConnectCard({ conn, banner }: { conn: GoogleConn; banner: GoogleBanner | null }) {
  const { t } = useI18n();
  const g = t.gbp;
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [msg, setMsg] = useState<GoogleBanner | "disconnected" | null>(banner);

  // Rezultatul din URL se arată o dată: scoatem ?google=… ca reîncărcarea să nu-l repete
  useEffect(() => {
    if (!banner) return;
    const u = new URL(window.location.href);
    u.searchParams.delete("google");
    u.searchParams.delete("reason");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  }, [banner]);

  async function disconnect() {
    setBusy(true); setFailed(false);
    try {
      const r = await fetch("/api/google/disconnect", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) { setFailed(true); return; }
      setConfirm(false);
      setMsg("disconnected");
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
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
        <h2 className="gbp-title">{g.title}</h2>
        {conn.state !== "unknown" && (
          <span className={`gl-pill ${connected ? "ok" : "off"}`}>{connected ? g.connected : g.notConnected}</span>
        )}
      </div>

      {bannerText && (
        <p role={bannerErr ? "alert" : "status"} className={`gbp-banner${bannerErr ? " is-err" : ""}`}>{bannerText}</p>
      )}

      {conn.state === "unknown" && <p className="muted gbp-text">{g.unknown}</p>}

      {conn.state === "disconnected" && (
        <>
          <p className="muted gbp-text">{g.introOff}</p>
          <div className="gbp-actions">
            {/* <a>, nu <Link>: fără prefetch spre o rută care pornește OAuth */}
            <a className="btn btn-sm" href="/api/google/connect">{g.connect}</a>
          </div>
          <p className="muted hint">{g.connectTip}</p>
        </>
      )}

      {connected && (
        <>
          <p className="muted gbp-text">{g.introOn}</p>
          <dl className="gbp-meta">
            {conn.email && <div><dt>{g.account}</dt><dd>{conn.email}</dd></div>}
            {since && <div><dt>{g.since}</dt><dd>{since}</dd></div>}
          </dl>
          <div className="gbp-actions">
            {confirm ? (
              <>
                <button type="button" className="gl-text danger" onClick={disconnect} disabled={busy}>
                  {busy ? g.disconnecting : g.confirmDisconnect}
                </button>
                <button type="button" className="gl-text" onClick={() => { setConfirm(false); setFailed(false); }} disabled={busy}>{g.cancel}</button>
              </>
            ) : (
              <button type="button" className="btn alt btn-sm" onClick={() => { setConfirm(true); setMsg(null); }}>{g.disconnect}</button>
            )}
          </div>
          {confirm && <p className="muted hint">{g.disconnectHint}</p>}
          {failed && <p role="alert" className="err">{g.disconnectFailed}</p>}
        </>
      )}

      <p className="muted gbp-fine">{g.notAffiliated}</p>
    </div>
  );
}
