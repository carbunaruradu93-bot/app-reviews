"use client";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";
import { AnimatedCheck, CheckIcon, ExternalIcon, StarIcon } from "@/components/icons";
import BusinessLogo from "@/components/BusinessLogo";
import { trackOnce } from "@/lib/track";

// Limite comune cu supabase/schema.sql
const MSG_MAX = 1000;
const PHONE_MIN = 9;   // E.164: număr național fără prefix, minim uzual
const PHONE_MAX = 15;  // E.164: maxim 15 cifre
const COUNTER_WARN = 100;
const COOLDOWN_MS = 45_000; // pauză între două trimiteri de feedback pe același link

const digitsOnly = (v: string) => v.replace(/\D/g, "").slice(0, PHONE_MAX);
const phoneValid = (v: string) => v === "" || (v.length >= PHONE_MIN && v.length <= PHONE_MAX);

// Bara de sub textarea: teal până la 60% folosit, apoi trece lin spre chihlimbar și roșu
const meterColor = (used: number) => {
  const r = used / MSG_MAX;
  const hue = r < 0.6 ? 165 : Math.max(0, 165 - ((r - 0.6) / 0.4) * 165);
  return `hsl(${hue.toFixed(0)} 65% 40%)`;
};

type Props = { slug: string; name: string; googleUrl: string | null; logoUrl: string | null };

