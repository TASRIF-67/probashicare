import { HttpError, buildPagination, byNewest, created, isObjectId, readStrictPagination, slicePage } from "../http.js";
import { createId, nowIso } from "../store.js";
import { requireApplication } from "./caregivers.js";
import {
  createNotificationsForUsers,
  familyRecipientIds,
  findElderlyProfile,
  findUser,
  listReportableAssignments,
  requireEntitlement,
  requireFamilyProfile,
  requireReportableAssignment,
} from "./shared.js";

const REPORT_STATUSES = ["draft", "submitted"];
const MOOD_OPTIONS = ["excellent", "good", "okay", "low", "distressed"];
const MEAL_STATUSES = ["full", "partial", "missed", "not-applicable"];
const MEDICINE_STATUSES = ["all-taken", "partially-taken", "missed", "not-scheduled", "unknown"];
const BLOOD_SUGAR_CONTEXTS = ["fasting", "before-meal", "after-meal", "random", "unknown"];
const ALERT_RULES = { highSystolic: 140, highDiastolic: 90, highSugar: 180, repeatedCount: 2, recentReportLimit: 14 };

// ───────────────────────────── Reports ─────────────────────────────

function optionalNumber(value) {
  if (value === "" || value == null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : Number.NaN;
}

function optionalDate(value, field, errors) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    errors[field] = "Enter a valid date and time.";
    return null;
  }
  return date.toISOString();
}

function validateReportPayload(body = {}, { isSubmission = false } = {}) {
  const errors = {};
  const vitalsInput = body.vitals && typeof body.vitals === "object" ? body.vitals : {};
  const normalized = {
    careAssignmentId: String(body.careAssignmentId || "").trim(),
    elderlyProfileId: String(body.elderlyProfileId || "").trim(),
    visitDate: optionalDate(body.visitDate, "visitDate", errors),
    checkInAt: optionalDate(body.checkInAt, "checkInAt", errors),
    checkOutAt: optionalDate(body.checkOutAt, "checkOutAt", errors),
    mood: body.mood || null,
    mealStatus: body.mealStatus || null,
    mealNotes: String(body.mealNotes || "").trim(),
    medicineIntakeStatus: body.medicineIntakeStatus || null,
    medicineNotes: String(body.medicineNotes || "").trim(),
    vitals: {
      systolic: optionalNumber(vitalsInput.systolic),
      diastolic: optionalNumber(vitalsInput.diastolic),
      bloodSugar: optionalNumber(vitalsInput.bloodSugar),
      bloodSugarContext: vitalsInput.bloodSugarContext || "unknown",
      weightKg: optionalNumber(vitalsInput.weightKg),
      measuredAt: optionalDate(vitalsInput.measuredAt, "vitals.measuredAt", errors),
    },
    exerciseDurationMinutes: optionalNumber(body.exerciseDurationMinutes),
    observations: String(body.observations || "").trim(),
    caregiverNotes: String(body.caregiverNotes || "").trim(),
    nextVisitDate: optionalDate(body.nextVisitDate, "nextVisitDate", errors),
  };

  if (!normalized.careAssignmentId) errors.careAssignmentId = "Choose an assigned visit.";
  if (!normalized.elderlyProfileId) errors.elderlyProfileId = "Choose an elderly profile.";
  if (!normalized.visitDate) errors.visitDate = errors.visitDate || "Visit date is required.";
  if (normalized.mood && !MOOD_OPTIONS.includes(normalized.mood)) errors.mood = "Choose a valid mood.";
  if (normalized.mealStatus && !MEAL_STATUSES.includes(normalized.mealStatus)) errors.mealStatus = "Choose a valid meal status.";
  if (normalized.medicineIntakeStatus && !MEDICINE_STATUSES.includes(normalized.medicineIntakeStatus)) {
    errors.medicineIntakeStatus = "Choose a valid medicine status.";
  }
  if (!BLOOD_SUGAR_CONTEXTS.includes(normalized.vitals.bloodSugarContext)) {
    errors["vitals.bloodSugarContext"] = "Choose a valid blood sugar context.";
  }

  const numericRules = [
    ["vitals.systolic", normalized.vitals.systolic, 50, 260],
    ["vitals.diastolic", normalized.vitals.diastolic, 30, 180],
    ["vitals.bloodSugar", normalized.vitals.bloodSugar, 20, 600],
    ["vitals.weightKg", normalized.vitals.weightKg, 20, 300],
    ["exerciseDurationMinutes", normalized.exerciseDurationMinutes, 0, 600],
  ];
  for (const [field, value, minimum, maximum] of numericRules) {
    if (value != null && (!Number.isFinite(value) || value < minimum || value > maximum)) {
      errors[field] = "Enter a value between " + minimum + " and " + maximum + ".";
    }
  }

  const hasSystolic = normalized.vitals.systolic != null;
  const hasDiastolic = normalized.vitals.diastolic != null;
  if (hasSystolic !== hasDiastolic) {
    errors[hasSystolic ? "vitals.diastolic" : "vitals.systolic"] = "Record both blood pressure values together.";
  }
  const hasVitals = [normalized.vitals.systolic, normalized.vitals.bloodSugar, normalized.vitals.weightKg].some((value) => value != null);
  if (hasVitals && !normalized.vitals.measuredAt) errors["vitals.measuredAt"] = "Add the time when the vitals were measured.";
  if (normalized.vitals.bloodSugar != null && !vitalsInput.bloodSugarContext) {
    errors["vitals.bloodSugarContext"] = "Choose when blood sugar was measured.";
  }
  if (normalized.checkInAt && normalized.checkOutAt && normalized.checkOutAt <= normalized.checkInAt) {
    errors.checkOutAt = "Check-out time must be after check-in time.";
  }
  const lengthRules = [
    ["mealNotes", normalized.mealNotes, 500],
    ["medicineNotes", normalized.medicineNotes, 500],
    ["observations", normalized.observations, 2000],
    ["caregiverNotes", normalized.caregiverNotes, 1500],
  ];
  for (const [field, value, maximum] of lengthRules) {
    if (value.length > maximum) errors[field] = "Use " + maximum + " characters or fewer.";
  }

  if (isSubmission) {
    if (!normalized.checkInAt) errors.checkInAt = "Check-in time is required before submission.";
    if (!normalized.mood) errors.mood = "Mood is required before submission.";
    if (!normalized.mealStatus) errors.mealStatus = "Meal status is required before submission.";
    if (!normalized.medicineIntakeStatus) errors.medicineIntakeStatus = "Medicine status is required before submission.";
    if (!normalized.observations) errors.observations = "Add a brief health observation.";
  }

  if (Object.keys(errors).length) throw new HttpError(422, "Please correct the wellness report.", errors);
  return normalized;
}

