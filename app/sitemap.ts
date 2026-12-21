import type { MetadataRoute } from "next";
import { APP_DOMAIN, LEGAL_UPDATED } from "@/lib/site-config";

// Doar paginile publice, cu adresa canonică
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${APP_DOMAIN}/`, changeFrequency: "monthly", priority: 1 },
    { url: `${APP_DOMAIN}/pricing`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${APP_DOMAIN}/privacy`, lastModified: LEGAL_UPDATED, changeFrequency: "yearly", priority: 0.3 },
    { url: `${APP_DOMAIN}/terms`, lastModified: LEGAL_UPDATED, changeFrequency: "yearly", priority: 0.3 },
  ];
}