export default function RatingFlow({ slug, name, googleUrl, logoUrl }: Props) {
  const { t } = useI18n();
  const [rating, setRating] = useState(0);
  const [msg, setMsg] = useState("");
  const [contact, setContact] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState(false); // doar mesajul localizat ajunge la client; codul merge în consolă
  const [sending, setSending] = useState(false);
  const [savedFor, setSavedFor] = useState(0); // nota confirmată de server („Notă salvată ✓”)
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [hover, setHover] = useState(0);
  // Cheia repornește animația „pop” chiar și la click repetat pe aceeași stea
  const [pop, setPop] = useState({ n: 0, k: 0 });
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const honeypot = useRef<HTMLInputElement>(null);
  const cooldownKey = `feedback-sent:${slug}`;

  // O scanare/vizualizare per tab (sessionStorage), după montare: fără efecte în SSR
  useEffect(() => { trackOnce(slug, "view"); }, [slug]);
  const onGoogleClick = () => trackOnce(slug, "google_click");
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
        setErr(true);
        throw error;
      }
      setErr(false);
      fid.current = data as string;
      setSavedFor(r);
    });
    queue.current = run.catch(() => {});
    return run;
  }

  // maxLength s-ar aplica textului lipit ÎNAINTE de curățare ("+40 (721) 555-123"
  // ar fi tăiat la 15 caractere), așa că la paste inserăm noi doar cifrele.
  function onPhonePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? contact.length;
    const end = el.selectionEnd ?? contact.length;
    const next = digitsOnly(contact.slice(0, start) + e.clipboardData.getData("text") + contact.slice(end));
    setContact(next);
  }

  const phoneOk = phoneValid(contact);
  const showPhoneErr = phoneTouched && !phoneOk;
  const left = MSG_MAX - msg.length;

  async function submit() {
    if (sending) return;
    if (!phoneOk) { setPhoneTouched(true); document.getElementById("c")?.focus(); return; }
    // Honeypot: câmpul e invizibil pentru oameni; dacă e completat, e un bot.
    // Afișăm succesul ca de obicei, dar nu trimitem nimic.
    if (honeypot.current?.value) { setSent(true); return; }
    let last = 0;
    try { last = Number(localStorage.getItem(cooldownKey)) || 0; } catch {}
    const wait = COOLDOWN_MS - (Date.now() - last);
    if (wait > 0) { setCooldownLeft(Math.ceil(wait / 1000)); return; }
    setSending(true);
    try {
      await save(rating, msg.trim(), contact || null);
      try { localStorage.setItem(cooldownKey, String(Date.now())); } catch {}
      setCooldownLeft(0);
      setSent(true);
    } catch {} finally { setSending(false); }
  }

  // Numărătoare inversă pentru mesajul de pauză
  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const id = setTimeout(() => setCooldownLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldownLeft]);

  function pick(n: number) {
    setRating(n);
    setPop((p) => ({ n, k: p.k + 1 }));
    setSent(false);
    save(n, null, null).catch(() => {});
  }

  const shown = hover || rating;
  // 4–5★: mulțumire; 3★: întrebare neutră; 1–2★: scuze; după trimitere: confirmare
  const group = rating === 0 ? "none" : rating >= 4 ? "high" : sent ? "sent" : rating === 3 ? "mid" : "low";

  return (
    <div className="card review-card">
      {/* Rămâne vizibil în toate stările: formular, mulțumire, recenzie Google */}
      <div className="review-logo">
        <BusinessLogo name={name} url={logoUrl} alt={t.logoAlt(name)} maxWidth={220} maxHeight={72} badgeSize={64} />
      </div>
      <h1>{t.howWasVisit(name)}</h1>
      <p className="muted">{t.tenSeconds}</p>

      <div className={`stars${rating ? " picked" : ""}`} role="radiogroup" aria-label={t.ratingGroup}
        onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={n === rating} aria-label={t.stars(n)}
            className={`star${n <= shown ? " on" : ""}`} style={{ "--i": n - 1 } as React.CSSProperties}
            onMouseEnter={() => setHover(n)} onClick={() => pick(n)}>
            <span key={pop.n === n ? pop.k : 0} className={pop.n === n ? "pop" : undefined}>
              <StarIcon size={44} />
            </span>
          </button>
        ))}
      </div>
      <p className={`star-label${shown ? " has" : ""}`} aria-live="polite">
        {shown ? t.ratingLabels[shown - 1] : t.tapToRate}
      </p>
      <p className={`saved-note${rating && savedFor === rating ? " on" : ""}`} role="status">
        {rating > 0 && savedFor === rating && <><CheckIcon size={14} /> {t.ratingSaved}</>}
      </p>

      {/* Politica Google: același buton, același loc, aceeași formulare pentru orice notă (1–5★).
          Stă în afara panoului de mai jos, deci nu se mută și nu dispare când clientul schimbă nota. */}
      {rating > 0 && googleUrl && (
        <a className="btn alt btn-block google-cta" href={googleUrl} target="_blank" rel="noopener" onClick={onGoogleClick}>
          {t.leaveGoogle} <ExternalIcon />
        </a>
      )}

      {group === "high" && (
        <div key="high" className="panel reveal">
          <h2>{t.thanks}</h2>
          <p className="muted">{t.gladYouLiked(!!googleUrl)}</p>
        </div>
      )}

      {(group === "low" || group === "mid") && (
        <div key="form" className="panel reveal">
          <h2>{group === "mid" ? t.midTitle : t.sorry}</h2>
          <p className="muted">{group === "mid" ? t.midText : t.tellUs}</p>
          <label htmlFor="m">{group === "mid" ? t.yourMessage : t.whatBetter}</label>
          <div className="textarea-wrap">
            <textarea id="m" rows={4} maxLength={MSG_MAX} aria-describedby="m-count" value={msg}
              onChange={(e) => setMsg(e.target.value.slice(0, MSG_MAX))} />
            <span className="meter" aria-hidden="true">
              <span style={{ width: `${(msg.length / MSG_MAX) * 100}%`, background: meterColor(msg.length) }} />
            </span>
          </div>
          <p id="m-count" className={`counter${left < COUNTER_WARN ? " low" : ""}`} aria-live="polite">
            {t.charsLeft(left)}
          </p>
          <label htmlFor="c">{t.phoneOptional}</label>
          <input id="c" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="tel"
            maxLength={PHONE_MAX} value={contact}
            aria-invalid={showPhoneErr} aria-describedby={showPhoneErr ? "c-hint c-err" : "c-hint"}
            onChange={(e) => setContact(digitsOnly(e.target.value))}
            onPaste={onPhonePaste}
            onBlur={() => setPhoneTouched(true)} />
          <p id="c-hint" className="muted hint">{t.phoneHint}</p>
          {showPhoneErr && <p id="c-err" role="alert" className="err field-err">{t.phoneInvalid}</p>}
          {/* Honeypot anti-spam: ascuns vizual și pentru cititoarele de ecran, sărit de Tab */}
          <div className="hp" aria-hidden="true">
            <label htmlFor="website">{t.honeypot}</label>
            <input id="website" name="website" ref={honeypot} type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
          </div>
          <button className="btn btn-block" disabled={!msg.trim() || sending} aria-busy={sending} onClick={submit}>
            {sending ? t.sending : t.sendFeedback}
          </button>
          {cooldownLeft > 0 && <p role="status" className="notice">{t.cooldown(cooldownLeft)}</p>}
        </div>
      )}

      {group === "sent" && (
        <div key="sent" className="panel reveal success" role="status">
          <AnimatedCheck />
          <h2>{t.sentTitle}</h2>
          <p className="muted">{t.sentText}</p>
        </div>
      )}

      {err && <p role="alert" className="err">{t.saveError}</p>}
    </div>
  );
}
