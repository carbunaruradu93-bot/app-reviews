// Datele juridice ale operatorului și termenele de păstrare: singurul loc de unde le iau /privacy, /terms,
// /accessibility, subsolul site-ului și emailurile de alertă. Textele paginilor sunt în lib/legal.ts (separat, ca
// să nu intre în JavaScript-ul fiecărei pagini prin subsol).
//
// ⚠ Valorile „[COMPLETAȚI: …]” sunt vizibile intenționat pe site: înlocuiește-le cu date reale înainte de merge în
// producție. Nu inventa date fiscale. Emailurile de alertă nu arată linia de identificare cât timp lipsește ceva.
import type { Lang } from "@/lib/lang";
import { CONTACT_EMAIL } from "@/lib/site-config";

type Bi = Record<Lang, string>;
const same = (v: string): Bi => ({ en: v, ro: v });
const todo = (what: string) => `[COMPLETAȚI: ${what}]`;
export const isMissing = (v: string) => v.startsWith("[COMPLETAȚI:");

export const LEGAL_ENTITY = {
  name: todo("denumirea SRL-ului"),
  cui: todo("CUI"),
  tradeRegister: todo("nr. Registrul Comerțului"),
  address: todo("sediul social"),
  // Ex. { en: "registered for VAT", ro: "plătitor de TVA" } sau { en: "not registered for VAT", ro: "neplătitor de TVA" }.
  // ⚠ /pricing spune „TVA inclus”: verifică să fie adevărat și acolo.
  vat: same(todo("statut TVA")),
};

// Aceeași adresă publică pentru contact, GDPR și securitate, până există altele separate.
// Dacă schimbi SECURITY_EMAIL, schimb-o și în public/.well-known/security.txt (un test le compară).
export const GDPR_EMAIL = CONTACT_EMAIL;
export const SECURITY_EMAIL = CONTACT_EMAIL;

// Regiunea proiectului Supabase (Project Settings → General), ex. { en: "EU (Frankfurt, Germany)", ro: "UE (Frankfurt, Germania)" }
export const DB_REGION: Bi = same(todo("regiunea proiectului Supabase"));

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
  // Depind de planurile Vercel și Supabase (ex. „1 day” / „1 zi”)
  providerLogs: same(todo("durata logurilor Vercel și Supabase")),
  backups: same(todo("durata backup-urilor Supabase")),
} satisfies Record<string, Bi>;

// Data ultimei actualizări a textelor legale (afișată pe /privacy, /terms și /accessibility)
export const LEGAL_UPDATED = "2026-12-23";

// Ce a rămas de completat (gol = gata de producție)
export function missingLegalData(): string[] {
  const values = [LEGAL_ENTITY, RETENTION].flatMap((o) => Object.values(o)).concat(DB_REGION);
  return [...new Set(values.flatMap((v) => (typeof v === "string" ? [v] : Object.values(v))).filter(isMissing))];
}

// Linia de identificare a firmei (subsol, pagini legale, emailuri)
const LABELS = {
  en: { cui: "Tax ID (CUI)", reg: "Trade Register no.", address: "Registered office" },
  ro: { cui: "CUI", reg: "Nr. Reg. Com.", address: "Sediu social" },
} as const;
export function companyLine(lang: Lang): string {
  const l = LABELS[lang], e = LEGAL_ENTITY;
  return [e.name, `${l.cui}: ${e.cui}`, `${l.reg}: ${e.tradeRegister}`, `${l.address}: ${e.address}`, e.vat[lang]].join(" · ");
}
// Aceeași linie, doar dacă e completă: un email deja trimis nu se mai poate corecta
export const completeCompanyLine = (lang: Lang): string | null => {
  const line = companyLine(lang);
  return line.includes("[COMPLETAȚI:") ? null : line;
};
