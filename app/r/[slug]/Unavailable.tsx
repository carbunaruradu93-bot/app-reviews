"use client";
import { useState } from "react";
import { useI18n } from "@/lib/i18n";

// Baza de date nu a răspuns (eroare, timeout, proiect oprit): NU „Pagina nu există”, pentru că un cod
// QR printat e corect și va merge din nou. Mesaj tradus + „Încearcă din nou”.
export default function Unavailable() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  return (
    <div className="card review-card load-error" role="alert">
      <h1>{t.unavailableTitle}</h1>
      <p className="muted">{t.unavailableText}</p>
      <button type="button" className="btn" disabled={busy} aria-busy={busy}
        onClick={() => { setBusy(true); window.location.reload(); }}>
        {busy ? t.retrying : t.retry}
      </button>
    </div>
  );
}
