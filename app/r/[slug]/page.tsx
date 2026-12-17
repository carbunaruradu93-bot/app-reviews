import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import RatingFlow from "./RatingFlow";

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sb = await supabaseServer();
  const { data } = await sb.rpc("public_business", { p_slug: slug });
  const biz = data?.[0];
  if (!biz) notFound();
  return <RatingFlow slug={slug} name={biz.name} googleUrl={biz.google_review_url} logoUrl={biz.logo_url ?? null} />;
}
