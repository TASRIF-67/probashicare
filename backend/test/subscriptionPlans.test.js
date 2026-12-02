import assert from "node:assert/strict";
import test from "node:test";
import { SUBSCRIPTION_PLAN_DEFINITIONS } from "../config/subscriptionPlans.js";
import { requirePurchasablePlan } from "../services/subscriptionPlanService.js";
import { ApiError } from "../utils/ApiError.js";

const byCode = Object.fromEntries(SUBSCRIPTION_PLAN_DEFINITIONS.map((plan) => [plan.code, plan]));

test("the Family plan is sold monthly and yearly; the Day Pass is kept but not sold", () => {
  assert.equal(byCode.monthly.isActive, true);
  assert.equal(byCode.yearly.isActive, true);
  assert.equal(byCode.monthly.name, "Family plan · Monthly");
  assert.equal(byCode.yearly.name, "Family plan · Yearly");
  assert.equal(byCode.day_pass.isActive, false);
  assert.equal(byCode.day_pass.name, "Day Pass", "past Day Pass payments keep a readable name");
});

test("plan wording names no Premium tier and no 'prototype discounted price'", () => {
  for (const plan of SUBSCRIPTION_PLAN_DEFINITIONS) {
    assert.doesNotMatch(`${plan.name} ${plan.description}`, /premium|prototype discounted/i, plan.code);
  }
});

test("the yearly saving stated in its description matches the prices", () => {
  const saving = byCode.monthly.price * 12 - byCode.yearly.price;
  assert.match(byCode.yearly.description, new RegExp(`৳${saving.toLocaleString("en-US")}`));
});

test("only active plans can be bought", () => {
  assert.equal(requirePurchasablePlan(byCode.monthly), byCode.monthly);
  assert.throws(() => requirePurchasablePlan(null), (error) => error instanceof ApiError && error.statusCode === 404);
  assert.throws(
    () => requirePurchasablePlan(byCode.day_pass),
    (error) => error instanceof ApiError && error.statusCode === 409 && /Day Pass is no longer sold/.test(error.message),
  );
});

test("a stored plan that already matches its definition is not rewritten", async () => {
  const { planMatchesDefinition } = await import("../services/subscriptionPlanService.js");
  const stored = { _id: "x", updatedAt: new Date(), ...structuredClone(byCode.monthly) };
  assert.equal(planMatchesDefinition(stored, byCode.monthly), true);
  assert.equal(planMatchesDefinition({ ...stored, name: "Monthly" }, byCode.monthly), false);
  assert.equal(planMatchesDefinition({ ...stored, isActive: true }, byCode.day_pass), false);
});