/** Mirrors `toWellnessReportResponse` with its populated caregiver and elder summaries. */
function toReportResponse(db, report) {
  const caregiver = findUser(db, report.caregiverUserId);
  const elderly = findElderlyProfile(db, report.elderlyProfileId);
  return {
    ...report,
    caregiver: caregiver ? { id: caregiver._id, name: caregiver.name } : null,
    elderly: elderly
      ? {
          id: elderly._id,
          fullName: elderly.personalInformation?.fullName,
          preferredName: elderly.personalInformation?.preferredName,
          profilePhotoUrl: elderly.profilePhotoUrl,
        }
      : null,
  };
}

function listAssignments({ db, user }) {
  requireApplication(db, user, ["approved"]);
  const assignments = listReportableAssignments(db, user._id).map(({ assignment, profile }) => ({
    id: assignment._id,
    elderlyProfileId: profile._id,
    elderly: {
      id: profile._id,
      fullName: profile.personalInformation.fullName,
      preferredName: profile.personalInformation.preferredName,
      profilePhotoUrl: profile.profilePhotoUrl,
    },
    assignmentType: assignment.assignmentType,
    startsAt: assignment.startsAt,
    endsAt: assignment.endsAt,
    status: assignment.status,
  }));
  return { assignments, count: assignments.length };
}

function createReport({ db, user, body }) {
  requireApplication(db, user, ["approved"]);
  const values = validateReportPayload(body);
  requireReportableAssignment(db, { assignmentId: values.careAssignmentId, caregiverUserId: user._id, elderlyProfileId: values.elderlyProfileId });
  const timestamp = nowIso();
  const report = { _id: createId(), ...values, caregiverUserId: user._id, status: "draft", submittedAt: null, createdAt: timestamp, updatedAt: timestamp };
  db.wellnessReports.push(report);
  return created({ report: toReportResponse(db, report), message: "Wellness report draft created." });
}

