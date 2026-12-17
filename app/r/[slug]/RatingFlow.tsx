"use client";
import { useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";

// Doar cifre (și la paste); limita de 15 cifre se aplică după curățare
const digitsOnly = (v: string) => v.replace(/\D/g, "").slice(0, 15);

type Props = { slug: string; name: string; googleUrl: string | null };

export default function RatingFlow({ slug, name, googleUrl }: Props) {
  const { t } = useI18n();
  const [rating, setRating] = useState(0);
  const [msg, setMsg] = useState("");
  const [contact, setContact] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  // O singură înregistrare pe vizită: prima notă o creează, restul o actualizează
  const fid = useRef<string | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  function save(r: number, message: string | null, ct: string | null) {
    const run = queue.current.then(async () => {
      const { data, error } = await supabaseBrowser().rpc("submit_feedback", {
        p_slug: slug, p_rating: r, p_message: message, p_contact: ct, p_id: fid.current,
      });
      if (error) {
        console.error("submit_feedback", { code: error.code, message: error.message, details: error.details, hint: error.hint });
        setErr(error.message || error.code || "unknown");
        throw error;
      }
      setErr("");
      fid.current = data as string;
    });
    queue.current = run.catch(() => {});
    return run;
  }

  function pick(n: number) {
    setRating(n);
    setSent(false);
    save(n, null, null).catch(() => {});
  }

  // Aceeași vizibilitate pentru toate notele, conform politicii Google
  const google = googleUrl && (
    <a className="btn" href={googleUrl} target="_blank" rel="noopener">
      {t.leaveGoogle}
    </a>
  );

  return (
    <div>
      <h1>{t.howWasVisit(name)}</h1>
      <p className="muted">{t.tenSeconds}</p>
      <div className="stars" role="radiogroup" aria-label={t.ratingGroup}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} role="radio" aria-checked={n === rating} aria-label={t.stars(n)}
            className={n <= rating ? "on" : ""} onClick={() => pick(n)}>★</button>
        ))}
      </div>

      {rating >= 4 && (
        <div className="card">
          <h2>{t.thanks}</h2>
          <p>{t.gladYouLiked}</p>
          <div className="row">{google}</div>
        </div>
      )}

      {rating > 0 && rating <= 3 && (
        <div className="card">
          <h2>{t.sorry}</h2>
          <p>{t.tellUs}</p>
          <label htmlFor="m">{t.whatBetter}</label>
          <textarea id="m" rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} />
          <label htmlFor="c">{t.phoneOptional}</label>
          <input id="c" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="tel"
            value={contact} onChange={(e) => setContact(digitsOnly(e.target.value))} />
          <div className="row">
            <button className="btn" disabled={sent || !msg.trim()}
              onClick={async () => {
                try { await save(rating, msg.trim(), contact || null); setSent(true); } catch {}
              }}>
              {t.sendFeedback}
            </button>
            {googleUrl && (
              <a className="btn alt" href={googleUrl} target="_blank" rel="noopener">
                {t.leaveGoogle}
              </a>
            )}
          </div>
          {sent && <p role="status">{t.feedbackSent}</p>}
        </div>
      )}

      {err && <p role="alert" className="err">{t.saveError} ({err})</p>}
    </div>
  );
}
