// Când o încărcare nouă a paginii /r/<slug> e o vizită nouă. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("F7: the next customer on the same screen, without a reload, never touches the previous row", () => {
  const now = 1_800_000_000_000, idle = { id: "a", messageSentFor: null, savedAt: String(now - VISIT_IDLE_MS - 1), now };
  assert.equal(startsNewVisit(idle), true);
  assert.equal(startsNewVisit({ ...idle, draft: true }), false, "an unsent message still belongs to the same customer");
  const ui = readFileSync(new URL("../app/r/[slug]/RatingFlow.tsx", import.meta.url), "utf8");
  const fn = (name) => ui.slice(ui.indexOf(`function ${name}(`), ui.indexOf("\n  }\n", ui.indexOf(`function ${name}(`)));
  // Mesaj trimis: id-ul și biletul vizitei dispar, stelele se blochează până la „Feedback nou”
  assert.match(fn("submit"), /await save\([^)]*\)[^]*fid\.current = visit\.current = null;[^]*setSent\(true\)/);
  assert.match(fn("pick"), /^function pick[^\n]*\n\s+if \(sent\) return;[^]*startsNewVisit\([^]*newVisit\(\);[^]*setRating\(n\)/);
  for (const reset of ["forgetVisit(slug)", "fid.current = visit.current = savedAt.current = null", "setRating(0)", 'setMsg("")', 'setContact("")', "setSent(false)"]) assert.ok(fn("newVisit").includes(reset), reset);
  assert.match(ui, /onClick=\{newFeedback\}>\{t\.newFeedback\}/);
});
