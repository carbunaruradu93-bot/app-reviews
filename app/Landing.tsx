"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import { APP_NAME } from "@/lib/site-config";
import SiteNav, { SiteFooter, pending, useSignedIn } from "@/components/SiteNav";
import {
  BellIcon, ChartIcon, ChatIcon, ExternalIcon, GlobeIcon, InboxIcon, LinkIcon, MessageIcon, QrIcon,
  ShieldIcon, SparkIcon, StarIcon, UserCheckIcon,
} from "@/components/icons";

// Aceeași ordine ca t.site.features / t.site.roadmap în lib/i18n.tsx
const featureIcons = [QrIcon, InboxIcon, ChartIcon, ChatIcon, BellIcon, GlobeIcon, StarIcon];
const roadmapIcons = [SparkIcon, LinkIcon];
const trustIcons = [ExternalIcon, UserCheckIcon, ShieldIcon];

export default function Landing({ year }: { year: number }) {
  const { t } = useI18n();
  const s = t.site;
  useDocTitle(`${APP_NAME} · ${t.docTitle.landing}`, true);
  const signedIn = useSignedIn();
  return (
    <div className="site">
      <SiteNav home />

      <section className="site-wrap hero">
        <div className="hero-copy">
          <p className="eyebrow">{s.heroEyebrow}</p>
          <h1>{s.heroTitle}</h1>
          <p className="hero-text">{s.heroText}</p>
          <div className="hero-ctas">
            <Link className={`btn${pending(signedIn)}`} href={signedIn ? "/dashboard" : "/login?mode=signup"}>
              {signedIn ? s.dashboard : s.getStarted}
            </Link>
            <a className="btn alt" href="#how-it-works">{s.seeHow}</a>
          </div>
        </div>
        <Preview />
      </section>

      <section id="how-it-works" className="site-wrap site-section">
        <h2>{s.howTitle}</h2>
        <p className="muted section-intro">{s.howIntro}</p>
        <ol className="steps">
          {s.how.map((x, i) => (
            <li key={i} className="site-card">
              <span className="step-num" aria-hidden="true">{i + 1}</span>
              <h3>{x.h}</h3>
              <p className="muted">{x.p}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="features" className="site-wrap site-section">
        <h2>{s.featuresTitle}</h2>
        <p className="muted section-intro">{s.featuresIntro}</p>
        <ul className="feature-grid">
          {s.features.map((x, i) => {
            const Icon = featureIcons[i] ?? QrIcon;
            return (
              <li key={i} className="site-card">
                {"beta" in x && x.beta ? (
                  <div className="card-top">
                    <span className="feature-icon"><Icon /></span>
                    <span className="soon beta">{s.beta}</span>
                  </div>
                ) : <span className="feature-icon"><Icon /></span>}
                <h3>{x.h}</h3>
                <p className="muted">{x.p}</p>
              </li>
            );
          })}
        </ul>
      </section>

      <section id="roadmap" className="site-wrap site-section">
        <h2>{s.roadmapTitle}</h2>
        <p className="muted section-intro">{s.roadmapIntro}</p>
        <ul className="feature-grid roadmap">
          {s.roadmap.map((x, i) => {
            const Icon = roadmapIcons[i] ?? SparkIcon;
            return (
              <li key={i} className="site-card">
                <div className="card-top">
                  <span className="feature-icon muted-icon"><Icon /></span>
                  <span className="soon">{s.soon}</span>
                </div>
                <h3>{x.h}</h3>
                <p className="muted">{x.p}</p>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="site-wrap site-section" aria-labelledby="trust-h">
        <div className="trust">
          <h2 id="trust-h">{s.trustTitle}</h2>
          <ul>
            {s.trust.map((x, i) => {
              const Icon = trustIcons[i] ?? ShieldIcon;
              return (
                <li key={i}>
                  <span className="feature-icon"><Icon size={20} /></span>
                  <div><h3>{x.h}</h3><p className="muted">{x.p}</p></div>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <SiteFooter year={year} />
    </div>
  );
}

// Previzualizare ilustrativă, doar HTML/CSS: pagina de notare pe mobil + un rezumat al pâlniei
function Preview() {
  const { t } = useI18n();
  const s = t.site;
  const funnel: [string, number, number][] = [[s.previewScans, 120, 100], [s.previewRatings, 48, 40], [s.previewClicks, 27, 22]];
  return (
    <figure className="preview" aria-label={s.previewLabel}>
      <span className="preview-tag">{s.previewTag}</span>
      <div className="mock-phone" aria-hidden="true">
        <span className="mock-logo">YB</span>
        <p className="mock-biz">{s.previewBiz}</p>
        <p className="mock-q">{s.previewQ}</p>
        <div className="mock-stars">
          {[1, 2, 3, 4, 5].map((n) => <StarIcon key={n} size={26} className={n <= 4 ? "on" : ""} />)}
        </div>
        <p className="mock-hint">{s.previewHint}</p>
        <span className="mock-btn"><MessageIcon size={14} /> {s.previewGoogle} <ExternalIcon size={13} /></span>
      </div>
      <div className="mock-funnel" aria-hidden="true">
        <p className="mock-funnel-h">{s.previewFunnel}</p>
        {funnel.map(([label, n, w]) => (
          <div key={label} className="mock-row">
            <span className="mock-row-top"><span>{label}</span><strong>{n}</strong></span>
            <span className="track"><span style={{ width: `${w}%` }} /></span>
          </div>
        ))}
        <p className="mock-note">{s.previewNote}</p>
      </div>
    </figure>
  );
}
