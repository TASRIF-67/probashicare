import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeWellnessReportValues,
  persistWellnessAlerts,
} from "../services/wellnessAnalysisService.js";

const PROFILE = "profile-1";

/**
 * A tiny in-memory stand-in for the WellnessAlert model: just the three queries
 * persistWellnessAlerts makes (by dedupeKey; the open alert of a rule; upsert).
 */
function createStore() {
  const alerts = [];
  let clock = 0;
  const isOpenFor = (filter) => (alert) => String(alert.elderlyProfileId) === String(filter.elderlyProfileId)
    && alert.triggeredRules.includes(filter.triggeredRules)
    && alert.status !== filter.status.$ne;

  return {
    alerts,
    async findOne(filter) {
      return alerts.find((alert) => alert.dedupeKey === filter.dedupeKey) || null;
    },
    async findOneAndUpdate(filter, update) {
      if (filter.triggeredRules) {
        const open = alerts.filter(isOpenFor(filter)).sort((a, b) => b.createdAt - a.createdAt)[0];
        if (!open) return null;
        Object.assign(open, update.$set);
        return open;
      }
      const found = alerts.find((alert) => alert.dedupeKey === filter.dedupeKey);
      if (found) return found;
      clock += 1;
      const created = { _id: `alert-${alerts.length + 1}`, createdAt: clock, ...update.$setOnInsert };
      alerts.push(created);
      return created;
    },
  };
}

const highPressure = (id, systolic = 150) => ({
  _id: id,
  status: "submitted",
  visitDate: new Date(),
  submittedAt: new Date(),
  vitals: { systolic, diastolic: 95 },
});

test("each new report during an ongoing pattern updates the open alert instead of adding another", async () => {
  const store = createStore();

  await persistWellnessAlerts(PROFILE, analyzeWellnessReportValues([highPressure("r1"), highPressure("r2")]), store);
  assert.equal(store.alerts.length, 1);
  assert.equal(store.alerts[0].triggeredRules[0], "repeated-high-blood-pressure");

  await persistWellnessAlerts(PROFILE, analyzeWellnessReportValues([highPressure("r3"), highPressure("r2"), highPressure("r1")]), store);
  assert.equal(store.alerts.length, 1, "still one alert for the one ongoing pattern");
  assert.deepEqual([...store.alerts[0].sourceReportIds].sort(), ["r1", "r2", "r3"], "the new report is added as evidence");
});

test("the same evidence twice changes nothing", async () => {
  const store = createStore();
  const results = analyzeWellnessReportValues([highPressure("r1"), highPressure("r2")]);
  const [first] = await persistWellnessAlerts(PROFILE, results, store);
  const [second] = await persistWellnessAlerts(PROFILE, results, store);
  assert.equal(store.alerts.length, 1);
  assert.equal(first, second);
});

test("an acknowledged pattern stays one alert; a resolved one can be raised again", async () => {
  const store = createStore();
  await persistWellnessAlerts(PROFILE, analyzeWellnessReportValues([highPressure("r1"), highPressure("r2")]), store);

  store.alerts[0].status = "acknowledged";
  await persistWellnessAlerts(PROFILE, analyzeWellnessReportValues([highPressure("r3"), highPressure("r2")]), store);
  assert.equal(store.alerts.length, 1);
  assert.equal(store.alerts[0].status, "acknowledged", "the family's acknowledgement is kept");

  store.alerts[0].status = "resolved";
  await persistWellnessAlerts(PROFILE, analyzeWellnessReportValues([highPressure("r5"), highPressure("r4")]), store);
  assert.equal(store.alerts.length, 2, "a pattern that returns after being resolved is raised again");
  assert.equal(store.alerts[1].status, "active");
});

test("patterns are kept apart per person and per rule", async () => {
  const store = createStore();
  const both = analyzeWellnessReportValues([
    { ...highPressure("r1"), vitals: { systolic: 150, diastolic: 95, bloodSugar: 190 } },
    { ...highPressure("r2"), vitals: { systolic: 148, diastolic: 93, bloodSugar: 185 } },
  ]);
  await persistWellnessAlerts(PROFILE, both, store);
  await persistWellnessAlerts("profile-2", analyzeWellnessReportValues([highPressure("s1"), highPressure("s2")]), store);
  const rules = store.alerts.map((alert) => `${alert.elderlyProfileId}:${alert.triggeredRules[0]}`).sort();
  assert.deepEqual(rules, [
    "profile-1:repeated-elevated-blood-sugar",
    "profile-1:repeated-high-blood-pressure",
    "profile-2:repeated-high-blood-pressure",
  ]);
});
