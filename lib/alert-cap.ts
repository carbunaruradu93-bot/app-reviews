// Plafoanele alertelor e-mail din app/api/notify, calculate din tabelul alert_log (migrarea 009).
// Fără importuri (testat direct din tests/*.test.mjs).
//   - cel mult o alertă pe rând de feedback;
//   - cel mult ALERTS_PER_HOUR pe oră și ALERTS_PER_BUSINESS_DAY în 24 h per afacere: o afacere
//     (sau un val de feedback fals pe pagina ei) își consumă doar propriul buget, nu pe al altora;
//   - un întrerupător global, ALERT_GLOBAL_DAILY_CAP (implicit 70) în 24 h pentru toate afacerile:
//     cota Resend Free (~100/zi) e comună cu emailurile Supabase Auth (confirmare cont, resetare parolă).
//     Ridică-l în Vercel când treci pe un plan Resend plătit.
//   - primele ALERTS_RESERVED_PER_BUSINESS alerte pe zi ale fiecărei afaceri trec de întrerupătorul global,
//     ca altele să nu o lase fără emailuri, dar nu peste GLOBAL_HARD_FACTOR × plafon (rămâne loc pentru Auth).
// Orice alertă oprită de un plafon se notează în alert_failures (reason = "cap:<motiv>"), deci nu se
// pierde în tăcere: apare în interogarea săptămânală din migrarea 010 și poate fi retrimisă.
export const ALERTS_PER_HOUR = 15;
export const ALERTS_PER_BUSINESS_DAY = 30;
export const ALERTS_RESERVED_PER_BUSINESS = 5;
export const GLOBAL_HARD_FACTOR = 1.3; // 70 → 91 din ~100 pe zi
export const DEFAULT_GLOBAL_ALERTS_PER_DAY = 70;
export const globalHardCap = (globalDay: number) => Math.floor(globalDay * GLOBAL_HARD_FACTOR);

// Plafonul global din env: întreg 1–100000; orice altceva (lipsă, 0, text) → implicit 70.
// ALERT_GLOBAL_DAILY_CAP are prioritate; ALERTS_DAILY_CAP e numele vechi (tot global), păstrat ca fallback.
export function globalDailyCap(env: Record<string, string | undefined>): number {
  for (const raw of [env.ALERT_GLOBAL_DAILY_CAP, env.ALERTS_DAILY_CAP]) {
    const s = (raw ?? "").trim();
    if (!s) continue;
    const n = Number(s);
    if (Number.isInteger(n) && n >= 1 && n <= 100_000) return n;
  }
  return DEFAULT_GLOBAL_ALERTS_PER_DAY;
}

// hourly_cap / daily_cap = bugetul acestei afaceri; global_cap = întrerupătorul comun
export type CapSkip = "already_alerted" | "hourly_cap" | "daily_cap" | "global_cap";

export type CapCounts = { forRow: number; businessLastHour: number; businessLastDay: number; allLastDay: number };
export type CapLimits = { perHour: number; perBusinessDay: number; globalDay: number };

// Aceleași reguli, atomic, în Postgres: reserve_alert (migrarea 020). Funcția de aici rămâne doar până e rulată.
export function capDecision(counts: CapCounts, limits: CapLimits): CapSkip | null {
  if (counts.forRow > 0) return "already_alerted";
  if (counts.businessLastHour >= limits.perHour) return "hourly_cap";
  if (counts.businessLastDay >= limits.perBusinessDay) return "daily_cap";
  const reserved = counts.businessLastDay < ALERTS_RESERVED_PER_BUSINESS;
  if (counts.allLastDay >= (reserved ? globalHardCap(limits.globalDay) : limits.globalDay)) return "global_cap";
  return null;
}

// Plafoanele (nu și „deja trimis”) se notează în alert_failures, ca alerta să nu dispară în tăcere
export const capFailureReason = (skip: CapSkip): string | null =>
  skip === "already_alerted" ? null : `cap:${skip}`;
