// Date de brand și contact într-un singur loc. Folosite de toate paginile, metadatele SEO
// (app/layout.tsx), cardul QR printabil și textele legale. Schimbă numele / grafia doar aici.
export const APP_NAME = "e-Kudos";
export const APP_SLUG = "e-kudos"; // pentru nume tehnice (fișiere, identificatori); nu schimba cheile din localStorage
export const APP_DESCRIPTION = "Collect customer feedback and Google reviews for your local business, and respond quickly.";

// Domeniul canonic de producție (fără „/” la final). Folosit pentru metadate, canonical,
// sitemap și, în producție, pentru linkurile publice și codurile QR (vezi lib/origin.ts).
// Opțional: NEXT_PUBLIC_SITE_URL îl suprascrie (ex. pentru un alt mediu); altfel e-kudos.com.
export const APP_DOMAIN = (process.env.NEXT_PUBLIC_SITE_URL || "https://e-kudos.com").replace(/\/+$/, "");
// Vizibil public (subsolul site-ului, /privacy, /terms). Activează Cloudflare Email Routing înainte de a-l face cunoscut.
export const CONTACT_EMAIL = "contact@e-kudos.com";
// Entitatea juridică (SRL, CUI, sediu): de completat înainte de facturare. Cât timp e null,
// paginile legale și subsolul folosesc APP_NAME, fără date inventate.
export const COMPANY_LEGAL_NAME: string | null = null;
export const COMPANY_LOCATION: string | null = null;
// Data ultimei actualizări a textelor legale (afișată pe /privacy și /terms)
export const LEGAL_UPDATED = "2026-12-18";

// Logo final (opțional): pune fișierul în public/brand/ și setează calea aici, ex. "/brand/logo.svg".
// Cât timp e null, <BrandMark /> desenează semnul SVG provizoriu.
export const BRAND_LOGO_SRC: string | null = null;
