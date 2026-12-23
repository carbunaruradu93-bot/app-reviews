// Cardul QR de printat (app/dashboard/print): stiluri, culori de accent și forma logoului.
// Doar în browser, fără salvare (ca restul opțiunilor de print). Fără importuri (testat direct).
//
// Culorile de accent sunt toate închise, sigure la print: textul alb pe ele trece de 4.5:1 (WCAG AA),
// iar iconurile pașilor (accent pe fundalul „soft”) trec de 3:1. Codul QR NU folosește niciodată
// accentul: rămâne mereu negru pe alb.

export type Look = "classic" | "dark" | "mono";
export type LogoShape = "rounded" | "circle";
export type AccentId = "emerald" | "charcoal" | "forest" | "navy" | "burgundy" | "espresso";

export type Accent = {
  accent: string; // bara de sus (Clasic), colțuri, insigna „Scanează”, iconuri
  dark: string;   // fundalul antetului la „Antet închis” (mai închis, sub text alb)
  soft: string;   // cercul deschis din spatele iconurilor pașilor
};

export const ACCENTS: Record<AccentId, Accent> = {
  emerald:  { accent: "#1f6f5c", dark: "#173a34", soft: "#e7f2ee" }, // implicită pe cardul printat (nu urmează culorile aplicației)
  charcoal: { accent: "#2b2f33", dark: "#1b1e21", soft: "#eceef0" },
  forest:   { accent: "#245c34", dark: "#183f24", soft: "#e6efe8" },
  navy:     { accent: "#1f3a6b", dark: "#15274a", soft: "#e7ebf4" },
  burgundy: { accent: "#7a2335", dark: "#561826", soft: "#f5e9eb" },
  espresso: { accent: "#5a3a2a", dark: "#3b261c", soft: "#f2ece8" },
};
export const ACCENT_IDS = Object.keys(ACCENTS) as AccentId[];
export const DEFAULT_ACCENT: AccentId = "emerald";
export const isAccentId = (v: unknown): v is AccentId => typeof v === "string" && Object.prototype.hasOwnProperty.call(ACCENTS, v);

// Stelele de sub nume: auriu cald, sigur la print (nu galben neon); pe antetul închis, unul mai deschis
export const STAR_COLOR = { light: "#c58a17", onDark: "#e8b54a", mono: "#111111" } as const;

// Variabilele CSS ale cardului. „Minimal alb-negru” ignoră accentul: {} lasă regulile CSS monocrome.
export function cardVars(look: Look, id: AccentId): Record<string, string> {
  if (look === "mono") return {};
  const a = ACCENTS[isAccentId(id) ? id : DEFAULT_ACCENT];
  return {
    "--pc-accent": look === "dark" ? a.dark : a.accent,
    "--pc-accent-soft": a.soft,
    "--pc-star": look === "dark" ? STAR_COLOR.onDark : STAR_COLOR.light,
  };
}

// Contrast WCAG 2.x între două culori #rrggbb (1..21)
const lum = (hex: string): number => {
  const n = parseInt(hex.replace("#", ""), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
