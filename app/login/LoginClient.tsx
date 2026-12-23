"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import AuthShell, { GoogleG, PasswordInput } from "@/components/AuthShell";
import SampleCard from "@/components/SampleCard";
import { AnimatedCheck } from "@/components/icons";
import { authErrorKey, DEFAULT_NEXT, emailLooksValid, PASSWORD_MIN, passwordTooLong, type AuthErrorKey } from "@/lib/auth";

// „Continue with Google” apare doar după ce providerul Google din Supabase a fost verificat
// (NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true în Vercel; valoarea e inclusă la build).
const GOOGLE_AUTH_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === "true";

export type Mode = "signin" | "signup" | "forgot";
type View = "form" | "checkEmail" | "forgotDone";
const RESEND_S = 60;
type FieldKey = "errEmail" | "errPassword" | "errShort" | "errLong";

export default function LoginClient({ initialMode, next, initialError, resetDone = false }: {
  initialMode: Mode; next: string | null; initialError: AuthErrorKey | null; resetDone?: boolean;
}) {
  const { t } = useI18n();
  useDocTitle(t.docTitle.signIn);
  const a = t.auth;
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [view, setView] = useState<View>("form");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErr, setFieldErr] = useState<{ email?: FieldKey; password?: FieldKey }>({});
  const [err, setErr] = useState<AuthErrorKey | null>(initialError);
  const [busy, setBusy] = useState<null | "form" | "google">(null);
  const [cooldown, setCooldown] = useState(0);
  const [resent, setResent] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const dest = next ?? DEFAULT_NEXT;

  // Codul de eroare (?error=) sau confirmarea resetării (?reset=done) le-am afișat deja;
  // le scoatem din URL ca să nu reapară la refresh
  useEffect(() => {
    if (!initialError && !resetDone) return;
    const u = new URL(window.location.href);
    u.searchParams.delete("error");
    u.searchParams.delete("reset");
    window.history.replaceState(null, "", u.pathname + u.search);
  }, [initialError, resetDone]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  // Focus pe titlu la schimbarea ecranului (tastatură / cititor de ecran)
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    headingRef.current?.focus();
  }, [mode, view]);

  function switchMode(m: Mode) {
    setMode(m); setView("form"); setErr(null); setFieldErr({}); setResent(false);
    const u = new URL(window.location.href);
    if (m === "signin") u.searchParams.delete("mode"); else u.searchParams.set("mode", m);
    u.searchParams.delete("error");
    window.history.replaceState(null, "", u.pathname + u.search);
  }

  const callbackUrl = (nextPath?: string) => {
    const u = new URL("/auth/callback", window.location.origin);
    const n = nextPath ?? next;
    if (n) u.searchParams.set("next", n);
    return u.toString();
  };

  function fail(e: unknown) {
    const key = authErrorKey(e as never);
    if (key === "generic" || key === "network") console.error("auth", e);
    setErr(key);
  }

  async function google() {
    if (busy) return;
    setErr(null); setBusy("google");
    try {
      const { error } = await supabaseBrowser().auth.signInWithOAuth({
        provider: "google", options: { redirectTo: callbackUrl() },
      });
      if (error) { fail(error); setBusy(null); }
      // La succes browserul pleacă spre Google; butonul rămâne „ocupat” până atunci
    } catch (e) { fail(e); setBusy(null); }
  }

  function validate(): boolean {
    const fe: typeof fieldErr = {};
    if (!emailLooksValid(email)) fe.email = "errEmail";
    if (mode === "signin" && !password) fe.password = "errPassword";
    if (mode === "signup" && (password.length < PASSWORD_MIN || !password.trim())) fe.password = "errShort";
    else if (mode === "signup" && passwordTooLong(password)) fe.password = "errLong";
    setFieldErr(fe);
    const first = fe.email ? "e" : fe.password ? "p" : null;
    if (first) document.getElementById(first)?.focus();
    return !first;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setErr(null);
    if (!validate()) return;
    setBusy("form");
    const sb = supabaseBrowser();
    const mail = email.trim();
    try {
      if (mode === "signin") {
        const { error } = await sb.auth.signInWithPassword({ email: mail, password });
        if (error) return fail(error);
        router.replace(dest); router.refresh();
        return; // rămâne „ocupat” până se încarcă panoul
      }
      if (mode === "signup") {
        const { data, error } = await sb.auth.signUp({ email: mail, password, options: { emailRedirectTo: callbackUrl() } });
        if (error) return fail(error);
        if (data.session) { router.replace(dest); router.refresh(); return; }
        // Confirmare prin email (sau adresă deja folosită: același ecran, fără să dezvăluim contul)
        setView("checkEmail"); setCooldown(RESEND_S); setPassword("");
        return;
      }
      const { error } = await sb.auth.resetPasswordForEmail(mail, { redirectTo: callbackUrl("/reset-password") });
      if (error) {
        const key = authErrorKey(error);
        // Doar limita de trimitere / rețeaua se arată; restul primesc același mesaj neutru
        if (key === "rateLimit" || key === "network") return fail(error);
        console.error("auth reset", error);
      }
      setView("forgotDone");
    } catch (e2) {
      fail(e2);
    } finally {
      setBusy((b) => (b === "form" && mode !== "signin" ? null : b));
    }
  }

  // Pe ecranul de autentificare reușită lăsăm butonul ocupat; la eroare îl eliberăm
  useEffect(() => { if (err) setBusy(null); }, [err]);

  async function resend() {
    if (cooldown > 0 || busy) return;
    setBusy("form"); setResent(false); setErr(null);
    try {
      const { error } = await supabaseBrowser().auth.resend({ type: "signup", email: email.trim(), options: { emailRedirectTo: callbackUrl() } });
      if (error) return fail(error);
      setResent(true); setCooldown(RESEND_S);
    } catch (e) { fail(e); } finally { setBusy(null); }
  }

  const alert = err
    ? <p role="alert" className="auth-alert">{a.errors[err]}</p>
    : resetDone && mode === "signin" && <p role="status" className="auth-notice">{a.resetDoneNotice}</p>;

  if (view === "checkEmail" || view === "forgotDone") {
    const check = view === "checkEmail";
    return (
      <AuthShell aside={<SampleCard />}>
        <div className="auth-done">
          <AnimatedCheck size={60} />
          <h1 ref={headingRef} tabIndex={-1}>{check ? a.checkTitle : a.forgotDoneTitle}</h1>
          <p className="muted">{check ? a.checkText(email.trim()) : a.forgotDone}</p>
          <p className="muted auth-small">{a.checkSpam}</p>
          {alert}
          {check && (
            <button type="button" className="btn alt btn-block" onClick={resend} disabled={cooldown > 0 || !!busy} aria-busy={busy === "form"}>
              {busy === "form" ? a.sending : cooldown > 0 ? a.resendIn(cooldown) : a.resend}
            </button>
          )}
          {check && resent && <p role="status" className="auth-ok">{a.resent}</p>}
          <button type="button" className="link-btn" onClick={() => switchMode("signin")}>{a.backToSignin}</button>
        </div>
      </AuthShell>
    );
  }

  const title = mode === "signin" ? a.signinTitle : mode === "signup" ? a.signupTitle : a.forgotTitle;
  const sub = mode === "signin" ? a.signinSub : mode === "signup" ? a.signupSub : a.forgotSub;
  const btn = mode === "signin" ? (busy === "form" ? a.signinBusy : a.signinBtn)
    : mode === "signup" ? (busy === "form" ? a.signupBusy : a.signupBtn)
    : (busy === "form" ? a.sending : a.sendReset);

  return (
    <AuthShell aside={<SampleCard />}>
      <h1 ref={headingRef} tabIndex={-1} className="auth-title">{title}</h1>
      <p className="muted auth-sub">{sub}</p>
      {/* role="alert" se anunță singur; fără aria-live în jur (altfel ar fi citit de două ori) */}
      {alert}

      {GOOGLE_AUTH_ENABLED && mode !== "forgot" && (
        <>
          <button type="button" className="btn-google" onClick={google} disabled={!!busy} aria-busy={busy === "google"}>
            <GoogleG /> <span>{busy === "google" ? a.googleBusy : a.google}</span>
          </button>
          <div className="auth-or" role="separator"><span>{a.or}</span></div>
        </>
      )}

      <form onSubmit={submit} noValidate className="auth-form">
        <label htmlFor="e">{a.email}</label>
        <input id="e" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false}
          value={email} onChange={(e) => { setEmail(e.target.value); if (fieldErr.email) setFieldErr((f) => ({ ...f, email: undefined })); }}
          aria-invalid={fieldErr.email ? true : undefined} aria-describedby={fieldErr.email ? "e-err" : undefined} />
        {fieldErr.email && <p id="e-err" className="err field-err">{a[fieldErr.email]}</p>}

        {mode !== "forgot" && (
          <>
            <div className="auth-label-row">
              <label htmlFor="p">{a.password}</label>
              {mode === "signin" && <button type="button" className="auth-link" onClick={() => switchMode("forgot")}>{a.forgotLink}</button>}
            </div>
            <PasswordInput id="p" value={password} autoComplete={mode === "signup" ? "new-password" : "current-password"}
              onChange={(v) => { setPassword(v); if (fieldErr.password) setFieldErr((f) => ({ ...f, password: undefined })); }}
              invalid={!!fieldErr.password}
              describedBy={[mode === "signup" ? "p-hint" : "", fieldErr.password ? "p-err" : ""].filter(Boolean).join(" ") || undefined} />
            {mode === "signup" && !fieldErr.password && <p id="p-hint" className="muted hint">{a.minHint}</p>}
            {fieldErr.password && <p id="p-err" className="err field-err">{a[fieldErr.password]}</p>}
          </>
        )}

        <button type="submit" className="btn btn-block auth-submit" disabled={!!busy} aria-busy={busy === "form"}>{btn}</button>
      </form>

      <p className="auth-switch">
        {mode === "signin" && <>{a.toSignup} <button type="button" className="auth-link" onClick={() => switchMode("signup")}>{a.toSignupLink}</button></>}
        {mode === "signup" && <>{a.toSignin} <button type="button" className="auth-link" onClick={() => switchMode("signin")}>{a.toSigninLink}</button></>}
        {mode === "forgot" && <button type="button" className="auth-link" onClick={() => switchMode("signin")}>{a.backToSignin}</button>}
      </p>
    </AuthShell>
  );
}
