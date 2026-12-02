import { HttpError, buildPagination, byNewest, isObjectId, readLenientPagination, slicePage } from "../http.js";
import { nowIso } from "../store.js";
import { documentResponse } from "./caregivers.js";
import {
  CAREGIVER_JOINING_FEE,
  createNotification,
  elderDisplayName,
  findElderlyProfile,
  findUser,
  joiningFeeView,
  toBarePublicUser,
} from "./shared.js";

const BOOKING_STATUSES = ["pending", "accepted", "declined", "confirmed", "completed", "cancelled"];
const PAYMENT_STATUSES = ["all", "pending", "completed", "failed", "cancelled", "refunded"];
const APPLICATION_STATUSES = ["draft", "submitted", "approved", "rejected", "suspended", "all"];
const COMPLAINT_STATUSES = ["open", "under-review", "resolved"];
const REVIEW_STATUSES = ["published", "hidden"];

// ───────────────────────── Overview and accounts ─────────────────────────

function authMethodOf(user, { detailed = false } = {}) {
  if (!user.googleId) return "email";
  if (detailed && user.hasPassword) return "email-and-google";
  return "google";
}

function getOverview({ db }) {
  const families = db.users.filter((user) => user.role === "family");
  const verifiedFamilies = families.filter((user) => user.isVerified).length;
  const submitted = db.caregiverProfiles.filter((profile) => profile.applicationStatus === "submitted").length;
  const unverifiedFamilies = families.length - verifiedFamilies;
  return {
    metrics: {
      totalFamilies: families.length,
      verifiedFamilies,
      unverifiedFamilies,
      activeElderlyProfiles: db.elderlyProfiles.filter((profile) => profile.status === "active").length,
      archivedElderlyProfiles: db.elderlyProfiles.filter((profile) => profile.status === "archived").length,
      submittedCaregiverApplications: submitted,
      approvedCaregivers: db.caregiverProfiles.filter((profile) => profile.applicationStatus === "approved").length,
    },
    attention: { unverifiedFamilyAccounts: unverifiedFamilies, submittedCaregiverApplications: submitted },
    recentRegistrations: [...families]
      .sort(byNewest())
      .slice(0, 5)
      .map((user) => ({ ...toBarePublicUser(user), createdAt: user.createdAt, authMethod: authMethodOf(user) })),
  };
}

function listUsers({ db, query }) {
  const role = query.role || "family";
  const search = String(query.search || "").trim().toLowerCase();
  if (role !== "family") throw new HttpError(422, "Only family account management is available in this phase.");
  const users = db.users
    .filter((user) => user.role === "family")
    .filter((user) => !search || user.name.toLowerCase().includes(search) || user.email.toLowerCase().includes(search))
    .sort(byNewest())
    .slice(0, 200)
    .map((user) => ({
      ...toBarePublicUser(user),
      linkedElderlyProfileCount: db.elderlyFamilyLinks.filter((link) => link.familyUserId === user._id).length,
      createdAt: user.createdAt,
      authMethod: authMethodOf(user, { detailed: true }),
    }));
  return { users, count: users.length };
}

function deleteFamilyUser({ db, params }) {
  const user = isObjectId(params.userId) ? db.users.find((entry) => entry._id === params.userId && entry.role === "family") : null;
  if (!user) throw new HttpError(404, "Family account not found.");
  if (db.elderlyFamilyLinks.some((link) => link.familyUserId === user._id)) {
    throw new HttpError(409, "This family account has linked elderly profiles and cannot be deleted. Archive or transfer those records first.");
  }
  db.users.splice(db.users.indexOf(user), 1);
  return { message: "Family account deleted.", deletedUserId: user._id };
}

// ───────────────────────── Caregiver applications ─────────────────────────

function toAdminApplication(db, profile) {
  const user = findUser(db, profile.userId);
  return {
    ...profile,
    userId: user?._id || profile.userId,
    user: user ? { id: user._id, name: user.name, email: user.email, isVerified: user.isVerified } : null,
    verificationDocument: documentResponse(profile.verificationDocument),
    joiningFee: joiningFeeView(profile),
  };
}

function findApplication(db, profileId) {
  const profile = isObjectId(profileId) ? db.caregiverProfiles.find((entry) => entry._id === profileId) : null;
  if (!profile || findUser(db, profile.userId)?.role !== "caregiver") throw new HttpError(404, "Caregiver application not found.");
  return profile;
}

