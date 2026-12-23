"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import SiteNav, { SiteFooter, pending, useSignedIn } from "@/components/SiteNav";
import { BackIcon, CheckIcon } from "@/components/icons";
import { CONTACT_EMAIL } from "@/lib/site-config";
import {
  EXTRA_LOCATION_RON, FEATURE_LIVE, PLANS, TRIAL_DAYS, extraFeatures, type Feature, type PlanId,
} from "@/lib/plans";

// Prețurile și ce include fiecare plan vin din lib/plans.ts; textele din t.pricing (EN/RO).
// Pro conține doar funcții „În curând” sau suport, deci are un buton de contact, nu de înscriere.
export default function Pricing({ year }: { year: number }) {
  const { t } = useI18n();
  const p = t.pricing;
  useDocTitle(t.docTitle.pricing);
  const signedIn = useSignedIn();
  const price = (n: number) => `${n} ${p.currency}`;
  const figure = (n: number) => (
    <p className="price"><strong><span className="price-n">{n}</span> {p.currency}</strong> <span className="muted">{p.perMonth} · {p.finalPrice}</span></p>
  );
  const label = (plan: PlanId, f: Feature) =>
    f === "ai_drafts" ? p.aiDrafts(PLANS[plan].limits.aiDraftsPerMonth) : p.features[f];
  const mail = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(p.contactSubject)}`;

  const item = (plan: PlanId, f: Feature) => (
    <li key={f}>
      <span className="price-check" aria-hidden="true"><CheckIcon /></span>
      <span>{label(plan, f)}
        {FEATURE_LIVE[f] === "soon" && <> <span className="soon">{p.soon}</span></>}
        {FEATURE_LIVE[f] === "beta" && <> <span className="soon beta">{p.beta}</span></>}
      </span>
    </li>
  );

  return (
    <div className="site">
      <SiteNav />
      <div className="site-wrap pricing">
        <Link href="/" className="back-link"><BackIcon /> {t.site.backHome}</Link>
        <div className="price-head">
          <div>
            <h1>{p.title}</h1>
            <p className="lead">{p.intro}</p>
          </div>
          <p className="pricing-pilot">{p.pilotNote}</p>
        </div>

        <div className="price-grid">
          <section className="price-card price-start on-board" aria-labelledby="plan-start">
            <h2 id="plan-start">{p.plans.start.name}</h2>
            <p className="price-tag muted">{p.plans.start.tagline}</p>
            {figure(PLANS.start.priceRon)}
            <p className="muted price-loc">{p.oneLocation}</p>
            <ul className="price-list">
              {PLANS.start.features.map((f) => item("start", f))}
            </ul>
            <div className="price-cta">
              <Link className={`btn${pending(signedIn)}`} href={signedIn ? "/dashboard" : "/login?mode=signup"}>
                {signedIn ? p.dashboardCta : p.trialCta(TRIAL_DAYS)}
              </Link>
              <p className="muted">{p.trialNote(TRIAL_DAYS)}</p>
            </div>
          </section>

          <section className="price-card price-pro stock" aria-labelledby="plan-pro">
            <h2 id="plan-pro">{p.plans.pro.name}</h2>
            <p className="price-tag muted">{p.plans.pro.tagline}</p>
            {figure(PLANS.pro.priceRon)}
            <p className="muted price-loc">{p.oneLocation}</p>
            <p className="price-plus">{p.includesStart}</p>
            <ul className="price-list">
              {extraFeatures("pro", "start").map((f) => item("pro", f))}
            </ul>
            <div className="price-cta">
              <a className="btn alt" href={mail}>{p.proCta}</a>
              <p className="muted">{p.proNote}</p>
            </div>
          </section>

          {/* Google Business Profile e în Beta (COMP-001): o spunem lângă planuri, nu doar printr-o etichetă */}
          <p className="muted pricing-beta">{p.betaNote}</p>
        </div>

        <section className="price-extra" aria-labelledby="extras-h">
          <h2 id="extras-h">{p.extrasTitle}</h2>
          <div>
            <p className="lead">{p.extraLocation(price(EXTRA_LOCATION_RON))}</p>
            <p className="muted">{p.extraLocationNote}</p>
            <span className="soon">{p.soon}</span>
          </div>
        </section>

        <section className="price-rows" aria-labelledby="every-h">
          <h2 id="every-h">{p.everyPlanTitle}</h2>
          <ul className="price-list every">
            {p.everyPlan.map((x, i) => (
              <li key={i}><span className="price-check" aria-hidden="true"><CheckIcon /></span><span>{x}</span></li>
            ))}
          </ul>
        </section>

        <section className="price-rows" aria-labelledby="faq-h">
          <h2 id="faq-h">{p.faqTitle}</h2>
          <div className="faq">
            {p.faq.map((x, i) => (
              <details key={i}>
                <summary>{x.q}</summary>
                <p className="muted">{x.a.replaceAll("{days}", String(TRIAL_DAYS))}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
      <SiteFooter year={year} />
    </div>
  );
}
