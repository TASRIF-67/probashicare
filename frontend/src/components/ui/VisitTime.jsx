import {
  CARE_ZONE_LABEL,
  formatCalendarDate,
  formatCareDate,
  formatCareTime,
  formatCareTimeRange,
  formatLocalTime,
  formatLocalTimeRange,
  isViewerInCareZone,
  slotToInstants,
  toDate,
} from "../../lib/careTime.js";

/**
 * Renders the time of a care event the one correct way: in Bangladesh time,
 * labelled, inside a `<time dateTime>`.
 *
 *   <VisitTime value={report.checkInAt} />
 *       → Fri 4 Dec, 9:02 am Bangladesh time
 *   <VisitTime value={report.checkInAt} part="time" showLocal />
 *       → 9:02 am Bangladesh time · 10:02 pm Thu for you
 *   <VisitTime date={occurrence.date} slot={occurrence.timeSlot} showLocal />
 *       → Fri 4 Dec, 9–11 am Bangladesh time · 10 pm–12 am Thu for you
 *   <VisitTime kind="date" value={profile.dateOfBirth} />
 *       → 21 Mar 1948   (a calendar date: no zone, never shifts a day)
 *
 * `kind` is inferred: `date` + `slot` → "slot"; otherwise "instant". Pass
 * `kind="date"` for date-only values (birth date, an occurrence date alone).
 *
 * `localBreak` puts the "… for you" part on its own line (no leading dot), for
 * narrow places such as a number card or a phone row.
 *
 * `showLocal` adds the viewer's own time, and only when their clock differs
 * from Bangladesh's. Use it on the five family surfaces in the spec (Today
 * header, next visit, booking slot picker, report check-in/out, a doctor
 * visit) — never for caregivers or admins.
 *
 * @param {{value?: string|number|Date, date?: string|number|Date, slot?: string, kind?: "instant"|"date"|"slot", showLocal?: boolean, localBreak?: boolean, part?: "both"|"date"|"time", zoneLabel?: "full"|"short"|"none", weekday?: boolean, className?: string}} props - The instant (`value`) or the calendar `date` and `slot`; what to show; `zoneLabel` "full" = "Bangladesh time" (default), "short" = "Dhaka" for tables, "none" only where a nearby heading already says it.
 * @returns {import("react").ReactElement|null} A `<time>` element, or null when the value is missing or invalid.
 * @sideEffects None.
 */
export function VisitTime({
  value,
  date,
  slot,
  kind,
  showLocal = false,
  localBreak = false,
  part = "both",
  zoneLabel = "full",
  weekday = true,
  className = "",
}) {
  const resolvedKind = kind || (slot ? "slot" : "instant");
  const classes = ["visit-time", className].filter(Boolean).join(" ");
  const localClass = localBreak ? "visit-time__local visit-time__local--block" : "visit-time__local";
  const zoneText = zoneLabel === "full" ? CARE_ZONE_LABEL : zoneLabel === "short" ? "Dhaka" : "";

  if (resolvedKind === "date") {
    const day = toDate(value ?? date);

    if (!day) {
      return null;
    }

    return (
      <time className={classes} dateTime={day.toISOString().slice(0, 10)}>
        <span className="visit-time__part">{formatCalendarDate(day, { weekday })}</span>
      </time>
    );
  }

  if (resolvedKind === "slot") {
    const instants = slotToInstants(date ?? value, slot);

    if (!instants) {
      return null;
    }

    const dateText = part === "time" ? "" : formatCareDate(instants.start, { weekday });
    const timeText = part === "date" ? "" : formatCareTimeRange(instants.start, instants.end);
    const withLocal = showLocal && part !== "date" && !isViewerInCareZone(instants.start);
    const localRange = withLocal ? formatLocalTimeRange(instants.start, instants.end) : "";
    const localDay = withLocal ? formatLocalTime(instants.start).split(" ").slice(2).join(" ") : "";

    return (
      <time className={classes} dateTime={instants.start.toISOString()}>
        {dateText && <span className="visit-time__part">{dateText}</span>}
        {dateText && timeText && ", "}
        {timeText && (
          <span className="visit-time__part">
            {timeText}
            {zoneLabel === "short" && ` ${zoneText}`}
          </span>
        )}
        {timeText && zoneLabel === "full" && " "}
        {timeText && zoneLabel === "full" && <span className="visit-time__part">{zoneText}</span>}
        {withLocal && (
          <span className={localClass}>
            {localBreak ? "" : " · "}
            {localRange}
            {localDay && ` ${localDay}`} for you
          </span>
        )}
      </time>
    );
  }

  const instant = toDate(value);

  if (!instant) {
    return null;
  }

  const dateText = part === "time" ? "" : formatCareDate(instant, { weekday });
  const timeText = part === "date" ? "" : formatCareTime(instant);
  const withLocal = showLocal && part !== "date" && !isViewerInCareZone(instant);

  return (
    <time className={classes} dateTime={instant.toISOString()}>
      {dateText && <span className="visit-time__part">{dateText}</span>}
      {dateText && timeText && ", "}
      {timeText && (
        <span className="visit-time__part">
          {timeText}
          {zoneLabel === "short" && ` ${zoneText}`}
        </span>
      )}
      {timeText && zoneLabel === "full" && " "}
      {timeText && zoneLabel === "full" && <span className="visit-time__part">{zoneText}</span>}
      {withLocal && (
        <span className={localClass}>
          {localBreak ? "" : " · "}
          {formatLocalTime(instant)} for you
        </span>
      )}
    </time>
  );
}
