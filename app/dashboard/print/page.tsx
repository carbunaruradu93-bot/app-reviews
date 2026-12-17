import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { requestOrigin } from "@/lib/origin";
import PrintCard from "./PrintCard";
import { isLang } from "@/lib/lang";

export const metadata: Metadata = { title: "Print QR card", robots: { index: false, follow: false } };

// Protejat de middleware (/dashboard/:path*); RLS întoarce doar afacerea proprietarului logat.
export default async function PrintPage() {
  const sb = await supabaseServer();
  const { data: biz } = await sb.from("businesses").select("*").order("created_at").limit(1).maybeSingle();
  if (!biz) redirect("/dashboard");
  return <PrintCard name={biz.name} logoUrl={biz.logo_url ?? null} url={`${await requestOrigin()}/r/${biz.slug}`}
    bizLang={isLang(biz.default_lang) ? biz.default_lang : null} />;
}
