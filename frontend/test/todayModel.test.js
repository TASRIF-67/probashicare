// "Needs you" on Family Today: what is listed, for whom, and in what order.
import assert from "node:assert/strict";
import test from "node:test";
import { buildNeedsYou } from "../src/components/dashboard/todayModel.js";

const NOW = new Date("2026-12-02T09:00:00Z");
const HOUR = 60 * 60 * 1000;
const at = (hoursFromNow) => new Date(NOW.getTime() + hoursFromNow * HOUR).toISOString();
const father = { _id: "p1", personalInformation: { fullName: "Abdul Karim Rahman", preferredName: "Abba" } };

test("essentials waiting for a decision are listed across parents, urgent first", () => {
  const items = buildNeedsYou({
    now: NOW,
    requests: [
      { _id: "r1", status: "submitted", urgency: "normal", familyPermission: "owner", elderly: { fullName: "Rokeya Begum" }, items: [{ name: "Rice" }], createdAt: at(-5) },
      { _id: "r2", status: "submitted", urgency: "urgent", familyPermission: "editor", elderly: { fullName: "Abdul Karim Rahman", preferredName: "Abba" }, items: [{ name: "Insulin" }], createdAt: at(-1) },
      { _id: "r3", status: "submitted", urgency: "urgent", familyPermission: "viewer", elderly: { fullName: "Abdul Karim Rahman" }, items: [], createdAt: at(-1) },
      { _id: "r4", status: "approved", urgency: "urgent", familyPermission: "owner", elderly: { fullName: "Abdul Karim Rahman" }, items: [], createdAt: at(-1) },
    ],
  });
  assert.deepEqual(items.map((item) => item.id), ["essentials-r2", "essentials-r1"]);
  assert.equal(items[0].tag, "Urgent");
  assert.match(items[0].title, /Abdul Karim Rahman/);
  assert.doesNotMatch(items.map((item) => item.title).join(" "), /Abba/, "full names only, never the nickname");
});

test("an unanswered booking is raised only after a day, or when it starts soon", () => {
  const items = buildNeedsYou({
    now: NOW,
    bookings: [
      { _id: "fresh", status: "pending", createdAt: at(-2), startDate: at(24 * 7), elderlyProfile: father, caregiver: { name: "Shahana Akter" } },
      { _id: "waited", status: "pending", createdAt: at(-30), startDate: at(24 * 7), elderlyProfile: father, caregiver: { name: "Shahana Akter" } },
      { _id: "soon", status: "pending", createdAt: at(-2), startDate: at(24), elderlyProfile: father, caregiver: { name: "Shahana Akter" } },
    ],
  });
  assert.deepEqual(items.map((item) => item.id).sort(), ["pending-soon", "pending-waited"]);
});

test("completed care can be rated for a while; nothing else is invented", () => {
  const items = buildNeedsYou({
    now: NOW,
    bookings: [
      { _id: "done", status: "completed", bookingType: "one-time", completedAt: at(-48), startDate: at(-50), elderlyProfile: father, caregiver: { name: "Shahana Akter" } },
      { _id: "rated", status: "completed", review: { rating: 5 }, completedAt: at(-48), startDate: at(-50), elderlyProfile: father },
      { _id: "accepted", status: "accepted", startDate: at(24), elderlyProfile: father },
    ],
  });
  assert.deepEqual(items.map((item) => item.id), ["rate-done"]);
  assert.equal(items[0].action.kind, "rate");
  assert.deepEqual(buildNeedsYou({ now: NOW }), []);
});
