"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";

// O excepție într-o pagină (server sau client): mesaj tradus + Reîncearcă, în locul ecranului
// generic „Application error” al Next.js. Detaliile rămân în consolă / logurile Vercel (digest).
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  useDocTitle(t.docTitle.error);
  const [busy, setBusy] = useState(false);
  useEffect(() => { console.error("page error", error.digest ?? error.message); }, [error]);
  return (
    <div className="card load-error" role="alert">
      <h1>{t.errorTitle}</h1>
      <p className="muted">{t.errorText}</p>
      <div className="error-actions">
        <button type="button" className="btn" disabled={busy} aria-busy={busy}
          onClick={() => { setBusy(true); reset(); window.location.reload(); }}>
          {busy ? t.retrying : t.retry}
        </button>
        <Link className="btn alt" href="/">{t.notFoundHome}</Link>
      </div>
    </div>
  );
}
