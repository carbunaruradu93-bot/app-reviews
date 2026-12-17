import { headers } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import DashboardClient from "./DashboardClient";

export default async function Dashboard() {
  const sb = await supabaseServer();
  const { data: biz } = await sb.from("businesses").select("*").order("created_at").limit(1).maybeSingle();
  const { data: items } = biz
    ? await sb.from("feedback").select("*").eq("business_id", biz.id).order("created_at", { ascending: false }).limit(200)
    : { data: [] };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return <DashboardClient business={biz} initialItems={items ?? []} origin={`${proto}://${host}`} />;
}
