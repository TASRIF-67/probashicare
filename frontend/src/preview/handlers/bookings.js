import { HttpError, buildPagination, byNewest, careNow, created, isObjectId, readLenientPagination, slicePage } from "../http.js";
import { createId, nowIso } from "../store.js";
import { requireApplication } from "./caregivers.js";
import {
  assertText,
  caregiverProfileOf,
  createNotification,
  createNotificationsForUsers,
  elderDisplayName,
  findElderlyProfile,
  findUser,
  isCaregiverBookable,
  requireEntitlement,
  requireFamilyProfile,
  syncAssignmentFromBooking,
} from "./shared.js";

const BOOKING_TYPES = ["one-time", "scheduled", "long-term"];
const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const COMPLAINT_CATEGORIES = ["care-quality", "attendance", "communication", "conduct", "payment", "safety", "other"];
const TIME_SLOT_PATTERN = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;
const MAX_OCCURRENCES = 366;

function parseDateOnly(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ""));
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() === Number(match[2]) - 1 && date.getUTCDate() === Number(match[3])
    ? date
    : null;
}

function parseTimeSlot(value) {
  if (!TIME_SLOT_PATTERN.test(String(value || ""))) return null;
  const [startText, endText] = value.split("-");
  const toMinutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
  const start = toMinutes(startText);
  const end = toMinutes(endText);
  return end > start ? { start, end } : null;
}

function weekdayOf(date) {
  return DAY_NAMES[date.getUTCDay()];
}

function localTodayUtc() {
  // Bangladesh calendar day, like the backend's careStartOfToday().
  return careNow().utcMidnight;
}

function reviewSummary(review) {
  if (!review) return null;
  return {
    id: review._id,
    rating: review.rating,
    feedback: review.feedback || "",
    moderationStatus: review.moderationStatus,
    createdAt: review.createdAt,
  };
}

function complaintSummary(complaint) {
  if (!complaint) return null;
  return {
    id: complaint._id,
    category: complaint.category,
    description: complaint.description,
    status: complaint.status,
    adminResponse: complaint.adminResponse || "",
    createdAt: complaint.createdAt,
    resolvedAt: complaint.resolvedAt || null,
  };
}

/** Mirrors `bookingWorkflowController.formatBooking` with its populated references. */
export function formatBooking(db, booking, review = null, complaint = null) {
  const caregiver = findUser(db, booking.caregiverId);
  const family = findUser(db, booking.familyMemberId);
  const elderly = findElderlyProfile(db, booking.elderlyProfileId);
  return {
    _id: booking._id,
    caregiverId: booking.caregiverId,
    elderlyProfileId: booking.elderlyProfileId,
    caregiver: caregiver ? { id: caregiver._id, name: caregiver.name } : null,
    familyMember: family ? { id: family._id, name: family.name } : null,
    elderlyProfile: elderly ? { id: elderly._id, name: elderDisplayName(elderly) } : null,
    bookingType: booking.bookingType,
    serviceType: booking.serviceType,
    startDate: booking.startDate,
    endDate: booking.endDate,
    slots: booking.slots || [],
    occurrences: booking.occurrences || [],
    status: booking.status,
    statusReason: booking.statusReason || "",
    completedAt: booking.completedAt || null,
    review,
    complaint,
    migrationStatus: booking.migrationStatus || "requires-review",
    createdAt: booking.createdAt,
    updatedAt: booking.updatedAt,
  };
}

function notifyAboutBooking(db, booking, input) {
  createNotification(db, {
    recipientUserId: input.recipientUserId,
    actorUserId: input.actorUserId,
    type: input.type,
    priority: "important",
    title: input.title,
    message: input.message,
    actionPath: input.actionPath,
    relatedEntityType: "booking",
    relatedEntityId: booking._id,
    eventKey: "booking:" + booking._id + ":" + input.type,
  });
}

