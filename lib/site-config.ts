// Date de brand și contact într-un singur loc. Folosite de toate paginile, metadatele SEO
// (app/layout.tsx), cardul QR printabil și textele legale. Schimbă numele / grafia doar aici.
export const APP_NAME = "e-Kudos";
export const APP_SLUG = "e-kudos"; // pentru nume tehnice (fișiere, identificatori); nu schimba cheile din localStorage
export const APP_DESCRIPTION = "Collect customer feedback and Google reviews for your local business, and respond quickly.";

// PLACEHOLDER până la cumpărarea domeniului .com final (vezi docs/LAUNCH_CHECKLIST.md).
// lib/origin.ts rămâne neschimbat până la lansare.
export const APP_DOMAIN = "https://yourdomain.com";
export const CONTACT_EMAIL = "hello@yourdomain.com";
export const COMPANY_LEGAL_NAME = "[Your Company / Legal Name]";
export const COMPANY_LOCATION = "[City, Country]";
// Data ultimei actualizări a textelor legale (afișată pe /privacy și /terms)
export const LEGAL_UPDATED = "2026-12-17";

// Logo final (opțional): pune fișierul în public/brand/ și setează calea aici, ex. "/brand/logo.svg".
// Cât timp e null, <BrandMark /> desenează semnul SVG provizoriu.
export const BRAND_LOGO_SRC: string | null = null;
