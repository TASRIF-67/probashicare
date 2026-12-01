/*
 * Shared words and date arithmetic for bookings: used by the booking sheet,
 * the caregiver directory and both booking lists. Calendar dates are handled
 * as "YYYY-MM-DD" keys in UTC so they never slip a day; times of day are
 * Bangladesh time and are formatted through lib/careTime.js only.
 */
import { calendarDateKey, careDateKey, formatSlot, slotToInstants } from "../../lib/careTime.js";
import { humanize } from "../../lib/format.js";

export const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

const WEEKDAY_SHORT = {
  sunday: "Sun",
  monday: "Mon",
  tuesday: "Tue",
  wednesday: "Wed",
  thursday: "Thu",
  friday: "Fri",
  saturday: "Sat",
};

const WEEKDAY_PLURAL = {
  sunday: "Sundays",
  monday: "Mondays",
  tuesday: "Tuesdays",
  wednesday: "Wednesdays",
  thursday: "Thursdays",
  friday: "Fridays",
  saturday: "Saturdays",
};

const BOOKING_TYPE_LABELS = {
  "one-time": "One visit",
  scheduled: "Weekly care",
  "long-term": "Long-term weekly care",
};

/**
 * @param {string} day - Stored lowercase weekday.
 * @returns {string} "Sun".
 */
export function shortWeekday(day) {
  return WEEKDAY_SHORT[day] || humanize(day);
}

/**
 * @param {string} day - Stored lowercase weekday.
 * @returns {string} "Sundays".
 */
export function pluralWeekday(day) {
  return WEEKDAY_PLURAL[day] || humanize(day);
}

/**
 * @param {string} type - Booking.bookingType.
 * @returns {string} Label for people.
 */
export function bookingTypeLabel(type) {
  return BOOKING_TYPE_LABELS[type] || humanize(type);
}

/**
 * A short way to refer to a person in a sentence: the first word of their
 * name that is not an abbreviated title ("Md. Jahangir Alam" → "Jahangir").
 * @param {string|null|undefined} name - Full name.
 * @param {string} [fallback] - Used when there is no name.
 * @returns {string} Short name.
 */
export function shortName(name, fallback = "the caregiver") {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  const word = words.find((entry) => !entry.endsWith(".")) || words[0];
  return word || fallback;
}

/**
 * @param {string} type - A stored service type ("personal-care").
 * @returns {string} "Personal care".
 */
export function serviceLabel(type) {
  return humanize(type);
}

/**
 * The lowercase weekday of a calendar date.
 * @param {string|Date} value - "YYYY-MM-DD" or a date stored at UTC midnight.
 * @returns {string} Weekday, or "" for no value.
 */
export function weekdayOfDate(value) {
  const key = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : calendarDateKey(value);

  if (!key) {
    return "";
  }

  return WEEKDAYS[new Date(key + "T00:00:00Z").getUTCDay()];
}

/**
 * Adds whole days to a calendar date key.
 * @param {string} key - "YYYY-MM-DD".
 * @param {number} days - Days to add (may be negative).
 * @returns {string} The resulting "YYYY-MM-DD".
 */
