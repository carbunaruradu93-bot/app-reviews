import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PLANS, PLAN_ORDER, FEATURE_LIVE, TRIAL_DAYS, EXTRA_LOCATION_RON, extraFeatures, isPlanId, monthlyTotal, planHas,
} from "../lib/plans.ts";

test("prices and constants match the agreed plans", () => {
  assert.equal(PLANS.start.priceRon, 99);
  assert.equal(PLANS.pro.priceRon, 149);
  assert.equal(EXTRA_LOCATION_RON, 49);
  assert.equal(TRIAL_DAYS, 14);
  assert.deepEqual(PLAN_ORDER, ["start", "pro"]);
});

test("Pro includes every Start feature", () => {
  for (const f of PLANS.start.features) assert.ok(PLANS.pro.features.includes(f), f);
  assert.deepEqual(extraFeatures("pro", "start"), ["ai_drafts", "priority_support"]);
  assert.deepEqual(extraFeatures("start", "pro"), []);
});

test("planHas never unlocks a feature that is not live", () => {
  assert.equal(FEATURE_LIVE.ai_drafts, "soon");
  // COMP-001: Google Business Profile e Beta (pe bază de invitație) până la verificarea OAuth la Google
  assert.equal(FEATURE_LIVE.google_reviews, "beta");
  assert.equal(FEATURE_LIVE.google_replies, "beta");
  for (const v of Object.values(FEATURE_LIVE)) assert.ok(["live", "beta", "soon"].includes(v));
  assert.equal(planHas("pro", "ai_drafts"), false);
  assert.equal(planHas("start", "ai_drafts"), false);
  assert.equal(planHas("start", "google_replies"), true);
  assert.equal(planHas("start", "priority_support"), false);
  assert.equal(planHas("pro", "priority_support"), true);
});

test("monthlyTotal adds extra locations", () => {
  assert.equal(monthlyTotal("start"), 99);
  assert.equal(monthlyTotal("start", 3), 99 + 2 * 49);
  assert.equal(monthlyTotal("pro", 2), 149 + 49);
  assert.equal(monthlyTotal("pro", 0), 149);
  assert.equal(monthlyTotal("pro", 1.9), 149);
});

test("isPlanId accepts only known plans", () => {
  assert.ok(isPlanId("start"));
  assert.ok(isPlanId("pro"));
  for (const v of ["Start", "free", "", null, undefined, 1]) assert.equal(isPlanId(v), false);
});
