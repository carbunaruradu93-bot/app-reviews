// Când o încărcare nouă a paginii /r/<slug> e o vizită nouă. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { VISIT_IDLE_MS, startsNewVisit } from "../lib/visit-state.ts";

test("a reload continues the visit, except after a sent message or a long pause", () => {
  const now = 1_800_000_000_000;
  const v = (o) => startsNewVisit({ id: "a", messageSentFor: null, savedAt: String(now - 1000), now, ...o });
  assert.equal(v({}), false);
  assert.equal(v({ id: null, savedAt: null }), false);
  assert.equal(v({ messageSentFor: "a" }), true);
  assert.equal(v({ messageSentFor: "older-row" }), false);
  assert.equal(v({ savedAt: String(now - VISIT_IDLE_MS - 1) }), true);
  for (const savedAt of [null, "x"]) assert.equal(v({ savedAt }), true);
});
