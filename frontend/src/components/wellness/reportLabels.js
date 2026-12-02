/*
 * Words for a visit report — one vocabulary for the form the caregiver fills
 * in and the letter the family reads, so what is tapped is what is read.
 *
 * Every stored value is mapped to a label explicitly. Nothing here title-cases:
 * units stay exactly "mmHg", "mg/dL" and "kg".
 */
import { getStatusLabel } from "../../lib/statusMap.js";
import { personName } from "../../lib/personName.js";

export const UNIT_PRESSURE = "mmHg";
export const UNIT_SUGAR = "mg/dL";
export const UNIT_WEIGHT = "kg";

export const MOODS = ["excellent", "good", "okay", "low", "distressed"];
export const MEAL_STATUSES = ["full", "partial", "missed", "not-applicable"];
export const MEDICINE_STATUSES = ["all-taken", "partially-taken", "missed", "not-scheduled", "unknown"];
export const BLOOD_SUGAR_CONTEXTS = ["fasting", "before-meal", "after-meal", "random", "unknown"];

const SUGAR_CONTEXT_LABELS = {
  fasting: "Fasting",
  "before-meal": "Before a meal",
  "after-meal": "After a meal",
  random: "Random",
  unknown: "Not sure",
};

const ASSIGNMENT_TYPE_LABELS = {
  "long-term": "Long-term care",
  scheduled: "Scheduled visits",
  "one-time": "One visit",
};

/** @param {string} value @returns {string} "Good", "Low" … or "" when not recorded. */
export function moodLabel(value) {
  return value ? getStatusLabel("mood", value) : "";
}

/** @param {string} value @returns {string} "Full meal", "Ate part" … or "". */
export function mealLabel(value) {
  return value ? getStatusLabel("meal", value) : "";
}

/** @param {string} value @returns {string} "All taken", "Some taken" … or "". */
export function medicineLabel(value) {
  return value ? getStatusLabel("medicine", value) : "";
}

/**
 * When a blood-sugar reading was taken, in words.
 * @param {string} value - Stored context.
 * @param {{sentence?: boolean}} [options] - `sentence` gives the lower-case form used after a number.
 * @returns {string} Label, or "" for a missing or unknown context in a sentence.
 */
export function sugarContextLabel(value, { sentence = false } = {}) {
  if (!value || (sentence && value === "unknown")) {
    return "";
  }

  const label = SUGAR_CONTEXT_LABELS[value] || "";
  return sentence ? label.charAt(0).toLowerCase() + label.slice(1) : label;
}

/** Chip options for the form, in the stored order. */
export const MOOD_OPTIONS = MOODS.map((value) => ({ value, label: moodLabel(value) }));
export const MEAL_OPTIONS = MEAL_STATUSES.map((value) => ({ value, label: mealLabel(value) }));
export const MEDICINE_OPTIONS = MEDICINE_STATUSES.map((value) => ({ value, label: medicineLabel(value) }));
export const SUGAR_CONTEXT_OPTIONS = BLOOD_SUGAR_CONTEXTS.map((value) => ({ value, label: sugarContextLabel(value) }));

/** @param {unknown} value @returns {boolean} True for a recorded number (0 counts; "" and null do not). */
export function hasNumber(value) {
  return value !== "" && value !== null && value !== undefined && Number.isFinite(Number(value));
}

/**
 * Blood pressure as the family reads it.
 * @param {{systolic?: unknown, diastolic?: unknown}|null|undefined} vitals - Readings.
 * @param {{unit?: boolean}} [options] - `unit: false` leaves the unit off (table cells under a unit header).
 * @returns {string} "128/82 mmHg", or "" when not recorded.
 */
export function formatBloodPressure(vitals, { unit = true } = {}) {
  if (!vitals || !hasNumber(vitals.systolic) || !hasNumber(vitals.diastolic)) {
    return "";
  }

  const figures = `${Number(vitals.systolic)}/${Number(vitals.diastolic)}`;
  return unit ? `${figures} ${UNIT_PRESSURE}` : figures;
}

/** @param {object|null|undefined} vitals @returns {string} "134 mg/dL", or "". */
export function formatBloodSugar(vitals) {
  return vitals && hasNumber(vitals.bloodSugar) ? `${Number(vitals.bloodSugar)} ${UNIT_SUGAR}` : "";
}

