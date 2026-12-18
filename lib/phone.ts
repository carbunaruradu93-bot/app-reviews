// Numere de telefon lăsate de clienți (salvate doar ca cifre, 9–15). Fără prefix explicit,
// presupunem România (aplicația e pentru afaceri locale din RO).
// - 0040… / 00… → fără „00” (prefix internațional deja prezent)
// - 0xxxxxxxxx (10 cifre, număr RO local: mobil 07…, fix 02… / 03…) → 40xxxxxxxxx
// - 9 cifre care încep cu 7 / 2 / 3 (număr RO fără 0: mobil sau fix) → 40…
// Restul rămân neschimbate (se presupune că includ deja prefixul țării, ex. 4479…, 3912…).
// Câmpul de pe /r/[slug] păstrează doar cifrele, deci „+40 722 …” ajunge aici ca „40722…”.
export function toWhatsAppNumber(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.length === 10 && d.startsWith("0")) d = `40${d.slice(1)}`;
  else if (d.length === 9 && /^[237]/.test(d)) d = `40${d}`;
  return d;
}

export const whatsAppLink = (raw: string, text: string) =>
  `https://wa.me/${toWhatsAppNumber(raw)}?text=${encodeURIComponent(text)}`;

// Numărul în format internațional („+40722123456”), doar când e clar: după normalizare nu mai
// începe cu 0 și are 8–15 cifre (E.164). Altfel null (ex. un număr local străin „07911…” din UK,
// a cărui țară nu o știm): atunci formează cifrele exact cum le-a scris clientul.
export function toE164(raw: string): string | null {
  const d = toWhatsAppNumber(raw);
  return /^[1-9][0-9]{7,14}$/.test(d) ? `+${d}` : null;
}

// Pentru href="tel:…" și afișare: +E.164 când e sigur, altfel cifrele brute
export const dialNumber = (raw: string) => toE164(raw) ?? raw.replace(/\D/g, "");
export const telHref = (raw: string) => `tel:${dialNumber(raw)}`;
