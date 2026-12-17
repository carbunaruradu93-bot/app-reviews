"use client";
import { useId, useState, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n";
import { ChevronIcon, InfoIcon, StarIcon } from "@/components/icons";
import { fmtPct, ratio, type RangeKey, type RangeStats, type Stats } from "./stats";

const tone = (stars: number) => (stars >= 4 ? "good" : stars === 3 ? "mid" : "bad");
const width = (r: number | null) => ({ width: `${Math.round((r ?? 0) * 100)}%` });
// Prag pentru „multe nemulțumiri private”: cel puțin 30% din note
const PRIVATE_SHARE = 0.3;

// Data afișată în tooltip; fus orar fix (ca serverul și browserul să coincidă)
const fmtDay = (d: string, locale: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { timeZone: "Europe/Bucharest", weekday: "short", day: "numeric", month: "short" });

export default function ImpactStats({ stats, hasGoogleLink }: { stats: Stats; hasGoogleLink: boolean }) {
  const { t } = useI18n();
  const uid = useId();
  // Mereu închis la prima randare (SSR + hidratare identice)
  const [open, setOpen] = useState(false);
  const full = stats.source === "rpc";
  const [range, setRange] = useState<RangeKey>(full ? "30" : "all");
  const all = stats.ranges.all;
  if (!all) return null;
  const cur: RangeStats = stats.ranges[range] ?? all;

  // Teaser: mereu din tot timpul, ca să fie corect și fără să știi perioada selectată
  const teaser = all.scans
    ? t.impactTeaser(all.scans, fmtPct(ratio(all.google, all.scans)))
    : all.ratings ? t.impactTeaserRatings(all.ratings) : t.impactNoActivity;

  const ranges: [RangeKey, string][] = [["7", t.range7], ["30", t.range30], ["all", t.rangeAll]];
  const ofScans = (n: number | null) => ratio(n, cur.scans);
  const googleOfRatings = ratio(cur.google, cur.ratings);

  return (
    <section className={`card impact${open ? " open" : ""}`} aria-labelledby={`${uid}-h`}>
      <h2 className="impact-h" id={`${uid}-h`}>
        <button type="button" className="impact-toggle" aria-expanded={open} aria-controls={`${uid}-body`}
          onClick={() => setOpen((o) => !o)}>
          <span className="impact-title">{t.impactTitle}</span>
          <span className={`impact-teaser${all.scans || all.ratings ? "" : " none"}`}>{teaser}</span>
          <ChevronIcon className="impact-chev" />
        </button>
      </h2>

      <div className="impact-body" id={`${uid}-body`} inert={!open}>
        <div className="impact-clip">
          <div className="impact-inner">
            <div className="impact-bar">
              <div className="tabs seg" role="group" aria-label={t.rangeLabel}>
                {ranges.map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={range === k} className={range === k ? "on" : ""}
                    disabled={!full && k !== "all"} onClick={() => setRange(k)}>{label}</button>
                ))}
              </div>
            </div>
            {!full && <p className="muted hint impact-note">{t.rangeNeedsMigration}</p>}

            <h3>{t.funnelTitle}</h3>
            {cur.scans === null && <p className="muted hint impact-note">{t.funnelNoTracking}</p>}
            <ol className="hbars">
              <Bar label={t.funnelScans} value={cur.scans} fill={cur.scans ? 1 : 0}
                rate={cur.scans ? `100% · ${t.funnelBaseline}` : "–"} />
              <Bar label={<>{t.funnelRatings} <RatingsNote /></>} value={cur.ratings} fill={ofScans(cur.ratings)}
                rate={cur.scans === null ? "" : t.funnelOfScans(fmtPct(ofScans(cur.ratings)))} />
              <Bar label={t.funnelGoogle} value={cur.google} fill={ofScans(cur.google)}
                rate={cur.scans === null ? "" : t.funnelOfScans(fmtPct(ofScans(cur.google)))}
                extra={googleOfRatings !== null ? t.funnelOfRatings(fmtPct(googleOfRatings)) : undefined} />
              <Bar label={t.funnelPrivate} value={cur.private} fill={ratio(cur.private, cur.ratings)} tone="private"
                rate={t.funnelPrivateHint}
                extra={cur.ratings ? t.funnelOfRatings(fmtPct(ratio(cur.private, cur.ratings))) : undefined} />
            </ol>
            <p className="muted hint">{t.funnelHint}</p>

            <div className="impact-grid">
              <div>
                <h3>{t.distTitle}</h3>
                <Distribution s={cur} />
              </div>
              <div>
                <h3>{t.trendTitle}</h3>
                <Trend stats={stats} />
              </div>
            </div>

            <p className="impact-insight" aria-live="polite">{insight(t, cur, hasGoogleLink)}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Bar({ label, value, fill, rate, extra, tone }: {
  label: ReactNode; value: number | null; fill: number | null; rate: string; extra?: string; tone?: string;
}) {
  return (
    <li className={`hbar${tone ? ` ${tone}` : ""}`}>
      <div className="hbar-top">
        <span className="hbar-label">{label}</span>
        <span className="hbar-value">{value ?? "–"}</span>
      </div>
      <div className="track" aria-hidden="true"><span style={width(fill)} /></div>
      {(rate || extra) && (
        <span className="hbar-rate">{rate}{rate && extra ? " · " : ""}{extra}</span>
      )}
    </li>
  );
}

// Notă accesibilă: butonul arată/ascunde explicația (și la hover pe desktop)
function RatingsNote() {
  const { t } = useI18n();
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <span className="note-wrap">
      <button type="button" className="note-btn" aria-label={t.ratingsNoteLabel} aria-expanded={show} aria-controls={id}
        onClick={() => setShow((s) => !s)} onBlur={() => setShow(false)}>
        <InfoIcon />
      </button>
      <span id={id} role="note" className={`note-pop${show ? " show" : ""}`}>{t.ratingsNote}</span>
    </span>
  );
}

