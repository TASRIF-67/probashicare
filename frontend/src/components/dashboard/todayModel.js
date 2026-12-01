import {
  calendarDateKey,
  careDateKey,
  formatCalendarDate,
  formatCareDate,
  formatCareDateTime,
  slotToInstants,
  toDate,
} from "../../lib/careTime.js";
import { formatViewerDate } from "../../lib/format.js";

/*
 * Pure helpers behind the family Today page: they turn the records the page
 * loads (bookings, reports, essentials requests, doctor visits, alerts, the
 * plan) into what each block shows. Nothing here fetches or renders.
 */

const ASSIGNED_STATUSES = ["accepted", "confirmed"];
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** A pending request is brought up once it has waited this long, or the visit is this close. */
const UNANSWERED_AFTER_HOURS = 24;
const UNANSWERED_WITHIN_DAYS = 2;
/** A finished booking is offered for rating for this long, so the row cannot nag for ever. */
const RATING_WINDOW_DAYS = 60;

const SUGAR_CONTEXTS = {
  fasting: "fasting",
  "before-meal": "before a meal",
  "after-meal": "after a meal",
  random: "random",
};

/**
 * @param {object} booking - Booking from the family bookings list.
 * @returns {string} Identifier of the parent the booking is for.
 * @sideEffects None.
 */
export function profileIdOfBooking(booking) {
  return String(booking?.elderlyProfile?.id || booking?.elderlyProfileId || "");
}

/**
 * Keeps the bookings that belong to one parent.
 * @param {object[]} bookings - Every booking of the family.
 * @param {string} profileId - The parent.
 * @returns {object[]} That parent's bookings.
 * @sideEffects None.
 */
export function bookingsForProfile(bookings, profileId) {
  return (bookings || []).filter((booking) => profileIdOfBooking(booking) === String(profileId));
}

/**
 * Names a Bangladesh calendar day relative to today in Dhaka.
 * @param {string|Date} date - A date-only value (stored at UTC midnight).
 * @param {Date} now - The moment the page was loaded.
 * @param {{inSentence?: boolean}} [options] - `inSentence` gives "today" / "tomorrow" / "yesterday" in lower case.
 * @returns {string} "Today", "Tomorrow", "Yesterday", or "Thu 3 Dec".
 * @sideEffects None.
 */
export function dayLabel(date, now, { inSentence = false } = {}) {
  const key = calendarDateKey(date);
  let relative = "";

  if (key && key === careDateKey(now)) {
    relative = "Today";
  } else if (key && key === careDateKey(new Date(now.getTime() + DAY_MS))) {
    relative = "Tomorrow";
  } else if (key && key === careDateKey(new Date(now.getTime() - DAY_MS))) {
    relative = "Yesterday";
  }

  if (relative) {
    return inSentence ? relative.toLowerCase() : relative;
  }

  return formatCalendarDate(date);
}

/**
 * Writes a service type as words inside a sentence.
 * @param {string} serviceType - Stored value such as "personal-care".
 * @returns {string} "personal care".
 * @sideEffects None.
 */
export function serviceWords(serviceType) {
  return String(serviceType || "").replaceAll("-", " ").replaceAll("_", " ").trim();
}

/**
 * Lists the visits of accepted bookings that have not ended yet, soonest first.
 * A visit under way still counts, so today's visit stays on screen until it ends.
 * @param {object[]} bookings - Bookings (already narrowed to one parent, or not).
 * @param {Date} now - The moment the page was loaded.
 * @returns {{booking: object, occurrence: object, start: Date, end: Date}[]} Upcoming visits.
 * @sideEffects None.
 */
export function listUpcomingVisits(bookings, now) {
  const visits = [];

  for (const booking of bookings || []) {
    if (!ASSIGNED_STATUSES.includes(booking.status)) {
      continue;
    }

    for (const occurrence of booking.occurrences || []) {
      const instants = slotToInstants(occurrence.date, occurrence.timeSlot);

      if (instants && instants.end.getTime() > now.getTime()) {
        visits.push({ booking, occurrence, start: instants.start, end: instants.end });
      }
    }
  }

  return visits.sort((left, right) => left.start - right.start);
}

/**
 * Lists the people caring for one parent: caregivers with an accepted booking
 * (with their next visit) and caregivers who have not answered a request yet.
 * @param {object[]} bookings - The parent's bookings.
 * @param {Date} now - The moment the page was loaded.
 * @returns {{id: string, name: string, service: string, awaitingReply: boolean, next: {start: Date, occurrence: object}|null}[]} Care team.
 * @sideEffects None.
 */
