import test from "node:test";
import assert from "node:assert/strict";
import { buildDemoDataset } from "../scripts/demoDataset.js";
import { analyzeWellnessReportValues } from "../services/wellnessAnalysisService.js";

test("demo has valid linked records, 30 readings per elder and distinct alert scenarios", async () => {
  const rows = buildDemoDataset(new Date("2026-12-06T15:00:00Z"));
  for (const { doc } of rows) await doc.validate();
  const ids = new Set(rows.map(row => String(row.doc._id)));
  for (const { doc } of rows) {
    for (const field of ["elderlyProfileId", "caregiverUserId", "careAssignmentId", "sourceBookingId", "familyUserId", "familyMemberId", "caregiverId", "bookingId", "family", "subscription", "plan", "currentPlan", "createdBy", "userId", "linkedBy", "elderlyId", "recipient"]) {
      if (doc[field]) assert.ok(ids.has(String(doc[field])), `${doc.constructor.modelName}.${field} must resolve`);
    }
  }
  const profiles = rows.filter(row => row.Model.modelName === "ElderlyProfile");
  assert.equal(profiles.length, 2);
  const rules = profiles.map(({ doc }) => {
    const reports = rows.filter(row => row.Model.modelName === "WellnessReport" && row.doc.elderlyProfileId.equals(doc._id)).map(row => row.doc);
    assert.equal(reports.length, 30);
    assert.equal(new Set(reports.map(report => report.visitDate.toISOString())).size, 30);
    assert.equal(analyzeWellnessReportValues(reports.slice(0, 14)).length, 0);
    return analyzeWellnessReportValues(reports.slice(-14)).map(rule => rule.ruleId);
  });
  assert.deepEqual(rules[0], ["repeated-high-blood-pressure"]);
  assert.ok(rules[1].includes("repeated-elevated-blood-sugar"));
  assert.equal(rules[1].length, 4);
});

test("reruns keep fixture IDs stable and active family bookings never share a date", () => {
  const first = buildDemoDataset(new Date("2026-12-06T20:00:00Z"));
  const second = buildDemoDataset(new Date("2026-12-08T10:00:00Z"));
  assert.deepEqual(first.map(row => String(row.doc._id)), second.map(row => String(row.doc._id)));
  const active = first.filter(row => row.Model.modelName === "Booking" && ["accepted", "pending"].includes(row.doc.status));
  assert.equal(new Set(active.map(row => row.doc.startDate.toISOString())).size, active.length);
  assert.ok(active.every(row => row.doc.startDate.getUTCHours() === 0));
  assert.equal(active[0].doc.startDate.toISOString().slice(0, 10), "2026-12-07");
});