function validateBookingRequest(db, user, body) {
  const bookingType = assertText(body.bookingType).toLowerCase();
  const serviceType = assertText(body.serviceType);
  const startDate = parseDateOnly(body.startDate);
  const endDate = parseDateOnly(bookingType === "one-time" ? body.startDate : body.endDate);
  const slots = Array.isArray(body.slots)
    ? body.slots.map((slot) => ({
        weekday: assertText(slot?.weekday).toLowerCase(),
        startTime: assertText(slot?.startTime),
        endTime: assertText(slot?.endTime),
      }))
    : [];
  const errors = {};

  if (!BOOKING_TYPES.includes(bookingType)) errors.bookingType = "Choose a valid booking type.";
  if (!serviceType) errors.serviceType = "Select the care service you need.";
  if (!startDate) errors.startDate = "Choose a real date in YYYY-MM-DD format.";
  if (!endDate) errors.endDate = "Choose a real end date in YYYY-MM-DD format.";
  if (!isObjectId(body.elderlyProfileId)) errors.elderlyProfileId = "Choose who will receive care.";
  if (!isObjectId(body.caregiverId)) errors.caregiverId = "Choose a caregiver.";
  if (!slots.length) errors.slots = "Select at least one available slot.";
  if (slots.some((slot) => !DAY_NAMES.includes(slot.weekday) || !parseTimeSlot(slot.startTime + "-" + slot.endTime))) {
    errors.slots = "Choose valid daytime slots with an end after the start.";
  }
  if (new Set(slots.map((slot) => slot.weekday)).size !== slots.length) errors.slots = "Choose only one slot per weekday.";

  if (startDate && endDate) {
    const spanDays = Math.floor((endDate - startDate) / 86400000) + 1;
    if (startDate < localTodayUtc()) errors.startDate = "Bookings cannot start in the past.";
    if (endDate < startDate) errors.endDate = "End date cannot be before the start date.";
    if (bookingType === "scheduled" && (spanDays < 2 || spanDays > 84)) errors.endDate = "Scheduled care must span 2 to 84 days.";
    if (bookingType === "long-term" && (spanDays < 28 || spanDays > 366)) errors.endDate = "Long-term care must span 28 days to one year.";
  }
  if (Object.keys(errors).length) throw new HttpError(422, "Please correct the booking information.", errors);

  const fail = (details) => new HttpError(422, "Please correct the booking information.", details);

  let elderlyProfile;
  try {
    ({ profile: elderlyProfile } = requireFamilyProfile(db, user, body.elderlyProfileId, ["owner", "editor"]));
  } catch {
    throw new HttpError(404, "The selected elderly profile is unavailable.");
  }

  const caregiverUser = findUser(db, body.caregiverId);
  if (!caregiverUser || caregiverUser.role !== "caregiver" || !caregiverUser.isVerified) {
    throw fail({ caregiverId: "Choose a verified caregiver." });
  }
  const caregiverProfile = caregiverProfileOf(db, caregiverUser._id);
  if (!caregiverProfile || !isCaregiverBookable(caregiverProfile)) {
    throw fail({ caregiverId: "This caregiver is unavailable." });
  }
  if (!caregiverProfile.supportedServiceTypes.includes(serviceType)) {
    throw fail({ serviceType: "This caregiver does not offer that service." });
  }
  const availability = new Set(caregiverProfile.availability.map((slot) => slot.day + "|" + slot.startTime + "|" + slot.endTime));
  if (slots.some((slot) => !availability.has(slot.weekday + "|" + slot.startTime + "|" + slot.endTime))) {
    throw fail({ slots: "Select slots from the caregiver's current availability." });
  }
  if (bookingType === "one-time" && (slots.length !== 1 || slots[0].weekday !== weekdayOf(startDate))) {
    throw fail({ slots: "The slot must match the selected date." });
  }

  const slotsByDay = new Map(slots.map((slot) => [slot.weekday, slot.startTime + "-" + slot.endTime]));
  let occurrences = [];
  for (let cursor = new Date(startDate); cursor <= endDate; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const timeSlot = slotsByDay.get(weekdayOf(cursor));
    if (timeSlot) occurrences.push({ date: new Date(cursor).toISOString(), timeSlot });
  }
  if (bookingType === "one-time") occurrences = occurrences.slice(0, 1);
  const occurringWeekdays = new Set(occurrences.map((occurrence) => weekdayOf(new Date(occurrence.date))));
  if (!occurrences.length || occurrences.length > MAX_OCCURRENCES || slots.some((slot) => !occurringWeekdays.has(slot.weekday))) {
    throw fail({ slots: "Every selected weekday must occur inside the date range." });
  }

  return { caregiverId: caregiverUser._id, elderlyProfileId: elderlyProfile._id, bookingType, serviceType, startDate, endDate, slots, occurrences };
}

