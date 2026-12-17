import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requestOrigin } from "@/lib/origin";
import DashboardClient from "./DashboardClient";
import type { Stats } from "./stats";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

type Sb = Awaited<ReturnType<typeof supabaseServer>>;

export default async function Dashboard() {
  const sb = await supabaseServer();
  const { data: biz } = await sb.from("businesses").select("*").order("created_at").limit(1).maybeSingle();
  const { data: items } = biz
    ? await sb.from("feedback").select("*").eq("business_id", biz.id).order("created_at", { ascending: false }).limit(200)
    : { data: [] };
  const stats = biz ? await loadStats(sb, biz.id) : null;
  return <DashboardClient business={biz} initialItems={items ?? []} origin={await requestOrigin()} stats={stats} />;
}

// RPC-ul business_stats (migrarea 005): un singur apel, SECURITY DEFINER care verifică proprietarul.
// La eroare secțiunea „Rezultate” se ascunde (KPI-urile cad pe lista încărcată); pagina nu se strică.
async function loadStats(sb: Sb, id: string): Promise<Stats | null> {
  const { data, error } = await sb.rpc("business_stats", { p_business_id: id });
  if (!error && data?.ranges?.all) return { ranges: data.ranges, daily: data.daily ?? [] };
  console.error("business_stats failed", error?.code ?? "no data");
  return null;
}
