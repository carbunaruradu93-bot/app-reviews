"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { dictFor, useI18n, type Lang } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import { APP_NAME } from "@/lib/site-config";
import BusinessLogo from "@/components/BusinessLogo";
import { PrinterIcon } from "@/components/icons";
import { ACCENTS, ACCENT_IDS, DEFAULT_ACCENT, cardVars, type AccentId, type Look, type LogoShape } from "@/lib/print-card";

type Paper = "A5" | "A4" | "2A5";

// Formatul ales devine @page. 2×A5 = o foaie A4 așezată orizontal cu două carduri A5 alăturate.
const PAGE: Record<Paper, string> = { A5: "A5 portrait", A4: "A4 portrait", "2A5": "A4 landscape" };

// Numele lungi primesc un corp de literă mai mic (pe trepte), ca QR-ul să nu se micșoreze
const nameSize = (name: string) => (name.length > 48 ? "xs" : name.length > 28 ? "sm" : "md");
// La fel pentru titlu: cele lungi („Cum ți s-a părut experiența?”) rămân pe un rând, ca QR-ul să fie mare
const headSize = (h: string) => ([...h].length > 22 ? "sm" : "md");

// Iconuri mici, doar contur (fără stele aurii pline: cardul nu cere o anumită notă)
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const CameraIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}>
    <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" />
  </svg>
);
const StepIcons = [
  () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" /><rect x="8" y="8" width="8" height="8" rx="1" /></svg>),
  () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}><path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" /></svg>),
  () => (<svg viewBox="0 0 24 24" aria-hidden="true" {...stroke}><path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z" /><path d="M8 10h8M8 13h5" /></svg>),
];

// Colțuri de vizor: stau în marginea cutiei, în afara SVG-ului QR (deci în afara zonei liniștite de 4 module)
function Corners() {
  return (
    <>
      {["tl", "tr", "bl", "br"].map((c) => (
        <svg key={c} className={`qc-corner ${c}`} viewBox="0 0 12 12" aria-hidden="true">
          <path d="M1 11V4a3 3 0 0 1 3-3h7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      ))}
    </>
  );
}

// Rândul de 5 stele de lângă titlu: semnal vizual „recenzii”, decorativ (nu cere o anumită notă)
const STAR_PATH = "M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z";
function StarsLine() {
  return (
    <div className="qc-stars" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => <svg key={i} viewBox="0 0 24 24"><path d={STAR_PATH} /></svg>)}
    </div>
  );
}

type CardProps = {
  copy?: boolean; lang: Lang; name: string; logoUrl: string | null; url: string; look: Look; headline: number;
  showLink: boolean; showBadge: boolean; accent: AccentId; logoShape: LogoShape;
};

function Card({ copy, lang, name, logoUrl, url, look, headline, showLink, showBadge, accent, logoShape }: CardProps) {
  // Cardul e în limba aleasă pentru card (implicit limba paginii clientului), nu în limba interfeței
  const t = dictFor(lang);
  const display = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    // A doua copie (2× A5) e identică: ascunsă pentru cititoarele de ecran
    <div className="qc" data-look={look} data-logo={logoShape} lang={lang} aria-hidden={copy || undefined}
      style={cardVars(look, accent) as React.CSSProperties}>
      <div className="qc-frame">
        <div className="qc-top">
          {logoUrl && (
            <div className="qc-logo">
              <BusinessLogo name={name} url={logoUrl} alt={t.logoAlt(name)} maxWidth={360} maxHeight={140} fallback="none" />
            </div>
          )}
          <p className="qc-name" data-size={nameSize(name)}>{name}</p>
          <StarsLine />
          <h1 className="qc-headline" data-size={headSize(t.printHeadlines[headline])}>{t.printHeadlines[headline]}</h1>
        </div>

        <div className="qc-body">
          <p className="qc-sub">{t.printCta2}</p>
          {/* Locul QR-ului ocupă înălțimea rămasă: codul e cât de mare permite cardul (max 48% din lățime),
              se micșorează puțin la nume lungi / logo rotund, dar nu iese niciodată din card */}
          <div className="qc-qrslot">
            <div className="qc-qrbox">
              <Corners />
              {/* Strict negru pe alb, zonă liniștită de 4 module, corecție M: scanare sigură la print */}
              <QRCodeSVG value={url} size={512} level="M" marginSize={4} bgColor="#ffffff" fgColor="#000000" title={url} />
              <span className="qc-pill"><CameraIcon /> {t.printScanPill}</span>
            </div>
          </div>

          <ol className="qc-steps">
            {t.printSteps.map((label, i) => {
              const Icon = StepIcons[i];
              return <li key={i}><Icon /><span>{i + 1}. {label}</span></li>;
            })}
          </ol>

          {showLink && <p className="qc-url">{display}</p>}
          <p className="qc-foot">{t.printFoot}</p>
          {showBadge && <p className="qc-badge">{t.printPowered(APP_NAME)}</p>}
        </div>
      </div>
    </div>
  );
}