/** @param {object|null|undefined} vitals @returns {string} "69.3 kg", or "". */
export function formatWeight(vitals) {
  return vitals && hasNumber(vitals.weightKg) ? `${Number(vitals.weightKg)} ${UNIT_WEIGHT}` : "";
}

/** @param {object|null|undefined} vitals @returns {boolean} True when any reading was recorded. */
export function hasReadings(vitals) {
  return Boolean(vitals) && (hasNumber(vitals.systolic) || hasNumber(vitals.diastolic) || hasNumber(vitals.bloodSugar) || hasNumber(vitals.weightKg));
}

/**
 * The recorded facts of a report as short labels, in the fixed order
 * mood, meals, medicine, blood pressure — only what was actually recorded.
 * @param {object} report - A report, or the form's current value.
 * @returns {string[]} For example ["Good", "Full meal", "All taken", "128/82 mmHg"].
 */
export function getReportFacts(report) {
  if (!report) {
    return [];
  }

  return [
    moodLabel(report.mood),
    mealLabel(report.mealStatus),
    medicineLabel(report.medicineIntakeStatus),
    formatBloodPressure(report.vitals),
  ].filter(Boolean);
}

const MOOD_SENTENCES = {
  excellent: "Mood excellent.",
  good: "Mood good.",
  okay: "Mood okay.",
  low: "Mood low.",
  distressed: "Was distressed.",
};

const MEAL_SENTENCES = {
  full: "Ate a full meal.",
  partial: "Ate part of the meal.",
  missed: "Missed the meal.",
  "not-applicable": "No meal was due.",
};

const MEDICINE_SENTENCES = {
  "all-taken": "All medicines taken.",
  "partially-taken": "Some medicines taken.",
  missed: "Medicines missed.",
  "not-scheduled": "No medicines were due.",
  unknown: "Medicines not known.",
};

const MEDICINE_HEADLINES = {
  "all-taken": "All medicines taken",
  "partially-taken": "Some medicines taken",
  missed: "Missed a medicine",
  "not-scheduled": "No medicines due",
};

/**
 * The one thing a relative looks for first, as a short label for a status tag
 * beside "Latest report".
 * @param {string|null|undefined} value - Stored medicine status.
 * @returns {string} "All medicines taken", "Missed a medicine" … or "" when not recorded or not known.
 */
export function medicineHeadline(value) {
  return MEDICINE_HEADLINES[value] || "";
}

/**
 * States what a report recorded as short plain sentences, in the fixed order
 * mood, meals, medicine, then blood pressure — only what was recorded, with
 * no inference ("all well" is never written). A pure function of the report.
 *
 *   composeReportStatement(report)
 *   → ["Mood good.", "Ate a full meal.", "All medicines taken.", "Blood pressure 132/84."]
 *
 * @param {object|null|undefined} report - A report as the API returns it.
 * @param {{readings?: boolean}} [options] - `readings: false` leaves blood pressure out (where the readings are shown as figures beside it).
 * @returns {string[]} Sentences; empty when nothing was recorded.
 */
export function composeReportStatement(report, { readings = true } = {}) {
  if (!report) {
    return [];
  }

  const bloodPressure = readings ? formatBloodPressure(report.vitals, { unit: false }) : "";

  return [
    MOOD_SENTENCES[report.mood],
    MEAL_SENTENCES[report.mealStatus],
    MEDICINE_SENTENCES[report.medicineIntakeStatus],
    bloodPressure ? `Blood pressure ${bloodPressure}.` : "",
  ].filter(Boolean);
}

/**
 * The name to show for the person a report is about.
 * @param {{fullName?: string, name?: string}|null|undefined} elderly - Summary from the API.
 * @returns {string} Full name, or a plain fallback (never the family nickname).
 */
export function getElderlyName(elderly) {
  return personName(elderly, "Care recipient");
}

/** @param {string} value @returns {string} "Long-term care" … or "" for an unknown type. */
export function assignmentTypeLabel(value) {
  return ASSIGNMENT_TYPE_LABELS[value] || "";
}

/**
 * True when the server refused a block because the plan does not include it.
 * @param {unknown} error - Error from a service call.
 * @returns {boolean} True for 403 `PREMIUM_REQUIRED`.
 */
export function isPremiumRequired(error) {
  const response = error?.response;
  return response?.status === 403 && response?.data?.error?.details?.code === "PREMIUM_REQUIRED";
}
