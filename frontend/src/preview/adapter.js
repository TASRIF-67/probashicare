import { AxiosError, CanceledError } from "axios";
import { PREVIEW_LATENCY_MS } from "./config.js";
import { isSessionExpired, planRequest, recordSuccess } from "./faults.js";
import { adminRoutes } from "./handlers/admin.js";
import { authRoutes } from "./handlers/auth.js";
import { bookingRoutes } from "./handlers/bookings.js";
import { caregiverRoutes } from "./handlers/caregivers.js";
import { careVisitRoutes } from "./handlers/careVisit.js";
import { doctorRoutes } from "./handlers/doctor.js";
import { elderlyRoutes } from "./handlers/elderly.js";
import { groceryRoutes } from "./handlers/grocery.js";
import { notificationRoutes } from "./handlers/notifications.js";
import { storeLocatorRoutes } from "./handlers/storeLocator.js";
import { subscriptionRoutes } from "./handlers/subscriptions.js";
import { wellnessRoutes } from "./handlers/wellness.js";
import { HttpError, HttpResult, compilePath } from "./http.js";
import { getCurrentUser, getDatabase, persistDatabase } from "./store.js";

/**
 * Axios adapter that answers every API call from the in-memory preview database.
 * Installed with `api.defaults.adapter = previewAdapter`, it replaces the HTTP
 * transport entirely, so no request to the real API is ever made in preview mode.
 */

const STATUS_TEXT = { 200: "OK", 201: "Created", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 409: "Conflict", 422: "Unprocessable Entity", 500: "Internal Server Error", 501: "Not Implemented" };

function health() {
  return { status: "ok" };
}

// Order matters only where a literal segment and a parameter could both match;
// each group lists its literal routes before its parameterised ones.
const ROUTES = [
  ["GET", "/health", health, { public: true }],
  ...authRoutes,
  ...bookingRoutes,
  ...caregiverRoutes,
  ...careVisitRoutes,
  ...wellnessRoutes,
  ...elderlyRoutes,
  ...groceryRoutes,
  ...storeLocatorRoutes,
  ...doctorRoutes,
  ...notificationRoutes,
  ...subscriptionRoutes,
  ...adminRoutes,
].map(([method, path, handler, options = {}]) => ({ method, path, match: compilePath(path), handler, options }));

export const PREVIEW_ROUTE_COUNT = ROUTES.length;

function baseLatency() {
  const { minimum, maximum } = PREVIEW_LATENCY_MS;
  return minimum + Math.random() * (maximum - minimum);
}

/**
 * Waits for the simulated response time while behaving like a real Axios transport:
 * the request's `timeout` rejects with Axios's own timeout error (`ECONNABORTED`, or
 * `ETIMEDOUT` when `transitional.clarifyTimeoutError` is set; no `response`), and an
 * aborted `signal` rejects with `CanceledError`.
 */
function waitForResponse(config, duration) {
  return new Promise((resolve, reject) => {
    const request = { preview: true };
    const timeout = Number(config.timeout) || 0;
    const signal = config.signal;
    let timer = null;

    function finish(callback, value) {
      window.clearTimeout(timer);
      if (signal?.removeEventListener) signal.removeEventListener("abort", onAbort);
      callback(value);
    }

    function onAbort() {
      finish(reject, new CanceledError(null, config, request));
    }

    if (signal?.aborted) {
      onAbort();
      return;
    }
    if (signal?.addEventListener) signal.addEventListener("abort", onAbort);

    if (timeout > 0 && duration >= timeout) {
      timer = window.setTimeout(() => {
        const message = config.timeoutErrorMessage || "timeout of " + timeout + "ms exceeded";
        const code = config.transitional?.clarifyTimeoutError ? AxiosError.ETIMEDOUT : AxiosError.ECONNABORTED;
        finish(reject, new AxiosError(message, code, config, request));
      }, timeout);
      return;
    }
    timer = window.setTimeout(() => finish(resolve), duration);
  });
}

/** Splits an Axios request into an API path (without base URL or `/api`) and its query. */
function readLocation(config) {
  let url = String(config.url || "");
  const base = String(config.baseURL || "");
  if (base && url.startsWith(base)) url = url.slice(base.length);
  url = url.replace(/^https?:\/\/[^/]+/i, "");

  const [rawPath, rawQuery = ""] = url.split("?");
  let path = rawPath.replace(/^\/api(?=\/|$)/, "");
  if (!path.startsWith("/")) path = "/" + path;
  if (path.length > 1) path = path.replace(/\/+$/, "");

  const query = {};
  for (const [key, value] of new URLSearchParams(rawQuery)) query[key] = value;
  for (const [key, value] of Object.entries(config.params || {})) {
    // Axios drops null and undefined parameters; everything else reaches Express as text.
    if (value !== undefined && value !== null) query[key] = String(value);
  }
  return { path, query };
}

