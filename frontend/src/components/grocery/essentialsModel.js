import { careDateKey } from "../../lib/careTime.js";
import { formatMoney, plural } from "../../lib/format.js";
import { personName } from "../../lib/personName.js";

/*
 * Essentials (grocery requests): the facts every screen in this area shares.
 * Nothing here talks to the API. The state machine itself is written out at
 * the top of GroceryRequestCard.jsx.
 */

export const FULFILLMENT_METHODS = ["caregiver-purchase", "family-remote-order"];

/** Statuses after which nothing more can happen to a request. */
export const CLOSED_STATUSES = ["delivered", "rejected", "cancelled"];

/** A receipt may be added only once purchase or order details exist. */
export const RECEIPT_STATUSES = ["purchased", "ordered", "out-for-delivery", "delivered"];

export const RECEIPT_ACCEPT = ".pdf,image/jpeg,image/png";
const RECEIPT_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;

/** The status-history note column holds 500 characters; longer notes are refused by the API. */
export const NOTE_MAX_LENGTH = 500;

export const PAYMENT_ARRANGEMENT_LABELS = {
  "caregiver-paid-reimbursement-pending": "Caregiver paid, to be reimbursed",
  "family-transferred-beforehand": "Family sent the money beforehand",
  "cash-on-delivery": "Cash on delivery",
  "family-paid-store-directly": "Family paid the shop directly",
  "settled-outside-probashicare": "Settled another way",
};

/**
 * The payment arrangements that can apply to the person recording the purchase,
 * worded for them, most likely first. The first one is the default.
 * @param {"family"|"caregiver"} role - Who is recording.
 * @returns {Array<{value: string, label: string}>} Chip options.
 */
export function getArrangementOptions(role) {
  if (role === "family") {
    return [
      { value: "family-paid-store-directly", label: "I paid the shop" },
      { value: "cash-on-delivery", label: "Cash on delivery" },
      { value: "settled-outside-probashicare", label: "Settled another way" },
    ];
  }

  return [
    { value: "caregiver-paid-reimbursement-pending", label: "I paid, to be reimbursed" },
    { value: "family-transferred-beforehand", label: "Family sent the money first" },
    { value: "settled-outside-probashicare", label: "Settled another way" },
  ];
}

/**
 * Who buys, in the reader's own terms.
 * @param {string|null} method - `fulfillmentMethod`.
 * @param {"family"|"caregiver"} role - The reader.
 * @returns {string} Lower-case phrase for mid-sentence use, or "".
 */
export function describeMethod(method, role) {
  if (method === "caregiver-purchase") {
    return role === "caregiver" ? "you buy" : "caregiver buys";
  }

  if (method === "family-remote-order") {
    return role === "caregiver" ? "family orders" : "you order";
  }

  return "";
}

export function getParentName(request) {
  return personName(request.elderly, "Care recipient");
}

export function getCaregiverName(request) {
  return request.caregiver?.name || "the caregiver";
}

/** The caregiver's first name, for sentences ("Waiting for Shahana to buy"). */
export function getCaregiverFirstName(request) {
  const name = request.caregiver?.name?.trim();
  return name ? name.split(/\s+/)[0] : "the caregiver";
}

/**
 * "5 kg", "1.5 kg", "2 strip". Units are shown as written.
 * @param {{quantity: number|string, unit: string}} item - Requested item.
 * @returns {string} Quantity and unit.
 */
export function formatQuantity(item) {
  const quantity = Number(item.quantity);
  return `${Number.isFinite(quantity) ? String(quantity) : item.quantity} ${item.unit || ""}`.trim();
}

/**
 * A one-line list of what was asked for: "Rice, Eggs, Milk and 2 more".
 * @param {object[]} items - Requested items.
 * @param {number} [shown] - How many names to print.
 * @returns {string} Summary.
 */
export function summarizeItems(items, shown = 3) {
  const names = (items || []).map((item) => item.name);

  if (names.length <= shown) {
    return names.join(", ");
  }

  return `${names.slice(0, shown).join(", ")} and ${names.length - shown} more`;
}

function byNewest(first, second) {
  return new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime();
}

function byRecentChange(first, second) {
  return new Date(second.updatedAt || second.createdAt).getTime() - new Date(first.updatedAt || first.createdAt).getTime();
}

