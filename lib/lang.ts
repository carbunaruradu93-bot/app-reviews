// Limbile site-ului și alegerea lor. Fișier fără "use client": îl folosesc și paginile de server
// (ex. /r/[slug] alege limba din Accept-Language), iar funcțiile dintr-un modul client nu pot fi apelate pe server.
export type Lang = "en" | "ro";
export const DEFAULT_LANG: Lang = "en";

export const isLang = (v: unknown): v is Lang => v === "en" || v === "ro";

// Limba preferată din antetul Accept-Language (ex. "ro-RO,ro;q=0.9,en;q=0.8"), doar dintre en/ro.
// Fără potrivire (ex. un turist german): null, iar apelantul alege implicit EN.
export function langFromAcceptLanguage(header: string | null | undefined): Lang | null {
  if (!header) return null;
  const prefs = header.split(",").map((part, i) => {
    const [tag, ...params] = part.trim().split(";");
    const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    return { base: tag.trim().toLowerCase().split("-")[0], q: q ? Number(q.slice(2)) || 0 : 1, i };
  }).filter((p) => p.q > 0 && isLang(p.base)).sort((a, b) => b.q - a.q || a.i - b.i);
  return prefs.length ? (prefs[0].base as Lang) : null;
}
