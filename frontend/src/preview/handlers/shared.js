import { HttpError, isObjectId } from "../http.js";
import { createId, nowIso } from "../store.js";

/** Helpers shared by the preview handlers: lookups, "populate" formatting and side effects. */

export const PREMIUM_ENTITLEMENTS = [
  "caregiver_booking",
  "scheduled_booking",
  "long_term_booking",
  "wellness_early_alerts",
  "wellness_ai_summary",
  "advanced_vitals",
];

/** The caregiver joining fee, as in backend/config/caregiverFee.js. */
export const CAREGIVER_JOINING_FEE = Object.freeze({ amount: 500, currency: "BDT" });

/**
 * Mirrors backend utils/caregiverBookable.js: approved, and the joining fee not
 * outstanding (profiles approved before the fee have no record and count as settled).
 * @param {object|null|undefined} profile - Caregiver profile.
 * @returns {boolean} True when families can find and book the caregiver.
 */
export function isCaregiverBookable(profile) {
  return profile?.applicationStatus === "approved" && profile?.joiningFee?.status !== "unpaid";
}

/**
 * Mirrors backend joiningFeeView().
 * @param {object|null|undefined} profile - Caregiver profile.
 * @returns {{status: string, amount: number, currency: string, paidAt: string|null, reference: string}} Fee view.
 */
export function joiningFeeView(profile) {
  const fee = profile?.joiningFee || {};
  return {
    status: fee.status || "not-required",
    amount: fee.amount ?? CAREGIVER_JOINING_FEE.amount,
    currency: fee.currency || CAREGIVER_JOINING_FEE.currency,
    paidAt: fee.paidAt || null,
    reference: fee.reference || "",
  };
}

export function findUser(db, userId) {
  return db.users.find((user) => user._id === userId) || null;
}

export function caregiverProfileOf(db, userId) {
  return db.caregiverProfiles.find((profile) => profile.userId === userId) || null;
}

export function familyHasActiveProfiles(db, userId) {
  return db.elderlyFamilyLinks.some((link) => {
    if (link.familyUserId !== userId || link.status !== "active") return false;
    const profile = db.elderlyProfiles.find((entry) => entry._id === link.elderlyProfileId);
    return profile?.status === "active";
  });
}

/** Mirrors `backend/utils/userResponse.js#toPublicUser` plus the lookups its callers do. */
export function toSessionUser(db, user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isVerified: user.isVerified,
    hasLinkedElderlyProfiles: user.role === "family" ? familyHasActiveProfiles(db, user._id) : true,
    caregiverApplicationStatus:
      user.role === "caregiver" ? caregiverProfileOf(db, user._id)?.applicationStatus || "draft" : null,
  };
}

/** `toPublicUser(user)` with its defaults, as the admin lists call it. */
export function toBarePublicUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isVerified: user.isVerified,
    hasLinkedElderlyProfiles: false,
    caregiverApplicationStatus: null,
  };
}

/**
 * The name the API sends for a person receiving care: always the full name (owner ruling,
 * 2026-12-02 — a family nickname such as "Abba" is never used as a name). `preferredName`
 * stays in the record and is returned only inside the full profile.
 */
export function elderDisplayName(profile, fallback = "") {
  if (!profile) return fallback;
  return profile.personalInformation?.fullName || fallback;
}

export function findElderlyProfile(db, profileId) {
  return db.elderlyProfiles.find((profile) => profile._id === profileId) || null;
}

/** Mirrors `getAuthorizedElderlyProfile`: an active link with a permitted role on an active profile. */
export function requireFamilyProfile(db, user, profileId, permissions = ["owner", "editor", "viewer"]) {
  const notFound = new HttpError(404, "Elderly profile not found.");
  if (!isObjectId(profileId)) throw notFound;
  const link = db.elderlyFamilyLinks.find(
    (entry) =>
      entry.elderlyProfileId === profileId &&
      entry.familyUserId === user._id &&
      entry.status === "active" &&
      permissions.includes(entry.permission),
  );
  if (!link) throw notFound;
  const profile = db.elderlyProfiles.find((entry) => entry._id === profileId && entry.status === "active");
  if (!profile) throw notFound;
  return { profile, link };
}

export function familyRecipientIds(db, profileId) {
  return db.elderlyFamilyLinks
    .filter((link) => link.elderlyProfileId === profileId && link.status === "active")
    .map((link) => link.familyUserId);
}

