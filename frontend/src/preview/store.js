import {
  PREVIEW_DATA_VERSION,
  PREVIEW_SNAPSHOT_MAX_AGE_MS,
  PREVIEW_STORAGE_KEYS,
} from "./config.js";
import { clearFaults } from "./faults.js";
import { buildSeedDatabase, PERSONA_USER_IDS } from "./seed.js";
import { tabStorage } from "./storage.js";

/**
 * In-memory preview database plus the preview session.
 *
 * The database is a plain JSON object shaped like the backend collections. It is
 * snapshotted to tab storage (`storage.js`: `sessionStorage`, or a fallback where that is
 * blocked) after every mutation so a reload or a persona switch in the same tab keeps the
 * demonstrated changes. A new tab, "Reset data", or a snapshot older than twelve hours
 * starts again from fresh seed data.
 */

let database = null;
let session = { role: "guest", userId: null, caregiverStatus: "approved", scenario: "default" };
const listeners = new Set();

function readStorage(key) {
  return tabStorage.get(key);
}

function writeStorage(key, value) {
  if (value === null) tabStorage.remove(key);
  else tabStorage.set(key, value);
}

function notify() {
  for (const listener of listeners) listener(session);
}

export function subscribeToPreviewSession(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getDatabase() {
  if (!database) loadDatabase();
  return database;
}

export function loadDatabase() {
  const raw = readStorage(PREVIEW_STORAGE_KEYS.database);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const age = Date.now() - new Date(parsed?.meta?.seededAt || 0).getTime();
      if (parsed?.meta?.version === PREVIEW_DATA_VERSION && age < PREVIEW_SNAPSHOT_MAX_AGE_MS) {
        database = parsed;
        return database;
      }
    } catch {
      // Fall through to a fresh seed.
    }
  }
  database = buildSeedDatabase();
  persistDatabase();
  return database;
}

export function persistDatabase() {
  if (!database) return;
  writeStorage(PREVIEW_STORAGE_KEYS.database, JSON.stringify(database));
}

/** Restores the sample data and switches every failure setting off. */
export function resetDatabase() {
  database = buildSeedDatabase();
  persistDatabase();
  applyScenario(session.scenario);
  clearFaults();
  return database;
}

/** Creates a new 24-character hexadecimal identifier that looks like a MongoDB ObjectId. */
export function createId() {
  const db = getDatabase();
  db.meta.sequence += 1;
  return "65c0ffeeff" + db.meta.sequence.toString(16).padStart(14, "0");
}

export function nowIso() {
  return new Date().toISOString();
}

export function getSession() {
  return session;
}

export function loadSession() {
  const raw = readStorage(PREVIEW_STORAGE_KEYS.session);
  if (raw) {
    try {
      session = { ...session, ...JSON.parse(raw) };
    } catch {
      // Keep the signed-out default.
    }
  }
  return session;
}

function saveSession() {
  writeStorage(PREVIEW_STORAGE_KEYS.session, JSON.stringify(session));
  notify();
}

/** Resolves which sample user a persona selection signs in as. */
export function resolvePersonaUserId(role, caregiverStatus = "approved", scenario = "default") {
  if (role === "family") {
    return scenario === "empty" ? PERSONA_USER_IDS.familyNew : PERSONA_USER_IDS.family;
  }
  if (role === "caregiver") {
    return PERSONA_USER_IDS.caregiverByStatus[caregiverStatus] || PERSONA_USER_IDS.caregiver;
  }
  if (role === "admin") return PERSONA_USER_IDS.admin;
  return null;
}

/**
 * Applies a subscription scenario to the main family persona.
 * `expired` ends Premium two days ago; `default` and `empty` restore the active plan.
 */
export function applyScenario(scenario) {
  const db = getDatabase();
  const subscription = db.subscriptions.find((entry) => entry.family === PERSONA_USER_IDS.family);
  if (!subscription) return;
  const day = 24 * 60 * 60 * 1000;

  if (scenario === "expired") {
    subscription.status = "expired";
    subscription.accessLevel = "core";
    subscription.currentPeriodStartedAt = new Date(Date.now() - 32 * day).toISOString();
    subscription.currentPeriodEndsAt = new Date(Date.now() - 2 * day).toISOString();
    subscription.lastExpiryCheckAt = nowIso();
  } else if (subscription.status === "expired" && db.meta.scenario === "expired") {
    subscription.status = "active";
    subscription.accessLevel = "premium";
    subscription.currentPeriodStartedAt = new Date(Date.now() - 12 * day).toISOString();
    subscription.currentPeriodEndsAt = new Date(Date.now() + 18 * day).toISOString();
  }
  db.meta.scenario = scenario;
  persistDatabase();
}

/** Signs in as one of the built-in personas (or signs out for `guest`). */
export function setPersona({ role, caregiverStatus, scenario }) {
  const nextScenario = scenario || session.scenario || "default";
  const nextStatus = caregiverStatus || (role === "caregiver" ? session.caregiverStatus : "approved") || "approved";
  if (nextScenario !== getDatabase().meta.scenario) applyScenario(nextScenario);
  session = {
    role,
    caregiverStatus: nextStatus,
    scenario: nextScenario,
    userId: resolvePersonaUserId(role, nextStatus, nextScenario),
  };
  saveSession();
  return session;
}

/** Signs in as a specific sample user (used by the login form and Google stub). */
export function signInAsUser(user) {
  let caregiverStatus = "approved";
  if (user.role === "caregiver") {
    const profile = getDatabase().caregiverProfiles.find((entry) => entry.userId === user._id);
    caregiverStatus = profile?.applicationStatus || "draft";
  }
  session = {
    role: user.role,
    caregiverStatus,
    scenario: user._id === PERSONA_USER_IDS.familyNew ? "empty" : session.scenario === "empty" ? "default" : session.scenario,
    userId: user._id,
  };
  saveSession();
  return session;
}

export function signOut() {
  session = { ...session, role: "guest", userId: null };
  saveSession();
}

export function getCurrentUser() {
  if (!session.userId) return null;
  return getDatabase().users.find((user) => user._id === session.userId) || null;
}

/** Default landing route for a persona, mirroring `useAuthRedirect`. */
export function getPersonaHomePath(role, caregiverStatus = "approved", scenario = "default") {
  if (role === "admin") return "/admin";
  if (role === "caregiver") {
    if (caregiverStatus === "approved") return "/caregiver/dashboard";
    if (caregiverStatus === "submitted" || caregiverStatus === "suspended") return "/caregiver/application-status";
    return "/caregiver/application";
  }
  if (role === "family") return scenario === "empty" ? "/onboarding" : "/dashboard";
  return "/";
}
