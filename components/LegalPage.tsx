"use client";
// ⚠ TEXT LEGAL DE PORNIRE: revizuiește și adaptează-l (ideal cu un consultant juridic) înainte de lansare.
// Numele, compania, locația și emailul vin din lib/site-config.ts; textele sunt în lib/i18n.tsx (privacy/terms).
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import SiteNav, { SiteFooter } from "@/components/SiteNav";
import { APP_NAME, COMPANY_LEGAL_NAME, COMPANY_LOCATION, CONTACT_EMAIL, LEGAL_UPDATED } from "@/lib/site-config";

const fmt = (d: string, locale: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { timeZone: "Europe/Bucharest", day: "numeric", month: "long", year: "numeric" });

export default function LegalPage({ kind, year }: { kind: "privacy" | "terms"; year: number }) {
  const { t } = useI18n();
  const doc = t[kind];
  useDocTitle(doc.title);
  return (
    <div className="site">
      <SiteNav />
      <article className="site-wrap legal">
        <Link href="/" className="back-link">← {t.site.backHome}</Link>
        <div className="site-card legal-card">
          <p className="legal-draft" role="note">{t.site.legalDraft}</p>
          <h1>{doc.title}</h1>
          <p className="muted">{t.site.lastUpdated(fmt(LEGAL_UPDATED, t.dateLocale))}</p>
          <p>{doc.intro(APP_NAME, COMPANY_LEGAL_NAME, COMPANY_LOCATION)}</p>
          {doc.sections.map((sec) => (
            <section key={sec.h}>
              <h2>{sec.h}</h2>
              {sec.p.map((p, i) => <p key={i}>{p}</p>)}
            </section>
          ))}
          <p className="legal-contact">
            {doc.contactLabel} <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </p>
        </div>
      </article>
      <SiteFooter year={year} />
    </div>
  );
}
