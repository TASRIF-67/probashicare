import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { api } from "../services/api.js";
import { PREVIEW_ROUTE_COUNT, previewAdapter } from "./adapter.js";
import {
  PERSONA_EMAILS,
  PREVIEW_CAREGIVER_STATUSES,
  PREVIEW_COLD_START_SCENARIO,
  PREVIEW_QUERY_PARAMETERS,
  PREVIEW_ROLES,
  PREVIEW_SCENARIOS,
  PREVIEW_STORAGE_KEYS,
} from "./config.js";
import { applyFaultSettings, clearFaults, describeFaults } from "./faults.js";
import { isPreviewHostAllowed, refusePreviewHost } from "./host.js";
import { PreviewControl } from "./PreviewControl.jsx";
import {
  getCurrentUser,
  getDatabase,
  getSession,
  loadDatabase,
  loadSession,
  persistDatabase,
  resetDatabase,
  setPersona,
  signOut,
} from "./store.js";
import { tabStorage } from "./storage.js";
import { installGoogleIdentityStub } from "./thirdParty.js";

/**
 * Preview mode entry point.
 *
 * `main.jsx` reaches this file only through a dynamic import behind the compile-time
 * sample-data switch, so a normal build drops that branch and emits none of the preview
 * code. Nothing here depends on the Vite mode name.
 *
 * Contract with the shell:
 *   - call `setupPreview()` before the first render. It is synchronous and returns `true`.
 *     On a host where sample data must not run it renders a full-page notice, logs one
 *     console error and throws `PreviewHostRefusedError` so the application never mounts;
 *     do not catch that error and mount the application anyway.
 *   - call `mountPreviewControl()` once after the application has mounted.
 *   - a shell that uses an in-memory router may call `takePreviewStartPath()` for its
 *     first entry (the route a persona switch asked for before it reloaded the page).
 */

export { isPreviewHostAllowed } from "./host.js";
export { takePreviewStartPath } from "./navigation.js";

/** A demo bundle is a production-style build of the sample-data app; the dev server is not. */
const IS_DEMO_BUILD = Boolean(import.meta.env.PROD);

let active = false;
let controlMode = "full";

function readChoice(value, allowed) {
  return value && allowed.includes(value) ? value : null;
}

/**
 * `previewChrome=off` hides the control for the rest of the tab. On the dev server it is
 * removed entirely (screenshots rely on that); in a demo build the sample-data indicator
 * is permanent, so the control shrinks to a small corner label instead.
 */
function readControlMode(parameters) {
  const requested = parameters.get("previewChrome");
  if (requested === "off" || requested === "on") tabStorage.set(PREVIEW_STORAGE_KEYS.chrome, requested);
  if (tabStorage.get(PREVIEW_STORAGE_KEYS.chrome) !== "off") return "full";
  return IS_DEMO_BUILD ? "label" : "none";
}

/**
 * The family dashboard automatically opens a "rate completed care" dialog for any completed
 * booking without feedback, once per browser tab. The sample data deliberately keeps one such
 * booking so feedback can be demonstrated from the Bookings page, so for a freshly seeded
 * database that automatic dialog is marked as already dismissed (using the page's own
 * session key) to keep the dashboard visible. `?previewPrompts=on` leaves it untouched.
 */
function settleAutomaticPrompts(db, parameters) {
  if (db.meta.promptsSettled) return;
  const keepPrompts = parameters.get("previewPrompts") === "on";
  try {
    // This key belongs to the page, which reads `sessionStorage` directly, so the
    // preview storage fallback would not reach it.
    for (const booking of db.bookings) {
      if (booking.status !== "completed") continue;
      if (db.caregiverReviews.some((review) => review.bookingId === booking._id)) continue;
      const key = "caregiver-feedback-prompt-" + booking._id;
      if (keepPrompts) window.sessionStorage.removeItem(key);
      else window.sessionStorage.setItem(key, "dismissed");
    }
  } catch {
    // Session storage is optional; the dialog simply appears as it would in production.
  }
  db.meta.promptsSettled = true;
  persistDatabase();
}

