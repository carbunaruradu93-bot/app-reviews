import type { MetadataRoute } from "next";
import { APP_DOMAIN } from "@/lib/site-config";

// Doar producția se indexează; preview-urile Vercel și localul spun „nu indexa”.
// Paginile clienților (/r/…), panoul și autentificarea au și ele noindex în metadate.
export default function robots(): MetadataRoute.Robots {
  if (process.env.VERCEL_ENV !== "production") return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/dashboard", "/r/", "/auth/", "/api/", "/reset-password"] },
    sitemap: `${APP_DOMAIN}/sitemap.xml`,
    host: APP_DOMAIN,
  };
}
