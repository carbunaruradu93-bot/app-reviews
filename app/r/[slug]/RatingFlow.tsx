"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { APP_NAME } from "@/lib/site-config";
import { AnimatedCheck, ExternalIcon, GoogleG, StarIcon } from "@/components/icons";
import BusinessLogo from "@/components/BusinessLogo";
import { forgetTracked, trackOnce } from "@/lib/track";
import { cpLength, cpSlice } from "@/lib/text";
import { phoneInputDigits } from "@/lib/phone";
import { startsNewVisit, VISIT_IDLE_MS } from "@/lib/visit-state";
import { useTurnstile } from "./useTurnstile";

// Limite comune cu supabase/schema.sql și app/api/feedback
const MSG_MAX = 1000;
const PHONE_MIN = 9;   // E.164: număr național fără prefix, minim uzual
const PHONE_MAX = 15;  // E.164: maxim 15 cifre
const COUNTER_WARN = 100;
const COOLDOWN_MS = 45_000; // pauză între două trimiteri de feedback pe același link
const KEY_DEBOUNCE_MS = 500; // săgețile pe stele: interfața se schimbă imediat, salvarea după o pauză

// O cifră peste maxim rămâne în câmp, ca eroarea „9–15 cifre” să apară în loc să tăiem numărul în tăcere.
// Un „+” la început devine „00” (lib/phone.ts): prefixul internațional rămâne explicit, iar panoul
// nu trebuie să ghicească țara (un număr străin fără prefix nu primește un link WhatsApp inventat).
const digitsOnly = (v: string) => phoneInputDigits(v, PHONE_MAX + 1);
const phoneValid = (v: string) => v === "" || (v.length >= PHONE_MIN && v.length <= PHONE_MAX);

// Bara de sub textarea: teal până la 60% folosit, apoi trece lin spre chihlimbar și roșu
const meterColor = (used: number) => {
  const r = used / MSG_MAX;
  const hue = r < 0.6 ? 165 : Math.max(0, 165 - ((r - 0.6) / 0.4) * 165);
  return `hsl(${hue.toFixed(0)} 65% 40%)`;
};

// trackTicket: biletul de vizită semnat pe server (lib/track-ticket.ts) pentru /api/track
type Props = { slug: string; name: string; googleUrl: string | null; logoUrl: string | null; trackTicket?: string | null };
type ErrKey = "save" | "msg" | "rate" | "captcha";
type SaveOk = { id: string; visit: string | null };

// Vizita curentă în sessionStorage: rândul, biletul lui, rândul al cărui mesaj a fost trimis, ultima salvare reușită
const visitKeys = (slug: string) => ({ fid: `feedback-id:${slug}`, visit: `feedback-visit:${slug}`, msg: `feedback-msg:${slug}`, at: `feedback-at:${slug}` });
function forgetVisit(slug: string) {
  try { for (const k of Object.values(visitKeys(slug))) sessionStorage.removeItem(k); } catch {}
  forgetTracked(slug);
}

