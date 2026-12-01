import { PERSONA_EMAILS } from "../config.js";
import { HttpError, created } from "../http.js";
import { PERSONA_USER_IDS } from "../seed.js";
import { createId, getSession, nowIso, setPersona, signInAsUser, signOut } from "../store.js";
import { assertText, findUser, toSessionUser } from "./shared.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[+\d][\d\s()-]{5,29}$/;

function findUserByEmail(db, email) {
  return db.users.find((user) => user.email === email) || null;
}

function validateSignupFields(body, { requirePhone = false } = {}) {
  const name = assertText(body.name);
  const email = assertText(body.email).toLowerCase();
  const details = {};
  if (!name || name.length > 100) details.name = "Name must be between 1 and 100 characters.";
  if (!email || !EMAIL_PATTERN.test(email)) details.email = "Enter a valid email address.";
  if (requirePhone && !PHONE_PATTERN.test(assertText(body.phone))) details.phone = "Enter a valid phone number.";
  if (typeof body.password !== "string" || body.password.length < 8) {
    details.password = "Password must contain at least 8 characters.";
  }
  if (body.confirmPassword !== undefined && body.password !== body.confirmPassword) {
    details.confirmPassword = "Passwords do not match.";
  }
  if (Object.keys(details).length) throw new HttpError(422, "Please correct the highlighted fields.", details);
  return { name, email };
}

