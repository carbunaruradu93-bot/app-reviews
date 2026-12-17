// Număr pentru wa.me: doar cifre, cu prefix de țară.
// Mobile românești locale (07xxxxxxxx) → 407xxxxxxxx; 0040… → 40…; restul rămân neschimbate.
export function toWhatsAppNumber(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  else if (d.length === 10 && d.startsWith("0")) d = `40${d.slice(1)}`;
  return d;
}

export const whatsAppLink = (raw: string, text: string) =>
  `https://wa.me/${toWhatsAppNumber(raw)}?text=${encodeURIComponent(text)}`;
