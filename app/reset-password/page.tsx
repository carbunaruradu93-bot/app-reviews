"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";
import AuthShell, { PasswordInput } from "@/components/AuthShell";
import { AnimatedCheck } from "@/components/icons";
import { authErrorKey, PASSWORD_MIN, type AuthErrorKey } from "@/lib/auth";

// Aici ajunge linkul din emailul de resetare, prin /auth/callback (care a creat deja sesiunea).
// Fără sesiune activă (link expirat / deschis pe alt dispozitiv) arătăm cum se cere unul nou.
export default function ResetPassword() {
  const { t } = useI18n();
  const a = t.auth;
  const router = useRouter();
  const [state, setState] = useState<"checking" | "invalid" | "form" | "done">("checking");
  const [password, setPassword] = useState("");
  const [fieldErr, setFieldErr] = useState("");
  const [err, setErr] = useState<AuthErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let alive = true;
    supabaseBrowser().auth.getSession()
      .then(({ data }) => { if (alive) setState(data.session ? "form" : "invalid"); })
      .catch(() => { if (alive) setState("invalid"); });
    return () => { alive = false; };
  }, []);

  useEffect(() => { if (state !== "checking") headingRef.current?.focus(); }, [state]);

  useEffect(() => {
    if (state !== "done") return;
    const id = setTimeout(() => { router.replace("/dashboard"); router.refresh(); }, 1800);
    return () => clearTimeout(id);
  }, [state, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr(null);
    if (password.length < PASSWORD_MIN) { setFieldErr(a.errShort); document.getElementById("np")?.focus(); return; }
    setBusy(true);
    try {
      const { error } = await supabaseBrowser().auth.updateUser({ password });
      if (error) {
        // Sesiunea a expirat între timp: același ecran ca linkul expirat
        if (error.name === "AuthSessionMissingError" || error.status === 401 || error.code === "session_not_found") return setState("invalid");
        const key = authErrorKey(error);
        if (key === "generic" || key === "network") console.error("auth update", error);
        return setErr(key);
      }
      setState("done");
    } catch (e2) {
      console.error("auth update", e2);
      setErr(authErrorKey(e2 as never));
    } finally { setBusy(false); }
  }

  return (
    <AuthShell>
      {state === "checking" && <p className="muted auth-checking" role="status">{a.resetChecking}</p>}

      {state === "invalid" && (
        <div className="auth-done">
          <h1 ref={headingRef} tabIndex={-1}>{a.resetInvalidTitle}</h1>
          <p className="muted">{a.resetInvalid}</p>
          <Link className="btn btn-block" href="/login?mode=forgot">{a.resetRequestNew}</Link>
          <Link className="link-btn" href="/login">{a.backToSignin}</Link>
        </div>
      )}

      {state === "done" && (
        <div className="auth-done" role="status" aria-live="polite">
          <AnimatedCheck size={60} />
          <h1 ref={headingRef} tabIndex={-1}>{a.resetDoneTitle}</h1>
          <p className="muted">{a.resetDone}</p>
          <Link className="btn btn-block" href="/dashboard">{a.openDashboard}</Link>
        </div>
      )}

      {state === "form" && (
        <>
          <h1 ref={headingRef} tabIndex={-1} className="auth-title">{a.resetTitle}</h1>
          <p className="muted auth-sub">{a.resetSub}</p>
          <div aria-live="polite">{err && <p role="alert" className="auth-alert">{a.errors[err]}</p>}</div>
          <form onSubmit={submit} noValidate className="auth-form">
            <label htmlFor="np">{a.newPassword}</label>
            <PasswordInput id="np" value={password} autoComplete="new-password" autoFocus
              onChange={(v) => { setPassword(v); if (fieldErr) setFieldErr(""); }}
              invalid={!!fieldErr} describedBy={fieldErr ? "np-err" : "np-hint"} />
            {fieldErr ? <p id="np-err" className="err field-err">{fieldErr}</p> : <p id="np-hint" className="muted hint">{a.minHint}</p>}
            <button type="submit" className="btn btn-block auth-submit" disabled={busy} aria-busy={busy}>
              {busy ? a.resetBusy : a.resetBtn}
            </button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
