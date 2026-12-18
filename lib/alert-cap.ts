// Plafoanele alertelor e-mail din app/api/notify, calculate din tabelul alert_log (migrarea 009).
// Fără importuri (testat direct din tests/*.test.mjs).
//   - cel mult o alertă pe rând de feedback;
//   - cel mult ALERTS_PER_HOUR pe oră per afacere (un val de feedback fals nu umple căsuța proprietarului);
//   - cel mult ALERTS_DAILY_CAP în ultimele 24 h pentru TOATE afacerile: cota Resend Free (~100/zi)
//     e comună cu emailurile Supabase Auth (confirmare cont, resetare parolă) dacă SMTP-ul e Resend.
export const ALERTS_PER_HOUR = 15;
export const DEFAULT_ALERTS_PER_DAY = 70;

// ALERTS_DAILY_CAP din env: întreg 1–10000; orice altceva (lipsă, 0, text) → implicit 70
export function dailyCap(raw: string | undefined): number {
  const n = Number((raw ?? "").trim());
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : DEFAULT_ALERTS_PER_DAY;
}

export type CapSkip = "already_alerted" | "hourly_cap" | "daily_cap";

export function capDecision(
  counts: { forRow: number; businessLastHour: number; allLastDay: number },
  limits: { perHour: number; perDay: number },
): CapSkip | null {
  if (counts.forRow > 0) return "already_alerted";
  if (counts.businessLastHour >= limits.perHour) return "hourly_cap";
  if (counts.allLastDay >= limits.perDay) return "daily_cap";
  return null;
}
