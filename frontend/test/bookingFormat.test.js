// Date and slot helpers behind "book a caregiver in a few taps".
import assert from "node:assert/strict";
import test from "node:test";
import { addDays, nextAvailableSlots, spanInDays, weekdayOfDate } from "../src/components/booking/bookingFormat.js";

test("calendar arithmetic works on plain date keys", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(spanInDays("2026-12-01", "2026-12-07"), 7);
  assert.equal(spanInDays("", "2026-12-07"), 0);
  assert.equal(weekdayOfDate("2026-12-02"), "wednesday");
});

test("the next slots follow the caregiver's weekly hours, soonest first", () => {
  // Wednesday 2 Dec 2026, 15:00 in Dhaka.
  const now = new Date("2026-12-02T09:00:00Z");
  const availability = [
    { day: "friday", startTime: "10:00", endTime: "14:00" },
    { day: "wednesday", startTime: "09:00", endTime: "13:00" },
    { day: "wednesday", startTime: "16:00", endTime: "20:00" },
  ];
  const slots = nextAvailableSlots(availability, { count: 3, now });
  // Today's 09:00 slot has started in Dhaka, so it is skipped; 16:00 today is still ahead.
  assert.deepEqual(slots.map((slot) => `${slot.date} ${slot.startTime}`), [
    "2026-12-02 16:00",
    "2026-12-04 10:00",
    "2026-12-09 09:00",
  ]);
});

test("excluded dates are skipped and no availability gives no slots", () => {
  const now = new Date("2026-12-02T09:00:00Z");
  const availability = [{ day: "friday", startTime: "10:00", endTime: "14:00" }];
  const slots = nextAvailableSlots(availability, { count: 1, now, excludeDates: new Set(["2026-12-04"]) });
  assert.equal(slots[0].date, "2026-12-11");
  assert.deepEqual(nextAvailableSlots([], { now }), []);
});
