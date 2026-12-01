/*
 * Care time — the one module that turns stored instants into words.
 *
 * Rule (design spec §8): every care event (visit, report, reading, doctor
 * appointment, essentials deadline) is shown in Bangladesh time and says so.
 * Billing dates and notification ages stay in the viewer's zone (lib/format.js).
 * No `toLocale*String` call belongs anywhere outside this file.
 *
 * Bangladesh is UTC+06:00 all year (no daylight saving), so conversions that
 * must not depend on the runtime's time-zone data use the fixed offset.
 *
 * Three kinds of stored value:
 *   instant        an ISO date-time (checkInAt, appointmentDate, createdAt)
 *   calendar date  a date-only value stored at UTC midnight (birth date,
 *                  booking occurrence date) — format with formatCalendarDate
 *   slot           a calendar date plus "HH:mm-HH:mm" in Bangladesh time
 */

export const CARE_TIME_ZONE = "Asia/Dhaka";
export const CARE_UTC_OFFSET = "+06:00";
export const CARE_ZONE_LABEL = "Bangladesh time";

const CARE_OFFSET_MS = 6 * 60 * 60 * 1000;
const LOCALE = "en-GB";
const EN_DASH = "–";

/**
 * Parses anything date-like into a valid Date, or null.
 * @param {Date|string|number|null|undefined} value - Stored value.
 * @returns {Date|null} Valid date or null.
 */
export function toDate(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** @param {number} value @returns {string} Two-digit string. */
function pad(value) {
  return String(value).padStart(2, "0");
}

/**
 * Wall-clock fields of an instant in Bangladesh, by fixed offset.
 * @param {Date} date - Valid date.
 * @returns {{year: number, month: number, day: number, hour: number, minute: number, weekday: number}} Fields (month 1–12, weekday 0 = Sunday).
 */
function careFields(date) {
  const shifted = new Date(date.getTime() + CARE_OFFSET_MS);

  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    weekday: shifted.getUTCDay(),
  };
}

/* ------------------------------------------------------------------ */
/* Form values: <input type="datetime-local"> in Bangladesh time        */
/* ------------------------------------------------------------------ */

/**
 * Turns a `datetime-local` value, which the person entered as Bangladesh time,
 * into an unambiguous instant for the API ("2026-12-04T09:00:00+06:00").
 * A value that already carries a zone is returned unchanged.
 * @param {string} value - "YYYY-MM-DDTHH:mm" (seconds optional).
 * @returns {string} ISO date-time with the +06:00 offset, or "" for no value.
 */
export function toCareInstant(value) {
  if (!value) {
    return "";
  }

  const text = String(value).trim();

  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(text)) {
    return text;
  }

  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2})(\.\d+)?)?$/.exec(text);

  if (!match) {
    return text;
  }

  return `${match[1]}T${match[2]}:${match[3] || "00"}${CARE_UTC_OFFSET}`;
}

/**
 * Turns a stored instant into the `datetime-local` value that shows it in
 * Bangladesh time. Replaces the old `toLocalInputValue`.
 * @param {Date|string|number|null|undefined} value - Stored instant.
 * @returns {string} "YYYY-MM-DDTHH:mm", or "" when there is no valid value.
 */
export function toCareInputValue(value) {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  const fields = careFields(date);
  return `${fields.year}-${pad(fields.month)}-${pad(fields.day)}T${pad(fields.hour)}:${pad(fields.minute)}`;
}

/**
 * The current moment as a `datetime-local` value in Bangladesh time
 * (to pre-fill "checked in at", "measured at").
 * @param {Date} [now] - Clock override for tests.
 * @returns {string} "YYYY-MM-DDTHH:mm".
 */
export function careNowInputValue(now = new Date()) {
  return toCareInputValue(now);
}

/**
 * The Bangladesh calendar day of an instant as "YYYY-MM-DD" — for "today"
 * comparisons and <input type="date"> values.
 * @param {Date|string|number} [value] - Instant; defaults to now.
 * @returns {string} Day key, or "" for an invalid value.
 */
export function careDateKey(value = new Date()) {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  const fields = careFields(date);
  return `${fields.year}-${pad(fields.month)}-${pad(fields.day)}`;
}

/* ------------------------------------------------------------------ */
/* Formatting                                                           */
/* ------------------------------------------------------------------ */

const formatterCache = new Map();

/**
 * Returns a cached Intl.DateTimeFormat.
 * @param {string|undefined} timeZone - IANA zone, or undefined for the viewer's.
 * @param {Intl.DateTimeFormatOptions} options - Format options.
 * @returns {Intl.DateTimeFormat} Formatter.
 */
function getFormatter(timeZone, options) {
  const key = `${timeZone || "local"}|${JSON.stringify(options)}`;

  if (!formatterCache.has(key)) {
    formatterCache.set(key, new Intl.DateTimeFormat(LOCALE, { ...options, timeZone }));
  }

  return formatterCache.get(key);
}

