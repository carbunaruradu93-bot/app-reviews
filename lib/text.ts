// Lungimea textului în puncte de cod Unicode, ca `char_length` din Postgres și verificarea din
// app/api/feedback (nu în unități UTF-16, cum numără `.length` și `maxLength`: un emoji = 2 acolo).
export const cpLength = (s: string): number => {
  let n = 0;
  // Fiecare punct de cod e 1 unitate UTF-16, sau 2 (o pereche surogat completă)
  for (let i = 0; i < s.length; i++, n++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) i++;
    }
  }
  return n;
};

// Primele `max` puncte de cod; nu desparte niciodată o pereche surogat (emoji).
export const cpSlice = (s: string, max: number): string => {
  if (max <= 0) return "";
  if (s.length <= max) return s; // destul de scurt și în UTF-16, deci și în puncte de cod
  let out = "";
  let n = 0;
  for (const ch of s) {
    if (n++ >= max) break;
    out += ch;
  }
  return out;
};

// Mărimea unui fișier în MB cu o zecimală, rotunjită în SUS: un fișier puțin peste 2 MB
// apare „2.1 MB”, nu „2.0 MB” (care ar contrazice mesajul „maximul este 2 MB”).
export const mbCeil = (bytes: number): string => (Math.ceil((bytes / (1024 * 1024)) * 10) / 10).toFixed(1);
