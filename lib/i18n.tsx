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
  // impact & statistics
  impactTitle: "Impact & statistics",
  impactTeaser: (scans: number, pct: string) => `${scans} ${scans === 1 ? "scan" : "scans"} · ${pct} → Google`,
  impactTeaserRatings: (n: number) => `${n} ${n === 1 ? "rating" : "ratings"}`,
  impactNoActivity: "No activity yet",
  rangeLabel: "Timeframe",
  range7: "7 days",
  range30: "30 days",
  rangeAll: "All time",
  rangeNeedsMigration: "Showing all-time totals. 7- and 30-day views and daily scans appear once the latest database update (migration 005) has been run.",
  funnelTitle: "Review funnel",
  funnelScans: "QR / page scans",
  funnelRatings: "Ratings submitted",
  funnelGoogle: "Google review clicks",
  funnelPrivate: "Private feedback received",
  funnelBaseline: "baseline",
  funnelOfScans: (pct: string) => `${pct} of scans`,
  funnelOfRatings: (pct: string) => `${pct} of ratings`,
  funnelPrivateHint: "Written messages from 1–3★ ratings, sent only to you",
  funnelNoTracking: "Scan tracking isn't set up yet (migration 004), so scans and Google clicks can't be shown.",
  funnelHint: "A scan is counted once per visit. Percentages are capped at 100% (ratings from before scan tracking started can otherwise push them higher).",
  ratingsNoteLabel: "Why can ratings be higher than messages?",
  ratingsNote: "Every star rating is counted, including ratings left without a written message, so this number can be higher than the number of messages in your feedback list.",
  distTitle: "Rating distribution",
  distRow: (stars: number, count: number, pct: string) => `${stars} ${stars === 1 ? "star" : "stars"}: ${count} (${pct})`,
  distEmpty: "No ratings in this period yet.",
  trendTitle: "Last 14 days",
  trendScans: "Scans",
  trendRatings: "Ratings",
  trendTip: (date: string, scans: number | null, ratings: number) =>
    `${date}: ${scans === null ? "" : `${scans} ${scans === 1 ? "scan" : "scans"} · `}${ratings} ${ratings === 1 ? "rating" : "ratings"}`,
  trendEmpty: "No activity in the last 14 days.",
  trendRatingsOnly: "Daily scans appear after migration 005; showing ratings only.",
  insightNoScans: "No scans yet. Share your review link or print the QR card and place it where customers can easily see it.",
  insightNoRatings: (scans: number) =>
    `${scans} ${scans === 1 ? "person" : "people"} opened your page, but nobody rated yet. Try placing the QR card in a more visible spot, like the counter or on tables.`,
  insightGoogle: (ofScans: string, ofRatings: string) =>
    `${ofScans} of scans (${ofRatings} of ratings) clicked through to your Google review page, so the app is actively bringing you public reviews.`,
  insightGoogleNoScans: (ofRatings: string) =>
    `${ofRatings} of ratings clicked through to your Google review page, so the app is actively bringing you public reviews.`,
  insightPrivate: (n: number) =>
    `${n} customer ${n === 1 ? "concern was" : "concerns were"} shared with you privately, so you can follow up directly and make things right.`,
  insightNoGoogleLink: "Ratings are coming in. Add your Google review link below so happy customers can also post a review on Google.",
  insightNoClicks: (n: number) =>
    `${n} ${n === 1 ? "rating" : "ratings"} collected, no Google clicks yet. Customers who rate 4–5★ are invited to post on Google; keep sharing your QR card.`,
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