/**
 * Reads named parts from a formatter.
 * @param {Date} date - Valid date.
 * @param {string|undefined} timeZone - Zone.
 * @param {Intl.DateTimeFormatOptions} options - Format options.
 * @returns {Record<string, string>} Parts by type.
 */
function getParts(date, timeZone, options) {
  const parts = {};

  for (const part of getFormatter(timeZone, options).formatToParts(date)) {
    if (part.type !== "literal") {
      parts[part.type] = part.value;
    }
  }

  return parts;
}

/**
 * "9:02 am" / "12:30 pm" in the given zone.
 * @param {Date} date - Valid date.
 * @param {string|undefined} timeZone - Zone.
 * @returns {string} Time of day.
 */
function timeIn(date, timeZone) {
  const parts = getParts(date, timeZone, { hour: "numeric", minute: "2-digit", hourCycle: "h12" });
  const period = String(parts.dayPeriod || "").toLowerCase().replace(/\./g, "").replace(/\s/g, "");

  return `${parts.hour}:${parts.minute} ${period}`;
}

/**
 * "Fri 4 Dec" (adds the year when it is not the current one, or when asked).
 * @param {Date} date - Valid date.
 * @param {string|undefined} timeZone - Zone.
 * @param {{weekday?: boolean, year?: boolean|"auto", month?: "short"|"long"}} [options] - Display options.
 * @returns {string} Date text.
 */
function dateIn(date, timeZone, { weekday = true, year = "auto", month = "short" } = {}) {
  const parts = getParts(date, timeZone, { weekday: "short", day: "numeric", month, year: "numeric" });
  const thisYear = getParts(new Date(), timeZone, { year: "numeric" }).year;
  const showYear = year === true || (year === "auto" && parts.year !== thisYear);
  const text = `${weekday ? `${parts.weekday} ` : ""}${parts.day} ${parts.month}`;

  return showYear ? `${text} ${parts.year}` : text;
}

/**
 * Time of day in Bangladesh: "9:02 am". Add the label yourself, or use
 * <VisitTime>, which does.
 * @param {Date|string|number} value - Instant.
 * @returns {string} Time, or "" for an invalid value.
 */
export function formatCareTime(value) {
  const date = toDate(value);
  return date ? timeIn(date, CARE_TIME_ZONE) : "";
}

/**
 * The Bangladesh calendar day of an instant: "Fri 4 Dec".
 * @param {Date|string|number} value - Instant.
 * @param {{weekday?: boolean, year?: boolean|"auto", month?: "short"|"long"}} [options] - Display options.
 * @returns {string} Date, or "" for an invalid value.
 */
export function formatCareDate(value, options) {
  const date = toDate(value);
  return date ? dateIn(date, CARE_TIME_ZONE, options) : "";
}

/**
 * Date and time in Bangladesh: "Fri 4 Dec, 9:02 am".
 * @param {Date|string|number} value - Instant.
 * @param {{weekday?: boolean, year?: boolean|"auto", month?: "short"|"long"}} [options] - Date display options.
 * @returns {string} Date and time, or "".
 */
export function formatCareDateTime(value, options) {
  const date = toDate(value);
  return date ? `${dateIn(date, CARE_TIME_ZONE, options)}, ${timeIn(date, CARE_TIME_ZONE)}` : "";
}

/**
 * Time of day in the viewer's own zone: "10:02 pm". When the viewer's calendar
 * day differs from the Bangladesh day the weekday is added ("10:02 pm Thu").
 * @param {Date|string|number} value - Instant.
 * @param {{timeZone?: string, withDay?: boolean|"auto"}} [options] - Zone override (tests) and day display.
 * @returns {string} Local time, or "".
 */
export function formatLocalTime(value, { timeZone, withDay = "auto" } = {}) {
  const date = toDate(value);

  if (!date) {
    return "";
  }

  const time = timeIn(date, timeZone);
  const localDay = getParts(date, timeZone, { year: "numeric", month: "2-digit", day: "2-digit" });
  const careDay = getParts(date, CARE_TIME_ZONE, { year: "numeric", month: "2-digit", day: "2-digit" });
  const dayDiffers =
    localDay.day !== careDay.day || localDay.month !== careDay.month || localDay.year !== careDay.year;

  if (withDay === true || (withDay === "auto" && dayDiffers)) {
    return `${time} ${getParts(date, timeZone, { weekday: "short" }).weekday}`;
  }

  return time;
}

/**
 * A date-only value (stored at UTC midnight, or "YYYY-MM-DD") as a calendar
 * date: "Fri 4 Dec". Formatted in UTC so it never slips to the previous day for
 * a viewer west of Greenwich.
 * @param {Date|string|number} value - Calendar date.
 * @param {{weekday?: boolean, year?: boolean|"auto", month?: "short"|"long"}} [options] - Display options.
 * @returns {string} Date, or "".
 */
export function formatCalendarDate(value, options) {
  const date = toDate(value);
  return date ? dateIn(date, "UTC", options) : "";
}

/**
 * The calendar day of a date-only value as "YYYY-MM-DD" (UTC fields).
 * @param {Date|string|number} value - Calendar date.
 * @returns {string} Day key, or "".
 */