function overlaps(left, right) {
  const first = parseTimeSlot(left);
  const second = parseTimeSlot(right);
  return Boolean(first && second && first.start < second.end && second.start < first.end);
}

function createBooking({ db, user, body }) {
  requireEntitlement(db, user, "caregiver_booking");
  const input = validateBookingRequest(db, user, body);
  if (input.bookingType === "scheduled") requireEntitlement(db, user, "scheduled_booking");
  if (input.bookingType === "long-term") requireEntitlement(db, user, "long_term_booking");

  const active = db.bookings.filter((booking) => ["pending", "accepted", "confirmed"].includes(booking.status));
  const selectedDates = new Set(input.occurrences.map((occurrence) => occurrence.date));
  const familyClash = active.some(
    (booking) => booking.familyMemberId === user._id && booking.occurrences.some((occurrence) => selectedDates.has(occurrence.date)),
  );
  if (familyClash) {
    throw new HttpError(409, "You already have booked care on one or more selected dates. Choose another schedule.");
  }
  const caregiverClash = active.some(
    (booking) =>
      booking.caregiverId === input.caregiverId &&
      booking.occurrences.some((existing) =>
        input.occurrences.some((requested) => requested.date === existing.date && overlaps(requested.timeSlot, existing.timeSlot)),
      ),
  );
  if (caregiverClash) {
    throw new HttpError(409, "You or this caregiver already have a booking on one or more selected dates. Choose another schedule.");
  }

  const timestamp = nowIso();
  const booking = {
    _id: createId(),
    familyMemberId: user._id,
    caregiverId: input.caregiverId,
    elderlyProfileId: input.elderlyProfileId,
    bookingType: input.bookingType,
    serviceType: input.serviceType,
    startDate: input.startDate.toISOString(),
    endDate: input.endDate.toISOString(),
    timeSlot: input.occurrences[0].timeSlot,
    slots: input.slots,
    occurrences: input.occurrences,
    status: "pending",
    statusReason: "",
    reviewedAt: null,
    cancelledAt: null,
    completedAt: null,
    schemaVersion: 2,
    migrationStatus: "current",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  db.bookings.push(booking);
  notifyAboutBooking(db, booking, {
    recipientUserId: booking.caregiverId,
    actorUserId: user._id,
    type: "booking-requested",
    title: "New booking request",
    message: "A family requested a new care schedule.",
    actionPath: "/caregiver/bookings",
  });
  return created({ message: "Booking request created successfully.", booking: formatBooking(db, booking) });
}

function listMyBookings({ db, user }) {
  const bookings = db.bookings
    .filter((booking) => booking.familyMemberId === user._id)
    .sort(byNewest())
    .map((booking) =>
      formatBooking(
        db,
        booking,
        reviewSummary(db.caregiverReviews.find((review) => review.bookingId === booking._id && review.familyMemberId === user._id)),
        complaintSummary(db.caregiverComplaints.find((complaint) => complaint.bookingId === booking._id && complaint.familyMemberId === user._id)),
      ),
    );
  return { count: bookings.length, bookings };
}

function cancelMyBooking({ db, user, params, body }) {
  if (!isObjectId(params.bookingId)) throw new HttpError(404, "Booking not found.");
  const today = localTodayUtc();
  const booking = db.bookings.find(
    (entry) =>
      entry._id === params.bookingId &&
      entry.familyMemberId === user._id &&
      ["pending", "accepted", "confirmed"].includes(entry.status) &&
      entry.occurrences.some((occurrence) => new Date(occurrence.date) >= today),
  );
  if (!booking) throw new HttpError(409, "This booking cannot be cancelled.");
  booking.status = "cancelled";
  booking.statusReason = String(body?.reason || "Cancelled by family").slice(0, 500);
  booking.cancelledAt = nowIso();
  booking.updatedAt = nowIso();
  syncAssignmentFromBooking(db, booking);
  notifyAboutBooking(db, booking, {
    recipientUserId: booking.caregiverId,
    actorUserId: user._id,
    type: "booking-cancelled",
    title: "Booking cancelled",
    message: "A family cancelled a care booking.",
    actionPath: "/caregiver/bookings",
  });
  return { message: "Booking cancelled.", booking: formatBooking(db, booking) };
}

function listCaregiverBookings({ db, user }) {
  requireApplication(db, user, ["approved"]);
  const bookings = db.bookings
    .filter((booking) => booking.caregiverId === user._id)
    .sort(byNewest())
    .map((booking) => withCaregiverPlace(db, booking, formatBooking(db, booking)));
  return { count: bookings.length, bookings };
}

/**
 * Mirrors `backend/utils/bookingLocation.js` for the caregiver's own list: every booking's
 * person gains `district` ("" when unknown) and `address`, which is the home address only
 * while the booking is accepted (or the legacy confirmed) and `null` otherwise (pending,
 * declined, cancelled, completed). Family responses are unchanged.
 */
function withCaregiverPlace(db, booking, formatted) {
  const elderly = findElderlyProfile(db, booking.elderlyProfileId);
  if (!elderly || !formatted.elderlyProfile) return formatted;
  const information = elderly.personalInformation || {};
  const address = ["accepted", "confirmed"].includes(booking.status) ? information.address || null : null;
  return { ...formatted, elderlyProfile: { ...formatted.elderlyProfile, district: information.district || "", address } };
}

function updateCaregiverBookingStatus({ db, user, params, body }) {
  requireApplication(db, user, ["approved"]);
  if (!isObjectId(params.bookingId)) throw new HttpError(404, "Booking not found.");
  const status = String(body?.status || "");
  const reason = assertText(body?.reason).slice(0, 500);
  if (!["accepted", "declined", "completed"].includes(status)) throw new HttpError(422, "Choose accepted, declined, or completed.");
  if (status === "declined" && !reason) throw new HttpError(422, "Give the family a reason for declining.");

  const booking = db.bookings.find((entry) => entry._id === params.bookingId && entry.caregiverId === user._id);
  if (!booking) throw new HttpError(404, "Booking not found.");
  const allowedFrom = status === "completed" ? ["accepted", "confirmed"] : ["pending"];
  if (!allowedFrom.includes(booking.status)) {
    throw new HttpError(409, "A " + booking.status + " booking cannot be marked " + status + ".");
  }

  if (status === "completed") {
    const finalOccurrence = booking.occurrences?.at(-1);
    if (!finalOccurrence) throw new HttpError(409, "This legacy booking must be migrated before completion.");
    // Bangladesh time, like the backend's hasOccurrenceEnded().
    const { dateKey: localToday, minutes: currentMinutes } = careNow();
    const finalDay = finalOccurrence.date.slice(0, 10);
    const endMinutes = parseTimeSlot(finalOccurrence.timeSlot).end;
    if (finalDay > localToday || (finalDay === localToday && currentMinutes < endMinutes)) {
      throw new HttpError(409, "A booking can be completed only after its final visit ends.");
    }
  }

  booking.status = status;
  booking.statusReason = reason;
  if (status === "completed") booking.completedAt = nowIso();
  else booking.reviewedAt = nowIso();
  booking.updatedAt = nowIso();
  syncAssignmentFromBooking(db, booking);

  const notices = {
    accepted: ["booking-accepted", "Booking accepted", "A caregiver accepted your booking request.", "/bookings"],
    declined: ["booking-declined", "Booking declined", "A caregiver declined your booking request.", "/bookings"],
    completed: ["booking-completed", "Care visit completed", "A caregiver marked your booking as completed.", "/bookings?review=" + booking._id],
  };
  const [type, title, message, actionPath] = notices[status];
  notifyAboutBooking(db, booking, { recipientUserId: booking.familyMemberId, actorUserId: user._id, type, title, message, actionPath });

  return { message: "Booking " + status + ".", booking: formatBooking(db, booking) };
}

// ───────────────────────── Arrived / left ─────────────────────────

const careClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", hour12: true });

/** Mirrors backend recordVisitPresence(): today's visit only, arrival before leaving, once each. */
function recordVisitPresence({ db, user, params, body }) {
  requireApplication(db, user, ["approved"]);
  if (!isObjectId(params.bookingId)) throw new HttpError(404, "Booking not found.");
  const event = String(body?.event || "");
  const date = String(body?.date || "");
  const timeSlot = String(body?.timeSlot || "");
  if (!["arrived", "left"].includes(event)) throw new HttpError(422, "Choose arrived or left.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(422, "Give the visit date as YYYY-MM-DD.");
  if (!TIME_SLOT_PATTERN.test(timeSlot)) throw new HttpError(422, "Give the visit time as HH:mm-HH:mm.");

  const booking = db.bookings.find((entry) => entry._id === params.bookingId && entry.caregiverId === user._id);
  if (!booking) throw new HttpError(404, "Booking not found.");
  if (!["accepted", "confirmed"].includes(booking.status)) throw new HttpError(409, "Arrival can be recorded only for an accepted booking.");
  const visit = (booking.occurrences || []).find((entry) => String(entry.date).slice(0, 10) === date && entry.timeSlot === timeSlot);
  if (!visit) throw new HttpError(404, "This visit is not part of the booking.");
  if (date !== careNow().dateKey) throw new HttpError(409, "Arrival and leaving can be recorded only on the day of the visit.");
  if (event === "arrived" && visit.arrivedAt) throw new HttpError(409, "Your arrival is already recorded.");
  if (event === "left" && !visit.arrivedAt) throw new HttpError(409, "Record your arrival first.");
  if (event === "left" && visit.leftAt) throw new HttpError(409, "Your leaving is already recorded.");

  const now = new Date();
  visit[event === "arrived" ? "arrivedAt" : "leftAt"] = now.toISOString();
  booking.updatedAt = nowIso();

  const caregiverName = user.name || "Your caregiver";
  const elderlyName = elderDisplayName(findElderlyProfile(db, booking.elderlyProfileId), "your parent");
  const clock = careClock.format(now);
  createNotification(db, {
    recipientUserId: booking.familyMemberId,
    actorUserId: user._id,
    type: event === "arrived" ? "visit-arrived" : "visit-left",
    priority: "important",
    title: event === "arrived" ? `${caregiverName} arrived` : `${caregiverName} left`,
    message: event === "arrived"
      ? `${caregiverName} arrived for ${elderlyName}'s visit at ${clock} Bangladesh time.`
      : `${caregiverName} left after ${elderlyName}'s visit at ${clock} Bangladesh time.`,
    actionPath: "/dashboard",
    relatedEntityType: "booking",
    relatedEntityId: booking._id,
    eventKey: `visit:${booking._id}:${date}:${timeSlot}:${event}`,
  });

  return {
    message: event === "arrived" ? "Arrival recorded. The family has been told." : "Leaving recorded. The family has been told.",
    booking: formatBooking(db, booking),
  };
}

// ───────────────────────── Feedback and complaints ─────────────────────────

function requireCompletedBooking(db, user, bookingId, notCompletedMessage) {
  if (!isObjectId(bookingId)) throw new HttpError(404, "Completed booking not found.");
  const booking = db.bookings.find((entry) => entry._id === bookingId && entry.familyMemberId === user._id);
  if (!booking) throw new HttpError(404, "Completed booking not found.");
  if (booking.status !== "completed") throw new HttpError(409, notCompletedMessage);
  return booking;
}

function submitReview({ db, user, params, body }) {
  const rating = Number(body?.rating);
  const feedback = assertText(body?.feedback);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(422, "Choose a rating from 1 to 5 stars.");
  if (feedback.length > 1500) throw new HttpError(422, "Feedback cannot exceed 1500 characters.");
  const booking = requireCompletedBooking(db, user, params.bookingId, "Feedback can be submitted only after the care booking is completed.");
  if (db.caregiverReviews.some((review) => review.bookingId === booking._id)) {
    throw new HttpError(409, "Feedback has already been submitted for this booking.");
  }

  const review = {
    _id: createId(),
    bookingId: booking._id,
    caregiverId: booking.caregiverId,
    familyMemberId: booking.familyMemberId,
    elderlyProfileId: booking.elderlyProfileId || null,
    rating,
    feedback,
    moderationStatus: "published",
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  db.caregiverReviews.push(review);
  createNotification(db, {
    recipientUserId: booking.caregiverId,
    actorUserId: user._id,
    type: "caregiver-review-received",
    priority: "normal",
    title: "New verified feedback",
    message: "A family submitted anonymous feedback for completed care.",
    actionPath: "/caregiver/reviews",
    relatedEntityType: "caregiver-review",
    relatedEntityId: review._id,
    eventKey: "caregiver-review:" + review._id,
  });
  return created({
    message: "Thank you. Your verified feedback was submitted anonymously.",
    review: {
      id: review._id,
      bookingId: review.bookingId,
      caregiverId: review.caregiverId,
      rating: review.rating,
      feedback: review.feedback,
      moderationStatus: review.moderationStatus,
      createdAt: review.createdAt,
    },
  });
}

function toFamilyComplaint(complaint) {
  return {
    id: complaint._id,
    bookingId: complaint.bookingId,
    caregiverId: complaint.caregiverId,
    category: complaint.category,
    description: complaint.description,
    status: complaint.status,
    adminResponse: complaint.adminResponse || "",
    createdAt: complaint.createdAt,
    resolvedAt: complaint.resolvedAt || null,
  };
}

function submitComplaint({ db, user, params, body }) {
  const category = assertText(body?.category);
  const description = assertText(body?.description);
  if (!COMPLAINT_CATEGORIES.includes(category)) throw new HttpError(422, "Choose a valid complaint category.");
  if (description.length < 20 || description.length > 2000) {
    throw new HttpError(422, "Complaint details must contain between 20 and 2000 characters.");
  }
  const booking = requireCompletedBooking(db, user, params.bookingId, "A complaint can be submitted only after the care booking is completed.");
  if (db.caregiverComplaints.some((complaint) => complaint.bookingId === booking._id && complaint.familyMemberId === user._id)) {
    throw new HttpError(409, "A complaint already exists for this booking.");
  }

  const complaint = {
    _id: createId(),
    bookingId: booking._id,
    caregiverId: booking.caregiverId,
    familyMemberId: booking.familyMemberId,
    elderlyProfileId: booking.elderlyProfileId || null,
    category,
    description,
    status: "open",
    adminResponse: "",
    reviewedBy: null,
    resolvedAt: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  db.caregiverComplaints.push(complaint);
  createNotificationsForUsers(db, {
    recipientUserIds: db.users.filter((entry) => entry.role === "admin").map((entry) => entry._id),
    actorUserId: user._id,
    type: "caregiver-complaint-submitted",
    priority: "important",
    title: "New caregiver complaint",
    message: "A family submitted a complaint about completed care.",
    actionPath: "/admin/feedback",
    relatedEntityType: "caregiver-complaint",
    relatedEntityId: complaint._id,
    eventKey: "caregiver-complaint:" + complaint._id,
  });
  return created({ message: "Your complaint was sent privately to the administrator.", complaint: toFamilyComplaint(complaint) });
}

function listMyComplaints({ db, user, query }) {
  const pagination = readLenientPagination(query, 3, 20);
  const complaints = db.caregiverComplaints.filter((complaint) => complaint.familyMemberId === user._id).sort(byNewest());
  return {
    complaints: slicePage(complaints, pagination).map(toFamilyComplaint),
    pagination: buildPagination(pagination.page, pagination.limit, complaints.length),
  };
}

const family = { roles: ["family"] };
const caregiver = { roles: ["caregiver"] };

export const bookingRoutes = [
  ["POST", "/bookings", createBooking, family],
  ["GET", "/bookings", listMyBookings, family],
  ["GET", "/bookings/my-bookings", listMyBookings, family],
  ["GET", "/bookings/complaints/mine", listMyComplaints, family],
  ["POST", "/bookings/:bookingId/review", submitReview, family],
  ["POST", "/bookings/:bookingId/complaint", submitComplaint, family],
  ["PATCH", "/bookings/:bookingId/cancel", cancelMyBooking, family],
  ["GET", "/caregivers/bookings/mine", listCaregiverBookings, caregiver],
  ["PATCH", "/caregivers/bookings/:bookingId/status", updateCaregiverBookingStatus, caregiver],
  ["POST", "/caregivers/bookings/:bookingId/visits/presence", recordVisitPresence, caregiver],
];
