"use client";
import { useState } from "react";
import Link from "next/link";
import { useI18n, LangToggle } from "@/lib/i18n";
import ThemeToggle from "./ThemeToggle";
import { Wordmark } from "./SiteNav";

// Cadrul comun pentru /login și /reset-password: bara ca pe „/”, card centrat, notă legală.
// Rădăcina .site ascunde bara .top a aplicației (vezi globals.css).
export default function AuthShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const a = t.auth;
  return (
    <div className="site auth-page">
      <header className="site-nav">
        <div className="site-wrap site-nav-in">
          <Wordmark />
          <div className="site-nav-end">
            <ThemeToggle />
            <LangToggle />
          </div>
        </div>
      </header>
      <div className="auth-wrap">
        <div className="card auth-card">{children}</div>
        <p className="muted auth-legal">
          {a.legal} <Link href="/terms">{a.terms}</Link> {a.and} <Link href="/privacy">{a.privacy}</Link>.
        </p>
      </div>
    </div>
  );
}

// Câmp de parolă cu buton arată/ascunde (nu trimite formularul)
export function PasswordInput(props: {
  id: string; value: string; onChange: (v: string) => void; autoComplete: string;
  invalid?: boolean; describedBy?: string; autoFocus?: boolean;
}) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  return (
    <div className="pw-wrap">
      <input id={props.id} type={show ? "text" : "password"} autoComplete={props.autoComplete}
        value={props.value} onChange={(e) => props.onChange(e.target.value)} autoFocus={props.autoFocus}
        aria-invalid={props.invalid || undefined} aria-describedby={props.describedBy}
        autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button type="button" className="pw-eye" onClick={() => setShow((s) => !s)}
        aria-label={show ? t.auth.hide : t.auth.show} aria-pressed={show} aria-controls={props.id}>
        {show ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </div>
  );
}

const EyeIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
  </svg>
);
const EyeOffIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17.6 17.6 0 0 1-2.9 3.9M6.5 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
  </svg>
);

// Logo „G” oficial, în culorile Google (inline, fără resurse externe)
export const GoogleG = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);