export function buildCareTeam(bookings, now) {
  const upcoming = listUpcomingVisits(bookings, now);
  const team = new Map();

  for (const booking of bookings || []) {
    const isAssigned = ASSIGNED_STATUSES.includes(booking.status);

    if (!isAssigned && booking.status !== "pending") {
      continue;
    }

    const id = String(booking.caregiver?.id || booking.caregiverId || "");

    if (!id) {
      continue;
    }

    const existing = team.get(id);

    if (existing && (!existing.awaitingReply || !isAssigned)) {
      continue;
    }

    team.set(id, {
      id,
      name: booking.caregiver?.name || "Caregiver",
      service: serviceWords(booking.serviceType),
      awaitingReply: !isAssigned,
      next: isAssigned ? upcoming.find((visit) => String(visit.booking.caregiver?.id || visit.booking.caregiverId) === id) || null : null,
    });
  }

  return [...team.values()].sort((left, right) => Number(left.awaitingReply) - Number(right.awaitingReply));
}

/**
 * Formats a number the way the caregiver recorded it (no padding, no rounding beyond one decimal).
 * @param {number} value - Reading.
 * @returns {string} Text.
 * @sideEffects None.
 */
function readingText(value) {
  return String(Math.round(value * 10) / 10);
}

/**
 * Summarises the readings in the recent reports: the latest value of each
 * measure, the day it was taken, and the lowest and highest across those reports.
 * @param {object[]} reports - Submitted reports, newest first.
 * @returns {{key: string, label: string, value: string, unit: string, date: string|Date, range: string, count: number}[]} One entry per measure that has been recorded at least once.
 * @sideEffects None.
 */
export function summariseReadings(reports) {
  const pressure = [];
  const sugar = [];
  const weight = [];

  for (const report of reports || []) {
    const vitals = report.vitals || {};

    if (Number.isFinite(vitals.systolic) && Number.isFinite(vitals.diastolic)) {
      pressure.push({ report, systolic: vitals.systolic, diastolic: vitals.diastolic });
    }

    if (Number.isFinite(vitals.bloodSugar)) {
      sugar.push({ report, value: vitals.bloodSugar, context: vitals.bloodSugarContext });
    }

    if (Number.isFinite(vitals.weightKg)) {
      weight.push({ report, value: vitals.weightKg });
    }
  }

  const span = (values) => `${readingText(Math.min(...values))}–${readingText(Math.max(...values))}`;
  const readings = [];

  if (pressure.length > 0) {
    const latest = pressure[0];

    readings.push({
      key: "bloodPressure",
      label: "Blood pressure",
      value: `${latest.systolic}/${latest.diastolic}`,
      unit: "mmHg",
      date: latest.report.visitDate,
      range: pressure.length > 1
        ? `${span(pressure.map((entry) => entry.systolic))} over ${span(pressure.map((entry) => entry.diastolic))}`
        : "",
      count: pressure.length,
    });
  }

  if (sugar.length > 0) {
    const latest = sugar[0];
    const context = SUGAR_CONTEXTS[latest.context];

    readings.push({
      key: "bloodSugar",
      label: context ? `Blood sugar, ${context}` : "Blood sugar",
      context: context || "",
      value: readingText(latest.value),
      unit: "mg/dL",
      date: latest.report.visitDate,
      range: sugar.length > 1 ? span(sugar.map((entry) => entry.value)) : "",
      count: sugar.length,
    });
  }

  if (weight.length > 0) {
    const latest = weight[0];

    readings.push({
      key: "weight",
      label: "Weight",
      value: readingText(latest.value),
      unit: "kg",
      date: latest.report.visitDate,
      range: weight.length > 1 ? span(weight.map((entry) => entry.value)) : "",
      count: weight.length,
    });
  }

  return readings;
}

/**
 * Names a few items of an essentials request in one line.
 * @param {object[]} items - Requested items.
 * @returns {string} "Rice, lentils and 3 more." or "".
 * @sideEffects None.
 */
function summariseItems(items) {
  const names = (items || []).map((item) => String(item.name || "").trim()).filter(Boolean);

  if (names.length === 0) {
    return "";
  }

  if (names.length <= 2) {
    return `${names.join(" and ")}.`;
  }

  return `${names[0]}, ${names[1]} and ${names.length - 2} more.`;
}

/**
 * @param {object|null} profile - Elderly profile.
 * @returns {string} Preferred name, else full name.
 * @sideEffects None.
 */
