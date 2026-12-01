import axios from "axios";

let requestTimeout = 12000;
const configuredTimeout = Number(import.meta.env.VITE_API_TIMEOUT_MS);

// A hosted free backend can take close to a minute to wake after being idle.
// Number converts the text-based Vite environment value into milliseconds.
if (Number.isFinite(configuredTimeout) && configuredTimeout > 0) {
  requestTimeout = configuredTimeout;
}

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

api.interceptors.response.use(
  (response) => response,
  (error) => {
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
  let message = serverError?.message || "";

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
