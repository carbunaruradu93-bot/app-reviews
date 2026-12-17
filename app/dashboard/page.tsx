import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requestOrigin } from "@/lib/origin";
import DashboardClient from "./DashboardClient";
import { TREND_DAYS, type DayStats, type RangeStats, type Stats } from "./stats";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

type Sb = Awaited<ReturnType<typeof supabaseServer>>;
type FbRow = { rating: number; message: string | null; created_at: string };

export default async function Dashboard() {
  const sb = await supabaseServer();
  const { data: biz } = await sb.from("businesses").select("*").order("created_at").limit(1).maybeSingle();
  const { data: items } = biz
    ? await sb.from("feedback").select("*").eq("business_id", biz.id).order("created_at", { ascending: false }).limit(200)
    : { data: [] };
  const stats = biz ? await loadStats(sb, biz.id, items ?? []) : null;
  return <DashboardClient business={biz} initialItems={items ?? []} origin={await requestOrigin()} stats={stats} />;
}

// Varianta completă: RPC-ul business_stats (migrarea 005), un singur apel, SECURITY DEFINER care verifică proprietarul.
// Dacă 005 nu e rulată încă, cădem pe numărători totale (004) + feedbackul deja încărcat; pagina nu se strică.
async function loadStats(sb: Sb, id: string, items: FbRow[]): Promise<Stats> {
  const { data, error } = await sb.rpc("business_stats", { p_business_id: id });
  if (!error && data?.ranges?.all) return { source: "rpc", ranges: data.ranges, daily: data.daily ?? [] };
  return fallbackStats(sb, id, items);
}

async function fallbackStats(sb: Sb, id: string, items: FbRow[]): Promise<Stats> {
  const count = (kind: string) =>
    sb.from("funnel_events").select("id", { count: "exact", head: true }).eq("business_id", id).eq("kind", kind);
  const [views, clicks, ratings] = await Promise.all([
    count("view"),
    count("google_click"),
    sb.from("feedback").select("id", { count: "exact", head: true }).eq("business_id", id),
  ]);
  const tracked = !views.error && !clicks.error; // false = migrarea 004 lipsește
  const dist = [0, 0, 0, 0, 0];
  items.forEach((i) => { if (i.rating >= 1 && i.rating <= 5) dist[i.rating - 1]++; });
  const all: RangeStats = {
    scans: tracked ? views.count ?? 0 : null,
    google: tracked ? clicks.count ?? 0 : null,
    ratings: ratings.count ?? items.length,
    private: items.filter((i) => i.rating <= 3 && !!i.message).length,
    dist,
  };
  return { source: "fallback", ranges: { all }, daily: dailyFromItems(items) };
}

// Zilele calendaristice în Europe/Bucharest (aceeași regulă ca în SQL)
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Europe/Bucharest" });

function dailyFromItems(items: FbRow[]): DayStats[] {
  // Aritmetică pe date calendaristice în UTC: fără surprize la schimbarea orei (DST)
  const today = Date.parse(`${dayKey(new Date())}T00:00:00Z`);
  const days: DayStats[] = [];
  for (let k = TREND_DAYS - 1; k >= 0; k--) {
    days.push({ d: new Date(today - k * 86_400_000).toISOString().slice(0, 10), scans: null, ratings: 0 });
  }
  const byDay = new Map(days.map((x) => [x.d, x]));
  items.forEach((i) => { const x = byDay.get(dayKey(new Date(i.created_at))); if (x) x.ratings++; });
  return days;
}