function listApplications({ db, query }) {
  const status = query.status || "submitted";
  if (!APPLICATION_STATUSES.includes(status)) throw new HttpError(422, "Choose a valid application status.");
  const applications = db.caregiverProfiles
    .filter((profile) => status === "all" || profile.applicationStatus === status)
    .sort(
      (left, right) =>
        new Date(right.submittedAt || 0) - new Date(left.submittedAt || 0) || new Date(right.updatedAt) - new Date(left.updatedAt),
    )
    .slice(0, 200)
    .map((profile) => toAdminApplication(db, profile));
  return { applications, count: applications.length };
}

function getApplication({ db, params }) {
  return { application: toAdminApplication(db, findApplication(db, params.profileId)) };
}

function approveApplication({ db, user, params }) {
  const profile = findApplication(db, params.profileId);
  if (profile.applicationStatus !== "submitted") throw new HttpError(409, "Only submitted applications can be approved.");
  const owesFee = profile.joiningFee?.status !== "paid";
  Object.assign(profile, { applicationStatus: "approved", rejectionReason: "", reviewedBy: user._id, reviewedAt: nowIso(), updatedAt: nowIso() });
  if (owesFee) {
    profile.joiningFee = { status: "unpaid", amount: CAREGIVER_JOINING_FEE.amount, currency: CAREGIVER_JOINING_FEE.currency, paidAt: null, reference: "" };
  }
  createNotification(db, {
    recipientUserId: profile.userId,
    actorUserId: user._id,
    type: "caregiver-application-approved",
    priority: "important",
    title: "Application approved",
    message: owesFee
      ? `Pay the one-time joining fee of ৳${CAREGIVER_JOINING_FEE.amount} to start receiving booking requests from families.`
      : "Families can now find and book you.",
    actionPath: "/caregiver/dashboard",
    relatedEntityType: "caregiver-profile",
    relatedEntityId: profile._id,
    eventKey: `caregiver-approved:${profile._id}:${profile.reviewedAt}`,
  });
  return {
    message: owesFee
      ? "Caregiver application approved. They can take bookings once the joining fee is paid."
      : "Caregiver application approved.",
    application: toAdminApplication(db, profile),
  };
}

function rejectApplication({ db, user, params, body }) {
  const reason = String(body?.reason || "").trim();
  if (!reason) throw new HttpError(422, "A rejection reason is required.", { reason: "Enter a clear reason." });
  if (reason.length > 1000) throw new HttpError(422, "Rejection reason cannot exceed 1000 characters.");
  const profile = findApplication(db, params.profileId);
  if (profile.applicationStatus !== "submitted") throw new HttpError(409, "Only submitted applications can be rejected.");
  Object.assign(profile, { applicationStatus: "rejected", rejectionReason: reason, reviewedBy: user._id, reviewedAt: nowIso(), updatedAt: nowIso() });
  return { message: "Caregiver application returned for changes.", application: toAdminApplication(db, profile) };
}

// ───────────────────────────── Bookings ─────────────────────────────

function listBookings({ db, query }) {
  const status = String(query.status || "all").trim().toLowerCase();
  const pagination = readLenientPagination(query, 3, 20);
  if (status !== "all" && !BOOKING_STATUSES.includes(status)) throw new HttpError(422, "Choose a valid booking status or all.");

  const summary = { all: 0, pending: 0, accepted: 0, confirmed: 0, completed: 0, cancelled: 0, declined: 0 };
  for (const booking of db.bookings) {
    if (summary[booking.status] !== undefined) {
      summary[booking.status] += 1;
      summary.all += 1;
    }
  }

  const filtered = db.bookings.filter((booking) => status === "all" || booking.status === status).sort(byNewest());
  const bookings = slicePage(filtered, pagination).map((booking) => {
    const family = findUser(db, booking.familyMemberId);
    const caregiver = findUser(db, booking.caregiverId);
    const elderly = findElderlyProfile(db, booking.elderlyProfileId);
    return {
      id: booking._id,
      family: family ? { id: family._id, name: family.name } : null,
      caregiver: caregiver ? { id: caregiver._id, name: caregiver.name } : null,
      elderlyProfile: elderly ? { id: elderly._id, name: elderDisplayName(elderly, "Legacy care recipient") } : null,
      bookingType: booking.bookingType,
      serviceType: booking.serviceType,
      startDate: booking.startDate,
      endDate: booking.endDate,
      occurrences: booking.occurrences || [],
      status: booking.status,
      statusReason: booking.statusReason || "",
      createdAt: booking.createdAt,
      updatedAt: booking.updatedAt,
    };
  });
  return { bookings, summary, pagination: buildPagination(pagination.page, pagination.limit, filtered.length) };
}

