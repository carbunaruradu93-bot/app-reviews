"use client";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { ExternalIcon, GoogleG, StarIcon } from "@/components/icons";

// Pagina de notare (/r/<slug>), ca demonstrație pe site-ul public: aceleași clase, texte și stări ca în
// app/r/[slug]/RatingFlow.tsx, fără rețea. Regula „fără review gating” se vede direct: blocul Google e în afara
// stării și nu depinde de `rating` (identic pentru 1–5★). Nu e un link: afacerea din exemplu nu există.
export default function RatingDemo() {
  const { t } = useI18n();
  const s = t.site;
  const [rating, setRating] = useState(4);
  function onKey(e: React.KeyboardEvent<HTMLButtonElement>, n: number) {
    const to = e.key === "ArrowRight" || e.key === "ArrowUp" ? (n % 5) + 1
      : e.key === "ArrowLeft" || e.key === "ArrowDown" ? (n === 1 ? 5 : n - 1)
      : e.key === "Home" ? 1 : e.key === "End" ? 5 : 0;
    if (!to) return;
    e.preventDefault();
    setRating(to);
    e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=radio]")[to - 1]?.focus();
  }
  const group = rating >= 4 ? 2 : rating === 3 ? 1 : 0;
  const panels: [string, string][] = [[t.sorry, t.tellUs], [t.midTitle, t.midText], [t.thanks, t.gladYouLiked]];
  return (
    <div className="phone">
      <div className="phone-screen">
        <p className="phone-q">{t.howWasVisit(s.previewBiz)}</p>
        <p className="phone-sub muted">{t.tenSeconds}</p>
        <div className="stars picked" role="radiogroup" aria-label={t.ratingGroup}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={n === rating} aria-label={t.stars(n)}
              className={`star${n <= rating ? " on" : ""}`} style={{ "--i": n - 1 } as React.CSSProperties}
              tabIndex={n === rating ? 0 : -1} onClick={() => setRating(n)} onKeyDown={(e) => onKey(e, n)}>
              <span><StarIcon size={38} /></span>
            </button>
          ))}
        </div>
        <p className="star-label has" aria-live="polite">{t.ratingLabels[rating - 1]}</p>
        <GoogleBlock />
        {/* Toate cele trei răspunsuri ocupă aceeași celulă: telefonul nu își schimbă înălțimea când schimbi nota */}
        <div className="phone-panels">
          {panels.map(([h, p], i) => (
            <div key={i} className={i === group ? "on" : undefined} aria-hidden={i !== group || undefined}>
              <p className="phone-h">{h}</p>
              <p className="muted">{p}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Invitația și butonul Google, exact ca pe pagina clientului (aceleași clase și texte), dar inerte
export function GoogleBlock() {
  const { t } = useI18n();
  return (
    <div className="google-box">
      <p className="google-invite">{t.googleInvite}</p>
      <span className="btn btn-block google-cta">
        <span className="g-badge" aria-hidden="true"><GoogleG size={18} /></span>
        <span>{t.leaveGoogle}</span>
        <ExternalIcon />
      </span>
    </div>
  );
}
