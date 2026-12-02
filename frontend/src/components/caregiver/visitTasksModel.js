import { calendarDateKey, slotToInstants } from "../../lib/careTime.js";
import { personName } from "../../lib/personName.js";

/*
 * The caregiver's work, visit by visit: which person, when, where, and the
 * tasks the family set for that visit. Pure functions; the Tasks page and the
 * caregiver's Today use them.
 *
 * Names (owner ruling): a person who receives care is always shown by their
 * full name, never by a family nickname. `describePerson` accepts every shape
 * the API sends:
 *   { fullName, district, address }                    (newer responses)
 *   { name }                                           (older responses)
 *   { personalInformation: { fullName, district, address } }
 */

const ASSIGNED_STATUSES = ["accepted", "confirmed"];

/**
 * The neighbourhood in an address: the part just before the district
 * ("House 8, Block C, Lalmatia, Dhaka 1207" with "Dhaka" gives "Lalmatia").
 * @param {string} address - Street address (a Bangla copy after " · " is ignored).
 * @param {string} district - District name.
 * @returns {string} Neighbourhood, or "" when it cannot be told.
 * @sideEffects None.
 */
function localityOf(address, district) {
  const parts = address.split(" · ")[0].split(",").map((part) => part.trim()).filter(Boolean);
  const districtIndex = district
    ? parts.findIndex((part) => part.toLowerCase().startsWith(district.toLowerCase()))
    : -1;
  const candidate = districtIndex > 0 ? parts[districtIndex - 1] : "";

  // House numbers and roads are not a neighbourhood.
  return candidate && !/\d/.test(candidate) && !/^(house|road|flat|block|holding|sector|village)\b/i.test(candidate)
    ? candidate
    : "";
}

/**
 * Names a care recipient: full name, area and street address.
 * The address is sent only while a booking is accepted (the caregiver goes there).
 * @param {object|null|undefined} source - A person object from any API response.
 * @param {string} [fallback] - Used when no name is known.
 * @returns {{name: string, area: string, address: string, mapsUrl: string}} Full name; "Lalmatia, Dhaka" (or the district); street address; a maps search link for it.
 * @sideEffects None.
 */
