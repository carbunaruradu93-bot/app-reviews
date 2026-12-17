import { headers } from "next/headers";
import { APP_DOMAIN } from "./site-config";

// Adresa publică pentru linkurile și codurile QR generate pe server.
// - Producție pe Vercel (VERCEL_ENV=production): mereu domeniul canonic (https://e-kudos.com),
//   chiar dacă pagina a fost deschisă prin app-reviews-zeta.vercel.app. Așa, un card QR printat
//   nu poate ajunge să indice un domeniu tehnic.
// - Preview pe Vercel și local (next dev / next start): adresa cererii curente, ca linkurile
//   să funcționeze pe acel mediu (ex. http://localhost:3000).
export async function requestOrigin() {
  if (process.env.VERCEL_ENV === "production") return APP_DOMAIN;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}
