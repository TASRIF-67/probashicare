import { useEffect, useState } from "react";
import { SearchIcon } from "../Icons.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { formatLocalTime } from "../../lib/careTime.js";
import { formatViewerDate } from "../../lib/format.js";

/** Admin wording for an application status: "rejected" is a return for changes, not a final refusal. */
export const APPLICATION_STATUS_LABELS = {
  submitted: "Awaiting review",
  rejected: "Returned for changes",
};

/**
 * Formats an administrative record timestamp (account created, payment taken,
 * application submitted) in the administrator's own zone: "29 Nov 2026, 2:55 pm".
 * These are account and billing moments, not care events, so no zone is stated.
 * @param {string|Date|null|undefined} value - Stored instant.
 * @param {{time?: boolean}} [options] - Set `time: false` for the date alone.
 * @returns {string} Readable timestamp, or "" when the value is missing.
 * @sideEffects None.
 */
export function formatAdminTimestamp(value, { time = true } = {}) {
  const date = formatViewerDate(value, { year: true });

  if (!date) {
    return "";
  }

  return time ? `${date}, ${formatLocalTime(value, { withDay: false })}` : date;
}

/**
 * Renders an administrative timestamp as a `<time>` element.
 * @param {{value: string|Date|null|undefined, time?: boolean, fallback?: string}} props - Instant and display options.
 * @returns {import("react").ReactElement} Timestamp, or the fallback text.
 * @sideEffects None.
 */
export function AdminTimestamp({ value, time = true, fallback = "—" }) {
  const text = formatAdminTimestamp(value, { time });

  if (!text) {
    return <span className="admin-muted">{fallback}</span>;
  }

  return (
    <time className="admin-time" dateTime={new Date(value).toISOString()}>
      {text}
    </time>
  );
}

/**
 * Returns a value that follows its input after a short pause, so a search box
 * can filter as the administrator types without a request per keystroke.
 * @param {string} value - Current input text.
 * @param {number} [delayMs=300] - Quiet period before the value is applied.
 * @returns {string} The settled value.
 * @sideEffects Schedules and clears a timer.
 */
export function useDebouncedValue(value, delayMs = 300) {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delayMs);

    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return settled;
}

/**
 * The one toolbar above an admin table: search, filters, "Clear filters" and a
 * count of what is shown.
 * @param {{children: import("react").ReactNode, count?: import("react").ReactNode, label?: string}} props - Controls and the result count.
 * @returns {import("react").ReactElement} Toolbar row.
 * @sideEffects None.
 */
export function AdminToolbar({ children, count, label = "Filters" }) {
  return (
    <div className="admin-toolbar" role="group" aria-label={label}>
      {children}
      {count !== undefined && count !== null && (
        <p className="admin-toolbar__count" aria-live="polite">
          {count}
        </p>
      )}
    </div>
  );
}

/**
 * A search box that applies as the administrator types.
 * @param {{label: string, value: string, onChange: (value: string) => void, placeholder?: string}} props - Accessible name, value and change handler.
 * @returns {import("react").ReactElement} Labelled search input.
 * @sideEffects Calls `onChange` with the typed text.
 */
export function AdminSearch({ label, value, onChange, placeholder }) {
  return (
    <label className="admin-search">
      <span className="sr-only">{label}</span>
      <SearchIcon className="admin-search__icon" size={18} aria-hidden="true" />
      <input
        className="input admin-search__input"
        type="search"
        value={value}
        placeholder={placeholder || label}
        autoComplete="off"
        spellCheck="false"
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/**
 * A row of pill filter chips for the table toolbar. One is always chosen.
 * @param {{label: string, name: string, value: string, onChange: (value: string) => void, options: Array<{value: string, label: string}>}} props - Accessible name, value, handler and choices.
 * @returns {import("react").ReactElement} Chip group with a visually hidden legend.
 * @sideEffects Calls `onChange` with the chosen value.
 */
export function AdminFilterChips({ label, name, value, onChange, options }) {
  return (
    <ChoiceChips
      className="admin-toolbar__chips"
      legend={label}
      hideLegend
      name={name}
      value={value}
      onChange={(next) => {
        // A chip cannot be un-chosen: the filter always has a value.
        if (next) onChange(next);
      }}
      options={options}
    />
  );
}

/**
 * A table-shaped skeleton shown while an admin list loads.
 * @param {{rows?: number}} props - Number of placeholder rows.
 * @returns {import("react").ReactElement} Placeholder rows inside a table frame.
 * @sideEffects None.
 */
export function AdminTableSkeleton({ rows = 6 }) {
  return (
    <div>
      {Array.from({ length: rows }, (_, index) => (
        <div className="admin-skeleton__row" key={index}>
          <span className="skeleton skeleton--text" style={{ "--skeleton-width": index % 2 ? "22%" : "28%" }} />
          <span className="skeleton skeleton--text" style={{ "--skeleton-width": "18%" }} />
          <span className="skeleton skeleton--text" style={{ "--skeleton-width": index % 3 ? "12%" : "16%" }} />
          <span className="skeleton skeleton--text" style={{ "--skeleton-width": "10%" }} />
        </div>
      ))}
    </div>
  );
}

/**
 * A two-line table cell: a strong first line and a muted second line.
 * @param {{title: import("react").ReactNode, sub?: import("react").ReactNode}} props - The two lines.
 * @returns {import("react").ReactElement} Stacked cell content.
 * @sideEffects None.
 */
export function AdminCell({ title, sub }) {
  return (
    <span className="admin-cell">
      <span className="admin-cell__title">{title}</span>
      {sub && <span className="admin-cell__sub">{sub}</span>}
    </span>
  );
}
