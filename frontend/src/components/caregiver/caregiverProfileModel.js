import { formatSlot } from "../../lib/careTime.js";

/**
 * Shared, render-free pieces of the caregiver application and profile: the
 * option lists, the conversion between an API application and form values, the
 * availability edits and the client-side rules that mirror
 * `backend/middleware/validateCaregiver.js`.
 */

export const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

export const COMMON_SKILLS = [
  "Personal care",
  "Medication support",
  "Mobility support",
  "Meal preparation",
  "Companionship",
  "Vitals monitoring",
];

export const COMMON_LANGUAGES = [
  "Bangla",
  "English",
  "Hindi",
  "Urdu",
];

/** The services a family can book; the values are what the booking API compares against. */
export const SERVICE_TYPES = [
  { value: "companionship", label: "Companionship" },
  { value: "personal-care", label: "Personal care" },
  { value: "medical-support", label: "Medical support" },
  { value: "post-surgery", label: "Post-surgery care" },
  { value: "overnight", label: "Overnight care" },
  { value: "rehabilitation", label: "Rehabilitation" },
];

/** Divisional cities offered as one-tap service areas; anything else is typed. */
export const SERVICE_CITIES = [
  "Dhaka",
  "Chattogram",
  "Sylhet",
  "Rajshahi",
  "Khulna",
  "Barishal",
  "Rangpur",
  "Mymensingh",
];

export const BIO_LIMIT = 1000;
export const SERVICE_AREA_LIMIT = 300;
export const DOCUMENT_SIZE_LIMIT = 5 * 1024 * 1024;
export const DOCUMENT_TYPES = ["application/pdf", "image/jpeg", "image/png"];

const PHONE_PATTERN = /^[+\d][\d\s()-]{5,29}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const EMPTY_APPLICATION = {
  phone: "",
  bio: "",
  skills: [],
  languages: [],
  yearsOfExperience: "",
  hourlyRate: "",
  monthlyRate: "",
  serviceArea: "",
  availability: [],
};

/**
 * Converts an API application into editable form values.
 * @param {Record<string, unknown>|null} application - Existing caregiver application.
 * @returns {Record<string, unknown>} Form-safe application fields.
 * @sideEffects None.
 */
export function toFormValue(application) {
  if (!application) {
    return { ...EMPTY_APPLICATION, skills: [], languages: [], availability: [] };
  }

  return {
    ...EMPTY_APPLICATION,
    ...application,
    yearsOfExperience: application.yearsOfExperience ?? "",
    hourlyRate: application.hourlyRate ?? "",
    monthlyRate: application.monthlyRate ?? "",
    skills: application.skills || [],
    languages: application.languages || [],
    availability: application.availability || [],
  };
}

/**
 * Converts comma-separated text into non-empty trimmed values.
 * @param {string} text - Text entered by the caregiver.
 * @returns {string[]} Clean skill or language values.
 * @sideEffects None.
 */
export function splitTagText(text) {
  const values = [];

  for (const piece of String(text || "").split(",")) {
    const trimmedPiece = piece.trim();

    if (trimmedPiece) {
      values.push(trimmedPiece);
    }
  }

  return values;
}

/**
 * Splits chosen tags into the listed ones and the caregiver's own additions.
 * @param {string[]} values - Chosen skills or languages.
 * @param {string[]} common - The listed options.
 * @returns {{listed: string[], added: string[]}} The two groups, order kept.
 * @sideEffects None.
 */
export function partitionTags(values, common) {
  const listed = [];
  const added = [];

  for (const entry of values || []) {
    (common.includes(entry) ? listed : added).push(entry);
  }

  return { listed, added };
}

/**
 * Formats a weekday for visible select options.
 * @param {string} day - Lowercase weekday value.
 * @returns {string} Weekday with an uppercase first letter.
 * @sideEffects None.
 */
export function formatWeekday(day) {
  return day.charAt(0).toUpperCase() + day.slice(1);
}

/**
 * Reads the stored service-area text as chip values: listed cities that appear
 * as their own comma-separated entry, then everything else as one typed entry.
 * @param {string} text - Stored service area.
 * @returns {string[]} Values for a multiple-choice chip group with "Other".
 * @sideEffects None.
 */
export function parseServiceArea(text) {
  const cities = [];
  const rest = [];

  for (const piece of splitTagText(text)) {
    if (SERVICE_CITIES.includes(piece)) {
      if (!cities.includes(piece)) {
        cities.push(piece);
      }
    } else {
      rest.push(piece);
    }
  }

  return rest.length ? [...cities, rest.join(", ")] : cities;
}

/**
 * Writes chip values back to the single service-area text the API stores.
 * @param {string[]} values - Chosen cities and the typed entry.
 * @returns {string} Comma-separated service area.
 * @sideEffects None.
 */
export function joinServiceArea(values) {
  const entries = (values || [])
    .map((entry) => String(entry).trim().replace(/,+$/, "").trim())
    .filter(Boolean);

  // Listed cities first, in the order shown, then whatever was typed.
  return [
    ...SERVICE_CITIES.filter((city) => entries.includes(city)),
    ...entries.filter((entry) => !SERVICE_CITIES.includes(entry)),
  ].join(", ");
}

