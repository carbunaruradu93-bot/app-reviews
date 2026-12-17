import { supabaseServer } from "@/lib/supabase/server";
import DashboardClient from "./DashboardClient";

export default async function Dashboard() {
  const sb = await supabaseServer();
  const { data: biz } = await sb.from("businesses").select("*").order("created_at").limit(1).maybeSingle();
  const { data: items } = biz
    ? await sb.from("feedback").select("*").eq("business_id", biz.id).order("created_at", { ascending: false }).limit(200)
    : { data: [] };
  return <DashboardClient business={biz} initialItems={items ?? []} />;
}