export default function RatingFlow({ slug, name, googleUrl, logoUrl, trackTicket = null }: Props) {
  const { t } = useI18n();
  // Cloudflare cere o verificare vizibilă: o aducem în ecran și spunem ce e de făcut
  const [challenge, setChallenge] = useState(false);
  const turnstile = useTurnstile({ onInteractive: setChallenge });
  // Așteptăm tokenul anti-bot (în loc de „Se salvează…”)
  const [verifying, setVerifying] = useState(false);
  // Unde arătăm eroarea: sub stele (o notă nesalvată) sau lângă „Trimite” (mesajul), ca să fie în ecran
  const [errAtForm, setErrAtForm] = useState(false);
  const [rating, setRating] = useState(0);
  const [msg, setMsg] = useState("");
  const [contact, setContact] = useState("");
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<null | ErrKey>(null); // doar mesajul localizat ajunge la client; codul merge în consolă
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
  const sentHeading = useRef<HTMLHeadingElement>(null);
  const focusSent = useRef(false);
  // „Încearcă din nou” după o eroare: reface ultima acțiune eșuată (nota sau mesajul)
  const retryRef = useRef<(() => void) | null>(null);
  const ratingRef = useRef(0);
  const cooldownKey = `feedback-sent:${slug}`;

  const onGoogleClick = () => trackOnce(slug, "google_click", trackTicket);
  // O singură înregistrare pe vizită: prima notă o creează, restul o actualizează (același id).
  // Cererile merg pe rând (coadă), deci o atingere rapidă 4★ → 5★ nu poate crea două rânduri
  // și nici nu poate ajunge pe server în ordine inversă. Id-ul stă în sessionStorage (per tab,
  // per link): un refresh continuă același rând; un tab nou / Incognito pornește o vizită nouă.
  // Serverul acceptă actualizarea doar 1 oră; după aceea creează alt rând și întoarce noul id.
  // `visit` = biletul semnat de server pentru acest rând (fără el, o vizită nouă cere verificarea anti-bot).
  const fid = useRef<string | null>(null);
  const visit = useRef<string | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const savedAt = useRef<string | null>(null); // ultima salvare reușită (și fără sessionStorage)
  const viewDue = useRef(false);   // vizită începută pe același ecran: se numără la prima stea, nu la resetarea ecranului
  const seq = useRef(0);           // numărul ultimei atingeri pe stele
  const savedOnce = useRef(false); // prima confirmare spune „salvată”, următoarele „actualizată”
  useEffect(() => {
    const k = visitKeys(slug);
    try {
      // Probabil alt client pe același dispozitiv: vizită nouă, numărată și ea (lib/visit-state.ts)
      if (startsNewVisit({ id: sessionStorage.getItem(k.fid), messageSentFor: sessionStorage.getItem(k.msg), savedAt: sessionStorage.getItem(k.at), now: Date.now() })) forgetVisit(slug);
      fid.current = sessionStorage.getItem(k.fid);
      visit.current = sessionStorage.getItem(k.visit);
      savedAt.current = sessionStorage.getItem(k.at);
    } catch {}
    // O vizualizare per vizită (sessionStorage), după montare: fără efecte în SSR
    trackOnce(slug, "view", trackTicket);
  }, [slug, trackTicket]);

  // Următorul client pe același ecran (tabletă la recepție): nota lui creează alt rând, cu altă verificare
  // anti-bot, și nimic din ce a scris cel dinainte nu rămâne pe ecran
  function newVisit() {
    forgetVisit(slug);
    fid.current = visit.current = savedAt.current = null;
    savedOnce.current = false;
    viewDue.current = true;
    ratingRef.current = 0;
    setRating(0); setMsg(""); setContact(""); setPhoneTouched(false);
    setNote(null); setErr(null); setCooldownLeft(0); setSent(false);
  }

  // POST /api/feedback. O vizită nouă (fără bilet) trimite un token Turnstile; dacă serverul îl
  // refuză (ex. biletul a expirat), cerem un token nou și reîncercăm o dată.
  async function post(r: number, message: string | null, ct: string | null): Promise<SaveOk> {
    const send = async (captcha: string | null) => {
      const res = await fetch("/api/feedback", {
        method: "POST",
        keepalive: true, // o notă salvată chiar când pagina se închide (body < 8 KB, același domeniu)
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, rating: r, message, contact: ct, id: fid.current, visit: visit.current, captcha }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; id?: string; visit?: string | null; error?: string };
      return { res, body };
    };
    // Fără token nu are rost să trimitem (serverul ar refuza): eroare imediată, cu „Încearcă din nou”
    const getToken = async () => {
      if (!turnstile.ready()) setVerifying(true);
      try { return await turnstile.token(); } finally { setVerifying(false); }
    };
    const noToken = () => Object.assign(new Error("captcha_unavailable"), { key: "captcha" });
    const needToken = turnstile.enabled && !(fid.current && visit.current);
    const first = needToken ? await getToken() : null;
    if (needToken && !first) throw noToken();
    let { res, body } = await send(first);
    if (res.status === 403 && body.error === "captcha" && turnstile.enabled) {
      // ex. biletul vizitei a expirat: un singur token nou și încă o încercare
      visit.current = null;
      const fresh = await getToken();
      if (!fresh) throw noToken();
      ({ res, body } = await send(fresh));
    }
    if (!res.ok || !body.ok || !body.id) throw Object.assign(new Error(body.error ?? `http_${res.status}`), { key: body.error });
    return { id: body.id, visit: body.visit ?? null };
  }

  function save(r: number, message: string | null, ct: string | null, tap = 0) {
    const run = queue.current.then(async () => {
      const latest = () => tap > 0 && tap === seq.current;
      let out: SaveOk;
      try {
        out = await post(r, message, ct);
      } catch (e) {
        const key = (e as { key?: string }).key;
        console.error("feedback save", key ?? e);
        // Limita de pe server și verificarea anti-bot au mesaje proprii; restul: eroarea generică
        // (alt text când pică trimiterea mesajului, ex. offline: nota poate fi deja salvată)
        setErr(key === "rate_limited" ? "rate" : key === "captcha" ? "captcha" : message ? "msg" : "save");
        if (latest()) setPendingFor(0);
        throw e;
      }
      setErr(null);
      if (out.id !== fid.current) visit.current = out.visit; // rând nou (prima notă sau vizită expirată): bilet nou
      fid.current = out.id;
      savedAt.current = String(Date.now());
      try {
        const k = visitKeys(slug);
        sessionStorage.setItem(k.fid, out.id);
        sessionStorage.setItem(k.at, savedAt.current);
        if (visit.current) sessionStorage.setItem(k.visit, visit.current); else sessionStorage.removeItem(k.visit);
      } catch {}
      // Doar ultima atingere actualizează confirmarea: fără text vechi pentru o stea anterioară
      const kind = savedOnce.current ? "updated" : "saved"; // calculat acum, nu în updater (rulează mai târziu)
      savedOnce.current = true;
      if (latest()) {
        setNote((n) => ({ r, kind, k: (n?.k ?? 0) + 1 }));
        setPendingFor(0);
      }
    });
    queue.current = run.catch(() => {});
    return run;
  }

  // La paste inserăm noi doar cifrele (textul lipit poate avea spații, „+”, paranteze).
  // Fără maxLength pe câmp: s-ar aplica înainte de curățare și ar tăia numerele formatate.
  function onPhonePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart ?? contact.length;
    const end = el.selectionEnd ?? contact.length;
    const next = digitsOnly(contact.slice(0, start) + e.clipboardData.getData("text") + contact.slice(end));
    setContact(next);
  }

  const phoneOk = phoneValid(contact);
  const showPhoneErr = (phoneTouched || contact.length > PHONE_MAX) && !phoneOk;
  // Puncte de cod, ca serverul (un emoji = 1); fără maxLength, care numără unități UTF-16
  const used = cpLength(msg);
  const left = MSG_MAX - used;

  // Lipire peste limită: inserăm doar cât încape (fără să tăiem un emoji în două),
  // păstrând textul deja scris; sub limită lipirea rămâne cea nativă (cu Undo).
  function onMsgPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget;
    const start = el.selectionStart ?? msg.length;
    const end = el.selectionEnd ?? msg.length;
    const before = msg.slice(0, start);
    const after = msg.slice(end);
    const clip = e.clipboardData.getData("text");
    const room = MSG_MAX - cpLength(before) - cpLength(after);
    if (cpLength(clip) <= room) return;
    e.preventDefault();
    const ins = cpSlice(clip, room);
    setMsg(cpSlice(before + ins + after, MSG_MAX));
    const caret = before.length + ins.length;
    requestAnimationFrame(() => { try { el.setSelectionRange(caret, caret); } catch {} });
  }
  // Tastare la limită: ignorată (ca maxLength); text mare venit altfel (drag & drop, completare): tăiat
  const onMsgChange = (v: string) =>
    setMsg((prev) => (cpLength(v) <= MSG_MAX ? v : cpLength(prev) >= MSG_MAX ? prev : cpSlice(v, MSG_MAX)));

  async function submit() {
    if (sending || sent || used > MSG_MAX) return;
    if (!phoneOk) { setPhoneTouched(true); document.getElementById("c")?.focus(); return; }
    // Honeypot: câmpul e invizibil pentru oameni; dacă e completat, e un bot.
    // Afișăm succesul ca de obicei, dar nu trimitem nimic.
    if (honeypot.current?.value) { focusSent.current = true; setSent(true); return; }
    let last = 0;
    try { last = Number(localStorage.getItem(cooldownKey)) || 0; } catch {}
    const wait = COOLDOWN_MS - (Date.now() - last);
    if (wait > 0) { setCooldownLeft(Math.ceil(wait / 1000)); return; }
    setSending(true);
    flushPending(); // o notă aleasă cu săgețile, încă nesalvată, pleacă înaintea mesajului
    try {
      await save(rating, msg.trim(), contact || null);
      try {
        localStorage.setItem(cooldownKey, String(Date.now()));
        if (fid.current) sessionStorage.setItem(visitKeys(slug).msg, fid.current); // la reîncărcare: vizită nouă
      } catch {}
      // Vizita s-a încheiat: nicio salvare următoare nu mai poate atinge rândul acestui client
      fid.current = visit.current = null;
      setCooldownLeft(0);
      focusSent.current = true;
      setSent(true);
    } catch {
      setErrAtForm(true);
      retryRef.current = () => submitRef.current();
    } finally { setSending(false); }
  }
  const submitRef = useRef(submit);
  useEffect(() => { submitRef.current = submit; });

  // Numărătoare inversă pentru mesajul de pauză
  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const id = setTimeout(() => setCooldownLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldownLeft]);

  // p_message / p_contact = null: serverul le păstrează pe cele deja trimise (coalesce)
  function commit(n: number, tap: number) {
    save(n, null, null, tap).catch(() => { setErrAtForm(false); retryRef.current = retryRating; });
  }
  function retryRating() {
    const n = ratingRef.current;
    if (!n) return;
    const tap = ++seq.current;
    setPendingFor(n);
    commit(n, tap);
  }

  // Săgețile pe stele: o salvare după KEY_DEBOUNCE_MS de la ultima apăsare (1★ → 5★ = o cerere, nu cinci)
  const pending = useRef<{ n: number; tap: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  function flushPending() {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    commit(p.n, p.tap);
  }
  // Nota nu se pierde: plecarea de pe pagină / ascunderea filei / demontarea trimit salvarea în așteptare
  const flushRef = useRef(flushPending);
  useEffect(() => { flushRef.current = flushPending; });
  useEffect(() => {
    const onHide = () => flushRef.current();
    const onVis = () => { if (document.visibilityState === "hidden") flushRef.current(); };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVis);
      flushRef.current();
    };
  }, []);

  function pick(n: number, { debounce = false } = {}) {
    if (sent) return; // după trimitere stelele sunt blocate până la „Feedback nou”
    // Ecran lăsat deschis: după o pauză lungă, probabil alt client
    if (startsNewVisit({ id: fid.current, messageSentFor: null, savedAt: savedAt.current, now: Date.now(), draft: !!msg.trim() || !!contact })) newVisit();
    if (viewDue.current) { viewDue.current = false; trackOnce(slug, "view", trackTicket); }
    setHover(0); // stelele și eticheta arată imediat nota aleasă (și pe touch)
    setRating(n);
    ratingRef.current = n;
    setPop((p) => ({ n, k: p.k + 1 }));
    const tap = ++seq.current;
    setPendingFor(n);
    // O atingere nouă înlocuiește salvarea amânată (aceeași vizită, doar ultima notă contează)
    if (pending.current) { clearTimeout(pending.current.timer); pending.current = null; }
    if (debounce) {
      pending.current = { n, tap, timer: setTimeout(() => flushRef.current(), KEY_DEBOUNCE_MS) };
      return;
    }
    commit(n, tap);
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
    pick(to, { debounce: true });
    starsRef.current?.querySelectorAll<HTMLButtonElement>("button[role=radio]")[to - 1]?.focus();
  }
  const focusStar = useRef(false);
  function newFeedback() {
    focusStar.current = true;
    newVisit();
  }
  // Ecranul de mulțumire uitat deschis revine singur la stele
  const newVisitRef = useRef(newVisit);
  useEffect(() => { newVisitRef.current = newVisit; });
  useEffect(() => {
    if (!sent) return;
    const id = setTimeout(() => newVisitRef.current(), VISIT_IDLE_MS);
    return () => clearTimeout(id);
  }, [sent]);
  // După trimitere: focus pe titlul de mulțumire (butonul „Trimite” dispare, focusul nu cade pe <body>)
  useEffect(() => {
    if (!sent || !focusSent.current) return;
    focusSent.current = false;
    sentHeading.current?.focus();
  }, [sent]);
  // Verificare vizibilă cerută de Cloudflare: o aducem în ecran (poate fi deasupra formularului)
  useEffect(() => {
    if (challenge) turnstile.box.current?.scrollIntoView({ block: "center" });
  }, [challenge, turnstile.box]);

  function retry() {
    const run = retryRef.current ?? retryRating;
    retryRef.current = null;
    setErr(null);
    run();
  }

  // După „Feedback nou”: focus pe stele (după ce sunt din nou active)
  useEffect(() => {
    if (sent || !focusStar.current) return;
    focusStar.current = false;
    starsRef.current?.querySelector<HTMLButtonElement>("[tabindex='0']")?.focus();
  }, [sent]);

  const shown = sent ? rating : hover || rating;
  const saving = !sent && pendingFor > 0 && pendingFor === rating;
  const noteText = sent ? "" : verifying ? t.verifying : saving ? t.ratingSaving
    : note && note.r === rating ? (note.kind === "saved" ? t.ratingSaved : t.ratingUpdated(rating)) : "";
  // 4–5★: mulțumire; 3★: întrebare neutră; 1–2★: scuze; după trimitere: confirmare
  const group = rating === 0 ? "none" : rating >= 4 ? "high" : sent ? "sent" : rating === 3 ? "mid" : "low";

  const errLine = (
    <p role="alert" className="err">
      {err === "rate" ? t.rateLimited : err === "captcha" ? t.captchaError : err === "msg" ? t.msgSendError : t.saveError}
      {/* Limita de ritm cere doar răbdare; la celelalte erori vizitatorul poate reîncerca imediat */}
      {err !== "rate" && <>{" "}<button type="button" className="link-btn retry-btn" onClick={retry}>{t.retryNow}</button></>}
    </p>
  );

  return (
    <>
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
      {err && !errAtForm && errLine}
      {/* Cloudflare Turnstile (anti-bot): invizibil, apare doar dacă e nevoie de o confirmare */}
      {turnstile.enabled && <div ref={turnstile.box} className="turnstile" />}
      {challenge && <p className="muted hint verify-hint" role="status">{t.verifyHint}</p>}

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
        </div>
      )}

      {(group === "low" || group === "mid") && (
        <div key="form" className="panel reveal">
          <h2>{group === "mid" ? t.midTitle : t.sorry}</h2>
          <p className="muted">{group === "mid" ? t.midText : t.tellUs}</p>
          <label htmlFor="m">{group === "mid" ? t.yourMessage : t.whatBetter}</label>
          <div className="textarea-wrap">
            <textarea id="m" rows={4} aria-describedby="m-count" value={msg}
              onChange={(e) => onMsgChange(e.target.value)} onPaste={onMsgPaste} />
            <span className="meter" aria-hidden="true">
              <span style={{ width: `${(used / MSG_MAX) * 100}%`, background: meterColor(used) }} />
            </span>
          </div>
          {/* Anunțat doar aproape de limită: altfel cititorul de ecran ar citi numărul la fiecare tastă */}
          <p id="m-count" className={`counter${left < COUNTER_WARN ? " low" : ""}`} aria-live={left < COUNTER_WARN ? "polite" : "off"}>
            {t.charsLeft(left)}
          </p>
          <label htmlFor="c">{t.phoneOptional}</label>
          <input id="c" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="tel"
            value={contact}
            aria-invalid={showPhoneErr} aria-describedby={showPhoneErr ? "c-hint c-err" : "c-hint"}
            onChange={(e) => setContact(digitsOnly(e.target.value))}
            onPaste={onPhonePaste}
            onBlur={() => setPhoneTouched(true)} />
          <p id="c-hint" className="muted hint">{t.phoneHint(name)}</p>
          {showPhoneErr && <p id="c-err" role="alert" className="err field-err">{t.phoneInvalid}</p>}
          {/* Honeypot anti-spam: ascuns vizual și pentru cititoarele de ecran, sărit de Tab */}
          <div className="hp" aria-hidden="true">
            <label htmlFor="website">{t.honeypot}</label>
            <input id="website" name="website" ref={honeypot} type="text" tabIndex={-1} autoComplete="off" defaultValue="" />
          </div>
          {/* Informarea de la colectare (art. 13 GDPR), chiar lângă „Trimite”: cine primește datele și unde e politica.
              Filă nouă, ca textul completat să nu se piardă. */}
          <p id="c-privacy" className="muted hint privacy-note">
            {t.privacyNote(name, APP_NAME)}{" "}
            <Link href="/privacy" prefetch={false} target="_blank" rel="noopener noreferrer">{t.privacyLink}</Link>
          </p>
          <button className="btn btn-block" disabled={!msg.trim() || sending} aria-busy={sending} onClick={submit}
            aria-describedby={msg.trim() ? "c-privacy" : "m-req c-privacy"}>
            {verifying && sending ? t.verifying : sending ? t.sending : t.sendFeedback}
          </button>
          {/* De ce e dezactivat butonul: fără mesaj nu e nimic de trimis (nota e deja salvată) */}
          {!msg.trim() && <p id="m-req" className="muted hint send-hint">{t.msgRequired}</p>}
          {cooldownLeft > 0 && <p role="status" className="notice">{t.cooldown(cooldownLeft)}</p>}
        </div>
      )}

      {group === "sent" && (
        <div key="sent" className="panel reveal success" role="status">
          <AnimatedCheck />
          <h2 ref={sentHeading} tabIndex={-1}>{t.sentTitle}</h2>
          <p className="muted">{t.sentText}</p>
          <button type="button" className="btn alt" onClick={newFeedback}>{t.newFeedback}</button>
        </div>
      )}

      {err && errAtForm && errLine}
    </div>
    {/* Discret, sub card: politica de confidențialitate (filă nouă, ca nota să nu se piardă) */}
    <p className="r-foot">
      <Link href="/privacy" prefetch={false} target="_blank" rel="noopener noreferrer">{t.privacyLink}</Link>
    </p>
    </>
  );
}