/** Urgent first, then the earliest deadline, then the oldest request. */
function byNeed(first, second) {
  const urgency = Number(second.urgency === "urgent") - Number(first.urgency === "urgent");

  if (urgency !== 0) {
    return urgency;
  }

  const firstDeadline = first.neededBy ? new Date(first.neededBy).getTime() : Infinity;
  const secondDeadline = second.neededBy ? new Date(second.neededBy).getTime() : Infinity;

  if (firstDeadline !== secondDeadline) {
    return firstDeadline - secondDeadline;
  }

  return new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime();
}

/**
 * Splits the family's requests into the three tabs.
 * @param {object[]} requests - All requests the family can see.
 * @returns {{review: object[], progress: object[], history: object[]}} Sorted buckets.
 */
export function splitFamilyRequests(requests) {
  const buckets = { review: [], progress: [], history: [] };

  for (const request of requests || []) {
    if (request.status === "submitted") {
      buckets.review.push(request);
    } else if (CLOSED_STATUSES.includes(request.status)) {
      buckets.history.push(request);
    } else {
      buckets.progress.push(request);
    }
  }

  buckets.review.sort(byNeed);
  buckets.progress.sort(byRecentChange);
  buckets.history.sort(byRecentChange);
  return buckets;
}

/**
 * Whether this family member may act on the request: owners and editors of the
 * parent's profile may; viewers may only read.
 * @param {object} request - Request from the family list (carries `familyPermission`).
 * @returns {boolean} True for an owner or editor.
 */
export function canFamilyAct(request) {
  return request.familyPermission === "owner" || request.familyPermission === "editor";
}

/**
 * True when only the family can move the request forward: they chose to order
 * it themselves and have yet to record the order or send it out.
 * @param {object} request - Grocery request.
 * @returns {boolean} Whether the next step is the family's.
 */
export function isFamilyTurn(request) {
  return (
    (request.status === "approved" && request.fulfillmentMethod === "family-remote-order")
    || request.status === "ordered"
  );
}

/**
 * True when the caregiver is the one who can move the request forward.
 * @param {object} request - Grocery request.
 * @returns {boolean} Whether it belongs under "To do".
 */
export function isCaregiverTurn(request) {
  if (request.status === "approved" || request.status === "purchasing") {
    return request.fulfillmentMethod === "caregiver-purchase";
  }

  return request.status === "purchased" || request.status === "out-for-delivery";
}

/**
 * Splits the caregiver's requests into the three tabs.
 * @param {object[]} requests - All requests the caregiver raised.
 * @returns {{todo: object[], waiting: object[], history: object[]}} Sorted buckets.
 */
export function splitCaregiverRequests(requests) {
  const buckets = { todo: [], waiting: [], history: [] };

  for (const request of requests || []) {
    if (CLOSED_STATUSES.includes(request.status)) {
      buckets.history.push(request);
    } else if (isCaregiverTurn(request)) {
      buckets.todo.push(request);
    } else {
      buckets.waiting.push(request);
    }
  }

  buckets.todo.sort(byNeed);
  buckets.waiting.sort(byNewest);
  buckets.history.sort(byRecentChange);
  return buckets;
}

/**
 * What the approval form starts with. The amount comes from the caregiver's
 * estimate when there is one (today's request form never sends one), otherwise
 * from the last amount approved for the same parent; a parent's first request
 * has neither, so the amount must be typed. Who buys starts as it was last time
 * for this parent, or "caregiver buys" for a first request.
 * @param {object} request - The submitted request.
 * @param {object[]} allRequests - Every request the family can see.
 * @returns {{amount: string, method: string, source: "estimate"|"last"|"none", previous: object|null}} Defaults.
 */
export function getApprovalDefaults(request, allRequests) {
  const parentId = String(request.elderlyProfileId);
  let previous = null;

  for (const candidate of allRequests || []) {
    if (
      candidate._id === request._id ||
      String(candidate.elderlyProfileId) !== parentId ||
      !(Number(candidate.approvedBudget) > 0) ||
      !FULFILLMENT_METHODS.includes(candidate.fulfillmentMethod)
    ) {
      continue;
    }

    const decidedAt = new Date(candidate.reviewedAt || candidate.createdAt).getTime();

    if (!previous || decidedAt > new Date(previous.reviewedAt || previous.createdAt).getTime()) {
      previous = candidate;
    }
  }

  const estimate = Number(request.estimatedBudget);
  const method = previous?.fulfillmentMethod || "caregiver-purchase";

  if (estimate > 0) {
    return { amount: String(estimate), method, source: "estimate", previous };
  }

  if (previous) {
    return { amount: String(previous.approvedBudget), method, source: "last", previous };
  }

  return { amount: "", method, source: "none", previous: null };
}

