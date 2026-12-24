"use client";
import type { ReactNode } from "react";
import { LangToggle } from "@/lib/i18n";
import ThemeToggle from "@/components/ThemeToggle";
import BrandMark from "@/components/BrandMark";
import { StarIcon } from "@/components/icons";
import "@/app/site.css";
import "./launch.css";

// Cadrul paginilor /lansare și /acces: bara site-ului, fără meniu și fără linkuri spre pagini închise.
// Nu folosește SiteNav (care poate încărca supabase-js).
export default function LaunchShell({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="site launch">
      <header className="site-nav">
        <div className="site-wrap site-nav-in">
          <BrandMark href={null} />
          <div className="site-nav-end"><ThemeToggle /><LangToggle /></div>
        </div>
      </header>
      {children}
      {footer}
    </div>
  );
}

// Vizorul camerei peste un cod QR: trei colțuri care respiră și, în al patrulea, steaua
export function Finder({ children }: { children: ReactNode }) {
  return (
    <div className="finder">
      <span className="finder-c" /><span className="finder-c" /><span className="finder-c" />
      <span className="finder-star"><StarIcon size={48} /></span>
      {children}
    </div>
  );
}