/** Applies `previewRole`, `previewCaregiverStatus` and the account part of `previewScenario`. */
function applyPersonaParameters(parameters, scenarioNames) {
  const role = readChoice(parameters.get("previewRole"), PREVIEW_ROLES);
  const caregiverStatus = readChoice(parameters.get("previewCaregiverStatus"), PREVIEW_CAREGIVER_STATUSES);
  const scenario = scenarioNames.find((name) => PREVIEW_SCENARIOS.includes(name)) || null;

  if (role || caregiverStatus || scenario) {
    // URL switches fully determine the persona so screenshots are reproducible:
    // anything not stated falls back to its default rather than to earlier tab state.
    const nextRole = role || (caregiverStatus ? "caregiver" : "family");
    setPersona({ role: nextRole, caregiverStatus: caregiverStatus || "approved", scenario: scenario || "default" });
  } else if (getSession().userId && !getCurrentUser()) {
    signOut();
  }
}

/** Applies the failure and latency parameters documented at the top of `config.js`. */
function applyFaultParameters(parameters, scenarioNames) {
  const input = {};
  if (parameters.has("previewSlow")) input.slow = parameters.get("previewSlow");
  if (parameters.has("previewFail")) input.fail = parameters.get("previewFail");
  if (parameters.has("previewFailOnce")) input.failOnce = parameters.get("previewFailOnce");
  if (parameters.has("preview401")) input.expire = parameters.get("preview401");
  if (scenarioNames.includes(PREVIEW_COLD_START_SCENARIO)) input.coldStart = true;
  if (Object.keys(input).length) applyFaultSettings(input);
}

function stripPreviewParameters(url) {
  const parameters = url.searchParams;
  if (!PREVIEW_QUERY_PARAMETERS.some((name) => parameters.has(name))) return;
  for (const name of PREVIEW_QUERY_PARAMETERS) parameters.delete(name);
  try {
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  } catch {
    // `file:` pages and sandboxed frames may not rewrite their URL; the parameters just stay visible.
  }
}

/**
 * Prepares preview mode before React renders: checks the host, restores or seeds the
 * sample database, applies URL switches, and replaces the Axios transport. It is
 * synchronous, so the persona chosen by `?previewRole=` is in place before the first
 * `/auth/me` call.
 * @returns {true} Always `true`; throws `PreviewHostRefusedError` on a refused host.
 */
export function setupPreview() {
  if (!isPreviewHostAllowed()) {
    active = false;
    throw refusePreviewHost();
  }

  let url;
  try {
    url = new URL(window.location.href);
  } catch {
    url = new URL("http://localhost/");
  }
  const parameters = url.searchParams;
  const scenarioNames = String(parameters.get("previewScenario") || "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

  loadSession();
  loadDatabase();
  if (parameters.get("previewReset") === "1") resetDatabase();
  settleAutomaticPrompts(getDatabase(), parameters);

  applyPersonaParameters(parameters, scenarioNames);
  applyFaultParameters(parameters, scenarioNames);
  controlMode = readControlMode(parameters);
  stripPreviewParameters(url);

  api.defaults.adapter = previewAdapter;
  installGoogleIdentityStub();
  active = true;

  // Console and test handle: the Axios instance the application uses plus the failure switches,
  // e.g. `__PC_PREVIEW__.faults.apply({ fail: "/bookings:500" })` or `__PC_PREVIEW__.faults.clear()`.
  try {
    window.__PC_PREVIEW__ = {
      api,
      faults: { apply: applyFaultSettings, clear: clearFaults, describe: describeFaults },
      resetData: resetDatabase,
    };
  } catch {
    // Diagnostics only.
  }

  const faults = describeFaults();
  console.info(
    "[preview] ProbashiCare preview mode: " + PREVIEW_ROUTE_COUNT + " API routes answered from in-memory sample data; no backend is contacted. " +
      "Sign in with any password as " + Object.values(PERSONA_EMAILS).join(", ") + "." +
      (faults.length ? " Failure settings on: " + faults.join("; ") + "." : ""),
  );
  return true;
}

/**
 * Mounts the floating control in an isolated shadow root. With `previewChrome=off` the
 * dev server mounts nothing; a demo build keeps a minimal "sample data" corner label.
 */
export function mountPreviewControl() {
  if (!active || controlMode === "none" || document.getElementById("probashicare-preview-control")) return;
  const host = document.createElement("div");
  host.id = "probashicare-preview-control";
  host.dataset.previewControlMode = controlMode;
  document.body.appendChild(host);
  const shadowRoot = host.attachShadow({ mode: "open" });
  createRoot(shadowRoot).render(createElement(PreviewControl, { mode: controlMode }));
}