/**
 * The most recent request raised for one care recipient, for "Repeat last request".
 * @param {object[]} requests - The caregiver's requests.
 * @param {string} elderlyProfileId - The chosen recipient.
 * @returns {object|null} That request, or null.
 */
export function getLastRequestFor(requests, elderlyProfileId) {
  let latest = null;

  for (const request of requests || []) {
    if (String(request.elderlyProfileId) !== String(elderlyProfileId) || !request.items?.length) {
      continue;
    }

    if (!latest || new Date(request.createdAt).getTime() > new Date(latest.createdAt).getTime()) {
      latest = request;
    }
  }

  return latest;
}

/** When the request reached a status, from its history. */
function reachedAt(request, status) {
  const entry = (request.statusHistory || []).find((candidate) => candidate.status === status);
  return entry?.changedAt || null;
}

/**
 * The milestones of an approved request, in order, with the date each was
 * reached. The path depends on who buys.
 * @param {object} request - Grocery request (not submitted, rejected or cancelled before approval).
 * @returns {Array<{key: string, label: string, at: string|null, state: "done"|"current"|"upcoming"}>} Steps.
 */
export function getSteps(request) {
  const isRemote = request.fulfillmentMethod === "family-remote-order";
  const order = isRemote
    ? ["approved", "ordered", "out-for-delivery", "delivered"]
    : ["approved", "purchased", "delivered"];
  const labels = {
    approved: "Approved",
    purchased: request.status === "purchasing" ? "Being bought" : "Bought",
    ordered: "Ordered",
    "out-for-delivery": "Out for delivery",
    delivered: "Delivered",
  };
  // "purchasing" sits between approved and purchased and has no milestone of its own.
  const position = request.status === "purchasing" ? 0 : order.indexOf(request.status);

  return order.map((key, index) => {
    let state = "upcoming";

    if (index <= position) {
      state = "done";
    } else if (index === position + 1) {
      state = "current";
    }

    return {
      key,
      label: labels[key],
      at: state === "done" ? reachedAt(request, key) || (key === "approved" ? request.reviewedAt : null) : null,
      state,
    };
  });
}

/**
 * One sentence saying whose move it is.
 * @param {object} request - Grocery request.
 * @param {"family"|"caregiver"} role - The reader.
 * @returns {string} Sentence, or "" for a closed request.
 */
export function describeNextStep(request, role) {
  const caregiver = getCaregiverFirstName(request);
  const isRemote = request.fulfillmentMethod === "family-remote-order";

  if (role === "family") {
    switch (request.status) {
      case "approved":
        return isRemote
          ? "You said you would order these. Record the order once you have placed it."
          : `Waiting for ${caregiver} to buy the items.`;
      case "purchasing":
        return `${caregiver} is out buying the items.`;
      case "purchased":
        return `${caregiver} has bought the items. Confirm once they are at home.`;
      case "ordered":
        return "Your order is placed. Mark it out for delivery when the shop sends it.";
      case "out-for-delivery":
        return "On its way. Confirm once it has arrived.";
      default:
        return "";
    }
  }

  switch (request.status) {
    case "submitted":
      return "Waiting for the family to decide.";
    case "approved":
      return isRemote ? "The family is ordering these themselves." : "Buy the items, then record what you paid.";
    case "purchasing":
      return "Record what you paid once you have the items.";
    case "purchased":
      return "Mark it delivered once the items are at home.";
    case "ordered":
      return "The family has ordered. They will mark it out for delivery.";
    case "out-for-delivery":
      return "Mark it delivered when it arrives.";
    default:
      return "";
  }
}

/**
 * Compares the recorded total with the approved budget.
 * @param {object} request - Grocery request.
 * @returns {{over: boolean, text: string}|null} Difference, or null when either number is missing.
 */
