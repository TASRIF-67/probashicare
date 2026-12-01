import { HttpError, created } from "../http.js";
import { createId, nowIso } from "../store.js";
import { assertText, requireFamilyProfile } from "./shared.js";

const EDITABLE_SECTIONS = ["medicalHistory", "allergies", "medications", "chronicDiseases", "emergencyContacts"];
const PHONE_PATTERN = /^[+\d][\d\s()-]{5,29}$/;

const SECTION_DEFAULTS = {
  medicalHistory: { condition: "", diagnosisDate: null, treatmentSummary: "", hospitalOrDoctor: "", status: "unknown", notes: "" },
  allergies: { allergen: "", type: "other", reaction: "", severity: "unknown", notes: "" },
  medications: { name: "", strength: "", dosage: "", form: "", reason: "", prescribingDoctor: "", startDate: null, endDate: null, isActive: true, notes: "" },
  chronicDiseases: { name: "", diagnosisDate: null, managingDoctor: "", status: "active", notes: "" },
  emergencyContacts: { name: "", relationship: "", phone: "", alternativePhone: "", address: "", priority: 1, isPrimary: false },
};

const SECTION_REQUIRED_FIELD = {
  medicalHistory: ["condition", "Condition is required."],
  allergies: ["allergen", "Allergen is required."],
  medications: ["name", "Medicine name is required."],
  chronicDiseases: ["name", "Disease name is required."],
  emergencyContacts: ["name", "Contact name is required."],
};

