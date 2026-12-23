"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import SiteNav, { SiteFooter, pending, useSignedIn } from "@/components/SiteNav";
import { CornerMark } from "@/components/SampleCard";
import { CheckIcon, ChevronIcon } from "@/components/icons";
import { siteFont } from "@/app/fonts/site-font";
import { CONTACT_EMAIL } from "@/lib/site-config";
import { EXTRA_LOCATION_RON, FEATURE_LIVE, PLANS, PLAN_ORDER, TRIAL_DAYS, type Feature, type PlanId } from "@/lib/plans";

// Prețurile și ce include fiecare plan vin din lib/plans.ts; textele din t.pricing (EN/RO).
// Un singur tabel: Pro include tot ce are Start, deci rândurile sunt funcțiile din Pro.
// Pro are în plus doar funcții „În curând” sau suport, deci are un buton de contact, nu de înscriere.
export default function Pricing({ year }: { year: number }) {
  const { t } = useI18n();
  const p = t.pricing;
  useDocTitle(t.docTitle.pricing);
  const signedIn = useSignedIn();
  const price = (n: number) => `${n} ${p.currency}`;
  const label = (f: Feature) =>
    f === "ai_drafts" ? p.aiDrafts(PLANS.pro.limits.aiDraftsPerMonth) : p.features[f];
  const mail = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(p.contactSubject)}`;

  const cell = (plan: PlanId, f: Feature) => {
    if (!PLANS[plan].features.includes(f)) return <><span aria-hidden="true">–</span><span className="sr-only">{p.notIncluded}</span></>;
    if (FEATURE_LIVE[f] === "soon") return <span className="soon">{p.soon}</span>;
    return (
      <>
        <CheckIcon size={18} /><span className="sr-only">{p.included}</span>
        {FEATURE_LIVE[f] === "beta" && <> <span className="soon beta">{p.beta}</span></>}
      </>
    );
  };

  return (
    <div className={`site pub ${siteFont}`}>
      <SiteNav />
      <div className="pub-wrap pricing">
        <Link href="/" className="back-link">← {t.site.backHome}</Link>
        <h1>{p.title}</h1>
        <p className="lead">{p.intro}</p>
        <div className="pricing-pilot"><CornerMark /><p>{p.pilotNote}</p></div>

        <div className="plans">
          <div className="plan-row plan-head">
            {PLAN_ORDER.map((plan) => (
              <section key={plan} aria-labelledby={`plan-${plan}`}>
                <h2 id={`plan-${plan}`}>{p.plans[plan].name}</h2>
                <p className="price">{price(PLANS[plan].priceRon)}</p>
                <p>{p.perMonth} · {p.finalPrice}</p>
                <p>{p.oneLocation}</p>
                <p className="plan-tagline">{p.plans[plan].tagline}</p>
              </section>
            ))}
          </div>

          <table className="plan-table">
            <caption className="sr-only">{p.tableCaption}</caption>
            <colgroup><col /><col className="plan-col" /><col className="plan-col" /></colgroup>
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">{p.tableFeature}</span></th>
                {PLAN_ORDER.map((plan) => <th key={plan} scope="col">{p.plans[plan].name}</th>)}
              </tr>
            </thead>
            <tbody>
              {PLANS.pro.features.map((f) => (
                <tr key={f}>
                  <th scope="row">{label(f)}</th>
                  {PLAN_ORDER.map((plan) => <td key={plan}>{cell(plan, f)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>

          <div className="plan-row plan-foot">
            <div>
              <Link className={`btn${pending(signedIn)}`} href={signedIn ? "/dashboard" : "/login?mode=signup"}>
                {signedIn ? p.dashboardCta : p.trialCta(TRIAL_DAYS)}
              </Link>
              <p>{p.trialNote(TRIAL_DAYS)}</p>
            </div>
            <div>
              <a className="btn alt" href={mail}>{p.proCta}</a>
              <p>{p.proNote}</p>
            </div>
          </div>
        </div>
        {/* Google Business Profile e în Beta (COMP-001): o spunem lângă planuri, nu doar printr-o etichetă */}
        <p className="pricing-beta">{p.betaNote}</p>
      </div>

      <section className="sec" aria-labelledby="extras-h">
        <div className="pub-wrap sec-side">
          <div>
            <h2 id="extras-h">{p.extrasTitle}</h2>
            <span className="soon">{p.soon}</span>
          </div>
          <div>
            <p className="extra-price">{p.extraLocation(price(EXTRA_LOCATION_RON))}</p>
            <p className="muted">{p.extraLocationNote}</p>
          </div>
        </div>
      </section>

      <section className="sec" aria-labelledby="every-h">
        <div className="pub-wrap sec-side">
          <h2 id="every-h">{p.everyPlanTitle}</h2>
          <ul className="rows checks">
            {p.everyPlan.map((x, i) => <li key={i}><CheckIcon size={18} /><span>{x}</span></li>)}
          </ul>
        </div>
      </section>

      <section className="sec" aria-labelledby="faq-h">
        <div className="pub-wrap sec-side">
          <h2 id="faq-h">{p.faqTitle}</h2>
          <div className="faq">
            {p.faq.map((x, i) => (
              <details key={i}>
                <summary>{x.q}<ChevronIcon /></summary>
                <p>{x.a.replaceAll("{days}", String(TRIAL_DAYS))}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
      <SiteFooter year={year} />
    </div>
  );
}