function addUser(db, { name, email, role }) {
  const user = {
    _id: createId(),
    name,
    email,
    role,
    isVerified: false,
    googleId: null,
    hasPassword: true,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  db.users.push(user);
  return user;
}

function signup({ db, body }) {
  const { name, email } = validateSignupFields(body);
  if (findUserByEmail(db, email)) throw new HttpError(409, "An account already exists for this email.");
  addUser(db, { name, email, role: "family" });
  return created({ message: "Check your inbox to verify your email address.", email });
}

function caregiverSignup({ db, body }) {
  const { name, email } = validateSignupFields(body, { requirePhone: true });
  if (findUserByEmail(db, email)) throw new HttpError(409, "An account already exists for this email.");
  const user = addUser(db, { name, email, role: "caregiver" });
  db.caregiverProfiles.push({
    _id: createId(),
    userId: user._id,
    phone: assertText(body.phone),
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
  });
  return created({ message: "Check your inbox to verify your caregiver account.", email, deliveryMethod: "email" });
}

/**
 * Preview login: any password is accepted and the persona is chosen by email.
 * A sample user's own email signs in as that user; unknown emails sign in as family.
 */
function login({ db, body }) {
  const email = assertText(body.email).toLowerCase();
  if (!email || !EMAIL_PATTERN.test(email) || typeof body.password !== "string" || !body.password) {
    throw new HttpError(422, "A valid email and password are required.");
  }

  const personaRole = Object.keys(PERSONA_EMAILS).find((role) => PERSONA_EMAILS[role] === email);
  if (personaRole) {
    const session = setPersona({
      role: personaRole,
      caregiverStatus: "approved",
      scenario: getSession().scenario === "empty" ? "default" : getSession().scenario,
    });
    return { user: toSessionUser(db, findUser(db, session.userId)) };
  }

  let user = findUserByEmail(db, email) || findUser(db, PERSONA_USER_IDS.family);
  if (user.role === "elderly") user = findUser(db, PERSONA_USER_IDS.family);
  // There is no inbox in preview mode, so signing in also completes email verification.
  user.isVerified = true;
  signInAsUser(user);
  return { user: toSessionUser(db, user) };
}

function googleLogin({ db, body }) {
  if (!body?.credential) throw new HttpError(422, "Google credential is required.");
  const session = setPersona({ role: "family", scenario: getSession().scenario === "empty" ? "default" : getSession().scenario });
  return { user: toSessionUser(db, findUser(db, session.userId)) };
}

function getCurrentUser({ db, user }) {
  return { user: toSessionUser(db, user) };
}

function updateFamilyAccount({ db, user, body }) {
  const name = assertText(body.name);
  const email = assertText(body.email).toLowerCase();
  const details = {};
  if (!name || name.length > 100) details.name = "Name must be between 1 and 100 characters.";
  if (!email || !EMAIL_PATTERN.test(email)) details.email = "Enter a valid email address.";
  if (Object.keys(details).length) throw new HttpError(422, "Please correct the highlighted fields.", details);

  const emailChanged = email !== user.email;
  if (emailChanged) {
    if (!user.hasPassword) {
      throw new HttpError(422, "This Google-linked account cannot change its email here.", {
        email: "Google manages the sign-in email for this account.",
      });
    }
    if (!body.currentPassword) {
      throw new HttpError(422, "Enter your current password to change the email address.", {
        currentPassword: "Current password is required for an email change.",
      });
    }
    if (db.users.some((entry) => entry.email === email && entry._id !== user._id)) {
      throw new HttpError(409, "An account already exists for this email.", {
        email: "Choose an email address that is not already registered.",
      });
    }
  }

  user.name = name;
  user.email = email;
  user.updatedAt = nowIso();

  if (emailChanged) {
    user.isVerified = false;
    signOut();
    return {
      email: user.email,
      requiresEmailVerification: true,
      message: "Email updated. Open the verification link sent to your new address before signing in again.",
    };
  }
  return { user: toSessionUser(db, user), requiresEmailVerification: false, message: "Account information updated." };
}

function logout() {
  signOut();
  return { message: "Signed out." };
}

function verifyEmail({ db, query }) {
  if (!query.token) throw new HttpError(422, "Verification token is required.");
  if (query.token === "expired" || query.token === "invalid") {
    throw new HttpError(400, "This verification link is invalid or has expired.");
  }
  for (const user of db.users) {
    if (!user.isVerified && ["family", "caregiver"].includes(user.role)) user.isVerified = true;
  }
  return { message: "Email verified. You can now sign in." };
}

function resendVerification({ body }) {
  if (!assertText(body.email)) throw new HttpError(422, "Email is required.");
  return { message: "If an unverified account exists, a new link has been sent." };
}

function forgotPassword({ body }) {
  const email = assertText(body.email).toLowerCase();
  if (!email || !EMAIL_PATTERN.test(email)) throw new HttpError(422, "Enter a valid email address.");
  return { message: "If an account exists for that email, a password reset link has been sent." };
}

function resetPassword({ body }) {
  const details = {};
  if (!body.token) details.token = "Reset token is required.";
  if (typeof body.password !== "string" || body.password.length < 8) {
    details.password = "Password must contain at least 8 characters.";
  }
  if (body.confirmPassword !== undefined && body.password !== body.confirmPassword) {
    details.confirmPassword = "Passwords do not match.";
  }
  if (Object.keys(details).length) throw new HttpError(422, "Please correct the highlighted fields.", details);
  if (body.token === "expired" || body.token === "invalid") {
    throw new HttpError(400, "This password reset link is invalid or has expired.");
  }
  return { message: "Password updated. You can now sign in with your new password." };
}

export const authRoutes = [
  ["POST", "/auth/signup", signup, { public: true }],
  ["POST", "/auth/caregiver/signup", caregiverSignup, { public: true }],
  ["POST", "/auth/login", login, { public: true }],
  ["POST", "/auth/google", googleLogin, { public: true }],
  ["GET", "/auth/verify-email", verifyEmail, { public: true }],
  ["POST", "/auth/resend-verification", resendVerification, { public: true }],
  ["POST", "/auth/forgot-password", forgotPassword, { public: true }],
  ["POST", "/auth/reset-password", resetPassword, { public: true }],
  ["GET", "/auth/me", getCurrentUser],
  ["PATCH", "/auth/account", updateFamilyAccount, { roles: ["family"] }],
  ["POST", "/auth/logout", logout, { public: true }],
];
