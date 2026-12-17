// Număr pentru wa.me: doar cifre, cu prefix de țară.
// - 0040… / 00… → fără „00” (prefix internațional deja prezent)
// - 0xxxxxxxxx (10 cifre, număr RO local, ex. 07…) → 40xxxxxxxxx
// - 7xxxxxxxx (9 cifre, mobil RO fără 0) → 407xxxxxxxx
// Restul rămân neschimbate (se presupune că includ deja prefixul țării, ex. 4479…, 3912…).
export function toWhatsAppNumber(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.length === 10 && d.startsWith("0")) d = `40${d.slice(1)}`;
  else if (d.length === 9 && d.startsWith("7")) d = `40${d}`;
  return d;
}

export const whatsAppLink = (raw: string, text: string) =>
  `https://wa.me/${toWhatsAppNumber(raw)}?text=${encodeURIComponent(text)}`;