export function calendarDateKey(value) {
  const date = toDate(value);
  return date ? `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}` : "";
}

/* ------------------------------------------------------------------ */
/* Slots                                                                */
/* ------------------------------------------------------------------ */

/**
 * Splits "09:00-11:00" into minutes after midnight.
 * @param {string} slot - "HH:mm-HH:mm".
 * @returns {{startMinutes: number, endMinutes: number}|null} Minutes, or null when malformed.
 */
function parseSlot(slot) {
  const match = /^\s*(\d{1,2}):(\d{2})\s*[-–]\s*(\d{1,2}):(\d{2})\s*$/.exec(String(slot || ""));

  if (!match) {
    return null;
  }

  return {
    startMinutes: Number(match[1]) * 60 + Number(match[2]),
    endMinutes: Number(match[3]) * 60 + Number(match[4]),
  };
}

/**
 * Turns a booking occurrence — a calendar date plus a Bangladesh-time slot —
 * into its two instants. A slot that ends at or before its start ends the
 * next day.
 * @param {Date|string|number} date - Calendar date (UTC midnight or "YYYY-MM-DD").
 * @param {string} slot - "HH:mm-HH:mm" in Bangladesh time.
 * @returns {{start: Date, end: Date}|null} Instants, or null when either input is invalid.
 */
export function slotToInstants(date, slot) {
  const day = toDate(date);
  const minutes = parseSlot(slot);

  if (!day || !minutes) {
    return null;
  }

  const midnightInDhaka =
    Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()) - CARE_OFFSET_MS;
  const endMinutes =
    minutes.endMinutes > minutes.startMinutes ? minutes.endMinutes : minutes.endMinutes + 24 * 60;

  return {
    start: new Date(midnightInDhaka + minutes.startMinutes * 60 * 1000),
    end: new Date(midnightInDhaka + endMinutes * 60 * 1000),
  };
}

/**
 * A time range in one zone, compactly: "9–11 am", "9:30 am–1 pm".
 * @param {Date|string|number} start - Start instant.
 * @param {Date|string|number} end - End instant.
 * @param {string} [timeZone] - Zone; defaults to Bangladesh. Pass `undefined` explicitly through formatLocalTimeRange for the viewer's zone.
 * @returns {string} Range, or "".
 */
export function formatCareTimeRange(start, end, timeZone = CARE_TIME_ZONE) {
  return formatRangeIn(start, end, timeZone);
}

/**
 * A time range in the viewer's zone: "10 pm–12 am".
 * @param {Date|string|number} start - Start instant.
 * @param {Date|string|number} end - End instant.
 * @param {{timeZone?: string}} [options] - Zone override (tests).
 * @returns {string} Range, or "".
 */
export function formatLocalTimeRange(start, end, { timeZone } = {}) {
  return formatRangeIn(start, end, timeZone);
}

/**
 * Shared range formatter: drops ":00" and a repeated am/pm.
 * @param {Date|string|number} start - Start instant.
 * @param {Date|string|number} end - End instant.
 * @param {string|undefined} timeZone - Zone.
 * @returns {string} Range, or "".
 */
function formatRangeIn(start, end, timeZone) {
  const startDate = toDate(start);
  const endDate = toDate(end);

  if (!startDate || !endDate) {
    return "";
  }

  const [startClock, startPeriod] = timeIn(startDate, timeZone).replace(":00", "").split(" ");
  const [endClock, endPeriod] = timeIn(endDate, timeZone).replace(":00", "").split(" ");

  return startPeriod === endPeriod
    ? `${startClock}${EN_DASH}${endClock} ${endPeriod}`
    : `${startClock} ${startPeriod}${EN_DASH}${endClock} ${endPeriod}`;
}

/**
 * A stored slot string as words, with no date: "09:00-11:00" → "9–11 am".
 * @param {string} slot - "HH:mm-HH:mm" in Bangladesh time.
 * @returns {string} Range, or the input unchanged when it cannot be parsed.
 */
export function formatSlot(slot) {
  const instants = slotToInstants("2000-01-01", slot);
  return instants ? formatRangeIn(instants.start, instants.end, CARE_TIME_ZONE) : String(slot || "");
}

/* ------------------------------------------------------------------ */
/* Viewer's zone                                                        */
/* ------------------------------------------------------------------ */

/**
 * Whether the viewer's clock reads the same as Bangladesh's at that moment.
 * When it does, the "· for you" time is redundant and is not shown.
 * @param {Date|string|number} [value] - Instant; defaults to now.
 * @param {{timeZone?: string}} [options] - Zone override (tests).
 * @returns {boolean} True when the wall-clock times match.
 */
export function isViewerInCareZone(value = new Date(), { timeZone } = {}) {
  const date = toDate(value) || new Date();
  const options = { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
  const local = getParts(date, timeZone, options);
  const care = getParts(date, CARE_TIME_ZONE, options);

  return ["year", "month", "day", "hour", "minute"].every((name) => local[name] === care[name]);
}
