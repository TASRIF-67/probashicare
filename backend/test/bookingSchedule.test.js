import test from "node:test";
import assert from "node:assert/strict";
import { buildOccurrences, buildReservationDocuments, dateKey, hasOccurrenceEnded, parseDateOnly, parseTimeSlot, weekday } from "../utils/bookingSchedule.js";

test("date-only parsing rejects impossible and ambiguous dates", () => {
  assert.equal(parseDateOnly("2026-02-29"), null);
  assert.equal(parseDateOnly("08/12/2026"), null);
  assert.equal(dateKey(parseDateOnly("2028-02-29")), "2028-02-29");
});

test("time slots require valid ascending ranges", () => {
  assert.deepEqual(parseTimeSlot("09:30-11:00"), { start: 570, end: 660 });
  assert.equal(parseTimeSlot("11:00-09:30"), null);
  assert.equal(parseTimeSlot("24:00-25:00"), null);
});

test("one-time occurrence matches its selected calendar weekday", () => {
  const startDate = parseDateOnly("2026-08-10");
  assert.equal(weekday(startDate), "monday");
  assert.deepEqual(buildOccurrences({ bookingType: "one-time", startDate, endDate: startDate, slots: [{ weekday: "monday", startTime: "09:00", endTime: "10:00" }] }).map((entry) => [dateKey(entry.date), entry.timeSlot]), [["2026-08-10", "09:00-10:00"]]);
  assert.equal(buildOccurrences({ bookingType: "one-time", startDate, endDate: startDate, slots: [{ weekday: "tuesday", startTime: "09:00", endTime: "10:00" }] }).length, 0);
});

test("weekly schedules contain only selected weekdays within the range", () => {
  const occurrences = buildOccurrences({ bookingType: "scheduled", startDate: parseDateOnly("2026-08-10"), endDate: parseDateOnly("2026-08-23"), slots: [{ weekday: "monday", startTime: "09:00", endTime: "10:00" }, { weekday: "wednesday", startTime: "14:00", endTime: "16:00" }] });
  assert.deepEqual(occurrences.map((entry) => dateKey(entry.date)), ["2026-08-10", "2026-08-12", "2026-08-17", "2026-08-19"]);
});

test("reservations conflict only on the same caregiver, date, and overlapping minute", () => {
  const documents = buildReservationDocuments({ bookingId: "booking-a", caregiverId: "caregiver-a", occurrences: [{ date: parseDateOnly("2026-08-10"), timeSlot: "09:00-10:00" }, { date: parseDateOnly("2026-08-17"), timeSlot: "09:00-10:00" }] });
  assert.equal(documents.length, 120);
  assert.equal(documents.filter((item) => dateKey(item.occurrenceDate) === "2026-08-10").at(-1).minute, 599);
  assert.equal(documents.some((item) => dateKey(item.occurrenceDate) === "2026-08-11"), false);
});

test("a visit ends at its slot end in Bangladesh time, not server time", () => {
  const occurrence = { date: parseDateOnly("2026-12-01"), timeSlot: "09:00-11:00" };
  // 11:00 in Bangladesh is 05:00 UTC. A UTC server clock used to demand 11:00 UTC.
  assert.equal(hasOccurrenceEnded(occurrence, new Date("2026-12-01T04:59:00.000Z")), false);
  assert.equal(hasOccurrenceEnded(occurrence, new Date("2026-12-01T05:00:00.000Z")), true);
  assert.equal(hasOccurrenceEnded(occurrence, new Date("2026-12-01T05:01:00.000Z")), true);
  assert.equal(hasOccurrenceEnded(occurrence, new Date("2026-11-30T23:00:00.000Z")), false);
});

test("a visit on the Bangladesh calendar day is judged across the UTC date line", () => {
  const earlyVisit = { date: parseDateOnly("2026-12-02"), timeSlot: "01:00-02:00" };
  // 20:30 UTC on 1 December is 02:30 on 2 December in Bangladesh.
  assert.equal(hasOccurrenceEnded(earlyVisit, new Date("2026-12-01T19:59:00.000Z")), false);
  assert.equal(hasOccurrenceEnded(earlyVisit, new Date("2026-12-01T20:30:00.000Z")), true);
  const lateVisit = { date: parseDateOnly("2026-12-02"), timeSlot: "22:00-23:30" };
  assert.equal(hasOccurrenceEnded(lateVisit, new Date("2026-12-02T17:29:00.000Z")), false);
  assert.equal(hasOccurrenceEnded(lateVisit, new Date("2026-12-02T17:30:00.000Z")), true);
});

test("past visits have ended, future visits have not, and a corrupt slot is an error", () => {
  const now = new Date("2026-12-01T20:30:00.000Z");
  assert.equal(hasOccurrenceEnded({ date: parseDateOnly("2026-12-01"), timeSlot: "23:00-23:59" }, now), true);
  assert.equal(hasOccurrenceEnded({ date: parseDateOnly("2026-12-03"), timeSlot: "00:00-00:01" }, now), false);
  assert.throws(() => hasOccurrenceEnded({ date: parseDateOnly("2026-12-01"), timeSlot: "11:00-09:00" }, now), TypeError);
});