function toDateOrNull(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function validatePayload(body, { requirePersonalInformation = true } = {}) {
  const errors = {};
  const personal = body?.personalInformation;

  if (requirePersonalInformation) {
    if (!assertText(personal?.fullName)) errors["personalInformation.fullName"] = "Full name is required.";
    const birth = toDateOrNull(personal?.dateOfBirth);
    if (!birth) errors["personalInformation.dateOfBirth"] = "Date of birth is required.";
    else if (new Date(birth) > new Date()) errors["personalInformation.dateOfBirth"] = "Date of birth cannot be in the future.";
    if (!assertText(personal?.gender)) errors["personalInformation.gender"] = "Gender is required.";
    if (!assertText(personal?.address)) errors["personalInformation.address"] = "Address is required.";
    if (!assertText(personal?.district)) errors["personalInformation.district"] = "District is required.";
    if (!assertText(personal?.division)) errors["personalInformation.division"] = "Division is required.";
    if (!assertText(personal?.familyRelationship)) errors["personalInformation.familyRelationship"] = "Your relationship is required.";
    if (assertText(personal?.phone) && !PHONE_PATTERN.test(assertText(personal.phone))) {
      errors["personalInformation.phone"] = "Enter a valid phone number.";
    }
  }

  for (const section of EDITABLE_SECTIONS) {
    if (body?.[section] === undefined) continue;
    if (!Array.isArray(body[section])) {
      errors[section] = "This section must be a list.";
      continue;
    }
    const [field, message] = SECTION_REQUIRED_FIELD[section];
    body[section].forEach((item, index) => {
      if (!assertText(item?.[field])) errors[section + "." + index + "." + field] = message;
      if (section === "emergencyContacts") {
        if (!assertText(item?.relationship)) errors["emergencyContacts." + index + ".relationship"] = "Relationship is required.";
        if (!PHONE_PATTERN.test(assertText(item?.phone))) errors["emergencyContacts." + index + ".phone"] = "Enter a valid phone number.";
      }
    });
  }

  if (Object.keys(errors).length) {
    throw new HttpError(422, "Please correct the elderly profile information.", errors);
  }
}

function normalizePersonalInformation(personal) {
  return {
    fullName: assertText(personal.fullName),
    preferredName: assertText(personal.preferredName),
    dateOfBirth: toDateOrNull(personal.dateOfBirth),
    gender: personal.gender,
    bloodGroup: personal.bloodGroup || "unknown",
    phone: assertText(personal.phone),
    address: assertText(personal.address),
    district: assertText(personal.district),
    division: assertText(personal.division),
    preferredLanguage: assertText(personal.preferredLanguage) || "Bangla",
    familyRelationship: assertText(personal.familyRelationship),
    careNotes: assertText(personal.careNotes),
  };
}

function normalizeSection(section, items) {
  const dateFields = ["diagnosisDate", "startDate", "endDate"];
  return (items || []).map((item) => {
    const record = { ...SECTION_DEFAULTS[section], ...item, _id: item._id || createId() };
    for (const field of dateFields) {
      if (field in record) record[field] = toDateOrNull(record[field]);
    }
    return record;
  });
}

function toProfileResponse(profile, link) {
  return { ...profile, familyAccess: { relationship: link.relationship, permission: link.permission } };
}

function createProfile({ db, user, body }) {
  validatePayload(body);
  const timestamp = nowIso();
  const profile = {
    _id: createId(),
    createdBy: user._id,
    personalInformation: normalizePersonalInformation(body.personalInformation),
    profilePhotoUrl: null,
    status: "active",
    archivedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  for (const section of EDITABLE_SECTIONS) profile[section] = normalizeSection(section, body[section]);
  const link = {
    _id: createId(),
    elderlyProfileId: profile._id,
    familyUserId: user._id,
    relationship: profile.personalInformation.familyRelationship,
    permission: "owner",
    linkedBy: user._id,
    status: "active",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  db.elderlyProfiles.push(profile);
  db.elderlyFamilyLinks.push(link);
  return created({ profile: toProfileResponse(profile, link) });
}

function listProfiles({ db, user, query }) {
  const status = query.status || "active";
  if (!["active", "archived", "all"].includes(status)) {
    throw new HttpError(422, "Status must be active, archived, or all.");
  }
  const links = db.elderlyFamilyLinks.filter((link) => link.familyUserId === user._id && link.status === "active");
  const profiles = [];
  for (const link of links) {
    const profile = db.elderlyProfiles.find((entry) => entry._id === link.elderlyProfileId);
    if (!profile) continue;
    if (status !== "all" && profile.status !== status) continue;
    profiles.push(toProfileResponse(profile, link));
  }
  profiles.sort((left, right) => new Date(right.updatedAt) - new Date(left.updatedAt));
  return { profiles, count: profiles.length };
}

function getProfile({ db, user, params }) {
  const { profile, link } = requireFamilyProfile(db, user, params.profileId);
  return { profile: toProfileResponse(profile, link) };
}

function updateProfile({ db, user, params, body }) {
  validatePayload(body);
  const { profile, link } = requireFamilyProfile(db, user, params.profileId, ["owner", "editor"]);
  profile.personalInformation = normalizePersonalInformation(body.personalInformation);
  for (const section of EDITABLE_SECTIONS) profile[section] = normalizeSection(section, body[section]);
  profile.updatedAt = nowIso();
  if (link.permission === "owner") link.relationship = profile.personalInformation.familyRelationship;
  return { profile: toProfileResponse(profile, link) };
}

function updatePersonalInformation({ db, user, params, body }) {
  validatePayload({ personalInformation: body.personalInformation });
  const { profile, link } = requireFamilyProfile(db, user, params.profileId, ["owner", "editor"]);
  profile.personalInformation = normalizePersonalInformation(body.personalInformation);
  profile.updatedAt = nowIso();
  if (link.permission === "owner") link.relationship = profile.personalInformation.familyRelationship;
  return { profile: toProfileResponse(profile, link) };
}

function updateSection({ db, user, params, body }) {
  if (!EDITABLE_SECTIONS.includes(params.section)) throw new HttpError(404, "Profile section not found.");
  validatePayload({ [params.section]: body.items }, { requirePersonalInformation: false });
  const { profile, link } = requireFamilyProfile(db, user, params.profileId, ["owner", "editor"]);
  profile[params.section] = normalizeSection(params.section, body.items);
  profile.updatedAt = nowIso();
  return { profile: toProfileResponse(profile, link) };
}

function archiveProfile({ db, user, params }) {
  const { profile, link } = requireFamilyProfile(db, user, params.profileId, ["owner"]);
  profile.status = "archived";
  profile.archivedAt = nowIso();
  profile.updatedAt = nowIso();
  return { profile: toProfileResponse(profile, link) };
}

const family = { roles: ["family"] };

export const elderlyRoutes = [
  ["POST", "/elderly-profiles", createProfile, family],
  ["GET", "/elderly-profiles", listProfiles, family],
  ["GET", "/elderly-profiles/:profileId", getProfile, family],
  ["PUT", "/elderly-profiles/:profileId", updateProfile, family],
  ["PATCH", "/elderly-profiles/:profileId/personal-information", updatePersonalInformation, family],
  ["PATCH", "/elderly-profiles/:profileId/archive", archiveProfile, family],
  ["PUT", "/elderly-profiles/:profileId/:section", updateSection, family],
];
