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

export default async function Page({ params }: Params) {
  const { slug } = await params;
  const biz = await getBusiness(slug);
  if (!biz) notFound();
  return <RatingFlow slug={slug} name={biz.name} googleUrl={biz.google_review_url} logoUrl={biz.logo_url ?? null} />;
}
