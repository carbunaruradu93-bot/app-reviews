"use client";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";
import BusinessLogo from "@/components/BusinessLogo";
import { CheckIcon, PencilIcon, PlusIcon, UploadIcon } from "@/components/icons";
import { isAuthExpiredError } from "@/lib/auth";
import { mbCeil } from "@/lib/text";

const BUCKET = "business-logos";
const MAX_BYTES = 2 * 1024 * 1024;
// Doar raster; SVG e respins (poate conține scripturi). Același set e impus și de bucket.
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const CLOSE_AFTER_MS = 900;
const EXPIRED = new Error("session_expired"); // 0 rânduri actualizate: sesiunea nu mai e validă

type Biz = { id: string; name: string; logo_url: string | null };
type Err = { key: "logoBadType" | "logoUploadFail" | "logoRemoveFail" | "sessionExpired" } | { key: "logoTooBig"; mb: string } | null;

// Verifică semnătura reală a fișierului, nu doar extensia/tipul declarat de browser
async function sniff(file: File): Promise<string | null> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

export default function LogoEditor({ biz, onChange }: { biz: Biz; onChange: (url: string | null) => void }) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState<Err>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"saved" | "removed" | null>(null);
  const [drag, setDrag] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Eliberează URL-ul temporar al previzualizării
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  function reset() {
    setFile(null); setPreview(null); setErr(null); setDone(null); setDrag(false);
    if (input.current) input.current.value = "";
  }
  function open() { reset(); dialog.current?.showModal(); }
  function close() { clearTimeout(closeTimer.current); dialog.current?.close(); }
  function finish(kind: "saved" | "removed") {
    setDone(kind);
    closeTimer.current = setTimeout(close, CLOSE_AFTER_MS);
  }

  async function choose(f: File | undefined) {
    setErr(null); setDone(null);
    if (!f) return;
    const real = await sniff(f);
    if (!real) { setFile(null); setPreview(null); return setErr({ key: "logoBadType" }); }
    if (f.size > MAX_BYTES) {
      setFile(null); setPreview(null);
      return setErr({ key: "logoTooBig", mb: mbCeil(f.size) });
    }
    setFile(new File([f], f.name, { type: real }));
    setPreview(URL.createObjectURL(f));
  }

  // Șterge din folderul afacerii tot ce nu e fișierul păstrat (fără fișiere orfane)
  async function cleanup(keep: string | null) {
    const sb = supabaseBrowser();
    const { data, error } = await sb.storage.from(BUCKET).list(biz.id);
    if (error) throw error;
    const stale = (data ?? []).map((o) => `${biz.id}/${o.name}`).filter((p) => p !== keep);
    if (stale.length) {
      const { error: e } = await sb.storage.from(BUCKET).remove(stale);
      if (e) throw e;
    }
  }

  // .select("id"): fără sesiune validă RLS nu dă eroare, doar nu modifică nimic (0 rânduri)
  async function updateLogoUrl(url: string | null) {
    const { data, error } = await supabaseBrowser().from("businesses").update({ logo_url: url }).eq("id", biz.id).select("id");
    if (error) throw error;
    if (!data?.length) throw EXPIRED;
  }

  async function save() {
    // „Salvat ✓” rămâne afișat ~1 s înainte de închidere: un clic atunci nu mai încarcă o dată
    if (!file || busy || done) return;
    setBusy(true); setErr(null);
    const sb = supabaseBrowser();
    const path = `${biz.id}/logo.${TYPES[file.type]}`;
    try {
      const up = await sb.storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type, cacheControl: "3600" });
      if (up.error) throw up.error;
      const url = `${sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
      await updateLogoUrl(url);
      onChange(url);
      // Logoul nou e deja salvat; o eroare la curățenie nu trebuie să blocheze utilizatorul
      await cleanup(path).catch((e) => console.warn("logo cleanup", e));
      finish("saved");
    } catch (e) {
      console.error("logo upload", e);
      setErr({ key: e === EXPIRED || isAuthExpiredError(e as never) ? "sessionExpired" : "logoUploadFail" });
    } finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true); setErr(null);
    try {
      await updateLogoUrl(null);
      onChange(null);
      await cleanup(null).catch((e) => console.warn("logo cleanup", e));
      reset();
      finish("removed");
    } catch (e) {
      console.error("logo remove", e);
      setErr({ key: e === EXPIRED || isAuthExpiredError(e as never) ? "sessionExpired" : "logoRemoveFail" });
    } finally { setBusy(false); }
  }

  const shown = preview ?? biz.logo_url;
  const errText = err && (err.key === "logoTooBig" ? t.logoTooBig(err.mb) : t[err.key]);
  const has = !!biz.logo_url;

  return (
    <>
      <button type="button" className={`logo-slot${has ? " has" : ""}`} onClick={open}
        aria-label={has ? t.editLogo : t.addLogo} title={has ? t.editLogo : t.addLogo}>
        <BusinessLogo name={biz.name} url={biz.logo_url} alt={t.logoAlt(biz.name)} maxWidth={160} maxHeight={48} badgeSize={44} />
        <span className="logo-slot-icon" aria-hidden="true">{has ? <PencilIcon /> : <PlusIcon />}</span>
      </button>

      <dialog ref={dialog} className="modal" aria-labelledby="logo-title"
        onClick={(e) => { if (e.target === dialog.current) close(); }}
        onClose={() => clearTimeout(closeTimer.current)}>
        <div className="modal-body">
          <div className="modal-head">
            <h2 id="logo-title">{t.logoTitle}</h2>
            <button type="button" className="icon-btn" onClick={close} aria-label={t.close}>×</button>
          </div>

          <div className={`checker${shown ? "" : " empty"}`} aria-label={t.logoPreview} role="img">
            {shown
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={shown} alt={t.logoAlt(biz.name)} decoding="async" />
              : <span className="muted">{t.logoEmpty}</span>}
          </div>

          <label className={`drop${drag ? " over" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files?.[0]); }}>
            <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only"
              aria-describedby="logo-hint" onChange={(e) => choose(e.target.files?.[0])} />
            <UploadIcon />
            <span>{file ? file.name : has ? t.logoReplace : t.logoDrop}</span>
          </label>
          <p id="logo-hint" className="muted hint">{t.logoHint}</p>
          {errText && <p role="alert" className="err">{errText}</p>}

          <div className="modal-foot">
            {has && (
              <button type="button" className="btn-text danger" onClick={remove} disabled={busy}>{t.logoRemove}</button>
            )}
            <span className="spacer" />
            <button type="button" className="btn alt btn-sm" onClick={close}>{t.cancel}</button>
            <button type="button" className={`btn btn-sm${done ? " is-done" : ""}`} onClick={save}
              disabled={busy || (!file && !done)} aria-disabled={!!done || undefined} aria-live="polite">
              {done ? <><CheckIcon /> {done === "saved" ? t.saved : t.logoRemoved}</> : t.logoSave}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
