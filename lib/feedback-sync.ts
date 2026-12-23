// Starea locală a listei de feedback din panou (DashboardClient) față de datele serverului.
// Funcții pure (testate direct din tests/*.test.mjs).

type Row = { id: string; status: string; message: string | null; created_at: string };
export type Counts = { unread: number; resolved: number; all: number };

export const isSilent = (i: Pick<Row, "message">) => !i.message?.trim();
export const isUnread = (i: Pick<Row, "message" | "status">) => !isSilent(i) && i.status === "new";
export const isResolved = (i: Pick<Row, "message" | "status">) => !isSilent(i) && i.status !== "new";

// Numerele din file după o acțiune; `was` = rândul așa cum era chiar înainte (lipsă = nimic de schimbat)
export const countsAfterResolve = (c: Counts, was: Row | undefined): Counts =>
  was && isUnread(was) ? { ...c, unread: c.unread - 1, resolved: c.resolved + 1 } : c;
export const countsAfterRemove = (c: Counts, was: Row | undefined): Counts =>
  was ? { all: c.all - 1, unread: c.unread - (isUnread(was) ? 1 : 0), resolved: c.resolved - (isResolved(was) ? 1 : 0) } : c;

// Ordinea serverului (created_at desc, id desc): `a` e mai vechi decât `b`? Date.parse taie
// microsecundele Postgres, deci la aceeași milisecundă comparăm textul.
function older(a: Row, b: Row): boolean {
  const d = Date.parse(a.created_at) - Date.parse(b.created_at);
  if (d) return d < 0;
  return a.created_at === b.created_at ? a.id < b.id : a.created_at < b.created_at;
}

// Necititele mai vechi decât prima pagină (serverul le trimite separat, ca fila „Necitite” să nu fie goală când
// numărul ei nu e 0). Stau în afara listei principale, care rămâne fără goluri pentru „Încarcă mai vechi”.
// La un răspuns de server pornit înaintea unei acțiuni locale: ca mai jos, acțiunea locală câștigă.
export function mergeOlderUnread<T extends Row>(p: { local: readonly T[]; fresh: readonly T[]; counts: Counts | null; removed: ReadonlySet<string> })
  : { items: T[]; counts: Counts | null } {
  const localById = new Map(p.local.map((i) => [i.id, i]));
  let counts = p.counts;
  const items: T[] = [];
  for (const row of p.fresh) {
    if (p.removed.has(row.id)) { counts = counts && countsAfterRemove(counts, row); continue; }
    const mine = localById.get(row.id);
    if (mine && isResolved(mine)) { counts = counts && countsAfterResolve(counts, row); items.push(mine); }
    else items.push(row);
  }
  return { items, counts };
}

// Lista principală + necititele mai vechi care nu sunt deja în ea (după „Încarcă mai vechi” ajung în ambele)
export function withOlderUnread<T extends Row>(items: readonly T[], olderUnread: readonly T[]): T[] {
  if (!olderUnread.length) return [...items];
  const seen = new Set(items.map((i) => i.id));
  return [...items, ...olderUnread.filter((i) => !seen.has(i.id))];
}

// Datele noi de la router.refresh() (prima pagină + numerele) peste lista locală:
//  - rândurile din prima pagină vin de pe server (apar cele noi, dispar cele șterse din alt tab);
//  - paginile mai vechi, încărcate cu „Încarcă mai vechi”, rămân; dacă prima pagină nu se mai leagă de
//    ele (peste o pagină de rânduri noi), le lăsăm, altfel ar rămâne o gaură în listă;
//  - un răspuns pornit înaintea unei acțiuni locale nu readuce un rând șters și nu redeschide unul rezolvat.
export function mergeServerFeedback<T extends Row>(p: {
  local: readonly T[]; fresh: readonly T[]; counts: Counts | null; removed: ReadonlySet<string>; pageSize: number; hadMore: boolean;
}): { items: T[]; counts: Counts | null; hasMore: boolean } {
  const localById = new Map(p.local.map((i) => [i.id, i]));
  let counts = p.counts;
  const items: T[] = [];
  for (const row of p.fresh) {
    if (p.removed.has(row.id)) { counts = counts && countsAfterRemove(counts, row); continue; }
    const mine = localById.get(row.id);
    if (mine && mine.status !== "new" && row.status === "new") {
      counts = counts && countsAfterResolve(counts, row);
      items.push({ ...row, status: mine.status });
    } else items.push(row);
  }
  const full = p.fresh.length >= p.pageSize; // altfel serverul a trimis deja toate rândurile
  const last = p.fresh[p.fresh.length - 1];
  const linked = full && p.fresh.some((r) => localById.has(r.id));
  if (linked) items.push(...p.local.filter((i) => older(i, last)));
  return { items, counts, hasMore: full && (counts ? counts.all > items.length : linked ? p.hadMore : true) };
}
