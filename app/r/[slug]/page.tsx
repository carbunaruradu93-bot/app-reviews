import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { APP_NAME } from "@/lib/site-config";
import RatingFlow from "./RatingFlow";

type Params = { params: Promise<{ slug: string }> };

// O singură cerere per randare, folosită și de metadate și de pagină
const getBusiness = cache(async (slug: string) => {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("public_business", { p_slug: slug });
  return data?.[0] ?? null;
});

// Numele afacerii primul; pagina clientului nu se indexează (link privat, primit prin QR)
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const biz = await getBusiness(slug);
  const robots = { index: false, follow: false };
  if (!biz) return { robots };
  const title = biz.name as string;
  return {
    title, robots,
    openGraph: { siteName: APP_NAME, title: `${title} · ${APP_NAME}` },
    twitter: { card: "summary", title: `${title} · ${APP_NAME}` },
  };
}

// Doar linkuri https:// complete ajung pe pagina clientului (și migrarea 006 le impune în DB);
// orice altă valoare veche (http:, data:, javascript:) e tratată ca „fără link”.
function safeGoogleUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

export default async function Page({ params }: Params) {
  const { slug } = await params;
  const biz = await getBusiness(slug);
  if (!biz) notFound();
  return <RatingFlow slug={slug} name={biz.name} googleUrl={safeGoogleUrl(biz.google_review_url)} logoUrl={biz.logo_url ?? null} />;
}