function nameOfProfile(profile) {
  const information = profile?.personalInformation || {};
  return information.preferredName || information.fullName || "your parent";
}

/**
 * Builds the "Needs you" list: everything, across all parents, that is waiting
 * for this family member, most urgent first. Each entry names the parent and
 * carries exactly one action.
 *
 * A source passed as `null` has not loaded (or failed); its rows are simply
 * absent and the block reports that source separately.
 *
 * Order: urgent essentials → high-severity wellness alerts → Premium ended →
 * an escort declined for a doctor visit still ahead → a declined booking for a
 * date still ahead → other essentials → other alerts → Premium ending →
 * requests a caregiver has not answered → finished bookings to rate.
 *
 * @param {{
 *   requests: object[]|null,
 *   bookings: object[]|null,
 *   appointments: object[]|null,
 *   alerts: {profile: object, alerts: object[]}[]|null,
 *   plan: {subscription?: object, access?: object, reminder?: object|null}|null,
 *   now: Date,
 * }} sources - Loaded records.
 * @returns {{id: string, rank: number, kind: string, title: string, sub: string, tag: string, action: {kind: "link", to: string, label: string}|{kind: "rate", booking: object, label: string}|{kind: "plan", to: string, label: string, reminderId: string}}[]} Rows.
 * @sideEffects None.
 */
export function buildNeedsYou({ requests, bookings, appointments, alerts, plan, now }) {
  const items = [];
  const nowTime = now.getTime();
  const todayKey = careDateKey(now);

  for (const request of requests || []) {
    const canDecide = !request.familyPermission || ["owner", "editor"].includes(request.familyPermission);

    if (request.status !== "submitted" || !canDecide) {
      continue;
    }

    const isUrgent = request.urgency === "urgent";
    const neededBy = request.neededBy ? ` Needed by ${formatCareDate(request.neededBy)}.` : "";
    const from = request.caregiver?.name ? ` Asked for by ${request.caregiver.name}.` : "";

    items.push({
      id: `essentials-${request._id}`,
      rank: isUrgent ? 10 : 60,
      order: toDate(request.neededBy)?.getTime() ?? toDate(request.createdAt)?.getTime() ?? 0,
      title: `Essentials for ${request.elderly?.name || "your parent"}`,
      sub: `${summariseItems(request.items)}${neededBy}${from}`.trim(),
      tag: isUrgent ? "Urgent" : "",
      kind: "approval",
      action: { kind: "link", to: "/groceries?view=review", label: "Review" },
    });
  }

  for (const entry of alerts || []) {
    for (const alert of entry.alerts || []) {
      if (alert.status !== "active") {
        continue;
      }

      items.push({
        id: `alert-${alert._id}`,
        rank: alert.severity === "high" ? 20 : 70,
        order: -(toDate(alert.createdAt)?.getTime() ?? 0),
        title: alert.title || "Wellness alert",
        sub: `${nameOfProfile(entry.profile)}. Raised ${formatCareDate(alert.createdAt)} from the visit reports.`,
        tag: "",
        kind: "alert",
        action: { kind: "link", to: `/wellness/${entry.profile._id}`, label: "View" },
      });
    }
  }

  const reminder = plan?.reminder || null;
  const reminderHidden = reminder?.dismissedUntil && new Date(reminder.dismissedUntil).getTime() > nowTime;

  if (reminder && !reminderHidden) {
    const endsAt = plan.subscription?.currentPeriodEndsAt || plan.access?.expiresAt || reminder.metadata?.periodEndsAt;
    const hasEnded = plan.access?.isPremium === false || (endsAt && new Date(endsAt).getTime() <= nowTime);
    const isTrial = plan.subscription?.status === "trialing";
    const planName = isTrial ? "The free trial" : "Premium";
    const date = endsAt ? formatViewerDate(endsAt) : "";

    items.push({
      id: `plan-${reminder._id}`,
      rank: hasEnded ? 30 : 80,
      order: 0,
      title: hasEnded
        ? `${planName} ended${date ? ` on ${date}` : ""}`
        : `${planName} ends${date ? ` on ${date}` : " soon"}`,
      sub: hasEnded
        ? "Booked visits, reports and care history stay available. New bookings, trends and alerts need Premium."
        : "After that, booked visits and care history stay available, but new bookings, trends and alerts need Premium.",
      tag: "",
      kind: "plan",
      action: { kind: "plan", to: "/subscription", label: hasEnded ? "Renew" : "See plans", reminderId: reminder._id },
    });
  }

  for (const appointment of appointments || []) {
    const when = toDate(appointment.appointmentDate);

    if (appointment.status !== "rejected" || !when || when.getTime() < nowTime) {
      continue;
    }

    const parent = nameOfProfile(appointment.elderlyId);
    const caregiver = appointment.caregiverUserId?.name || "The caregiver";

    items.push({
      id: `escort-${appointment._id}`,
      rank: 40,
      order: when.getTime(),
      title: `${caregiver} cannot go with ${parent} to ${appointment.doctorName}`,
      sub: `${formatCareDateTime(when)} Bangladesh time. The visit has no escort.`,
      tag: "",
      kind: "doctor visit",
      action: { kind: "link", to: "/doctor-appointments?view=history", label: "View" },
    });
  }

  for (const booking of bookings || []) {
    const parent = booking.elderlyProfile?.name || "your parent";
    const caregiver = booking.caregiver?.name || "The caregiver";
    const startKey = calendarDateKey(booking.startDate);
    const startTime = toDate(booking.startDate)?.getTime() ?? 0;

    if (booking.status === "declined" && startKey && startKey >= todayKey) {
      items.push({
        id: `declined-${booking._id}`,
        rank: 50,
        order: startTime,
        title: `${caregiver} declined the visit for ${parent}`,
        sub: `${formatCalendarDate(booking.startDate)} has no caregiver yet.`,
        tag: "",
        kind: "booking",
        action: { kind: "link", to: "/caregivers", label: "Find another" },
      });
    }

    if (booking.status === "pending") {
      const waitedHours = (nowTime - (toDate(booking.createdAt)?.getTime() ?? nowTime)) / HOUR_MS;
      const startsInDays = (startTime - nowTime) / DAY_MS;

      if (waitedHours >= UNANSWERED_AFTER_HOURS || startsInDays <= UNANSWERED_WITHIN_DAYS) {
        items.push({
          id: `pending-${booking._id}`,
          rank: 90,
          order: startTime,
          title: `${caregiver} has not answered`,
          sub: `Your request for ${parent}, starting ${formatCalendarDate(booking.startDate)}.`,
          tag: "",
          kind: "booking",
          action: { kind: "link", to: "/bookings?status=current", label: "View" },
        });
      }
    }

    if (booking.status === "completed" && !booking.review) {
      const finished = toDate(booking.completedAt) || toDate(booking.endDate) || toDate(booking.startDate);

      if (finished && nowTime - finished.getTime() <= RATING_WINDOW_DAYS * DAY_MS) {
        items.push({
          id: `rate-${booking._id}`,
          rank: 100,
          order: -finished.getTime(),
          title: `Rate ${caregiver}`,
          sub: `${booking.bookingType === "one-time" ? "The visit" : "The visits"} for ${parent} finished on ${formatCalendarDate(booking.endDate || booking.startDate)}.`,
          tag: "",
          kind: "rating",
          action: { kind: "rate", booking, label: "Rate" },
        });
      }
    }
  }

  return items.sort((left, right) => left.rank - right.rank || left.order - right.order);
}

