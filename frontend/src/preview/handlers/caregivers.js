import { HttpError, buildPagination, byNewest, isObjectId, readLenientPagination, slicePage } from "../http.js";
import { createId, nowIso } from "../store.js";
import {
  assertText,
  caregiverProfileOf,
  fileAccessUrl,
  findUser,
  isCaregiverBookable,
  joiningFeeView,
  storeUploadedFile,
} from "./shared.js";

const WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const PHONE_PATTERN = /^[+\d][\d\s()-]{5,29}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The real default is `REQUIRE_CAREGIVER_DOCUMENT=false`; preview turns it on so the upload step can be reviewed. */
const REQUIRE_VERIFICATION_DOCUMENT = true;

// ───────────────────────── Caregiver application ─────────────────────────

export function documentResponse(document) {
  if (!document?.publicId) return null;
  return { ...document, accessUrl: fileAccessUrl(document) };
}

function toApplicationResponse(profile, user) {
  return {
    ...profile,
    verificationDocument: documentResponse(profile.verificationDocument),
    isVerificationDocumentRequired: REQUIRE_VERIFICATION_DOCUMENT,
    joiningFee: joiningFeeView(profile),
    canTakeBookings: isCaregiverBookable(profile),
    user: { id: user._id, name: user.name, email: user.email },
  };
}

