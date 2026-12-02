import { HttpError, buildPagination, byNewest, careNow, created, isObjectId, readStrictPagination, slicePage } from "../http.js";
import { createId, nowIso } from "../store.js";
import { requireApplication } from "./caregivers.js";
import {
  assertText,
  createNotification,
  createNotificationsForUsers,
  elderDisplayName,
  familyRecipientIds,
  fileAccessUrl,
  findElderlyProfile,
  findUser,
  listReportableAssignments,
  requireFamilyProfile,
  requireReportableAssignment,
  storeUploadedFile,
} from "./shared.js";

const STATUSES = ["submitted", "approved", "purchasing", "purchased", "ordered", "out-for-delivery", "delivered", "rejected", "cancelled"];
const FULFILLMENT_METHODS = ["caregiver-purchase", "family-remote-order"];
const PAYMENT_ARRANGEMENTS = [
  "caregiver-paid-reimbursement-pending",
  "family-transferred-beforehand",
  "cash-on-delivery",
  "family-paid-store-directly",
  "settled-outside-probashicare",
];
const ITEM_CATEGORIES = ["grocery", "household", "personal-care", "pharmacy", "other"];

function validateItems(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 30) {
    throw new HttpError(422, "Add between 1 and 30 requested items.");
  }
  return input.map((item) => {
    const name = assertText(item?.name);
    const category = assertText(item?.category || "grocery");
    const quantity = Number(item?.quantity);
    const unit = assertText(item?.unit);
    const notes = assertText(item?.notes);
    if (!name || name.length > 120) throw new HttpError(422, "Each requested item needs a name of at most 120 characters.");
    if (!ITEM_CATEGORIES.includes(category)) throw new HttpError(422, "Choose a valid category for every item.");
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000) throw new HttpError(422, "Each item quantity must be greater than zero.");
    if (!unit || unit.length > 30) throw new HttpError(422, "Each requested item needs a unit of at most 30 characters.");
    if (notes.length > 300) throw new HttpError(422, "Item notes cannot exceed 300 characters.");
    return { _id: createId(), name, category, quantity, unit, notes };
  });
}

function validateMoney(value, label, required) {
  if (value === undefined || value === null || value === "") {
    if (required) throw new HttpError(422, label + " is required.");
    return null;
  }
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) throw new HttpError(422, label + " must be a valid BDT amount.");
  return amount;
}

function validateStore(input) {
  if (!input) return null;
  const source = String(input.source || "manual");
  if (!["openstreetmap", "manual", "external-provider"].includes(source)) throw new HttpError(422, "Choose a valid store source.");
  const coordinate = (value) => (value === undefined || value === null ? null : Number(value));
  const store = {
    source,
    externalId: assertText(input.externalId).slice(0, 100),
    name: assertText(input.name).slice(0, 160),
    category: assertText(input.category).slice(0, 80),
    address: assertText(input.address).slice(0, 400),
    phone: assertText(input.phone).slice(0, 50),
    latitude: coordinate(input.latitude),
    longitude: coordinate(input.longitude),
  };
  if (store.latitude !== null && (!Number.isFinite(store.latitude) || Math.abs(store.latitude) > 90)) throw new HttpError(422, "Store latitude is invalid.");
  if (store.longitude !== null && (!Number.isFinite(store.longitude) || Math.abs(store.longitude) > 180)) throw new HttpError(422, "Store longitude is invalid.");
  return store;
}

/** Mirrors `formatRequest`: populated summaries, a trimmed receipt and a signed receipt URL. */
function formatRequest(db, request) {
  const caregiver = findUser(db, request.caregiverUserId);
  const elderly = findElderlyProfile(db, request.elderlyProfileId);
  const { receipt: storedReceipt, ...value } = request;
  return {
    ...value,
    caregiver: caregiver ? { id: caregiver._id, name: caregiver.name } : null,
    elderly: elderly ? { id: elderly._id, name: elderDisplayName(elderly, "Care recipient") } : null,
    receipt: storedReceipt
      ? { originalName: storedReceipt.originalName, bytes: storedReceipt.bytes, uploadedAt: storedReceipt.uploadedAt }
      : null,
    receiptUrl: fileAccessUrl(storedReceipt),
  };
}

function pushHistory(request, user, status, note) {
  request.statusHistory.push({ status, changedBy: user._id, changedByRole: user.role, note, changedAt: nowIso() });
  request.status = status;
  request.updatedAt = nowIso();
}

