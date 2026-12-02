import { PREMIUM_ENTITLEMENTS } from "../utils/subscriptionConstants.js";

/**
 * Plans controlled by the backend; `npm run db:sync-subscription-plans` writes them
 * to MongoDB. The BDT amounts are sample values for this prototype.
 *
 * The paid level is called the "Family plan" (it covers the whole family account
 * and every parent on it); without it a family has a "Free account". It is sold
 * monthly or yearly. The Day Pass is no longer sold: it stays here, inactive, so
 * past payments and subscriptions that point at it still resolve and keep their
 * readable name. Only active plans are listed and can be bought.
 */
export const SUBSCRIPTION_PLAN_DEFINITIONS = [
  {
    code: "day_pass",
    name: "Day Pass",
    description: "Twenty-four hours of the Family plan. No longer sold.",
    accessLevel: "premium",
    durationType: "hours",
    durationValue: 24,
    price: 199,
    currency: "BDT",
    features: [...PREMIUM_ENTITLEMENTS],
    isActive: false,
  },
  {
    code: "monthly",
    name: "Family plan · Monthly",
    description: "Book care and follow the readings, one month at a time.",
    accessLevel: "premium",
    durationType: "months",
    durationValue: 1,
    price: 1499,
    currency: "BDT",
    features: [...PREMIUM_ENTITLEMENTS],
    isActive: true,
  },
  {
    code: "yearly",
    name: "Family plan · Yearly",
    description: "The same plan for a year: ৳2,989 less than paying monthly.",
    accessLevel: "premium",
    durationType: "years",
    durationValue: 1,
    price: 14999,
    currency: "BDT",
    features: [...PREMIUM_ENTITLEMENTS],
    isActive: true,
  },
];

/* Add a plan here, then run db:sync-subscription-plans. */