// ───────────────────────── Subscription access ─────────────────────────

export function getOrCreateSubscription(db, userId) {
  let subscription = db.subscriptions.find((entry) => entry.family === userId);
  if (!subscription) {
    subscription = {
      _id: createId(),
      family: userId,
      currentPlan: null,
      accessLevel: "core",
      status: "none",
      trialUsed: false,
      trialStartedAt: null,
      trialEndsAt: null,
      currentPeriodStartedAt: null,
      currentPeriodEndsAt: null,
      cancelledAt: null,
      cancellationReason: "",
      planSnapshot: null,
      lastExpiryCheckAt: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    db.subscriptions.push(subscription);
  }
  return subscription;
}

/** Mirrors `entitlementService.determineSubscriptionAccess`. */
export function determineAccess(subscription) {
  if (!subscription) {
    return { accessLevel: "core", status: "none", isPremium: false, entitlements: [], expiresAt: null };
  }
  const eligible = ["trialing", "active"].includes(subscription.status);
  const expiresAt = subscription.currentPeriodEndsAt || null;
  const validExpiry = Boolean(expiresAt) && new Date(expiresAt).getTime() > Date.now();
  const isPremium = subscription.accessLevel === "premium" && eligible && validExpiry;

  if (!isPremium) {
    return {
      accessLevel: "core",
      status: eligible && !validExpiry ? "expired" : subscription.status || "none",
      isPremium: false,
      entitlements: [],
      expiresAt,
    };
  }
  const entitlements =
    subscription.status === "active" && Array.isArray(subscription.planSnapshot?.features)
      ? [...subscription.planSnapshot.features]
      : [...PREMIUM_ENTITLEMENTS];
  return { accessLevel: "premium", status: subscription.status, isPremium: true, entitlements, expiresAt };
}

/** Returns the family's subscription after applying lazy expiry, like the real service. */
export function getSubscriptionAccess(db, userId) {
  const subscription = getOrCreateSubscription(db, userId);
  const access = determineAccess(subscription);
  if (["trialing", "active"].includes(subscription.status) && access.status === "expired") {
    subscription.status = "expired";
    subscription.accessLevel = "core";
    subscription.lastExpiryCheckAt = nowIso();
  }
  return { subscription, access: determineAccess(subscription) };
}

export function requireEntitlement(db, user, entitlement) {
  const { access } = getSubscriptionAccess(db, user._id);
  if (!access.entitlements.includes(entitlement)) {
    throw new HttpError(403, "This needs the Family plan (the free trial or a paid month or year).", {
      code: "PREMIUM_REQUIRED",
      entitlement,
    });
  }
  return access;
}

// ───────────────────────────── Notifications ─────────────────────────────

export function createNotification(db, input) {
  if (!input.recipientUserId) return null;
  const eventKey = input.eventKey || "preview:" + createId();
  const existing = db.notifications.find(
    (entry) => entry.recipient === input.recipientUserId && entry.deduplicationKey === eventKey + ":" + input.recipientUserId,
  );
  if (existing) return existing;
  const timestamp = nowIso();
  const notification = {
    _id: createId(),
    recipient: input.recipientUserId,
    recipientUserId: input.recipientUserId,
    actorUserId: input.actorUserId || null,
    type: input.type,
    title: input.title,
    message: input.message,
    actionUrl: input.actionPath || input.actionUrl || "/subscription",
    isRead: false,
    readAt: null,
    dismissedUntil: null,
    deduplicationKey: eventKey + ":" + input.recipientUserId,
    metadata: input.metadata || {},
    priority: input.priority || "normal",
    actionPath: input.actionPath || "",
    relatedEntityType: input.relatedEntityType || "",
    relatedEntityId: input.relatedEntityId || null,
    eventKey,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  db.notifications.push(notification);
  return notification;
}

export function createNotificationsForUsers(db, input) {
  for (const recipientUserId of input.recipientUserIds || []) {
    createNotification(db, { ...input, recipientUserId });
  }
}

// ───────────────────────────── Care assignments ─────────────────────────────

const REPORTABLE_ASSIGNMENT_STATUSES = ["scheduled", "active", "completed"];

/** Mirrors `syncCareAssignmentFromBooking`: one assignment per booking, upserted. */
export function syncAssignmentFromBooking(db, booking) {
  if (!booking.elderlyProfileId) return null;
  let status = "cancelled";
  if (booking.status === "completed") status = "completed";
  else if (booking.status === "accepted" || booking.status === "confirmed") status = "scheduled";

  let assignment = db.careAssignments.find((entry) => entry.sourceBookingId === booking._id);
  if (!assignment) {
    if (booking.status === "pending") return null;
    assignment = { _id: createId(), sourceBookingId: booking._id, createdAt: nowIso() };
    db.careAssignments.push(assignment);
  }
  Object.assign(assignment, {
    elderlyProfileId: booking.elderlyProfileId,
    caregiverUserId: booking.caregiverId,
    assignmentType: booking.bookingType,
    startsAt: booking.startDate,
    endsAt: booking.endDate || null,
    status,
    updatedAt: nowIso(),
  });
  return assignment;
}

/** Mirrors `listReportableCareAssignments`, newest start first, active profiles only. */
export function listReportableAssignments(db, caregiverUserId) {
  return db.careAssignments
    .filter((entry) => entry.caregiverUserId === caregiverUserId && REPORTABLE_ASSIGNMENT_STATUSES.includes(entry.status))
    .sort((left, right) => new Date(right.startsAt) - new Date(left.startsAt))
    .map((assignment) => ({ assignment, profile: findElderlyProfile(db, assignment.elderlyProfileId) }))
    .filter((entry) => entry.profile?.status === "active");
}

export function requireReportableAssignment(db, { assignmentId, caregiverUserId, elderlyProfileId }) {
  const notFound = new HttpError(404, "Care assignment not found.");
  if (!isObjectId(assignmentId) || !isObjectId(elderlyProfileId)) throw notFound;
  const assignment = db.careAssignments.find(
    (entry) =>
      entry._id === assignmentId &&
      entry.elderlyProfileId === elderlyProfileId &&
      entry.caregiverUserId === caregiverUserId &&
      REPORTABLE_ASSIGNMENT_STATUSES.includes(entry.status),
  );
  if (!assignment) throw notFound;
  const profile = findElderlyProfile(db, elderlyProfileId);
  if (profile?.status !== "active") throw notFound;
  return assignment;
}

// ───────────────────────────── Uploaded files ─────────────────────────────

/**
 * Preview stand-in for Cloudinary. Nothing is uploaded anywhere: a file chosen during
 * this page session is served back from an in-memory blob URL, and seeded or reloaded
 * documents fall back to a generated placeholder image.
 */
const fileUrls = new Map();

function placeholderUrl(label) {
  const safeLabel = String(label || "document").replace(/[<>&"']/g, "");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="860" viewBox="0 0 640 860">' +
    '<rect width="640" height="860" fill="#f4f1ea"/>' +
    '<rect x="40" y="40" width="560" height="780" rx="12" fill="#ffffff" stroke="#c9c2b4" stroke-width="2" stroke-dasharray="10 8"/>' +
    '<text x="320" y="380" text-anchor="middle" font-family="system-ui, sans-serif" font-size="30" font-weight="700" fill="#3b3a36">Preview placeholder</text>' +
    '<text x="320" y="430" text-anchor="middle" font-family="system-ui, sans-serif" font-size="20" fill="#6b675e">' + safeLabel + "</text>" +
    '<text x="320" y="480" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" fill="#8b867b">Sample data only — no file was uploaded or stored.</text>' +
    "</svg>";
  return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
}

export function storeUploadedFile(file, folder) {
  const publicId = "preview/" + folder + "/" + createId();
  try {
    fileUrls.set(publicId, URL.createObjectURL(file));
  } catch {
    // Fall back to the placeholder when the browser cannot create an object URL.
  }
  const name = file?.name || "upload";
  const extension = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
  return {
    publicId,
    resourceType: String(file?.type || "").startsWith("image/") ? "image" : "raw",
    format: extension,
    originalName: name,
    bytes: Number(file?.size) || 0,
    uploadedAt: nowIso(),
  };
}

export function fileAccessUrl(document) {
  if (!document?.publicId) return null;
  if (!fileUrls.has(document.publicId)) {
    fileUrls.set(document.publicId, placeholderUrl(document.originalName));
  }
  return fileUrls.get(document.publicId);
}

export function assertText(value) {
  return String(value ?? "").trim();
}
