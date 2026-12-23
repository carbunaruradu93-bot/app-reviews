"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import AuthShell from "@/components/AuthShell";

export type MuteState = "ask" | "done" | "invalid" | "error";
const DASHBOARD = "/dashboard#alert-emails";

// Formular simplu, ca /auth/confirm: merge și fără JavaScript
export default function MuteClient({ state, token }: { state: MuteState; token: string | null }) {
  const { t, lang } = useI18n();
  const m = t.alertMute;
  useDocTitle(t.docTitle.alertMute);
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  // Înapoi din pagina următoare (bfcache): butonul redevine activ
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);
  const ask = state === "ask" || state === "error";
  return (
    <AuthShell legalNote={false}>
      <div className="auth-done">
        <h1 ref={heading} tabIndex={-1}>{state === "done" ? m.doneTitle : ask ? m.title : m.invalidTitle}</h1>
        {state === "error" && <p role="alert" className="auth-alert">{m.error}</p>}
        <p className="muted">{state === "done" ? m.doneText : ask ? m.text : m.invalidText}</p>
        {ask && token ? (
          <form method="post" className="auth-form" action={`/api/alerts/unsubscribe?${new URLSearchParams({ token, lang })}`}
            onSubmit={(e) => { if (busy) e.preventDefault(); else setBusy(true); }}>
            <input type="hidden" name="confirm" value="1" />
            <button type="submit" className="btn btn-block auth-submit" aria-busy={busy}>{busy ? m.busy : m.button}</button>
            <Link className="link-btn" href={DASHBOARD}>{m.keep}</Link>
          </form>
        ) : <Link className="btn btn-block" href={DASHBOARD}>{m.dashboard}</Link>}
      </div>
    </AuthShell>
  );
}
