import type { MetadataRoute } from "next";
import { APP_DOMAIN } from "@/lib/site-config";

// Doar producția se indexează; preview-urile Vercel și localul spun „nu indexa”.
// /r/… nu e blocat aici: crawlerul trebuie să poată citi noindex (metadate + antetul X-Robots-Tag din
// next.config.ts), altfel un link spre o pagină de client ar putea apărea în rezultate fără conținut.
// Panoul și autentificarea au și ele noindex.
export default function robots(): MetadataRoute.Robots {
  if (process.env.VERCEL_ENV !== "production") return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/auth/", "/api/", "/reset-password"] },
    sitemap: `${APP_DOMAIN}/sitemap.xml`,
    host: APP_DOMAIN,
  };
}
