"use client";
// Paginile /privacy și /terms. Textele (EN/RO) sunt în lib/i18n.tsx → privacy / terms, cu marcajele
// {app}, {domain}, {email} și linkuri [text](url). Prima randare e mereu în engleză (SSR), ca recenzenții
// (ex. Google) să citească pagina în engleză fără JavaScript; EN/RO se schimbă din bara de sus.
// ⚠ Recomandat: revizuire juridică înainte de lansarea comercială (entitate, DPA, limitarea răspunderii).
import Link from "next/link";
import type { ReactNode } from "react";
import { useI18n } from "@/lib/i18n";
import { LEGAL, type LegalBlock } from "@/lib/legal";
import { useDocTitle } from "@/components/useDocTitle";
import SiteNav, { SiteFooter } from "@/components/SiteNav";
import { APP_DOMAIN, APP_NAME, COMPANY_LEGAL_NAME, COMPANY_LOCATION, CONTACT_EMAIL, LEGAL_UPDATED } from "@/lib/site-config";

const fmt = (d: string, locale: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { timeZone: "Europe/Bucharest", day: "numeric", month: "long", year: "numeric" });

const fill = (s: string) =>
  s.replaceAll("{app}", APP_NAME).replaceAll("{domain}", APP_DOMAIN).replaceAll("{email}", CONTACT_EMAIL);

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

// Text cu linkuri [text](url): doar https:, mailto: sau căi interne („/…”); restul rămâne text simplu
function Rich({ text }: { text: string }) {
  const s = fill(text);
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of s.matchAll(LINK)) {
    const [all, label, href] = m;
    const at = m.index ?? 0;
    if (at > last) out.push(s.slice(last, at));
    if (href.startsWith("/")) out.push(<Link key={at} href={href}>{label}</Link>);
    else if (href === APP_DOMAIN || href.startsWith(`${APP_DOMAIN}/`)) out.push(<a key={at} href={href}>{label}</a>);
    else if (href.startsWith("https://")) out.push(<a key={at} href={href} target="_blank" rel="noopener noreferrer">{label}</a>);
    else if (href.startsWith("mailto:")) out.push(<a key={at} href={href}>{label}</a>);
    else out.push(all);
    last = at + all.length;
  }
  if (last < s.length) out.push(s.slice(last));
  return <>{out}</>;
}

function Block({ b }: { b: LegalBlock }) {
  if (typeof b === "string") return <p><Rich text={b} /></p>;
  if ("h3" in b) return <h3><Rich text={b.h3} /></h3>;
  if ("quote" in b) return <blockquote className="legal-quote"><p><Rich text={b.quote} /></p></blockquote>;
  return <ul>{b.ul.map((li, i) => <li key={i}><Rich text={li} /></li>)}</ul>;
}

export default function LegalPage({ kind, year }: { kind: "privacy" | "terms"; year: number }) {
  const { t, lang } = useI18n();
  const doc = LEGAL[lang][kind];
  useDocTitle(doc.title);
  const company = COMPANY_LEGAL_NAME ? [COMPANY_LEGAL_NAME, COMPANY_LOCATION].filter(Boolean).join(", ") : null;
  return (
    <div className="site">
      <SiteNav />
      <article className="site-wrap legal" lang={lang}>
        <Link href="/" className="back-link">← {t.site.backHome}</Link>
        <div className="site-card legal-card">
          <h1>{doc.title}</h1>
          <p className="muted">{t.site.lastUpdated(fmt(LEGAL_UPDATED, lang === "en" ? "en-US" : t.dateLocale))}</p>
          <p><Rich text={doc.intro} /></p>
          {company && <p className="muted">{company}</p>}
          <nav className="legal-toc" aria-label={t.site.legalToc}>
            <p className="legal-toc-h">{t.site.legalToc}</p>
            <ol>
              {doc.sections.map((sec) => <li key={sec.id}><a href={`#${sec.id}`}>{sec.h.replace(/^\d+\.\s*/, "")}</a></li>)}
            </ol>
          </nav>
          {doc.sections.map((sec) => (
            <section key={sec.id} id={sec.id} aria-labelledby={`${sec.id}-h`}>
              <h2 id={`${sec.id}-h`}>{sec.h}</h2>
              {sec.body.map((b, i) => <Block key={i} b={b} />)}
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
