"use client";
import { useState } from "react";
import Link from "next/link";
import { useI18n, LangToggle } from "@/lib/i18n";
import ThemeToggle from "./ThemeToggle";
import { GoogleG } from "./icons";
import BrandMark from "./BrandMark";
import QrCard from "./QrCard";
import DemoQr from "./DemoQr";
import { APP_DOMAIN } from "@/lib/site-config";
import "@/app/site.css";

// Cadrul comun pentru /login și /reset-password: bara ca pe „/”, card centrat, notă legală.
// Rădăcina .site ascunde bara .top a aplicației (vezi globals.css).
// onBrandClick: /reset-password închide întâi sesiunea de resetare, apoi merge la „/”.
// legalNote={false}: pagini fără cont sau acord (ex. /alerts/unsubscribe).
export default function AuthShell({ children, onBrandClick, legalNote = true }: {
  children: React.ReactNode; onBrandClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void; legalNote?: boolean;
}) {
  const { t, lang } = useI18n();
  const a = t.auth;
  return (
    <div className="site auth-page">
      <header className="site-nav">
        <div className="site-wrap site-nav-in">
          <BrandMark onClick={onBrandClick} />
          <div className="site-nav-end">
            <ThemeToggle />
            <LangToggle />
          </div>
        </div>
      </header>
      {/* Biroul cu cardul tipărit: decorativ, doar pe ecrane late (CSS); formularul e primul în ordinea de citire */}
      <div className="auth-wrap">
        <div className="card auth-card">{children}</div>
        {legalNote && (
          <p className="muted auth-legal">
            {a.legal} <Link href="/terms">{a.terms}</Link> {a.and} <Link href="/privacy">{a.privacy}</Link>.
          </p>
        )}
      </div>
      <div className="auth-desk board on-board" aria-hidden="true">
        <div className="desk-card on-paper">
          <QrCard lang={lang} name={t.site.previewBiz} logoUrl={null} url={APP_DOMAIN} look="classic" headline={0} showLink showBadge={false}
            accent="espresso" logoShape="rounded" headingAs="p" qr={<DemoQr />} />
        </div>
        <p className="auth-line">{t.site.heroTitle}</p>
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

// Logo „G” Google: definit în icons.tsx (folosit și pe pagina de recenzie)
export { GoogleG };
