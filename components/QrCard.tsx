// Cardul QR printabil (A5): previzualizarea și printul din /dashboard/print și, ca produs real, pe site-ul public.
// Fără stare și fără qrcode.react: codul vine prin `qr`, ca site-ul public să nu încarce generatorul.
import type { ReactNode } from "react";
import { dictFor, type Lang } from "@/lib/i18n";
import { APP_NAME } from "@/lib/site-config";
import BusinessLogo from "@/components/BusinessLogo";
import { cardVars, type AccentId, type Look, type LogoShape } from "@/lib/print-card";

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

export type QrCardProps = {
  copy?: boolean; lang: Lang; name: string; logoUrl: string | null; url: string; look: Look; headline: number;
  showLink: boolean; showBadge: boolean; accent: AccentId; logoShape: LogoShape;
  qr: ReactNode;
  /** h1 pe pagina de print; p unde cardul e doar o ilustrare a produsului */
  headingAs?: "h1" | "p";
};

export default function QrCard({ copy, lang, name, logoUrl, url, look, headline, showLink, showBadge, accent, logoShape, qr, headingAs: H = "h1" }: QrCardProps) {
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
          <H className="qc-headline" data-size={headSize(t.printHeadlines[headline])}>{t.printHeadlines[headline]}</H>
        </div>

        <div className="qc-body">
          <p className="qc-sub">{t.printCta2}</p>
          {/* Locul QR-ului ocupă înălțimea rămasă: codul e cât de mare permite cardul (max 48% din lățime),
              se micșorează puțin la nume lungi / logo rotund, dar nu iese niciodată din card */}
          <div className="qc-qrslot">
            <div className="qc-qrbox">
              <Corners />
              {qr}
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
