import { supabaseServer } from "@/lib/supabase/server";
import { requestOrigin } from "@/lib/origin";
import DashboardClient, { type Funnel } from "./DashboardClient";

export default async function Dashboard() {
  const sb = await supabaseServer();
  const { data: biz } = await sb.from("businesses").select("*").order("created_at").limit(1).maybeSingle();
  const { data: items } = biz
    ? await sb.from("feedback").select("*").eq("business_id", biz.id).order("created_at", { ascending: false }).limit(200)
    : { data: [] };
  const funnel = biz ? await loadFunnel(sb, biz.id) : null;
  return <DashboardClient business={biz} initialItems={items ?? []} origin={await requestOrigin()} funnel={funnel} />;
}

// Numărători exacte (head: true = fără rânduri). RLS limitează la afacerea proprie.
// Dacă migrarea 004 nu e rulată încă, tabelul lipsește: întoarcem null, pagina merge mai departe.
async function loadFunnel(sb: Awaited<ReturnType<typeof supabaseServer>>, id: string): Promise<Funnel | null> {
  const count = (kind: string) =>
    sb.from("funnel_events").select("id", { count: "exact", head: true }).eq("business_id", id).eq("kind", kind);
  const [views, clicks, ratings] = await Promise.all([
    count("view"),
    count("google_click"),
    sb.from("feedback").select("id", { count: "exact", head: true }).eq("business_id", id),
  ]);
  if (views.error || clicks.error) return null;
  return { scans: views.count ?? 0, ratings: ratings.count ?? 0, googleClicks: clicks.count ?? 0 };
}
