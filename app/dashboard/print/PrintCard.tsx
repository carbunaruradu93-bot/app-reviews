"use client";
import { useId, useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { dictFor, useI18n, type Lang } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import QrCard, { type QrCardProps } from "@/components/QrCard";
import { BackIcon, PrinterIcon } from "@/components/icons";
import { ACCENTS, ACCENT_IDS, DEFAULT_ACCENT, type AccentId, type Look, type LogoShape } from "@/lib/print-card";

type Paper = "A5" | "A4" | "2A5";

// Formatul ales devine @page. 2×A5 = o foaie A4 așezată orizontal cu două carduri A5 alăturate.
const PAGE: Record<Paper, string> = { A5: "A5 portrait", A4: "A4 portrait", "2A5": "A4 landscape" };

// Cardul propriu-zis stă în components/QrCard.tsx (același și pe site-ul public). Aici QR-ul vine din qrcode.react:
// strict negru pe alb, zonă liniștită de 4 module, corecție M: scanare sigură la print.
type CardProps = Omit<QrCardProps, "qr" | "headingAs">;
function Card(props: CardProps) {
  return (
    <QrCard {...props} headingAs="h1"
      qr={<QRCodeSVG value={props.url} size={512} level="M" marginSize={4} bgColor="#ffffff" fgColor="#000000" title={props.url} />} />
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
          <Link href="/dashboard" className="btn-text"><BackIcon /> {t.printBack}</Link>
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
