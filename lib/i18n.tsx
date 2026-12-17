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
  kpiTotal: "Total ratings",
  kpiAvg: "Average rating",
  kpiUnread: "Unread feedback",
  linkAndQr: "Link and QR code",
  googleLink: "Google review link",
  googlePlaceholder: "https://g.page/r/.../review",
  publicLink: "Public review link",
  copyLink: "Copy link",
  copied: "Copied",
  downloadQr: "Download QR (PNG)",
  qrAlt: "QR code for the review link",
  saveLink: "Save link",
  saved: "Saved",
  feedback: "Feedback",
  tabsLabel: "Filter feedback",
  tabUnread: "Unread",
  tabResolved: "Resolved",
  tabAll: "All",
  noFeedback: "Nothing yet. Open the link above and leave a test rating.",
  emptyUnread: "You're all caught up. No unread feedback.",
  emptyResolved: "Nothing resolved yet.",
  ratingOnly: "Rating only, no message",
  resolvedBadge: "Resolved",
  callPhone: (n: string) => `Call ${n}`,
  markResolved: "Mark as resolved",
  resolveError: "Couldn't mark this feedback as resolved. Please try again.",
  dateLocale: "en-GB",
  // public page
  howWasVisit: (name: string) => `How was your visit to ${name}?`,
  tenSeconds: "It takes ten seconds.",
  ratingGroup: "Rating from 1 to 5",
  stars: (n: number) => `${n} ${n === 1 ? "star" : "stars"}`,
  tapToRate: "Tap a star to rate",
  ratingLabels: ["Poor", "Fair", "Okay", "Good", "Loved it!"],
  thanks: "Thank you!",
  gladYouLiked: "We're glad you enjoyed it. A Google review helps others find us.",
  leaveGoogle: "Leave a Google review",
  sorry: "We're sorry it wasn't what you expected.",
  tellUs: "Tell us what went wrong. Your message goes straight to the owner.",
  whatBetter: "What could we do better?",
  phoneOptional: "Phone number (optional)",
  sendFeedback: "Send feedback",
  orGoogle: "Prefer to post publicly? Leave a Google review",
  sentTitle: "Thanks for your feedback!",
  sentText: "Your message went straight to the owner. We'll use it to do better.",
  saveError: "We couldn't save your rating. Please try again.",
  phoneInvalid: "Please enter a valid phone number (9–15 digits).",
  charsLeft: (n: number) =>
    `${new Intl.NumberFormat("en-GB").format(n)} ${n === 1 ? "character" : "characters"} remaining`,
  // funnel
  funnelTitle: "Review funnel",
  funnelScans: "Scans",
  funnelRatings: "Ratings",
  funnelGoogle: "Google clicks",
  funnelOfScans: (pct: string) => `${pct} of scans`,
  funnelConv: "Scans → Google",
  funnelHint: "A scan is counted once per visit. Ratings include all feedback received.",
  // share
  copyInvite: "Copy invite message",
  inviteMsg: (name: string, url: string) =>
    `Hi! Thanks for visiting ${name}. We'd love to hear how it went, it only takes 10 seconds: ${url}`,
  printCard: "Print QR card",
  // print view
  printTitle: "Printable QR card",
  printCta: "How was your visit?",
  printCta2: "Scan to share your feedback",
  printFoot: "Takes 10 seconds · no app needed",
  printBtn: "Print / Save PDF",
  printBack: "Back to dashboard",
  paperSize: "Paper size",
  printTip: "Tip: in the print dialog choose “Save as PDF” to get a file, and turn off headers and footers.",
  // WhatsApp reply
  replyWhatsApp: "Reply on WhatsApp",
  replyHint: "Edit the message, then open it in WhatsApp.",
  replyLabel: "Message",
  openWhatsApp: "Open in WhatsApp",
  resetTemplate: "Reset text",
  closeReply: "Close",
  replyTemplate: (rating: number, biz: string) => rating >= 4
    ? `Hi! Thank you so much for the ${rating} stars, it means a lot to the whole team at ${biz}. We hope to see you again soon!`
    : `Hi, this is the team at ${biz}. Thank you for taking the time to share your feedback, and we're sorry your visit didn't meet your expectations. We'd like to understand what happened and make it right. Would you be open to a quick chat here?`,
  // anti-spam
  cooldown: (s: number) => `You just sent feedback. Please wait ${s} s before sending again.`,
  honeypot: "Leave this field empty",
  // logo
  logoAlt: (name: string) => `${name} logo`,
  logoTitle: "Business logo",
  addLogo: "Add logo",
  editLogo: "Edit logo",
  logoDrop: "Drag & drop your logo here, or click to choose a file",
  logoReplace: "Drop a new file or click to replace",
  logoHint: "PNG, JPG or WebP · max 2 MB · transparent backgrounds look best",
  logoPreview: "Preview",
  logoEmpty: "No logo yet. Your initials are shown instead.",
  logoSave: "Save logo",
  logoRemove: "Remove logo",
  logoRemoved: "Logo removed",
  cancel: "Cancel",
  close: "Close",
  logoBadType: "Please choose a PNG, JPG or WebP image. SVG files aren't supported.",
  logoTooBig: (mb: string) => `This file is ${mb} MB. The maximum is 2 MB.`,
  logoUploadFail: "Upload failed. Please try again.",
  logoRemoveFail: "Couldn't remove the logo. Please try again.",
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
  kpiTotal: "Total note",
  kpiAvg: "Nota medie",
  kpiUnread: "Feedback necitit",
  linkAndQr: "Link și cod QR",
  googleLink: "Link recenzie Google",
  googlePlaceholder: "https://g.page/r/.../review",
  publicLink: "Link public pentru recenzii",
  copyLink: "Copiază linkul",
  copied: "Copiat",
  downloadQr: "Descarcă QR (PNG)",
  qrAlt: "Cod QR pentru linkul de recenzii",
  saveLink: "Salvează linkul",
  saved: "Salvat",
  feedback: "Feedback",
  tabsLabel: "Filtrează feedbackul",
  tabUnread: "Necitite",
  tabResolved: "Rezolvate",
  tabAll: "Toate",
  noFeedback: "Nimic încă. Deschide linkul de mai sus și dă o notă de test.",
  emptyUnread: "Ești la zi. Niciun feedback necitit.",
  emptyResolved: "Nimic rezolvat încă.",
  ratingOnly: "Doar notă, fără mesaj",
  resolvedBadge: "Rezolvat",
  callPhone: (n) => `Sună la ${n}`,
  markResolved: "Marchează rezolvat",
  resolveError: "Nu am putut marca feedbackul drept rezolvat. Încearcă din nou.",
  dateLocale: "ro-RO",
  howWasVisit: (name) => `Cum a fost vizita ta la ${name}?`,
  tenSeconds: "Durează zece secunde.",
  ratingGroup: "Nota de la 1 la 5",
  stars: (n) => `${n} ${n === 1 ? "stea" : "stele"}`,
  tapToRate: "Atinge o stea pentru a da o notă",
  ratingLabels: ["Slab", "Acceptabil", "Ok", "Bine", "Mi-a plăcut mult!"],
  thanks: "Mulțumim!",
  gladYouLiked: "Ne bucurăm că ți-a plăcut. O recenzie pe Google îi ajută pe alții să ne găsească.",
  leaveGoogle: "Lasă recenzia pe Google",
  sorry: "Ne pare rău că nu a fost cum te așteptai.",
  tellUs: "Spune-ne ce a mers prost. Mesajul ajunge direct la proprietar.",
  whatBetter: "Ce putem face mai bine?",
  phoneOptional: "Număr de telefon (opțional)",
  sendFeedback: "Trimite feedbackul",
  orGoogle: "Preferi să scrii public? Lasă o recenzie pe Google",
  sentTitle: "Mulțumim pentru feedback!",
  sentText: "Mesajul a ajuns direct la proprietar. Îl vom folosi ca să ne îmbunătățim.",
  saveError: "Nu am putut salva nota. Încearcă din nou.",
  phoneInvalid: "Te rugăm să introduci un număr de telefon valid (9–15 cifre).",
  // Româna cere „de” după numerele ale căror ultime două cifre sunt 00 sau 20–99
  charsLeft: (n) => {
    const r = n % 100;
    const noun = n === 1 ? "caracter rămas" : `${n !== 0 && (r === 0 || r >= 20) ? "de " : ""}caractere rămase`;
    return `${new Intl.NumberFormat("ro-RO").format(n)} ${noun}`;
  },
  funnelTitle: "Pâlnia recenziilor",
  funnelScans: "Scanări",
  funnelRatings: "Note",
  funnelGoogle: "Click-uri Google",
  funnelOfScans: (pct) => `${pct} din scanări`,
  funnelConv: "Scanări → Google",
  funnelHint: "O scanare se numără o singură dată pe vizită. Notele includ tot feedbackul primit.",
  copyInvite: "Copiază mesajul de invitație",
  inviteMsg: (name, url) =>
    `Bună! Mulțumim că ne-ai vizitat la ${name}. Ne-ar plăcea să aflăm cum a fost, durează doar 10 secunde: ${url}`,
  printCard: "Printează cardul QR",
  printTitle: "Card QR de printat",
  printCta: "Cum a fost vizita ta?",
  printCta2: "Scanează și lasă-ne o părere",
  printFoot: "Durează 10 secunde · fără aplicație",
  printBtn: "Printează / Salvează PDF",
  printBack: "Înapoi la panou",
  paperSize: "Format hârtie",
  printTip: "Sfat: în fereastra de printare alege „Salvează ca PDF” pentru un fișier și dezactivează antetul și subsolul.",
  replyWhatsApp: "Răspunde pe WhatsApp",
  replyHint: "Editează mesajul, apoi deschide-l în WhatsApp.",
  replyLabel: "Mesaj",
  openWhatsApp: "Deschide în WhatsApp",
  resetTemplate: "Resetează textul",
  closeReply: "Închide",
  replyTemplate: (rating, biz) => rating >= 4
    ? `Bună! Îți mulțumim mult pentru cele ${rating} stele, înseamnă enorm pentru toată echipa ${biz}. Sperăm să te revedem curând!`
    : `Bună ziua, vă scriem din partea echipei ${biz}. Vă mulțumim că v-ați făcut timp să ne lăsați feedback și ne pare rău că vizita nu a fost pe măsura așteptărilor. Am vrea să înțelegem ce s-a întâmplat și să îndreptăm lucrurile. Ați fi de acord să vorbim puțin aici?`,
  cooldown: (s) => `Tocmai ai trimis un feedback. Te rugăm să aștepți ${s} s înainte să trimiți din nou.`,
  honeypot: "Lasă acest câmp gol",
  logoAlt: (name) => `Logo ${name}`,
  logoTitle: "Logoul afacerii",
  addLogo: "Adaugă logo",
  editLogo: "Editează logoul",
  logoDrop: "Trage logoul aici sau apasă pentru a alege un fișier",
  logoReplace: "Trage un fișier nou sau apasă pentru a-l înlocui",
  logoHint: "PNG, JPG sau WebP · max. 2 MB · fundalul transparent arată cel mai bine",
  logoPreview: "Previzualizare",
  logoEmpty: "Niciun logo încă. Se afișează inițialele.",
  logoSave: "Salvează logoul",
  logoRemove: "Elimină logoul",
  logoRemoved: "Logo eliminat",
  cancel: "Anulează",
  close: "Închide",
  logoBadType: "Alege o imagine PNG, JPG sau WebP. Fișierele SVG nu sunt acceptate.",
  logoTooBig: (mb) => `Fișierul are ${mb} MB. Maximul este 2 MB.`,
  logoUploadFail: "Încărcarea a eșuat. Încearcă din nou.",
  logoRemoveFail: "Nu am putut elimina logoul. Încearcă din nou.",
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
    <div className="lang" role="group" aria-label={t.langToggle} data-lang={lang}>
      <span className="lang-thumb" aria-hidden="true" />
      {(["en", "ro"] as const).map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} className={lang === l ? "on" : ""}
          onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
