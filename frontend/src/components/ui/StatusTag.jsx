import { getStatus } from "../../lib/statusMap.js";
import { AlertIcon, CheckIcon, ClockIcon, CloseIcon, InfoIcon } from "../Icons.jsx";

const ICONS = {
  check: CheckIcon,
  clock: ClockIcon,
  alert: AlertIcon,
  x: CloseIcon,
  info: InfoIcon,
};

/**
 * Shows a status as a soft tinted pill with a word — never colour alone.
 * success = green tint, attention = amber, urgent = red (with an alert glyph),
 * info = blue, neutral = grey.
 *
 * Usual form: `<StatusTag status={booking.status} domain="booking" />`. Tone
 * and label come from the one table in `lib/statusMap.js`; an unknown status
 * renders as a neutral tag with a humanised label.
 *
 * Explicit form: `<StatusTag tone="success" label="All medicines taken" />`
 * for states that are not stored statuses. `label`, `tone` and `icon` also
 * override the table when a status is given. `tone="done"` is an alias of
 * "success". Pass `icon` to add a small glyph ("check" | "alert" | "clock" |
 * "x" | "info", or an element); "none" removes the default one.
 *
 * @param {{status?: string, domain?: "booking"|"grocery"|"doctor"|"application"|"subscription"|"payment"|"task"|"alert"|"severity"|"priority"|"urgency"|"complaint"|"review"|"report"|"meal"|"medicine"|"mood"|"profile"|"medical"|"assignment"|"account", tone?: "neutral"|"info"|"attention"|"urgent"|"success"|"done", label?: import("react").ReactNode, icon?: "none"|"check"|"alert"|"clock"|"x"|"info"|import("react").ReactElement, className?: string}} props - A stored status and its domain, or an explicit tone and label.
 * @returns {import("react").ReactElement|null} Tag, or null when there is nothing to show.
 * @sideEffects None.
 */
export function StatusTag({ status, domain, tone, label, icon, className = "" }) {
  const hasStatus = status !== undefined && status !== null && status !== "";

  if (!hasStatus && !label) {
    return null;
  }

  const entry = hasStatus ? getStatus(domain, status) : { tone: "neutral", label: "", icon: "none" };
  const requestedTone = tone || entry.tone;
  const resolvedTone = requestedTone === "done" ? "success" : requestedTone;
  const resolvedLabel = label ?? entry.label;
  const resolvedIcon = icon ?? (resolvedTone === "urgent" ? "alert" : "none");
  const Icon = typeof resolvedIcon === "string" ? ICONS[resolvedIcon] : null;

  return (
    <span className={["tag", `tag--${resolvedTone}`, className].filter(Boolean).join(" ")}>
      {Icon ? <Icon size={14} strokeWidth={2.25} aria-hidden="true" /> : typeof resolvedIcon === "string" ? null : resolvedIcon}
      {resolvedLabel}
    </span>
  );
}
