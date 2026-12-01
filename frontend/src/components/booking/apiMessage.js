import { normalizeApiError } from "../../services/api.js";

/* Keys the server puts in `details` that are codes, not sentences for people. */
const NOT_MESSAGES = new Set(["code", "entitlement", "applicationStatus"]);

/**
 * The most specific sentence the server gave for a failed request: a single
 * field message when there is exactly one, otherwise its general message
 * ("A booking can be completed only after its final visit ends."), otherwise
 * the transport explanation (offline, timeout, server problem).
 *
 * Reads the API's error envelope (`{ error: { message, details } }`) through
 * `normalizeApiError`.
 *
 * @param {unknown} error - Thrown value from an API call; a string is returned as it is.
 * @returns {string} Message for the person.
 * @sideEffects None.
 */
export function apiMessage(error) {
  if (typeof error === "string") {
    return error;
  }

  const normalized = normalizeApiError(error);
  const fieldMessages = Object.entries(normalized.details || {})
    .filter(([name, value]) => !NOT_MESSAGES.has(name) && typeof value === "string" && value)
    .map(([, value]) => value);

  return fieldMessages.length === 1 ? fieldMessages[0] : normalized.message;
}
