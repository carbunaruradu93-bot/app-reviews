// Cardul QR de printat (app/dashboard/print, components/QrCard.tsx): stiluri, culori de accent, formate de hârtie.
// Doar în browser, fără salvare (ca restul opțiunilor de print). Fără importuri (testat direct).
//
// Culorile de accent sunt toate sigure la print: textul alb pe ele trece de 4.5:1 (WCAG AA), pentru că la „Hârtie”
// și „Culoare plină” instrucțiunile stau alb pe accent. Codul QR NU folosește niciodată accentul: negru pe alb.

// classic = „Hârtie” (întrebarea pe alb, codul pe un bloc de culoare); dark = „Culoare plină”; mono = alb-negru, fără suprafețe pline
export type Look = "classic" | "dark" | "mono";
export const LOOKS: readonly Look[] = ["classic", "dark", "mono"];
export type LogoShape = "rounded" | "circle";
export type AccentId = "coral" | "charcoal" | "emerald" | "forest" | "navy" | "burgundy" | "espresso";

export const ACCENTS: Record<AccentId, string> = {
  coral: "#cf3d1c", // coralul e-Kudos, închis cât să țină text alb
  charcoal: "#2b2f33",
  emerald: "#1f6f5c",
  forest: "#245c34",
  navy: "#1f3a6b",
  burgundy: "#7a2335",
  espresso: "#5a3a2a",
};
export const ACCENT_IDS = Object.keys(ACCENTS) as AccentId[];
export const DEFAULT_ACCENT: AccentId = "coral";
export const isAccentId = (v: unknown): v is AccentId => typeof v === "string" && Object.prototype.hasOwnProperty.call(ACCENTS, v);

// Variabilele CSS ale cardului. „Minimal alb-negru” ignoră accentul: {} lasă regulile CSS monocrome.
export function cardVars(look: Look, id: AccentId): Record<string, string> {
  return look === "mono" ? {} : { "--pc-accent": ACCENTS[isAccentId(id) ? id : DEFAULT_ACCENT] };
}

// Formatele: `page` devine @page, `copies` = câte carduri pe foaie, `size` = dimensiunea unui card (mm).
// TENT = o foaie A4 pliată la mijloc: două fețe A5 pe lat, prima întoarsă cu 180° ca să stea drept după pliere.
export type Paper = "A5" | "TENT" | "A4" | "2A5" | "4A6";
export type PaperSpec = { page: string; copies: number; size: readonly [number, number]; landscape?: boolean };
export const PAPERS: Record<Paper, PaperSpec> = {
  A5: { page: "A5 portrait", copies: 1, size: [148, 210] },
  TENT: { page: "A4 portrait", copies: 2, size: [210, 148], landscape: true },
  A4: { page: "A4 portrait", copies: 1, size: [210, 297] },
  "2A5": { page: "A4 landscape", copies: 2, size: [148, 210] },
  "4A6": { page: "A4 portrait", copies: 4, size: [105, 148] },
};
export const PAPER_IDS = Object.keys(PAPERS) as Paper[];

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
