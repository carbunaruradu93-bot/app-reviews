"use client";
import { useState } from "react";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useI18n } from "@/lib/i18n";
import BusinessLogo from "@/components/BusinessLogo";
import { PrinterIcon } from "@/components/icons";

type Paper = "A5" | "A4";

export default function PrintCard({ name, logoUrl, url }: { name: string; logoUrl: string | null; url: string }) {
  const { t } = useI18n();
  const [paper, setPaper] = useState<Paper>("A5");
  const display = url.replace(/^https?:\/\//, "");

  return (
    <div className="print-page">
      {/* Formatul ales devine @page; foaia folosește unități cqw, deci se scalează pe orice format */}
      <style>{`@page { size: ${paper} portrait; margin: 0; }`}</style>

      <div className="print-toolbar no-print">
        <Link href="/dashboard" className="btn-text">← {t.printBack}</Link>
        <span className="spacer" />
        <div className="tabs" role="radiogroup" aria-label={t.paperSize}>
          {(["A5", "A4"] as const).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={paper === p} className={paper === p ? "on" : ""}
              onClick={() => setPaper(p)}>{p}</button>
          ))}
        </div>
        <button type="button" className="btn btn-sm" onClick={() => window.print()}>
          <PrinterIcon /> {t.printBtn}
        </button>
      </div>
      <p className="muted hint no-print">{t.printTip}</p>

      <article className="print-sheet" data-paper={paper} aria-label={t.printTitle}>
        <div className="print-inner">
          <div className="print-logo">
            <BusinessLogo name={name} url={logoUrl} alt={t.logoAlt(name)} maxWidth={300} maxHeight={110} fallback="none" />
          </div>
          <p className="print-name">{name}</p>
          <h1 className="print-cta">{t.printCta}</h1>
          <p className="print-cta2">{t.printCta2}</p>
          {/* Strict negru pe alb, zonă liniștită de 4 module, corecție M: scanare sigură la print */}
          <div className="print-qr">
            <QRCodeSVG value={url} size={512} level="M" marginSize={4} bgColor="#ffffff" fgColor="#000000" title={url} />
          </div>
          <p className="print-url">{display}</p>
          <p className="print-foot">{t.printFoot}</p>
        </div>
      </article>
    </div>
  );
}
