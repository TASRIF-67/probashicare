import { Link } from "react-router-dom";
import { calendarDateKey, careDateKey, formatCalendarDate } from "../../lib/careTime.js";
import { plural } from "../../lib/format.js";

const EXCLUDED_BOOKING_STATUSES = ["cancelled", "declined"];
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Counts visits per Bangladesh calendar day across the supplied bookings.
 * Cancelled and declined bookings are left out; a booking with no listed
 * occurrences counts once on its start date.
 * @param {object[]} bookings - Family or caregiver booking records.
 * @returns {Record<string, number>} Visit counts keyed by "YYYY-MM-DD".
 * @sideEffects None.
 */
function collectVisitCounts(bookings) {
  const visitCounts = {};

  for (const booking of bookings || []) {
    if (EXCLUDED_BOOKING_STATUSES.includes(booking.status)) {
      continue;
    }

    const occurrences = booking.occurrences || [];
    const dates = occurrences.length > 0 ? occurrences.map((occurrence) => occurrence.date) : [booking.startDate];

    for (const date of dates) {
      const key = calendarDateKey(date);

      if (key) {
        visitCounts[key] = (visitCounts[key] || 0) + 1;
      }
    }
  }

  return visitCounts;
}

/**
 * Lists the seven days (Monday to Sunday) of the week that holds today in Dhaka.
 * Each day is a date-only value at UTC midnight, the form `formatCalendarDate` expects.
 * @param {Date} now - The current moment.
 * @returns {Date[]} Seven days.
 * @sideEffects None.
 */
function getWeekDays(now) {
  const today = new Date(`${careDateKey(now)}T00:00:00Z`);
  const daysSinceMonday = (today.getUTCDay() + 6) % 7;
  const monday = today.getTime() - daysSinceMonday * DAY_MS;

  return Array.from({ length: 7 }, (_, index) => new Date(monday + index * DAY_MS));
}

/**
 * Shows the current week in Bangladesh and marks the days that have a visit.
 * Seven equal columns that always fit the width they are given (no sideways
 * scroll on a phone). Used by the family Today page and the caregiver's Today.
 *
 * @param {object} props - Weekly calendar properties.
 * @param {object[]} props.bookings - Loaded family or caregiver bookings.
 * @param {string} props.schedulePath - Route of the full schedule.
 * @param {string} [props.title] - Text of the link to the full schedule.
 * @param {string} [props.label] - Panel title.
 * @param {import("react").ReactNode} [props.children] - An extra line under the summary (the family page states the next visit with both clocks).
 * @returns {import("react").ReactElement} Seven-day strip with a one-line summary.
 * @sideEffects Reads the current time once per render.
 */
export function DashboardWeekStrip({
  bookings,
  schedulePath,
  title = "View schedule",
  label = "This week",
  children,
}) {
  const now = new Date();
  const todayKey = careDateKey(now);
  const weekDays = getWeekDays(now);
  const visitCounts = collectVisitCounts(bookings);
  let visitsThisWeek = 0;
  let visitsLeft = 0;

  for (const day of weekDays) {
    const key = calendarDateKey(day);
    const count = visitCounts[key] || 0;

    visitsThisWeek += count;

    if (key >= todayKey) {
      visitsLeft += count;
    }
  }

  let summary = "No visits this week.";

  if (visitsThisWeek > 0) {
    summary = `${plural(visitsThisWeek, "visit")} this week`;
    summary += visitsLeft === visitsThisWeek ? "." : `, ${visitsLeft} still to come.`;
  }

  return (
    <section className="panel week-strip" aria-labelledby="week-strip-title">
      <div className="week-strip__head">
        <h2 className="block__title week-strip__title" id="week-strip-title">
          {label}
          <span className="week-strip__range">
            {formatCalendarDate(weekDays[0], { weekday: false })} to {formatCalendarDate(weekDays[6], { weekday: false })}
          </span>
        </h2>
        {schedulePath && (
          <Link className="week-strip__link" to={schedulePath}>
            {title}
          </Link>
        )}
      </div>

      <ol className="week-strip__days">
        {weekDays.map((day) => {
          const key = calendarDateKey(day);
          const count = visitCounts[key] || 0;
          const isToday = key === todayKey;
          const [weekday, dayOfMonth] = formatCalendarDate(day).split(" ");

          return (
            <li
              className="week-strip__day"
              key={key}
              aria-current={isToday ? "date" : undefined}
              data-visits={count > 0 ? "yes" : undefined}
            >
              <span className="week-strip__weekday" aria-hidden="true">{weekday}</span>
              <span className="week-strip__date" aria-hidden="true">{dayOfMonth}</span>
              <span className="week-strip__mark" aria-hidden="true">
                {count > 1 ? count : ""}
              </span>
              <span className="sr-only">
                {formatCalendarDate(day)}
                {isToday ? ", today" : ""}: {count === 0 ? "no visit" : plural(count, "visit")}
              </span>
            </li>
          );
        })}
      </ol>

      <p className="week-strip__summary">
        {summary} <span className="week-strip__key">A dot marks a visit day. Dates are in Bangladesh.</span>
      </p>
      {children}
    </section>
  );
}
