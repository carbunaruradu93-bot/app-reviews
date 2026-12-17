"use client";
import { usePathname } from "next/navigation";
import { LangToggle } from "@/lib/i18n";
import ThemeToggle from "./ThemeToggle";
import BrandMark from "./BrandMark";
import SignOutButton from "./SignOutButton";

// Bara simplă a aplicației (/dashboard, /dashboard/print, /r/…, 404). Site-ul public și
// paginile de autentificare au bara lor (rădăcina .site o ascunde pe aceasta).
// Pe /r/[slug] nu afișăm marca: acolo afacerea clientului e vedeta.
export default function TopBar() {
  const pathname = usePathname() ?? "";
  const showBrand = !pathname.startsWith("/r/");
  const inApp = pathname.startsWith("/dashboard");
  return (
    <header className={`top${showBrand ? " has-brand" : ""}`}>
      {showBrand && <BrandMark href={pathname.startsWith("/dashboard") ? "/dashboard" : "/"} size={26} />}
      <div className="top-end"><ThemeToggle /><LangToggle />{inApp && <SignOutButton />}</div>
    </header>
  );
}
