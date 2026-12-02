/*
 * The one status table for the whole app: every stored status string, in every
 * domain, mapped to a tone, a label and an icon. <StatusTag status domain />
 * reads it; nothing else should invent badge colours or wording.
 *
 * Values are the real enums from the backend models (checked against
 * backend/models/*.js and backend/utils/subscriptionConstants.js).
 *
 * Tones — each is a soft tinted pill (<StatusTag>, .tag--*):
 *   success    green tint: done, confirmed, accepted, taken, delivered
 *   info       blue tint: under way or scheduled; no action needed
 *   attention  amber tint: waiting, needs a decision
 *   urgent     red tint: failed, suspended, severe, missed
 *   neutral    grey tint: nothing to do; also cancelled / declined / archived
 *              (not red)
 * ("done" is accepted as an alias of "success" by getStatus callers and
 * <StatusTag>.)
 *
 * The `icon` field is a hint for callers that want a glyph; <StatusTag> shows
 * one only for "urgent" unless asked. A status never relies on colour alone:
 * the word is always there.
 */

/** @typedef {"neutral"|"info"|"attention"|"urgent"|"success"} StatusTone */
/** @typedef {"dot"|"check"|"clock"|"alert"|"x"|"info"} StatusIcon */
/** @typedef {{tone: StatusTone, label: string, icon: StatusIcon}} StatusEntry */

export const STATUS_TONES = ["neutral", "info", "attention", "urgent", "success"];

/** @type {Record<string, Record<string, StatusEntry>>} */
export const STATUS_MAP = {
  // Booking.status — pending → accepted | declined; accepted/confirmed → completed; cancelled by family
  booking: {
    pending: { tone: "attention", label: "Awaiting reply", icon: "clock" },
    accepted: { tone: "success", label: "Accepted", icon: "check" },
    // Nothing sets "confirmed" any more; older bookings in that state read as accepted.
    confirmed: { tone: "success", label: "Accepted", icon: "check" },
    completed: { tone: "success", label: "Completed", icon: "check" },
    declined: { tone: "neutral", label: "Declined", icon: "x" },
    cancelled: { tone: "neutral", label: "Cancelled", icon: "x" },
  },

  // GroceryRequest.status (Essentials)
  grocery: {
    submitted: { tone: "attention", label: "Needs approval", icon: "clock" },
    approved: { tone: "info", label: "Approved", icon: "dot" },
    purchasing: { tone: "info", label: "Being bought", icon: "dot" },
    purchased: { tone: "info", label: "Bought", icon: "dot" },
    ordered: { tone: "info", label: "Ordered", icon: "dot" },
    "out-for-delivery": { tone: "info", label: "Out for delivery", icon: "dot" },
    delivered: { tone: "success", label: "Delivered", icon: "check" },
    rejected: { tone: "neutral", label: "Declined", icon: "x" },
    cancelled: { tone: "neutral", label: "Cancelled", icon: "x" },
  },

  // DoctorAppointment.status — "rejected" means the caregiver declined the escort
  doctor: {
    scheduled: { tone: "info", label: "Scheduled", icon: "dot" },
    completed: { tone: "success", label: "Completed", icon: "check" },
    cancelled: { tone: "neutral", label: "Cancelled", icon: "x" },
    rejected: { tone: "neutral", label: "Caregiver declined", icon: "x" },
  },

  // CaregiverProfile.applicationStatus
  application: {
    draft: { tone: "neutral", label: "Draft", icon: "dot" },
    submitted: { tone: "attention", label: "Awaiting review", icon: "clock" },
    approved: { tone: "success", label: "Approved", icon: "check" },
    rejected: { tone: "neutral", label: "Not approved", icon: "x" },
    suspended: { tone: "urgent", label: "Suspended", icon: "alert" },
  },

  // FamilySubscription.status
  subscription: {
    none: { tone: "neutral", label: "No plan", icon: "dot" },
    trialing: { tone: "info", label: "Free trial", icon: "dot" },
    active: { tone: "success", label: "Active", icon: "check" },
    expired: { tone: "attention", label: "Expired", icon: "alert" },
    cancelled: { tone: "neutral", label: "Cancelled", icon: "x" },
  },

  // SubscriptionPayment.status
  payment: {
    pending: { tone: "attention", label: "Pending", icon: "clock" },
    completed: { tone: "success", label: "Paid", icon: "check" },
    failed: { tone: "urgent", label: "Failed", icon: "alert" },
    cancelled: { tone: "neutral", label: "Cancelled", icon: "x" },
    refunded: { tone: "neutral", label: "Refunded", icon: "dot" },
  },

  // CareTask.status
  task: {
    pending: { tone: "neutral", label: "To do", icon: "dot" },
    completed: { tone: "success", label: "Done", icon: "check" },
    skipped: { tone: "attention", label: "Skipped", icon: "alert" },
  },

  // WellnessAlert.status
  alert: {
    active: { tone: "attention", label: "New", icon: "alert" },
    acknowledged: { tone: "neutral", label: "Seen", icon: "dot" },
    resolved: { tone: "success", label: "Resolved", icon: "check" },
  },

  // WellnessAlert.severity (low | medium | high) and allergy severity
  // (mild | moderate | severe | unknown)
  severity: {
    low: { tone: "neutral", label: "Low", icon: "dot" },
    medium: { tone: "attention", label: "Medium", icon: "alert" },
    high: { tone: "urgent", label: "High", icon: "alert" },
    mild: { tone: "neutral", label: "Mild", icon: "dot" },
    moderate: { tone: "attention", label: "Moderate", icon: "alert" },
    severe: { tone: "urgent", label: "Severe", icon: "alert" },
    unknown: { tone: "neutral", label: "Not known", icon: "dot" },
  },

  // CareTask.priority
  priority: {
    low: { tone: "neutral", label: "Low priority", icon: "dot" },
    medium: { tone: "neutral", label: "Medium priority", icon: "dot" },
    high: { tone: "attention", label: "High priority", icon: "alert" },
  },

  // GroceryRequest.urgency
  urgency: {
    normal: { tone: "neutral", label: "Normal", icon: "dot" },
    urgent: { tone: "urgent", label: "Urgent", icon: "alert" },
  },

  // CaregiverComplaint.status
  complaint: {
    open: { tone: "attention", label: "Open", icon: "clock" },
    "under-review": { tone: "info", label: "Under review", icon: "dot" },
    resolved: { tone: "success", label: "Resolved", icon: "check" },
  },

  // CaregiverReview.moderationStatus
  review: {
    published: { tone: "success", label: "Published", icon: "check" },
    hidden: { tone: "neutral", label: "Hidden", icon: "x" },
  },

  // WellnessReport.status
  report: {
    draft: { tone: "attention", label: "Draft", icon: "clock" },
    submitted: { tone: "success", label: "Sent", icon: "check" },
  },

  // WellnessReport meals.*.status
  meal: {
    full: { tone: "success", label: "Full meal", icon: "check" },
    partial: { tone: "attention", label: "Ate part", icon: "alert" },
    missed: { tone: "urgent", label: "Missed", icon: "alert" },
    "not-applicable": { tone: "neutral", label: "Not due", icon: "dot" },
  },

  // WellnessReport medicineIntake.status
  medicine: {
    "all-taken": { tone: "success", label: "All taken", icon: "check" },
    "partially-taken": { tone: "attention", label: "Some taken", icon: "alert" },
    missed: { tone: "urgent", label: "Missed", icon: "alert" },
    "not-scheduled": { tone: "neutral", label: "None due", icon: "dot" },
    unknown: { tone: "neutral", label: "Not known", icon: "dot" },
  },

  // WellnessReport mood
  mood: {
    excellent: { tone: "success", label: "Excellent", icon: "check" },
    good: { tone: "success", label: "Good", icon: "check" },
    okay: { tone: "neutral", label: "Okay", icon: "dot" },
    low: { tone: "attention", label: "Low", icon: "alert" },
    distressed: { tone: "urgent", label: "Distressed", icon: "alert" },
  },

  // ElderlyProfile.status
  profile: {
    active: { tone: "neutral", label: "Active", icon: "dot" },
    archived: { tone: "neutral", label: "Archived", icon: "x" },
  },

  // ElderlyProfile medical history / medication status
  medical: {
    active: { tone: "info", label: "Ongoing", icon: "dot" },
    managed: { tone: "neutral", label: "Managed", icon: "dot" },
    recovered: { tone: "success", label: "Recovered", icon: "check" },
    unknown: { tone: "neutral", label: "Not known", icon: "dot" },
  },

  // CareAssignment.status
  assignment: {
    scheduled: { tone: "info", label: "Scheduled", icon: "dot" },
    active: { tone: "info", label: "Under way", icon: "dot" },
    completed: { tone: "success", label: "Completed", icon: "check" },
    cancelled: { tone: "neutral", label: "Cancelled", icon: "x" },
  },

  // User.isVerified, as "verified" | "unverified"
  account: {
    verified: { tone: "success", label: "Verified", icon: "check" },
    unverified: { tone: "attention", label: "Not verified", icon: "clock" },
  },
};

