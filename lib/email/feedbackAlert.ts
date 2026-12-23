import "server-only";
import { completeCompanyLine } from "@/lib/legal-entity";
import { APP_DOMAIN, APP_NAME } from "@/lib/site-config";
import { dialNumber, telHref, toWhatsAppNumber } from "@/lib/phone";

// E-mailul trimis proprietarului la un feedback de 1–3★ cu mesaj (app/api/notify).
// Textele stau aici, nu în lib/i18n.tsx: acela e modul de client, iar e-mailul se generează pe server.
// Limba: cea a proprietarului (lib/alert-lang.ts), altfel default_lang al afacerii, altfel RO.

export type AlertLang = "en" | "ro";

const T = {
  en: {
    subject: (stars: number, biz: string) => `New ${stars}★ feedback for ${biz}`,
    preheader: "A customer left private feedback. Reply while the visit is still fresh.",
    heading: "New private feedback",
    introA: "A customer left this feedback for",
    introB: ". Only you can see it.",
    rating: "Rating",
    message: "Message",
    received: "Received",
    phone: "Phone",
    noPhone: "Not provided",
    whatsapp: "Reply on WhatsApp",
    noCountry: "Country code missing: add it before calling or messaging.",
    cta: "Open dashboard",
    footer: (app: string) => `You get this email because you own this business on ${app}.`,
    mute: "Turn off these alerts",
    muteNote: "You can turn them back on any time from the dashboard.",
    locale: "en-GB",
  },
  ro: {
    subject: (stars: number, biz: string) => `Feedback nou de ${stars}★ pentru ${biz}`,
    preheader: "Un client a lăsat un feedback privat. Răspunde cât vizita e încă proaspătă.",
    heading: "Feedback privat nou",
    introA: "Un client a lăsat acest feedback pentru",
    introB: ". Doar tu îl vezi.",
    rating: "Nota",
    message: "Mesaj",
    received: "Primit",
    phone: "Telefon",
    noPhone: "Nu a fost lăsat",
    whatsapp: "Răspunde pe WhatsApp",
    noCountry: "Lipsește prefixul țării: adaugă-l înainte să suni sau să scrii.",
    cta: "Deschide panoul",
    footer: (app: string) => `Primești acest e-mail pentru că deții această afacere în ${app}.`,
    mute: "Oprește aceste alerte",
    muteNote: "Le poți porni din nou oricând din panou.",
    locale: "ro-RO",
  },
} as const;

// Tot textul venit de la utilizatori (nume afacere, mesaj, telefon) trece pe aici înainte de HTML.
export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Subiectul e text simplu: fără rânduri noi (antete), lungime rezonabilă
const oneLine = (s: string, max = 120) => s.replace(/[\r\n\t]+/g, " ").trim().slice(0, max);

export const isValidPhone = (p: string | null | undefined): p is string => !!p && /^[0-9]{9,15}$/.test(p);

export type AlertInput = {
  lang: AlertLang;
  businessName: string;
  rating: number;
  message: string;
  createdAt: string;
  phone: string | null;
  muteUrl?: string | null; // linkul semnat „Oprește aceste alerte” (lib/alert-mute.ts)
};

export function renderFeedbackAlert(a: AlertInput) {
  const t = T[a.lang];
  const stars = Math.min(5, Math.max(1, Math.round(a.rating)));
  const starLine = "★".repeat(stars) + "☆".repeat(5 - stars);
  const when = new Date(a.createdAt).toLocaleString(t.locale, {
    timeZone: "Europe/Bucharest", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  });
  const dashboard = `${APP_DOMAIN}/dashboard`;
  const phone = isValidPhone(a.phone) ? a.phone : null;
  // wa.me doar când țara numărului e sigură (lib/phone.ts); altfel cifrele așa cum au fost scrise + indicație
  const waNumber = phone ? toWhatsAppNumber(phone) : null;
  const wa = waNumber ? `https://wa.me/${waNumber}` : null;

  const company = completeCompanyLine(a.lang);
  const biz = escapeHtml(a.businessName);
  const msg = escapeHtml(a.message);
  const row = (label: string, valueHtml: string) =>
    `<tr><td style="padding:10px 0;border-top:1px solid #e6ebe9;color:#5b6b66;font-size:13px;width:110px;vertical-align:top">${escapeHtml(label)}</td>` +
    `<td style="padding:10px 0;border-top:1px solid #e6ebe9;color:#102028;font-size:15px;vertical-align:top">${valueHtml}</td></tr>`;

  const html = `<!doctype html><html lang="${a.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(t.heading)}</title></head>
<body style="margin:0;padding:0;background:#f3f6f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(t.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f6f5;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e1e8e5;border-radius:14px;padding:28px 24px">
<tr><td style="font-size:13px;font-weight:700;color:#1f6f5c;letter-spacing:.02em">${escapeHtml(APP_NAME)}</td></tr>
<tr><td style="padding-top:10px;font-size:21px;font-weight:700;color:#102028">${escapeHtml(t.heading)}</td></tr>
<tr><td style="padding:6px 0 16px;font-size:15px;color:#5b6b66">${escapeHtml(t.introA)} <strong style="color:#102028">${biz}</strong>${escapeHtml(t.introB)}</td></tr>
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${row(t.rating, `<span style="color:#d99a00;font-size:18px;letter-spacing:1px">${starLine}</span> <strong>${stars}/5</strong>`)}
${row(t.message, `<div style="white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere">${msg}</div>`)}
${row(t.received, escapeHtml(when))}
${row(t.phone, phone
    ? `<a href="${escapeHtml(telHref(phone))}" style="color:#102028">${escapeHtml(dialNumber(phone))}</a><br>` + (wa
      ? `<a href="${escapeHtml(wa)}" style="color:#1f6f5c;font-weight:600">${escapeHtml(t.whatsapp)}</a>`
      : `<span style="color:#5b6b66;font-size:13px">${escapeHtml(t.noCountry)}</span>`)
    : `<span style="color:#5b6b66">${escapeHtml(t.noPhone)}</span>`)}
</table></td></tr>
<tr><td style="padding-top:22px"><a href="${escapeHtml(dashboard)}" style="display:inline-block;background:#1f6f5c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:10px">${escapeHtml(t.cta)}</a></td></tr>
<tr><td style="padding-top:22px;font-size:12px;color:#5b6b66">${escapeHtml(t.footer(APP_NAME))}${a.muteUrl
    ? `<br><a href="${escapeHtml(a.muteUrl)}" style="color:#1f6f5c">${escapeHtml(t.mute)}</a>. ${escapeHtml(t.muteNote)}` : ""}${company ? `<br>${escapeHtml(company)}` : ""}</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    t.heading,
    `${t.introA} ${a.businessName}${t.introB}`,
    "",
    `${t.rating}: ${starLine} (${stars}/5)`,
    `${t.message}:`,
    a.message,
    "",
    `${t.received}: ${when}`,
    `${t.phone}: ${phone ? dialNumber(phone) : t.noPhone}`,
    ...(phone && !wa ? [t.noCountry] : []),
    ...(wa ? [`${t.whatsapp}: ${wa}`] : []),
    "",
    `${t.cta}: ${dashboard}`,
    "",
    t.footer(APP_NAME),
    ...(a.muteUrl ? [`${t.mute}: ${a.muteUrl}`, t.muteNote] : []),
    ...(company ? [company] : []),
  ].join("\n");

  return { subject: oneLine(t.subject(stars, a.businessName)), html, text };
}
