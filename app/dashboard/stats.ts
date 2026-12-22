// Forma datelor pentru secțiunea „Rezultate” (comună serverului și clientului).
// Fișier fără "use client": constantele exportate dintr-un modul client nu ajung ca valori pe server.
export const TREND_DAYS = 14;

export type RangeKey = "7" | "30" | "all";

export type RangeStats = {
  scans: number;
  google: number;
  ratings: number;
  private: number;       // feedback scris la note de 1–3★
  dist: number[];        // [1★, 2★, 3★, 4★, 5★]
};

export type DayStats = { d: string; scans: number; ratings: number }; // d = YYYY-MM-DD (Europe/Bucharest)

// Din RPC-ul business_stats (migrarea 005): perioadele 7 / 30 / tot timpul + scanări și note pe zile
export type Stats = { ranges: Partial<Record<RangeKey, RangeStats>>; daily: DayStats[] };

// Raportul real (≥ 0; null fără numitor). NU e plafonat la 1 (audit BUG-002): mai multe note sau clicuri
// decât vizite înseamnă că unele vizite nu s-au numărat (blocate de browser / ad blocker, sau mai vechi
// decât urmărirea vizitelor). fmtPct arată atunci „>100%”, iar panoul explică de ce (undercounted).
export const ratio = (part: number | null, whole: number | null) =>
  part === null || whole === null || whole <= 0 ? null : Math.max(0, part / whole);

// Peste 100%: „>100%”, nu o cifră falsă de 100% și nici un procent uriaș fără sens
export const fmtPct = (r: number | null) => (r === null ? "–" : r > 1 ? ">100%" : `${Math.round(r * 100)}%`);

// Lățimea unei bare: între 0 și 1, chiar dacă raportul e peste 100%
export const barFill = (r: number | null) => Math.min(1, Math.max(0, r ?? 0));

// Vizitele sunt sub-numărate: mai multe note sau clicuri Google decât vizite în perioadă
export const visitsUndercounted = (s: { scans: number; ratings: number; google: number }) =>
  s.ratings > s.scans || s.google > s.scans;

// Lista de feedback din panou: rânduri pe pagină (prima de pe server, restul cu „Încarcă mai vechi”)
// și numerele din file pentru toate rândurile. Aici, nu în DashboardClient: o constantă exportată
// dintr-un modul "use client" nu poate fi folosită în page.tsx (server).
export const FEEDBACK_PAGE = 200;
export type FeedbackCounts = { unread: number; resolved: number; all: number };
