"use client";
import "./globals.css";
import { useEffect, useState } from "react";
import { I18nProvider, useI18n } from "@/lib/i18n";
import { fontVars } from "./fonts";

// Eroare chiar în layout-ul principal: înlocuiește tot documentul, deci are propriile <html>/<body>
// și propriul I18nProvider (EN la prima randare, apoi limba salvată de vizitator).
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { console.error("global error", error.digest ?? error.message); }, [error]);
  return (
    <html lang="en" className={fontVars}>
      <body>
        <I18nProvider>
          <main><Fallback /></main>
        </I18nProvider>
      </body>
    </html>
  );
}

function Fallback() {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  return (
    <div className="card load-error" role="alert">
      <h1>{t.errorTitle}</h1>
      <p className="muted">{t.errorText}</p>
      <button type="button" className="btn" disabled={busy} aria-busy={busy}
        onClick={() => { setBusy(true); window.location.reload(); }}>
        {busy ? t.retrying : t.retry}
      </button>
    </div>
  );
}