export default function PrintCard({ name, logoUrl, url, bizLang }: { name: string; logoUrl: string | null; url: string; bizLang: Lang | null }) {
  const { t, lang } = useI18n();
  // Limba cardului: cea setată pentru pagina clientului; pe „Automat” urmează limba interfeței,
  // până când proprietarul alege explicit EN/RO aici.
  const [cardLangChoice, setCardLang] = useState<Lang | null>(bizLang);
  const cardLang = cardLangChoice ?? lang;
  const tc = dictFor(cardLang);
  useDocTitle(t.docTitle.print);
  const uid = useId();
  // Valori implicite fixe: server și client randează la fel (fără diferențe la hidratare)
  const [paper, setPaper] = useState<Paper>("A5");
  const [look, setLook] = useState<Look>("classic");
  const [headline, setHeadline] = useState(0);
  const [showLink, setShowLink] = useState(true);
  const [showBadge, setShowBadge] = useState(true);
  const [accent, setAccent] = useState<AccentId>(DEFAULT_ACCENT);
  const [logoShape, setLogoShape] = useState<LogoShape>("rounded");

  const papers: [Paper, string][] = [["A5", "A5"], ["A4", "A4"], ["2A5", t.paper2A5]];
  const looks: [Look, string][] = [["classic", t.lookClassic], ["dark", t.lookDark], ["mono", t.lookMono]];
  const shapes: [LogoShape, string][] = [["rounded", t.printLogoRounded], ["circle", t.printLogoCircle]];
  const card = { lang: cardLang, name, logoUrl, url, look, headline, showLink, showBadge, accent, logoShape };
  const mono = look === "mono";

  return (
    <div className="print-page">
      <style>{`@page { size: ${PAGE[paper]}; margin: 0; }`}</style>

      <div className="print-toolbar no-print">
        <div className="pt-row">
          <Link href="/dashboard" className="btn-text">← {t.printBack}</Link>
          <span className="spacer" />
          <button type="button" className="btn btn-sm" onClick={() => window.print()}>
            <PrinterIcon /> {t.printBtn}
          </button>
        </div>
        <div className="pt-controls">
          <div className="pt-field">
            <span className="pt-label" id={`${uid}-p`}>{t.paperSize}</span>
            <div className="tabs" role="radiogroup" aria-labelledby={`${uid}-p`}>
              {papers.map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={paper === k} className={paper === k ? "on" : ""}
                  onClick={() => setPaper(k)}>{label}</button>
              ))}
            </div>
          </div>
          <div className="pt-field">
            <span className="pt-label" id={`${uid}-l`}>{t.printCardLang}</span>
            <div className="tabs" role="radiogroup" aria-labelledby={`${uid}-l`}>
              {(["en", "ro"] as const).map((l) => (
                <button key={l} type="button" role="radio" aria-checked={cardLang === l} className={cardLang === l ? "on" : ""}
                  onClick={() => setCardLang(l)}>{l.toUpperCase()}</button>
              ))}
            </div>
          </div>
          <div className="pt-field">
            <span className="pt-label" id={`${uid}-s`}>{t.printStyle}</span>
            <div className="tabs" role="radiogroup" aria-labelledby={`${uid}-s`}>
              {looks.map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={look === k} className={look === k ? "on" : ""}
                  onClick={() => setLook(k)}>{label}</button>
              ))}
            </div>
          </div>
          {/* Culoarea de accent: doar pentru Clasic / Antet închis; la alb-negru rămâne vizibilă, dar oprită */}
          <div className="pt-field">
            <span className="pt-label" id={`${uid}-a`}>{t.printAccent}</span>
            <div className="pt-swatches" role="group" aria-labelledby={`${uid}-a`} aria-describedby={mono ? `${uid}-am` : undefined}
              data-off={mono || undefined}>
              {ACCENT_IDS.map((id) => (
                <button key={id} type="button" className="pt-swatch" aria-pressed={accent === id} aria-label={t.accentNames[id]}
                  title={t.accentNames[id]} disabled={mono} onClick={() => setAccent(id)}
                  style={{ "--sw": ACCENTS[id].accent } as React.CSSProperties} />
              ))}
            </div>
            {mono && <span className="pt-note" id={`${uid}-am`}>{t.printAccentMono}</span>}
          </div>
          {logoUrl && (
            <div className="pt-field">
              <span className="pt-label" id={`${uid}-o`}>{t.printLogoShape}</span>
              <div className="tabs" role="radiogroup" aria-labelledby={`${uid}-o`}>
                {shapes.map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={logoShape === k} className={logoShape === k ? "on" : ""}
                    onClick={() => setLogoShape(k)}>{label}</button>
                ))}
              </div>
              {logoShape === "circle" && <span className="pt-note">{t.printLogoCircleHint}</span>}
            </div>
          )}
          <div className="pt-field">
            <label className="pt-label" htmlFor={`${uid}-h`}>{t.printHeadlineLabel}</label>
            <select id={`${uid}-h`} className="pt-select" value={headline} onChange={(e) => setHeadline(Number(e.target.value))}>
              {tc.printHeadlines.map((h, i) => <option key={i} value={i}>{h}</option>)}
            </select>
          </div>
          <div className="pt-checks">
            <label><input type="checkbox" checked={showLink} onChange={(e) => setShowLink(e.target.checked)} /> {t.printShowLink}</label>
            <label><input type="checkbox" checked={showBadge} onChange={(e) => setShowBadge(e.target.checked)} /> {t.printShowBadge}</label>
          </div>
        </div>
        <p className="muted hint">{paper === "2A5" ? t.printTip2A5 : t.printTip}</p>
      </div>

      <article className="print-sheet" data-paper={paper} aria-label={t.printTitle}>
        <Card {...card} />
        {paper === "2A5" && <><span className="cut-guide" aria-hidden="true" /><Card {...card} copy /></>}
      </article>
    </div>
  );
}
