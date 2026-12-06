/** Load independent editor requests together, retaining the optional draft-check fallback. */
export async function loadReportEditor(service, { reportId, checkDrafts }) {
  const results = await Promise.allSettled([
    service.listAssignments(),
    reportId ? service.getReport(reportId) : Promise.resolve({ report: null }),
    checkDrafts ? service.listMyReports({ status: "draft", page: 1, limit: 20 }) : Promise.resolve(null),
  ]);
  const [assignments, report, drafts] = results;
  if (assignments.status === "rejected") throw assignments.reason;
  if (report.status === "rejected") throw report.reason;
  return {
    assignmentData: assignments.value,
    reportData: report.value,
    draftData: drafts.status === "fulfilled" ? drafts.value : null,
  };
}
