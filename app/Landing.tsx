"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import { APP_NAME } from "@/lib/site-config";
import SiteNav, { SiteFooter, pending, useSignedIn } from "@/components/SiteNav";
import SampleCard, { CornerMark, SamplePhone } from "@/components/SampleCard";
import { siteFont } from "@/app/fonts/site-font";

export default function Landing({ year }: { year: number }) {
  const { t } = useI18n();
  const s = t.site;
  useDocTitle(`${APP_NAME} · ${t.docTitle.landing}`, true);
  const signedIn = useSignedIn();
  return (
    <div className={`site pub ${siteFont}`}>
      <SiteNav home />

      <section className="pub-wrap hero">
        <div>
          <h1>{s.heroTitle}</h1>
          <p className="lead">{s.heroText}</p>
          <div className="hero-ctas">
            <Link className={`btn${pending(signedIn)}`} href={signedIn ? "/dashboard" : "/login?mode=signup"}>
              {signedIn ? s.dashboard : s.getStarted}
            </Link>
            <a className="btn alt" href="#how-it-works">{s.seeHow}</a>
          </div>
        </div>
        {/* Cardul de pe tejghea și pagina de notare; pe telefon rămâne doar pagina de notare, la mărime reală */}
        <figure className="hero-stage">
          <SampleCard />
          <SamplePhone />
          <figcaption>{s.previewCaption}</figcaption>
        </figure>
      </section>

      <section id="how-it-works" className="sec">
        <div className="pub-wrap">
          <h2>{s.howTitle}</h2>
          <p className="sec-intro">{s.howIntro}</p>
          <ol className="steps">
            {s.how.map((x, i) => (
              <li key={i}>
                <CornerMark />
                <h3>{i + 1}. {x.h}</h3>
                <p>{x.p}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="features" className="sec">
        <div className="pub-wrap sec-side">
          <div>
            <h2>{s.featuresTitle}</h2>
            <p className="sec-intro">{s.featuresIntro}</p>
          </div>
          <ul className="rows two">
            {s.features.map((x, i) => {
              const beta = "beta" in x && x.beta;
              return (
                <li key={i} className={beta ? "wide" : undefined}>
                  <div>
                    <h3>{x.h}</h3>
                    {beta && <span className="soon beta">{s.beta}</span>}
                  </div>
                  <p>{x.p}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section id="roadmap" className="sec">
        <div className="pub-wrap sec-side">
          <div>
            <h2>{s.roadmapTitle}</h2>
            <p className="sec-intro">{s.roadmapIntro}</p>
          </div>
          <ul className="rows">
            {s.roadmap.map((x, i) => (
              <li key={i} className="wide">
                <div>
                  <h3>{x.h}</h3>
                  <span className="soon">{s.soon}</span>
                </div>
                <p>{x.p}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="pub-wrap" aria-labelledby="trust-h">
        <div className="fair">
          <h2 id="trust-h">{s.trustTitle}</h2>
          <ul>
            {s.trust.map((x, i) => <li key={i}><h3>{x.h}</h3><p>{x.p}</p></li>)}
          </ul>
        </div>
      </section>

      <SiteFooter year={year} />
    </div>
  );
}
