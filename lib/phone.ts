// Numere de telefon lăsate de clienți (salvate doar ca cifre, 9–15). Fără importuri (testat direct).
//
// Un link wa.me / un număr „+…” se construiește DOAR când țara e sigură, ca un răspuns pe WhatsApp
// (care poate cita plângerea) să nu ajungă la un străin din altă țară:
// - 00… = prefix internațional scris explicit de client (pe /r/[slug], un „+” inițial devine „00”):
//   „0040722…” → 40722…, „0044 7911…” → 447911…
// - număr RO local: 0 + 2/3/7 + 8 cifre (mobil 07…, fix 02… / 03…) → 40…
// - număr RO cu prefix, fără „+”: 40 + 2/3/7 + 8 cifre (11 cifre)
// Orice altceva e ambiguu (ex. „3123456789” = un mobil italian fără +39, NU +31 Olanda;
// „123456789”; „07911123456” = mobil UK local): nu inventăm o țară. Panoul arată cifrele exact cum
// le-a scris clientul și sugerează adăugarea prefixului țării; linkul WhatsApp lipsește.
// Rândurile vechi, salvate înainte de conversia „+” → „00” (ex. „447911123456”), sunt tratate tot ca ambigue.

export type PhoneParse =
  | { kind: "ro" | "intl"; e164: string } // e164 = doar cifre, cu prefixul țării (fără „+”)
  | { kind: "unknown"; digits: string };

const E164 = /^[1-9][0-9]{7,14}$/;
const RO_NATIONAL = /^[237][0-9]{8}$/; // 9 cifre după 0 / după 40

export function parsePhone(raw: string): PhoneParse {
  const digits = raw.replace(/\D/g, "");
  // Un „+” păstrat în text (nu vine din baza de date, dar e explicit) înseamnă același lucru ca „00”
  const d = /^\s*\+/.test(raw) && !digits.startsWith("00") ? `00${digits}` : digits;
  if (d.startsWith("00")) {
    const intl = d.slice(2);
    if (intl.startsWith("40")) {
      return RO_NATIONAL.test(intl.slice(2)) ? { kind: "ro", e164: intl } : { kind: "unknown", digits: d };
    }
    return E164.test(intl) ? { kind: "intl", e164: intl } : { kind: "unknown", digits: d };
  }
  if (d.length === 10 && d.startsWith("0") && RO_NATIONAL.test(d.slice(1))) return { kind: "ro", e164: `40${d.slice(1)}` };
  if (d.length === 11 && d.startsWith("40") && RO_NATIONAL.test(d.slice(2))) return { kind: "ro", e164: d };
  return { kind: "unknown", digits: d };
}

// Cifrele pentru wa.me (prefixul țării, fără „+”), sau null când țara nu e sigură
export function toWhatsAppNumber(raw: string): string | null {
  const p = parsePhone(raw);
  return p.kind === "unknown" ? null : p.e164;
}

// Linkul wa.me, sau null când țara nu e sigură (apelantul arată atunci indicația „adaugă prefixul țării”)
export function whatsAppLink(raw: string, text: string): string | null {
  const n = toWhatsAppNumber(raw);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null;
}

// „+40722123456” doar când țara e sigură; altfel null
export function toE164(raw: string): string | null {
  const n = toWhatsAppNumber(raw);
  return n ? `+${n}` : null;
}

// Pentru href="tel:…" și afișare: +E.164 când e sigur, altfel cifrele exact cum le-a scris clientul
export const dialNumber = (raw: string) => toE164(raw) ?? raw.replace(/\D/g, "");
export const telHref = (raw: string) => `tel:${dialNumber(raw)}`;

// Ce introduce clientul pe /r/[slug]: doar cifre, dar un „+” la început (tastat sau lipit) devine „00”,
// ca prefixul internațional să rămână explicit (baza de date acceptă doar cifre).
export function phoneInputDigits(v: string, max: number): string {
  const intl = /^\s*\+/.test(v);
  const d = v.replace(/\D/g, "");
  return (intl && !d.startsWith("00") ? `00${d}` : d).slice(0, max);
}