export function describeSpend(request) {
  const approved = Number(request.approvedBudget);
  const actual = Number(request.actualTotal);

  if (request.actualTotal === null || request.actualTotal === undefined || !(approved > 0)) {
    return null;
  }

  const difference = Math.round((actual - approved) * 100) / 100;

  if (difference > 0) {
    return { over: true, text: `${formatMoney(difference)} over the approved ${formatMoney(approved)}` };
  }

  if (difference < 0) {
    return { over: false, text: `${formatMoney(-difference)} under the approved ${formatMoney(approved)}` };
  }

  return { over: false, text: "exactly the approved amount" };
}

/**
 * Checks a receipt file before it is uploaded, so the person gets receipt
 * wording instead of the server's generic upload message.
 * @param {File} file - Chosen file.
 * @returns {string} A message when the file cannot be used, otherwise "".
 */
export function checkReceiptFile(file) {
  if (!file) {
    return "Choose a receipt file.";
  }

  const name = String(file.name || "").toLowerCase();
  const typeAllowed = RECEIPT_TYPES.includes(file.type) || /\.(pdf|jpe?g|png)$/.test(name);

  if (!typeAllowed) {
    return "A receipt must be a photo (JPG or PNG) or a PDF.";
  }

  if (file.size > RECEIPT_MAX_BYTES) {
    return "That receipt is larger than 5 MB. Take the photo at a lower quality or crop it, then try again.";
  }

  return "";
}

/**
 * "Today" and "Tomorrow" in Bangladesh as date-input values. The API refuses a
 * needed-by date before the Bangladesh day.
 * @param {Date} [now] - Clock, for tests.
 * @returns {{today: string, tomorrow: string}} "YYYY-MM-DD" keys.
 */
export function getCareDayKeys(now = new Date()) {
  const today = careDateKey(now);
  const next = new Date(`${today}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return { today, tomorrow: next.toISOString().slice(0, 10) };
}

/**
 * The family page's opening statement, from the real counts. Empty when there
 * is nothing to state (no requests at all), and never composed on a failed load.
 * @param {{review: object[], progress: object[]}} buckets - The family's requests by tab.
 * @returns {string} One or two plain sentences, or "".
 */
export function composeFamilyStatement(buckets) {
  const waiting = buckets.review.filter(canFamilyAct).length;
  const waitingOnOthers = buckets.review.length - waiting;
  const moving = buckets.progress.length;

  if (waiting > 0) {
    return `${plural(waiting, "request")} ${waiting === 1 ? "needs" : "need"} your decision.`;
  }

  if (waitingOnOthers > 0) {
    return `${plural(waitingOnOthers, "request")} ${waitingOnOthers === 1 ? "is" : "are"} waiting for an owner or editor to decide.`;
  }

  const ordering = buckets.progress.filter((request) => canFamilyAct(request) && isFamilyTurn(request)).length;

  if (ordering > 0) {
    return `${plural(ordering, "order")} ${ordering === 1 ? "is" : "are"} yours to place or send out.`;
  }

  if (moving > 0) {
    return `Nothing needs your decision. ${plural(moving, "request")} ${moving === 1 ? "is" : "are"} in progress.`;
  }

  return "";
}

/**
 * The caregiver page's opening statement, from the real counts.
 * @param {{todo: object[], waiting: object[]}} buckets - The caregiver's requests by tab.
 * @returns {string} One or two plain sentences, or "".
 */
export function composeCaregiverStatement(buckets) {
  const mine = buckets.todo.length;
  const theirs = buckets.waiting.length;

  if (mine > 0) {
    return `${plural(mine, "request")} ${mine === 1 ? "is" : "are"} yours to buy or deliver.`;
  }

  if (theirs > 0) {
    return `Nothing to buy or deliver. ${plural(theirs, "request")} ${theirs === 1 ? "is" : "are"} with the family.`;
  }

  return "";
}

/**
 * The one amount to show as a request's figure: what was paid once a total is
 * recorded, otherwise what was approved.
 * @param {object} request - Grocery request.
 * @returns {{amount: number, label: string}|null} Figure, or null when no amount exists yet.
 */
export function getHeadlineAmount(request) {
  if (request.actualTotal !== null && request.actualTotal !== undefined) {
    return {
      amount: request.actualTotal,
      label: request.fulfillmentMethod === "family-remote-order" ? "order total" : "paid",
    };
  }

  if (Number(request.approvedBudget) > 0) {
    return { amount: request.approvedBudget, label: "approved" };
  }

  return null;
}
