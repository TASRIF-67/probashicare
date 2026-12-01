import {
  CARE_ZONE_LABEL,
  calendarDateKey,
  careDateKey,
  formatCalendarDate,
  formatCareDate,
  formatCareTime,
} from "../../lib/careTime.js";

/*
 * The status sentence on the family Today page.
 *
 * Rule (audit 08 §3, design spec §5): it is composed ONLY from the newest
 * submitted wellness report for the selected parent. It restates what the
 * caregiver recorded, in a fixed order (mood, meals, medicine, then blood
 * pressure when it was measured), and never infers anything ("all well" is not
 * something a report says). It always carries the report's day and its
 * Bangladesh time. It is never rendered when the report request failed: the
 * caller shows the error state instead and does not call this function.
 *
 * Examples, with "now" = Tue 1 Dec 2026, 9:42 pm in Dhaka:
 *
 *   1. visit 1 Dec, sent 1 Dec 11:40 am by Shahana Akter;
 *      mood good, meal full, medicine all-taken, blood pressure 136/86
 *        kind       "current"
 *        lead       "Last report today, 11:40 am Bangladesh time, from Shahana Akter"
 *        statement  "Mood good. Ate a full meal. All medicines taken. Blood pressure 136/86 mmHg."
 *        attention  []
 *
 *   2. visit 30 Nov, sent 30 Nov 1:20 pm by Sumaiya Khatun;
 *      mood low, meal partial, medicine partially-taken ("Calcium tablet delayed."), no blood pressure
 *        lead       "Last report yesterday, 1:20 pm Bangladesh time, from Sumaiya Khatun"
 *        statement  "Mood low. Ate part of a meal. Some medicines not taken."
 *        attention  [{ label: "Meal", … }, { label: "Medicine", note: "Calcium tablet delayed." }]
 *
 *   3. visit 28 Nov, sent 29 Nov 8:05 am (the caregiver sent it the next morning)
 *        lead       "Last report Sat 28 Nov, sent Sun 29 Nov, 8:05 am Bangladesh time, from Shahana Akter"
 *
 *   4. newest report is for a visit on 24 Nov (more than three days ago)
 *        kind       "stale"
 *        statement  "No report since Tue 24 Nov."
 *        lead       "The last report came on Tue 24 Nov, 1:20 pm Bangladesh time, from Shahana Akter"
 *        previous   "Mood good. Ate a full meal. All medicines taken."   (shown small, as what that report said)
 *
 *   5. no submitted report at all
 *        kind       "none"
 *        statement  "No visit report yet."
 */

const STALE_AFTER_DAYS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

const MOOD_SENTENCES = {
  excellent: "Mood excellent.",
  good: "Mood good.",
  okay: "Mood okay.",
  low: "Mood low.",
  distressed: "Mood distressed.",
};

// "not-applicable" is not restated: nothing about a meal was recorded.
// `tag` is the short status label shown beside the panel title.
const MEAL_SENTENCES = {
  full: { text: "Ate a full meal.", attention: false },
  partial: { text: "Ate part of a meal.", attention: true, tag: "Ate part of the meal" },
  missed: { text: "Missed a meal.", attention: true, tag: "Missed a meal" },
};

// "unknown" is not restated: the caregiver did not record it.
const MEDICINE_SENTENCES = {
  "all-taken": { text: "All medicines taken.", attention: false, tag: "All medicines taken" },
  "partially-taken": { text: "Some medicines not taken.", attention: true, tag: "Missed a medicine" },
  missed: { text: "Medicines missed.", attention: true, tag: "Medicines missed" },
  "not-scheduled": { text: "No medicines were due.", attention: false },
};

/**
 * Whole days between two calendar keys ("YYYY-MM-DD").
 * @param {string} fromKey - Earlier day.
 * @param {string} toKey - Later day.
 * @returns {number} Days from one to the other; NaN when either is missing.
 * @sideEffects None.
 */
function daysBetween(fromKey, toKey) {
  if (!fromKey || !toKey) {
    return Number.NaN;
  }

  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / DAY_MS);
}

/**
 * Restates the recorded fields of one report as short sentences, in the fixed order.
 * @param {object} report - Submitted wellness report.
 * @returns {{key: string, text: string, attention: boolean, label?: string, tag?: string, note?: string}[]} One entry per recorded field.
 * @sideEffects None.
 */