function requireApplication(db, user, allowedStatuses = []) {
  let profile = caregiverProfileOf(db, user._id);
  if (!profile) {
    // Mirrors `ensureDraftProfile`: a caregiver account always has at least an empty draft.
    profile = {
      _id: createId(),
      userId: user._id,
      phone: "",
      bio: "",
      skills: [],
      languages: [],
      yearsOfExperience: null,
      hourlyRate: null,
      monthlyRate: null,
      serviceArea: "",
      supportedServiceTypes: ["companionship", "personal-care", "medical-support"],
      availability: [],
      verificationDocument: { publicId: null, resourceType: null, format: null, originalName: null, bytes: null, uploadedAt: null },
      applicationStatus: "draft",
      rejectionReason: "",
      submittedAt: null,
      reviewedAt: null,
      reviewedBy: null,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    db.caregiverProfiles.push(profile);
  }
  const status = profile.applicationStatus || "draft";
  if (allowedStatuses.length && !allowedStatuses.includes(status)) {
    throw new HttpError(403, "This action is unavailable for the current application status.", {
      applicationStatus: status,
    });
  }
  return profile;
}

function toNumberOrNull(value) {
  return value === "" || value == null ? null : Number(value);
}

function uniqueList(input) {
  if (!Array.isArray(input)) return [];
  return [...new Set(input.map((item) => String(item).trim()).filter(Boolean))];
}

function validateApplication(body = {}, existing, { isSubmission = false } = {}) {
  const normalized = {
    phone: assertText(body.phone),
    bio: assertText(body.bio),
    skills: uniqueList(body.skills),
    languages: uniqueList(body.languages),
    yearsOfExperience: toNumberOrNull(body.yearsOfExperience),
    hourlyRate: toNumberOrNull(body.hourlyRate),
    monthlyRate: toNumberOrNull(body.monthlyRate),
    serviceArea: assertText(body.serviceArea),
    supportedServiceTypes:
      body.supportedServiceTypes === undefined ? existing?.supportedServiceTypes || [] : uniqueList(body.supportedServiceTypes),
    availability: Array.isArray(body.availability) ? body.availability : [],
  };

  const errors = {};
  if (normalized.phone && !PHONE_PATTERN.test(normalized.phone)) errors.phone = "Enter a valid phone number.";
  if (normalized.bio.length > 1000) errors.bio = "Bio cannot exceed 1000 characters.";
  if (!Array.isArray(body.skills)) errors.skills = "Skills must be submitted as a list.";
  if (!Array.isArray(body.languages)) errors.languages = "Languages must be submitted as a list.";
  if (normalized.serviceArea.length > 300) errors.serviceArea = "Service area cannot exceed 300 characters.";
  if ((isSubmission || body.supportedServiceTypes !== undefined) && !normalized.supportedServiceTypes.length) {
    errors.supportedServiceTypes = "Select at least one supported service type.";
  }
  if (normalized.availability.length > 21) errors.availability = "Add no more than 21 availability periods.";
  if (normalized.yearsOfExperience != null && (!Number.isFinite(normalized.yearsOfExperience) || normalized.yearsOfExperience < 0 || normalized.yearsOfExperience > 60)) {
    errors.yearsOfExperience = "Experience must be between 0 and 60 years.";
  }
  if (normalized.hourlyRate != null && (!Number.isFinite(normalized.hourlyRate) || normalized.hourlyRate < 0)) errors.hourlyRate = "Hourly rate cannot be negative.";
  if (normalized.monthlyRate != null && (!Number.isFinite(normalized.monthlyRate) || normalized.monthlyRate < 0)) errors.monthlyRate = "Monthly rate cannot be negative.";

  normalized.availability.forEach((entry, index) => {
    if (!WEEKDAYS.includes(entry?.day)) errors["availability." + index + ".day"] = "Choose a valid day.";
    if (!TIME_PATTERN.test(entry?.startTime || "")) errors["availability." + index + ".startTime"] = "Choose a valid start time.";
    if (!TIME_PATTERN.test(entry?.endTime || "")) errors["availability." + index + ".endTime"] = "Choose a valid end time.";
    if (TIME_PATTERN.test(entry?.startTime || "") && TIME_PATTERN.test(entry?.endTime || "") && entry.startTime >= entry.endTime) {
      errors["availability." + index + ".endTime"] = "End time must be after start time.";
    }
  });
  for (let left = 0; left < normalized.availability.length; left += 1) {
    for (let right = left + 1; right < normalized.availability.length; right += 1) {
      const first = normalized.availability[left];
      const second = normalized.availability[right];
      if (first.day === second.day && first.startTime < second.endTime && second.startTime < first.endTime) {
        errors["availability." + right + ".startTime"] = "Availability periods cannot overlap.";
      }
    }
  }

  if (isSubmission) {
    if (!normalized.phone) errors.phone = "Phone is required.";
    if (!normalized.bio) errors.bio = "Bio is required.";
    if (!normalized.skills.length) errors.skills = "Add at least one skill.";
    if (!normalized.languages.length) errors.languages = "Add at least one language.";
    if (normalized.yearsOfExperience == null) errors.yearsOfExperience = "Years of experience is required.";
    if (normalized.hourlyRate == null) errors.hourlyRate = "Hourly rate is required.";
    if (normalized.monthlyRate == null) errors.monthlyRate = "Monthly rate is required.";
    if (!normalized.serviceArea) errors.serviceArea = "Service area is required.";
    if (!normalized.availability.length) errors.availability = "Add at least one availability period.";
    if (REQUIRE_VERIFICATION_DOCUMENT && !existing?.verificationDocument?.publicId) {
      errors.verificationDocument = "Upload a verification document before submitting.";
    }
  }

  if (Object.keys(errors).length) throw new HttpError(422, "Please correct the caregiver application.", errors);

  normalized.availability = normalized.availability.map((entry) => ({
    _id: entry._id || createId(),
    day: entry.day,
    startTime: entry.startTime,
    endTime: entry.endTime,
  }));
  return normalized;
}

function getApplication({ db, user }) {
  const profile = requireApplication(db, user);
  return { application: toApplicationResponse(profile, user) };
}

function saveDraft({ db, user, body }) {
  const profile = requireApplication(db, user, ["draft", "rejected"]);
  Object.assign(profile, validateApplication(body, profile));
  if (profile.applicationStatus !== "rejected") profile.applicationStatus = "draft";
  profile.updatedAt = nowIso();
  return { message: "Application draft saved.", application: toApplicationResponse(profile, user) };
}

function uploadDocument({ db, user, file }) {
  const upload = file("document");
  if (!upload) throw new HttpError(422, "Choose a verification document to upload.");
  if (upload.size > 5 * 1024 * 1024) throw new HttpError(422, "Verification document cannot exceed 5 MB.");
  const profile = requireApplication(db, user, ["draft", "rejected"]);
  profile.verificationDocument = storeUploadedFile(upload, "caregiver-documents");
  profile.updatedAt = nowIso();
  return { message: "Verification document uploaded.", application: toApplicationResponse(profile, user) };
}

function submitApplication({ db, user, body }) {
  const profile = requireApplication(db, user, ["draft", "rejected"]);
  Object.assign(profile, validateApplication(body, profile, { isSubmission: true }), {
    applicationStatus: "submitted",
    submittedAt: nowIso(),
    rejectionReason: "",
    reviewedAt: null,
    reviewedBy: null,
    updatedAt: nowIso(),
  });
  return { message: "Application submitted for review.", application: toApplicationResponse(profile, user) };
}

function payJoiningFee({ db, user }) {
  const profile = requireApplication(db, user, ["approved"]);
  if (profile.joiningFee?.status !== "unpaid") {
    throw new HttpError(409, profile.joiningFee?.status === "paid" ? "The joining fee is already paid." : "No joining fee is due.");
  }
  profile.joiningFee = {
    ...profile.joiningFee,
    status: "paid",
    paidAt: nowIso(),
    reference: "CGFEE-" + createId().slice(-8).toUpperCase(),
  };
  profile.updatedAt = nowIso();
  return { message: "Joining fee paid. Families can now find and book you.", application: toApplicationResponse(profile, user) };
}

function updateApprovedProfile({ db, user, body }) {
  const profile = requireApplication(db, user, ["approved"]);
  if (!profile) throw new HttpError(404, "Caregiver profile not found.");
  Object.assign(profile, validateApplication(body, profile, { isSubmission: true }));
  profile.updatedAt = nowIso();
  return { message: "Caregiver profile updated.", application: toApplicationResponse(profile, user) };
}

// ───────────────────────── Caregiver directory ─────────────────────────

function ratingSummaryFor(db, caregiverId) {
  const published = db.caregiverReviews.filter(
    (review) => review.caregiverId === caregiverId && review.moderationStatus === "published",
  );
  if (!published.length) return { averageRating: 0, reviewCount: 0 };
  const total = published.reduce((sum, review) => sum + review.rating, 0);
  return { averageRating: Number((total / published.length).toFixed(1)), reviewCount: published.length };
}

function listCaregivers({ db, query }) {
  const { serviceType, day, availableOn } = query;
  let caregivers = [];

  for (const profile of db.caregiverProfiles) {
    if (!isCaregiverBookable(profile)) continue;
    if (serviceType && !profile.supportedServiceTypes.includes(String(serviceType))) continue;
    if (day && !profile.availability.some((slot) => slot.day === String(day).toLowerCase())) continue;
    const user = findUser(db, profile.userId);
    if (!user?.isVerified) continue;
    const summary = ratingSummaryFor(db, user._id);
    caregivers.push({
      _id: user._id,
      userId: user._id,
      name: user.name,
      bio: profile.bio || "",
      serviceArea: profile.serviceArea || "",
      supportedServiceTypes: profile.supportedServiceTypes || ["companionship"],
      hourlyRate: profile.hourlyRate,
      monthlyRate: profile.monthlyRate,
      yearsOfExperience: profile.yearsOfExperience,
      skills: profile.skills || [],
      languages: profile.languages || [],
      availability: profile.availability || [],
      averageRating: summary.averageRating,
      reviewCount: summary.reviewCount,
    });
  }

  if (availableOn) {
    const requested = new Date(availableOn);
    if (!Number.isNaN(requested.getTime())) {
      const dayName = requested.toLocaleDateString("en-US", { weekday: "long" }).toLowerCase();
      caregivers = caregivers.filter((caregiver) => caregiver.availability.some((slot) => slot.day === dayName));
    }
  }

  return { count: caregivers.length, caregivers };
}

function requireVerifiedCaregiver(db, caregiverId) {
  const user = isObjectId(caregiverId) ? findUser(db, caregiverId) : null;
  if (!user || user.role !== "caregiver" || !user.isVerified) throw new HttpError(404, "Caregiver not found.");
  return user;
}

function getAvailability({ db, params }) {
  const user = requireVerifiedCaregiver(db, params.id);
  const profile = caregiverProfileOf(db, user._id);
  if (!profile || !isCaregiverBookable(profile)) {
    throw new HttpError(404, "Caregiver availability is not available.");
  }
  return {
    caregiver: { id: user._id, name: user.name },
    serviceTypes: profile.supportedServiceTypes || [],
    availability: profile.availability || [],
  };
}

// ───────────────────────── Caregiver reviews ─────────────────────────

function toAnonymousReview(review) {
  return {
    id: review._id,
    rating: review.rating,
    feedback: review.feedback || "",
    reviewerLabel: "Verified family booking",
    createdAt: review.createdAt,
  };
}

function listMyReviews({ db, user, query }) {
  requireApplication(db, user, ["approved"]);
  const pagination = readLenientPagination(query, 3, 20);
  const published = db.caregiverReviews
    .filter((review) => review.caregiverId === user._id && review.moderationStatus === "published")
    .sort(byNewest());
  const total = published.length;
  const sum = published.reduce((value, review) => value + review.rating, 0);
  return {
    reviews: slicePage(published, pagination).map(toAnonymousReview),
    summary: { averageRating: total ? sum / total : 0, reviewCount: total },
    pagination: buildPagination(pagination.page, pagination.limit, total),
  };
}

function listPublicReviews({ db, params, query }) {
  const caregiver = requireVerifiedCaregiver(db, params.id);
  const pagination = readLenientPagination(query, 3, 20);
  const published = db.caregiverReviews
    .filter((review) => review.caregiverId === caregiver._id && review.moderationStatus === "published")
    .sort(byNewest());
  return {
    caregiver: { id: caregiver._id, name: caregiver.name },
    reviews: slicePage(published, pagination).map(toAnonymousReview),
    pagination: buildPagination(pagination.page, pagination.limit, published.length),
  };
}

const caregiver = { roles: ["caregiver"] };
const familyOrAdmin = { roles: ["family", "admin"] };

/** Booking routes under `/caregivers/bookings/...` are registered first by `bookings.js`. */
export const caregiverRoutes = [
  ["GET", "/caregivers", listCaregivers, familyOrAdmin],
  ["GET", "/caregivers/reviews/mine", listMyReviews, caregiver],
  ["GET", "/caregivers/application", getApplication, caregiver],
  ["PUT", "/caregivers/application/draft", saveDraft, caregiver],
  ["POST", "/caregivers/application/document", uploadDocument, caregiver],
  ["POST", "/caregivers/application/submit", submitApplication, caregiver],
  ["PUT", "/caregivers/profile", updateApprovedProfile, caregiver],
  ["POST", "/caregivers/joining-fee/pay", payJoiningFee, caregiver],
  ["GET", "/caregivers/:id/reviews", listPublicReviews, familyOrAdmin],
  ["GET", "/caregivers/:id/availability", getAvailability, familyOrAdmin],
];

export { requireApplication };
