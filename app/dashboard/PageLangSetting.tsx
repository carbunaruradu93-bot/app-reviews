"use client";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n, type Lang } from "@/lib/i18n";
import { isAuthExpiredError } from "@/lib/auth";
import ErrorLine from "./ErrorLine";

const SAVED_MS = 2000;
type Choice = "" | Lang; // "" = automat (limba telefonului vizitatorului)

// Limba paginii /r/<slug> pentru clienți (coloana businesses.default_lang, migrarea 007).
// Se salvează la schimbare; clientul poate trece oricând între EN și RO pe pagină.
export default function PageLangSetting({ bizId, value, onSaved }: {
  bizId: string; value: Lang | null; onSaved: (v: Lang | null) => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<"" | "langSaveError" | "sessionExpired">("");
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function change(next: Choice) {
    const v = next || null;
    if (v === value || busy) return;
    setBusy(true); setErr(""); setSaved(false);
    try {
      const { data, error } = await supabaseBrowser().from("businesses").update({ default_lang: v }).eq("id", bizId).select("id");
      if (error) { console.error("page_lang_save", error.code, error.message); setErr(isAuthExpiredError(error) ? "sessionExpired" : "langSaveError"); return; }
      if (!data?.length) { setErr("sessionExpired"); return; }
      onSaved(v);
      setSaved(true); clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(false), SAVED_MS);
    } catch (e) {
      console.error("page_lang_save", e);
      setErr("langSaveError");
    } finally { setBusy(false); }
  }

  return (
    <div className="page-lang">
      <label htmlFor="page-lang">{t.pageLang}</label>
      <div className="page-lang-row">
        <select id="page-lang" className="pt-select" value={value ?? ""} disabled={busy}
          aria-describedby="page-lang-hint" onChange={(e) => change(e.target.value as Choice)}>
          <option value="">{t.pageLangAuto}</option>
          <option value="en">English</option>
          <option value="ro">Română</option>
        </select>
        <span className="gl-status" aria-live="polite">{saved && <span className="gl-flash">{t.glSavedFlash}</span>}</span>
      </div>
      <p id="page-lang-hint" className="muted hint">{t.pageLangHint}</p>
      {err === "sessionExpired" ? <ErrorLine k="sessionExpired" /> : err && <p role="alert" className="err">{t[err]}</p>}
    </div>
  );
}
