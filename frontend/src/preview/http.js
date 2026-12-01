/**
 * Small HTTP vocabulary shared by the preview handlers. It mirrors the backend's
 * `ApiError` so handlers read like their real controller counterparts.
 */

/**
 * "Now" in Bangladesh (UTC+06:00, no daylight saving), independent of the
 * browser's time zone — the same rule as `backend/utils/careTime.js`.
 * @param {Date} [now] - Clock reading to convert.
 * @returns {{dateKey: string, minutes: number, utcMidnight: Date, midnightInstant: Date}}
 *   `utcMidnight` is today's date stored the way date-only values are (UTC midnight);
 *   `midnightInstant` is the real 00:00 Bangladesh time instant.
 */
export function careNow(now = new Date()) {
  const shifted = new Date(now.getTime() + 6 * 60 * 60 * 1000);
  const utcMidnight = new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()));
  return {
    dateKey: utcMidnight.toISOString().slice(0, 10),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
    utcMidnight,
    midnightInstant: new Date(utcMidnight.getTime() - 6 * 60 * 60 * 1000),
  };
}

export class HttpError extends Error {
  constructor(status, message, details = null) {
    super(message);
    this.name = "PreviewHttpError";
    this.status = status;
    this.details = details;
  }
}

/** Marks a handler result that should be sent with a non-200 success status. */
export class HttpResult {
  constructor(status, data) {
    this.status = status;
    this.data = data;
  }
}

export function created(data) {
  return new HttpResult(201, data);
}

const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/i;

export function isObjectId(value) {
  return typeof value === "string" && OBJECT_ID_PATTERN.test(value);
}

/** Compiles an Express-style path (`/bookings/:bookingId/cancel`) into a matcher. */
export function compilePath(pattern) {
  const names = [];
  const source = pattern
    .split("/")
    .map((segment) => {
      if (segment.startsWith(":")) {
        names.push(segment.slice(1));
        return "([^/]+)";
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  const expression = new RegExp("^" + source + "/?$");

  return function match(path) {
    const result = expression.exec(path);
    if (!result) return null;
    const params = {};
    names.forEach((name, index) => {
      params[name] = decodeURIComponent(result[index + 1]);
    });
    return params;
  };
}

/** Builds the `{ page, limit, total, pages }` envelope used across the API. */
export function buildPagination(page, limit, total) {
  return { page, limit, total, pages: Math.ceil(total / limit) };
}

/** Lenient pagination (invalid values fall back), as in the admin and review lists. */
export function readLenientPagination(query, defaultLimit, maximumLimit) {
  const parse = (value, fallback) => {
    const parsed = Number.parseInt(String(value || ""), 10);
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : fallback;
  };
  const page = parse(query.page, 1);
  const limit = Math.min(parse(query.limit, defaultLimit), maximumLimit);
  return { page, limit, skip: (page - 1) * limit };
}

/** Strict pagination (invalid values are rejected), as in wellness and grocery lists. */
export function readStrictPagination(query, defaultLimit, maximumLimit) {
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? defaultLimit : Number(query.limit);
  if (!Number.isInteger(page) || page < 1) {
    throw new HttpError(422, "Page must be a positive integer.");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > maximumLimit) {
    throw new HttpError(422, "Limit must be between 1 and " + maximumLimit + ".");
  }
  return { page, limit, skip: (page - 1) * limit };
}

export function slicePage(list, pagination) {
  return list.slice(pagination.skip, pagination.skip + pagination.limit);
}

export function byNewest(field = "createdAt") {
  return (left, right) => new Date(right[field] || 0) - new Date(left[field] || 0);
}
