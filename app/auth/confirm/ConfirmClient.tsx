"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import AuthShell from "@/components/AuthShell";
import type { OtpType } from "@/lib/recovery";

// Un singur buton care trimite formularul (POST /auth/verify); fără JavaScript merge la fel.
// Link fără token_hash sau cu un tip necunoscut: același ecran ca un link expirat.
export default function ConfirmClient({ tokenHash, type, next, signedInAs }: {
  tokenHash: string | null; type: OtpType | null; next: string; signedInAs: string | null;
}) {
  const { t } = useI18n();
  const a = t.auth;
  useDocTitle(t.docTitle.confirm);
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus(); }, []);
  // Înapoi din pagina următoare (bfcache): butonul redevine activ
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  if (!tokenHash || !type) {
    return (
      <AuthShell>
        <div className="auth-done">
          <h1 ref={headingRef} tabIndex={-1}>{a.resetInvalidTitle}</h1>
          <p className="muted">{a.errors.linkExpired}</p>
          <Link className="btn btn-block" href="/login?mode=forgot">{a.resetRequestNew}</Link>
          <Link className="link-btn" href="/login">{a.backToSignin}</Link>
        </div>
      </AuthShell>
    );
  }
  const recovery = type === "recovery";
  return (
    <AuthShell>
      <div className="auth-done">
        <h1 ref={headingRef} tabIndex={-1}>{recovery ? a.confirmTitleRecovery : a.confirmTitleEmail}</h1>
        <p className="muted">{a.confirmText}</p>
        {signedInAs && <p className="notice">{a.confirmSignedIn(signedInAs)}</p>}
        <form method="post" action="/auth/verify" className="auth-form" onSubmit={(e) => {
          if (busy) e.preventDefault(); else setBusy(true);
        }}>
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="next" value={next} />
          <button type="submit" className="btn btn-block auth-submit" aria-busy={busy}>
            {busy ? a.confirmBusy : recovery ? a.confirmBtnRecovery : a.confirmBtnEmail}
          </button>
        </form>
      </div>
    </AuthShell>
  );
}
