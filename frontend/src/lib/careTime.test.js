/*
 * Run with:  node --test src/lib/careTime.test.js   (from frontend/)
 * No dependencies; uses Node's built-in test runner.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  careDateKey,
  careNowInputValue,
  formatCalendarDate,
  formatCareDate,
  formatCareDateTime,
  formatCareTime,
  formatCareTimeRange,
  formatLocalTime,
  formatLocalTimeRange,
  formatSlot,
  isViewerInCareZone,
  slotToInstants,
  toCareInputValue,
  toCareInstant,
} from "./careTime.js";

test("toCareInstant adds the Bangladesh offset to a datetime-local value", () => {
  assert.equal(toCareInstant("2026-12-04T09:00"), "2026-12-04T09:00:00+06:00");
  assert.equal(toCareInstant("2026-12-04T09:00:30"), "2026-12-04T09:00:30+06:00");
  // 9:00 in Dhaka is 03:00 UTC, whatever zone the server or browser is in.
  assert.equal(new Date(toCareInstant("2026-12-04T09:00")).toISOString(), "2026-12-04T03:00:00.000Z");
});

test("toCareInstant leaves empty and already-zoned values alone", () => {
  assert.equal(toCareInstant(""), "");
  assert.equal(toCareInstant(null), "");
  assert.equal(toCareInstant("2026-12-04T03:00:00.000Z"), "2026-12-04T03:00:00.000Z");
  assert.equal(toCareInstant("2026-12-04T09:00:00+06:00"), "2026-12-04T09:00:00+06:00");
});

test("toCareInputValue shows a stored instant as Bangladesh wall-clock time", () => {
  assert.equal(toCareInputValue("2026-12-04T03:00:00.000Z"), "2026-12-04T09:00");
  // Late evening UTC is already the next day in Dhaka.
  assert.equal(toCareInputValue("2026-12-04T20:30:00.000Z"), "2026-12-05T02:30");
  assert.equal(toCareInputValue(""), "");
  assert.equal(toCareInputValue("not a date"), "");
});

test("input value and instant round-trip", () => {
  const typed = "2026-07-15T22:45";
  assert.equal(toCareInputValue(toCareInstant(typed)), typed);
  assert.equal(careNowInputValue(new Date("2026-12-04T03:02:00Z")), "2026-12-04T09:02");
  assert.equal(careDateKey("2026-12-04T19:00:00Z"), "2026-12-05");
});

test("formatCareTime and formatCareDate use Asia/Dhaka and lower-case am/pm", () => {
  assert.equal(formatCareTime("2026-12-04T03:02:00Z"), "9:02 am");
  assert.equal(formatCareTime("2026-12-04T06:30:00Z"), "12:30 pm");
  assert.equal(formatCareDate("2026-12-04T19:00:00Z", { year: false }), "Sat 5 Dec");
  assert.equal(formatCareDateTime("2026-12-04T03:02:00Z", { year: true }), "Fri 4 Dec 2026, 9:02 am");
  assert.equal(formatCareTime("nonsense"), "");
});

test("a date-only value keeps its day for a viewer west of UTC", () => {
  // A booking date or birth date is stored at UTC midnight.
  const stored = "2026-12-04T00:00:00.000Z";

  // In New York that instant is still 3 December, 7 pm: formatting it in the
  // viewer's zone would show the wrong day. This is the bug being fixed.
  const inNewYork = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", day: "numeric" }).format(
    new Date(stored),
  );
  assert.equal(inNewYork, "3");

  // formatCalendarDate reads the UTC fields, so the day is right everywhere.
  assert.equal(formatCalendarDate(stored, { year: true }), "Fri 4 Dec 2026");
  assert.equal(formatCalendarDate("2026-12-04", { year: false, weekday: false }), "4 Dec");
  assert.equal(formatCalendarDate("1948-03-21T00:00:00.000Z", { month: "long", weekday: false }), "21 March 1948");
});

test("slotToInstants places a slot on its Bangladesh day", () => {
  const { start, end } = slotToInstants("2026-12-04T00:00:00.000Z", "09:00-11:00");

  assert.equal(start.toISOString(), "2026-12-04T03:00:00.000Z");
  assert.equal(end.toISOString(), "2026-12-04T05:00:00.000Z");
  assert.equal(formatCareDate(start, { year: false }), "Fri 4 Dec");
  assert.equal(formatCareTimeRange(start, end), "9–11 am");
});

test("slotToInstants handles early-morning slots, overnight slots and bad input", () => {
  // 02:00 in Dhaka on the 4th is still the 3rd in UTC.
  const early = slotToInstants("2026-12-04", "02:00-04:30");
  assert.equal(early.start.toISOString(), "2026-12-03T20:00:00.000Z");
  assert.equal(formatCareTimeRange(early.start, early.end), "2–4:30 am");

  const overnight = slotToInstants("2026-12-04", "22:00-02:00");
  assert.equal(overnight.end.getTime() - overnight.start.getTime(), 4 * 60 * 60 * 1000);
  assert.equal(formatCareTimeRange(overnight.start, overnight.end), "10 pm–2 am");

  assert.equal(slotToInstants("2026-12-04", "morning"), null);
  assert.equal(slotToInstants("", "09:00-11:00"), null);
  assert.equal(formatSlot("11:30-13:00"), "11:30 am–1 pm");
  assert.equal(formatSlot("flexible"), "flexible");
});

test("local time is shown with the weekday only when the day differs", () => {
  const visit = "2026-12-04T03:02:00Z"; // Fri 9:02 am in Dhaka

  assert.equal(formatLocalTime(visit, { timeZone: "America/New_York" }), "10:02 pm Thu");
  assert.equal(formatLocalTime(visit, { timeZone: "Europe/London" }), "3:02 am");
  assert.equal(formatLocalTime(visit, { timeZone: "Asia/Dhaka" }), "9:02 am");

  const slot = slotToInstants("2026-12-04", "09:00-11:00");
  assert.equal(formatLocalTimeRange(slot.start, slot.end, { timeZone: "Europe/London" }), "3–5 am");
});

test("isViewerInCareZone compares wall clocks, not zone names", () => {
  assert.equal(isViewerInCareZone("2026-12-04T03:02:00Z", { timeZone: "Asia/Dhaka" }), true);
  assert.equal(isViewerInCareZone("2026-12-04T03:02:00Z", { timeZone: "Asia/Thimphu" }), true); // also UTC+6
  assert.equal(isViewerInCareZone("2026-12-04T03:02:00Z", { timeZone: "America/New_York" }), false);
});
