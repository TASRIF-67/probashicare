import { HttpError, buildPagination, byNewest, created, isObjectId } from "../http.js";
import { applicationUrl } from "../navigation.js";
import { createId, nowIso } from "../store.js";
import { determineAccess, getOrCreateSubscription, getSubscriptionAccess } from "./shared.js";

const PLAN_CODES = ["day_pass", "monthly", "yearly"];
const PROTOTYPE_METHODS = ["test_card", "test_mobile_banking", "test_wallet", "stripe_checkout"];
const TRIAL_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

function randomToken(length) {
  let token = "";
  while (token.length < length) token += Math.random().toString(16).slice(2).toUpperCase();
  return token.slice(0, length);
}

function snapshotOf(plan) {
  return {
    code: plan.code,
    name: plan.name,
    accessLevel: plan.accessLevel,
    durationType: plan.durationType,
    durationValue: plan.durationValue,
    price: plan.price,
    currency: plan.currency,
    features: [...plan.features],
  };
}

function addCalendarMonths(start, monthCount) {
  const targetMonthValue = start.getUTCMonth() + monthCount;
  const targetYear = start.getUTCFullYear() + Math.floor(targetMonthValue / 12);
  const targetMonth = targetMonthValue % 12;
  const daysInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(targetYear, targetMonth, Math.min(start.getUTCDate(), daysInMonth), start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds(), start.getUTCMilliseconds()),
  );
}

function periodEnd(start, durationType, durationValue) {
  if (durationType === "hours") return new Date(start.getTime() + durationValue * 60 * 60 * 1000);
  if (durationType === "months") return addCalendarMonths(start, durationValue);
  return addCalendarMonths(start, durationValue * 12);
}

function upsertNotification(db, userId, key, values) {
  let notification = db.notifications.find((entry) => entry.deduplicationKey === key);
  if (!notification) {
    const timestamp = nowIso();
    notification = {
      _id: createId(),
      recipient: userId,
      recipientUserId: null,
      actorUserId: null,
      actionUrl: "/subscription",
      isRead: false,
      readAt: null,
      dismissedUntil: null,
      deduplicationKey: key,
      metadata: {},
      priority: "normal",
      actionPath: "",
      relatedEntityType: "",
      relatedEntityId: null,
      eventKey: "",
      createdAt: timestamp,
      updatedAt: timestamp,
      ...values,
    };
    db.notifications.push(notification);
  }
  return notification;
}

/** Mirrors `synchronizeSubscriptionReminders`: the nearest expiry reminder, or the expired notice. */
function synchronizeReminder(db, subscription) {
  if (!subscription.currentPeriodEndsAt) return null;
  const expiry = new Date(subscription.currentPeriodEndsAt);
  const remaining = expiry.getTime() - Date.now();
  const periodKey = "subscription:" + subscription.family + ":" + expiry.toISOString();

  if (remaining <= 0) {
    return upsertNotification(db, subscription.family, periodKey + ":expired", {
      type: "subscription_expired",
      title: "Family plan ended",
      message: "Your Family plan has ended. Visits already booked and their reports carry on; new bookings, charts, alerts and summaries are paused.",
      metadata: { periodEndsAt: expiry.toISOString() },
    });
  }

  let thresholds = [
    { key: "7d", milliseconds: 7 * DAY_MS, label: "7 days" },
    { key: "3d", milliseconds: 3 * DAY_MS, label: "3 days" },
    { key: "1d", milliseconds: DAY_MS, label: "1 day" },
  ];
  if (subscription.status === "trialing") {
    thresholds = [
      { key: "2d", milliseconds: 2 * DAY_MS, label: "2 days" },
      { key: "1d", milliseconds: DAY_MS, label: "1 day" },
    ];
  } else if (subscription.planSnapshot?.code === "day_pass") {
    thresholds = [
      { key: "2h", milliseconds: 2 * 60 * 60 * 1000, label: "2 hours" },
      { key: "30m", milliseconds: 30 * 60 * 1000, label: "30 minutes" },
    ];
  }

  let nearest = null;
  for (const threshold of thresholds) {
    if (remaining <= threshold.milliseconds) {
      const isTrial = subscription.status === "trialing";
      nearest = upsertNotification(db, subscription.family, periodKey + ":" + threshold.key, {
        type: isTrial ? "trial_expiring" : "subscription_expiring",
        title: isTrial ? "Free trial ends soon" : "Family plan ends soon",
        message: isTrial
          ? "Your free trial ends in about " + threshold.label + ". Choose Monthly or Yearly to keep booking and to keep the charts and alerts."
          : "Your Family plan ends in about " + threshold.label + ". Buy another month or year to keep booking and to keep the charts and alerts.",
        metadata: { threshold: threshold.key, periodEndsAt: expiry.toISOString() },
      });
    }
  }
  return nearest;
}

function listPlans({ db }) {
  const plans = db.subscriptionPlans.filter((plan) => plan.isActive).sort((left, right) => left.price - right.price);
  // Stripe is reported as disabled so the page uses its built-in prototype checkout and never leaves the app.
  return { plans, paymentOptions: { stripeEnabled: false, prototypeEnabled: true, stripeMode: "disabled" } };
}

