"use client";
import { useSelectedLayoutSegment } from "next/navigation";
import { LangToggle } from "@/lib/i18n";
import ThemeToggle from "./ThemeToggle";
import BrandMark from "./BrandMark";
import SignOutButton from "./SignOutButton";

// Bara simplă a aplicației (/dashboard, /dashboard/print, 404). Site-ul public și
// paginile de autentificare au bara lor (rădăcina .site o ascunde pe aceasta).
// Pe /r/[slug] bara e randată de pagină (fără marcă: acolo afacerea clientului e vedeta).
export default function TopBar() {
  // Segmentul randat, nu adresa: la un rewrite din middleware (/lansare la orice adresă) serverul și browserul văd același lucru
  const segment = useSelectedLayoutSegment();
  // /r/*, /lansare și /acces au bara lor (în pagină, cu limba aleasă pe server): aici nu randăm nimic
  if (segment === "r" || segment === "lansare" || segment === "acces") return null;
  const inApp = segment === "dashboard";
  return (
    <header className="top has-brand">
      <BrandMark href={inApp ? "/dashboard" : "/"} size={26} />
      <div className="top-end"><ThemeToggle /><LangToggle />{inApp && <SignOutButton />}</div>
    </header>
  );
}