// ─────────────────────── Subscription analytics ───────────────────────

/** Mirrors `.populate("family", "name email")` on a lean payment document. */
function withFamily(db, payment) {
  const family = findUser(db, payment.family);
  return { ...payment, family: family ? { _id: family._id, name: family.name, email: family.email } : null };
}

function getSubscriptionAnalytics({ db }) {
  const now = Date.now();
  const totals = { all: 0, pending: 0, completed: 0, failed: 0, cancelled: 0, refunded: 0, completedRevenue: 0 };
  const distribution = new Map();

  for (const payment of db.subscriptionPayments) {
    totals.all += 1;
    totals[payment.status] = (totals[payment.status] || 0) + 1;
    if (payment.status !== "completed") continue;
    totals.completedRevenue += payment.amount;
    const code = payment.planSnapshot.code;
    const entry = distribution.get(code) || { _id: code, name: payment.planSnapshot.name, transactions: 0, revenue: 0 };
    entry.transactions += 1;
    entry.revenue += payment.amount;
    distribution.set(code, entry);
  }

  const stillRunning = (subscription) => subscription.currentPeriodEndsAt && new Date(subscription.currentPeriodEndsAt).getTime() > now;
  return {
    totals,
    activePremiumFamilies: db.subscriptions.filter(
      (subscription) => subscription.status === "active" && subscription.accessLevel === "premium" && stillRunning(subscription),
    ).length,
    activeTrials: db.subscriptions.filter((subscription) => subscription.status === "trialing" && stillRunning(subscription)).length,
    planDistribution: [...distribution.values()].sort((left, right) => right.revenue - left.revenue),
    recentPayments: [...db.subscriptionPayments].sort(byNewest()).slice(0, 5).map((payment) => withFamily(db, payment)),
    currency: "BDT",
    simulated: true,
  };
}

function listSubscriptionPayments({ db, query }) {
  const status = query.status || "all";
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 20);
  const search = String(query.search || "").trim().toLowerCase();
  if (!PAYMENT_STATUSES.includes(status)) throw new HttpError(422, "Payment status filter is invalid.");
  if (!Number.isInteger(page) || page < 1) throw new HttpError(422, "Page must be a positive integer.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new HttpError(422, "Limit must be between 1 and 100.");

  const filtered = db.subscriptionPayments
    .filter((payment) => status === "all" || payment.status === status)
    .filter((payment) => !search || payment.transactionReference.toLowerCase().includes(search))
    .sort(byNewest());
  return {
    payments: filtered.slice((page - 1) * limit, page * limit).map((payment) => withFamily(db, payment)),
    pagination: buildPagination(page, limit, filtered.length),
    simulated: true,
  };
}

// ─────────────────────── Reviews and complaints ───────────────────────

function feedbackParties(db, record) {
  const booking = db.bookings.find((entry) => entry._id === record.bookingId);
  const family = findUser(db, record.familyMemberId);
  const caregiver = findUser(db, record.caregiverId);
  const elderly = record.elderlyProfileId ? findElderlyProfile(db, record.elderlyProfileId) : null;
  return {
    id: record._id,
    bookingId: record.bookingId,
    bookingService: booking?.serviceType || "",
    family: family ? { id: family._id, name: family.name, email: family.email } : null,
    caregiver: caregiver ? { id: caregiver._id, name: caregiver.name } : null,
    elderlyProfile: elderly ? { id: elderly._id, name: elderDisplayName(elderly, "Care recipient") } : null,
  };
}

function toAdminReview(db, review) {
  return {
    ...feedbackParties(db, review),
    rating: review.rating,
    feedback: review.feedback || "",
    moderationStatus: review.moderationStatus,
    createdAt: review.createdAt,
  };
}

function toAdminComplaint(db, complaint) {
  return {
    ...feedbackParties(db, complaint),
    category: complaint.category,
    description: complaint.description,
    status: complaint.status,
    adminResponse: complaint.adminResponse || "",
    createdAt: complaint.createdAt,
    resolvedAt: complaint.resolvedAt || null,
  };
}

function listReviews({ db, query }) {
  const status = String(query.status || "all").trim();
  if (status !== "all" && !REVIEW_STATUSES.includes(status)) throw new HttpError(422, "Choose published, hidden, or all reviews.");
  const pagination = readLenientPagination(query, 3, 20);
  const filtered = db.caregiverReviews.filter((review) => status === "all" || review.moderationStatus === status).sort(byNewest());
  const published = db.caregiverReviews.filter((review) => review.moderationStatus === "published").length;
  const hidden = db.caregiverReviews.length - published;
  return {
    reviews: slicePage(filtered, pagination).map((review) => toAdminReview(db, review)),
    summary: { all: published + hidden, published, hidden },
    pagination: buildPagination(pagination.page, pagination.limit, filtered.length),
  };
}