function getMySubscription({ db, user, touch }) {
  const { subscription, access } = getSubscriptionAccess(db, user._id);
  const reminder = synchronizeReminder(db, subscription);
  touch();
  return { subscription, access, reminder };
}

function activateTrial({ db, user }) {
  const subscription = getOrCreateSubscription(db, user._id);
  if (subscription.trialUsed) throw new HttpError(409, "The one-time free trial has already been used.");
  // Mirrors the backend's determineTrialEligibility(): a paid plan that is still
  // running must not be replaced by a trial.
  const access = determineAccess(subscription);
  if (access.isPremium && subscription.status === "active") {
    throw new HttpError(409, "A paid Family plan is already active, so the free trial cannot be started.");
  }
  const now = new Date();
  const trialEndsAt = new Date(now.getTime() + TRIAL_DAYS * DAY_MS).toISOString();
  Object.assign(subscription, {
    accessLevel: "premium",
    status: "trialing",
    trialUsed: true,
    trialStartedAt: now.toISOString(),
    trialEndsAt,
    currentPeriodStartedAt: now.toISOString(),
    currentPeriodEndsAt: trialEndsAt,
    currentPlan: null,
    planSnapshot: null,
    cancelledAt: null,
    cancellationReason: "",
    lastExpiryCheckAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });
  return created({ subscription, access: determineAccess(subscription) });
}

function findActivePlan(db, planCode) {
  const plan = db.subscriptionPlans.find((entry) => entry.code === planCode && entry.isActive);
  if (!plan) throw new HttpError(404, "Subscription plan not found.");
  return plan;
}

function createPayment(db, user, plan, values) {
  const subscription = getOrCreateSubscription(db, user._id);
  const timestamp = nowIso();
  const payment = {
    _id: createId(),
    family: user._id,
    subscription: subscription._id,
    plan: plan._id,
    planSnapshot: snapshotOf(plan),
    amount: plan.price,
    currency: plan.currency,
    provider: "prototype",
    status: "pending",
    transactionReference: "DEV-" + Date.now().toString(36).toUpperCase() + "-" + randomToken(10),
    completedAt: null,
    failedAt: null,
    cancelledAt: null,
    failureReason: "",
    activationAppliedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...values,
  };
  db.subscriptionPayments.push(payment);
  return payment;
}

function purchase({ db, user, body }) {
  const planCode = String(body?.planCode || "").trim();
  const paymentMethod = String(body?.paymentMethod || "").trim();
  const errors = {};
  if (!PLAN_CODES.includes(planCode)) errors.planCode = "Choose an active subscription plan.";
  if (!PROTOTYPE_METHODS.includes(paymentMethod)) errors.paymentMethod = "Choose a supported prototype payment method.";
  if (Object.keys(errors).length) throw new HttpError(422, "Check the subscription purchase details.", errors);
  return created({ payment: createPayment(db, user, findActivePlan(db, planCode), { paymentMethod }) });
}

function findOwnPayment(db, user, paymentId) {
  if (!isObjectId(paymentId)) throw new HttpError(404, "Requested record not found.");
  const payment = db.subscriptionPayments.find((entry) => entry._id === paymentId && entry.family === user._id);
  if (!payment) throw new HttpError(404, "Payment not found.");
  return payment;
}

/** Mirrors `completePrototypePayment`: activates or extends Premium and records the confirmation. */
function completePayment(db, user, payment) {
  const subscription = getOrCreateSubscription(db, user._id);
  if (payment.status === "completed" && payment.activationAppliedAt) {
    return { payment, subscription, alreadyCompleted: true };
  }
  if (payment.status !== "pending") throw new HttpError(409, "Only a pending payment can be completed.");

  const completedAt = new Date();
  const renewable = ["active", "trialing"].includes(subscription.status) ? subscription.currentPeriodEndsAt : null;
  const start = renewable && new Date(renewable) > completedAt ? new Date(renewable) : completedAt;
  const snapshot = payment.planSnapshot;
  Object.assign(subscription, {
    currentPlan: payment.plan,
    accessLevel: "premium",
    status: "active",
    currentPeriodStartedAt: start.toISOString(),
    currentPeriodEndsAt: periodEnd(start, snapshot.durationType, snapshot.durationValue).toISOString(),
    planSnapshot: snapshot,
    cancelledAt: null,
    cancellationReason: "",
    lastExpiryCheckAt: completedAt.toISOString(),
    updatedAt: completedAt.toISOString(),
  });
  Object.assign(payment, {
    status: "completed",
    completedAt: completedAt.toISOString(),
    confirmationReference: payment.confirmationReference || "SIM-CONF-" + Date.now().toString(36).toUpperCase() + "-" + randomToken(12),
    activationAppliedAt: completedAt.toISOString(),
    updatedAt: completedAt.toISOString(),
  });
  upsertNotification(db, user._id, "payment:" + payment._id + ":completed", {
    type: "payment_completed",
    title: "Test payment completed",
    message: "Family plan · " + snapshot.name + " is on. This was a development simulation.",
    metadata: { paymentId: payment._id },
  });
  return { payment, subscription, alreadyCompleted: false };
}

