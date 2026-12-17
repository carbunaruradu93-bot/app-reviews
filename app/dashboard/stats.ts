// Forma datelor pentru secțiunea „Impact și statistici” (comună serverului și clientului).
// Fișier fără "use client": constantele exportate dintr-un modul client nu ajung ca valori pe server.
export const TREND_DAYS = 14;

export type RangeKey = "7" | "30" | "all";

export type RangeStats = {
  scans: number | null;  // null = funnel_events lipsește (migrarea 004 nerulată)
  google: number | null;
  ratings: number;
  private: number;       // feedback scris la note de 1–3★
  dist: number[];        // [1★, 2★, 3★, 4★, 5★]
};

export type DayStats = { d: string; scans: number | null; ratings: number }; // d = YYYY-MM-DD (Europe/Bucharest)

// rpc: migrarea 005 rulată (toate perioadele + scanări pe zile); fallback: doar totaluri
export type Stats = { source: "rpc" | "fallback"; ranges: Partial<Record<RangeKey, RangeStats>>; daily: DayStats[] };

// Raport sigur între 0 și 1 (null fără numitor). Plafonat la 1: notele mai vechi decât
// urmărirea scanărilor ar da altfel peste 100%.
export const ratio = (part: number | null, whole: number | null) =>
  part === null || whole === null || whole <= 0 ? null : Math.min(1, Math.max(0, part / whole));

export const fmtPct = (r: number | null) => (r === null ? "–" : `${Math.round(r * 100)}%`);