function moderateReview({ db, params, body }) {
  const status = String(body?.status || "").trim();
  if (!REVIEW_STATUSES.includes(status)) throw new HttpError(422, "Choose published or hidden.");
  const review = isObjectId(params.reviewId) ? db.caregiverReviews.find((entry) => entry._id === params.reviewId) : null;
  if (!review) throw new HttpError(404, "Caregiver review not found.");
  review.moderationStatus = status;
  review.updatedAt = nowIso();
  return { message: "Review visibility updated.", review: toAdminReview(db, review) };
}

function listComplaints({ db, query }) {
  const status = String(query.status || "all").trim();
  if (status !== "all" && !COMPLAINT_STATUSES.includes(status)) {
    throw new HttpError(422, "Choose open, under-review, resolved, or all complaints.");
  }
  const pagination = readLenientPagination(query, 3, 20);
  const filtered = db.caregiverComplaints.filter((complaint) => status === "all" || complaint.status === status).sort(byNewest());
  const count = (value) => db.caregiverComplaints.filter((complaint) => complaint.status === value).length;
  const open = count("open");
  const underReview = count("under-review");
  const resolved = count("resolved");
  return {
    complaints: slicePage(filtered, pagination).map((complaint) => toAdminComplaint(db, complaint)),
    summary: { all: open + underReview + resolved, open, underReview, resolved },
    pagination: buildPagination(pagination.page, pagination.limit, filtered.length),
  };
}

function updateComplaint({ db, user, params, body }) {
  const status = String(body?.status || "").trim();
  const adminResponse = String(body?.adminResponse || "").trim();
  if (!COMPLAINT_STATUSES.includes(status)) throw new HttpError(422, "Choose open, under-review, or resolved.");
  if (adminResponse.length > 2000) throw new HttpError(422, "Administrator response cannot exceed 2000 characters.");
  if (status === "resolved" && adminResponse.length < 10) {
    throw new HttpError(422, "Add a clear resolution of at least 10 characters before resolving.");
  }
  const complaint = isObjectId(params.complaintId) ? db.caregiverComplaints.find((entry) => entry._id === params.complaintId) : null;
  if (!complaint) throw new HttpError(404, "Caregiver complaint not found.");

  Object.assign(complaint, {
    status,
    adminResponse,
    reviewedBy: user._id,
    resolvedAt: status === "resolved" ? nowIso() : null,
    updatedAt: nowIso(),
  });
  createNotification(db, {
    recipientUserId: complaint.familyMemberId,
    actorUserId: user._id,
    type: "caregiver-complaint-updated",
    priority: "important",
    title: "Complaint status updated",
    message: "Your caregiver complaint is now " + status.replace("-", " ") + ".",
    actionPath: "/bookings",
    relatedEntityType: "caregiver-complaint",
    relatedEntityId: complaint._id,
    eventKey: "caregiver-complaint:" + complaint._id + ":" + status,
  });
  return { message: "Complaint status updated.", complaint: toAdminComplaint(db, complaint) };
}

const admin = { roles: ["admin"] };

export const adminRoutes = [
  ["GET", "/admin/overview", getOverview, admin],
  ["GET", "/admin/bookings", listBookings, admin],
  ["GET", "/admin/caregiver-reviews", listReviews, admin],
  ["PATCH", "/admin/caregiver-reviews/:reviewId/moderation", moderateReview, admin],
  ["GET", "/admin/caregiver-complaints", listComplaints, admin],
  ["PATCH", "/admin/caregiver-complaints/:complaintId", updateComplaint, admin],
  ["GET", "/admin/users", listUsers, admin],
  ["GET", "/admin/subscriptions/analytics", getSubscriptionAnalytics, admin],
  ["GET", "/admin/subscriptions/payments", listSubscriptionPayments, admin],
  ["DELETE", "/admin/users/:userId", deleteFamilyUser, admin],
  ["GET", "/admin/caregiver-applications", listApplications, admin],
  ["GET", "/admin/caregiver-applications/:profileId", getApplication, admin],
  ["PATCH", "/admin/caregiver-applications/:profileId/approve", approveApplication, admin],
  ["PATCH", "/admin/caregiver-applications/:profileId/reject", rejectApplication, admin],
];
