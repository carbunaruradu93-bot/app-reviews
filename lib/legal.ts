// Documentele legale (/privacy, /terms, /accessibility), EN/RO, randate de components/LegalPage.tsx.
// Separat de lib/i18n.tsx: altfel intră în JavaScript-ul fiecărei pagini (inclusiv /r/[slug]).
// Marcaje: {app}, {domain}, {email} și datele firmei din lib/legal-entity.ts ({company}, {cui}, {ret.feedback}…)
// se înlocuiesc în LegalPage; [text](url) devine link (https:, mailto: sau cale internă).
// Blocuri: text, { h3 }, { ul }, { quote } (mereu în engleză), { table }.
// Dezvăluirea Google API Services Limited Use rămâne în engleză în ambele limbi.
import type { Lang } from "./lang";

export type LegalTable = { caption: string; head: string[]; rows: string[][] };
export type LegalBlock = string | { h3: string } | { ul: string[] } | { quote: string } | { table: LegalTable };
export type LegalDoc = {
  title: string;
  intro: string;
  sections: { id: string; h: string; body: LegalBlock[] }[];
  contactLabel: string;
};
export type LegalKind = "privacy" | "terms" | "accessibility";
type LegalDocs = Record<LegalKind, LegalDoc>;
const legalDoc = (d: LegalDoc) => d;

// Tot ce ține site-ul în browser (cookie-uri, localStorage, sessionStorage), 1:1 cu codul: tests/compliance.test.mjs
// caută în cod cheile scrise și pică dacă lista de aici rămâne în urmă. Prima coloană = numele cheii.
// Durata de 400 de zile e cea implicită din @supabase/ssr. `<slug>` = adresa paginii afacerii.
const STORAGE: { name: string; where: "cookie" | "local" | "session"; en: [string, string]; ro: [string, string]; by?: "supabase"; stats?: true }[] = [
  { name: "sb-<project>-auth-token", where: "cookie", by: "supabase",
    en: ["Keeps a business user signed in (may be split into parts .0, .1).", "Until sign-out; at most 400 days since the last use"],
    ro: ["Ține utilizatorul de business autentificat (poate fi împărțit în părți .0, .1).", "Până la deconectare; cel mult 400 de zile de la ultima folosire"] },
  { name: "sb-<project>-auth-token-…-code-verifier", where: "cookie", by: "supabase",
    en: ["Set when you create an account, ask for a password reset or use Google sign-in: ties the link you get to the browser that asked for it (PKCE).", "Until the link is used or you sign out; at most 400 days"],
    ro: ["Setat când creezi un cont, ceri resetarea parolei sau folosești autentificarea cu Google: leagă linkul primit de browserul care l-a cerut (PKCE).", "Până când linkul este folosit sau te deconectezi; cel mult 400 de zile"] },
  { name: "ek_recovery", where: "cookie",
    en: ["Set after you open a password reset link: that session can only change the password.", "Valid for 15 minutes; deleted when you finish. An unfinished one stays at most 30 days, only so that we can close that session"],
    ro: ["Setat după ce deschizi un link de resetare a parolei: sesiunea poate doar să schimbe parola.", "Valabil 15 minute; șters la final. Unul neterminat rămâne cel mult 30 de zile, doar ca să putem închide acea sesiune"] },
  { name: "ek_goauth", where: "cookie",
    en: ["Encrypted; protects the step in which a business user connects Google Business Profile.", "10 minutes"],
    ro: ["Criptat; protejează pasul în care un utilizator de business conectează Google Business Profile.", "10 minute"] },
  { name: "lang", where: "local",
    en: ["Your language choice (EN/RO), saved when you switch it.", "Until you clear the browser data"],
    ro: ["Limba aleasă (EN/RO), salvată când o schimbi.", "Până când ștergi datele browserului"] },
  { name: "theme", where: "local",
    en: ["Your light or dark theme choice, saved when you switch it.", "Until you clear the browser data"],
    ro: ["Tema aleasă (luminoasă sau întunecată), salvată când o schimbi.", "Până când ștergi datele browserului"] },
  { name: "feedback-sent:<slug>", where: "local",
    en: ["On a review page: the time of your last message, to prevent sending it twice within 45 seconds.", "Until you clear the browser data"],
    ro: ["Pe pagina de recenzie: ora ultimului mesaj trimis, ca să nu fie trimis de două ori în 45 de secunde.", "Până când ștergi datele browserului"] },
  { name: "feedback-id:<slug>", where: "session",
    en: ["On a review page: the identifier of the rating you just gave, so you can change it during the same visit.", "Until you close the tab"],
    ro: ["Pe pagina de recenzie: identificatorul notei tocmai date, ca să o poți schimba în aceeași vizită.", "Până când închizi fila"] },
  { name: "feedback-visit:<slug>", where: "session",
    en: ["On a review page: a signed pass for that rating, so the anti-bot check isn’t repeated at every tap.", "Until you close the tab (the pass works for 55 minutes)"],
    ro: ["Pe pagina de recenzie: un permis semnat pentru acea notă, ca verificarea anti-bot să nu se repete la fiecare atingere.", "Până când închizi fila (permisul este valabil 55 de minute)"] },
  { name: "feedback-at:<slug>", where: "session",
    en: ["On a review page: the time of the last save, to start a new visit after a long pause (shared tablets).", "Until you close the tab"],
    ro: ["Pe pagina de recenzie: ora ultimei salvări, ca să înceapă o vizită nouă după o pauză lungă (tablete comune).", "Până când închizi fila"] },
  { name: "feedback-msg:<slug>", where: "session",
    en: ["On a review page: marks that the message was sent, so the next visit starts clean.", "Until you close the tab"],
    ro: ["Pe pagina de recenzie: marchează că mesajul a fost trimis, ca următoarea vizită să înceapă de la zero.", "Până când închizi fila"] },
  { name: "funnel:view:<slug>", where: "session", stats: true,
    en: ["On a review page: marks that this visit was counted, so a reload isn’t counted again. Contains no identifier.", "Until you close the tab"],
    ro: ["Pe pagina de recenzie: marchează că vizita a fost numărată, ca o reîncărcare să nu o numere din nou. Nu conține niciun identificator.", "Până când închizi fila"] },
  { name: "funnel:google_click:<slug>", where: "session", stats: true,
    en: ["On a review page: marks that the click on the Google button was counted. Contains no identifier.", "Until you close the tab"],
    ro: ["Pe pagina de recenzie: marchează că clicul pe butonul Google a fost numărat. Nu conține niciun identificator.", "Până când închizi fila"] },
];
const STORAGE_LABELS = {
  en: {
    caption: "Cookies and browser storage used by {app}", head: ["Name", "Type", "Purpose", "Kept for", "Set by", "Category"],
    cookie: "Cookie", local: "Local storage", session: "Session storage", own: "{app}", supabase: "{app}, through the Supabase library",
    needed: "Strictly necessary", stats: "Anonymous visit count, first party",
  },
  ro: {
    caption: "Cookie-uri și stocare în browser folosite de {app}", head: ["Nume", "Tip", "Scop", "Durată", "Setat de", "Categorie"],
    cookie: "Cookie", local: "Stocare locală", session: "Stocare de sesiune", own: "{app}", supabase: "{app}, prin biblioteca Supabase",
    needed: "Strict necesar", stats: "Numărare anonimă a vizitelor, proprie",
  },
} as const;
const storageTable = (lang: Lang): LegalTable => {
  const l = STORAGE_LABELS[lang];
  return {
    caption: l.caption, head: [...l.head],
    rows: STORAGE.map((s) => [s.name, l[s.where], ...s[lang], s.by ? l.supabase : l.own, s.stats ? l.stats : l.needed]),
  };
};

