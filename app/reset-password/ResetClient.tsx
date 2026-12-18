"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import AuthShell, { PasswordInput } from "@/components/AuthShell";
import { authErrorKey, PASSWORD_MIN, passwordTooLong, type AuthErrorKey } from "@/lib/auth";

// Aici ajunge linkul din emailul de resetare, prin /auth/callback sau /auth/confirm (care au creat
// deja sesiunea și cookie-ul de resetare). Fără ele (link expirat, alt dispozitiv sau doar o sesiune
// obișnuită) arătăm cum se cere un link nou. Verificarea se face pe server, în page.tsx.
// Sesiunea de resetare nu e o autentificare (middleware.ts): ieșirea (logo, „Renunță”) o închide
// pe server înainte de navigare, iar după parola nouă închidem toate sesiunile și cerem login.
export default function ResetClient({ allowed }: { allowed: boolean }) {
  const { t } = useI18n();
  useDocTitle(t.docTitle.resetPassword);
  const a = t.auth;
  const [state, setState] = useState<"invalid" | "form">(allowed ? "form" : "invalid");
  const [password, setPassword] = useState("");
  const [fieldErr, setFieldErr] = useState<null | "errShort" | "errLong">(null); // cheie: tradusă la randare
  const [err, setErr] = useState<AuthErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => { headingRef.current?.focus(); }, [state]);

  // Închide sesiunea pe server (cookie-uri Supabase + ek_recovery), apoi local, apoi navigare completă.
  // scope "local" = doar acest browser (Renunță / logo); "global" = toate (după parola nouă).
  async function endSession(scope: "local" | "global") {
    let serverOk = false;
    try {
      const res = await fetch(`/auth/signout${scope === "local" ? "?scope=local" : ""}`, { method: "POST", cache: "no-store" });
      serverOk = res.ok;
    } catch (e) { console.error("signout", e); }
    const sb = supabaseBrowser();
    const { error } = await sb.auth.signOut({ scope: serverOk ? "local" : scope }).catch((e) => ({ error: e }));
    if (!serverOk && error) console.error("signout local", error);
    return serverOk || !error;
  }

  async function leave(dest: string) {
    if (leaving || busy) return;
    setLeaving(true); setErr(null);
    if (await endSession("local")) return window.location.assign(dest);
    setLeaving(false); setErr("network");
  }

  // Logo: același link spre „/”, dar întâi închidem sesiunea de resetare (clic simplu; Ctrl/⌘-clic
  // deschide un tab nou, unde middleware-ul trimite înapoi aici)
  function onBrand(e: React.MouseEvent<HTMLAnchorElement>) {
    if (state !== "form" || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void leave("/");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr(null);
    const fe = password.length < PASSWORD_MIN || !password.trim() ? "errShort" : passwordTooLong(password) ? "errLong" : null;
    if (fe) { setFieldErr(fe); document.getElementById("np")?.focus(); return; }
    setBusy(true);
    try {
      const sb = supabaseBrowser();
      const { error } = await sb.auth.updateUser({ password });
      if (error) {
        // Sesiunea a expirat între timp: același ecran ca linkul expirat
        if (error.name === "AuthSessionMissingError" || error.status === 401 || error.code === "session_not_found") return setState("invalid");
        const key = authErrorKey(error);
        if (key === "generic" || key === "network") console.error("auth update", error);
        return setErr(key);
      }
      // Parola s-a schimbat: închidem toate sesiunile (și pe aceasta, care e doar de resetare)
      // și cerem autentificarea cu parola nouă: fără bucle, fără acces la panou din linkul din email
      setLeaving(true);
      await endSession("global");
      window.location.assign("/login?reset=done");
      return;
    } catch (e2) {
      console.error("auth update", e2);
      setErr(authErrorKey(e2 as never));
    } finally { setBusy(false); }
  }

  return (
    <AuthShell onBrandClick={onBrand}>
      {state === "invalid" && (
        <div className="auth-done">
          <h1 ref={headingRef} tabIndex={-1}>{a.resetInvalidTitle}</h1>
          <p className="muted">{a.resetInvalid}</p>
          <Link className="btn btn-block" href="/login?mode=forgot">{a.resetRequestNew}</Link>
          <Link className="link-btn" href="/login">{a.backToSignin}</Link>
        </div>
      )}

      {state === "form" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className="auth-title">{a.resetTitle}</h1>
          <p className="muted auth-sub">{a.resetSub}</p>
          {err && <p role="alert" className="auth-alert">{a.errors[err]}</p>}
          <form onSubmit={submit} noValidate className="auth-form">
            <label htmlFor="np">{a.newPassword}</label>
            <PasswordInput id="np" value={password} autoComplete="new-password" autoFocus
              onChange={(v) => { setPassword(v); if (fieldErr) setFieldErr(null); }}
              invalid={!!fieldErr} describedBy={fieldErr ? "np-err" : "np-hint"} />
            {fieldErr ? <p id="np-err" className="err field-err">{a[fieldErr]}</p> : <p id="np-hint" className="muted hint">{a.minHint}</p>}
            <button type="submit" className="btn btn-block auth-submit" disabled={busy || leaving} aria-busy={busy}>
              {busy ? a.resetBusy : a.resetBtn}
            </button>
          </form>
          <button type="button" className="link-btn auth-cancel" onClick={() => leave("/login")}
            disabled={busy || leaving} aria-busy={leaving}>
            {leaving ? t.signingOut : a.resetCancel}
          </button>
        </>
      )}
    </AuthShell>
  );
}
