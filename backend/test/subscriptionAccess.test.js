import assert from "node:assert/strict";
import test from "node:test";
import { requireFamilyEntitlement } from "../middleware/requireFamilyEntitlement.js";
import {
  determineSubscriptionAccess,
  determineTrialEligibility,
  hasEntitlement,
} from "../services/entitlementService.js";
import { FamilySubscription } from "../models/FamilySubscription.js";
import { activateFamilyTrial } from "../services/subscriptionService.js";
import { ENTITLEMENTS } from "../utils/subscriptionConstants.js";

const NOW = new Date("2026-08-12T10:00:00.000Z");

test("missing subscription receives Core access", () => {
  const access = determineSubscriptionAccess(null, NOW);

  assert.equal(access.accessLevel, "core");
  assert.equal(access.status, "none");
  assert.equal(access.isPremium, false);
  assert.deepEqual(access.entitlements, []);
});

test("active trial receives every Premium entitlement", () => {
  const access = determineSubscriptionAccess(
    {
      accessLevel: "premium",
      status: "trialing",
      currentPeriodEndsAt: "2026-08-19T10:00:00.000Z",
    },
    NOW,
  );

  assert.equal(access.isPremium, true);
  assert.equal(
    hasEntitlement(access, ENTITLEMENTS.CAREGIVER_BOOKING),
    true,
  );
  assert.equal(
    hasEntitlement(access, ENTITLEMENTS.WELLNESS_AI_SUMMARY),
    true,
  );
});

test("expired trial returns effective Core access", () => {
  const access = determineSubscriptionAccess(
    {
      accessLevel: "premium",
      status: "trialing",
      currentPeriodEndsAt: "2026-08-12T09:59:59.000Z",
    },
    NOW,
  );

  assert.equal(access.accessLevel, "core");
  assert.equal(access.status, "expired");
  assert.equal(access.isPremium, false);
});

test("paid access uses the saved plan entitlement snapshot", () => {
  const access = determineSubscriptionAccess(
    {
      accessLevel: "premium",
      status: "active",
      currentPeriodEndsAt: "2026-09-12T10:00:00.000Z",
      planSnapshot: {
        features: [
          ENTITLEMENTS.CAREGIVER_BOOKING,
          ENTITLEMENTS.SCHEDULED_BOOKING,
        ],
      },
    },
    NOW,
  );

  assert.equal(
    hasEntitlement(access, ENTITLEMENTS.CAREGIVER_BOOKING),
    true,
  );
  assert.equal(
    hasEntitlement(access, ENTITLEMENTS.WELLNESS_AI_SUMMARY),
    false,
  );
});

test("cancelled subscription does not provide Premium access", () => {
  const access = determineSubscriptionAccess(
    {
      accessLevel: "premium",
      status: "cancelled",
      currentPeriodEndsAt: "2026-09-12T10:00:00.000Z",
    },
    NOW,
  );

  assert.equal(access.accessLevel, "core");
  assert.equal(access.isPremium, false);
});

test("unknown entitlement codes are never granted", () => {
  const access = determineSubscriptionAccess(
    {
      accessLevel: "premium",
      status: "trialing",
      currentPeriodEndsAt: "2026-08-19T10:00:00.000Z",
    },
    NOW,
  );

  assert.equal(hasEntitlement(access, "unknown_feature"), false);
  assert.throws(() => {
    requireFamilyEntitlement("unknown_feature");
  }, /known Family entitlement/);
});

test("known entitlement creates reusable Express middleware", () => {
  const middleware = requireFamilyEntitlement(
    ENTITLEMENTS.CAREGIVER_BOOKING,
  );

  assert.equal(typeof middleware, "function");
});

test("trial is refused while a paid plan gives Premium access", () => {
  const eligibility = determineTrialEligibility(
    {
      accessLevel: "premium",
      status: "active",
      trialUsed: false,
      currentPeriodEndsAt: "2026-09-12T10:00:00.000Z",
    },
    NOW,
  );

  assert.deepEqual(eligibility, {
    eligible: false,
    reason: "paid_plan_active",
  });
});

test("trial is allowed once an unused-trial paid plan has expired", () => {
  const elapsedButNotYetSynchronized = determineTrialEligibility(
    {
      accessLevel: "premium",
      status: "active",
      trialUsed: false,
      currentPeriodEndsAt: "2026-08-12T10:00:00.000Z",
    },
    NOW,
  );
  const storedAsExpired = determineTrialEligibility(
    {
      accessLevel: "core",
      status: "expired",
      trialUsed: false,
      currentPeriodEndsAt: "2026-08-01T10:00:00.000Z",
    },
    NOW,
  );

  assert.deepEqual(elapsedButNotYetSynchronized, {
    eligible: true,
    reason: null,
  });
  assert.deepEqual(storedAsExpired, { eligible: true, reason: null });
});

