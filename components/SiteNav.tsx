"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useI18n, LangToggle } from "@/lib/i18n";
import ThemeToggle from "./ThemeToggle";
import { hasSessionCookie } from "@/lib/session-hint";
import { LEGAL_ENTITY, companyLine } from "@/lib/legal-entity";
import { APP_NAME, CONTACT_EMAIL } from "@/lib/site-config";
import BrandMark, { BrandName } from "./BrandMark";
import SignOutButton from "./SignOutButton";
import { MenuIcon } from "./icons";
import "@/app/site.css";

// Starea de autentificare pentru site-ul public (care rămâne static, fără cookie-uri citite pe server).
// null = încă necunoscută: SSR și primul render pe client sunt identice (fără erori de hidratare), iar
// butoanele care depind de sesiune stau ascunse (cu locul rezervat) până după citirea locală a
// cookie-ului, deci nu „clipește” butonul greșit. Fără cookie de sesiune: false imediat, iar supabase-js (~68 KB)
// nu se descarcă deloc. Cu cookie: clientul se încarcă și confirmă sesiunea, apoi urmărește schimbările
// (ex. deconectare în alt tab). O autentificare făcută în alt tab se vede la revenirea în fila aceasta.
export function useSignedIn(): boolean | null {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true, loading = false;
    let stop: (() => void) | undefined;
    const check = () => {
      if (loading) return;
      if (!hasSessionCookie()) { setSignedIn(false); return; }
      loading = true;
      import("@/lib/supabase/client").then(async ({ supabaseBrowser }) => {
        if (!alive) return;
        const sb = supabaseBrowser();
        const { data: sub } = sb.auth.onAuthStateChange((_e, session) => { if (alive) setSignedIn(!!session); });
        stop = () => sub.subscription.unsubscribe();
        const { data } = await sb.auth.getSession();
        if (alive) setSignedIn(!!data.session);
      }).catch(() => { loading = false; if (alive) setSignedIn(false); });
    };
    check();
    const onVis = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; stop?.(); document.removeEventListener("visibilitychange", onVis); };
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
  const menu = useRef<HTMLDetailsElement>(null);
  const base = home ? "" : "/"; // pe paginile legale ancorele duc înapoi la landing
  const close = () => { if (menu.current) menu.current.open = false; };
  // Meniul de telefon se închide cu Esc și la o atingere în afara lui
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !menu.current?.open) return;
      menu.current.open = false;
      menu.current.querySelector("summary")?.focus();
    };
    const onDown = (e: PointerEvent) => { if (menu.current?.open && !menu.current.contains(e.target as Node)) menu.current.open = false; };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("pointerdown", onDown); };
  }, []);
  const links = (
    <>
      <a href={`${base}#how-it-works`} onClick={close}>{t.site.navHow}</a>
      <a href={`${base}#features`} onClick={close}>{t.site.navFeatures}</a>
      <a href={`${base}#roadmap`} onClick={close}>{t.site.navRoadmap}</a>
      <Link href="/pricing" onClick={close}>{t.site.navPricing}</Link>
    </>
  );
  const account = (cls: string) => (signedIn
    ? <Link className={cls} href="/dashboard" onClick={close}>{t.site.dashboard}</Link>
    : <Link className={`${cls}${pending(signedIn)}`} href="/login" onClick={close}>{t.site.signIn}</Link>);
  return (
    <header className="site-nav">
      <div className="site-wrap site-nav-in">
        <Wordmark />
        <nav aria-label={t.site.navLabel} className="site-links">{links}</nav>
        <div className="site-nav-end">
          <ThemeToggle />
          <LangToggle />
          {account("btn btn-sm nav-account")}
          <details className="site-menu" ref={menu}>
            <summary aria-label={t.site.menu}><MenuIcon /></summary>
            <nav aria-label={t.site.menu} className="site-menu-sheet stock">{links}{account("site-menu-account")}</nav>
          </details>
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
        <Link href="/" className="footer-mast" aria-label={APP_NAME}><BrandName /></Link>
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
        <div className="site-legal">
          <p className="site-contact">
            {t.site.footerContact}: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </p>
          <p className="muted">{t.site.copyright(year, LEGAL_ENTITY.name)}</p>
          <p className="muted">{companyLine(lang)}</p>
        </div>
      </div>
    </footer>
  );
}