function findEditableReport(db, user, reportId) {
  if (!isObjectId(reportId)) throw new HttpError(404, "Wellness report not found.");
  const report = db.wellnessReports.find((entry) => entry._id === reportId && entry.caregiverUserId === user._id && entry.status === "draft");
  if (!report) throw new HttpError(404, "Editable wellness report not found.");
  return report;
}

function updateDraft({ db, user, params, body }) {
  requireApplication(db, user, ["approved"]);
  const report = findEditableReport(db, user, params.reportId);
  const values = validateReportPayload(body);
  requireReportableAssignment(db, { assignmentId: values.careAssignmentId, caregiverUserId: user._id, elderlyProfileId: values.elderlyProfileId });
  Object.assign(report, values, { updatedAt: nowIso() });
  return { report: toReportResponse(db, report), message: "Wellness report draft saved." };
}

function submitReport({ db, user, params }) {
  requireApplication(db, user, ["approved"]);
  const report = findEditableReport(db, user, params.reportId);
  const values = validateReportPayload(report, { isSubmission: true });
  requireReportableAssignment(db, { assignmentId: values.careAssignmentId, caregiverUserId: user._id, elderlyProfileId: values.elderlyProfileId });
  Object.assign(report, values, { status: "submitted", submittedAt: nowIso(), updatedAt: nowIso() });

  createNotificationsForUsers(db, {
    recipientUserIds: familyRecipientIds(db, report.elderlyProfileId),
    actorUserId: user._id,
    type: "wellness-report-submitted",
    priority: "important",
    title: "New visit report",
    message: "A caregiver sent a new visit report.",
    actionPath: "/elderly-profiles/" + report.elderlyProfileId + "/wellness-reports/" + report._id,
    relatedEntityType: "wellness-report",
    relatedEntityId: report._id,
    eventKey: "wellness-report:" + report._id + ":submitted",
  });
  analyzeAndCreateAlerts(db, report.elderlyProfileId);
  return { report: toReportResponse(db, report), message: "Wellness report submitted." };
}

function listMyReports({ db, user, query }) {
  requireApplication(db, user, ["approved"]);
  const pagination = readStrictPagination(query, 10, 50);
  if (query.status && !REPORT_STATUSES.includes(query.status)) throw new HttpError(422, "Status must be draft or submitted.");
  const reports = db.wellnessReports
    .filter((report) => report.caregiverUserId === user._id && (!query.status || report.status === query.status))
    .sort((left, right) => new Date(right.visitDate) - new Date(left.visitDate) || new Date(right.createdAt) - new Date(left.createdAt));
  return {
    reports: slicePage(reports, pagination).map((report) => toReportResponse(db, report)),
    pagination: buildPagination(pagination.page, pagination.limit, reports.length),
  };
}

function getReport({ db, user, params }) {
  const notFound = new HttpError(404, "Wellness report not found.");
  const report = isObjectId(params.reportId) ? db.wellnessReports.find((entry) => entry._id === params.reportId) : null;
  if (!report) throw notFound;
  if (user.role === "caregiver") {
    if (report.caregiverUserId !== user._id) throw notFound;
  } else if (user.role === "family" && report.status === "submitted") {
    requireFamilyProfile(db, user, report.elderlyProfileId);
  } else {
    throw notFound;
  }
  return { report: toReportResponse(db, report) };
}

function submittedReportsFor(db, profileId) {
  return db.wellnessReports
    .filter((report) => report.elderlyProfileId === profileId && report.status === "submitted")
    .sort((left, right) => new Date(right.visitDate) - new Date(left.visitDate) || new Date(right.submittedAt) - new Date(left.submittedAt));
}

function listElderlyReports({ db, user, params, query }) {
  const pagination = readStrictPagination(query, 10, 50);
  requireFamilyProfile(db, user, params.profileId);
  const reports = submittedReportsFor(db, params.profileId);
  return {
    reports: slicePage(reports, pagination).map((report) => toReportResponse(db, report)),
    pagination: buildPagination(pagination.page, pagination.limit, reports.length),
  };
}