const en: LegalDocs = {
  privacy: legalDoc({
    title: "Privacy Policy",
    intro: "This Privacy Policy explains how {app} ([{domain}]({domain})) collects, uses, shares and protects personal data when you use our website and service. For any privacy question or data request, contact us at [{email}](mailto:{email}).",
    sections: [
      { id: "who-we-are", h: "1. Who we are and how to contact us", body: [
        "{app} is an online service that helps local businesses collect customer feedback, follow their review activity and manage replies from one dashboard. The service and the website {domain} are operated by:",
        { ul: ["{company}", "Tax ID (CUI): {cui}", "Trade Register no.: {reg}", "Registered office: {address}", "VAT: {vat}"] },
        "Contact for all privacy questions, data access and deletion requests: [{gdprEmail}](mailto:{gdprEmail}). Security reports: [{securityEmail}](mailto:{securityEmail}).",
      ] },
      { id: "roles", h: "2. Our role under the GDPR: controller and processor", body: [
        { ul: [
          "{app} is the data controller for the data of business users (account, authentication, settings, communication with us and, once paid plans start, billing) and for the data we process to keep the service secure and reliable.",
          "{app} is a data processor for customer feedback (rating, message, phone number) submitted through a business’s {app} page, at {domain}/r/…, and for Google Business Profile data processed on the business’s instructions. For this data the business is the data controller: it decides why the data is collected, and we process it only to provide the service to that business.",
        ] },
        "Business customers can request a Data Processing Addendum (DPA) by writing to [{email}](mailto:{email}).",
        "If you left feedback for a business, you can exercise your rights with that business directly or write to us, and we will forward or handle your request.",
      ] },
      { id: "data-we-collect", h: "3. Data we collect", body: [
        { h3: "Account and business profile data" },
        { ul: [
          "Email address and password. Authentication is handled by Supabase Auth; the password is stored only as a secure hash and we never see it in plain text.",
          "If you choose “Continue with Google”, the basic profile information Google shares for sign-in: email address, name and profile picture.",
          "The business profile and settings you enter: business name, public page address, Google review link, optional logo, page language, dashboard language and whether you want email alerts. The business name, logo and Google review link are shown publicly on your review page.",
          "Messages you send us.",
          "A record of the alert emails sent or not sent to you: which feedback, when and, if it failed, a technical reason. It does not contain the message or your email address.",
        ] },
        { h3: "Customer feedback data" },
        "When a customer opens a business’s review page ({domain}/r/…) and chooses to rate their visit, we process the star rating (1–5), the date and time and, only if the customer chooses to add them, a written message and a phone number so the business can follow up. We do not ask customers for their name, email address or an account. The message and phone number are always optional.",
        "We also keep anonymous counts of page visits and of clicks on the “Leave a Google review” button: only the business, the type of event and the time. No IP address, name, device identifier or cookie is stored with these counts.",
        { h3: "Google Business Profile data (only after you connect it)" },
        "The Google Business Profile integration works only after a business user explicitly connects their own Google account from the dashboard through Google OAuth 2.0 and grants the https://www.googleapis.com/auth/business.manage scope (and the email address of that Google account, to show which account is connected). After that authorization, we access:",
        { ul: [
          "the email address of the connected Google account;",
          "the list of Business Profile accounts and locations you manage (names, IDs and addresses), shown so you can choose your location; we store only the ID and name of the location you choose;",
          "the most recent public reviews of the chosen location (up to 200): star rating, review comment, reviewer display name and review timestamps;",
          "existing owner replies to those reviews;",
          "the OAuth tokens needed to keep the connection working, stored encrypted and server-side only.",
        ] },
        "We request only what is needed to show your reviews and to publish, edit or delete the replies you approve. We never post, change or delete anything on Google without your explicit action in the dashboard.",
        { h3: "Technical data, cookies and browser storage" },
        { ul: [
          "Server and security logs kept by our hosting and database providers (for example IP address, browser type, requested page and time), used for security, abuse prevention and troubleshooting.",
          "Your IP address is also used for a short time in the server’s memory to limit repeated requests, and is sent to Cloudflare for the bot check on review pages. We do not save it in our database.",
          "We do not use advertising cookies, analytics or tracking cookies, or third-party trackers. That is why there is no cookie banner. The full list of what we keep in your browser is below.",
        ] },
        { table: storageTable("en") },
        "Review pages also load Cloudflare Turnstile, the bot check, in its own frame from challenges.cloudflare.com. Our code does not set or read any cookie for it. If Cloudflare needs a technical cookie for that check, Cloudflare sets it, as described in its [Turnstile Privacy Addendum](https://www.cloudflare.com/turnstile-privacy-policy/).",
      ] },
      { id: "how-we-use", h: "4. How we use data and our legal bases", body: [
        { ul: [
          "To provide the service (performance of a contract, GDPR Art. 6(1)(b)): create and secure your account, show your feedback, statistics and QR materials in the dashboard, and let you follow up with customers who chose to leave a phone number.",
          "To send transactional email notifications (performance of a contract): when a customer leaves a written message with a rating that needs attention, we email the business owner so they can respond promptly. These emails are sent through Resend and contain the business name, the rating, the message, the time and any phone number the customer chose to give. The owner can turn them off in the dashboard or from the link in each alert; account emails (confirmation, password reset) are not affected.",
          "If you connect Google Business Profile (your consent, Art. 6(1)(a), and performance of a contract): show your Google reviews and rating summary in the dashboard, and publish, edit or delete on Google only the replies you have written or reviewed and explicitly confirmed.",
          "Optional AI-assisted reply drafts (planned, only when you ask for a draft; performance of a contract): the minimum text needed is used to generate a suggested reply. Drafts are never posted or sent automatically; you review, edit and approve every reply.",
          "Security, abuse prevention and reliability (legitimate interests, Art. 6(1)(f)): rate limits, spam protection, logs and troubleshooting.",
          "Legal obligations (Art. 6(1)(c)): for example answering lawful requests from authorities.",
        ] },
        "Asking for a Google review is separate from private feedback: every customer sees the same, neutral invitation to leave a public Google review, whatever rating they give.",
        "For customer feedback, the business, as controller, is responsible for its own legal basis; we process that data on its behalf. We do not sell personal data and do not use it for advertising or profiling.",
      ] },
      { id: "google-limited-use", h: "5. Google API Services: Limited Use disclosure", body: [
        { quote: "{app}’s use and transfer to any other app of information received from Google APIs will adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements." },
        "This applies to data received through Google sign-in and through the Google Business Profile API. Google user data:",
        { ul: [
          "is used only to provide the user-facing features described in this policy: signing you in, showing your reviews and publishing the replies you approve;",
          "is not sold to anyone;",
          "is not used for advertising, retargeting or personalized ads;",
          "is not used to determine creditworthiness or for lending purposes;",
          "is not shared with third parties, except as strictly necessary to provide the feature you use (our infrastructure providers in section 7, or an AI provider only when you ask for a reply draft, if one is configured), to comply with applicable law, or with your explicit consent;",
          "is not read by humans, except with your explicit consent (for example when you ask us to look into a support issue), when necessary for security purposes such as investigating abuse, or to comply with applicable law;",
          "is not used to develop, improve or train generalized artificial intelligence or machine learning models.",
        ] },
        "No AI provider is integrated in {app} today. If we add AI-assisted drafting, review text will be processed only when you ask for a draft, limited to the minimum needed, by a provider that does not train its foundation models on API inputs, and we will name that provider in section 7 before the feature is enabled.",
      ] },
      { id: "security", h: "6. How we protect data", body: [
        { ul: [
          "All traffic to {domain} is encrypted in transit with HTTPS (TLS).",
          "Database access is controlled with Row Level Security in Supabase: each business user can read only their own business’s data. Anonymous visitors cannot read or change tables directly; they can only use narrow functions that validate their input.",
          "Secrets such as service and API keys, and Google OAuth tokens, are kept server-side and are never sent to the browser. Google OAuth tokens are also encrypted at rest (AES-256-GCM).",
          "Each part of the service gets only the access it needs (least privilege). For example, the email notification service can read business details but cannot change them.",
          "Abuse protection on the public feedback form: server-side input checks and rate limits, bot verification by Cloudflare Turnstile, a single message per visit and a cap on notification emails per business.",
        ] },
        "No system is perfectly secure, but we work to protect your data and will notify affected users and the competent authority of a personal data breach where the law requires it.",
      ] },
      { id: "subprocessors", h: "7. Service providers (subprocessors) and international transfers", body: [
        { table: { caption: "Providers that process personal data for {app}", head: ["Provider", "What for", "Data", "Where"], rows: [
          ["[Vercel](https://vercel.com/legal/dpa)", "Website hosting and server functions", "Everything sent to the site passes through it; logs with IP address, browser type, page and time", "USA and Vercel’s worldwide network"],
          ["[Supabase](https://supabase.com/legal/customer-resources/data-processing-addendum)", "Database, authentication and file storage", "Accounts, business profiles, logos, customer feedback, anonymous counts, encrypted Google tokens and Google reviews", "The cloud region chosen for our project (write to us to find out which). The company also has operations in the USA"],
          ["[Resend](https://resend.com/legal/dpa)", "Sending emails: feedback alerts and account emails", "The owner’s email address and the content of the email (for alerts: business name, rating, message, time and phone number, if given)", "USA"],
          ["[Cloudflare](https://www.cloudflare.com/cloudflare-customer-dpa/)", "Domain name (DNS), forwarding of emails sent to {email}, bot check on review pages (Turnstile)", "The emails you send us; for the bot check, technical data such as the IP address and browser characteristics. Cloudflare is itself a controller for the part of this data it uses to improve Turnstile", "USA and worldwide"],
          ["[Google](https://policies.google.com/privacy)", "Google sign-in, if available and you choose it; Google Business Profile API, if you connect it", "The data described in sections 3 and 5", "Worldwide, including the USA"],
        ] } },
        "Two services receive data only through your own action and are not our subprocessors: Google, when a customer taps the Google review button and leaves our site, and WhatsApp (Meta), when a business user taps “Reply on WhatsApp”, which opens WhatsApp with the customer’s phone number and the reply text. Their own privacy policies apply.",
        "We do not currently use any AI provider, analytics service or advertising network. We will update this list before adding a new provider that processes personal data.",
        "These providers may process data outside your country and outside the European Economic Area (EEA), mainly in the United States. Such transfers rely on appropriate safeguards: the European Commission’s Standard Contractual Clauses included in the provider’s data processing agreement, or an adequacy decision (the EU–U.S. Data Privacy Framework, where the provider is certified). Write to us if you want to know which one applies to a provider.",
      ] },
      { id: "retention", h: "8. Data retention, disconnecting Google and deletion", body: [
        { ul: [
          "Account and business profile, including the logo: while the account is active.",
          "Customer feedback (rating, message, phone number): {ret.feedback}.",
          "Anonymous visit and click counts: {ret.funnelEvents}.",
          "Records of alert emails: {ret.alertLog}.",
          "Server and security logs, at our hosting and database providers: {ret.providerLogs}.",
          "Database backups: {ret.backups}.",
          "Data of a deleted account: {ret.deletedAccounts}; it can remain in backups until they expire. We keep data longer only where the law requires it (for example invoices, once paid plans start).",
          "Google data: Google review data is kept while Google is connected and is refreshed from Google; reviews removed on Google are deleted at the next complete refresh, and choosing another location deletes the previous location’s reviews.",
          "Disconnecting Google: you can disconnect Google at any time from the dashboard (Disconnect), or revoke {app}’s access in your [Google Account permissions](https://myaccount.google.com/permissions). When you disconnect, we ask Google to revoke our access and immediately delete the stored tokens and Google review data; if access is revoked on Google’s side, we delete them the next time the connection is used.",
        ] },
        "The dashboard does not have a button for deleting the account or for downloading all its data yet. Business users can ask for either by writing to [{gdprEmail}](mailto:{gdprEmail}) from the account’s email address; we do it by hand, including the logo files, and answer within {days} days at most.",
        "Customers who left feedback can ask for their rating, message or phone number to be deleted, by contacting the business or by writing to us with the business name and the approximate date and time. Business users can also delete an individual feedback entry themselves from the dashboard. We complete deletion within {days} days, including any connected Google data and tokens.",
      ] },
      { id: "rights", h: "9. Your rights", body: [
        "Under the GDPR and applicable law, you have the right to:",
        { ul: [
          "access your personal data and receive a copy;",
          "have inaccurate data corrected (rectification);",
          "have your data erased;",
          "restrict processing;",
          "data portability;",
          "object to processing based on legitimate interests;",
          "withdraw your consent at any time (for example by revoking Google access), without affecting processing carried out before.",
        ] },
        "To exercise these rights, write to [{gdprEmail}](mailto:{gdprEmail}). It is free. We answer within {days} days at most; if a complex request needs longer, as the law allows, we tell you why within that time. We may ask you to confirm your identity. Where we act as a processor for a business, we forward your request to that business or help it respond.",
        "You also have the right to lodge a complaint with a supervisory authority: in Romania, the [National Supervisory Authority for Personal Data Processing (ANSPDCP)](https://www.dataprotection.ro), or the authority of the EU country where you live or work.",
      ] },
      { id: "children", h: "10. Children", body: [
        "{app} is a service for businesses and is not directed to children under 16. We do not knowingly collect personal data from children. If you believe a child has given us personal data, contact us and we will delete it.",
      ] },
      { id: "changes", h: "11. Changes to this policy", body: [
        "We may update this policy as the service evolves, for example when AI-assisted drafts become available. We will update the “Last updated” date above and, for material changes, notify registered users by email or in the app before the change takes effect.",
      ] },
    ],
    contactLabel: "Privacy questions and requests:",
  }),
  terms: legalDoc({
    title: "Terms of Service",
    intro: "These Terms of Service (“Terms”) govern your use of {app} ([{domain}]({domain})). By creating an account or using the service you agree to these Terms. If you use {app} on behalf of a business, you accept them for that business.",
    sections: [
      { id: "service", h: "1. The service", body: [
        "The service is operated by {company}, Tax ID (CUI) {cui}, Trade Register no. {reg}, registered office: {address} (“{app}”, “we”).",
        "{app} is a business-to-business (B2B) service. Accounts are only for companies and professionals who use it for their trade or profession, not for consumers.",
        "{app} helps local businesses collect customer feedback through a QR code or link, receive email notifications about new written feedback, follow their review activity and manage replies. If you connect your Google Business Profile, you can also see your Google reviews in the dashboard and publish replies to them after you confirm each one. Optional AI-assisted reply drafts are planned.",
        "Every customer who uses a business’s {app} page sees the same, neutral invitation to leave a public Google review, whatever rating they give. Sending private feedback to the business is optional and never replaces or blocks access to Google reviews.",
        "Pilot: {app} is currently in a pilot phase and is offered free of charge. Features may change, be added or be removed. If we introduce paid plans or change pricing, we will tell you in advance, and nothing will be charged without your agreement.",
        "Beta: the Google Business Profile features are in Beta, by invitation, until Google completes its verification of {app}. During the Beta the Google connection expires every 7 days: the synced Google reviews are cleared, and they load again after you reconnect from the dashboard. Beta features may change or stop, and we do not promise their availability.",
      ] },
      { id: "accounts", h: "2. Eligibility, account security and Google authorization", body: [
        { ul: [
          "You must be at least 18 years old and act on behalf of a real, lawfully operating business.",
          "Give accurate information and keep your login credentials secure. You are responsible for activity under your account; tell us promptly at [{email}](mailto:{email}) if you suspect unauthorized access.",
          "If you connect a Google Business Profile through Google OAuth 2.0, you confirm that you are its owner or an authorized manager and that you may grant {app} access to it.",
        ] },
      ] },
      { id: "ai-drafts", h: "3. AI-assisted drafts and your responsibility for replies", body: [
        { ul: [
          "AI-assisted suggestions (once available) are drafts only. They may be inaccurate, incomplete or unsuitable, and you must review them.",
          "No reply is published to Google or sent to a customer automatically. Every reply needs your explicit review and approval.",
          "You are solely responsible for every reply, message and template published or sent on your behalf, including its accuracy, tone and legal compliance.",
          "Never disclose customers’ confidential or sensitive personal data in public replies, for example phone numbers, health information or the details of a private complaint.",
        ] },
      ] },
      { id: "google-policies", h: "4. Google policies and fair reviews (no review gating)", body: [
        "You must comply with the [Google Business Profile guidelines](https://support.google.com/business/answer/3038177), the Google Maps [User Contributed Content Policy](https://support.google.com/contributionpolicy/answer/7400114) and applicable EU and national consumer protection law, including the rules against fake or manipulated reviews. You must not:",
        { ul: [
          "write, buy, sell or request fake reviews, or review your own business or a competitor;",
          "offer money, discounts, gifts or other incentives in exchange for reviews or for positive reviews;",
          "practise review gating: selectively inviting only satisfied customers to review you on Google, or blocking, filtering or discouraging dissatisfied customers from leaving public reviews;",
          "impersonate customers, other people or other businesses, or send spam or unsolicited messages;",
          "pressure customers to change or remove their reviews.",
        ] },
        "We may suspend accounts that break these rules.",
        "{app} is an independent service. It is not affiliated with, endorsed by or sponsored by Google. Google and Google Business Profile are trademarks of Google LLC.",
      ] },
      { id: "acceptable-use", h: "5. Acceptable use", body: [
        "You must not:",
        { ul: [
          "reverse engineer, decompile or copy the service, except where the law allows it;",
          "scrape the service or access it by automated means other than the features we provide;",
          "bypass or probe security measures, rate limits or access controls;",
          "access, or try to access, another business’s account or data;",
          "upload or publish illegal, defamatory, abusive or discriminatory content, content that infringes others’ rights, or malware;",
          "use customers’ phone numbers or messages for any purpose other than following up on their feedback.",
        ] },
      ] },
      { id: "third-parties", h: "6. Third-party services and availability", body: [
        "The service relies on third-party providers, including Vercel, Supabase, Resend and Google (including the Google Business Profile API). Their availability, terms, rate limits and features may change. We do not guarantee uninterrupted availability of the service or of any third-party API, and we are not responsible for changes, limits, suspensions or discontinuations decided by Google or other providers. Your use of Google services is also subject to Google’s own terms.",
      ] },
      { id: "ip", h: "7. Intellectual property and your content", body: [
        "{app} keeps all rights in the service, its software and design, and the {app} name and branding. We give you a limited, non-exclusive, non-transferable and revocable right to use the service for your business while your account is active.",
        "You keep ownership of your business information, logo, feedback records and the replies you approve. You give {app} a limited license to host, process, display and transmit that content only as needed to provide the service to you.",
      ] },
      { id: "termination", h: "8. Termination and suspension", body: [
        "You may stop using the service at any time and ask us to delete your account by writing to [{email}](mailto:{email}). You can also revoke Google access at any time in your [Google Account permissions](https://myaccount.google.com/permissions).",
        "We may suspend or close accounts that breach these Terms, violate Google’s policies or the law, or create security or abuse risks. Where reasonable, we will tell you first and give you a chance to fix the issue. When an account is closed, its data is deleted as described in our [Privacy Policy](/privacy).",
      ] },
      { id: "liability", h: "9. Disclaimer and limitation of liability", body: [
        "The service is provided “as is” and “as available”. We do not guarantee any number of reviews, star ratings, customer responses or business results.",
        "To the extent permitted by law, {app} is not liable for indirect or consequential losses, such as lost profits, revenue, data or reputation, and our total liability for any claim relating to the service is limited to the greater of the amount you paid us for the service in the 12 months before the claim and EUR 100.",
        "Nothing in these Terms excludes or limits liability that cannot be excluded or limited by law, such as liability for fraud, intent or gross negligence, or any mandatory rights you have under applicable law.",
      ] },
      { id: "law", h: "10. Governing law and disputes", body: [
        "These Terms are governed by the laws of Romania and applicable European Union law. Disputes will be settled by the competent courts of Romania, without prejudice to any mandatory protection you have under the law of the country where you live. Before going to court, please contact us at [{email}](mailto:{email}) so we can try to solve the issue amicably.",
      ] },
      { id: "changes", h: "11. Changes to these Terms and contact", body: [
        "We may update these Terms as the service evolves. We will update the “Last updated” date and notify registered users of material changes by email or in the app before they take effect. If you keep using the service after that, the updated Terms apply.",
        "Questions about these Terms: [{email}](mailto:{email}).",
      ] },
    ],
    contactLabel: "Contact:",
  }),
  accessibility: legalDoc({
    title: "Accessibility",
    intro: "We want everyone to be able to rate a visit, read our pages and use the {app} dashboard, including people who use a keyboard, a screen reader, zoom or high contrast.",
    sections: [
      { id: "target", h: "1. Our target", body: [
        "We aim for level AA of the Web Content Accessibility Guidelines (WCAG) 2.1, and also for the level AA criteria added in WCAG 2.2.",
      ] },
      { id: "status", h: "2. Where we are now", body: [
        "We check the pages ourselves, with automated tests (axe-core) and by keyboard, in English and Romanian, in the light and dark themes and on screens from 320 px wide. No independent audit has been made yet, so we do not claim full conformance.",
        { ul: [
          "The 1–5 star rating works with the keyboard: arrow keys change it, Enter or Space selects it, and screen readers announce each star.",
          "The language of the page is announced correctly in English and Romanian.",
          "Errors and confirmations are announced, and Esc closes dialogs and cancels confirmations.",
          "Animations are turned off if your device asks for reduced motion.",
        ] },
      ] },
      { id: "limits", h: "3. Known limits", body: [
        { ul: [
          "Printed QR cards, and the PDF you can save from the print window, are made for paper: the PDF is created by your browser and may not be readable by a screen reader. The same review page can always be opened from its link.",
          "The bot check on review pages (Cloudflare Turnstile) comes from Cloudflare. It is usually invisible; if it asks for an action, we do not control how accessible that step is.",
          "Business names, logos and messages come from businesses and their customers, and we cannot guarantee their quality.",
          "Google and WhatsApp pages opened from {app} are not under our control.",
          "We have not tested with every combination of browser and screen reader.",
        ] },
      ] },
      { id: "law", h: "4. Legal context", body: [
        "{app} is a service for businesses (B2B). The European Accessibility Act (Directive (EU) 2019/882, in Romania Law no. 232/2022) covers certain products and services for consumers, and exempts microenterprises that provide services. Depending on the case, these rules may not apply to {app}. We keep the target above in any case, because the review pages are used by any customer.",
      ] },
      { id: "feedback", h: "5. Tell us about a problem", body: [
        "Write to [{email}](mailto:{email}) with the address of the page, what you were trying to do and, if you want, the browser and assistive technology you use. If you cannot use a page, tell us what you need and we will help you by email.",
      ] },
    ],
    contactLabel: "Accessibility reports:",
  }),
};

