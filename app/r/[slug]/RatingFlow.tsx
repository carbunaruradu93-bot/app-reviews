"use client";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";
import { AnimatedCheck, ExternalIcon, GoogleG, StarIcon } from "@/components/icons";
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
  const [err, setErr] = useState<null | "save" | "rate">(null); // doar mesajul localizat ajunge la client; codul merge în consolă
  const [sending, setSending] = useState(false);
  // Confirmarea de sub stele: „Se salvează…” cât timp ultima atingere e în curs, apoi salvat / actualizat
  const [note, setNote] = useState<{ r: number; kind: "saved" | "updated"; k: number } | null>(null);
  const [pendingFor, setPendingFor] = useState(0);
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
  // O singură înregistrare pe vizită: prima notă o creează, restul o actualizează (același p_id).
  // Cererile merg pe rând (coadă), deci o atingere rapidă 4★ → 5★ nu poate crea două rânduri
  // și nici nu poate ajunge pe server în ordine inversă. Id-ul stă în sessionStorage (per tab,
  // per link): un refresh continuă același rând; un tab nou / Incognito pornește o vizită nouă.
  // Serverul acceptă actualizarea doar 1 oră; după aceea creează alt rând și întoarce noul id.
  const fid = useRef<string | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const seq = useRef(0);           // numărul ultimei atingeri pe stele
  const savedOnce = useRef(false); // prima confirmare spune „salvată”, următoarele „actualizată”
  const msgSent = useRef(false);   // un mesaj a fost deja trimis în această vizită
  const fidKey = `feedback-id:${slug}`;
  useEffect(() => {
    try { fid.current = sessionStorage.getItem(fidKey); } catch {}
  }, [fidKey]);

  function save(r: number, message: string | null, ct: string | null, tap = 0) {
    const run = queue.current.then(async () => {
      const { data, error } = await supabaseBrowser().rpc("submit_feedback", {
        p_slug: slug, p_rating: r, p_message: message, p_contact: ct, p_id: fid.current,
      });
      const latest = tap > 0 && tap === seq.current;
      if (error) {
        console.error("submit_feedback", { code: error.code, message: error.message, details: error.details, hint: error.hint });
        // Limita de pe server (migrarea 006) are mesaj propriu; restul: eroarea generică de salvare
        setErr(/rate_limited/.test(error.message ?? "") ? "rate" : "save");
        if (latest) setPendingFor(0);
        throw error;
      }
      setErr(null);
      fid.current = data as string;
      try { sessionStorage.setItem(fidKey, data as string); } catch {}
      // Doar ultima atingere actualizează confirmarea: fără text vechi pentru o stea anterioară
      const kind = savedOnce.current ? "updated" : "saved"; // calculat acum, nu în updater (rulează mai târziu)
      savedOnce.current = true;
      if (latest) {
        setNote((n) => ({ r, kind, k: (n?.k ?? 0) + 1 }));
        setPendingFor(0);
      }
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
    // Pauza e pentru trimiteri noi; corectarea mesajului din aceeași vizită (același rând) nu e blocată
    const wait = msgSent.current ? 0 : COOLDOWN_MS - (Date.now() - last);
    if (wait > 0) { setCooldownLeft(Math.ceil(wait / 1000)); return; }
    setSending(true);
    try {
      await save(rating, msg.trim(), contact || null);
      try { localStorage.setItem(cooldownKey, String(Date.now())); } catch {}
      msgSent.current = true;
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
    if (sent) return; // după trimitere stelele sunt blocate până la „Modifică nota”
    setHover(0); // stelele și eticheta arată imediat nota aleasă (și pe touch)
    setRating(n);
    setPop((p) => ({ n, k: p.k + 1 }));
    const tap = ++seq.current;
    setPendingFor(n);
    // p_message / p_contact = null: serverul le păstrează pe cele deja trimise (coalesce)
    save(n, null, null, tap).catch(() => {});
  }

  const starsRef = useRef<HTMLDivElement>(null);
  // Tastatură (model ARIA radiogroup): un singur Tab în grup, săgețile mută și aleg nota
  function onStarKey(e: React.KeyboardEvent<HTMLButtonElement>, n: number) {
    let to = 0;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") to = n === 5 ? 1 : n + 1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") to = n === 1 ? 5 : n - 1;
    else if (e.key === "Home") to = 1;
    else if (e.key === "End") to = 5;
    else return;
    e.preventDefault();
    pick(to);
    starsRef.current?.querySelectorAll<HTMLButtonElement>("button[role=radio]")[to - 1]?.focus();
  }
  const focusStar = useRef(false);
  function changeRating() {
    focusStar.current = true;
    setSent(false);
    setNote(null);
  }
  // După „Modifică nota”: focus pe steaua aleasă (după ce stelele sunt din nou active)
  useEffect(() => {
    if (sent || !focusStar.current) return;
    focusStar.current = false;
    starsRef.current?.querySelector<HTMLButtonElement>("[aria-checked=true]")?.focus();
  }, [sent]);

  const shown = sent ? rating : hover || rating;
  const saving = !sent && pendingFor > 0 && pendingFor === rating;
  const noteText = sent ? "" : saving ? t.ratingSaving
    : note && note.r === rating ? (note.kind === "saved" ? t.ratingSaved : t.ratingUpdated(rating)) : "";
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

      <div ref={starsRef} className={`stars${rating ? " picked" : ""}${sent ? " locked" : ""}`} role="radiogroup"
        aria-label={t.ratingGroup} aria-disabled={sent || undefined} onPointerLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={n === rating} aria-label={t.stars(n)}
            className={`star${n <= shown ? " on" : ""}`} style={{ "--i": n - 1 } as React.CSSProperties}
            tabIndex={(rating ? n === rating : n === 1) ? 0 : -1}
            disabled={sent} onClick={() => pick(n)} onKeyDown={(e) => onStarKey(e, n)}
            // Previzualizarea la hover doar pentru mouse: pe touch, „mouseenter” se declanșează la atingere
            // fără „mouseleave”, iar stelele și eticheta ar rămâne blocate pe nota veche.
            onPointerEnter={(e) => { if (e.pointerType === "mouse" && !sent) setHover(n); }}>
            <span key={pop.n === n ? pop.k : 0} className={pop.n === n ? "pop" : undefined}>
              <StarIcon size={44} />
            </span>
          </button>
        ))}
      </div>
      <p className={`star-label${shown ? " has" : ""}`} aria-live="polite">
        {shown ? t.ratingLabels[shown - 1] : t.tapToRate}
      </p>
      <p className={`saved-note${noteText ? " on" : ""}${saving ? " busy" : ""}`} role="status" aria-live="polite">
        <span key={saving ? "s" : note?.k ?? 0} className={noteText && !saving ? "flash" : undefined}>{noteText}</span>
      </p>

      {/* Politica Google (fără filtrare de recenzii): aceeași invitație neutră și același buton plin,
          în același loc și cu aceeași formulare pentru orice notă (1–5★). Stă în afara panoului de mai jos,
          deci nu se mută și nu dispare când clientul schimbă nota. */}
      {rating > 0 && googleUrl && (
        <div className="google-box">
          <p className="google-invite">{t.googleInvite}</p>
          <a className="btn btn-block google-cta" href={googleUrl} target="_blank" rel="noopener" onClick={onGoogleClick}>
            <span className="g-badge" aria-hidden="true"><GoogleG size={18} /></span>
            <span>{t.leaveGoogle}</span>
            <ExternalIcon />
          </a>
        </div>
      )}

      {group === "high" && (
        <div key="high" className="panel reveal">
          <h2>{t.thanks}</h2>
          <p className="muted">{t.gladYouLiked}</p>
          {msgSent.current && <p className="muted hint">{t.msgKept}</p>}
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
          <button className="btn btn-block" disabled={!msg.trim() || sending} aria-busy={sending} onClick={submit}
            aria-describedby={msg.trim() ? undefined : "m-req"}>
            {sending ? t.sending : t.sendFeedback}
          </button>
          {/* De ce e dezactivat butonul: fără mesaj nu e nimic de trimis (nota e deja salvată) */}
          {!msg.trim() && <p id="m-req" className="muted hint send-hint">{t.msgRequired}</p>}
          {cooldownLeft > 0 && <p role="status" className="notice">{t.cooldown(cooldownLeft)}</p>}
        </div>
      )}

      {group === "sent" && (
        <div key="sent" className="panel reveal success" role="status">
          <AnimatedCheck />
          <h2>{t.sentTitle}</h2>
          <p className="muted">{t.sentText}</p>
          <button type="button" className="link-btn" onClick={changeRating}>{t.changeRating}</button>
        </div>
      )}

      {err && <p role="alert" className="err">{err === "rate" ? t.rateLimited : t.saveError}</p>}
    </div>
  );
}
