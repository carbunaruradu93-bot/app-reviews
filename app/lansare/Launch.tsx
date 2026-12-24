"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import type { Lang } from "@/lib/lang";
import type { LaunchDate } from "@/lib/prelaunch";
import { useDocTitle } from "@/components/useDocTitle";
import { StarIcon } from "@/components/icons";
import { APP_NAME, CONTACT_EMAIL } from "@/lib/site-config";
import LaunchShell, { Finder } from "./LaunchShell";

// Un ceas greșit al dispozitivului (peste un minut) e corectat după server. Măsurat o singură dată, la încărcare:
// la „Înapoi” dintr-o pagină legală, Next poate refolosi un `serverNow` vechi.
let skew: number | null = null;

function useSecondsLeft(launchAt: number, serverNow: number): number {
  const [left, setLeft] = useState(() => Math.max(0, launchAt - serverNow));
  useEffect(() => {
    if (skew === null) {
      const d = serverNow - Date.now();
      skew = Math.abs(d) > 60_000 ? d : 0;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const ms = Math.max(0, launchAt - Date.now() - (skew ?? 0));
      setLeft(ms);
      if (ms > 0) timer = setTimeout(tick, ms % 1000 || 1000); // la schimbarea secundei, fără să rămână în urmă
    };
    tick();
    return () => clearTimeout(timer);
  }, [launchAt, serverNow]);
  return Math.ceil(left / 1000);
}

export default function Launch({ launchAt, serverNow, opens, dates }: {
  launchAt: number; serverNow: number;
  /** false = poarta e forțată (PRELAUNCH_GATE=on): la zero site-ul nu se deschide, deci nu spunem „live” */
  opens: boolean;
  dates: Record<Lang, LaunchDate>;
}) {
  const { t, lang } = useI18n();
  const l = t.launch;
  useDocTitle(`${APP_NAME} · ${t.docTitle.launch}`, true);
  const s = useSecondsLeft(launchAt, serverNow);
  const counting = s > 0;
  const live = !counting && opens;
  const date = dates[lang];
  return (
    <LaunchShell footer={
      <footer className="site-wrap launch-foot">
        <nav aria-label={l.linksLabel} className="site-footer-links">
          <Link href="/privacy" prefetch={false}>{t.site.footerPrivacy}</Link>
          <Link href="/terms" prefetch={false}>{t.site.footerTerms}</Link>
          <Link href="/accessibility" prefetch={false}>{t.site.footerAccessibility}</Link>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          <Link href="/acces" prefetch={false} rel="nofollow" className="launch-internal">{l.internal}</Link>
        </nav>
      </footer>
    }>
      <section className="site-wrap launch-hero">
        <div className="hero-copy">
          <h1>
            {live ? l.live : l.title}
            {(live || counting) && <> <span className="launch-second">{live ? `${l.liveAction}.` : l.starts(date.label)}</span></>}
          </h1>
          {!live && <p className="lead">{l.lead(date.year)}</p>}
          {counting && <Countdown seconds={s} />}
          {/* Navigare completă, nu <Link>: cererea trece din nou prin middleware, fără cache-ul routerului */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          {live && <a className="btn launch-reload" href="/">{l.reload}</a>}
          <p className="sr-only" role="status">{live ? `${l.live} ${l.liveAction}.` : ""}</p>
        </div>
        {/* Cardul de pe birou: în vizor, în locul codului, stă data. Titlul o spune deja, deci cardul e decorativ */}
        <div className="launch-desk" aria-hidden="true">
          <div className="launch-card stock on-paper">
            <p className="launch-weekday">{counting ? date.weekday : APP_NAME}</p>
            <Finder>
              {counting ? <span className="launch-day" data-long={date.day.length > 1 || undefined}>{date.day}</span>
                : <span className="launch-now"><StarIcon size={48} /></span>}
            </Finder>
            <p className="launch-month">{counting ? <>{date.month} <span>{date.year}</span></> : date.year}</p>
          </div>
        </div>
      </section>
    </LaunchShell>
  );
}

function Countdown({ seconds }: { seconds: number }) {
  const { t } = useI18n();
  const parts = [Math.floor(seconds / 86_400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
  return (
    <div className="countdown" role="timer" aria-label={t.launch.timer}>
      {parts.map((n, i) => (
        <span key={i} className="countdown-part">
          {/* key = valoarea: doar cifra care se schimbă primește mica tranziție */}
          <span className="countdown-n"><span key={n}>{i ? String(n).padStart(2, "0") : n}</span></span>{" "}
          <span className="countdown-u">{t.launch.units[i][n === 1 ? 0 : 1]}</span>
        </span>
      ))}
    </div>
  );
}
