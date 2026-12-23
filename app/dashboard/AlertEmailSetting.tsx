"use client";
import { useEffect, useRef, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";
import { isAuthExpiredError } from "@/lib/auth";
import ErrorLine from "./ErrorLine";

const SAVED_MS = 2000;

// Alertele pe email pentru mesajele de 1–3★ (coloana businesses.email_alerts, migrarea 021). Tot de aici se pornesc
// din nou după linkul „Oprește alertele” din email (/alerts/unsubscribe duce la #alert-emails).
export default function AlertEmailSetting({ bizId, value, onSaved }: { bizId: string; value: boolean; onSaved: (v: boolean) => void }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<"" | "alertSaveError" | "sessionExpired">("");
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function change(v: boolean) {
    if (busy) return;
    setBusy(true); setErr(""); setSaved(false);
    try {
      // .select("id"): fără sesiune validă RLS nu dă eroare, doar nu modifică nimic (0 rânduri)
      const { data, error } = await supabaseBrowser().from("businesses").update({ email_alerts: v }).eq("id", bizId).select("id");
      if (error) { console.error("alert_emails_save", error.code, error.message); setErr(isAuthExpiredError(error) ? "sessionExpired" : "alertSaveError"); return; }
      if (!data?.length) { setErr("sessionExpired"); return; }
      onSaved(v);
      setSaved(true); clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaved(false), SAVED_MS);
    } catch (e) {
      console.error("alert_emails_save", e);
      setErr("alertSaveError");
    } finally { setBusy(false); }
  }

  return (
    <div className="page-lang" id="alert-emails">
      <div className="page-lang-row">
        {/* aria-disabled, nu disabled: în timpul salvării focusul rămâne pe comutator */}
        <label className="switch-row">
          <input type="checkbox" role="switch" checked={value} aria-disabled={busy || undefined} aria-describedby="alert-emails-hint"
            onChange={(e) => change(e.target.checked)} />
          <span>{t.alertEmails}</span>
        </label>
        <span className="gl-status" aria-live="polite">{saved && <span className="gl-flash">{t.glSavedFlash}</span>}</span>
      </div>
      <p id="alert-emails-hint" className="muted hint">{value ? t.alertEmailsOn : t.alertEmailsOff}</p>
      {err === "sessionExpired" ? <ErrorLine k="sessionExpired" /> : err && <p role="alert" className="err">{t[err]}</p>}
    </div>
  );
}