export function addDays(key, days) {
  const date = new Date(key + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Inclusive number of days from one calendar date to another.
 * @param {string} startKey - "YYYY-MM-DD".
 * @param {string} endKey - "YYYY-MM-DD".
 * @returns {number} Span in days, counting both ends; 0 when either is missing.
 */
export function spanInDays(startKey, endKey) {
  if (!startKey || !endKey) {
    return 0;
  }

  return Math.round((new Date(endKey + "T00:00:00Z") - new Date(startKey + "T00:00:00Z")) / 86400000) + 1;
}

/**
 * The next dates on which a caregiver's weekly hours fall, soonest first.
 * A slot that has already started today (Bangladesh time) is left out, and so
 * is any date in `excludeDates`.
 * @param {Array<{day: string, startTime: string, endTime: string}>} availability - Weekly hours.
 * @param {{count?: number, horizonDays?: number, excludeDates?: Set<string>, now?: Date}} [options] - How many to return, how far to look, dates to skip.
 * @returns {Array<{date: string, day: string, startTime: string, endTime: string, timeSlot: string}>} Upcoming dated slots.
 */
export function nextAvailableSlots(availability, { count = 2, horizonDays = 60, excludeDates, now = new Date() } = {}) {
  const results = [];
  const slotsByDay = new Map();

  for (const slot of availability || []) {
    if (!slotsByDay.has(slot.day)) {
      slotsByDay.set(slot.day, []);
    }

    slotsByDay.get(slot.day).push(slot);
  }

  for (const list of slotsByDay.values()) {
    list.sort((left, right) => left.startTime.localeCompare(right.startTime));
  }

  if (slotsByDay.size === 0) {
    return results;
  }

  const todayKey = careDateKey(now);

  for (let offset = 0; offset <= horizonDays && results.length < count; offset += 1) {
    const date = addDays(todayKey, offset);

    if (excludeDates?.has(date)) {
      continue;
    }

    for (const slot of slotsByDay.get(weekdayOfDate(date)) || []) {
      const timeSlot = slot.startTime + "-" + slot.endTime;
      const instants = slotToInstants(date, timeSlot);

      if (!instants || instants.start <= now) {
        continue;
      }

      results.push({ date, day: slot.day, startTime: slot.startTime, endTime: slot.endTime, timeSlot });

      if (results.length >= count) {
        break;
      }
    }
  }

  return results;
}

/**
 * The weekly pattern of a set of weekday slots, grouped by time:
 * "Sun, Tue, Thu 9 am–1 pm".
 * @param {Array<{day: string, timeSlot: string}>} entries - Weekday and "HH:mm-HH:mm".
 * @returns {string[]} One phrase per distinct time, in order of first weekday.
 */
export function weeklyPattern(entries) {
  const byTime = new Map();

  for (const entry of entries) {
    if (!byTime.has(entry.timeSlot)) {
      byTime.set(entry.timeSlot, new Set());
    }

    byTime.get(entry.timeSlot).add(entry.day);
  }

  const groups = [];

  for (const [timeSlot, days] of byTime) {
    const ordered = WEEKDAYS.filter((day) => days.has(day));
    groups.push({ first: WEEKDAYS.indexOf(ordered[0]), text: ordered.map(shortWeekday).join(", ") + " " + formatSlot(timeSlot) });
  }

  return groups.sort((left, right) => left.first - right.first).map((group) => group.text);
}

/**
 * A caregiver's weekly hours as phrases: "Sun, Mon, Tue 9 am–1 pm".
 * @param {Array<{day: string, startTime: string, endTime: string}>} availability - Weekly hours.
 * @returns {string[]} Phrases.
 */
export function availabilityPattern(availability) {
  return weeklyPattern((availability || []).map((slot) => ({ day: slot.day, timeSlot: slot.startTime + "-" + slot.endTime })));
}

/**
 * The weekly pattern of a booking, read from its visits.
 * @param {object} booking - Booking from the API.
 * @returns {string[]} Phrases such as "Sun, Tue, Thu 9 am–1 pm".
 */
export function bookingPattern(booking) {
  return weeklyPattern(
    (booking.occurrences || []).map((occurrence) => ({ day: weekdayOfDate(occurrence.date), timeSlot: occurrence.timeSlot })),
  );
}

/**
 * Splits a booking's visits into those still to come and those that have ended.
 * A visit counts as upcoming until its time slot ends (Bangladesh time).
 * @param {object} booking - Booking from the API.
 * @param {Date} [now] - Clock override.
 * @returns {{all: object[], upcoming: object[], past: object[], last: object|null, lastEndsAt: Date|null}} Visits by time.
 */
export function splitVisits(booking, now = new Date()) {
  const all = booking.occurrences || [];
  const upcoming = [];
  const past = [];

  for (const occurrence of all) {
    const instants = slotToInstants(occurrence.date, occurrence.timeSlot);
    const ended = instants ? instants.end <= now : calendarDateKey(occurrence.date) < careDateKey(now);

    if (ended) {
      past.push(occurrence);
    } else {
      upcoming.push(occurrence);
    }
  }

  const last = all.length ? all[all.length - 1] : null;
  const lastInstants = last ? slotToInstants(last.date, last.timeSlot) : null;

  return { all, upcoming, past, last, lastEndsAt: lastInstants ? lastInstants.end : null };
}

/**
 * Whether a booking still has a visit dated today or later in Bangladesh —
 * the server's own test for "can still be cancelled".
 * @param {object} booking - Booking from the API.
 * @param {Date} [now] - Clock override.
 * @returns {boolean} True when at least one visit date has not passed.
 */
export function hasVisitFromToday(booking, now = new Date()) {
  const todayKey = careDateKey(now);
  return (booking.occurrences || []).some((occurrence) => calendarDateKey(occurrence.date) >= todayKey);
}