const ro: LegalDocs = {
  privacy: legalDoc({
    title: "Politica de confidențialitate",
    intro: "Această politică explică modul în care {app} ([{domain}]({domain})) colectează, folosește, transmite și protejează datele personale atunci când folosești site-ul și serviciul nostru. Pentru orice întrebare sau cerere privind datele, scrie-ne la [{email}](mailto:{email}).",
    sections: [
      { id: "who-we-are", h: "1. Cine suntem și cum ne contactezi", body: [
        "{app} este un serviciu online care ajută afacerile locale să colecteze feedback de la clienți, să își urmărească activitatea de recenzii și să gestioneze răspunsurile dintr-un singur panou. Serviciul și site-ul {domain} sunt operate de:",
        { ul: ["{company}", "CUI: {cui}", "Nr. Registrul Comerțului: {reg}", "Sediu social: {address}", "TVA: {vat}"] },
        "Contact pentru întrebări despre confidențialitate și cereri de acces sau ștergere a datelor: [{gdprEmail}](mailto:{gdprEmail}). Sesizări de securitate: [{securityEmail}](mailto:{securityEmail}).",
      ] },
      { id: "roles", h: "2. Rolul nostru conform GDPR: operator și persoană împuternicită", body: [
        { ul: [
          "{app} este operator pentru datele utilizatorilor de business (cont, autentificare, setări, comunicarea cu noi și, după pornirea planurilor plătite, facturare) și pentru datele prelucrate ca serviciul să rămână sigur și fiabil.",
          "{app} este persoană împuternicită pentru feedbackul clienților (notă, mesaj, telefon) trimis prin pagina {app} a unei afaceri, la {domain}/r/…, și pentru datele Google Business Profile prelucrate la instrucțiunile afacerii. Pentru aceste date, afacerea este operatorul: ea decide de ce sunt colectate, iar noi le prelucrăm doar ca să îi furnizăm serviciul.",
        ] },
        "Clienții business pot cere un acord de prelucrare a datelor (DPA) la [{email}](mailto:{email}).",
        "Dacă ai lăsat feedback unei afaceri, îți poți exercita drepturile direct față de acea afacere sau ne poți scrie, iar noi îi transmitem cererea sau o soluționăm.",
      ] },
      { id: "data-we-collect", h: "3. Ce date colectăm", body: [
        { h3: "Datele contului și ale profilului afacerii" },
        { ul: [
          "Adresa de email și parola. Autentificarea este gestionată de Supabase Auth; parola este stocată doar ca hash securizat și nu o vedem niciodată în clar.",
          "Dacă alegi „Continuă cu Google”, informațiile de profil de bază pe care Google le transmite la autentificare: adresa de email, numele și fotografia de profil.",
          "Profilul afacerii și setările introduse: numele afacerii, adresa paginii publice, linkul de recenzie Google, logoul opțional, limba paginii, limba panoului și dacă vrei alerte prin email. Numele afacerii, logoul și linkul de recenzie Google sunt afișate public pe pagina ta de recenzie.",
          "Mesajele pe care ni le trimiți.",
          "O evidență a emailurilor de alertă trimise sau netrimise către tine: pentru ce feedback, când și, dacă au eșuat, un motiv tehnic. Nu conține mesajul sau adresa ta de email.",
        ] },
        { h3: "Datele din feedbackul clienților" },
        "Când un client deschide pagina de recenzie a unei afaceri ({domain}/r/…) și alege să noteze vizita, prelucrăm nota (1–5 stele), data și ora și, doar dacă clientul alege să le adauge, un mesaj scris și un număr de telefon, ca afacerea să poată reveni la el. Nu le cerem clienților numele, adresa de email sau un cont. Mesajul și telefonul sunt întotdeauna opționale.",
        "Păstrăm și numărători anonime ale vizitelor pe pagină și ale clicurilor pe butonul „Lasă o recenzie pe Google”: doar afacerea, tipul evenimentului și ora. Nu se stochează adresa IP, nume, identificatorul dispozitivului sau vreun cookie împreună cu aceste numărători.",
        { h3: "Datele Google Business Profile (doar după ce o conectezi)" },
        "Integrarea Google Business Profile funcționează doar după ce un utilizator de business își conectează explicit propriul cont Google din panou, prin Google OAuth 2.0, și acordă permisiunea https://www.googleapis.com/auth/business.manage (și adresa de email a acelui cont Google, ca să arătăm ce cont este conectat). După această autorizare accesăm:",
        { ul: [
          "adresa de email a contului Google conectat;",
          "lista conturilor și locațiilor Business Profile pe care le administrezi (nume, ID-uri și adrese), afișată ca să îți alegi locația; păstrăm doar ID-ul și numele locației alese;",
          "cele mai recente recenzii publice ale locației alese (cel mult 200): nota, comentariul, numele afișat al autorului și datele recenziei;",
          "răspunsurile existente ale proprietarului la aceste recenzii;",
          "tokenurile OAuth necesare pentru a menține conexiunea, stocate criptat și doar pe server.",
        ] },
        "Cerem doar ce este necesar pentru a-ți afișa recenziile și a publica, modifica sau șterge răspunsurile pe care le aprobi. Nu publicăm, nu modificăm și nu ștergem nimic pe Google fără o acțiune explicită a ta în panou.",
        { h3: "Date tehnice, cookie-uri și stocare în browser" },
        { ul: [
          "Jurnale de server și de securitate păstrate de furnizorii de găzduire și de bază de date (de exemplu adresa IP, tipul browserului, pagina accesată și ora), folosite pentru securitate, prevenirea abuzurilor și depanare.",
          "Adresa ta IP este folosită și pentru scurt timp în memoria serverului, ca să limităm cererile repetate, și este transmisă către Cloudflare pentru verificarea anti-bot de pe paginile de recenzie. Nu o salvăm în baza noastră de date.",
          "Nu folosim cookie-uri de publicitate, de analiză sau de urmărire și nici instrumente de urmărire ale terților. De aceea nu există un banner de cookie-uri. Lista completă a ce păstrăm în browserul tău este mai jos.",
        ] },
        { table: storageTable("ro") },
        "Paginile de recenzie încarcă și Cloudflare Turnstile, verificarea anti-bot, într-un cadru propriu de la challenges.cloudflare.com. Codul nostru nu setează și nu citește niciun cookie pentru el. Dacă Cloudflare are nevoie de un cookie tehnic pentru această verificare, îl setează Cloudflare, așa cum descrie în [Turnstile Privacy Addendum](https://www.cloudflare.com/turnstile-privacy-policy/).",
      ] },
      { id: "how-we-use", h: "4. Cum folosim datele și temeiurile legale", body: [
        { ul: [
          "Pentru a furniza serviciul (executarea contractului, art. 6 alin. (1) lit. b) GDPR): crearea și securizarea contului, afișarea feedbackului, a statisticilor și a materialelor QR în panou și posibilitatea de a reveni la clienții care au ales să lase un număr de telefon.",
          "Pentru notificări tranzacționale prin email (executarea contractului): când un client lasă un mesaj scris la o notă care cere atenție, trimitem un email proprietarului afacerii, ca să poată răspunde repede. Emailurile sunt trimise prin Resend și conțin numele afacerii, nota, mesajul, ora și numărul de telefon, dacă clientul a ales să îl dea. Proprietarul le poate opri din panou sau din linkul aflat în fiecare alertă; emailurile de cont (confirmare, resetare parolă) nu sunt afectate.",
          "Dacă conectezi Google Business Profile (consimțământul tău, art. 6 alin. (1) lit. a), și executarea contractului): afișarea în panou a recenziilor Google și a notei medii și publicarea, modificarea sau ștergerea pe Google doar a răspunsurilor pe care le-ai scris sau verificat și le-ai confirmat explicit.",
          "Propuneri opționale de răspuns redactate cu ajutorul AI (planificate, doar când ceri o propunere; executarea contractului): se folosește textul minim necesar pentru a genera o sugestie. Propunerile nu sunt niciodată publicate sau trimise automat; tu verifici, editezi și aprobi fiecare răspuns.",
          "Securitate, prevenirea abuzurilor și fiabilitate (interes legitim, art. 6 alin. (1) lit. f)): limite de trimitere, protecție anti-spam, jurnale și depanare.",
          "Obligații legale (art. 6 alin. (1) lit. c)): de exemplu răspunsul la cererile legale ale autorităților.",
        ] },
        "Invitația la o recenzie Google este separată de feedbackul privat: fiecare client vede aceeași invitație neutră de a lăsa o recenzie publică pe Google, indiferent de nota pe care o dă.",
        "Pentru feedbackul clienților, afacerea, ca operator, răspunde de propriul temei legal; noi prelucrăm datele în numele ei. Nu vindem date personale și nu le folosim pentru publicitate sau profilare.",
      ] },
      { id: "google-limited-use", h: "5. Google API Services: declarația de utilizare limitată (Limited Use)", body: [
        { quote: "{app}’s use and transfer to any other app of information received from Google APIs will adhere to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements." },
        "Pe românește: utilizarea de către {app} a informațiilor primite prin API-urile Google și transferul lor către orice altă aplicație respectă [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), inclusiv cerințele de utilizare limitată (Limited Use). Acest lucru se aplică datelor primite prin autentificarea cu Google și prin Google Business Profile API. Datele utilizatorilor Google:",
        { ul: [
          "sunt folosite doar pentru funcțiile descrise în această politică: autentificarea ta, afișarea recenziilor și publicarea răspunsurilor pe care le aprobi;",
          "nu sunt vândute nimănui;",
          "nu sunt folosite pentru publicitate, retargetare sau reclame personalizate;",
          "nu sunt folosite pentru a stabili bonitatea sau în scopuri de creditare;",
          "nu sunt transmise terților, cu excepția situațiilor strict necesare pentru funcția pe care o folosești (furnizorii noștri de infrastructură din secțiunea 7 sau un furnizor AI, doar când ceri o propunere de răspuns, dacă este configurat), pentru respectarea legii sau cu consimțământul tău explicit;",
          "nu sunt citite de oameni, cu excepția cazurilor în care îți dai consimțământul explicit (de exemplu când ne ceri să verificăm o problemă de suport), când este necesar pentru securitate, cum ar fi investigarea unui abuz, sau pentru respectarea legii;",
          "nu sunt folosite pentru a dezvolta, îmbunătăți sau antrena modele generale de inteligență artificială sau de învățare automată.",
        ] },
        "În prezent, {app} nu are integrat niciun furnizor AI. Dacă vom adăuga propuneri de răspuns cu ajutorul AI, textul recenziilor va fi prelucrat doar când ceri o propunere, limitat la minimul necesar, de un furnizor care nu își antrenează modelele de bază pe datele primite prin API, iar acel furnizor va fi numit în secțiunea 7 înainte de activarea funcției.",
      ] },
      { id: "security", h: "6. Cum protejăm datele", body: [
        { ul: [
          "Tot traficul către {domain} este criptat în tranzit prin HTTPS (TLS).",
          "Accesul la baza de date este controlat prin Row Level Security în Supabase: fiecare utilizator de business poate citi doar datele propriei afaceri. Vizitatorii anonimi nu pot citi sau modifica tabelele direct; pot folosi doar funcții restrânse care le validează datele.",
          "Secretele, cum ar fi cheile de serviciu și de API și tokenurile OAuth Google, sunt păstrate pe server și nu sunt trimise niciodată în browser. Tokenurile OAuth Google sunt și criptate la stocare (AES-256-GCM).",
          "Fiecare parte a serviciului primește doar accesul de care are nevoie (principiul privilegiului minim). De exemplu, serviciul de notificări prin email poate citi detaliile afacerii, dar nu le poate modifica.",
          "Protecție împotriva abuzurilor pe formularul public de feedback: verificarea datelor pe server și limite de trimitere, verificare anti-bot prin Cloudflare Turnstile, un singur mesaj per vizită și o limită a emailurilor de notificare per afacere.",
        ] },
        "Niciun sistem nu este perfect sigur, dar lucrăm pentru a-ți proteja datele și vom notifica utilizatorii afectați și autoritatea competentă în cazul unei încălcări a securității datelor, atunci când legea o cere.",
      ] },
      { id: "subprocessors", h: "7. Furnizori de servicii (subîmputerniciți) și transferuri internaționale", body: [
        { table: { caption: "Furnizori care prelucrează date personale pentru {app}", head: ["Furnizor", "Pentru ce", "Date", "Unde"], rows: [
          ["[Vercel](https://vercel.com/legal/dpa)", "Găzduirea site-ului și funcțiile de server", "Tot ce este trimis către site trece prin el; jurnale cu adresa IP, tipul browserului, pagina și ora", "SUA și rețeaua mondială Vercel"],
          ["[Supabase](https://supabase.com/legal/customer-resources/data-processing-addendum)", "Bază de date, autentificare și stocare de fișiere", "Conturi, profilurile afacerilor, logouri, feedbackul clienților, numărători anonime, tokenuri Google criptate și recenzii Google", "Regiunea cloud aleasă pentru proiectul nostru (scrie-ne ca să afli care este). Compania are activitate și în SUA"],
          ["[Resend](https://resend.com/legal/dpa)", "Trimiterea emailurilor: alerte de feedback și emailuri de cont", "Adresa de email a proprietarului și conținutul emailului (pentru alerte: numele afacerii, nota, mesajul, ora și telefonul, dacă a fost lăsat)", "SUA"],
          ["[Cloudflare](https://www.cloudflare.com/cloudflare-customer-dpa/)", "Numele de domeniu (DNS), redirecționarea emailurilor trimise la {email}, verificarea anti-bot pe paginile de recenzie (Turnstile)", "Emailurile pe care ni le trimiți; pentru verificarea anti-bot, date tehnice precum adresa IP și caracteristicile browserului. Pentru partea din aceste date folosită ca să îmbunătățească Turnstile, Cloudflare este el însuși operator", "SUA și la nivel mondial"],
          ["[Google](https://policies.google.com/privacy)", "Autentificarea cu Google, dacă este disponibilă și o alegi; Google Business Profile API, dacă îl conectezi", "Datele descrise în secțiunile 3 și 5", "La nivel mondial, inclusiv SUA"],
        ] } },
        "Două servicii primesc date doar prin acțiunea ta și nu sunt subîmputerniciții noștri: Google, când un client apasă butonul de recenzie Google și părăsește site-ul nostru, și WhatsApp (Meta), când un utilizator de business apasă „Răspunde pe WhatsApp”, care deschide WhatsApp cu numărul clientului și textul răspunsului. Se aplică politicile lor de confidențialitate.",
        "În prezent nu folosim niciun furnizor AI, serviciu de analiză sau rețea de publicitate. Vom actualiza această listă înainte de a adăuga un nou furnizor care prelucrează date personale.",
        "Acești furnizori pot prelucra date în afara țării tale și a Spațiului Economic European (SEE), în principal în Statele Unite. Astfel de transferuri se bazează pe garanții adecvate: clauzele contractuale standard ale Comisiei Europene, incluse în acordul de prelucrare a datelor al furnizorului, sau o decizie de adecvare (cadrul UE–SUA privind confidențialitatea datelor, dacă furnizorul este certificat). Scrie-ne dacă vrei să știi care se aplică unui furnizor.",
      ] },
      { id: "retention", h: "8. Păstrarea datelor, deconectarea Google și ștergerea", body: [
        { ul: [
          "Contul și profilul afacerii, inclusiv logoul: cât timp contul este activ.",
          "Feedbackul clienților (notă, mesaj, telefon): {ret.feedback}.",
          "Numărătorile anonime de vizite și clicuri: {ret.funnelEvents}.",
          "Evidența emailurilor de alertă: {ret.alertLog}.",
          "Jurnalele de server și de securitate, la furnizorii de găzduire și de bază de date: {ret.providerLogs}.",
          "Backup-urile bazei de date: {ret.backups}.",
          "Datele unui cont șters: {ret.deletedAccounts}; pot rămâne în backup-uri până când acestea expiră. Păstrăm date mai mult doar dacă legea o cere (de exemplu facturile, după pornirea planurilor plătite).",
          "Datele Google: datele recenziilor Google sunt păstrate cât timp Google este conectat și sunt actualizate de la Google; recenziile șterse pe Google sunt șterse la următoarea actualizare completă, iar alegerea altei locații șterge recenziile locației anterioare.",
          "Deconectarea Google: poți deconecta Google oricând din panou (Deconectează) sau poți revoca accesul {app} din [permisiunile contului Google](https://myaccount.google.com/permissions). La deconectare îi cerem lui Google să revoce accesul și ștergem imediat tokenurile și datele de recenzii Google stocate; dacă accesul este revocat din partea Google, le ștergem la următoarea folosire a conexiunii.",
        ] },
        "Panoul nu are încă un buton pentru ștergerea contului sau pentru descărcarea tuturor datelor. Utilizatorii de business le pot cere scriind la [{gdprEmail}](mailto:{gdprEmail}) de pe adresa de email a contului; le facem manual, inclusiv ștergerea fișierelor cu logoul, și răspundem în cel mult {days} de zile.",
        "Clienții care au lăsat feedback pot cere ștergerea notei, a mesajului sau a numărului de telefon contactând afacerea sau scriindu-ne, cu numele afacerii și data și ora aproximative. Utilizatorii de business pot șterge și singuri un feedback din panou. Finalizăm ștergerea în cel mult {days} de zile, inclusiv a datelor și tokenurilor Google conectate.",
      ] },
      { id: "rights", h: "9. Drepturile tale", body: [
        "Conform GDPR și legislației aplicabile, ai dreptul:",
        { ul: [
          "de acces la datele tale și de a primi o copie a lor;",
          "la rectificarea datelor inexacte;",
          "la ștergerea datelor;",
          "la restricționarea prelucrării;",
          "la portabilitatea datelor;",
          "de a te opune prelucrării bazate pe interesul legitim;",
          "de a-ți retrage oricând consimțământul (de exemplu prin revocarea accesului Google), fără a afecta prelucrarea făcută înainte.",
        ] },
        "Pentru a-ți exercita drepturile, scrie-ne la [{gdprEmail}](mailto:{gdprEmail}). Este gratuit. Răspundem în cel mult {days} de zile; dacă o cerere complexă are nevoie de mai mult, așa cum permite legea, îți spunem de ce în acest termen. Îți putem cere să îți confirmi identitatea. Când acționăm ca persoană împuternicită pentru o afacere, îi transmitem cererea sau o ajutăm să răspundă.",
        "Ai și dreptul de a depune o plângere la o autoritate de supraveghere: în România, [Autoritatea Națională de Supraveghere a Prelucrării Datelor cu Caracter Personal (ANSPDCP)](https://www.dataprotection.ro), sau autoritatea din țara UE în care locuiești sau lucrezi.",
      ] },
      { id: "children", h: "10. Copii", body: [
        "{app} este un serviciu pentru afaceri și nu se adresează copiilor sub 16 ani. Nu colectăm cu bună știință date personale de la copii. Dacă crezi că un copil ne-a transmis date personale, contactează-ne și le vom șterge.",
      ] },
      { id: "changes", h: "11. Modificări ale acestei politici", body: [
        "Putem actualiza această politică pe măsură ce serviciul evoluează, de exemplu când propunerile de răspuns cu AI devin disponibile. Vom actualiza data „Ultima actualizare” de mai sus și, pentru modificări importante, îi vom anunța pe utilizatorii înregistrați prin email sau în aplicație înainte ca schimbarea să intre în vigoare.",
      ] },
    ],
    contactLabel: "Întrebări și cereri privind datele:",
  }),
  terms: legalDoc({
    title: "Termeni și condiții",
    intro: "Acești Termeni și condiții („Termenii”) reglementează folosirea {app} ([{domain}]({domain})). Prin crearea unui cont sau folosirea serviciului ești de acord cu acești Termeni. Dacă folosești {app} în numele unei afaceri, îi accepți pentru acea afacere.",
    sections: [
      { id: "service", h: "1. Serviciul", body: [
        "Serviciul este operat de {company}, CUI {cui}, nr. Registrul Comerțului {reg}, sediu social: {address} („{app}”, „noi”).",
        "{app} este un serviciu între profesioniști (B2B). Conturile sunt doar pentru firme și profesioniști care îl folosesc în activitatea lor comercială sau profesională, nu pentru consumatori.",
        "{app} ajută afacerile locale să colecteze feedback de la clienți printr-un cod QR sau un link, să primească notificări prin email despre feedbackul scris nou, să își urmărească activitatea de recenzii și să gestioneze răspunsurile. Dacă îți conectezi profilul Google Business Profile, poți vedea și recenziile Google în panou și poți publica răspunsuri la ele după ce confirmi fiecare răspuns. Propunerile opționale de răspuns redactate cu ajutorul AI sunt planificate.",
        "Fiecare client care folosește pagina {app} a unei afaceri vede aceeași invitație neutră de a lăsa o recenzie publică pe Google, indiferent de nota pe care o dă. Trimiterea unui feedback privat către afacere este opțională și nu înlocuiește și nu blochează niciodată accesul la recenziile Google.",
        "Pilot: {app} este în prezent în faza pilot și este oferit gratuit. Funcțiile se pot schimba, pot fi adăugate sau eliminate. Dacă introducem planuri plătite sau modificăm prețurile, te anunțăm din timp și nu se va percepe nicio sumă fără acordul tău.",
        "Beta: funcțiile Google Business Profile sunt în Beta, pe bază de invitație, până când Google finalizează verificarea {app}. În Beta, conexiunea Google expiră la fiecare 7 zile: recenziile Google sincronizate sunt șterse și se încarcă din nou după ce te reconectezi din panou. Funcțiile Beta se pot schimba sau opri și nu garantăm disponibilitatea lor.",
      ] },
      { id: "accounts", h: "2. Eligibilitate, securitatea contului și autorizarea Google", body: [
        { ul: [
          "Trebuie să ai cel puțin 18 ani și să acționezi în numele unei afaceri reale, care funcționează legal.",
          "Oferă informații corecte și păstrează în siguranță datele de autentificare. Răspunzi pentru activitatea din contul tău; anunță-ne imediat la [{email}](mailto:{email}) dacă bănuiești un acces neautorizat.",
          "Dacă conectezi un profil Google Business Profile prin Google OAuth 2.0, confirmi că ești proprietarul sau un administrator autorizat al acestuia și că ai dreptul să acorzi acces {app}.",
        ] },
      ] },
      { id: "ai-drafts", h: "3. Propunerile redactate cu AI și răspunderea pentru răspunsuri", body: [
        { ul: [
          "Sugestiile redactate cu ajutorul AI (după ce devin disponibile) sunt doar propuneri. Pot fi inexacte, incomplete sau nepotrivite și trebuie să le verifici.",
          "Niciun răspuns nu este publicat pe Google sau trimis unui client automat. Fiecare răspuns are nevoie de verificarea și aprobarea ta explicită.",
          "Ești singurul responsabil pentru fiecare răspuns, mesaj și șablon publicat sau trimis în numele tău, inclusiv pentru corectitudinea, tonul și conformitatea lui legală.",
          "Nu dezvălui niciodată în răspunsuri publice date confidențiale sau sensibile ale clienților, de exemplu numere de telefon, informații despre sănătate sau detaliile unei reclamații private.",
        ] },
      ] },
      { id: "google-policies", h: "4. Politicile Google și recenziile corecte (fără filtrarea recenziilor)", body: [
        "Trebuie să respecți [ghidurile Google Business Profile](https://support.google.com/business/answer/3038177), [politica Google Maps privind conținutul contribuit de utilizatori](https://support.google.com/contributionpolicy/answer/7400114) și legislația UE și națională privind protecția consumatorilor, inclusiv regulile împotriva recenziilor false sau manipulate. Nu ai voie:",
        { ul: [
          "să scrii, să cumperi, să vinzi sau să ceri recenzii false ori să îți recenzezi propria afacere sau un concurent;",
          "să oferi bani, reduceri, cadouri sau alte stimulente în schimbul recenziilor sau al recenziilor pozitive;",
          "să filtrezi recenziile (review gating): să inviți selectiv pe Google doar clienții mulțumiți sau să îi blochezi, să îi filtrezi ori să îi descurajezi pe clienții nemulțumiți să lase recenzii publice;",
          "să te dai drept clienți, alte persoane sau alte afaceri ori să trimiți spam sau mesaje nesolicitate;",
          "să faci presiuni asupra clienților ca să își modifice sau să își șteargă recenziile.",
        ] },
        "Putem suspenda conturile care încalcă aceste reguli.",
        "{app} este un serviciu independent. Nu este afiliat cu Google și nu este aprobat sau sponsorizat de Google. Google și Google Business Profile sunt mărci ale Google LLC.",
      ] },
      { id: "acceptable-use", h: "5. Utilizare acceptabilă", body: [
        "Nu ai voie:",
        { ul: [
          "să faci inginerie inversă, să decompilezi sau să copiezi serviciul, cu excepția cazurilor permise de lege;",
          "să extragi automat date din serviciu (scraping) sau să îl accesezi prin mijloace automate, altfel decât prin funcțiile pe care le oferim;",
          "să ocolești sau să testezi măsurile de securitate, limitele de trimitere sau controalele de acces;",
          "să accesezi sau să încerci să accesezi contul ori datele altei afaceri;",
          "să încarci sau să publici conținut ilegal, defăimător, abuziv sau discriminatoriu, conținut care încalcă drepturile altora ori programe malițioase;",
          "să folosești numerele de telefon sau mesajele clienților în alt scop decât pentru a reveni la ei în legătură cu feedbackul lor.",
        ] },
      ] },
      { id: "third-parties", h: "6. Servicii terțe și disponibilitate", body: [
        "Serviciul se bazează pe furnizori terți, printre care Vercel, Supabase, Resend și Google (inclusiv Google Business Profile API). Disponibilitatea, termenii, limitele și funcțiile acestora se pot schimba. Nu garantăm funcționarea neîntreruptă a serviciului sau a vreunui API terț și nu răspundem pentru modificările, limitările, suspendările sau întreruperile decise de Google sau de alți furnizori. Folosirea serviciilor Google este supusă și termenilor Google.",
      ] },
      { id: "ip", h: "7. Proprietate intelectuală și conținutul tău", body: [
        "{app} păstrează toate drepturile asupra serviciului, software-ului și designului său, precum și asupra numelui și identității vizuale {app}. Îți acordăm un drept limitat, neexclusiv, netransferabil și revocabil de a folosi serviciul pentru afacerea ta cât timp contul este activ.",
        "Păstrezi dreptul de proprietate asupra informațiilor afacerii, logoului, înregistrărilor de feedback și răspunsurilor pe care le aprobi. Îi acorzi {app} o licență limitată de a găzdui, prelucra, afișa și transmite acest conținut doar în măsura necesară pentru a-ți furniza serviciul.",
      ] },
      { id: "termination", h: "8. Încetare și suspendare", body: [
        "Poți renunța oricând la serviciu și ne poți cere ștergerea contului scriind la [{email}](mailto:{email}). Poți revoca oricând și accesul Google din [permisiunile contului Google](https://myaccount.google.com/permissions).",
        "Putem suspenda sau închide conturile care încalcă acești Termeni, politicile Google sau legea ori care creează riscuri de securitate sau de abuz. Când este rezonabil, te anunțăm înainte și îți dăm posibilitatea să remediezi problema. La închiderea contului, datele sunt șterse conform [Politicii de confidențialitate](/privacy).",
      ] },
      { id: "liability", h: "9. Exonerarea de garanții și limitarea răspunderii", body: [
        "Serviciul este oferit „ca atare” și „în funcție de disponibilitate”. Nu garantăm un anumit număr de recenzii, anumite note, răspunsuri ale clienților sau rezultate de afaceri.",
        "În limitele permise de lege, {app} nu răspunde pentru pierderi indirecte sau subsecvente, cum ar fi profitul, veniturile, datele sau reputația pierdute, iar răspunderea noastră totală pentru orice pretenție legată de serviciu este limitată la cea mai mare valoare dintre suma plătită pentru serviciu în cele 12 luni anterioare pretenției și 100 EUR.",
        "Nimic din acești Termeni nu exclude sau limitează răspunderea care nu poate fi exclusă sau limitată prin lege, cum ar fi răspunderea pentru fraudă, intenție sau culpă gravă, ori drepturile imperative pe care le ai conform legii aplicabile.",
      ] },
      { id: "law", h: "10. Legea aplicabilă și soluționarea litigiilor", body: [
        "Acești Termeni sunt guvernați de legea română și de legislația aplicabilă a Uniunii Europene. Litigiile vor fi soluționate de instanțele competente din România, fără a aduce atingere protecțiilor imperative de care beneficiezi conform legii țării în care locuiești. Înainte de a merge în instanță, te rugăm să ne scrii la [{email}](mailto:{email}), ca să încercăm să rezolvăm problema pe cale amiabilă.",
      ] },
      { id: "changes", h: "11. Modificarea Termenilor și contact", body: [
        "Putem actualiza acești Termeni pe măsură ce serviciul evoluează. Vom actualiza data „Ultima actualizare” și îi vom anunța pe utilizatorii înregistrați despre modificările importante prin email sau în aplicație, înainte ca acestea să intre în vigoare. Dacă folosești în continuare serviciul după aceea, se aplică Termenii actualizați.",
        "Întrebări despre acești Termeni: [{email}](mailto:{email}).",
      ] },
    ],
    contactLabel: "Contact:",
  }),
  accessibility: legalDoc({
    title: "Accesibilitate",
    intro: "Vrem ca oricine să poată nota o vizită, citi paginile noastre și folosi panoul {app}, inclusiv persoanele care folosesc tastatura, un cititor de ecran, mărirea textului sau contrastul ridicat.",
    sections: [
      { id: "target", h: "1. Ținta noastră", body: [
        "Ținta noastră este nivelul AA din Web Content Accessibility Guidelines (WCAG) 2.1 și criteriile de nivel AA adăugate în WCAG 2.2.",
      ] },
      { id: "status", h: "2. Unde suntem acum", body: [
        "Verificăm singuri paginile, cu teste automate (axe-core) și din tastatură, în engleză și română, pe temele luminoasă și întunecată și pe ecrane de la 320 px lățime. Nu s-a făcut încă un audit independent, deci nu afirmăm conformitate deplină.",
        { ul: [
          "Nota de 1–5 stele merge din tastatură: săgețile o schimbă, Enter sau Spațiu o alege, iar cititoarele de ecran anunță fiecare stea.",
          "Limba paginii este anunțată corect în engleză și română.",
          "Erorile și confirmările sunt anunțate, iar Esc închide ferestrele și renunță la confirmări.",
          "Animațiile sunt oprite dacă dispozitivul tău cere mișcare redusă.",
        ] },
      ] },
      { id: "limits", h: "3. Limitări cunoscute", body: [
        { ul: [
          "Cardurile QR tipărite și PDF-ul care se poate salva din fereastra de printare sunt făcute pentru hârtie: PDF-ul este creat de browserul tău și este posibil să nu poată fi citit de un cititor de ecran. Aceeași pagină de recenzie se poate deschide oricând din link.",
          "Verificarea anti-bot de pe paginile de recenzie (Cloudflare Turnstile) vine de la Cloudflare. De obicei este invizibilă; dacă cere o acțiune, nu controlăm cât de accesibil este acel pas.",
          "Numele afacerilor, logourile și mesajele vin de la afaceri și de la clienții lor, iar noi nu le putem garanta calitatea.",
          "Paginile Google și WhatsApp deschise din {app} nu sunt controlate de noi.",
          "Nu am testat toate combinațiile de browser și cititor de ecran.",
        ] },
      ] },
      { id: "law", h: "4. Contextul legal", body: [
        "{app} este un serviciu pentru afaceri (B2B). Actul european privind accesibilitatea (Directiva (UE) 2019/882, în România Legea nr. 232/2022) acoperă anumite produse și servicii pentru consumatori și exceptează microîntreprinderile care oferă servicii. În funcție de situație, este posibil ca aceste reguli să nu se aplice {app}. Păstrăm oricum ținta de mai sus, fiindcă paginile de recenzie sunt folosite de orice client.",
      ] },
      { id: "feedback", h: "5. Spune-ne despre o problemă", body: [
        "Scrie-ne la [{email}](mailto:{email}) cu adresa paginii, ce încercai să faci și, dacă vrei, browserul și tehnologia asistivă folosite. Dacă nu poți folosi o pagină, spune-ne de ce ai nevoie și te ajutăm prin email.",
      ] },
    ],
    contactLabel: "Sesizări despre accesibilitate:",
  }),
};

export const LEGAL: Record<Lang, LegalDocs> = { en, ro };