export function describePerson(source, fallback = "Care recipient") {
  const info = source?.personalInformation || source || {};
  const district = String(info.district || info.area || "").trim();
  const address = String(info.address || "").trim();
  const locality = address ? localityOf(address, district) : "";
  const plainAddress = address.split(" · ")[0].trim();

  return {
    name: personName(source, fallback),
    area: [locality, district].filter(Boolean).join(", "),
    address,
    mapsUrl: plainAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(plainAddress)}` : "",
  };
}

/**
 * The profile id a booking is for.
 * @param {object} booking - Booking from the API.
 * @returns {string} Profile id, or "".
 */
function bookingProfileId(booking) {
  return String(booking.elderlyProfileId || booking.elderlyProfile?.id || booking.elderlyProfile?._id || "");
}

/**
 * The profile id a task belongs to.
 * @param {object} task - Care task.
 * @returns {string} Profile id, or "".
 */
function taskProfileId(task) {
  return String(task.elderlyProfileId || "");
}

/**
 * The address-bar key of one visit: "<profileId>:<YYYY-MM-DD>".
 * @param {string} profileId - Person.
 * @param {string} dateKey - Bangladesh calendar day.
 * @returns {string} Visit key.
 * @sideEffects None.
 */
export function visitKey(profileId, dateKey) {
  return `${profileId}:${dateKey}`;
}

/**
 * The Tasks page link that opens one visit.
 * @param {string} profileId - Person.
 * @param {string|Date} date - The visit day (occurrence date, or "YYYY-MM-DD").
 * @returns {string} Path to the Tasks page with that visit open.
 * @sideEffects None.
 */
export function visitTasksPath(profileId, date) {
  const dateKey = typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : calendarDateKey(date);

  return profileId && dateKey
    ? `/caregiver/tasks?visit=${encodeURIComponent(visitKey(profileId, dateKey))}`
    : "/caregiver/tasks";
}

/**
 * The people the caregiver is booked for (accepted bookings) and every visit day.
 * @param {object[]} bookings - The caregiver's bookings.
 * @returns {{people: Map<string, ReturnType<typeof describePerson> & {id: string}>, visits: object[]}} People by profile id; one visit per booked day.
 * @sideEffects None.
 */
export function collectAssignedVisits(bookings) {
  const people = new Map();
  const visits = new Map();

  for (const booking of bookings || []) {
    if (!ASSIGNED_STATUSES.includes(booking.status)) {
      continue;
    }

    const profileId = bookingProfileId(booking);

    if (!profileId) {
      continue;
    }

    if (!people.has(profileId)) {
      people.set(profileId, { id: profileId, ...describePerson(booking.elderlyProfile) });
    }

    for (const occurrence of booking.occurrences || []) {
      const dateKey = calendarDateKey(occurrence.date);

      if (!dateKey) {
        continue;
      }

      const key = visitKey(profileId, dateKey);
      const instants = slotToInstants(occurrence.date, occurrence.timeSlot);

      if (!visits.has(key)) {
        visits.set(key, {
          key,
          profileId,
          dateKey,
          date: occurrence.date,
          timeSlot: occurrence.timeSlot || "",
          start: instants?.start || null,
          end: instants?.end || null,
          bookingId: String(booking._id || ""),
          serviceType: booking.serviceType || "",
        });
      }
    }
  }

  return { people, visits: [...visits.values()] };
}

/**
 * Sorts visits by day, then start time.
 * @param {object} left - Visit.
 * @param {object} right - Visit.
 * @returns {number} Sort order.
 */
function byTime(left, right) {
  return left.dateKey.localeCompare(right.dateKey)
    || (left.start?.getTime() ?? 0) - (right.start?.getTime() ?? 0);
}

/**
 * Lays the caregiver's tasks out visit by visit.
 *
 * Tasks are matched to a visit by person and day. A task dated for a day with
 * no booked visit still gets its own entry (date, no time), so nothing the
 * family set is hidden. Tasks with no date go to "Any visit", per person.
 *
 * Safety (bug 7): a visit only ever holds tasks loaded for its own person. When
 * that person's tasks failed to load, the visit says so (`tasksState: "error"`)
 * and holds no tasks at all.
 *
 * @param {{bookings: object[], tasksByProfile: Record<string, {ok: boolean, tasks?: object[], error?: unknown}>|null, todayKey: string, earlierDays?: number}} input - Bookings, each person's task load result (null while loading), today's Bangladesh day, and how many past days to keep.
 * @returns {{people: Map<string, object>, today: object[], upcoming: object[], earlier: object[], anyVisit: {person: object, tasks: object[], tasksState: string}[]}} Visits with `tasks` and `tasksState` ("loading" | "error" | "ready").
 * @sideEffects None.
 */
export function buildVisitBoard({ bookings, tasksByProfile, todayKey, earlierDays = 14 }) {
  const { people, visits } = collectAssignedVisits(bookings);
  const byKey = new Map(visits.map((visit) => [visit.key, { ...visit, tasks: [] }]));
  const anyVisit = [];
  const earliestKey = shiftDateKey(todayKey, -earlierDays);

  for (const [profileId, person] of people) {
    const result = tasksByProfile ? tasksByProfile[profileId] : undefined;
    const tasksState = !result ? "loading" : result.ok ? "ready" : "error";
    const undated = [];

    if (tasksState === "ready") {
      for (const task of result.tasks || []) {
        // Defensive: a task for another person is never shown under this one.
        if (taskProfileId(task) && taskProfileId(task) !== profileId) {
          continue;
        }

        const dateKey = calendarDateKey(task.visitDate);

        if (!dateKey) {
          undated.push(task);
          continue;
        }

        const key = visitKey(profileId, dateKey);

        if (!byKey.has(key)) {
          byKey.set(key, {
            key,
            profileId,
            dateKey,
            date: dateKey,
            timeSlot: "",
            start: null,
            end: null,
            bookingId: String(task.bookingId || ""),
            serviceType: "",
            tasks: [],
            unbooked: true,
          });
        }

        byKey.get(key).tasks.push(task);
      }
    }

    for (const visit of byKey.values()) {
      if (visit.profileId === profileId) {
        visit.tasksState = tasksState;
        visit.person = person;
      }
    }

    if (tasksState !== "ready" || undated.length > 0) {
      anyVisit.push({ person, tasks: undated, tasksState });
    }
  }

  const all = [...byKey.values()].sort(byTime);

  return {
    people,
    today: all.filter((visit) => visit.dateKey === todayKey),
    upcoming: all.filter((visit) => visit.dateKey > todayKey),
    // Past visits only matter while they hold tasks; the newest first.
    earlier: all
      .filter((visit) => visit.dateKey < todayKey && visit.dateKey >= earliestKey && visit.tasks.length > 0)
      .reverse(),
    // A failed person already says so on each of their visits; "Any visit" lists loaded tasks only.
    anyVisit: anyVisit.filter((entry) => entry.tasksState === "ready"),
  };
}

/**
 * Moves a "YYYY-MM-DD" key by whole days.
 * @param {string} dateKey - Day key.
 * @param {number} days - Days to add (negative to go back).
 * @returns {string} Day key.
 * @sideEffects None.
 */
export function shiftDateKey(dateKey, days) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));

  return date.toISOString().slice(0, 10);
}

/**
 * Counts a visit's tasks by state.
 * @param {object[]} tasks - Tasks.
 * @returns {{total: number, pending: number, done: number, skipped: number}} Counts.
 * @sideEffects None.
 */
export function countTasks(tasks) {
  const counts = { total: tasks.length, pending: 0, done: 0, skipped: 0 };

  for (const task of tasks) {
    if (task.status === "completed") counts.done += 1;
    else if (task.status === "skipped") counts.skipped += 1;
    else counts.pending += 1;
  }

  return counts;
}