function notifyFamily(db, request, user, input) {
  createNotificationsForUsers(db, {
    recipientUserIds: familyRecipientIds(db, request.elderlyProfileId),
    actorUserId: user._id,
    type: input.type,
    priority: request.urgency === "urgent" ? "important" : "normal",
    title: input.title,
    message: input.message,
    actionPath: "/groceries/" + request._id,
    relatedEntityType: "grocery-request",
    relatedEntityId: request._id,
    eventKey: "grocery-request:" + request._id + ":" + input.eventSuffix,
  });
}

function notifyCaregiver(db, request, user, input) {
  createNotification(db, {
    recipientUserId: request.caregiverUserId,
    actorUserId: user._id,
    type: input.type,
    priority: "important",
    title: input.title,
    message: input.message,
    actionPath: "/caregiver/groceries/" + request._id,
    relatedEntityType: "grocery-request",
    relatedEntityId: request._id,
    eventKey: "grocery-request:" + request._id + ":" + input.eventSuffix,
  });
}

function findCaregiverRequest(db, user, requestId) {
  const request = isObjectId(requestId)
    ? db.groceryRequests.find((entry) => entry._id === requestId && entry.caregiverUserId === user._id)
    : null;
  if (!request) throw new HttpError(404, "Grocery request not found.");
  return request;
}

function findFamilyRequest(db, user, requestId, permissions = ["owner", "editor"]) {
  const request = isObjectId(requestId) ? db.groceryRequests.find((entry) => entry._id === requestId) : null;
  if (!request) throw new HttpError(404, "Grocery request not found.");
  requireFamilyProfile(db, user, request.elderlyProfileId, permissions);
  return request;
}

function findRequestForRole(db, user, requestId) {
  return user.role === "caregiver" ? findCaregiverRequest(db, user, requestId) : findFamilyRequest(db, user, requestId);
}

function listAssignments({ db, user }) {
  requireApplication(db, user, ["approved"]);
  const assignments = listReportableAssignments(db, user._id).map(({ assignment, profile }) => ({
    id: assignment._id,
    elderlyProfileId: profile._id,
    elderly: { id: profile._id, name: elderDisplayName(profile) },
    assignmentType: assignment.assignmentType,
    status: assignment.status,
    startsAt: assignment.startsAt,
    endsAt: assignment.endsAt,
  }));
  return { assignments, count: assignments.length };
}