/**
 * Says in a few words what kinds of things are waiting, for the number card:
 * "1 approval, 3 alerts" or "1 approval, 3 alerts and 3 more".
 * @param {{kind: string}[]} items - Rows from `buildNeedsYou`, most urgent first.
 * @returns {string} Summary; "" when there are no rows.
 * @sideEffects None.
 */
export function summariseNeeds(items) {
  const counts = new Map();

  for (const item of items) {
    counts.set(item.kind, (counts.get(item.kind) || 0) + 1);
  }

  const kinds = [...counts.entries()];
  const named = kinds.slice(0, 2).map(([kind, count]) => `${count} ${kind}${count === 1 ? "" : "s"}`);
  const rest = kinds.slice(2).reduce((sum, [, count]) => sum + count, 0);

  return rest > 0 ? `${named.join(", ")} and ${rest} more` : named.join(", ");
}

const NAME_PREFIXES = new Set(["md.", "md", "mst.", "mst", "dr.", "dr", "mr.", "mr", "mrs.", "mrs", "ms.", "ms"]);

/**
 * The name a person goes by in a short line: the first word that is not a title
 * ("Md. Jahangir Alam" gives "Jahangir").
 * @param {string} name - Full name.
 * @returns {string} Short name; the full text when nothing shorter is safe.
 * @sideEffects None.
 */
export function shortName(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  const first = words.find((word) => !NAME_PREFIXES.has(word.toLowerCase()));

  return first || words.join(" ");
}
