// Datele juridice ale operatorului și termenele de păstrare: singurul loc de unde le iau /privacy, /terms,
// /accessibility, subsolul site-ului și emailurile de alertă. Textele paginilor sunt în lib/legal.ts (separat, ca
// să nu intre în JavaScript-ul fiecărei pagini prin subsol).
//
// Datele de aici sunt publice (registrul comerțului). Nu inventa date fiscale: dacă ceva nu se știe, pagina o spune
// în cuvinte; un test pică dacă rămâne în cod un marcaj de completat.
import type { Lang } from "@/lib/lang";
import { CONTACT_EMAIL } from "@/lib/site-config";

type Bi = Record<Lang, string>;

export const LEGAL_ENTITY = {
  name: "CRB VALIDATIONS SRL",
  cui: "52516803",
  tradeRegister: "J2025070365004",
  address: {
    en: "Str. Nuferilor no. 5, room 1, Codlea, Brașov county, Romania",
    ro: "Str. Nuferilor nr. 5, cam. 1, Codlea, jud. Brașov, România",
  },
  // Codul special de TVA (operațiuni în UE) nu schimbă statutul și nu se afișează. Dacă firma devine plătitoare de TVA,
  // schimbă aici și textele de preț (t.pricing în lib/i18n.tsx, metadata din app/pricing/page.tsx).
  vat: { en: "not registered for VAT", ro: "neplătitor de TVA" },
} satisfies Record<string, string | Bi>;

// Aceeași adresă publică pentru contact, GDPR și securitate, până există altele separate.
// Dacă schimbi SECURITY_EMAIL, schimb-o și în public/.well-known/security.txt (un test le compară).
export const GDPR_EMAIL = CONTACT_EMAIL;
export const SECURITY_EMAIL = CONTACT_EMAIL;

// Termenele de păstrare, exact ce face codul azi: în aplicație nu există nicio ștergere automată după un termen.
export const DELETION_DAYS = 30; // și docs/ACCOUNT_DELETION.md
export const RETENTION = {
  feedback: {
    en: "while the business account is active, or until the business deletes them",
    ro: "cât timp contul afacerii este activ sau până când afacerea le șterge",
  },
  funnelEvents: { en: "while the business account is active", ro: "cât timp contul afacerii este activ" },
  alertLog: {
    en: "while the related feedback exists, at most as long as the business account is active",
    ro: "cât timp există feedbackul la care se referă, cel mult cât timp contul afacerii este activ",
  },
  deletedAccounts: {
    en: `deleted within ${DELETION_DAYS} days of the request`,
    ro: `șterse în cel mult ${DELETION_DAYS} de zile de la cerere`,
  },
  // Durata exactă depinde de planurile Vercel și Supabase; schimb-o aici când e confirmată (ex. „1 day” / „1 zi”)
  providerLogs: { en: "for a limited period set by each provider", ro: "o perioadă limitată, stabilită de fiecare furnizor" },
  backups: { en: "until they expire, on Supabase’s schedule", ro: "până expiră, după calendarul Supabase" },
} satisfies Record<string, Bi>;

// Data ultimei actualizări a textelor legale (afișată pe /privacy, /terms și /accessibility)
export const LEGAL_UPDATED = "2026-12-23";

// Linia de identificare a firmei (subsol, pagini legale, emailuri)
const LABELS = {
  en: { cui: "Tax ID (CUI)", reg: "Trade Register no.", address: "Registered office" },
  ro: { cui: "CUI", reg: "Nr. Reg. Com.", address: "Sediu social" },
} as const;
export function companyLine(lang: Lang): string {
  const l = LABELS[lang], e = LEGAL_ENTITY;
  return [e.name, `${l.cui}: ${e.cui}`, `${l.reg}: ${e.tradeRegister}`, `${l.address}: ${e.address[lang]}`, e.vat[lang]].join(" · ");
}
