"use client";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";
import { ExternalIcon, PencilIcon } from "@/components/icons";
import { isAuthExpiredError } from "@/lib/auth";
import { isGoogleReviewUrl } from "@/lib/google-review-url";
import ErrorLine from "./ErrorLine";
import { useInlineConfirm } from "@/components/useInlineConfirm";

const SAVED_MS = 2500; // cât stă afișat „Salvat ✓” după salvare

type Check = "ok" | "generic" | "notGoogle";
type ErrKey = "" | "glErrHttps" | "glErrInvalid" | "glErrNotGoogle" | "glErrSave" | "sessionExpired";
type Parsed = { ok: true; url: string } | { ok: false; error: "https" | "invalid" | "notGoogle" };

// Validare strictă: gol (= ștergere) sau un URL https:// complet, pe o adresă Google
// (aceeași listă ca baza de date, migrarea 011: lib/google-review-url.ts). Se verifică și se salvează
// forma normalizată de browser (u.href): litere non-ASCII din numele locului devin %XX, ca în DB.
export function parseReviewUrl(raw: string): Parsed {
  const v = raw.trim();
  if (!v) return { ok: true, url: "" };
  if (/^http:\/\//i.test(v)) return { ok: false, error: "https" };
  if (!/^https:\/\//i.test(v)) return { ok: false, error: "invalid" };
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || !u.hostname.includes(".") || /\s/.test(v)) return { ok: false, error: "invalid" };
    if (u.username || u.password || !isGoogleReviewUrl(u.href)) return { ok: false, error: "notGoogle" };
    return { ok: true, url: u.href };
  } catch {
    return { ok: false, error: "invalid" };
  }
}

// Starea unui link deja salvat: „notGoogle” mai poate apărea doar la linkuri vechi, salvate înainte
// de migrarea 011; „generic” = pagina generală Google Maps (avertisment soft, linkul se poate salva)
export function checkReviewUrl(url: string): Check {
  let u: URL;
  try { u = new URL(url); } catch { return "notGoogle"; }
  if (!isGoogleReviewUrl(url)) return "notGoogle";
  const path = u.pathname.replace(/\/+$/, "");
  if ((path === "" || path === "/maps") && !u.search) return "generic";
  return "ok";
}

