/*
 * Formatting helpers that are NOT care-event times: money, counts, relative
 * ages ("3 hours ago"), billing dates in the viewer's own zone, names and
 * error messages. Care-event times belong to lib/careTime.js.
 */
import { toDate } from "./careTime.js";
import { GENERIC_SERVER_MESSAGES } from "./serverMessages.js";

const TAKA = "৳";
const MINUS = "−";
const LOCALE = "en-GB";

const wholeNumber = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0, useGrouping: false });

/**
 * Groups an integer string in thousands: "12499" → "12,499".
 * @param {string} digits - Unsigned integer digits.
 * @returns {string} Grouped digits.
 */
function groupThousands(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Formats a taka amount: "৳1,850". Decimals appear only when they are not
 * zero ("৳711.10"). Returns an em dash for a missing or non-numeric amount.
 * @param {number|string|null|undefined} amount - Amount in taka.
 * @param {{symbol?: boolean}} [options] - Pass `symbol: false` for the bare number.
 * @returns {string} Formatted amount.
 */
export function formatMoney(amount, { symbol = true } = {}) {
  const value = typeof amount === "string" && amount.trim() !== "" ? Number(amount) : amount;

  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }

  const rounded = Math.round(Math.abs(value) * 100) / 100;
  const whole = Math.trunc(rounded);
  const cents = Math.round((rounded - whole) * 100);
  const number = groupThousands(wholeNumber.format(whole)) + (cents > 0 ? `.${String(cents).padStart(2, "0")}` : "");
  const sign = value < 0 && rounded > 0 ? MINUS : "";

  return `${sign}${symbol ? TAKA : ""}${number}`;
}

/**
 * Formats a count with thousands separators: 12499 → "12,499".
 * @param {number|null|undefined} value - Count.
 * @returns {string} Formatted count, or an em dash when missing.
 */
export function formatCount(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }

  return (value < 0 ? MINUS : "") + groupThousands(wholeNumber.format(Math.abs(Math.round(value))));
}

/**
 * Chooses the singular or plural noun: plural(1, "visit") → "1 visit".
 * @param {number} count - Quantity.
 * @param {string} singular - Singular noun.
 * @param {string} [pluralForm] - Plural noun; defaults to singular + "s".
 * @returns {string} Count and noun.
 */
export function plural(count, singular, pluralForm = `${singular}s`) {
  return `${formatCount(count)} ${count === 1 ? singular : pluralForm}`;
}

/**
 * The age of a moment in the viewer's terms: "just now", "5 minutes ago",
 * "3 hours ago", "yesterday", "4 days ago", then a date ("12 Nov").
 * For notification ages and activity feeds — not for care events, which state
 * their Bangladesh time.
 * @param {Date|string|number} value - Past (or near-future) instant.
 * @param {Date|number} [now] - Clock override for tests.
 * @returns {string} Relative age, or "" for an invalid value.
 */
export function formatRelativeTime(value, now = new Date()) {
  const date = toDate(value);
  const current = toDate(now);

  if (!date || !current) {
    return "";
  }

  const seconds = Math.round((current.getTime() - date.getTime()) / 1000);

  if (seconds < 0) {
    const ahead = -seconds;
    if (ahead < 60) return "in a moment";
    if (ahead < 3600) return `in ${plural(Math.round(ahead / 60), "minute")}`;
    if (ahead < 86400) return `in ${plural(Math.round(ahead / 3600), "hour")}`;
    if (ahead < 7 * 86400) return `in ${plural(Math.round(ahead / 86400), "day")}`;
    return formatViewerDate(date);
  }

  if (seconds < 45) return "just now";
  if (seconds < 3600) return `${plural(Math.max(1, Math.round(seconds / 60)), "minute")} ago`;
  if (seconds < 86400) return `${plural(Math.round(seconds / 3600), "hour")} ago`;
  if (seconds < 2 * 86400) return "yesterday";
  if (seconds < 7 * 86400) return `${plural(Math.round(seconds / 86400), "day")} ago`;

  return formatViewerDate(date);
}

/**
 * A date in the viewer's own zone, for billing and account dates:
 * "12 Nov" this year, "12 Nov 2025" otherwise.
 * @param {Date|string|number} value - Instant.
 * @param {{year?: boolean|"auto", month?: "short"|"long", timeZone?: string}} [options] - Display options.
 * @returns {string} Date, or "" for an invalid value.
 */
export function formatViewerDate(value, { year = "auto", month = "short", timeZone } = {}) {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  const parts = {};
  for (const part of new Intl.DateTimeFormat(LOCALE, { day: "numeric", month, year: "numeric", timeZone }).formatToParts(date)) {
    parts[part.type] = part.value;
  }

  const thisYear = new Intl.DateTimeFormat(LOCALE, { year: "numeric", timeZone }).format(new Date());
  const showYear = year === true || (year === "auto" && parts.year !== thisYear);

  return `${parts.day} ${parts.month}${showYear ? ` ${parts.year}` : ""}`;
}