/**
 * Words that mean the same in every domain; used when no domain is given or a
 * domain does not list the value.
 * @type {Record<string, StatusEntry>}
 */
const COMMON_STATUSES = {
  pending: { tone: "attention", label: "Pending", icon: "clock" },
  completed: { tone: "success", label: "Completed", icon: "check" },
  resolved: { tone: "success", label: "Resolved", icon: "check" },
  cancelled: { tone: "neutral", label: "Cancelled", icon: "x" },
  declined: { tone: "neutral", label: "Declined", icon: "x" },
  rejected: { tone: "neutral", label: "Declined", icon: "x" },
  failed: { tone: "urgent", label: "Failed", icon: "alert" },
  draft: { tone: "neutral", label: "Draft", icon: "dot" },
  archived: { tone: "neutral", label: "Archived", icon: "x" },
};

/**
 * Turns an unknown stored value into words: "out-for-delivery" → "Out for delivery".
 * @param {unknown} value - Stored value.
 * @returns {string} Sentence-case label.
 */
export function humanizeStatus(value) {
  const text = String(value ?? "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "Unknown";
}

/**
 * Looks up how a status is shown. Unknown values fall back to a neutral tag
 * with a humanised label, so a new backend status is never invisible or broken.
 * @param {string} [domain] - booking | grocery | doctor | application | subscription | payment | task | alert | severity | priority | urgency | complaint | review | report | meal | medicine | mood | profile | medical | assignment | account
 * @param {string} status - Stored status value.
 * @returns {StatusEntry} Tone, label and icon.
 */
export function getStatus(domain, status) {
  const key = String(status ?? "").trim().toLowerCase();
  const entry = STATUS_MAP[domain]?.[key] || COMMON_STATUSES[key];

  return entry || { tone: "neutral", label: humanizeStatus(status), icon: "dot" };
}

/**
 * Just the label, for sentences and accessible names.
 * @param {string} [domain] - Status domain.
 * @param {string} status - Stored status value.
 * @returns {string} Label.
 */
export function getStatusLabel(domain, status) {
  return getStatus(domain, status).label;
}
