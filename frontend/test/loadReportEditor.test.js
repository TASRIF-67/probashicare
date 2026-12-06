import assert from "node:assert/strict";
import test from "node:test";
import { loadReportEditor } from "../src/components/wellness/loadReportEditor.js";

test("draft lookup starts before the assignments request finishes", async () => {
  let release;
  const assignments = new Promise(resolve => { release = resolve; });
  let draftsStarted = false;
  const pending = loadReportEditor({
    listAssignments: () => assignments,
    listMyReports: async () => { draftsStarted = true; return { reports: [{ _id: "draft" }] }; },
  }, { checkDrafts: true });
  assert.equal(draftsStarted, true);
  release({ assignments: ["assignment"] });
  const result = await pending;
  assert.deepEqual(result.assignmentData.assignments, ["assignment"]);
  assert.equal(result.draftData.reports[0]._id, "draft");
});

test("editing loads the report alongside assignments and skips the draft search", async () => {
  let release;
  let requestedReport;
  const pending = loadReportEditor({
    listAssignments: () => new Promise(resolve => { release = resolve; }),
    getReport: async id => { requestedReport = id; return { report: { _id: id } }; },
  }, { reportId: "draft", checkDrafts: false });
  assert.equal(requestedReport, "draft");
  release({ assignments: [] });
  assert.equal((await pending).reportData.report._id, "draft");
});

test("an optional draft search failure does not block the form", async () => {
  const result = await loadReportEditor({
    listAssignments: async () => ({ assignments: [] }),
    listMyReports: async () => { throw new Error("Unavailable"); },
  }, { checkDrafts: true });
  assert.equal(result.draftData, null);
});

test("required assignment and report errors still surface to the editor", async () => {
  await assert.rejects(loadReportEditor({
    listAssignments: async () => { throw new Error("Unauthorized"); },
  }, {}), /Unauthorized/);
  await assert.rejects(loadReportEditor({
    listAssignments: async () => ({ assignments: [] }),
    getReport: async () => { throw new Error("Not found"); },
  }, { reportId: "missing" }), /Not found/);
});
