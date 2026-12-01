import { isValidElement } from "react";
import { Link } from "react-router-dom";

/**
 * A number card for the top of a dashboard: a tinted icon square, a small
 * muted label, a bold tabular figure and a small muted line. Put four of them
 * in a `.stats` grid (four across on desktop, two across on phones).
 *
 *   <div className="stats">
 *     <StatCard icon={CalendarIcon} label="Next visit" value="Tomorrow" note="9–11 am, Shahana" to="/bookings" />
 *     <StatCard icon={HeartPulseIcon} label="Blood pressure" value={reading ? `${reading.systolic}/${reading.diastolic}` : null} note={reading ? "mmHg, today" : "No reading yet"} to={`/wellness/${profileId}`} />
 *   </div>
 *
 * Every figure is real data. When there is none, pass a missing `value`
 * (null, undefined or ""): the card shows "—" and the note, never a zero or an
 * invented number. With `to` the whole card is a link to the page that
 * explains the number.
 *
 * @param {{icon?: import("react").ElementType|import("react").ReactElement, label: import("react").ReactNode, value?: import("react").ReactNode, note?: import("react").ReactNode, to?: string, tone?: "default"|"attention"|"urgent"|"success", className?: string}} props - Icon (a component from Icons.jsx, or an element), label, figure, supporting line, optional link target, and the tint of the icon square.
 * @returns {import("react").ReactElement} Number card (a link when `to` is given).
 * @sideEffects Navigates through React Router when it is a link and is activated.
 */
export function StatCard({ icon, label, value, note, to, tone = "default", className = "" }) {
  const isMissing = value === null || value === undefined || value === "";
  const classes = ["stat", tone !== "default" ? `stat--${tone}` : "", isMissing ? "stat--empty" : "", className]
    .filter(Boolean)
    .join(" ");
  const Icon = icon && !isValidElement(icon) ? icon : null;
  const content = (
    <>
      {icon && (
        <span className="stat__icon icon-tile" aria-hidden="true">
          {Icon ? <Icon size={18} strokeWidth={1.8} /> : icon}
        </span>
      )}
      <span className="stat__label">{label}</span>
      <span className="stat__value">{isMissing ? "\u2014" : value}</span>
      {(note || isMissing) && <span className="stat__note">{note || "Nothing yet"}</span>}
    </>
  );

  return to ? (
    <Link className={classes} to={to}>
      {content}
    </Link>
  ) : (
    <div className={classes}>{content}</div>
  );
}
