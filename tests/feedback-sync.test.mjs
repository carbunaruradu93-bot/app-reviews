// Lista de feedback din panou față de datele serverului (lib/feedback-sync.ts). npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { countsAfterRemove, countsAfterResolve, mergeOlderUnread, mergeServerFeedback, withOlderUnread } from "../lib/feedback-sync.ts";

const row = (n, over = {}) => ({ id: `id-${n}`, status: "new", message: `m${n}`, created_at: new Date(Date.UTC(2026, 0, n)).toISOString(), ...over });
const range = (from, to) => { const out = []; for (let n = from; n >= to; n--) out.push(row(n)); return out; }; // cele mai noi întâi
const ids = (l) => l.map((i) => Number(i.id.slice(3)));
const merge = (o) => mergeServerFeedback({ counts: null, removed: new Set(), pageSize: 3, hadMore: false, ...o });
const C = { unread: 3, resolved: 0, all: 3 };

test("counts change once, and only for a row that was unread", () => {
  const once = countsAfterResolve(C, row(1));
  assert.deepEqual(once, { unread: 2, resolved: 1, all: 3 });
  assert.equal(countsAfterResolve(once, row(1, { status: "resolved" })), once);
  assert.equal(countsAfterResolve(C, row(1, { message: null })), C);
  assert.equal(countsAfterResolve(C, undefined), C);
  assert.deepEqual(countsAfterRemove(C, row(1)), { unread: 2, resolved: 0, all: 2 });
  assert.equal(countsAfterRemove(C, undefined), C);
});

test("refresh: new rows appear, rows deleted elsewhere disappear", () => {
  const m = merge({ local: range(2, 1), fresh: [row(3), row(1)], counts: { unread: 2, resolved: 0, all: 2 } });
  assert.deepEqual(ids(m.items), [3, 1]);
  assert.equal(m.hasMore, false);
});

test("refresh keeps the older pages already loaded, without duplicates or gaps", () => {
  const counts = { unread: 8, resolved: 0, all: 8 };
  const m = merge({ local: range(7, 2), fresh: range(8, 6), counts });
  assert.deepEqual(ids(m.items), [8, 7, 6, 5, 4, 3, 2]);
  assert.equal(m.hasMore, true); // mai e rândul 1
  // Peste o pagină de rânduri noi: fără legătură cu lista veche, o luăm de la capăt
  const gap = merge({ local: range(3, 1), fresh: range(9, 7), counts: { unread: 9, resolved: 0, all: 9 } });
  assert.deepEqual([ids(gap.items), gap.hasMore], [[9, 8, 7], true]);
  assert.equal(merge({ local: range(3, 1), fresh: range(9, 7) }).hasMore, true);
});

test("a stale server answer does not undo a local delete or resolve", () => {
  const m = merge({ local: [row(3, { status: "resolved" }), row(1)], fresh: range(3, 1), counts: C, removed: new Set(["id-2"]) });
  assert.deepEqual(m.items.map((i) => [i.id, i.status]), [["id-3", "resolved"], ["id-1", "new"]]);
  assert.deepEqual(m.counts, { unread: 1, resolved: 1, all: 2 });
  assert.equal(m.hasMore, false);
});

test("older unread rows: no duplicates once loaded; local actions win over a stale answer", () => {
  assert.deepEqual(ids(withOlderUnread(range(9, 7), [row(3), row(1)])), [9, 8, 7, 3, 1]);
  assert.deepEqual(ids(withOlderUnread(range(9, 3), [row(3), row(1)])), [9, 8, 7, 6, 5, 4, 3, 1]);
  const m = mergeOlderUnread({ local: [row(3, { status: "resolved" }), row(1)], fresh: range(3, 1), counts: C, removed: new Set(["id-2"]) });
  assert.deepEqual(m.items.map((i) => [i.id, i.status]), [["id-3", "resolved"], ["id-1", "new"]]);
  assert.deepEqual(m.counts, { unread: 1, resolved: 1, all: 2 });
});
