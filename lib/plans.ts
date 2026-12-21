// Planurile și prețurile: singura sursă pentru pagina /pricing și, mai târziu, pentru verificarea accesului
// pe server (etapa 2: tabelul subscriptions + getEntitlements). Fără importuri „@/”: testele îl citesc direct.
// Prețuri finale în RON, cu TVA inclus. Nimic nu se încasează în pilot.

export type PlanId = "start" | "pro";

// Funcțiile pe care un plan le poate include. Pagina publică /r/[slug] și butonul Google
// NU sunt aici: merg pentru toate firmele, cu sau fără abonament (fără review gating, QR-urile printate rămân valide).
export type Feature =
  | "feedback_inbox"
  | "email_alerts"
  | "stats"
  | "print_card"
  | "google_reviews"
  | "google_replies"
  | "ai_drafts"
  | "priority_support";

// false = încă nu există în aplicație: pagina o arată „În curând”, iar etapa 2 nu o poate debloca
export const FEATURE_LIVE: Record<Feature, boolean> = {
  feedback_inbox: true,
  email_alerts: true,
  stats: true,
  print_card: true,
  google_reviews: true,
  google_replies: true,
  ai_drafts: false,
  priority_support: true,
};

export type Plan = {
  id: PlanId;
  priceRon: number; // pe lună, TVA inclus
  features: readonly Feature[];
  limits: { locations: number; aiDraftsPerMonth: number };
};

const START_FEATURES: readonly Feature[] = [
  "feedback_inbox", "email_alerts", "stats", "print_card", "google_reviews", "google_replies",
];

export const PLANS: Record<PlanId, Plan> = {
  start: { id: "start", priceRon: 99, features: START_FEATURES, limits: { locations: 1, aiDraftsPerMonth: 0 } },
  pro: {
    id: "pro", priceRon: 149,
    features: [...START_FEATURES, "ai_drafts", "priority_support"],
    limits: { locations: 1, aiDraftsPerMonth: 100 },
  },
};

export const PLAN_ORDER: readonly PlanId[] = ["start", "pro"];
export const CURRENCY = "RON";
export const TRIAL_DAYS = 14;
export const EXTRA_LOCATION_RON = 49; // pe lună, pentru fiecare locație în plus (multi-locație: în curând)
export const MULTI_LOCATION_LIVE = false;

export const isPlanId = (v: unknown): v is PlanId => v === "start" || v === "pro";

// Planul include funcția și funcția există deja în aplicație
export function planHas(plan: PlanId, feature: Feature): boolean {
  return FEATURE_LIVE[feature] && PLANS[plan].features.includes(feature);
}

// Funcțiile pe care Pro le are în plus față de Start (pentru „Tot din Start, plus:”)
export function extraFeatures(plan: PlanId, base: PlanId): Feature[] {
  const have = new Set(PLANS[base].features);
  return PLANS[plan].features.filter((f) => !have.has(f));
}

// Total lunar: planul + locațiile în plus (prima locație e inclusă)
export function monthlyTotal(plan: PlanId, locations = 1): number {
  const n = Math.max(1, Math.floor(locations));
  return PLANS[plan].priceRon + (n - 1) * EXTRA_LOCATION_RON;
}

