"use client";
// Paginile /privacy, /terms și /accessibility. Textele (EN/RO) sunt în lib/legal.ts, cu marcajele din `fill` și linkuri
// [text](url); datele firmei și termenele vin din lib/legal-entity.ts. Prima randare e mereu în engleză (SSR), ca
// recenzenții (ex. Google) să citească pagina în engleză fără JavaScript; EN/RO se schimbă din bara de sus.
// ⚠ Recomandat: revizuire juridică înainte de lansarea comercială (entitate, DPA, limitarea răspunderii).
import Link from "next/link";
import type { ReactNode } from "react";
import { useI18n, type Lang } from "@/lib/i18n";
import { LEGAL, type LegalBlock, type LegalKind, type LegalTable } from "@/lib/legal";
import { DELETION_DAYS, GDPR_EMAIL, LEGAL_ENTITY, LEGAL_UPDATED, RETENTION, SECURITY_EMAIL } from "@/lib/legal-entity";
import { useDocTitle } from "@/components/useDocTitle";
import SiteNav, { SiteFooter } from "@/components/SiteNav";
import { BackIcon } from "@/components/icons";
import { APP_DOMAIN, APP_NAME, CONTACT_EMAIL } from "@/lib/site-config";

const fmt = (d: string, locale: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString(locale, { timeZone: "Europe/Bucharest", day: "numeric", month: "long", year: "numeric" });

const E = LEGAL_ENTITY;
const TOKENS: Record<string, (lang: Lang) => string> = {
  app: () => APP_NAME, domain: () => APP_DOMAIN, email: () => CONTACT_EMAIL, gdprEmail: () => GDPR_EMAIL, securityEmail: () => SECURITY_EMAIL,
  company: () => E.name, cui: () => E.cui, reg: () => E.tradeRegister, address: (l) => E.address[l], vat: (l) => E.vat[l],
  days: () => String(DELETION_DAYS),
  ...Object.fromEntries(Object.entries(RETENTION).map(([k, v]) => [`ret.${k}`, (l: Lang) => v[l]])),
};
const fill = (s: string, lang: Lang) => s.replace(/\{([a-zA-Z.]+)\}/g, (all, k: string) => TOKENS[k]?.(lang) ?? all);

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

// Text cu linkuri [text](url): doar https:, mailto: sau căi interne („/…”); restul rămâne text simplu
function Rich({ text }: { text: string }) {
  const s = fill(text, useI18n().lang);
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
  // Citatul (Limited Use) rămâne în engleză și pe pagina în română: lang="en" pentru cititoarele de ecran (WCAG 3.1.2)
  if ("quote" in b) return <blockquote className="legal-quote" lang="en"><p><Rich text={b.quote} /></p></blockquote>;
  if ("table" in b) return <Table t={b.table} />;
  return <ul>{b.ul.map((li, i) => <li key={i}><Rich text={li} /></li>)}</ul>;
}

// Pe ecrane înguste rândurile devin carduri (CSS), iar eticheta coloanei apare lângă fiecare valoare. Rolurile sunt
// explicite, fiindcă `display:block` pe un <table> îi șterge semantica în unele browsere.
function Table({ t }: { t: LegalTable }) {
  return (
    <table className="legal-table" role="table">
      <caption><Rich text={t.caption} /></caption>
      <thead role="rowgroup"><tr role="row">{t.head.map((h) => <th key={h} scope="col" role="columnheader">{h}</th>)}</tr></thead>
      <tbody role="rowgroup">
        {t.rows.map((r) => (
          <tr key={r[0]} role="row">
            <th scope="row" role="rowheader"><Rich text={r[0]} /></th>
            {r.slice(1).map((c, i) => <td key={i} role="cell" data-label={t.head[i + 1]}><Rich text={c} /></td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function LegalPage({ kind, year }: { kind: LegalKind; year: number }) {
  const { t, lang } = useI18n();
  const doc = LEGAL[lang][kind];
  useDocTitle(doc.title);
  return (
    <div className="site">
      <SiteNav />
      <article className="site-wrap legal" lang={lang}>
        <Link href="/" className="back-link"><BackIcon /> {t.site.backHome}</Link>
        <div className="legal-card">
          <h1>{doc.title}</h1>
          <p className="muted legal-date">{t.site.lastUpdated(fmt(LEGAL_UPDATED, lang === "en" ? "en-US" : t.dateLocale))}</p>
          <p className="legal-intro"><Rich text={doc.intro} /></p>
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
