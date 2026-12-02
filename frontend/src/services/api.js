import axios from "axios";
import { GENERIC_SERVER_MESSAGES } from "../lib/serverMessages.js";

/*
 * Request timeout. The hosted API runs on a free Render instance that sleeps
 * when idle and takes 30–60 s to wake, so production builds wait up to 60 s by
 * default: a judge's first sign-in must not fail while the server wakes. Local
 * development and the sample-data preview keep 12 s, so an unreachable local API
 * is reported quickly, and sample-data builds keep it too (the preview's cold-start
 * scenario is designed around it).
 * `VITE_API_TIMEOUT_MS` overrides both.
 */
const DEFAULT_TIMEOUT_MS = import.meta.env.PROD && !__PC_MOCK__ ? 60000 : 12000;
const configuredTimeout = Number(import.meta.env.VITE_API_TIMEOUT_MS);
const requestTimeout = Number.isFinite(configuredTimeout) && configuredTimeout > 0
  ? configuredTimeout
  : DEFAULT_TIMEOUT_MS;

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api",
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
  timeout: requestTimeout,
});

let unauthorizedHandler = null;

/**
 * Registers the single listener told when the server rejects a signed-in request
 * with 401. AuthProvider is the only caller; it clears the session once and the
 * route guard then sends the user to `/login` with the page they were on.
 * @param {(() => void)|null} handler - Listener, or null to remove it.
 * @returns {void}
 * @sideEffects Replaces the module-level listener.
 */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === "function" ? handler : null;
}

/**
 * Tells whether a request targets the authentication endpoints, whose 401 answers
 * mean "wrong credentials" or "no session yet" rather than "your session expired".
 * @param {string} [url] - Request URL as passed to Axios.
 * @returns {boolean} True for `/auth/*` requests.
 * @sideEffects None.
 */
function isAuthEndpoint(url) {
  const path = String(url || "").replace(/^https?:\/\/[^/]+/i, "").replace(/^\/api(?=\/)/, "");
  return path.startsWith("/auth/") || path === "/auth";
}

/*
 * Slow-request signal. A request still unanswered after SLOW_REQUEST_MS is
 * counted as "slow" until it settles, so a screen can say the server is waking
 * up instead of looking frozen (see `hooks/useSlowRequests.js`). Pages do not
 * need to do anything; every request through `api` takes part.
 */
const SLOW_REQUEST_MS = 5000;
const slowRequestListeners = new Set();
let slowRequestCount = 0;

/**
 * Tells subscribers that the number of slow requests changed.
 * @returns {void}
 * @sideEffects Calls every registered listener.
 */
function emitSlowRequests() {
  for (const listener of slowRequestListeners) listener();
}

/**
 * Stops watching a request and, if it had been counted as slow, uncounts it.
 * @param {object|undefined} config - Axios request config.
 * @returns {void}
 * @sideEffects Clears the request's timer; may notify listeners.
 */
function settleSlowRequest(config) {
  const watch = config?.slowWatch;
  if (!watch) return;

  window.clearTimeout(watch.timer);

  if (watch.isSlow) {
    watch.isSlow = false;
    slowRequestCount = Math.max(0, slowRequestCount - 1);
    emitSlowRequests();
  }
}

/**
 * Subscribes to changes in the number of slow requests (for useSyncExternalStore).
 * @param {() => void} listener - Called after every change.
 * @returns {() => void} Unsubscribe function.
 * @sideEffects Registers the listener.
 */
export function subscribeSlowRequests(listener) {
  slowRequestListeners.add(listener);
  return () => slowRequestListeners.delete(listener);
}

/**
 * Returns how many requests have been waiting longer than SLOW_REQUEST_MS.
 * @returns {number} Count of slow, unsettled requests.
 * @sideEffects None.
 */
export function getSlowRequestCount() {
  return slowRequestCount;
}

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const watch = { isSlow: false, timer: 0 };
    watch.timer = window.setTimeout(() => {
      watch.isSlow = true;
      slowRequestCount += 1;
      emitSlowRequests();
    }, SLOW_REQUEST_MS);
    config.slowWatch = watch;
  }

  return config;
});

api.interceptors.response.use(
  (response) => {
    settleSlowRequest(response.config);
    return response;
  },
  (error) => {
    settleSlowRequest(error?.config);

    if (
      error?.response?.status === 401
      && !isAuthEndpoint(error.config?.url)
      && unauthorizedHandler
    ) {
      unauthorizedHandler();
    }
    return Promise.reject(error);
  },
);

/**
 * Classifies a failed request that never received an answer from the server.
 * @param {unknown} error - Error thrown by an API service call.
 * @returns {"timeout"|"offline"|"network"|null} Transport failure kind, or null when the server answered.
 * @sideEffects None.
 */
export function getTransportFailure(error) {
  if (!error || error.response) return null;
  if (error.code === "ERR_CANCELED") return null;
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") return "timeout";
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  if (error.code === "ERR_NETWORK" || error.request || error.isAxiosError) return "network";
  return null;
}

/**
 * Tells whether a failed request carries only a generic server-error message.
 * @param {unknown} error - Error thrown by an API service call.
 * @returns {boolean} True for a 5xx answer whose message names no cause.
 * @sideEffects None.
 */
export function isGenericServerError(error) {
  const status = error?.response?.status || 0;
  const message = error?.response?.data?.error?.message || "";
  return status >= 500 && (!message || GENERIC_SERVER_MESSAGES.has(message));
}

const TRANSPORT_MESSAGES = {
  timeout: "The server took too long to answer. It may be waking up — please try again in a moment.",
  offline: "You are offline. Check your connection and try again.",
  network: "We could not reach the server. Check your connection and try again.",
};

/**
 * Converts Axios and API failures into one UI-safe error shape.
 * The server's own message and field `details` are always preferred; timeouts,
 * offline, unreachable and server (5xx) failures each get their own message.
 * @param {unknown} error - Error thrown by an API service call.
 * @returns {{message: string, details: Record<string, string>|null, status: number|null, code: "timeout"|"offline"|"network"|"server"|null}} Normalized client error.
 * @sideEffects None.
 */
export function normalizeApiError(error) {
  const status = error?.response?.status || null;
  const serverError = error?.response?.data?.error;
  const transportFailure = getTransportFailure(error);
  let code = transportFailure;
  let message = isGenericServerError(error) ? "" : serverError?.message || "";

  if (!message && transportFailure) {
    message = TRANSPORT_MESSAGES[transportFailure];
  }

  if (status && status >= 500) {
    code = "server";
    if (!message) message = "The server had a problem. Please try again in a moment.";
  }

  return {
    message: message || "We could not complete that request.",
    details: serverError?.details || null,
    status,
    code,
  };
}

export function buildCareTaskPayload(task) {
  return {
    title: task.title,
    instructions: task.instructions || "",
    priority: task.priority || "medium",
    visitDate: task.visitDate || "",
    elderlyProfileId: task.elderlyProfileId,
    caregiverUserId: task.caregiverUserId || undefined,
  };
}
