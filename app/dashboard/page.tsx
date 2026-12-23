import type { Metadata } from "next";
import { supabaseServer } from "@/lib/supabase/server";
import { requestOrigin } from "@/lib/origin";
import DashboardClient from "./DashboardClient";
import LoadError from "./LoadError";
import OwnerLangSync from "./OwnerLangSync";
import { FEEDBACK_PAGE, type FeedbackCounts, type Stats } from "./stats";
import { isUnread } from "@/lib/feedback-sync";
import { loadGoogleConnection, sessionClaims } from "@/lib/google-server";
import { parseGoogleBanner } from "@/lib/google-status";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

type Sb = Awaited<ReturnType<typeof supabaseServer>>;

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sb = await supabaseServer();
  // O eroare la citire NU înseamnă „fără afacere” / „fără feedback”: arătăm ecranul de eroare cu Reîncearcă
  // (altfel proprietarul ar vedea formularul de creare și ar putea face o a doua afacere, cu alt cod QR).
  const { data: biz, error: bizErr } = await sb.from("businesses").select("*").order("created_at").limit(1).maybeSingle();
  if (bizErr) {
    console.error("dashboard: business load failed", bizErr.code);
    return <LoadError />;
  }
  const { data: items, error: itemsErr } = biz
    ? await sb.from("feedback").select("*").eq("business_id", biz.id)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(FEEDBACK_PAGE)
    : { data: [], error: null };
  if (itemsErr) {
    console.error("dashboard: feedback load failed", itemsErr.code);
    return <LoadError />;
  }
  const [stats, counts, google] = biz
    ? await Promise.all([loadStats(sb, biz.id), loadCounts(sb, biz.id), sessionClaims(sb).then((c) => loadGoogleConnection(biz.id, c?.email ?? null))])
    : [null, null, null];
  const olderUnread = biz && counts && items ? await loadOlderUnread(sb, biz.id, items, counts.unread) : [];
  // Rezultatul conectării Google (/api/google/callback → ?google=…): doar valori din listă
  const sp = await searchParams;
  const googleBanner = google ? parseGoogleBanner(sp.google, sp.reason) : null;
  // OwnerLangSync: limba panoului → user_metadata.lang (limba e-mailurilor de alertă), fără UI
  return (
    <>
      <OwnerLangSync />
      <DashboardClient business={biz} initialItems={items ?? []} olderUnread={olderUnread} origin={await requestOrigin()} stats={stats} counts={counts}
        google={google} googleBanner={googleBanner} />
    </>
  );
}

// Numerele din file pentru TOATE rândurile, nu doar pentru cele încărcate (3 cereri HEAD count, RLS).
// Fără mesaj = message null (submit_feedback salvează nullif(trim(...), '')).
// La eroare: null, iar clientul numără lista încărcată (ca înainte); pagina nu cade din cauza asta.
async function loadCounts(sb: Sb, id: string): Promise<FeedbackCounts | null> {
  const base = () => sb.from("feedback").select("id", { count: "exact", head: true }).eq("business_id", id);
  const [all, unread, resolved] = await Promise.all([
    base(),
    base().not("message", "is", null).eq("status", "new"),
    base().not("message", "is", null).neq("status", "new"),
  ]);
  const err = all.error ?? unread.error ?? resolved.error;
  if (err || all.count === null || unread.count === null || resolved.count === null) {
    console.error("dashboard: feedback counts failed", err?.code ?? "no count");
    return null;
  }
  return { all: all.count, unread: unread.count, resolved: resolved.count };
}

// Necititele mai vechi decât rândurile încărcate, doar dacă există (o cerere în plus numai atunci).
// La eroare: listă goală; panoul spune că mai sunt necitite neîncărcate și oferă „Încarcă feedback mai vechi”.
async function loadOlderUnread(sb: Sb, id: string, items: { id: string; message: string | null; status: string; created_at: string }[], unread: number) {
  const last = items[items.length - 1];
  if (!last || items.length < FEEDBACK_PAGE || unread <= items.filter(isUnread).length) return [];
  const { data, error } = await sb.from("feedback").select("*").eq("business_id", id)
    .eq("status", "new").not("message", "is", null).lte("created_at", last.created_at)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(FEEDBACK_PAGE);
  if (error) { console.error("dashboard: older unread failed", error.code); return []; }
  const seen = new Set(items.map((i) => i.id));
  return (data ?? []).filter((r) => !seen.has(r.id));
}

// RPC-ul business_stats (migrarea 005): un singur apel, SECURITY DEFINER care verifică proprietarul.
// La eroare secțiunea „Rezultate” se ascunde (KPI-urile cad pe lista încărcată); pagina nu se strică.
async function loadStats(sb: Sb, id: string): Promise<Stats | null> {
  const { data, error } = await sb.rpc("business_stats", { p_business_id: id });
  if (!error && data?.ranges?.all) return { ranges: data.ranges, daily: data.daily ?? [] };
  console.error("business_stats failed", error?.code ?? "no data");
  return null;
}