export function describeReportFields(report) {
  const parts = [];
  const mood = MOOD_SENTENCES[report?.mood];
  const meal = MEAL_SENTENCES[report?.mealStatus];
  const medicine = MEDICINE_SENTENCES[report?.medicineIntakeStatus];
  const systolic = report?.vitals?.systolic;
  const diastolic = report?.vitals?.diastolic;

  if (mood) {
    parts.push({ key: "mood", text: mood, attention: false });
  }

  if (meal) {
    parts.push({
      key: "meal",
      text: meal.text,
      attention: meal.attention,
      label: "Meal",
      tag: meal.tag || "",
      note: String(report.mealNotes || "").trim(),
    });
  }

  if (medicine) {
    parts.push({
      key: "medicine",
      text: medicine.text,
      attention: medicine.attention,
      label: "Medicine",
      tag: medicine.tag || "",
      note: String(report.medicineNotes || "").trim(),
    });
  }

  if (Number.isFinite(systolic) && Number.isFinite(diastolic)) {
    parts.push({ key: "bloodPressure", text: `Blood pressure ${systolic}/${diastolic} mmHg.`, attention: false });
  }

  return parts;
}

/**
 * Composes the Today status from the newest submitted report.
 *
 * @param {object|null|undefined} report - The newest submitted report for the selected parent, or nothing when there is none.
 * @param {Date} [now] - The moment the page was loaded.
 * @returns {{
 *   kind: "none"|"stale"|"current",
 *   lead: string,
 *   statement: string,
 *   previous: string,
 *   attention: {key: string, label: string, text: string, note: string}[],
 *   tags: {tone: "attention"|"success", label: string}[],
 *   signature: string,
 * }} `statement` is the sentence; `lead` and `signature` both say when the report came and from whom (as a sentence, and as "Name · today, 11:40 am Bangladesh time"); `previous` (stale only) is what the old report said; `attention` lists a missed or partial meal or medicine, with the caregiver's own note when there is one; `tags` are the short status labels ("All medicines taken", "Missed a medicine", "Ate part of the meal").
 * @sideEffects None.
 */
export function composeStatus(report, now = new Date()) {
  if (!report) {
    return { kind: "none", lead: "", statement: "No visit report yet.", previous: "", attention: [], tags: [], signature: "" };
  }

  const todayKey = careDateKey(now);
  const visitKey = calendarDateKey(report.visitDate) || careDateKey(report.submittedAt);
  const sentKey = careDateKey(report.submittedAt);
  const age = daysBetween(visitKey, todayKey);
  const visitDay = report.visitDate ? formatCalendarDate(report.visitDate) : formatCareDate(report.submittedAt);
  const sentTime = report.submittedAt ? `${formatCareTime(report.submittedAt)} ${CARE_ZONE_LABEL}` : "";
  const author = report.caregiver?.name || "";
  const from = author ? `, from ${author}` : "";
  const parts = describeReportFields(report);
  const restated = parts.map((part) => part.text).join(" ");

  // "today" only when the visit itself was today in Dhaka.
  let day = visitDay;

  if (age === 0) {
    day = "today";
  } else if (age === 1) {
    day = "yesterday";
  }

  let when = day;

  if (sentTime) {
    // A report sent on a later day than its visit says so, so the time is not misread.
    when += sentKey && sentKey !== visitKey ? `, sent ${formatCareDate(report.submittedAt)}, ${sentTime}` : `, ${sentTime}`;
  }

  if (Number.isFinite(age) && age > STALE_AFTER_DAYS) {
    const lastWhen = sentTime && sentKey === visitKey ? `${visitDay}, ${sentTime}` : visitDay;

    return {
      kind: "stale",
      lead: `The last report came on ${lastWhen}${from}`,
      statement: `No report since ${visitDay}.`,
      previous: restated,
      attention: [],
      tags: [{ tone: "attention", label: "No recent report" }],
      signature: [author, lastWhen].filter(Boolean).join(" \u00B7 "),
    };
  }

  // The status label beside the title: what was missed or partial comes first;
  // "All medicines taken" is said only when nothing needs a look.
  const needsLook = parts.filter((part) => part.attention);
  const tags = [...needsLook]
    .sort((left, right) => Number(right.key === "medicine") - Number(left.key === "medicine"))
    .map((part) => ({ tone: "attention", label: part.tag }));
  const medicine = parts.find((part) => part.key === "medicine");

  if (tags.length === 0 && medicine?.tag) {
    tags.push({ tone: "success", label: medicine.tag });
  }

  return {
    kind: "current",
    lead: `Last report ${when}${from}`,
    statement: restated || "The report was sent without mood, meal or medicine details.",
    previous: "",
    attention: needsLook.map((part) => ({ key: part.key, label: part.label, text: part.text, note: part.note || "" })),
    tags,
    signature: [author, when].filter(Boolean).join(" \u00B7 "),
  };
}