function createRequest({ db, user, body }) {
  requireApplication(db, user, ["approved"]);
  const careAssignmentId = String(body?.careAssignmentId || "");
  const elderlyProfileId = String(body?.elderlyProfileId || "");
  const items = validateItems(body?.items);
  const urgency = String(body?.urgency || "normal");
  const caregiverNote = assertText(body?.caregiverNote);
  const estimatedBudget = validateMoney(body?.estimatedBudget, "Estimated budget", false);
  if (urgency !== "normal" && urgency !== "urgent") throw new HttpError(422, "Urgency must be normal or urgent.");
  if (caregiverNote.length > 1000) throw new HttpError(422, "Caregiver note cannot exceed 1000 characters.");

  let neededBy = null;
  if (body?.neededBy) {
    const date = new Date(body.neededBy);
    if (Number.isNaN(date.getTime())) throw new HttpError(422, "Needed-by date is invalid.");
    // 00:00 Bangladesh time, like the backend's careMidnightInstant().
    const startOfToday = careNow().midnightInstant;
    if (date < startOfToday) throw new HttpError(422, "Needed-by date cannot be in the past.");
    neededBy = date.toISOString();
  }

  const assignment = requireReportableAssignment(db, { assignmentId: careAssignmentId, caregiverUserId: user._id, elderlyProfileId });
  const timestamp = nowIso();
  const request = {
    _id: createId(),
    elderlyProfileId,
    caregiverUserId: user._id,
    careAssignmentId: assignment._id,
    sourceBookingId: assignment.sourceBookingId || null,
    items,
    urgency,
    neededBy,
    caregiverNote,
    estimatedBudget,
    approvedBudget: null,
    fulfillmentMethod: null,
    familyDecisionNote: "",
    actualTotal: null,
    paymentArrangement: null,
    paymentSettled: false,
    externalOrderReference: "",
    purchaseNote: "",
    selectedStore: null,
    receipt: null,
    status: "submitted",
    statusHistory: [{ status: "submitted", changedBy: user._id, changedByRole: "caregiver", note: "Request submitted for family review.", changedAt: timestamp }],
    reviewedAt: null,
    purchasedAt: null,
    deliveredAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  db.groceryRequests.push(request);
  notifyFamily(db, request, user, {
    type: "grocery-request-submitted",
    title: urgency === "urgent" ? "Urgent essentials request" : "New essentials request",
    message: "A caregiver submitted grocery or essential items for approval.",
    eventSuffix: "submitted",
  });
  return created({ message: "Grocery request sent to the linked family.", request: formatRequest(db, request) });
}

function listCaregiverRequests({ db, user, query }) {
  requireApplication(db, user, ["approved"]);
  const pagination = readStrictPagination(query, 3, 100);
  const requests = db.groceryRequests.filter((request) => request.caregiverUserId === user._id).sort(byNewest());
  return {
    requests: slicePage(requests, pagination).map((request) => formatRequest(db, request)),
    pagination: buildPagination(pagination.page, pagination.limit, requests.length),
  };
}

function listFamilyRequests({ db, user, query }) {
  const pagination = readStrictPagination(query, 3, 100);
  const permissions = new Map(
    db.elderlyFamilyLinks
      .filter((link) => link.familyUserId === user._id && link.status === "active")
      .map((link) => [link.elderlyProfileId, link.permission]),
  );
  const requests = db.groceryRequests.filter((request) => permissions.has(request.elderlyProfileId)).sort(byNewest());
  return {
    requests: slicePage(requests, pagination).map((request) => ({
      ...formatRequest(db, request),
      familyPermission: permissions.get(request.elderlyProfileId),
    })),
    pagination: buildPagination(pagination.page, pagination.limit, requests.length),
  };
}

function reviewRequest({ db, user, params, body }) {
  const request = findFamilyRequest(db, user, params.requestId);
  const decision = String(body?.decision || "");
  const note = assertText(body?.note);
  if (decision !== "approve" && decision !== "reject") throw new HttpError(422, "Decision must be approve or reject.");
  if (request.status !== "submitted") throw new HttpError(409, "Only a submitted request can be reviewed.");

  let nextStatus = "rejected";
  if (decision === "approve") {
    const fulfillmentMethod = String(body?.fulfillmentMethod || "");
    if (!FULFILLMENT_METHODS.includes(fulfillmentMethod)) throw new HttpError(422, "Choose who will purchase the approved items.");
    const approvedBudget = validateMoney(body?.approvedBudget, "Approved budget", true);
    if (approvedBudget <= 0) throw new HttpError(422, "Approved budget must be greater than zero.");
    request.fulfillmentMethod = fulfillmentMethod;
    request.approvedBudget = approvedBudget;
    nextStatus = "approved";
  } else if (note.length < 5) {
    throw new HttpError(422, "Give the caregiver a short rejection reason.");
  }

  request.familyDecisionNote = note;
  request.reviewedAt = nowIso();
  pushHistory(request, user, nextStatus, note);
  notifyCaregiver(db, request, user, {
    type: decision === "approve" ? "grocery-request-approved" : "grocery-request-rejected",
    title: decision === "approve" ? "Essentials request approved" : "Essentials request rejected",
    message:
      decision === "approve"
        ? "The family approved your grocery and essentials request."
        : "The family rejected your grocery and essentials request.",
    eventSuffix: nextStatus,
  });
  return { message: "Grocery request " + nextStatus + ".", request: formatRequest(db, request) };
}

function recordPurchase({ db, user, params, body }) {
  let request;
  let nextStatus;
  if (user.role === "caregiver") {
    request = findCaregiverRequest(db, user, params.requestId);
    if (request.fulfillmentMethod !== "caregiver-purchase") throw new HttpError(409, "The family chose to place this order remotely.");
    if (!["approved", "purchasing"].includes(request.status)) throw new HttpError(409, "This request is not ready for purchase details.");
    nextStatus = "purchased";
  } else {
    request = findFamilyRequest(db, user, params.requestId);
    if (request.fulfillmentMethod !== "family-remote-order") throw new HttpError(409, "The caregiver is assigned to purchase these items.");
    if (request.status !== "approved") throw new HttpError(409, "This request is not ready for remote order details.");
    nextStatus = "ordered";
  }

  const actualTotal = validateMoney(body?.actualTotal, "Actual total", true);
  if (actualTotal <= 0) throw new HttpError(422, "Actual total must be greater than zero.");
  const paymentArrangement = String(body?.paymentArrangement || "");
  if (!PAYMENT_ARRANGEMENTS.includes(paymentArrangement)) throw new HttpError(422, "Choose how the purchase payment was arranged.");
  const purchaseNote = assertText(body?.purchaseNote);
  const externalOrderReference = assertText(body?.externalOrderReference);
  if (purchaseNote.length > 1000 || externalOrderReference.length > 160) throw new HttpError(422, "Purchase notes or reference are too long.");

  Object.assign(request, {
    actualTotal,
    paymentArrangement,
    purchaseNote,
    externalOrderReference,
    selectedStore: validateStore(body?.selectedStore),
    purchasedAt: nowIso(),
  });
  pushHistory(request, user, nextStatus, purchaseNote);

  if (user.role === "caregiver") {
    notifyFamily(db, request, user, { type: "grocery-purchase-updated", title: "Essentials purchased", message: "The caregiver recorded the completed local purchase.", eventSuffix: "purchased" });
  } else {
    notifyCaregiver(db, request, user, { type: "grocery-purchase-updated", title: "Remote essentials order placed", message: "The family placed the approved grocery or essentials order.", eventSuffix: "ordered" });
  }
  return { message: nextStatus === "purchased" ? "Local purchase recorded." : "Remote order recorded.", request: formatRequest(db, request) };
}

function updateStatus({ db, user, params, body }) {
  const nextStatus = String(body?.status || "");
  const note = assertText(body?.note);
  if (!STATUSES.includes(nextStatus)) throw new HttpError(422, "Choose a valid grocery request status.");
  const request = findRequestForRole(db, user, params.requestId);
  const current = request.status;
  const delivered = ["purchased", "out-for-delivery"].includes(current) && nextStatus === "delivered";

  let allowed;
  if (user.role === "caregiver") {
    allowed =
      (current === "submitted" && nextStatus === "cancelled") ||
      (current === "approved" && request.fulfillmentMethod === "caregiver-purchase" && nextStatus === "purchasing") ||
      delivered;
  } else {
    allowed = (current === "approved" && nextStatus === "cancelled") || (current === "ordered" && nextStatus === "out-for-delivery") || delivered;
  }
  if (!allowed) throw new HttpError(409, "A " + current + " request cannot be marked " + nextStatus + ".");

  if (nextStatus === "delivered") request.deliveredAt = nowIso();
  pushHistory(request, user, nextStatus, note);

  const message = "marked the request " + nextStatus.replaceAll("-", " ") + ".";
  if (user.role === "caregiver") {
    notifyFamily(db, request, user, { type: "grocery-delivery-updated", title: "Essentials status updated", message: "The caregiver " + message, eventSuffix: nextStatus });
  } else {
    notifyCaregiver(db, request, user, { type: "grocery-delivery-updated", title: "Essentials status updated", message: "The family " + message, eventSuffix: nextStatus });
  }
  return { message: "Grocery request marked " + nextStatus + ".", request: formatRequest(db, request) };
}

function uploadReceipt({ db, user, params, file }) {
  const upload = file("receipt");
  if (!upload) throw new HttpError(422, "Choose a receipt file to upload.");
  const request = findRequestForRole(db, user, params.requestId);
  if (!["purchased", "ordered", "out-for-delivery", "delivered"].includes(request.status)) {
    throw new HttpError(409, "A receipt can be added after purchase or order details are recorded.");
  }
  request.receipt = storeUploadedFile(upload, "grocery-receipts");
  request.updatedAt = nowIso();
  return { message: "Optional purchase receipt uploaded.", request: formatRequest(db, request) };
}

function updateSettlement({ db, user, params, body }) {
  const request = findFamilyRequest(db, user, params.requestId);
  if (typeof body?.settled !== "boolean") throw new HttpError(422, "Settlement value must be true or false.");
  if (request.actualTotal === null) throw new HttpError(409, "Record purchase details before payment settlement.");
  request.paymentSettled = body.settled;
  request.updatedAt = nowIso();
  return { message: body.settled ? "Payment marked settled." : "Payment marked unsettled.", request: formatRequest(db, request) };
}

const family = { roles: ["family"] };
const caregiver = { roles: ["caregiver"] };

export const groceryRoutes = [
  ["GET", "/grocery-requests/assignments", listAssignments, caregiver],
  ["GET", "/grocery-requests/caregiver/mine", listCaregiverRequests, caregiver],
  ["POST", "/grocery-requests", createRequest, caregiver],
  ["PATCH", "/grocery-requests/caregiver/:requestId/purchase", recordPurchase, caregiver],
  ["PATCH", "/grocery-requests/caregiver/:requestId/status", updateStatus, caregiver],
  ["POST", "/grocery-requests/caregiver/:requestId/receipt", uploadReceipt, caregiver],
  ["GET", "/grocery-requests/family/mine", listFamilyRequests, family],
  ["PATCH", "/grocery-requests/family/:requestId/review", reviewRequest, family],
  ["PATCH", "/grocery-requests/family/:requestId/purchase", recordPurchase, family],
  ["PATCH", "/grocery-requests/family/:requestId/status", updateStatus, family],
  ["POST", "/grocery-requests/family/:requestId/receipt", uploadReceipt, family],
  ["PATCH", "/grocery-requests/family/:requestId/payment-settled", updateSettlement, family],
];
