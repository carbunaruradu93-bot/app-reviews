// app/dashboard/stats.ts (BUG-002): procente reale, fără plafonarea falsă la 100%. npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { barFill, fmtPct, ratio, visitsUndercounted } from "../app/dashboard/stats.ts";

test("ratio is not clamped: ratings or clicks above visits stay above 1", () => {
  assert.equal(ratio(12, 3), 4);
  assert.equal(ratio(9, 3), 3);
  assert.equal(ratio(1, 4), 0.25);
  assert.equal(ratio(0, 4), 0);
  assert.equal(ratio(5, 0), null);
  assert.equal(ratio(null, 3), null);
  assert.equal(ratio(-1, 3), 0);
});

test("fmtPct shows >100% instead of a fake 100%", () => {
  assert.equal(fmtPct(ratio(12, 3)), ">100%");     // audit: scans=3, ratings=12
  assert.equal(fmtPct(ratio(9, 3)), ">100%");      // audit: scans=3, google=9
  assert.equal(fmtPct(ratio(3, 3)), "100%");
  assert.equal(fmtPct(ratio(301, 300)), ">100%");  // nu „100%” rotunjit
  assert.equal(fmtPct(ratio(1, 3)), "33%");
  assert.equal(fmtPct(null), "–");
});

test("bars stay within 0–100% wide; undercount flag when ratings or clicks exceed visits", () => {
  assert.equal(barFill(4), 1);
  assert.equal(barFill(0.4), 0.4);
  assert.equal(barFill(null), 0);
  assert.equal(barFill(-2), 0);
  assert.ok(visitsUndercounted({ scans: 3, ratings: 12, google: 9 }));
  assert.ok(visitsUndercounted({ scans: 3, ratings: 2, google: 4 }));
  assert.ok(visitsUndercounted({ scans: 0, ratings: 1, google: 0 }));
  assert.ok(!visitsUndercounted({ scans: 10, ratings: 10, google: 3 }));
  assert.ok(!visitsUndercounted({ scans: 0, ratings: 0, google: 0 }));
});