// Româna cere „de” după numerele ale căror ultime două cifre sunt 00 sau 20–99 (ex. „20 de scanări”)
const roCount = (n: number, one: string, many: string) => {
  const r = n % 100;
  return n === 1 ? `1 ${one}` : `${n} ${n !== 0 && (r === 0 || r >= 20) ? "de " : ""}${many}`;
};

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
  impactTitle: "Impact și statistici",
  impactTeaser: (scans, pct) => `${roCount(scans, "scanare", "scanări")} · ${pct} → Google`,
  impactTeaserRatings: (n) => roCount(n, "notă", "note"),
  impactNoActivity: "Nicio activitate încă",
  rangeLabel: "Perioadă",
  range7: "7 zile",
  range30: "30 zile",
  rangeAll: "Tot timpul",
  rangeNeedsMigration: "Se afișează totalurile din tot timpul. Perioadele de 7 și 30 de zile și scanările pe zile apar după ce rulezi ultima actualizare a bazei de date (migrarea 005).",
  funnelTitle: "Pâlnia recenziilor",
  funnelScans: "Scanări QR / pagină",
  funnelRatings: "Note trimise",
  funnelGoogle: "Click-uri spre recenzia Google",
  funnelPrivate: "Feedback privat primit",
  funnelBaseline: "punct de plecare",
  funnelOfScans: (pct) => `${pct} din scanări`,
  funnelOfRatings: (pct) => `${pct} din note`,
  funnelPrivateHint: "Mesaje scrise la note de 1–3★, trimise doar ție",
  funnelNoTracking: "Urmărirea scanărilor nu e activată încă (migrarea 004), așa că scanările și click-urile Google nu pot fi afișate.",
  funnelHint: "O scanare se numără o singură dată pe vizită. Procentele sunt plafonate la 100% (notele de dinainte de urmărirea scanărilor le-ar putea urca mai sus).",
  ratingsNoteLabel: "De ce pot fi mai multe note decât mesaje?",
  ratingsNote: "Se numără fiecare notă, inclusiv cele lăsate fără mesaj scris, așa că numărul poate fi mai mare decât numărul de mesaje din lista de feedback.",
  distTitle: "Distribuția notelor",
  distRow: (stars, count, pct) => `${roCount(stars, "stea", "stele")}: ${count} (${pct})`,
  distEmpty: "Nicio notă în această perioadă încă.",
  trendTitle: "Ultimele 14 zile",
  trendScans: "Scanări",
  trendRatings: "Note",
  trendTip: (date, scans, ratings) =>
    `${date}: ${scans === null ? "" : `${roCount(scans, "scanare", "scanări")} · `}${roCount(ratings, "notă", "note")}`,
  trendEmpty: "Nicio activitate în ultimele 14 zile.",
  trendRatingsOnly: "Scanările pe zile apar după migrarea 005; se afișează doar notele.",
  insightNoScans: "Nicio scanare încă. Trimite linkul de recenzie sau printează cardul QR și pune-l unde clienții îl văd ușor.",
  insightNoRatings: (scans) =>
    `${roCount(scans, "persoană a deschis", "persoane au deschis")} pagina, dar nimeni nu a dat încă o notă. Încearcă să pui cardul QR într-un loc mai vizibil, de exemplu la casă sau pe mese.`,
  insightGoogle: (ofScans, ofRatings) =>
    `${ofScans} din scanări (${ofRatings} din note) au ajuns pe pagina ta de recenzii Google, deci aplicația îți aduce activ recenzii publice.`,
  insightGoogleNoScans: (ofRatings) =>
    `${ofRatings} din note au ajuns pe pagina ta de recenzii Google, deci aplicația îți aduce activ recenzii publice.`,
  insightPrivate: (n) =>
    `${n === 1 ? "O nemulțumire a fost trimisă" : `${roCount(n, "", "nemulțumiri au fost trimise")}`} direct ție, în privat, ca să poți reveni la client și să rezolvi situația.`,
  insightNoGoogleLink: "Notele încep să vină. Adaugă mai jos linkul de recenzie Google, ca și clienții mulțumiți să poată lăsa o recenzie pe Google.",
  insightNoClicks: (n) =>
    `${n === 1 ? "O notă primită" : `${roCount(n, "", "note primite")}`}, fără click-uri Google încă. Clienții care dau 4–5★ sunt invitați să scrie pe Google; continuă să distribui cardul QR.`,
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
