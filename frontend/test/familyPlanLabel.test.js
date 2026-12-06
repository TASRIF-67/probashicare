import assert from "node:assert/strict";
import test from "node:test";
import { familyPlanLabel } from "../src/components/shell/familyPlanLabel.js";

const now = Date.parse("2026-12-06T12:00:00Z");
const state = (status, days, isPremium = true) => ({
  status: "ready", data: { access: { status, isPremium, expiresAt: new Date(now + days * 86400000).toISOString() } },
});
test("paid plans and active trials have clear account labels", () => {
  assert.equal(familyPlanLabel(state("active", 29), now).label, "Family plan");
  assert.equal(familyPlanLabel(state("trialing", 5), now).label, "Free trial · 5 days left");
  assert.equal(familyPlanLabel(state("trialing", 0.5), now).label, "Free trial · 1 day left");
});
test("expired, cancelled and free access never appear paid", () => {
  assert.equal(familyPlanLabel(state("active", -1), now).label, "Free account");
  assert.equal(familyPlanLabel(state("cancelled", 5, false), now).label, "Free account");
  assert.equal(familyPlanLabel({ status: "ready", data: { access: { isPremium: false } } }, now).tone, "neutral");
});
test("loading and failed checks are not mislabelled as free accounts", () => {
  assert.equal(familyPlanLabel({ status: "loading" }, now).label, "Checking plan…");
  assert.equal(familyPlanLabel({ status: "error" }, now).label, "Check plan");
});
