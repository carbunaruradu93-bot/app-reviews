"use client";
import { useEffect, useState } from "react";

export const initials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] ?? "").join("").toUpperCase() || "★";

type Props = {
  name: string;
  url: string | null | undefined;
  alt: string;
  /** Limitele zonei; logoul își păstrează proporțiile în interiorul lor */
  maxWidth: number;
  maxHeight: number;
  /** Ce se afișează fără logo: insigna cu inițiale sau nimic */
  fallback?: "initials" | "none";
  /** Diametrul insignei cu inițiale (implicit = maxHeight) */
  badgeSize?: number;
  className?: string;
};

/**
 * Logoul unei afaceri, în forma lui naturală: fără decupare, fără cutie. Doar în dark mode are o plăcuță albă (globals.css).
 * Zona are înălțimea fixă (maxHeight), deci pagina nu „sare” când se încarcă imaginea.
 */
export default function BusinessLogo({ name, url, alt, maxWidth, maxHeight, fallback = "initials", badgeSize, className }: Props) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);

  if (url && !broken) {
    return (
      <span className={`biz-logo${className ? ` ${className}` : ""}`} style={{ height: maxHeight, maxWidth }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- proporții arbitrare, URL extern din Storage */}
        <img src={url} alt={alt} decoding="async" draggable={false} onError={() => setBroken(true)}
          style={{ maxWidth, maxHeight, width: "auto", height: "auto", objectFit: "contain" }} />
      </span>
    );
  }
  if (fallback === "none") return null;
  const d = badgeSize ?? maxHeight;
  return (
    <span className={`badge${className ? ` ${className}` : ""}`} aria-hidden="true"
      style={{ width: d, height: d, fontSize: Math.round(d * 0.34) }}>
      {initials(name)}
    </span>
  );
}
