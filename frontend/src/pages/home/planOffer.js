/*
 * The plan offer as the home page states it: names, what is free, what a plan adds,
 * the terms, and the figures worked out from the real prices.
 *
 * The owner's decisions of 2026-12-02 (copy deck: the team's plan-copy.md): the levels
 * are the "Free account" and the "Family plan" ("Premium" is not used in what people
 * read), the Day Pass is no longer sold, and the caregiver's fee is paid to the
 * caregiver directly. Names live in `OFFER` only. Plan codes (`day_pass`, `monthly`,
 * `yearly`) never change: saved subscriptions and payments refer to them.
 */

export const OFFER = {
  /** The free level of a family account. */
  freeName: "Free account",
  /** The paid level. */
  planName: "Family plan",
  /** The Day Pass is no longer sold; it stays in the data for past payments. */
  showDayPass: false,
  /** Plan names shown on the page, by code (API names are not shown). */
  planLabels: {
    monthly: "Monthly",
    yearly: "Yearly",
    day_pass: "Day Pass",
  },
  /** One line per plan, by code. */
  planPurposes: {
    monthly: "Pay for one month at a time.",
    yearly: "The same plan for a whole year.",
    day_pass: "Twenty-four hours of the Family plan. No longer sold.",
  },
};

/** Order on the page: the monthly plan first, the 24-hour pass last. */
const PLAN_ORDER = ["monthly", "yearly", "day_pass"];

/** What a family account can do without a plan (server: never gated). */
export const FREE_POINTS = [
  "Add your parents and their health details",
  "Browse reviewed caregivers, their rates and reviews",
  "Everything about care you have already booked: each visit report in full, care tasks, essentials, doctor visits and notifications",
  "Rate a finished visit, or send a private complaint",
];

/** What the Family plan adds, one entitlement group per line (server: the plan's entitlements). */
export const PLAN_POINTS = [
  "Book a caregiver: one visit, a weekly schedule for up to 12 weeks, or long-term care for up to a year",
  "Charts of blood pressure, blood sugar and weight over time",
  "Early alerts when reports repeat a pattern: high readings, missed medicine, low mood",
  "An automated summary of recent visit reports",
];

/**
 * The plans to show, in page order, with the 24-hour pass left out unless it is still sold.
 * @param {Array<{code: string}>} plans - Plans from the API or the published copy.
 * @returns {Array<object>} Plans to show.
 * @sideEffects None.
 */
export function visiblePlans(plans) {
  return [...plans]
    .filter((plan) => PLAN_ORDER.includes(plan.code) && (plan.code !== "day_pass" || OFFER.showDayPass))
    .sort((left, right) => PLAN_ORDER.indexOf(left.code) - PLAN_ORDER.indexOf(right.code));
}

/**
 * The price of a plan per month, for plans counted in months or years.
 * @param {{durationType: string, durationValue: number, price: number}} plan - A plan.
 * @returns {number|null} Whole taka per month, or null for a plan shorter than a month.
 * @sideEffects None.
 */
export function monthlyPrice(plan) {
  const months = plan.durationType === "years" ? plan.durationValue * 12 : plan.durationType === "months" ? plan.durationValue : 0;
  return months > 0 ? Math.round(plan.price / months) : null;
}

/**
 * How much the yearly plan saves against paying monthly for a year.
 * @param {Array<object>} plans - Plans from the API or the published copy.
 * @returns {{amount: number, percent: number}|null} Taka saved and the share of the monthly total, or null.
 * @sideEffects None.
 */
export function yearlySaving(plans) {
  const monthly = plans.find((plan) => plan.code === "monthly");
  const yearly = plans.find((plan) => plan.code === "yearly");

  if (!monthly || !yearly || monthly.durationType !== "months" || yearly.durationType !== "years") {
    return null;
  }

  const twelveMonths = (monthly.price * 12 * yearly.durationValue) / monthly.durationValue;
  const amount = twelveMonths - yearly.price;

  return amount > 0 ? { amount, percent: Math.round((amount / twelveMonths) * 100) } : null;
}

/**
 * The terms under the plans as plain questions, worded exactly as on /subscription
 * ("Good to know"), each with the key of the small icon shown beside it.
 */
export const PLAN_TERMS = [
  {
    icon: "trial",
    question: "How does the free trial work?",
    text: "Try the Family plan free for 7 days, once per family account. It starts when you press Start. No payment details are asked for, and nothing is charged when it ends.",
  },
  {
    icon: "payment",
    question: "Will I be charged again?",
    text: "No. You make one payment for a fixed period. Nothing renews or is charged by itself, so there is nothing to cancel. Buy again at any time and the new period starts when the current one ends.",
  },
  {
    icon: "ends",
    question: "What happens when the plan ends?",
    text: "Nothing is deleted. Visits already booked carry on and their reports keep arriving. New bookings, charts, alerts and summaries pause until you buy again.",
  },
  {
    icon: "fee",
    question: "What do I pay the caregiver?",
    text: "The caregiver's fee is set by the caregiver, shown before you book, and paid to them directly. ProbashiCare does not collect it.",
  },
];
