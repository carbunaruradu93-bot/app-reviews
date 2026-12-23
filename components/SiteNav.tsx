"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useI18n, LangToggle } from "@/lib/i18n";
import ThemeToggle from "./ThemeToggle";
import { supabaseBrowser } from "@/lib/supabase/client";
import { LEGAL_ENTITY, companyLine, isMissing } from "@/lib/legal-entity";
import { APP_NAME, CONTACT_EMAIL } from "@/lib/site-config";
import BrandMark from "./BrandMark";
import SignOutButton from "./SignOutButton";

// Starea de autentificare pentru site-ul public (care rămâne static, fără cookie-uri citite pe server).
// null = încă necunoscută: SSR și primul render pe client sunt identice (fără erori de hidratare), iar
// butoanele care depind de sesiune stau ascunse (cu locul rezervat) până după citirea locală a
// cookie-ului, deci nu „clipește” butonul greșit. Urmărește și schimbările (ex. deconectare în alt tab).
export function useSignedIn(): boolean | null {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const sb = supabaseBrowser();
    sb.auth.getSession()
      .then(({ data }) => { if (alive) setSignedIn(!!data.session); })
      .catch(() => { if (alive) setSignedIn(false); });
    const { data: sub } = sb.auth.onAuthStateChange((_e, session) => { if (alive) setSignedIn(!!session); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);
  return signedIn;
}

// Cât timp starea e necunoscută: elementul ocupă locul, dar e invizibil (visibility:hidden îl scoate
// și din ordinea Tab și de la cititoarele de ecran)
export const pending = (signedIn: boolean | null) => (signedIn === null ? " auth-pending" : "");

// Păstrat pentru importurile existente: același lucru ca <BrandMark />
export function Wordmark() {
  return <BrandMark />;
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
          <Link href="/pricing">{t.site.navPricing}</Link>
        </nav>
        <div className="site-nav-end">
          <ThemeToggle />
          <LangToggle />
          {signedIn
            ? <Link className="btn btn-sm" href="/dashboard">{t.site.dashboard}</Link>
            : <Link className={`btn btn-sm${pending(signedIn)}`} href="/login">{t.site.signIn}</Link>}
        </div>
      </div>
    </header>
  );
}

// Anul vine de pe server ca prop: clientul randează aceeași valoare (fără diferențe la hidratare)
export function SiteFooter({ year }: { year: number }) {
  const { t, lang } = useI18n();
  const signedIn = useSignedIn();
  return (
    <footer className="site-footer">
      <div className="site-wrap site-footer-in">
        <div className="site-footer-brand">
          <Wordmark />
          <p className="muted site-contact">
            {t.site.footerContact}: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </p>
        </div>
        <nav className="site-footer-links" aria-label={t.site.footerNavLabel}>
          <Link href="/pricing">{t.site.navPricing}</Link>
          <Link href="/privacy">{t.site.footerPrivacy}</Link>
          <Link href="/terms">{t.site.footerTerms}</Link>
          <Link href="/accessibility">{t.site.footerAccessibility}</Link>
          {/* Autentificat: „Sign in” ar trimite oricum în panou; oferim deconectarea, înapoi pe „/” */}
          {signedIn
            ? <SignOutButton variant="link" redirectTo="/" />
            : <Link className={pending(signedIn).trim() || undefined} href="/login">{t.site.footerSignIn}</Link>}
        </nav>
        <p className="muted site-copy">{t.site.copyright(year, isMissing(LEGAL_ENTITY.name) ? APP_NAME : LEGAL_ENTITY.name)}</p>
        <p className="muted site-copy site-company">{companyLine(lang)}</p>
      </div>
    </footer>
  );
}

