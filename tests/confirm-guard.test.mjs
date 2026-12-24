// Al doilea clic al unui dublu-clic nu confirmă (lib/confirm-guard.ts). npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CONFIRM_DELAY_MS, confirmGuard, ignoreKeyRepeat } from "../lib/confirm-guard.ts";

test("confirmGuard ignores a confirm click right after the button appears", () => {
  let now = 1_000;
  const g = confirmGuard(() => now);
  g.open();
  assert.equal(g.ready(), false);
  now += 120; assert.equal(g.ready(), false);
  now += CONFIRM_DELAY_MS - 120; assert.equal(g.ready(), true);
  g.open(); // redeschis după „Anulează”
  assert.equal(g.ready(), false);
  assert.ok(CONFIRM_DELAY_MS > 500, "longer than the usual double-click interval");
});

test("every two-step Google action goes through the guard", () => {
  const read = (f) => readFileSync(new URL(`../app/dashboard/${f}`, import.meta.url), "utf8");
  for (const f of ["GoogleReviews.tsx", "GoogleConnectCard.tsx"]) assert.match(read(f), /if \(sending\.current \|\| !guard\.ready\(\)\) return;/);
  assert.match(read("GoogleReviews.tsx"), /setStep\("publish"\); guard\.open\(\)/);
  assert.match(read("GoogleReviews.tsx"), /setStep\("delete"\); guard\.open\(\)/);
  assert.match(read("GoogleConnectCard.tsx"), /setConfirm\(true\); setMsg\(null\); guard\.open\(\)/);
});

test("deleting a feedback goes through the guard: a double tap cannot confirm", () => {
  const src = readFileSync(new URL("../app/dashboard/FeedbackDelete.tsx", import.meta.url), "utf8");
  assert.match(src, /key="confirm"[^>]*onClick=\{\(\) => \{ if \(guard\.ready\(\)\) onConfirm\(\); \}\}/);
  assert.match(src, /key="ask"[^>]*onClick=\{\(\) => \{ onAsk\(\); guard\.open\(\); \}\}/);
});

test("holding Enter or Space never confirms: repeated key presses are cancelled", () => {
  const press = (key, repeat) => { let stopped = false; ignoreKeyRepeat({ key, repeat, preventDefault: () => { stopped = true; } }); return stopped; };
  assert.deepEqual([press("Enter", true), press(" ", true)], [true, true]);
  assert.deepEqual([press("Enter", false), press(" ", false), press("Tab", true), press("ArrowDown", true)], [false, false, false, false]);
  const read = (f) => readFileSync(new URL(`../app/dashboard/${f}`, import.meta.url), "utf8");
  // Fiecare grup cu un buton de confirmare îl folosește (prin useInlineConfirm, înaintea oricărei alte taste),
  // iar butonul e un element nou (nu moștenește focusul)
  assert.match(read("../../components/useInlineConfirm.ts"), /const onKeyDown = \([^)]*\) => \{\s*ignoreKeyRepeat\(e\);/);
  assert.match(read("GoogleReviews.tsx"), /ref=\{pub\.box\} onKeyDown=\{pub\.onKeyDown\}>\s*\{step === "publish" \?/);
  assert.match(read("GoogleReviews.tsx"), /ref=\{del\.box\} onKeyDown=\{del\.onKeyDown\}>\s*\{step === "delete" \?/);
  assert.match(read("GoogleReviews.tsx"), /key="confirm"[^>]*onClick=\{\(\) => send\("PUT"\)\}/);
  assert.match(read("GoogleReviews.tsx"), /key="confirm"[^>]*onClick=\{\(\) => send\("DELETE"\)\}/);
  assert.match(read("GoogleConnectCard.tsx"), /ref=\{box\} onKeyDown=\{onKeyDown\}>\s*\{confirm \?/);
  assert.match(read("GoogleLinkEditor.tsx"), /ref=\{box\} onKeyDown=\{onKeyDown\}>\s*\{confirmRemove \?/);
  assert.match(read("FeedbackDelete.tsx"), /ref=\{box\} onKeyDown=\{onKeyDown\}>\s*\{open \?/);
});