/**
 * Joins a list as a sentence fragment: "a", "a and b", "a, b and c".
 * @param {string[]} items - Words to join.
 * @returns {string} Joined text.
 * @sideEffects None.
 */
function joinWords(items) {
  if (items.length <= 1) {
    return items[0] || "";
  }

  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * Composes a starter bio from what the caregiver has already chosen, so the
 * required bio is an edit, not a blank page.
 * @param {Record<string, unknown>} value - Current form values.
 * @returns {string} Suggested bio, or "" when nothing has been chosen yet.
 * @sideEffects None.
 */
export function suggestBio(value) {
  const sentences = [];
  const years = Number(value.yearsOfExperience);
  const skills = (value.skills || []).map((skill) => skill.toLowerCase());
  const languages = value.languages || [];

  if (value.yearsOfExperience !== "" && Number.isFinite(years)) {
    sentences.push(
      years < 1
        ? "I am starting out as a caregiver for older adults."
        : `I have ${years} ${years === 1 ? "year" : "years"} of experience caring for older adults.`,
    );
  }

  if (skills.length) {
    sentences.push(`I can help with ${joinWords(skills)}.`);
  }

  if (languages.length || value.serviceArea) {
    const parts = [];

    if (languages.length) {
      parts.push(`speak ${joinWords(languages)}`);
    }

    if (value.serviceArea) {
      parts.push(`work in ${value.serviceArea}`);
    }

    sentences.push(`I ${parts.join(" and ")}.`);
  }

  return sentences.join(" ");
}

/**
 * Monthly figures worked out from the hourly rate, shown with their sums so
 * the required monthly rate is a confirmation, not a calculation.
 * @param {string|number} hourlyRate - Entered hourly rate.
 * @returns {Array<{amount: number, basis: string}>} Up to two suggestions.
 * @sideEffects None.
 */
export function suggestMonthlyRates(hourlyRate) {
  const hourly = Number(hourlyRate);

  if (hourlyRate === "" || !Number.isFinite(hourly) || hourly <= 0) {
    return [];
  }

  return [
    { amount: Math.round(hourly * 4 * 26), basis: "4 hours a day, 26 days" },
    { amount: Math.round(hourly * 8 * 26), basis: "8 hours a day, 26 days" },
  ];
}

/**
 * Adds one period on the first weekday that has none (Monday when all have one).
 * @param {object[]} availability - Current periods.
 * @returns {object[]} Periods with one more 09:00–17:00 row.
 * @sideEffects None.
 */
export function withAvailabilityPeriod(availability) {
  const usedDays = new Set(availability.map((entry) => entry.day));
  const day = WEEKDAYS.find((weekday) => !usedDays.has(weekday)) || "monday";

  return [...availability, { day, startTime: "09:00", endTime: "17:00" }];
}

/**
 * Adds missing Monday-to-Friday rows with standard daytime hours.
 * @param {object[]} availability - Current periods.
 * @returns {object[]} Periods including every weekday.
 * @sideEffects None.
 */
export function withWeekdaySchedule(availability) {
  const next = [...availability];

  for (const weekday of WEEKDAYS.slice(0, 5)) {
    if (!availability.some((entry) => entry.day === weekday)) {
      next.push({ day: weekday, startTime: "09:00", endTime: "17:00" });
    }
  }

  return next;
}

/**
 * Updates one field of one period without mutating the others.
 * @param {object[]} availability - Current periods.
 * @param {number} index - Period position.
 * @param {string} field - Field name.
 * @param {string} nextValue - New value.
 * @returns {object[]} Updated periods.
 * @sideEffects None.
 */
export function withAvailabilityField(availability, index, field, nextValue) {
  return availability.map((entry, entryIndex) => (entryIndex === index ? { ...entry, [field]: nextValue } : entry));
}

/**
 * Removes one period.
 * @param {object[]} availability - Current periods.
 * @param {number} index - Period position.
 * @returns {object[]} Remaining periods.
 * @sideEffects None.
 */
export function withoutAvailability(availability, index) {
  return availability.filter((_entry, entryIndex) => entryIndex !== index);
}

/**
 * Summarises weekly availability for reading: days that share the same hours
 * are listed together.
 * @param {object[]} availability - Stored periods.
 * @returns {Array<{days: string, hours: string}>} One line per distinct time range, in weekday order.
 * @sideEffects None.
 */
export function summariseAvailability(availability) {
  const groups = new Map();

  for (const weekday of WEEKDAYS) {
    for (const entry of availability || []) {
      if (entry.day !== weekday) {
        continue;
      }

      const slot = `${entry.startTime}-${entry.endTime}`;
      const days = groups.get(slot) || [];
      days.push(formatWeekday(weekday).slice(0, 3));
      groups.set(slot, days);
    }
  }

  return [...groups.entries()].map(([slot, days]) => ({ days: days.join(", "), hours: formatSlot(slot) }));
}

/**
 * Checks the named fields against the submission rules the server applies, so
 * mistakes are shown next to the field before a request is made.
 * @param {Record<string, unknown>} value - Current form values.
 * @param {string[]} fields - Field names to check (`phone`, `yearsOfExperience`, `skills`, `languages`, `serviceArea`, `bio`, `hourlyRate`, `monthlyRate`, `supportedServiceTypes`, `availability`, `verificationDocument`).
 * @param {{requireDocument?: boolean, hasDocument?: boolean}} [options] - Whether a document is required and whether one is on file or selected.
 * @returns {Record<string, string>} Messages keyed like the server's (`availability.2.endTime`).
 * @sideEffects None.
 */
export function validateCaregiverFields(value, fields, { requireDocument = false, hasDocument = false } = {}) {
  const errors = {};
  const has = (field) => fields.includes(field);
  const isBlank = (entry) => entry === "" || entry === null || entry === undefined;

  if (has("phone")) {
    const phone = String(value.phone || "").trim();

    if (!phone) errors.phone = "Enter your phone number.";
    else if (!PHONE_PATTERN.test(phone)) errors.phone = "Enter a valid phone number.";
  }

  if (has("yearsOfExperience")) {
    const years = Number(value.yearsOfExperience);

    if (isBlank(value.yearsOfExperience)) errors.yearsOfExperience = "Set your years of experience. Use 0 if you are starting out.";
    else if (!Number.isFinite(years) || years < 0 || years > 60) errors.yearsOfExperience = "Experience must be between 0 and 60 years.";
  }

  if (has("skills") && !(value.skills || []).length) errors.skills = "Choose at least one skill.";
  if (has("languages") && !(value.languages || []).length) errors.languages = "Choose at least one language.";

  if (has("serviceArea")) {
    const area = String(value.serviceArea || "").trim();

    if (!area) errors.serviceArea = "Choose at least one place you can work.";
    else if (area.length > SERVICE_AREA_LIMIT) errors.serviceArea = `Service area cannot exceed ${SERVICE_AREA_LIMIT} characters.`;
  }

  if (has("bio")) {
    const bio = String(value.bio || "").trim();

    if (!bio) errors.bio = "Write a few sentences about your experience.";
    else if (bio.length > BIO_LIMIT) errors.bio = `Bio cannot exceed ${BIO_LIMIT} characters.`;
  }

  for (const [field, label] of [["hourlyRate", "hourly"], ["monthlyRate", "monthly"]]) {
    if (!has(field)) continue;
    const rate = Number(value[field]);

    if (isBlank(value[field])) errors[field] = `Enter your ${label} rate.`;
    else if (!Number.isFinite(rate) || rate < 0) errors[field] = `Enter the ${label} rate as a number.`;
  }

  if (has("supportedServiceTypes")) {
    const services = value.supportedServiceTypes || [];

    if (!services.length) errors.supportedServiceTypes = "Choose at least one service.";
    else if (services.length > 8) errors.supportedServiceTypes = "Choose no more than 8 services.";
  }

  if (has("availability")) {
    const availability = value.availability || [];

    if (!availability.length) errors.availability = "Add at least one period when you can work.";
    if (availability.length > 21) errors.availability = "Add no more than 21 availability periods.";

    availability.forEach((entry, index) => {
      if (!TIME_PATTERN.test(entry.startTime || "")) errors[`availability.${index}.startTime`] = "Choose a start time.";
      if (!TIME_PATTERN.test(entry.endTime || "")) errors[`availability.${index}.endTime`] = "Choose an end time.";
      if (TIME_PATTERN.test(entry.startTime || "") && TIME_PATTERN.test(entry.endTime || "") && entry.startTime >= entry.endTime) {
        errors[`availability.${index}.endTime`] = "End time must be after start time.";
      }
    });

    for (let left = 0; left < availability.length; left += 1) {
      for (let right = left + 1; right < availability.length; right += 1) {
        const first = availability[left];
        const second = availability[right];

        if (first.day === second.day && first.startTime < second.endTime && second.startTime < first.endTime) {
          errors[`availability.${right}.startTime`] = "This overlaps another period on the same day.";
        }
      }
    }
  }

  if (has("verificationDocument") && requireDocument && !hasDocument) {
    errors.verificationDocument = "Add your identity document before you submit.";
  }

  return errors;
}

/**
 * Checks a chosen identity document before any upload starts.
 * @param {File} file - Selected file.
 * @returns {string} A message when the file cannot be used, else "".
 * @sideEffects None.
 */
export function checkDocumentFile(file) {
  if (!file) {
    return "";
  }

  if (file.type && !DOCUMENT_TYPES.includes(file.type)) {
    return "Choose a PDF, JPG or PNG file.";
  }

  if (file.size > DOCUMENT_SIZE_LIMIT) {
    return "That file is larger than 5 MB. Choose a smaller photo or scan.";
  }

  return "";
}
