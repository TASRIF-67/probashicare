import { useId, useState } from "react";
import { VisitTime } from "../ui/VisitTime.jsx";
import { CARE_ZONE_LABEL } from "../../lib/careTime.js";
import { plural } from "../../lib/format.js";
import { bookingPattern, splitVisits } from "./bookingFormat.js";

/**
 * States when a booking's visits happen, in Bangladesh time: the single visit,
 * or the weekly pattern with its date range, visit count and next visits — and
 * the complete list of visits on request, so nobody has to accept, cancel or
 * plan around a schedule they can only partly see.
 *
 * The viewer's own clock is not added here (design spec §8: lists stay in
 * Bangladesh time only).
 *
 * @param {{booking: object, showNext?: boolean}} props - Booking from the API; `showNext` adds the next visits for bookings that are still running.
 * @returns {import("react").ReactElement|null} Schedule block, or null when the booking has no visits.
 * @sideEffects Toggles its own list of visits.
 */
export function BookingSchedule({ booking, showNext = false }) {
  const [isListOpen, setIsListOpen] = useState(false);
  const listId = useId();
  const { all, upcoming, past } = splitVisits(booking);

  if (all.length === 0) {
    return (
      <div className="booking-schedule">
        <p className="booking-schedule__line">
          <VisitTime kind="date" value={booking.startDate} />
          {" to "}
          <VisitTime kind="date" value={booking.endDate} />
        </p>
      </div>
    );
  }

  if (all.length === 1) {
    return (
      <div className="booking-schedule">
        <p className="booking-schedule__line booking-schedule__line--strong">
          <VisitTime date={all[0].date} slot={all[0].timeSlot} />
        </p>
      </div>
    );
  }

  const pastKeys = new Set(past.map((occurrence) => occurrence.date + occurrence.timeSlot));

  return (
    <div className="booking-schedule">
      <p className="booking-schedule__line booking-schedule__line--strong">
        {bookingPattern(booking).join("; ")} {CARE_ZONE_LABEL}
      </p>
      <p className="booking-schedule__line">
        <VisitTime kind="date" value={booking.startDate} weekday={false} />
        {" to "}
        <VisitTime kind="date" value={booking.endDate} weekday={false} />
        {" · "}
        <span className="tabular">{plural(all.length, "visit")}</span>
        {showNext && upcoming.length > 0 && past.length > 0 && (
          <>
            {", "}
            <span className="tabular">{upcoming.length}</span> still to come
          </>
        )}
      </p>
      {showNext && upcoming.length > 0 && (
        <p className="booking-schedule__line">
          <span className="booking-schedule__label">Next visit</span>{" "}
          <VisitTime date={upcoming[0].date} slot={upcoming[0].timeSlot} zoneLabel="none" />
          {upcoming[1] && (
            <>
              {", then "}
              <VisitTime date={upcoming[1].date} slot={upcoming[1].timeSlot} zoneLabel="none" />
            </>
          )}
        </p>
      )}
      <button
        type="button"
        className="booking-schedule__toggle"
        aria-expanded={isListOpen}
        aria-controls={listId}
        onClick={() => setIsListOpen((current) => !current)}
      >
        {isListOpen ? "Hide the list of visits" : `Show all ${plural(all.length, "visit")}`}
      </button>
      {isListOpen && (
        <ol className="booking-schedule__list" id={listId}>
          {all.map((occurrence) => {
            const isPast = pastKeys.has(occurrence.date + occurrence.timeSlot);

            return (
              <li
                key={occurrence.date + occurrence.timeSlot}
                className={isPast ? "booking-schedule__visit booking-schedule__visit--past" : "booking-schedule__visit"}
              >
                <VisitTime date={occurrence.date} slot={occurrence.timeSlot} zoneLabel="none" />
                {isPast && " · past"}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
