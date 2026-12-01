/*
 * Care happens in Bangladesh, so "today" and "now" for a care event mean the
 * Bangladesh calendar day and wall clock, wherever the server process runs.
 * Bangladesh is UTC+06:00 all year with no daylight saving, so a fixed offset
 * and the getUTC* accessors give the same answer under any process TZ.
 *
 * Calendar dates are stored as the UTC-midnight Date of that day (see
 * parseDateOnly in bookingSchedule.js); careStartOfToday returns that shape.
 */
export const CARE_TIME_ZONE = "Asia/Dhaka";
export const CARE_UTC_OFFSET_MINUTES = 6 * 60;

const CARE_UTC_OFFSET_MILLISECONDS = CARE_UTC_OFFSET_MINUTES * 60 * 1000;

/**
 * Reads the Bangladesh calendar day and wall-clock minute for one instant.
 * @param {Date|string|number} [nowValue=new Date()] - Instant to convert; injectable for tests.
 * @returns {{dateKey: string, minutesOfDay: number, date: Date}} `YYYY-MM-DD` key, minutes since Bangladesh midnight, and the UTC-midnight Date that represents that calendar day.
 * @sideEffects None.
 * @throws {TypeError} When the instant is invalid.
 */
export function careNow(nowValue = new Date()) {
  const instant = new Date(nowValue);

  if (Number.isNaN(instant.getTime())) {
    throw new TypeError("A valid care time is required.");
  }

  const shifted = new Date(instant.getTime() + CARE_UTC_OFFSET_MILLISECONDS);
  const date = new Date(
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    ),
  );

  return {
    dateKey: date.toISOString().slice(0, 10),
    minutesOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
    date,
  };
}

/**
 * Returns today's Bangladesh calendar date as a `YYYY-MM-DD` key.
 * @param {Date|string|number} [nowValue=new Date()] - Instant to convert.
 * @returns {string} Bangladesh calendar date key.
 * @sideEffects None.
 */
export function careTodayKey(nowValue = new Date()) {
  return careNow(nowValue).dateKey;
}

/**
 * Returns today's Bangladesh calendar date in the stored date-only shape.
 * Compare it with date-only values such as booking start dates and occurrences.
 * @param {Date|string|number} [nowValue=new Date()] - Instant to convert.
 * @returns {Date} UTC-midnight Date of the Bangladesh calendar day.
 * @sideEffects None.
 */
export function careStartOfToday(nowValue = new Date()) {
  return careNow(nowValue).date;
}

/**
 * Returns the real instant at which today began in Bangladesh (00:00 +06:00).
 * Compare it with values that may carry a time of day or an explicit offset.
 * @param {Date|string|number} [nowValue=new Date()] - Instant to convert.
 * @returns {Date} Instant of the most recent Bangladesh midnight.
 * @sideEffects None.
 */
export function careMidnightInstant(nowValue = new Date()) {
  return new Date(
    careNow(nowValue).date.getTime() - CARE_UTC_OFFSET_MILLISECONDS,
  );
}

/**
 * Checks whether the Bangladesh clock has reached a wall-clock minute on a calendar date.
 * @param {string} dateKeyValue - Calendar date as `YYYY-MM-DD`.
 * @param {number} minutesOfDay - Minutes since midnight on that date.
 * @param {Date|string|number} [nowValue=new Date()] - Instant used for the decision.
 * @returns {boolean} True on a later Bangladesh date, or on that date at or after the minute.
 * @sideEffects None.
 */
export function isCareTimeReached(
  dateKeyValue,
  minutesOfDay,
  nowValue = new Date(),
) {
  const now = careNow(nowValue);

  if (dateKeyValue !== now.dateKey) {
    return dateKeyValue < now.dateKey;
  }

  return now.minutesOfDay >= minutesOfDay;
}
