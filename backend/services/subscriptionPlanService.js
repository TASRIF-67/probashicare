import { SUBSCRIPTION_PLAN_DEFINITIONS } from "../config/subscriptionPlans.js";
import { SubscriptionPlan } from "../models/SubscriptionPlan.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * Confirms that a plan found by code may be bought now.
 * An unknown code is "not found"; a plan that is kept only for history (the
 * retired Day Pass) is refused with a message that says so.
 * @param {{name?: string, isActive?: boolean}|null} plan - Plan document, or null when the code matched nothing.
 * @returns {object} The same plan, when it is on sale.
 * @throws {ApiError} 404 for an unknown plan; 409 for a plan that is no longer sold.
 * @sideEffects None.
 */
export function requirePurchasablePlan(plan) {
  if (!plan) {
    throw new ApiError(404, "Subscription plan not found.");
  }

  if (plan.isActive !== true) {
    throw new ApiError(
      409,
      (plan.name || "This plan") + " is no longer sold. Choose the Family plan, monthly or yearly.",
    );
  }

  return plan;
}

/**
 * Tells whether a stored plan already has every value of its definition.
 * @param {object} stored - Plan document from MongoDB (lean).
 * @param {object} definition - Entry from SUBSCRIPTION_PLAN_DEFINITIONS.
 * @returns {boolean} True when nothing would change.
 * @sideEffects None.
 */
export function planMatchesDefinition(stored, definition) {
  return Object.keys(definition).every(
    (key) => JSON.stringify(stored?.[key]) === JSON.stringify(definition[key]),
  );
}

/**
 * Creates or updates the backend-controlled subscription plans, matched by `code`.
 * Idempotent: running it again changes nothing. It writes only SubscriptionPlan
 * documents; subscriptions and payments keep their own plan snapshots.
 * @returns {Promise<{synchronizedCount: number, changedCount: number}>} Definitions processed, and how many plan documents were created or changed.
 * @sideEffects Upserts SubscriptionPlan documents in MongoDB.
 * @throws {Error} Propagates MongoDB validation and write failures.
 */
export async function synchronizeSubscriptionPlans() {
  let synchronizedCount = 0;
  let changedCount = 0;

  for (const definition of SUBSCRIPTION_PLAN_DEFINITIONS) {
    synchronizedCount += 1;
    const existing = await SubscriptionPlan.findOne({ code: definition.code }).lean();

    // Unchanged plans are left alone, so their `updatedAt` stays meaningful.
    if (existing && planMatchesDefinition(existing, definition)) {
      continue;
    }

    await SubscriptionPlan.updateOne(
      {
        code: definition.code,
      },
      {
        $set: definition,
      },
      {
        upsert: true,
        runValidators: true,
      },
    );
    changedCount += 1;
  }

  return {
    synchronizedCount,
    changedCount,
  };
}

/**
 * Applies the plan definitions when the API starts, so a deployment that changes
 * plans (names, prices, which plans are on sale) takes effect without a manual
 * step. `npm run db:sync-subscription-plans` remains the manual equivalent.
 * A failure is logged in one line and never stops the server.
 * @returns {Promise<void>}
 * @sideEffects Upserts SubscriptionPlan documents; writes one log line.
 */
export async function synchronizeSubscriptionPlansOnStartup() {
  try {
    const { synchronizedCount, changedCount } = await synchronizeSubscriptionPlans();
    console.log(`Subscription plans: ${changedCount} of ${synchronizedCount} updated from config/subscriptionPlans.js.`);
  } catch (error) {
    console.error("Subscription plans were not synchronized at startup (the server continues):", error.message);
  }
}

/*
 * A real pricing administration tool may replace this development synchronizer.
 * Historical subscription and payment snapshots remain unchanged.
 */
