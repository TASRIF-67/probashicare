/*
 * Shared option lists and small pure helpers for the parent profile screens
 * (the one-screen create form, the parents list and the profile page).
 *
 * Every enum here mirrors `backend/models/ElderlyProfile.js`; the required
 * fields mirror `backend/middleware/validateElderlyProfile.js`.
 */

export const PHONE_PATTERN = /^[+\d][\d\s()-]{5,29}$/;

export const GENDER_OPTIONS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "non-binary", label: "Non-binary" },
  { value: "prefer-not-to-say", label: "Prefer not to say" },
];

/** The family member's own relationship to the parent ("Your relationship"). */
export const RELATIONSHIP_OPTIONS = [
  "Daughter",
  "Son",
  "Daughter-in-law",
  "Son-in-law",
  "Grandchild",
  "Spouse",
];

/** Who an emergency contact is to the parent. */
export const CONTACT_RELATIONSHIP_OPTIONS = [
  "Daughter",
  "Son",
  "Spouse",
  "Sibling",
  "Neighbour",
  "Friend",
];

export const BLOOD_GROUP_OPTIONS = [
  { value: "unknown", label: "Not known" },
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
];

export const LANGUAGE_OPTIONS = ["Bangla", "English"];

export const MEDICINE_FORM_OPTIONS = [
  { value: "", label: "Not recorded" },
  { value: "tablet", label: "Tablet" },
  { value: "capsule", label: "Capsule" },
  { value: "syrup", label: "Syrup" },
  { value: "injection", label: "Injection" },
  { value: "inhaler", label: "Inhaler" },
  { value: "drops", label: "Drops" },
  { value: "cream", label: "Cream" },
  { value: "ointment", label: "Ointment" },
  { value: "other", label: "Other" },
];

export const MEDICAL_STATUS_OPTIONS = [
  { value: "active", label: "Ongoing" },
  { value: "managed", label: "Managed" },
  { value: "recovered", label: "Recovered" },
  { value: "unknown", label: "Not known" },
];

export const SEVERITY_OPTIONS = [
  { value: "mild", label: "Mild" },
  { value: "moderate", label: "Moderate" },
  { value: "severe", label: "Severe" },
  { value: "unknown", label: "Not known" },
];

export const ALLERGY_TYPE_OPTIONS = [
  { value: "medicine", label: "Medicine" },
  { value: "food", label: "Food" },
  { value: "environmental", label: "Environmental" },
  { value: "other", label: "Other" },
];

export const BANGLADESH_DIVISIONS = [
  "Barishal",
  "Chattogram",
  "Dhaka",
  "Khulna",
  "Mymensingh",
  "Rajshahi",
  "Rangpur",
  "Sylhet",
];

export const DISTRICT_TO_DIVISION = {
  Bagerhat: "Khulna",
  Bandarban: "Chattogram",
  Barguna: "Barishal",
  Barishal: "Barishal",
  Bhola: "Barishal",
  Bogura: "Rajshahi",
  Brahmanbaria: "Chattogram",
  Chandpur: "Chattogram",
  Chapainawabganj: "Rajshahi",
  Chattogram: "Chattogram",
  Chuadanga: "Khulna",
  "Cox's Bazar": "Chattogram",
  Cumilla: "Chattogram",
  Dhaka: "Dhaka",
  Dinajpur: "Rangpur",
  Faridpur: "Dhaka",
  Feni: "Chattogram",
  Gaibandha: "Rangpur",
  Gazipur: "Dhaka",
  Gopalganj: "Dhaka",
  Habiganj: "Sylhet",
  Jamalpur: "Mymensingh",
  Jashore: "Khulna",
  Jhalokati: "Barishal",
  Jhenaidah: "Khulna",
  Joypurhat: "Rajshahi",
  Khagrachhari: "Chattogram",
  Khulna: "Khulna",
  Kishoreganj: "Dhaka",
  Kurigram: "Rangpur",
  Kushtia: "Khulna",
  Lakshmipur: "Chattogram",
  Lalmonirhat: "Rangpur",
  Madaripur: "Dhaka",
  Magura: "Khulna",
  Manikganj: "Dhaka",
  Meherpur: "Khulna",
  Moulvibazar: "Sylhet",
  Munshiganj: "Dhaka",
  Mymensingh: "Mymensingh",
  Naogaon: "Rajshahi",
  Narail: "Khulna",
  Narayanganj: "Dhaka",
  Narsingdi: "Dhaka",
  Natore: "Rajshahi",
  Netrokona: "Mymensingh",
  Nilphamari: "Rangpur",
  Noakhali: "Chattogram",
  Pabna: "Rajshahi",
  Panchagarh: "Rangpur",
  Patuakhali: "Barishal",
  Pirojpur: "Barishal",
  Rajbari: "Dhaka",
  Rajshahi: "Rajshahi",
  Rangamati: "Chattogram",
  Rangpur: "Rangpur",
  Satkhira: "Khulna",
  Shariatpur: "Dhaka",
  Sherpur: "Mymensingh",
  Sirajganj: "Rajshahi",
  Sunamganj: "Sylhet",
  Sylhet: "Sylhet",
  Tangail: "Dhaka",
  Thakurgaon: "Rangpur",
};