/**
 * Turns a stored enum value into words: "out-for-delivery" → "Out for delivery".
 * @param {string|null|undefined} value - Stored value.
 * @returns {string} Sentence-case label.
 */
export function humanize(value) {
  const text = String(value ?? "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

/**
 * Initials for an avatar. Latin names give two letters ("Rahima Begum" → "RB");
 * other scripts give the first grapheme, so a Bengali conjunct stays whole.
 * @param {string|null|undefined} name - Person's name.
 * @returns {string} One or two characters, or "" when there is no name.
 */
export function getInitials(name) {
  const words = String(name ?? "").trim().split(/\s+/).filter(Boolean);

  if (words.length === 0) {
    return "";
  }

  const first = firstGrapheme(words[0]);

  if (!/^[A-Za-zÀ-ɏ]$/.test(first)) {
    return first;
  }

  const last = words.length > 1 ? firstGrapheme(words[words.length - 1]) : "";
  return (first + (/^[A-Za-zÀ-ɏ]$/.test(last) ? last : "")).toUpperCase();
}

/**
 * Returns the first user-perceived character of a word.
 * @param {string} word - Text.
 * @returns {string} First grapheme cluster.
 */
function firstGrapheme(word) {
  if (typeof Intl.Segmenter === "function") {
    const iterator = new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(word)[Symbol.iterator]();
    const first = iterator.next();
    return first.done ? "" : first.value.segment;
  }

  return Array.from(word)[0] || "";
}

/**
 * Field messages from a failed request, as `{ fieldName: "message" }`.
 * Reads the API envelope `{ success: false, error: { message, details } }`
 * (`details` maps a field to its message), and the older `errors` shapes.
 * Entries that are not text are left out. Returns `{}` when there are none.
 * @param {unknown} error - Thrown value (axios error).
 * @returns {Record<string, string>} Field messages.
 */
export function getFieldErrors(error) {
  const data = error?.response?.data;
  const source = data?.error?.details ?? data?.details ?? data?.errors;
  const fields = {};

  if (Array.isArray(source)) {
    for (const item of source) {
      const name = item?.field || item?.path || item?.param;
      const message = item?.message || item?.msg;
      if (name && typeof message === "string") fields[name] = message;
    }
  } else if (source && typeof source === "object") {
    for (const [name, value] of Object.entries(source)) {
      const message = typeof value === "string" ? value : value?.message;
      if (typeof message === "string" && message) fields[name] = message;
    }
  }

  return fields;
}

/**
 * The most specific message available for a failed request, in this order:
 * the API envelope's own message (`error.response.data.error.message`), the
 * first field message in its `details`, the older `message` / `errors` shapes,
 * a network or timeout explanation, and only then the fallback. Never show a
 * bare "something went wrong" when the server said why. For per-field messages
 * use `getFieldErrors`.
 * @param {unknown} error - Thrown value (axios error, Error or string).
 * @param {string} [fallback] - Used when nothing more specific exists.
 * @returns {string} Message for the person.
 */
export function getErrorMessage(error, fallback = "That did not go through. Please try again.") {
  if (!error) {
    return fallback;
  }

  if (typeof error === "string") {
    return error;
  }

  const data = error.response?.data;

  // A 5xx answer with only the generic "unexpected error" text: the caller's own
  // words ("The approval was not sent. Please try again.") say more.
  if (error.response?.status >= 500 && GENERIC_SERVER_MESSAGES.has(data?.error?.message || "")) {
    return fallback;
  }

  if (data) {
    const envelope = data.error;

    if (envelope && typeof envelope === "object" && typeof envelope.message === "string" && envelope.message) {
      return envelope.message;
    }

    const firstField = Object.values(getFieldErrors(error))[0];
    if (firstField) return firstField;

    if (Array.isArray(data.errors) && typeof data.errors[0] === "string") return data.errors[0];
    if (typeof data.message === "string" && data.message) return data.message;
    if (typeof envelope === "string" && envelope) return envelope;
    if (typeof data === "string" && data.length < 300) return data;
  }

  if (error.code === "ERR_NETWORK" || error.message === "Network Error") {
    return "We can't reach the server. Check your connection and try again.";
  }

  if (error.code === "ECONNABORTED" || /timeout/i.test(error.message || "")) {
    return "The server is taking too long to answer. Try again in a moment.";
  }

  return typeof error.message === "string" && error.message && !/^Request failed with status code/.test(error.message)
    ? error.message
    : fallback;
}
