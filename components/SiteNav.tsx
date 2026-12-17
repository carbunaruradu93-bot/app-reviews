"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useI18n, LangToggle } from "@/lib/i18n";
import ThemeToggle from "./ThemeToggle";
import { supabaseBrowser } from "@/lib/supabase/client";
import { APP_NAME, CONTACT_EMAIL, COMPANY_LEGAL_NAME } from "@/lib/site-config";

// Bara de sus a site-ului public. Pagina rămâne statică: sesiunea se verifică doar după montare
// (citire locală din cookie, fără cerere la rețea), apoi butonul devine „Dashboard”.
export function useSignedIn() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let alive = true;
    supabaseBrowser().auth.getSession()
      .then(({ data }) => { if (alive) setSignedIn(!!data.session); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return signedIn;
}

export function Wordmark() {
  return (
    <Link href="/" className="wordmark">
      <span className="wordmark-mark" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2.6l2.9 5.88 6.5.95-4.7 4.58 1.11 6.47L12 17.43l-5.81 3.05 1.11-6.47-4.7-4.58 6.5-.95z" /></svg>
      </span>
      {APP_NAME}
    </Link>
  );
}

export default function SiteNav({ home = false }: { home?: boolean }) {
  const { t } = useI18n();
  const signedIn = useSignedIn();
  const base = home ? "" : "/"; // pe paginile legale ancorele duc înapoi la landing
  return (
    <header className="site-nav">
      <div className="site-wrap site-nav-in">
        <Wordmark />
        <nav aria-label={t.site.navLabel} className="site-links">
          <a href={`${base}#how-it-works`}>{t.site.navHow}</a>
          <a href={`${base}#features`}>{t.site.navFeatures}</a>
          <a href={`${base}#roadmap`}>{t.site.navRoadmap}</a>
        </nav>
        <div className="site-nav-end">
          <ThemeToggle />
          <LangToggle />
          {signedIn
            ? <Link className="btn btn-sm" href="/dashboard">{t.site.dashboard}</Link>
            : <Link className="btn btn-sm" href="/login">{t.site.signIn}</Link>}
        </div>
      </div>
    </header>
  );
}

// Anul vine de pe server ca prop: clientul randează aceeași valoare (fără diferențe la hidratare)
export function SiteFooter({ year }: { year: number }) {
  const { t } = useI18n();
  return (
    <footer className="site-footer">
      <div className="site-wrap site-footer-in">
        <div className="site-footer-brand">
          <Wordmark />
          <p className="muted site-contact">
            {t.site.footerContact}: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </p>
        </div>
        <nav className="site-footer-links" aria-label={t.site.navLabel}>
          <Link href="/privacy">{t.site.footerPrivacy}</Link>
          <Link href="/terms">{t.site.footerTerms}</Link>
          <Link href="/login">{t.site.footerSignIn}</Link>
        </nav>
        <p className="muted site-copy">{t.site.copyright(year, COMPANY_LEGAL_NAME)}</p>
      </div>
    </footer>
  );
}