export const BANGLADESH_DISTRICTS = Object.keys(DISTRICT_TO_DIVISION);

/** Tab keys of the profile page, in display order. */
export const PROFILE_SECTION_KEYS = [
  "medications",
  "allergies",
  "chronicDiseases",
  "medicalHistory",
  "emergencyContacts",
];

/**
 * Formats an optional stored date for a native date input.
 * @param {string|Date|null|undefined} value - Stored date value.
 * @returns {string} YYYY-MM-DD date text or an empty string.
 * @sideEffects None.
 */
export function cleanDate(value) {
  if (!value) {
    return "";
  }

  // slice keeps the date part and removes the stored time information.
  return String(value).slice(0, 10);
}

/**
 * Today's calendar date as a `max` for date-of-birth inputs.
 * @returns {string} YYYY-MM-DD.
 * @sideEffects Reads the clock.
 */
export function todayInputValue() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Completed years since a date of birth (the date is a calendar date stored at UTC midnight).
 * @param {string|Date|null|undefined} dateOfBirth - Stored date of birth.
 * @returns {number|null} Age in completed years, or null when the date is missing or invalid.
 * @sideEffects Reads the clock.
 */
export function calculateAge(dateOfBirth) {
  if (!dateOfBirth) {
    return null;
  }

  const birth = new Date(dateOfBirth);

  if (Number.isNaN(birth.getTime())) {
    return null;
  }

  const today = new Date();
  let age = today.getUTCFullYear() - birth.getUTCFullYear();
  const hasNotHadBirthday =
    today.getUTCMonth() < birth.getUTCMonth() ||
    (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate());

  if (hasNotHadBirthday) {
    age -= 1;
  }

  return Math.max(0, age);
}

/**
 * The name a parent goes by.
 * @param {object|null|undefined} profile - Elderly profile from the API.
 * @returns {string} Preferred name, else full name.
 * @sideEffects None.
 */
export function getDisplayName(profile) {
  const information = profile?.personalInformation || {};
  return information.preferredName || information.fullName || "Parent";
}

/**
 * Lists what a profile does not hold yet. These are the details the one-screen
 * create form no longer asks for; each entry says where it is added.
 *
 * @param {object|null|undefined} profile - Elderly profile from the API.
 * @returns {{key: string, label: string, tab: string, open: "add"|"notes"}[]} Missing details, most useful first.
 * @sideEffects None.
 */
export function getMissingDetails(profile) {
  if (!profile) {
    return [];
  }

  const missing = [];
  const contacts = profile.emergencyContacts || [];

  if (contacts.length === 0) {
    missing.push({ key: "emergencyContacts", label: "Emergency contact", tab: "emergencyContacts", open: "add" });
  }

  if ((profile.medications || []).length === 0) {
    missing.push({ key: "medications", label: "Medicines", tab: "medications", open: "add" });
  }

  if ((profile.allergies || []).length === 0) {
    missing.push({ key: "allergies", label: "Allergies", tab: "allergies", open: "add" });
  }

  if ((profile.chronicDiseases || []).length === 0) {
    missing.push({ key: "chronicDiseases", label: "Health conditions", tab: "chronicDiseases", open: "add" });
  }

  if (!String(profile.personalInformation?.careNotes || "").trim()) {
    missing.push({ key: "careNotes", label: "Care notes", tab: "overview", open: "notes" });
  }

  return missing;
}

/**
 * Reads a failed profile request: the server's general message, its field
 * messages (`error.details`, keyed like `medications.2.name`), and the best
 * single sentence to show when a field message cannot be placed.
 * @param {{message: string, details: object|null}} normalized - Result of `normalizeApiError`.
 * @returns {{message: string, details: Record<string, string>}} Message and field messages.
 * @sideEffects None.
 */
export function readProfileError(normalized) {
  const details = {};

  if (normalized?.details && typeof normalized.details === "object") {
    for (const [key, value] of Object.entries(normalized.details)) {
      if (typeof value === "string" && value) {
        details[key] = value;
      }
    }
  }

  return {
    message: normalized?.message || "That did not go through. Please try again.",
    details,
  };
}
