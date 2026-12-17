"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "en" | "ro";
const STORAGE_KEY = "lang";
export const DEFAULT_LANG: Lang = "en";

const en = {
  langToggle: "Switch language",
  themeToDark: "Switch to dark mode",
  themeToLight: "Switch to light mode",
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
  glCheck: "Check link",
  glNoteGeneric: "This is the general Google Maps page. A direct review link opens your review form straight away.",
  glNoteNotGoogle: "This isn't a Google address. A direct Google review link works best.",
  glTest: "Test",
  glTestAria: "Test your Google review link (opens in a new tab)",
  glEdit: "Edit",
  glEditAria: "Edit Google review link",
  glSave: "Save",
  glSaving: "Saving…",
  glCancel: "Cancel",
  glRemove: "Remove link",
  glConfirmRemove: "Confirm remove?",
  glSavedFlash: "Saved ✓",
  glHelp: "In your Google Business Profile, choose “Ask for reviews” and copy the link (it looks like g.page/r/…/review).",
  glErrHttps: "The link must start with https:// (not http://).",
  glErrInvalid: "This doesn't look like a valid web address. Paste the full link, starting with https://",
  glErrSave: "We couldn't save the link. Please try again.",
  googleMissing: "Add your Google review link below. Until then, customers can't reach your Google review page from the rating screen.",
  creating: "Creating…",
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
  noMessage: "No message",
  listBreakdown: (u: number, r: number, n: number, all: number): string =>
    `Unread ${u} + Resolved ${r} + No message ${n} = All ${all}. Ratings without a message (star taps only) appear only under All.`,
  showingLatest: (n: number, total: number): string => `Showing the latest ${n} of ${total} ratings.`,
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
  gladYouLiked: (hasGoogle: boolean): string =>
    hasGoogle ? "We're glad you enjoyed it. A Google review helps others find us." : "We're glad you enjoyed it.",
  ratingSaved: "Rating saved ✓",
  ratingUpdated: (n: number): string => `Rating updated to ${n}★ ✓`,
  ratingSaving: "Saving…",
  changeRating: "Change rating",
  msgKept: "Your earlier message is still with the owner.",
  midTitle: "Thanks! What would have made it great?",
  midText: "Optional: your message goes straight to the owner.",
  yourMessage: "Your message",
  phoneHint: "Only used by the owner to follow up on this feedback. Never shared.",
  sending: "Sending…",
  leaveGoogle: "Leave a Google review",
  sorry: "We're sorry it wasn't what you expected.",
  tellUs: "If you'd like, tell us what went wrong. Your message goes straight to the owner.",
  whatBetter: "What could we do better?",
  phoneOptional: "Phone number (optional)",
  sendFeedback: "Send feedback",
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
    `${ofScans} of scans (${ofRatings} of ratings) clicked through to your Google review page, so the app is actively sending customers there to leave a review.`,
  insightGoogleNoScans: (ofRatings: string) =>
    `${ofRatings} of ratings clicked through to your Google review page, so the app is actively sending customers there to leave a review.`,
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
  printHeadlines: ["How was your visit?", "How was your experience?", "We value your feedback"],
  printHeadlineLabel: "Headline",
  printCta2: "Scan the code and tell us what you think",
  printScanPill: "Scan with your camera",
  printSteps: ["Scan", "Rate", "Share"],
  printFoot: "Takes ~10 seconds · No app needed",
  printPowered: (app: string) => `Powered by ${app}`,
  printStyle: "Style",
  lookClassic: "Classic",
  lookDark: "Dark header",
  lookMono: "Minimal B&W",
  paper2A5: "2× A5 on A4",
  printShowLink: "Show link",
  printShowBadge: "Show app badge",
  printTip2A5: "Two A5 cards on one landscape A4 sheet. Cut along the dashed line. In the print dialog choose landscape if asked, and turn off headers and footers.",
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
  // public site (landing, privacy, terms)
  site: {
    navLabel: "Main",
    navHow: "How it works",
    navFeatures: "Features",
    navRoadmap: "Roadmap",
    signIn: "Sign in",
    getStarted: "Get started",
    dashboard: "Dashboard",
    heroEyebrow: "For cafés, salons, clinics, shops and other local businesses",
    heroTitle: "Simple feedback collection and review management for local businesses",
    heroText: "Share a QR code or link with your logo. Customers leave a quick rating and, if they want, a private message, so you can fix problems directly. Track how many visits lead to clicks on your Google review page and reply politely, while every customer keeps open access to your public Google review page.",
    seeHow: "See how it works",
    previewLabel: "Illustrative preview of the app",
    previewTag: "Illustrative preview",
    previewBiz: "Your Business",
    previewQ: "How was your visit?",
    previewHint: "Tap a star to rate",
    previewGoogle: "Leave a Google review",
    previewFunnel: "Last 30 days",
    previewScans: "Scans",
    previewRatings: "Ratings",
    previewClicks: "Google clicks",
    previewNote: "Sample numbers for illustration only.",
    howTitle: "How it works",
    howIntro: "Three steps, no app for your customers to install.",
    how: [
      { h: "Share your QR code or link", p: "Print a ready-made A5/A4 table card, or copy a WhatsApp/SMS invite with your review link after a visit." },
      { h: "Hear every customer", p: "A fast mobile rating flow with an optional private message and phone number for direct follow-up. The public Google review link stays visible for every rating." },
      { h: "Measure impact and respond", p: "See scans, ratings and Google clicks in your dashboard, and follow up directly using polite, editable reply templates." },
    ],
    featuresTitle: "Available today",
    featuresIntro: "Everything below works in the current version.",
    features: [
      { h: "Branded QR page and print-ready card", p: "Your logo shown in its natural shape, with no forced crop. A crisp black-on-white QR code, ready to print or save as PDF." },
      { h: "Private feedback inbox", p: "Collect written concerns and optional phone numbers, filter by unread or resolved, and follow up quickly." },
      { h: "Impact and funnel analytics", p: "Scans, ratings, Google clicks, star distribution and a 14-day trend, with 7-day, 30-day and all-time views." },
      { h: "Quick WhatsApp invites and replies", p: "A copy-ready post-visit invite and an editable reply drawer, with automatic phone number formatting." },
      { h: "Bilingual by default", p: "Switch instantly between English and Romanian, on the customer page and in your dashboard." },
    ],
    roadmapTitle: "What we're building next",
    roadmapIntro: "These features are planned and not available yet.",
    soon: "Coming soon",
    roadmap: [
      { h: "AI-assisted reply drafting", p: "Polite, context-aware draft replies based on the customer's message. You always review and approve a draft before it is sent." },
      { h: "Instant email alerts", p: "Get an email as soon as low-rating feedback arrives, so you can address the issue promptly." },
      { h: "Google Business Profile integration", p: "Connect your own verified Business Profile with Google sign-in (OAuth 2.0) to read your existing public reviews and publish replies you have approved, from one dashboard. We never write or submit reviews on behalf of customers." },
    ],
    trustTitle: "Fair, transparent feedback",
    trust: [
      { h: "No review gating", p: "Every customer can reach your public Google review page, whatever rating they give." },
      { h: "You stay in control", p: "Nothing is posted or sent in your name without your approval." },
      { h: "Privacy-respecting", p: "We store only what is needed to run the service. Scan counts are anonymous, with no tracking cookies." },
    ],
    footerContact: "Contact",
    footerPrivacy: "Privacy",
    footerTerms: "Terms",
    footerSignIn: "Sign in",
    copyright: (year: number, company: string) => `© ${year} ${company}. All rights reserved.`,
    backHome: "Back to home",
    lastUpdated: (date: string) => `Last updated: ${date}`,
    legalDraft: "Starter text: to be reviewed and customized before launch.",
  },
  privacy: {
    title: "Privacy policy",
    intro: (app: string, company: string, location: string) =>
      `This policy explains what data ${app} ("we") collects and how it is used. The service is operated by ${company}, ${location}.`,
    sections: [
      { h: "Data we collect", p: [
        "Business owners: your account email address and password (the password is stored only as a secure hash by our authentication provider), plus the business profile you enter: name, Google review link and optional logo.",
        "Customers who leave a rating: the star rating and, only if they choose to, a written message and a phone number. We do not ask customers for their name or email.",
        "Anonymous usage counts: when the review page is opened or the Google review button is clicked, we record only the business, the type of event and the time. No IP address, name or tracking cookie is stored with these counts.",
        "Your browser stores your language choice and a short-lived marker that prevents counting the same visit twice. These are not used for advertising.",
      ] },
      { h: "How we use data", p: [
        "To run the service: show ratings and feedback to the business owner, let the owner follow up with customers who left a phone number, and display statistics in the dashboard.",
        "We do not sell personal data and do not use it for advertising.",
      ] },
      { h: "Where data is stored", p: [
        "Data is stored with Supabase (database, authentication and file storage) and the app is hosted on Vercel. Access is restricted so that each owner can only see the data of their own business.",
      ] },
      { h: "Retention and deletion", p: [
        "Data is kept while the account is active. Business owners can ask us to delete their account and all related data. Customers can ask for their message or phone number to be deleted, by contacting the business directly or by writing to us.",
      ] },
      { h: "Google Business Profile integration (coming soon)", p: [
        "When this feature launches, we will access Google Business Profile data only after the business owner explicitly authorizes it through Google sign-in (OAuth 2.0).",
        "This data will be used solely to display the owner's existing reviews and to publish replies the owner has approved. It will never be sold or used for advertising.",
        "Owners can revoke access at any time from their Google Account permissions settings.",
      ] },
      { h: "Your rights", p: [
        "Depending on where you live (for example under the GDPR), you may have the right to access, correct, export or delete your data, and to complain to a data protection authority.",
      ] },
    ],
    contactLabel: "Questions or requests:",
  },
  terms: {
    title: "Terms of service",
    intro: (app: string, company: string, location: string) =>
      `These terms apply to the use of ${app}, operated by ${company}, ${location}. By creating an account you agree to them.`,
    sections: [
      { h: "The service", p: [
        "The service lets businesses collect customer ratings and private feedback through a QR code or link, view statistics, and prepare replies. Features may change as the product develops.",
      ] },
      { h: "Acceptable use", p: [
        "Do not create fake, paid or manipulated reviews, and do not offer incentives in exchange for positive reviews.",
        "Do not use the service to send spam or unsolicited messages, or to collect data for purposes unrelated to customer feedback.",
        "Do not prevent or discourage customers from leaving public reviews on Google.",
        "We may suspend accounts that break these rules.",
      ] },
      { h: "Your responsibility", p: [
        "You are responsible for the content of your business profile and for every reply or message you approve or send, including replies prepared with templates or AI-assisted drafts.",
        "Contact customers only for follow-up on their feedback, and respect their privacy.",
      ] },
      { h: "Limitation of liability", p: [
        "[Placeholder: limitation of liability, warranty disclaimer and governing law, to be completed with legal advice.]",
      ] },
      { h: "Changes", p: [
        "We may update these terms. Significant changes will be announced in the app or by email.",
      ] },
    ],
    contactLabel: "Contact:",
  },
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
  themeToDark: "Treceți la modul întunecat",
  themeToLight: "Treceți la modul luminos",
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
  glCheck: "Verifică linkul",
  glNoteGeneric: "Acesta e linkul general Google Maps. Un link direct de recenzie deschide imediat formularul de recenzie.",
  glNoteNotGoogle: "Aceasta nu e o adresă Google. Un link direct de recenzie Google funcționează cel mai bine.",
  glTest: "Testează",
  glTestAria: "Testează linkul de recenzie Google (se deschide într-o filă nouă)",
  glEdit: "Modifică",
  glEditAria: "Modifică linkul de recenzie Google",
  glSave: "Salvează",
  glSaving: "Se salvează…",
  glCancel: "Anulează",
  glRemove: "Șterge linkul",
  glConfirmRemove: "Confirmi ștergerea?",
  glSavedFlash: "Salvat ✓",
  glHelp: "În Profilul Companiei pe Google, alege „Cere recenzii” și copiază linkul (arată ca g.page/r/…/review).",
  glErrHttps: "Linkul trebuie să înceapă cu https:// (nu http://).",
  glErrInvalid: "Aceasta nu pare o adresă web validă. Lipește linkul complet, care începe cu https://",
  glErrSave: "Nu am putut salva linkul. Încearcă din nou.",
  googleMissing: "Adaugă mai jos linkul de recenzie Google. Până atunci, clienții nu pot ajunge la pagina ta de recenzii Google din ecranul de notare.",
  creating: "Se creează…",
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
  noMessage: "Fără mesaj",
  listBreakdown: (u: number, r: number, n: number, all: number): string =>
    `Necitite ${u} + Rezolvate ${r} + Fără mesaj ${n} = Toate ${all}. Notele fără mesaj (doar stele) apar doar în Toate.`,
  showingLatest: (n: number, total: number): string => `Se afișează cele mai recente ${n} din ${total}.`,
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
  gladYouLiked: (hasGoogle) =>
    hasGoogle ? "Ne bucurăm că ți-a plăcut. O recenzie pe Google îi ajută pe alții să ne găsească." : "Ne bucurăm că ți-a plăcut.",
  ratingSaved: "Nota a fost salvată ✓",
  ratingUpdated: (n: number): string => `Nota a fost actualizată la ${n}★ ✓`,
  ratingSaving: "Se salvează…",
  changeRating: "Modifică nota",
  msgKept: "Mesajul trimis mai devreme a rămas la proprietar.",
  midTitle: "Mulțumim! Ce ar fi făcut vizita excelentă?",
  midText: "Opțional: mesajul ajunge direct la proprietar.",
  yourMessage: "Mesajul tău",
  phoneHint: "Folosit doar de proprietar ca să revină la tine în legătură cu acest feedback. Nu este distribuit.",
  sending: "Se trimite…",
  leaveGoogle: "Lasă o recenzie pe Google",
  sorry: "Ne pare rău că nu a fost cum te așteptai.",
  tellUs: "Dacă vrei, spune-ne ce a mers prost. Mesajul ajunge direct la proprietar.",
  whatBetter: "Ce putem face mai bine?",
  phoneOptional: "Număr de telefon (opțional)",
  sendFeedback: "Trimite feedbackul",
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
  range30: "30 de zile",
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
    `${ofScans} din scanări (${ofRatings} din note) au ajuns pe pagina ta de recenzii Google, deci aplicația îi trimite activ pe clienți acolo ca să lase o recenzie.`,
  insightGoogleNoScans: (ofRatings) =>
    `${ofRatings} din note au ajuns pe pagina ta de recenzii Google, deci aplicația îi trimite activ pe clienți acolo ca să lase o recenzie.`,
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
  printHeadlines: ["Cum a fost vizita ta?", "Cum ți s-a părut experiența?", "Părerea ta contează"],
  printHeadlineLabel: "Titlu",
  printCta2: "Scanează codul și spune-ne ce crezi",
  printScanPill: "Scanează cu camera",
  printSteps: ["Scanează", "Evaluează", "Trimite"],
  printFoot: "Durează ~10 secunde · Fără aplicație",
  printPowered: (app) => `Oferit de ${app}`,
  printStyle: "Stil",
  lookClassic: "Clasic",
  lookDark: "Antet închis",
  lookMono: "Minimal alb-negru",
  paper2A5: "2× A5 pe A4",
  printShowLink: "Arată linkul",
  printShowBadge: "Arată insigna aplicației",
  printTip2A5: "Două carduri A5 pe o foaie A4 orizontală. Taie pe linia punctată. În fereastra de printare alege orientarea „peisaj” dacă ți se cere și dezactivează antetul și subsolul.",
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
  site: {
    navLabel: "Principal",
    navHow: "Cum funcționează",
    navFeatures: "Funcții",
    navRoadmap: "Ce urmează",
    signIn: "Autentificare",
    getStarted: "Începe acum",
    dashboard: "Panou",
    heroEyebrow: "Pentru cafenele, saloane, clinici, magazine și alte afaceri locale",
    heroTitle: "Colectare simplă de feedback și gestionare de recenzii pentru afaceri locale",
    heroText: "Distribui un cod QR sau un link cu logoul tău. Clienții lasă rapid o notă și, dacă vor, un mesaj privat, ca să poți rezolva problemele direct. Vezi câte vizite ajung pe pagina ta de recenzii Google și răspunde politicos, iar fiecare client păstrează acces liber la pagina ta publică de recenzii Google.",
    seeHow: "Vezi cum funcționează",
    previewLabel: "Previzualizare ilustrativă a aplicației",
    previewTag: "Previzualizare ilustrativă",
    previewBiz: "Afacerea ta",
    previewQ: "Cum a fost vizita ta?",
    previewHint: "Atinge o stea pentru a da o notă",
    previewGoogle: "Lasă o recenzie pe Google",
    previewFunnel: "Ultimele 30 de zile",
    previewScans: "Scanări",
    previewRatings: "Note",
    previewClicks: "Click-uri Google",
    previewNote: "Cifre de exemplu, doar pentru ilustrare.",
    howTitle: "Cum funcționează",
    howIntro: "Trei pași, fără aplicație de instalat pentru clienți.",
    how: [
      { h: "Distribui codul QR sau linkul", p: "Printează un card de masă A5/A4 gata făcut sau copiază o invitație pe WhatsApp/SMS cu linkul de recenzie după vizită." },
      { h: "Ascultă fiecare client", p: "Un formular rapid pe mobil, cu mesaj privat și număr de telefon opționale pentru a reveni direct. Linkul public de recenzie Google rămâne vizibil la orice notă." },
      { h: "Măsoară impactul și răspunde", p: "Vezi scanările, notele și click-urile Google în panou și revino la clienți cu șabloane de răspuns politicoase, pe care le poți edita." },
    ],
    featuresTitle: "Disponibil acum",
    featuresIntro: "Tot ce e mai jos funcționează în versiunea actuală.",
    features: [
      { h: "Pagină QR cu brandul tău și card de printat", p: "Logoul apare în forma lui naturală, fără decupare forțată. Cod QR clar, negru pe alb, gata de printat sau salvat ca PDF." },
      { h: "Inbox de feedback privat", p: "Primești nemulțumirile scrise și numerele de telefon opționale, filtrezi după necitite sau rezolvate și revii rapid." },
      { h: "Statistici de impact și pâlnie", p: "Scanări, note, click-uri Google, distribuția notelor și evoluția pe 14 zile, pe 7 zile, 30 de zile sau tot timpul." },
      { h: "Invitații și răspunsuri rapide pe WhatsApp", p: "O invitație gata de copiat după vizită și un panou de răspuns editabil, cu formatarea automată a numărului de telefon." },
      { h: "Bilingv din start", p: "Treci instant între engleză și română, atât pe pagina clientului, cât și în panoul tău." },
    ],
    roadmapTitle: "La ce lucrăm în continuare",
    roadmapIntro: "Aceste funcții sunt planificate și nu sunt încă disponibile.",
    soon: "În curând",
    roadmap: [
      { h: "Răspunsuri redactate cu ajutorul AI", p: "Propuneri de răspuns politicoase, adaptate mesajului clientului. Tu verifici și aprobi mereu propunerea înainte să fie trimisă." },
      { h: "Alerte instant pe email", p: "Primești un email imediat ce sosește un feedback cu notă mică, ca să poți rezolva problema la timp." },
      { h: "Integrare cu Google Business Profile", p: "Conectezi propriul profil de companie verificat prin autentificare Google (OAuth 2.0), ca să citești recenziile publice existente și să publici răspunsurile aprobate de tine, dintr-un singur panou. Nu scriem și nu trimitem niciodată recenzii în numele clienților." },
    ],
    trustTitle: "Feedback corect și transparent",
    trust: [
      { h: "Fără filtrarea recenziilor", p: "Orice client poate ajunge la pagina ta publică de recenzii Google, indiferent de nota pe care o dă." },
      { h: "Tu decizi", p: "Nimic nu este publicat sau trimis în numele tău fără aprobarea ta." },
      { h: "Respectăm confidențialitatea", p: "Păstrăm doar ce e necesar pentru funcționarea serviciului. Scanările sunt numărate anonim, fără cookie-uri de urmărire." },
    ],
    footerContact: "Contact",
    footerPrivacy: "Confidențialitate",
    footerTerms: "Termeni",
    footerSignIn: "Autentificare",
    copyright: (year, company) => `© ${year} ${company}. Toate drepturile rezervate.`,
    backHome: "Înapoi la pagina principală",
    lastUpdated: (date) => `Ultima actualizare: ${date}`,
    legalDraft: "Text de pornire: trebuie revizuit și adaptat înainte de lansare.",
  },
  privacy: {
    title: "Politica de confidențialitate",
    intro: (app, company, location) =>
      `Această politică explică ce date colectează ${app} („noi”) și cum sunt folosite. Serviciul este operat de ${company}, ${location}.`,
    sections: [
      { h: "Ce date colectăm", p: [
        "Proprietarii de afaceri: adresa de email a contului și parola (parola este păstrată doar sub formă de hash securizat de furnizorul de autentificare), plus profilul afacerii introdus de tine: nume, link de recenzie Google și logo opțional.",
        "Clienții care lasă o notă: nota în stele și, doar dacă aleg, un mesaj scris și un număr de telefon. Nu cerem clienților numele sau adresa de email.",
        "Numărători anonime de utilizare: când pagina de recenzie este deschisă sau butonul de recenzie Google este apăsat, înregistrăm doar afacerea, tipul evenimentului și ora. Nu se păstrează adresa IP, numele sau vreun cookie de urmărire.",
        "Browserul tău păstrează limba aleasă și un marcaj de scurtă durată care împiedică numărarea de două ori a aceleiași vizite. Acestea nu sunt folosite pentru publicitate.",
      ] },
      { h: "Cum folosim datele", p: [
        "Pentru funcționarea serviciului: afișăm notele și feedbackul proprietarului afacerii, îi permitem să revină la clienții care au lăsat un număr de telefon și afișăm statistici în panou.",
        "Nu vindem date personale și nu le folosim pentru publicitate.",
      ] },
      { h: "Unde sunt stocate datele", p: [
        "Datele sunt stocate la Supabase (bază de date, autentificare și stocare de fișiere), iar aplicația este găzduită pe Vercel. Accesul este restricționat astfel încât fiecare proprietar vede doar datele propriei afaceri.",
      ] },
      { h: "Păstrare și ștergere", p: [
        "Datele sunt păstrate cât timp contul este activ. Proprietarii pot cere ștergerea contului și a tuturor datelor asociate. Clienții pot cere ștergerea mesajului sau a numărului de telefon, contactând direct afacerea sau scriindu-ne.",
      ] },
      { h: "Integrarea cu Google Business Profile (în curând)", p: [
        "Când această funcție va fi lansată, vom accesa datele Google Business Profile doar după ce proprietarul afacerii autorizează explicit acest lucru prin autentificarea Google (OAuth 2.0).",
        "Aceste date vor fi folosite exclusiv pentru afișarea recenziilor existente ale proprietarului și pentru publicarea răspunsurilor aprobate de acesta. Nu vor fi vândute și nu vor fi folosite pentru publicitate.",
        "Proprietarii pot revoca accesul oricând din setările de permisiuni ale contului Google.",
      ] },
      { h: "Drepturile tale", p: [
        "În funcție de locul în care te afli (de exemplu, conform GDPR), poți avea dreptul de a accesa, corecta, exporta sau șterge datele tale și de a depune o plângere la o autoritate de protecție a datelor.",
      ] },
    ],
    contactLabel: "Întrebări sau cereri:",
  },
  terms: {
    title: "Termeni și condiții",
    intro: (app, company, location) =>
      `Acești termeni se aplică utilizării ${app}, operat de ${company}, ${location}. Prin crearea unui cont ești de acord cu ei.`,
    sections: [
      { h: "Serviciul", p: [
        "Serviciul permite afacerilor să colecteze note și feedback privat de la clienți printr-un cod QR sau un link, să vadă statistici și să pregătească răspunsuri. Funcțiile se pot schimba pe măsură ce produsul evoluează.",
      ] },
      { h: "Utilizare acceptabilă", p: [
        "Nu crea recenzii false, plătite sau manipulate și nu oferi recompense în schimbul recenziilor pozitive.",
        "Nu folosi serviciul pentru spam sau mesaje nesolicitate ori pentru a colecta date în alte scopuri decât feedbackul clienților.",
        "Nu împiedica și nu descuraja clienții să lase recenzii publice pe Google.",
        "Putem suspenda conturile care încalcă aceste reguli.",
      ] },
      { h: "Responsabilitatea ta", p: [
        "Ești responsabil pentru conținutul profilului afacerii și pentru fiecare răspuns sau mesaj pe care îl aprobi ori îl trimiți, inclusiv cele pregătite cu șabloane sau cu ajutorul AI.",
        "Contactează clienții doar pentru a reveni la feedbackul lor și respectă-le confidențialitatea.",
      ] },
      { h: "Limitarea răspunderii", p: [
        "[Text de completat: limitarea răspunderii, exonerarea de garanții și legea aplicabilă, cu ajutorul unui consultant juridic.]",
      ] },
      { h: "Modificări", p: [
        "Putem actualiza acești termeni. Schimbările importante vor fi anunțate în aplicație sau pe email.",
      ] },
    ],
    contactLabel: "Contact:",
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