function readBody(config) {
  const data = config.data;
  if (data === undefined || data === null || data === "") return { body: {}, form: null };
  if (typeof FormData !== "undefined" && data instanceof FormData) return { body: {}, form: data };
  if (typeof data === "string") {
    try {
      return { body: JSON.parse(data) ?? {}, form: null };
    } catch {
      return { body: {}, form: null };
    }
  }
  return { body: data, form: null };
}

function toResponse(config, status, payload) {
  return {
    // A JSON round trip mirrors the network: dates become strings, `undefined` disappears,
    // and the application can never mutate the preview database by reference.
    data: JSON.parse(JSON.stringify(payload)),
    status,
    statusText: STATUS_TEXT[status] || "",
    headers: { "content-type": "application/json; charset=utf-8", "x-probashicare-preview": "1" },
    config,
    request: { preview: true },
  };
}

function reject(config, status, message, details = null) {
  const response = toResponse(config, status, { success: false, error: { message, details } });
  return Promise.reject(
    new AxiosError(
      "Request failed with status code " + status,
      status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST,
      config,
      response.request,
      response,
    ),
  );
}

/** What Axios reports when the server cannot be reached at all: no `response`. */
function rejectNetworkError(config) {
  return Promise.reject(new AxiosError("Network Error", AxiosError.ERR_NETWORK, config, { preview: true }));
}

const INJECTED_STATUS_MESSAGES = {
  401: "Authentication required.",
  403: "You do not have permission to perform this action.",
  409: "A record with that unique information already exists.",
  422: "Please correct the submitted information.",
  429: "Too many requests. Please try again shortly.",
  500: "An unexpected server error occurred.",
  502: "The server is temporarily unavailable.",
  503: "The server is temporarily unavailable.",
  504: "The server took too long to respond.",
};

function rejectInjectedStatus(config, status, method, path) {
  const message =
    status === 404
      ? "Route not found: " + method + " /api" + path
      : INJECTED_STATUS_MESSAGES[status] || (status >= 500 ? INJECTED_STATUS_MESSAGES[500] : "The request could not be completed.");
  return reject(config, status, message);
}

function recordUnhandled(method, url) {
  console.warn("[preview] unhandled", method, url);
  try {
    window.__previewUnhandled = window.__previewUnhandled || [];
    window.__previewUnhandled.push(method + " " + url);
  } catch {
    // Diagnostics only.
  }
}

export async function previewAdapter(config) {
  const method = String(config.method || "get").toUpperCase();
  const { path, query } = readLocation(config);

  // Failure and latency injection (`faults.js`); with nothing switched on this is a no-op.
  const fault = planRequest(method, path);
  try {
    await waitForResponse(config, baseLatency() + fault.extraDelayMs);
  } finally {
    fault.settle();
  }
  if (fault.failure) {
    return fault.failure.status ? rejectInjectedStatus(config, fault.failure.status, method, path) : rejectNetworkError(config);
  }

  let route = null;
  let params = null;
  for (const candidate of ROUTES) {
    if (candidate.method !== method) continue;
    params = candidate.match(path);
    if (params) {
      route = candidate;
      break;
    }
  }

  if (!route) {
    recordUnhandled(method, path);
    return reject(config, 501, "Preview mode has no sample handler for " + method + " " + path + ".");
  }

  const db = getDatabase();
  const user = getCurrentUser();
  if (!route.options.public) {
    // `preview401`: the session has expired, in the words the backend uses for a stale cookie.
    if (isSessionExpired()) return reject(config, 401, "Your session is invalid or has expired.");
    if (!user) return reject(config, 401, "Authentication required.");
    if (route.options.roles && !route.options.roles.includes(user.role)) {
      return reject(config, 403, "You do not have permission to perform this action.");
    }
  }

  const { body, form } = readBody(config);
  let changed = method !== "GET";
  const context = {
    db,
    user,
    params,
    query,
    body,
    file: (field) => (form ? form.get(field) : null),
    touch: () => {
      changed = true;
    },
  };

  try {
    const result = await route.handler(context);
    if (changed) persistDatabase();
    recordSuccess(method, path);
    if (result instanceof HttpResult) return toResponse(config, result.status, { success: true, data: result.data });
    return toResponse(config, 200, { success: true, data: result });
  } catch (error) {
    if (error instanceof HttpError) return reject(config, error.status, error.message, error.details);
    console.error("[preview] handler failed", method, path, error);
    return reject(config, 500, "An unexpected server error occurred.");
  }
}