test("trial stays one-time whatever the current plan state", () => {
  const usedAndExpired = determineTrialEligibility(
    {
      accessLevel: "core",
      status: "expired",
      trialUsed: true,
      currentPeriodEndsAt: "2026-08-01T10:00:00.000Z",
    },
    NOW,
  );
  const usedWithPaidPlan = determineTrialEligibility(
    {
      accessLevel: "premium",
      status: "active",
      trialUsed: true,
      currentPeriodEndsAt: "2026-09-12T10:00:00.000Z",
    },
    NOW,
  );

  assert.deepEqual(usedAndExpired, { eligible: false, reason: "trial_used" });
  assert.deepEqual(usedWithPaidPlan, {
    eligible: false,
    reason: "trial_used",
  });
});

test("trial is allowed for new, Core, and cancelled Families", () => {
  assert.equal(determineTrialEligibility(null, NOW).eligible, true);
  assert.equal(
    determineTrialEligibility(
      { accessLevel: "core", status: "none", trialUsed: false },
      NOW,
    ).eligible,
    true,
  );
  assert.equal(
    determineTrialEligibility(
      {
        accessLevel: "core",
        status: "cancelled",
        trialUsed: false,
        currentPeriodEndsAt: "2026-09-12T10:00:00.000Z",
      },
      NOW,
    ).eligible,
    true,
  );
});

test("trial activation leaves an active paid plan untouched", async (t) => {
  const paidSubscription = {
    accessLevel: "premium",
    status: "active",
    trialUsed: false,
    currentPeriodEndsAt: new Date("2026-09-12T10:00:00.000Z"),
  };
  // The model is stubbed, so this checks the service decision, not MongoDB.
  t.mock.method(FamilySubscription, "findOne", async () => paidSubscription);
  const update = t.mock.method(
    FamilySubscription,
    "findOneAndUpdate",
    async () => null,
  );

  await assert.rejects(activateFamilyTrial("family-id", NOW), {
    name: "ApiError",
    statusCode: 409,
    message:
      "A paid Premium plan is already active, so the free trial cannot be started.",
  });
  assert.equal(update.mock.callCount(), 0);
});

test("trial activation keeps the one-time refusal and still starts an eligible trial", async (t) => {
  let stored = { accessLevel: "core", status: "expired", trialUsed: true };

  t.mock.method(FamilySubscription, "findOne", async () => stored);
  const update = t.mock.method(
    FamilySubscription,
    "findOneAndUpdate",
    async (_filter, change) => ({ ...stored, ...change.$set }),
  );

  await assert.rejects(activateFamilyTrial("family-id", NOW), {
    statusCode: 409,
    message: "The one-time free trial has already been used.",
  });
  assert.equal(update.mock.callCount(), 0);

  stored = {
    accessLevel: "core",
    status: "expired",
    trialUsed: false,
    currentPeriodEndsAt: new Date("2026-08-01T10:00:00.000Z"),
  };
  const result = await activateFamilyTrial("family-id", NOW);
  const [filter] = update.mock.calls[0].arguments;

  assert.equal(update.mock.callCount(), 1);
  assert.equal(filter.trialUsed, false);
  assert.deepEqual(filter.$nor, [
    {
      status: "active",
      accessLevel: "premium",
      currentPeriodEndsAt: { $gt: NOW },
    },
  ]);
  assert.equal(result.subscription.status, "trialing");
  assert.equal(result.subscription.trialUsed, true);
  assert.equal(result.access.isPremium, true);
});

test("trial activation reports a paid plan that completed during the request", async (t) => {
  const documents = [
    { accessLevel: "core", status: "none", trialUsed: false },
    {
      accessLevel: "premium",
      status: "active",
      trialUsed: false,
      currentPeriodEndsAt: new Date("2026-09-12T10:00:00.000Z"),
    },
  ];

  t.mock.method(FamilySubscription, "findOne", async () => documents.shift());
  t.mock.method(FamilySubscription, "findOneAndUpdate", async () => null);

  await assert.rejects(activateFamilyTrial("family-id", NOW), {
    statusCode: 409,
    message:
      "A paid Premium plan is already active, so the free trial cannot be started.",
  });
});
