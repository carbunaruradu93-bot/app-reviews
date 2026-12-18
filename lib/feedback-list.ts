// Lista de feedback din panou (DashboardClient): filtru pe stele, sortare și pagini de câte 10.
// Totul în browser, peste rândurile deja încărcate (primele FEEDBACK_PAGE = 200, plus „Încarcă mai vechi”);
// numerele din file rămân cele de pe server. Peste ~1.000 de rânduri pe afacere merită paginare pe
// server (.range()) în loc de aceasta. Fără importuri (testat direct din tests/*.test.mjs).

export type StarFilter = "all" | 1 | 2 | 3 | 4 | 5;
export type SortOrder = "newest" | "oldest" | "rating_asc" | "rating_desc";
export const STAR_VALUES = [1, 2, 3, 4, 5] as const;
export const SORT_ORDERS: readonly SortOrder[] = ["newest", "oldest", "rating_asc", "rating_desc"];
export const PAGE_SIZE = 10;

export type FeedbackRow = { id: string; rating: number; created_at: string };

export const isStarFilter = (v: unknown): v is StarFilter => v === "all" || STAR_VALUES.includes(v as 1);
export const isSortOrder = (v: unknown): v is SortOrder => SORT_ORDERS.includes(v as SortOrder);

// Câte rânduri are fiecare notă (index 0 = 1★ … 4 = 5★), în fila activă
export function starCounts(rows: readonly FeedbackRow[]): [number, number, number, number, number] {
  const c: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  for (const r of rows) if (r.rating >= 1 && r.rating <= 5) c[r.rating - 1]++;
  return c;
}

export const filterByStars = <T extends FeedbackRow>(rows: readonly T[], stars: StarFilter): T[] =>
  stars === "all" ? [...rows] : rows.filter((r) => r.rating === stars);

// Data: întâi ca moment (Date.parse), apoi textul (Postgres dă microsecunde, Date doar milisecunde),
// apoi id-ul, ca ordinea să fie stabilă și aceeași cu a serverului (created_at desc, id desc).
const byDateDesc = (a: FeedbackRow, b: FeedbackRow): number => {
  const ta = Date.parse(a.created_at), tb = Date.parse(b.created_at);
  if (ta !== tb && !Number.isNaN(ta) && !Number.isNaN(tb)) return tb - ta;
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? 1 : -1;
  return a.id === b.id ? 0 : a.id < b.id ? 1 : -1;
};

// La aceeași notă: cele mai noi întâi (apoi id), în ambele sensuri ale sortării după notă
export function sortFeedback<T extends FeedbackRow>(rows: readonly T[], order: SortOrder): T[] {
  const out = [...rows];
  switch (order) {
    case "oldest": return out.sort((a, b) => byDateDesc(b, a));
    case "rating_asc": return out.sort((a, b) => a.rating - b.rating || byDateDesc(a, b));
    case "rating_desc": return out.sort((a, b) => b.rating - a.rating || byDateDesc(a, b));
    default: return out.sort(byDateDesc);
  }
}

export const totalPages = (total: number, size = PAGE_SIZE): number => Math.max(1, Math.ceil(total / size));

// Pagina cerută, adusă în 1..totalPages (ex. după ștergerea ultimului rând de pe pagina 2 → pagina 1)
export function clampPage(page: number, total: number, size = PAGE_SIZE): number {
  const p = Number.isFinite(page) ? Math.floor(page) : 1;
  return Math.min(Math.max(1, p), totalPages(total, size));
}

export type FeedbackPage<T> = {
  items: T[];       // rândurile paginii curente
  page: number;     // pagina, deja limitată
  pages: number;    // numărul de pagini (minim 1)
  total: number;    // rânduri după filtru
  start: number;    // primul rând afișat, numerotat de la 1 (0 când lista e goală)
  end: number;      // ultimul rând afișat (0 când lista e goală)
};

export function pageOf<T>(rows: readonly T[], page: number, size = PAGE_SIZE): FeedbackPage<T> {
  const total = rows.length;
  const p = clampPage(page, total, size);
  const from = (p - 1) * size;
  const items = rows.slice(from, from + size);
  return { items, page: p, pages: totalPages(total, size), total, start: items.length ? from + 1 : 0, end: from + items.length };
}

// Fila activă → filtru → sortare → pagină
export function feedbackView<T extends FeedbackRow>(
  rows: readonly T[], opts: { stars: StarFilter; sort: SortOrder; page: number }, size = PAGE_SIZE,
): FeedbackPage<T> & { counts: [number, number, number, number, number] } {
  return { ...pageOf(sortFeedback(filterByStars(rows, opts.stars), opts.sort), opts.page, size), counts: starCounts(rows) };
}
