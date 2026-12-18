// Lista de feedback din panou: filtru pe stele, sortare, pagini de 10. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { PAGE_SIZE, clampPage, feedbackView, filterByStars, isSortOrder, isStarFilter, pageOf, sortFeedback, starCounts, totalPages } from "../lib/feedback-list.ts";

// r(id, rating, minute): created_at crește cu minutul
const r = (id, rating, min, extra = "") => ({ id, rating, created_at: `2026-12-18T10:${String(min).padStart(2, "0")}:00${extra}+00:00` });
const rows = [r("a", 5, 1), r("b", 1, 2), r("c", 3, 3), r("d", 5, 4), r("e", 1, 5), r("f", 3, 6)];
const ids = (l) => l.map((x) => x.id).join("");

test("PAGE_SIZE and type guards", () => {
  assert.equal(PAGE_SIZE, 10);
  for (const v of ["all", 1, 2, 3, 4, 5]) assert.ok(isStarFilter(v));
  for (const v of [0, 6, "1", null, undefined, 2.5]) assert.ok(!isStarFilter(v), String(v));
  for (const v of ["newest", "oldest", "rating_asc", "rating_desc"]) assert.ok(isSortOrder(v));
  assert.ok(!isSortOrder("rating"));
});

test("star filter: all, one star, zero matches", () => {
  assert.equal(filterByStars(rows, "all").length, 6);
  assert.notEqual(filterByStars(rows, "all"), rows); // copie, nu aceeași listă
  assert.equal(ids(filterByStars(rows, 5)), "ad");
  assert.equal(ids(filterByStars(rows, 1)), "be");
  assert.deepEqual(filterByStars(rows, 2), []);
  assert.deepEqual(filterByStars([], 3), []);
});

test("sort: newest, oldest, rating low→high and high→low with newest-first ties", () => {
  assert.equal(ids(sortFeedback(rows, "newest")), "fedcba");
  assert.equal(ids(sortFeedback(rows, "oldest")), "abcdef");
  assert.equal(ids(sortFeedback(rows, "rating_asc")), "ebfcda");  // 1★ (e nou, b vechi), 3★ (f, c), 5★ (d, a)
  assert.equal(ids(sortFeedback(rows, "rating_desc")), "dafceb");
  assert.equal(ids(rows), "abcdef"); // lista inițială rămâne neschimbată
});

test("sort: equal timestamps fall back to microseconds text, then id (stable, like the server)", () => {
  const same = [r("x1", 4, 7), r("x3", 4, 7), r("x2", 4, 7)];
  assert.equal(ids(sortFeedback(same, "newest")), "x3x2x1");
  assert.equal(ids(sortFeedback(same, "oldest")), "x1x2x3");
  assert.equal(ids(sortFeedback(same, "rating_desc")), "x3x2x1");
  // aceeași milisecundă, microsecunde diferite: Date.parse le vede egale, textul nu
  const micro = [r("m1", 2, 8, ".123001"), r("m2", 2, 8, ".123009")];
  assert.equal(ids(sortFeedback(micro, "newest")), "m2m1");
  assert.equal(ids(sortFeedback(micro, "oldest")), "m1m2");
});

test("pagination: 10 vs 11 items, last partial page, empty list", () => {
  const n = (k) => Array.from({ length: k }, (_, i) => i + 1);
  assert.equal(totalPages(0), 1);
  assert.equal(totalPages(10), 1);
  assert.equal(totalPages(11), 2);
  let p = pageOf(n(10), 1);
  assert.deepEqual([p.items.length, p.pages, p.start, p.end, p.total], [10, 1, 1, 10, 10]);
  p = pageOf(n(11), 2);
  assert.deepEqual([p.items, p.page, p.pages, p.start, p.end], [[11], 2, 2, 11, 11]);
  p = pageOf(n(23), 3);
  assert.deepEqual([p.items, p.start, p.end, p.total], [[21, 22, 23], 21, 23, 23]);
  p = pageOf([], 1);
  assert.deepEqual([p.items, p.page, p.pages, p.start, p.end, p.total], [[], 1, 1, 0, 0, 0]);
});

test("page clamping: removing the only item on page 2 goes back to page 1, never a blank page", () => {
  assert.equal(clampPage(2, 11), 2);
  assert.equal(clampPage(2, 10), 1);   // al 11-lea rând rezolvat / șters
  assert.equal(clampPage(5, 23), 3);
  assert.equal(clampPage(0, 23), 1);
  assert.equal(clampPage(-3, 0), 1);
  assert.equal(clampPage(NaN, 5), 1);
  assert.equal(clampPage(2.7, 30), 2);
  const eleven = Array.from({ length: 11 }, (_, i) => r(`i${String(i).padStart(2, "0")}`, 4, i));
  const before = feedbackView(eleven, { stars: "all", sort: "newest", page: 2 });
  assert.equal(before.items.length, 1);
  const last = before.items[0].id;
  const after = feedbackView(eleven.filter((x) => x.id !== last), { stars: "all", sort: "newest", page: 2 });
  assert.deepEqual([after.page, after.pages, after.items.length, after.start, after.end], [1, 1, 10, 1, 10]);
});

test("per-star counts for the active tab, and the combined view", () => {
  assert.deepEqual(starCounts(rows), [2, 0, 2, 0, 2]);
  assert.deepEqual(starCounts([]), [0, 0, 0, 0, 0]);
  assert.deepEqual(starCounts([{ id: "z", rating: 0, created_at: "" }, { id: "y", rating: 6, created_at: "" }]), [0, 0, 0, 0, 0]);
  const v = feedbackView(rows, { stars: 3, sort: "oldest", page: 1 });
  assert.equal(ids(v.items), "cf");
  assert.deepEqual(v.counts, [2, 0, 2, 0, 2]); // numerele sunt ale filei, nu ale filtrului
  assert.deepEqual([v.total, v.start, v.end, v.pages], [2, 1, 2, 1]);
  const none = feedbackView(rows, { stars: 2, sort: "newest", page: 4 });
  assert.deepEqual([none.items, none.total, none.page, none.start, none.end], [[], 0, 1, 0, 0]);
});