function Distribution({ s }: { s: RangeStats }) {
  const { t } = useI18n();
  const total = s.dist.reduce((a, b) => a + b, 0);
  if (!total) return <p className="muted hint">{t.distEmpty}</p>;
  return (
    <ul className="dist">
      {[5, 4, 3, 2, 1].map((stars) => {
        const n = s.dist[stars - 1] ?? 0;
        const r = ratio(n, total);
        return (
          <li key={stars} className={tone(stars)} aria-label={t.distRow(stars, n, fmtPct(r))}>
            <span className="dist-star" aria-hidden="true">{stars}<StarIcon size={13} className="on" /></span>
            <span className="track" aria-hidden="true"><span style={width(r)} /></span>
            <span className="dist-num" aria-hidden="true">{n}<span className="muted">{fmtPct(r)}</span></span>
          </li>
        );
      })}
    </ul>
  );
}

function Trend({ stats }: { stats: Stats }) {
  const { t } = useI18n();
  const days = stats.daily;
  const hasScans = days.some((d) => d.scans !== null);
  const max = Math.max(0, ...days.map((d) => Math.max(d.scans ?? 0, d.ratings)));
  if (!days.length || !max) return <p className="muted hint">{t.trendEmpty}</p>;
  const h = (n: number) => ({ height: `${n ? Math.max(4, Math.round((n / max) * 100)) : 0}%` });
  return (
    <>
      <div className="trend">
        {days.map((d, i) => {
          const tip = t.trendTip(fmtDay(d.d, t.dateLocale), d.scans, d.ratings);
          const edge = i < 3 ? " left" : i > days.length - 4 ? " right" : "";
          return (
            <div key={d.d} className={`trend-col${edge}`} tabIndex={0} aria-label={tip}>
              {hasScans && <span className="tb scans" style={h(d.scans ?? 0)} />}
              <span className="tb ratings" style={h(d.ratings)} />
              <span className="trend-tip" aria-hidden="true">{tip}</span>
            </div>
          );
        })}
      </div>
      <div className="trend-legend" aria-hidden="true">
        {hasScans && <span><i className="scans" />{t.trendScans}</span>}
        <span><i className="ratings" />{t.trendRatings}</span>
      </div>
      {!hasScans && <p className="muted hint">{t.trendRatingsOnly}</p>}
    </>
  );
}

// O singură frază, pe reguli simple (fără AI)
function insight(t: ReturnType<typeof useI18n>["t"], s: RangeStats, hasGoogleLink: boolean) {
  const scans = s.scans ?? 0;
  if (!scans && !s.ratings) return t.insightNoScans;
  if (scans > 0 && !s.ratings) return t.insightNoRatings(scans);
  const privateShare = ratio(s.private, s.ratings) ?? 0;
  if (s.private > 0 && privateShare >= PRIVATE_SHARE) return t.insightPrivate(s.private);
  if (s.google) {
    const ofRatings = fmtPct(ratio(s.google, s.ratings));
    return scans ? t.insightGoogle(fmtPct(ratio(s.google, scans)), ofRatings) : t.insightGoogleNoScans(ofRatings);
  }
  if (!hasGoogleLink) return t.insightNoGoogleLink;
  return t.insightNoClicks(s.ratings);
}
