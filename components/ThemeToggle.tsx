"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useI18n } from "@/lib/i18n";

type Theme = "light" | "dark";

// Tema efectivă: alegerea salvată (data-theme), altfel preferința sistemului
function effectiveTheme(): Theme {
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

const MoonIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z" />
  </svg>
);
const SunIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
    <circle cx="12" cy="12" r="4.2" />
    <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4" />
  </svg>
);

// Iconița și eticheta accesibilă se schimbă prin CSS (vezi .theme-toggle în globals.css),
// deci primul render e identic pe server și client, fără „flash” de iconiță greșită.
export default function ThemeToggle() {
  const { t } = useI18n();
  const pathname = usePathname();
  const [theme, setTheme] = useState<Theme | null>(null); // doar pentru `title`, după montare

  useEffect(() => {
    setTheme(effectiveTheme());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setTheme(effectiveTheme());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Pagina clientului (/r/...) rămâne fără distrageri
  if (pathname?.startsWith("/r/")) return null;

  function toggle() {
    const next: Theme = effectiveTheme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("theme", next); } catch { /* stocare blocată: tema rămâne doar pentru sesiune */ }
    setTheme(next);
  }

  return (
    <button type="button" className="theme-toggle" onClick={toggle}
      title={theme ? (theme === "dark" ? t.themeToLight : t.themeToDark) : undefined}>
      <span className="tt-when-light"><MoonIcon /><span className="sr-only">{t.themeToDark}</span></span>
      <span className="tt-when-dark"><SunIcon /><span className="sr-only">{t.themeToLight}</span></span>
    </button>
  );
}
