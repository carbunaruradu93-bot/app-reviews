"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "en" | "ro";
const STORAGE_KEY = "lang";
export const DEFAULT_LANG: Lang = "en";

const en = {
  langToggle: "Switch language",
  // login
  loginTitle: "Sign in",
  email: "Email",
  password: "Password",
  signIn: "Sign in",
  signUp: "Create account",
  signUpDone: "Account created. Check your email if confirmation is enabled, then sign in.",
  // dashboard
  createFirstBiz: "Create your first business",
  bizName: "Business name",
  create: "Create",
  summary: (n: number, avg: string, open: number) =>
    `${n} ${n === 1 ? "rating" : "ratings"} · average ${avg} · ${open} feedback to read`,
  linkAndQr: "Link and QR code",
  googleLink: "Google review link",
  googlePlaceholder: "https://g.page/r/.../review",
  saveLink: "Save link",
  linkSaved: "Link saved.",
  feedback: "Feedback",
  noFeedback: "Nothing yet. Open the link above and leave a test rating.",
  contactLabel: "Phone",
  markResolved: "Mark as resolved",
  dateLocale: "en-GB",
  // public page
  howWasVisit: (name: string) => `How was your visit to ${name}?`,
  tenSeconds: "It takes ten seconds.",
  ratingGroup: "Rating from 1 to 5",
  stars: (n: number) => `${n} ${n === 1 ? "star" : "stars"}`,
  thanks: "Thank you!",
  gladYouLiked: "We're glad you enjoyed it. A Google review helps others find us.",
  leaveGoogle: "Leave a Google review",
  sorry: "We're sorry it wasn't what you expected.",
  tellUs: "Tell us what went wrong; your message goes straight to the owner. You can also leave a public Google review at any time.",
  whatBetter: "What could we do better?",
  phoneOptional: "Phone number (optional)",
  sendFeedback: "Send feedback",
  feedbackSent: "Feedback sent. Thank you!",
  saveError: "We couldn't save your rating. Please try again.",
  phoneInvalid: "Please enter a valid phone number (9–15 digits).",
  charsLeft: (n: number) =>
    `${new Intl.NumberFormat("en-GB").format(n)} ${n === 1 ? "character" : "characters"} remaining`,
  // 404
  notFoundTitle: "Page not found",
  notFoundText: "This link doesn't exist or is no longer active.",
};

type Dict = typeof en;

const ro: Dict = {
  langToggle: "Schimbă limba",
  loginTitle: "Autentificare",
  email: "Email",
  password: "Parolă",
  signIn: "Intră în cont",
  signUp: "Creează cont",
  signUpDone: "Cont creat. Verifică emailul dacă ai confirmarea activă, apoi autentifică-te.",
  createFirstBiz: "Creează prima afacere",
  bizName: "Numele afacerii",
  create: "Creează",
  summary: (n, avg, open) =>
    `${n} ${n === 1 ? "notă" : "note"} · media ${avg} · ${open} feedback de citit`,
  linkAndQr: "Link și cod QR",
  googleLink: "Link recenzie Google",
  googlePlaceholder: "https://g.page/r/.../review",
  saveLink: "Salvează linkul",
  linkSaved: "Link salvat.",
  feedback: "Feedback",
  noFeedback: "Nimic încă. Deschide linkul de mai sus și dă o notă de test.",
  contactLabel: "Telefon",
  markResolved: "Marchează rezolvat",
  dateLocale: "ro-RO",
  howWasVisit: (name) => `Cum a fost vizita ta la ${name}?`,
  tenSeconds: "Durează zece secunde.",
  ratingGroup: "Nota de la 1 la 5",
  stars: (n) => `${n} ${n === 1 ? "stea" : "stele"}`,
  thanks: "Mulțumim!",
  gladYouLiked: "Ne bucurăm că ți-a plăcut. O recenzie pe Google îi ajută pe alții să ne găsească.",
  leaveGoogle: "Lasă recenzia pe Google",
  sorry: "Ne pare rău că nu a fost cum te așteptai.",
  tellUs: "Spune-ne ce a mers prost; mesajul ajunge direct la proprietar. Poți lăsa oricând și o recenzie publică pe Google.",
  whatBetter: "Ce putem face mai bine?",
  phoneOptional: "Număr de telefon (opțional)",
  sendFeedback: "Trimite feedbackul",
  feedbackSent: "Feedback trimis. Mulțumim!",
  saveError: "Nu am putut salva nota. Încearcă din nou.",
  phoneInvalid: "Te rugăm să introduci un număr de telefon valid (9–15 cifre).",
  // Româna cere „de” după numerele ale căror ultime două cifre sunt 00 sau 20–99
  charsLeft: (n) => {
    const r = n % 100;
    const noun = n === 1 ? "caracter rămas" : `${n !== 0 && (r === 0 || r >= 20) ? "de " : ""}caractere rămase`;
    return `${new Intl.NumberFormat("ro-RO").format(n)} ${noun}`;
  },
  notFoundTitle: "Pagina nu există",
  notFoundText: "Acest link nu există sau nu mai este activ.",
};

const dicts: Record<Lang, Dict> = { en, ro };

type Ctx = { lang: Lang; t: Dict; setLang: (l: Lang) => void };
const I18nContext = createContext<Ctx>({ lang: DEFAULT_LANG, t: en, setLang: () => {} });

export function I18nProvider({ children }: { children: ReactNode }) {
  // Prima randare (SSR + hidratare) e mereu în limba implicită; preferința salvată
  // se aplică abia după montare, ca serverul și clientul să genereze același HTML.
  const [lang, setLangState] = useState<Lang>(DEFAULT_LANG);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "ro") setLangState(saved);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(STORAGE_KEY, l); } catch {}
  };

  return <I18nContext.Provider value={{ lang, t: dicts[lang], setLang }}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);

export function LangToggle() {
  const { lang, t, setLang } = useI18n();
  return (
    <div className="lang" role="group" aria-label={t.langToggle}>
      {(["en", "ro"] as const).map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} className={lang === l ? "on" : ""}
          onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
