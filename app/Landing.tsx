"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import { APP_DOMAIN, APP_NAME } from "@/lib/site-config";
import { PLANS } from "@/lib/plans";
import SiteNav, { SiteFooter, pending, useSignedIn } from "@/components/SiteNav";
import QrCard from "@/components/QrCard";
import DemoQr from "@/components/DemoQr";
import RatingDemo, { GoogleBlock } from "@/components/RatingDemo";
import { ChatIcon, CheckIcon, MessageIcon, PhoneIcon, StarsRow } from "@/components/icons";

export default function Landing({ year }: { year: number }) {
  const { t, lang } = useI18n();
  const s = t.site;
  useDocTitle(`${APP_NAME} · ${t.docTitle.landing}`, true);
  const signedIn = useSignedIn();
  const cta = (
    <Link className={`btn${pending(signedIn)}`} href={signedIn ? "/dashboard" : "/login?mode=signup"}>
      {signedIn ? s.dashboard : s.getStarted}
    </Link>
  );
  return (
    <div className="site">
      <SiteNav home />

      {/* Cardul tipărit și pagina pe care o deschide: aceleași componente ca în produs */}
      <section className="site-wrap hero">
        <div className="hero-copy">
          <h1>{s.heroTitle}</h1>
          <p className="lead">{s.heroText}</p>
          <div className="hero-ctas">
            {cta}
            <a className="btn alt" href="#how-it-works">{s.seeHow}</a>
          </div>
        </div>
        <figure className="desk" aria-label={s.previewLabel}>
          <div className="desk-card on-paper" aria-hidden="true">
            <QrCard lang={lang} name={s.previewBiz} logoUrl={null} url={APP_DOMAIN} look="dark" headline={0} showLink showBadge={false}
              accent="espresso" logoShape="rounded" headingAs="p" qr={<DemoQr />} />
          </div>
          <RatingDemo />
          <figcaption>{s.demoHint}</figcaption>
        </figure>
      </section>

      {/* Semnătura paginii: 1★ = 5★. Aceeași invitație și același buton, unul lângă altul */}
      <section className="board on-board" aria-labelledby="trust-h">
        <div className="site-wrap trust">
          <h2 id="trust-h">{s.trustTitle}</h2>
          <div className="equal" aria-hidden="true">
            <EqualSheet value={1} />
            <span className="equal-sign" />
            <EqualSheet value={5} />
          </div>
          <ul className="trust-list">
            {s.trust.map((x, i) => <li key={i}><h3>{x.h}</h3><p className="muted">{x.p}</p></li>)}
          </ul>
        </div>
      </section>

      <section id="how-it-works" className="site-wrap how">
        <h2>{s.howTitle}</h2>
        <ol className="visit">
          {s.how.map((x, i) => (
            <li key={i}>
              <StepSheet step={i} />
              <h3>{x.h}</h3>
              <p className="muted">{x.p}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="features" className="site-wrap features">
        <div className="split-head">
          <h2>{s.featuresTitle}</h2>
          <p className="lead">{s.featuresIntro}</p>
        </div>
        <Inbox />
        <ul className="feature-rows">
          {s.features.map((x, i) => (
            <li key={i}>
              <h3>{x.h}</h3>
              <p className="muted">{x.p}</p>
              {"beta" in x && x.beta && <span className="soon beta">{s.beta}</span>}
            </li>
          ))}
        </ul>
      </section>

      <section id="roadmap" className="band">
        <div className="site-wrap roadmap">
          <div>
            <h2>{s.roadmapTitle}</h2>
            <p className="lead">{s.roadmapIntro}</p>
          </div>
          <ul>
            {s.roadmap.map((x, i) => (
              <li key={i}>
                <h3>{x.h}</h3>
                <p className="muted">{x.p}</p>
                <span className="soon">{s.soon}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="site-wrap close" aria-labelledby="close-h">
        <h2 id="close-h">{s.closeTitle}</h2>
        <div>
          <p className="lead">{s.closeText(`${PLANS.start.priceRon} ${t.pricing.currency}`)}</p>
          <div className="hero-ctas">
            {cta}
            <Link className="btn alt" href="/pricing">{s.closePricing}</Link>
          </div>
        </div>
      </section>

      <SiteFooter year={year} />
    </div>
  );
}

function EqualSheet({ value }: { value: number }) {
  const { t } = useI18n();
  return (
    <div className="equal-sheet stock on-paper">
      <StarsRow value={value} size={30} />
      <p className="equal-label">{t.ratingLabels[value - 1]}</p>
      <GoogleBlock />
    </div>
  );
}

// Fiecare pas arată bucata reală de interfață: invitația din panou, mesajul clientului, răspunsul pe WhatsApp
function StepSheet({ step }: { step: number }) {
  const { t } = useI18n();
  const s = t.site;
  const [label, text, icon, button] = ([
    [t.copyInvite, t.inviteMsg(s.previewBiz, "e-kudos.com/r/…"), <MessageIcon key="i" />, t.copyLink],
    [t.whatBetter, s.sampleMessage, null, t.sendFeedback],
    [t.replyWhatsApp, t.replyTemplate(2, s.previewBiz), <ChatIcon key="i" />, t.openWhatsApp],
  ] as const)[step] ?? [];
  return (
    <div className="step-sheet stock" aria-hidden="true">
      <p className="step-label">{label}</p>
      <p className="step-text">{text}</p>
      <span className={`btn btn-sm${step === 1 ? "" : " alt"}`}>{icon}{button}</span>
    </div>
  );
}

// Evoluția pe 14 zile din panou (scanări, note), cu cifre de exemplu: înălțimi în procente
const DAYS = [[34, 9], [46, 18], [28, 9], [58, 27], [72, 30], [84, 38], [40, 14], [36, 14], [52, 20], [62, 27], [48, 16], [78, 34], [100, 44], [50, 20]] as const;

// Panoul, cu clasele lui reale: rezultatele și două mesaje, dintre care unul rezolvat
function Inbox() {
  const { t } = useI18n();
  const s = t.site;
  const funnel: [string, number][] = [[s.previewScans, 120], [s.previewRatings, 48], [s.previewClicks, 27]];
  return (
    <figure className="inbox">
      <div className="card" aria-hidden="true">
        <p className="inbox-biz">{s.previewBiz}</p>
        <p className="inbox-range muted">{s.previewFunnel}</p>
        <div className="kpis">
          {funnel.map(([label, n]) => (
            <div key={label} className="kpi"><span className="kpi-label">{label}</span><span className="kpi-value">{n}</span></div>
          ))}
        </div>
        <div className="trend">
          {DAYS.map(([scans, ratings], i) => (
            <div key={i} className="trend-col">
              <span className="tb scans" style={{ height: `${scans}%` }} /><span className="tb ratings" style={{ height: `${ratings}%` }} />
            </div>
          ))}
        </div>
        <div className="fb bad">
          <div className="fb-head"><StarsRow value={2} /></div>
          <p className="msg">{s.sampleMessage}</p>
          <div className="fb-foot">
            <span className="pill"><PhoneIcon /> +40 700 000 000</span>
            <span className="btn alt btn-sm"><CheckIcon size={14} /> {t.markResolved}</span>
          </div>
        </div>
        <div className="fb mid resolved">
          <div className="fb-head"><StarsRow value={3} /><span className="tag"><CheckIcon size={12} /> {t.resolvedBadge}</span></div>
          <p className="msg">{s.sampleMessage2}</p>
        </div>
      </div>
      <figcaption>{s.previewNote}</figcaption>
    </figure>
  );
}
