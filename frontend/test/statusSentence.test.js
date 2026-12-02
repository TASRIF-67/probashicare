// The plain-words status on Family Today ("Last report today, 10:42 am Bangladesh time…").
import assert from "node:assert/strict";
import test from "node:test";
import { composeStatus, describeReportFields } from "../src/components/dashboard/statusSentence.js";

// 2026-12-02 15:00 in Dhaka (UTC+6).
const NOW = new Date("2026-12-02T09:00:00Z");

function report(overrides = {}) {
  return {
    visitDate: "2026-12-02",
    submittedAt: "2026-12-02T04:42:00Z",
    caregiver: { name: "Shahana Akter" },
    mood: "good",
    mealStatus: "full",
    medicineIntakeStatus: "all-taken",
    vitals: { systolic: 128, diastolic: 82 },
    ...overrides,
  };
}

test("no report yet says so and raises nothing", () => {
  const status = composeStatus(null, NOW);
  assert.equal(status.kind, "none");
  assert.deepEqual(status.attention, []);
  assert.deepEqual(status.tags, []);
});

test("a report from today is current, says 'today' and names the caregiver", () => {
  const status = composeStatus(report(), NOW);
  assert.equal(status.kind, "current");
  assert.match(status.lead, /today/);
  assert.match(status.lead, /Shahana Akter/);
  assert.match(status.lead, /Bangladesh time/);
  assert.deepEqual(status.attention, []);
  assert.deepEqual(status.tags, [{ tone: "success", label: "All medicines taken" }]);
});

test("yesterday's report says 'yesterday'", () => {
  const status = composeStatus(report({ visitDate: "2026-12-01", submittedAt: "2026-12-01T05:00:00Z" }), NOW);
  assert.match(status.lead, /yesterday/);
});

test("the day is the Bangladesh calendar day, not the viewer's", () => {
  // 23:30 in Dhaka on 1 Dec is still 1 Dec there although it is 2 Dec in UTC+7 and later zones.
  const late = report({ visitDate: undefined, submittedAt: "2026-12-01T17:30:00Z" });
  assert.match(composeStatus(late, NOW).lead, /yesterday/);
});

test("a report older than three days is stale and asks for a look", () => {
  const status = composeStatus(report({ visitDate: "2026-11-27", submittedAt: "2026-11-27T05:00:00Z" }), NOW);
  assert.equal(status.kind, "stale");
  assert.deepEqual(status.tags, [{ tone: "attention", label: "No recent report" }]);
  assert.ok(status.previous.length > 0, "the last report's details are kept for context");
});

test("missed medicine and meals need a look; medicine is listed first", () => {
  const status = composeStatus(report({ mealStatus: "missed", medicineIntakeStatus: "partially-taken", medicineNotes: " Evening dose refused " }), NOW);
  assert.deepEqual(status.attention.map((part) => part.key), ["meal", "medicine"]);
  assert.equal(status.tags[0].label, "Missed a medicine");
  assert.equal(status.tags.every((tag) => tag.tone === "attention"), true);
  assert.equal(status.attention.find((part) => part.key === "medicine").note, "Evening dose refused");
});

test("unrecorded fields are not restated", () => {
  const parts = describeReportFields({ mood: "", mealStatus: "not-applicable", medicineIntakeStatus: "unknown", vitals: {} });
  assert.deepEqual(parts, []);
  assert.match(composeStatus(report({ mood: "", mealStatus: "not-applicable", medicineIntakeStatus: "unknown", vitals: {} }), NOW).statement, /without mood, meal or medicine/);
});
