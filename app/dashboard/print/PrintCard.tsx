"use client";
import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { dictFor, useI18n, type Lang } from "@/lib/i18n";
import { useDocTitle } from "@/components/useDocTitle";
import QrCard from "@/components/QrCard";
import DemoQr from "@/components/DemoQr";
import { BackIcon, PrinterIcon } from "@/components/icons";
import {
  ACCENTS, ACCENT_IDS, DEFAULT_ACCENT, LOOKS, PAPERS, PAPER_IDS, type AccentId, type Look, type LogoShape, type Paper,
} from "@/lib/print-card";

export default function PrintCard({ name, logoUrl, url, bizLang }: { name: string; logoUrl: string | null; url: string; bizLang: Lang | null }) {
  const { t, lang } = useI18n();
  // Limba cardului: cea setată pentru pagina clientului; pe „Automat” urmează limba interfeței,
  // până când proprietarul alege explicit EN/RO aici.
  const [cardLangChoice, setCardLang] = useState<Lang | null>(bizLang);
  const cardLang = cardLangChoice ?? lang;
  useDocTitle(t.docTitle.print);
  // Valori implicite fixe: server și client randează la fel (fără diferențe la hidratare)
  const [paper, setPaper] = useState<Paper>("A5");
  const [look, setLook] = useState<Look>("classic");
  const [headline, setHeadline] = useState(0);
  const [showLink, setShowLink] = useState(true);
  const [showBadge, setShowBadge] = useState(true);
  const [accent, setAccent] = useState<AccentId>(DEFAULT_ACCENT);
  const [logoShape, setLogoShape] = useState<LogoShape>("rounded");

  const spec = PAPERS[paper];
  const mono = look === "mono";
  const card = { lang: cardLang, name, logoUrl, url, headline, showLink, showBadge, accent, logoShape };
  // Strict negru pe alb, zonă liniștită de 4 module, corecție M: scanare sigură la print
  const qr = <QRCodeSVG value={url} size={512} level="M" marginSize={4} bgColor="#ffffff" fgColor="#000000" title={url} />;
  const mm = (p: Paper) => `${PAPERS[p].size[0]} × ${PAPERS[p].size[1]} mm`;

  return (
    <div className="print-page">
      <style>{`@page { size: ${spec.page}; margin: 0; }`}</style>

      <header className="ps-head no-print">
        <Link href="/dashboard" className="ps-back"><BackIcon /> {t.printBack}</Link>
        <h1>{t.printTitle}</h1>
        <button type="button" className="btn ps-print" onClick={() => window.print()}><PrinterIcon /> {t.printBtn}</button>
      </header>

      <div className="ps-stage">
        <article className="print-sheet" data-paper={paper} aria-label={t.printTitle}>
          {Array.from({ length: spec.copies }, (_, i) => <QrCard key={i} {...card} look={look} landscape={spec.landscape} copy={i > 0} qr={qr} />)}
        </article>
        <p className="ps-caption no-print" aria-live="polite">{t.paperNames[paper]}, {mm(paper)}. {t.paperHints[paper]}</p>
      </div>

      <div className="ps-panel stock no-print">
        <Group legend={t.printStyle}>
          <div className="ps-looks">
            {LOOKS.map((k) => (
              <Option key={k} name="look" checked={look === k} onPick={() => setLook(k)}>
                {/* Miniatura e chiar cardul, cu numele și logoul afacerii; codul din ea e unul de exemplu */}
                <span className="ps-thumb" aria-hidden="true"><QrCard {...card} look={k} showBadge={false} qr={<DemoQr />} /></span>
                <span>{t.printLooks[k]}</span>
              </Option>
            ))}
          </div>
        </Group>

        <Group legend={t.printAccent} note={mono ? t.printAccentMono : t.accentNames[accent]} disabled={mono}>
          <div className="ps-swatches">
            {ACCENT_IDS.map((id) => (
              <Option key={id} name="accent" checked={accent === id} onPick={() => setAccent(id)} label={t.accentNames[id]}>
                <span className="ps-swatch" style={{ "--sw": ACCENTS[id] } as React.CSSProperties} />
              </Option>
            ))}
          </div>
        </Group>

        <Group legend={t.paperSize}>
          <div className="ps-papers">
            {PAPER_IDS.map((p) => (
              <Option key={p} name="paper" checked={paper === p} onPick={() => setPaper(p)}>
                <span className="ps-sheet" data-paper={p} aria-hidden="true">
                  {Array.from({ length: PAPERS[p].copies }, (_, i) => <i key={i} />)}
                </span>
                <span>{t.paperNames[p]}</span>
              </Option>
            ))}
          </div>
        </Group>

        <Group legend={t.printHeadlineLabel}>
          <div className="ps-asks">
            {dictFor(cardLang).printHeadlines.map((h, i) => (
              <Option key={i} name="headline" checked={headline === i} onPick={() => setHeadline(i)}><span lang={cardLang}>{h}</span></Option>
            ))}
          </div>
        </Group>

        <div className="ps-pair">
          <Group legend={t.printCardLang}>
            <div className="ps-seg">
              {(["en", "ro"] as const).map((l) => (
                <Option key={l} name="lang" checked={cardLang === l} onPick={() => setCardLang(l)}><span>{l.toUpperCase()}</span></Option>
              ))}
            </div>
          </Group>
          {logoUrl && (
            <Group legend={t.printLogoShape}>
              <div className="ps-seg">
                {([["rounded", t.printLogoRounded], ["circle", t.printLogoCircle]] as const).map(([k, label]) => (
                  <Option key={k} name="logo" checked={logoShape === k} onPick={() => setLogoShape(k)}><span>{label}</span></Option>
                ))}
              </div>
            </Group>
          )}
        </div>

        <div className="ps-group ps-switches">
          <label className="switch-row"><input type="checkbox" role="switch" checked={showLink} onChange={(e) => setShowLink(e.target.checked)} /> {t.printShowLink}</label>
          <label className="switch-row"><input type="checkbox" role="switch" checked={showBadge} onChange={(e) => setShowBadge(e.target.checked)} /> {t.printShowBadge}</label>
        </div>

        <p className="ps-tip muted">{t.printTip}</p>
      </div>
    </div>
  );
}

function Group({ legend, note, disabled, children }: { legend: string; note?: string; disabled?: boolean; children: ReactNode }) {
  return (
    <fieldset className="ps-group" disabled={disabled}>
      <legend>{legend}{note && <span className="muted">{note}</span>}</legend>
      {children}
    </fieldset>
  );
}

// Buton radio nativ (săgețile, Tab și citirea „2 din 5” vin din browser), ascuns vizual; aspectul e pe etichetă
function Option({ name, checked, onPick, label, children }: { name: string; checked: boolean; onPick: () => void; label?: string; children: ReactNode }) {
  const uid = useId();
  return (
    <label className="ps-opt" title={label}>
      <input id={uid} type="radio" name={`print-${name}`} checked={checked} onChange={onPick} aria-label={label} />
      {children}
    </label>
  );
}
