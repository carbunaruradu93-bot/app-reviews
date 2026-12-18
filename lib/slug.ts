// Adresa paginii publice (/r/<slug>), generată la crearea afacerii (DashboardClient).
// Forma: <nume fără diacritice, max 40>-<4 caractere a-z0-9>, ex. „frizeria-stefan-k3x9”.
// Baza de date impune același format (migrarea 011, businesses_slug_format); schimbați-le împreună.
export const SLUG_PATTERN_SOURCE = "^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$"; // 3–60 caractere, fără „-” la capete
export const SLUG_PATTERN = new RegExp(SLUG_PATTERN_SOURCE);

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Nume fără litere latine (ex. „☕”, chirilică) → „business-xxxx”, nu „-xxxx”.
// padEnd: Math.random() poate da foarte rar mai puțin de 4 cifre în baza 36 (ex. 0.5 → „i”).
export const makeSlug = (name: string, rand: () => number = Math.random) =>
  `${slugify(name).slice(0, 40).replace(/-+$/, "") || "business"}-${rand().toString(36).slice(2, 6).padEnd(4, "0")}`;
