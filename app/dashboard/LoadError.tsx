"use client";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";

// Panoul nu s-a putut încărca (eroare Supabase / rețea). Niciodată formularul „Creează prima afacere”
// și niciodată o listă goală în locul unei erori: proprietarul ar putea crea o a doua afacere.
export default function LoadError() {
  const { t } = useI18n();
  useDocTitle(t.docTitle.dashboard);
  const [busy, setBusy] = useState(false);
  return (
    <div className="card load-error" role="alert">
      <h1>{t.loadErrorTitle}</h1>
      <p className="muted">{t.loadErrorText}</p>
      <button type="button" className="btn" disabled={busy} aria-busy={busy}
        onClick={() => { setBusy(true); window.location.reload(); }}>
        {busy ? t.retrying : t.retry}
      </button>
    </div>
  );
}
