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

// Raport sigur între 0 și 1 (null fără numitor). Plafonat la 1: notele mai vechi decât
// urmărirea scanărilor ar da altfel peste 100%.
export const ratio = (part: number | null, whole: number | null) =>
  part === null || whole === null || whole <= 0 ? null : Math.min(1, Math.max(0, part / whole));

export const fmtPct = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);

// Lista de feedback din panou: rânduri pe pagină (prima de pe server, restul cu „Încarcă mai vechi”)
// și numerele din file pentru toate rândurile. Aici, nu în DashboardClient: o constantă exportată
// dintr-un modul "use client" nu poate fi folosită în page.tsx (server).
export const FEEDBACK_PAGE = 200;
export type FeedbackCounts = { unread: number; resolved: number; all: number };