function getVitalsTrends({ db, user, params, query }) {
  requireEntitlement(db, user, "advanced_vitals");
  requireFamilyProfile(db, user, params.profileId);
  const to = query.to ? new Date(query.to) : new Date();
  const from = query.from ? new Date(query.from) : new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
    throw new HttpError(422, "Choose a valid vitals date range.");
  }
  if (to.getTime() - from.getTime() > 365 * 24 * 60 * 60 * 1000) {
    throw new HttpError(422, "Vitals date range cannot exceed 365 days.");
  }
  const points = submittedReportsFor(db, params.profileId)
    .filter((report) => {
      const visit = new Date(report.visitDate);
      const { systolic, bloodSugar, weightKg } = report.vitals || {};
      return visit >= from && visit <= to && (systolic != null || bloodSugar != null || weightKg != null);
    })
    .sort((left, right) => new Date(left.visitDate) - new Date(right.visitDate))
    .map((report) => ({ reportId: report._id, visitDate: report.visitDate, ...report.vitals }));
  return { from: from.toISOString(), to: to.toISOString(), points };
}

// ───────────────────────────── Alerts ─────────────────────────────

/** A compact stand-in for the backend rule engine so a submitted report can raise a new alert. */
function analyzeAndCreateAlerts(db, profileId) {
  const recent = submittedReportsFor(db, profileId).slice(0, ALERT_RULES.recentReportLimit);
  const candidates = [];

  const highPressure = recent.filter(
    (report) => report.vitals?.systolic >= ALERT_RULES.highSystolic || report.vitals?.diastolic >= ALERT_RULES.highDiastolic,
  );
  if (highPressure.length >= ALERT_RULES.repeatedCount) {
    candidates.push({
      rule: "repeated-high-blood-pressure",
      category: "blood_pressure",
      severity: "high",
      title: "Repeated elevated blood-pressure readings",
      message: "Multiple recent reports contain elevated blood-pressure readings.",
      reports: highPressure,
      detectedValues: {
        unit: "mmHg",
        readings: highPressure.map((report) => ({ reportId: report._id, visitDate: report.visitDate, systolic: report.vitals.systolic, diastolic: report.vitals.diastolic })),
      },
    });
  }
  const highSugar = recent.filter((report) => report.vitals?.bloodSugar >= ALERT_RULES.highSugar);
  if (highSugar.length >= ALERT_RULES.repeatedCount) {
    candidates.push({
      rule: "repeated-high-blood-sugar",
      category: "blood_sugar",
      severity: "medium",
      title: "Repeated elevated blood-sugar readings",
      message: "Multiple recent reports contain elevated blood-sugar readings.",
      reports: highSugar,
      detectedValues: {
        unit: "mg/dL",
        readings: highSugar.map((report) => ({ reportId: report._id, visitDate: report.visitDate, bloodSugar: report.vitals.bloodSugar })),
      },
    });
  }
  const lowMood = recent.filter((report) => ["low", "distressed"].includes(report.mood));
  if (lowMood.length >= ALERT_RULES.repeatedCount) {
    candidates.push({
      rule: "repeated-low-mood",
      category: "mood",
      severity: "medium",
      title: "Repeated low mood",
      message: "More than one recent report recorded a low mood.",
      reports: lowMood,
      detectedValues: { count: lowMood.length },
    });
  }

  for (const candidate of candidates) {
    const sourceReportIds = candidate.reports.map((report) => report._id);
    const dedupeKey = profileId + ":" + candidate.rule + ":" + sourceReportIds.join(",");
    if (db.wellnessAlerts.some((alert) => alert.dedupeKey === dedupeKey)) continue;
    // A pattern that is still open (active or acknowledged) for this person takes the new
    // evidence instead of being raised a second time; only a resolved pattern can be raised
    // again. Proposed for the backend too (findings, 2026-12-02): today
    // `wellnessAnalysisService` keys alerts by the exact set of source reports, so each new
    // report while a pattern lasts would add a duplicate alert.
    const open = db.wellnessAlerts.find(
      (alert) => alert.elderlyProfileId === profileId && alert.status !== "resolved" && (alert.triggeredRules || []).includes(candidate.rule),
    );
    if (open) {
      Object.assign(open, { sourceReportIds, detectedValues: candidate.detectedValues, dedupeKey, updatedAt: nowIso() });
      continue;
    }
    const timestamp = nowIso();
    db.wellnessAlerts.push({
      _id: createId(),
      elderlyProfileId: profileId,
      sourceReportIds,
      category: candidate.category,
      severity: candidate.severity,
      title: candidate.title,
      message: candidate.message,
      detectedValues: candidate.detectedValues,
      triggeredRules: [candidate.rule],
      dedupeKey,
      status: "active",
      acknowledgedBy: null,
      acknowledgedAt: null,
      resolvedBy: null,
      resolvedAt: null,
      resolutionNote: "",
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }
}

/** Mirrors `.populate("sourceReportIds", "visitDate submittedAt")`. */
function toAlertResponse(db, alert) {
  return {
    ...alert,
    sourceReportIds: alert.sourceReportIds
      .map((reportId) => db.wellnessReports.find((report) => report._id === reportId))
      .filter(Boolean)
      .map((report) => ({ _id: report._id, visitDate: report.visitDate, submittedAt: report.submittedAt })),
  };
}

function requireAlertsAccess(db, user) {
  requireEntitlement(db, user, "wellness_early_alerts");
}

function listAlerts({ db, user, params, query }) {
  requireAlertsAccess(db, user);
  if (!isObjectId(params.profileId)) throw new HttpError(404, "Requested record not found.");
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 3);
  if (!Number.isInteger(page) || page < 1) throw new HttpError(422, "Page must be a positive integer.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new HttpError(422, "Limit must be between 1 and 50.");
  requireFamilyProfile(db, user, params.profileId);

  const forProfile = db.wellnessAlerts.filter((alert) => alert.elderlyProfileId === params.profileId);
  const filtered = forProfile
    .filter((alert) => ["status", "severity", "category"].every((name) => !query[name] || alert[name] === query[name]))
    .sort(byNewest());
  const open = forProfile.filter((alert) => alert.status !== "resolved");
  const severitySummary = { low: 0, medium: 0, high: 0 };
  for (const alert of open) severitySummary[alert.severity] += 1;

  const alerts = filtered.slice((page - 1) * limit, page * limit).map((alert) => toAlertResponse(db, alert));
  return {
    alerts,
    count: alerts.length,
    pagination: buildPagination(page, limit, filtered.length),
    activeCount: open.length,
    severitySummary,
  };
}

function findAuthorizedAlert(db, user, alertId) {
  const alert = isObjectId(alertId) ? db.wellnessAlerts.find((entry) => entry._id === alertId) : null;
  if (!alert) throw new HttpError(404, "Wellness alert not found.");
  requireFamilyProfile(db, user, alert.elderlyProfileId);
  return alert;
}

function getAlert({ db, user, params }) {
  requireAlertsAccess(db, user);
  return { alert: toAlertResponse(db, findAuthorizedAlert(db, user, params.alertId)) };
}

function acknowledgeAlert({ db, user, params }) {
  requireAlertsAccess(db, user);
  const alert = findAuthorizedAlert(db, user, params.alertId);
  if (alert.status !== "active") throw new HttpError(409, "Only an active alert can be acknowledged.");
  Object.assign(alert, { status: "acknowledged", acknowledgedBy: user._id, acknowledgedAt: nowIso(), updatedAt: nowIso() });
  return { alert: toAlertResponse(db, alert), message: "Wellness alert acknowledged." };
}

function resolveAlert({ db, user, params, body }) {
  requireAlertsAccess(db, user);
  const resolutionNote = String(body?.resolutionNote || "").trim();
  if (resolutionNote.length > 1000) throw new HttpError(422, "Resolution note cannot exceed 1000 characters.");
  const alert = findAuthorizedAlert(db, user, params.alertId);
  if (!["active", "acknowledged"].includes(alert.status)) throw new HttpError(409, "This wellness alert is already resolved.");
  Object.assign(alert, { status: "resolved", resolvedBy: user._id, resolvedAt: nowIso(), resolutionNote, updatedAt: nowIso() });
  return { alert: toAlertResponse(db, alert), message: "Wellness alert resolved." };
}

// ───────────────────────────── Insights ─────────────────────────────

function latestInsightFor(db, profileId) {
  return db.wellnessInsights
    .filter((insight) => insight.elderlyProfileId === profileId)
    .sort(byNewest("generatedAt"))[0] || null;
}

function getLatestInsight({ db, user, params }) {
  requireEntitlement(db, user, "wellness_ai_summary");
  requireFamilyProfile(db, user, params.profileId);
  return { insight: latestInsightFor(db, params.profileId) };
}

function average(values) {
  const present = values.filter((value) => value != null);
  return present.length ? Math.round(present.reduce((sum, value) => sum + value, 0) / present.length) : null;
}

/** Sample text standing in for the Gemini summary; built from the submitted reports so it stays plausible. */
function composeInsight(profile, reports) {
  const name = profile.personalInformation.fullName;
  const systolic = average(reports.map((report) => report.vitals?.systolic));
  const diastolic = average(reports.map((report) => report.vitals?.diastolic));
  const sugar = average(reports.map((report) => report.vitals?.bloodSugar));
  const missed = reports.filter((report) => ["missed", "partially-taken"].includes(report.medicineIntakeStatus)).length;
  const lowMood = reports.filter((report) => ["low", "distressed"].includes(report.mood)).length;
  const fullMeals = reports.filter((report) => report.mealStatus === "full").length;

  const highlights = [];
  if (systolic) highlights.push("Average blood pressure across the period was about " + systolic + "/" + diastolic + " mmHg.");
  if (sugar) highlights.push("Average recorded blood sugar was about " + sugar + " mg/dL.");
  highlights.push(fullMeals + " of " + reports.length + " visits recorded a full meal.");
  if (missed) highlights.push(missed + " visit" + (missed === 1 ? "" : "s") + " recorded missed or partially taken medicine.");
  if (lowMood) highlights.push("Low mood was noted on " + lowMood + " visit" + (lowMood === 1 ? "" : "s") + ".");

  return {
    summary:
      "This sample summary covers " + reports.length + " submitted wellness reports for " + name +
      ". Daily routines were largely maintained, with caregivers recording meals, medicines, and vitals on each visit." +
      (systolic >= 140 ? " Blood pressure has trended above the usual target and is worth raising with the doctor." : " Recorded vitals stayed within a steady range.") +
      (lowMood ? " Mood dipped on some visits and improved with company and activity." : ""),
    highlights: highlights.slice(0, 5),
    recommendedFollowUp:
      systolic >= 140
        ? "Share the recent readings with the treating doctor and keep logging blood pressure at every visit."
        : "Continue the current routine and review the next set of reports in two weeks.",
  };
}

function generateInsight({ db, user, params }) {
  requireEntitlement(db, user, "wellness_ai_summary");
  const { profile } = requireFamilyProfile(db, user, params.profileId);
  const reports = submittedReportsFor(db, params.profileId).slice(0, ALERT_RULES.recentReportLimit).reverse();
  if (!reports.length) throw new HttpError(422, "A submitted wellness report is required.");

  const reportSignature = reports.map((report) => report._id).join(",");
  const existing = latestInsightFor(db, params.profileId);
  if (existing && existing.reportSignature === reportSignature) {
    return { insight: existing, generatedBy: existing.generatedBy, reused: true };
  }

  const timestamp = nowIso();
  const insight = {
    _id: createId(),
    elderlyProfileId: params.profileId,
    reportIds: reports.map((report) => report._id),
    reportSignature,
    periodStart: reports[0].visitDate,
    periodEnd: reports.at(-1).visitDate,
    ...composeInsight(profile, reports),
    generatedBy: "gemini",
    generatedAt: timestamp,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  db.wellnessInsights.push(insight);
  return { insight, generatedBy: insight.generatedBy, reused: false };
}

const family = { roles: ["family"] };
const caregiver = { roles: ["caregiver"] };

export const wellnessRoutes = [
  ["GET", "/wellness-reports/assignments", listAssignments, caregiver],
  ["GET", "/wellness-reports/mine", listMyReports, caregiver],
  ["POST", "/wellness-reports", createReport, caregiver],
  ["GET", "/wellness-reports/elderly/:profileId/vitals", getVitalsTrends, family],
  ["GET", "/wellness-reports/elderly/:profileId", listElderlyReports, family],
  ["POST", "/wellness-reports/:reportId/submit", submitReport, caregiver],
  ["PUT", "/wellness-reports/:reportId", updateDraft, caregiver],
  ["GET", "/wellness-reports/:reportId", getReport, { roles: ["family", "caregiver"] }],
  ["GET", "/elderly-profiles/:profileId/wellness-alerts", listAlerts, family],
  ["GET", "/wellness-alerts/:alertId", getAlert, family],
  ["PATCH", "/wellness-alerts/:alertId/acknowledge", acknowledgeAlert, family],
  ["PATCH", "/wellness-alerts/:alertId/resolve", resolveAlert, family],
  ["GET", "/elderly-profiles/:profileId/wellness-insights/latest", getLatestInsight, family],
  ["POST", "/elderly-profiles/:profileId/wellness-insights/generate", generateInsight, family],
];