function finishPayment(db, user, payment, status, reason) {
  if (payment.status !== "pending") throw new HttpError(409, "Only a pending payment can be updated.");
  const timestamp = nowIso();
  payment.status = status;
  payment.failureReason = String(reason).trim().slice(0, 500);
  payment.updatedAt = timestamp;
  if (status === "failed") {
    payment.failedAt = timestamp;
    upsertNotification(db, user._id, "payment:" + payment._id + ":failed", {
      type: "payment_failed",
      title: "Prototype payment failed",
      message: "The simulated payment failed and subscription access was not changed.",
      metadata: { paymentId: payment._id },
    });
  } else {
    payment.cancelledAt = timestamp;
  }
  return payment;
}

function simulateSuccess({ db, user, params }) {
  return completePayment(db, user, findOwnPayment(db, user, params.paymentId));
}

function simulateFailure({ db, user, params, body }) {
  const payment = findOwnPayment(db, user, params.paymentId);
  return { payment: finishPayment(db, user, payment, "failed", body?.reason || "Development simulation failure") };
}

function cancelPayment({ db, user, params, body }) {
  const payment = findOwnPayment(db, user, params.paymentId);
  return { payment: finishPayment(db, user, payment, "cancelled", body?.reason || "Cancelled during development checkout") };
}

function listPayments({ db, user, query }) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  const payments = db.subscriptionPayments.filter((payment) => payment.family === user._id).sort(byNewest());
  return {
    payments: payments.slice((page - 1) * limit, page * limit),
    pagination: buildPagination(page, limit, payments.length),
  };
}

function cancelSubscription({ db, user, body }) {
  const subscription = db.subscriptions.find((entry) => entry.family === user._id && ["trialing", "active"].includes(entry.status));
  if (!subscription) throw new HttpError(409, "There is no active subscription to cancel.");
  Object.assign(subscription, {
    status: "cancelled",
    accessLevel: "core",
    cancelledAt: nowIso(),
    cancellationReason: String(body?.reason || "").trim().slice(0, 500),
    updatedAt: nowIso(),
  });
  return { subscription };
}

// ───────────────────────── Stripe stand-in ─────────────────────────
// The preview plan list reports Stripe as disabled, so the page does not normally call these.
// They exist so that, if it does, the browser is sent back to the app instead of to Stripe.

function createStripeCheckout({ db, user, body }) {
  const planCode = String(body?.planCode || "").trim();
  if (!PLAN_CODES.includes(planCode)) {
    throw new HttpError(422, "Check the Stripe checkout details.", { planCode: "Choose an active subscription plan." });
  }
  const sessionId = "cs_test_preview_" + randomToken(16).toLowerCase();
  const payment = createPayment(db, user, findActivePlan(db, planCode), {
    paymentMethod: "stripe_checkout",
    provider: "stripe",
    transactionReference: "STRIPE-PREVIEW-" + randomToken(10),
    stripeCheckoutSessionId: sessionId,
  });
  const checkoutUrl = applicationUrl("/subscription?stripe=success&session_id=" + sessionId + "&payment_id=" + payment._id);
  return created({ payment, checkoutUrl, sessionId });
}

function getStripeCheckoutStatus({ db, user, params }) {
  const payment = db.subscriptionPayments.find((entry) => entry.stripeCheckoutSessionId === params.sessionId && entry.family === user._id);
  if (!payment) throw new HttpError(404, "Payment not found.");
  if (payment.status === "pending") completePayment(db, user, payment);
  return { payment };
}

function cancelStripeCheckout({ db, user, params }) {
  const payment = findOwnPayment(db, user, params.paymentId);
  if (payment.status === "pending") finishPayment(db, user, payment, "cancelled", "Stripe Checkout was cancelled by the family.");
  return { payment };
}

const family = { roles: ["family"] };

export const subscriptionRoutes = [
  ["GET", "/subscriptions/plans", listPlans, family],
  ["GET", "/subscriptions/me", getMySubscription, family],
  ["PATCH", "/subscriptions/me/cancel", cancelSubscription, family],
  ["POST", "/subscriptions/trial/activate", activateTrial, family],
  ["POST", "/subscriptions/purchase", purchase, family],
  ["POST", "/subscriptions/stripe/checkout", createStripeCheckout, family],
  ["GET", "/subscriptions/stripe/checkouts/:sessionId", getStripeCheckoutStatus, family],
  ["POST", "/subscriptions/stripe/payments/:paymentId/cancel", cancelStripeCheckout, family],
  ["GET", "/subscriptions/payments", listPayments, family],
  ["POST", "/subscriptions/payments/:paymentId/simulate-success", simulateSuccess, family],
  ["POST", "/subscriptions/payments/:paymentId/simulate-failure", simulateFailure, family],
  ["POST", "/subscriptions/payments/:paymentId/cancel", cancelPayment, family],
];