export default function GoogleLinkEditor({ bizId, saved, onSaved }: { bizId: string; saved: string | null; onSaved: (url: string | null) => void }) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(saved ?? "");
  const [error, setError] = useState<ErrKey>(""); // cheie: textul se traduce la randare (EN/RO)
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const editBtnRef = useRef<HTMLButtonElement>(null);
  const focusEdit = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const { box, onKeyDown } = useInlineConfirm<HTMLSpanElement>(confirmRemove, () => { if (!busy) setConfirmRemove(false); });

  const open = editing || !saved; // fără link salvat, formularul e mereu deschis

  // Focus doar când proprietarul a cerut editarea (nu la încărcarea paginii)
  useEffect(() => {
    if (open && editing) inputRef.current?.focus();
    if (!open && focusEdit.current) { focusEdit.current = false; editBtnRef.current?.focus(); }
  }, [open, editing]);

  function startEdit() { setValue(saved ?? ""); setError(""); setConfirmRemove(false); setEditing(true); }
  function cancel() {
    if (!saved) return;
    setValue(saved); setError(""); setConfirmRemove(false); focusEdit.current = true; setEditing(false);
  }

  async function persist(url: string | null) {
    setBusy(true);
    let fail: ErrKey = "";
    try {
      // .select("id"): fără sesiune validă RLS nu dă eroare, doar nu modifică nimic (0 rânduri)
      const { data, error: dbErr } = await supabaseBrowser().from("businesses")
        .update({ google_review_url: url }).eq("id", bizId).select("id");
      if (dbErr) {
        console.error("google_link_save", dbErr.code, dbErr.message);
        // 23514 = verificarea din baza de date (adresă non-Google)
        fail = isAuthExpiredError(dbErr) ? "sessionExpired" : dbErr.code === "23514" ? "glErrNotGoogle" : "glErrSave";
      }
      else if (!data?.length) fail = "sessionExpired";
    } catch (e) {
      console.error("google_link_save", e);
      fail = "glErrSave";
    } finally { setBusy(false); }
    if (fail) { setError(fail); return false; }
    setError(""); setConfirmRemove(false); setEditing(false); setValue(url ?? "");
    onSaved(url);
    return true;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const p = parseReviewUrl(value);
    if (!p.ok) { setError(p.error === "https" ? "glErrHttps" : p.error === "notGoogle" ? "glErrNotGoogle" : "glErrInvalid"); inputRef.current?.focus(); return; }
    if (p.url === (saved ?? "")) return;
    if (await persist(p.url || null)) {
      if (p.url) {
        focusEdit.current = true;
        setJustSaved(true); clearTimeout(timer.current);
        timer.current = setTimeout(() => setJustSaved(false), SAVED_MS);
      }
    }
  }

  async function remove() {
    if (busy) return;
    if (await persist(null)) setTimeout(() => inputRef.current?.focus(), 0);
  }

  const trimmed = value.trim();
  const parsed = parseReviewUrl(value);
  const preview: Check | null = open && trimmed && parsed.ok ? checkReviewUrl(parsed.url) : null;
  const status: Check | null = saved ? checkReviewUrl(saved) : null;
  const note = (c: Check | null) => (c === "generic" ? t.glNoteGeneric : c === "notGoogle" ? t.glNoteNotGoogle : "");

  return (
    <section className="gl" aria-labelledby="gl-title">
      <div className="gl-head">
        <h3 id="gl-title" className="gl-title">{open ? <label htmlFor="g">{t.googleLink}</label> : t.googleLink}</h3>
        <span className="gl-status" aria-live="polite">
          {justSaved && !open && status !== "ok" && <span className="gl-flash">{t.glSavedFlash}</span>}
          {saved && !open && (
            <span className={`gl-pill ${status === "ok" ? "ok" : "warn"}${justSaved ? " flash" : ""}`}>
              {status === "ok" ? (justSaved ? t.glSavedFlash : t.saved) : t.glCheck}
            </span>
          )}
        </span>
      </div>

      {!open && saved && (
        <>
          <div className="gl-view">
            <span className="gl-url" title={saved}>{saved}</span>
            <div className="gl-actions">
              <a className="btn alt btn-sm" href={saved} target="_blank" rel="noopener noreferrer" aria-label={t.glTestAria}>
                <ExternalIcon size={15} /> {t.glTest}
              </a>
              <button ref={editBtnRef} type="button" className="btn alt btn-sm" onClick={startEdit} aria-label={t.glEditAria}>
                <PencilIcon size={14} /> {t.glEdit}
              </button>
            </div>
          </div>
          {status !== "ok" && <p className="gl-note">{note(status)}</p>}
        </>
      )}

      {!saved && <p className="notice google-missing" role="note">{t.googleMissing}</p>}

      {open && (
        <form className="gl-form" onSubmit={submit} noValidate>
          <input
            id="g" ref={inputRef} type="url" inputMode="url" autoComplete="off" spellCheck={false}
            value={value} placeholder={t.googlePlaceholder}
            aria-invalid={error ? true : undefined} aria-describedby={error ? "gl-help gl-err" : "gl-help"}
            onChange={(e) => { setValue(e.target.value); if (error) setError(""); }}
            onKeyDown={(e) => { if (e.key === "Escape" && saved) { e.preventDefault(); cancel(); } }}
          />
          <p id="gl-help" className="gl-help">{t.glHelp}</p>
          {error === "sessionExpired" ? <ErrorLine k="sessionExpired" id="gl-err" /> : error && <p id="gl-err" role="alert" className="err gl-err">{t[error]}</p>}
          {!error && preview && preview !== "ok" && <p className="gl-note">{note(preview)}</p>}
          <div className="gl-row">
            <button type="submit" className="btn btn-sm" disabled={busy || trimmed === (saved ?? "")}>
              {busy ? t.glSaving : t.glSave}
            </button>
            {saved && <button type="button" className="btn alt btn-sm" onClick={cancel} disabled={busy}>{t.glCancel}</button>}
            {saved && (
              <span className="gl-remove" ref={box} onKeyDown={onKeyDown}>
                {confirmRemove ? (
                  <>
                    <button key="confirm" type="button" className="gl-text danger" onClick={remove} disabled={busy}>{t.glConfirmRemove}</button>
                    <button key="cancel" type="button" className="gl-text" data-cancel onClick={() => setConfirmRemove(false)} disabled={busy}>{t.glCancel}</button>
                  </>
                ) : (
                  <button key="ask" type="button" className="gl-text" data-ask onClick={() => setConfirmRemove(true)} disabled={busy}>{t.glRemove}</button>
                )}
              </span>
            )}
          </div>
        </form>
      )}
    </section>
  );
}
