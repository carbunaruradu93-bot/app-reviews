// Cardul QR printabil: previzualizarea și printul din /dashboard/print și, ca produs real, pe site-ul public.
// Fără stare și fără qrcode.react: codul vine prin `qr`, ca site-ul public să nu încarce generatorul.
// Un singur markup pentru toate stilurile și formatele; compoziția e în globals.css (.qc), în unități din card.
import type { ReactNode } from "react";
import { dictFor, type Lang } from "@/lib/i18n";
import { APP_NAME } from "@/lib/site-config";
import BusinessLogo from "@/components/BusinessLogo";
import { STAR_PATH } from "@/components/icons";
import { cardVars, type AccentId, type Look, type LogoShape } from "@/lib/print-card";

// Numele lungi primesc un corp de literă mai mic (pe trepte), ca titlul și QR-ul să-și păstreze mărimea
const nameSize = (name: string) => (name.length > 48 ? "xs" : name.length > 24 ? "sm" : "md");
// La fel pentru titlu: cele lungi („Cum ți s-a părut experiența?”) se așază pe trei rânduri mai mici
const headSize = (h: string) => ([...h].length > 22 ? "sm" : "md");

export type QrCardProps = {
  /** A doua copie de pe aceeași foaie: identică, ascunsă pentru cititoarele de ecran */
  copy?: boolean; lang: Lang; name: string; logoUrl: string | null; url: string; look: Look; headline: number;
  showLink: boolean; showBadge: boolean; accent: AccentId; logoShape: LogoShape;
  /** Cardul pe lat (fața unui cort de masă) */
  landscape?: boolean;
  qr: ReactNode;
};

export default function QrCard({ copy, lang, name, logoUrl, url, look, headline, showLink, showBadge, accent, logoShape, landscape, qr }: QrCardProps) {
  // Cardul e în limba aleasă pentru card (implicit limba paginii clientului), nu în limba interfeței
  const t = dictFor(lang);
  const ask = t.printHeadlines[headline];
  return (
    <div className="qc" data-look={look} data-logo={logoUrl ? logoShape : "none"} data-wide={landscape || undefined} lang={lang}
      aria-hidden={copy || undefined} style={cardVars(look, accent) as React.CSSProperties}>
      <div className="qc-in">
        <div className="qc-head">
          <div className="qc-brand">
            {logoUrl && (
              <div className="qc-logo">
                <BusinessLogo name={name} url={logoUrl} alt={t.logoAlt(name)} maxWidth={360} maxHeight={140} fallback="none" />
              </div>
            )}
            <p className="qc-name" data-size={nameSize(name)}>{name}</p>
          </div>
          <div className="qc-ask">
            <p className="qc-headline" data-size={headSize(ask)}>{ask}</p>
            {/* Cinci stele goale, doar contur: cardul invită la notă, nu sugerează una */}
            <div className="qc-stars" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((i) => <svg key={i} viewBox="0 0 24 24"><path d={STAR_PATH} /></svg>)}
            </div>
          </div>
        </div>
        <div className="qc-panel">
          {/* Strict negru pe alb, cu zona liniștită de 4 module în SVG: nimic nu intră în ea */}
          <div className="qc-qr">{qr}</div>
          <div className="qc-how">
            <p className="qc-scan">{t.printScan}</p>
            <p className="qc-foot">{t.printFoot}</p>
          </div>
          {(showLink || showBadge) && (
            <div className="qc-end">
              {showLink && <p className="qc-url">{url.replace(/^https?:\/\//, "").replace(/\/$/, "")}</p>}
              {showBadge && <p className="qc-badge">{t.printPowered(APP_NAME)}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
