import { useId } from "react";
import { ShieldCheckIcon } from "../Icons.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { formatLocalTime } from "../../lib/careTime.js";
import { formatViewerDate, plural } from "../../lib/format.js";

/**
 * A billing moment in the viewer's own zone: "19 Dec 2026, 2:52 pm".
 * (Billing dates are the viewer's; only care events are stated in Bangladesh time.)
 * @param {string|Date|null} value - Stored instant.
 * @returns {string} Date and time, or "" when there is none.
 * @sideEffects Reads the device time zone.
 */
export function formatBillingDateTime(value) {
  const date = formatViewerDate(value, { year: true });
  return date ? date + ", " + formatLocalTime(value, { withDay: false }) : "";
}

/**
 * The name to show for a plan: "Monthly" → "Monthly Premium"; a name that
 * already says what it is ("Day Pass") is left alone.
 * @param {string|undefined} name - Plan name from the server.
 * @returns {string} Display name.
 * @sideEffects None.
 */
export function planTitle(name) {
  const text = String(name || "").trim();

  if (!text) {
    return "Premium";
  }

  return /pass|plan|premium/i.test(text) ? text : text + " Premium";
}

/**
 * Describes the time left before an expiry in the largest sensible unit.
 * @param {string|Date|null} expiryValue - Subscription expiry.
 * @returns {string} "18 days left", "5 hours left", "less than an hour left", or "" when it has passed.
 * @sideEffects Reads the current browser time.
 */
function formatRemainingTime(expiryValue) {
  if (!expiryValue) {
    return "";
  }

  const milliseconds = new Date(expiryValue).getTime() - Date.now();

  if (!(milliseconds > 0)) {
    return "";
  }

  const hours = Math.floor(milliseconds / (60 * 60 * 1000));

  if (hours >= 48) {
    return plural(Math.floor(hours / 24), "day") + " left";
  }

  if (hours >= 1) {
    return plural(hours, "hour") + " left";
  }

  return "less than an hour left";
}

/**
 * The Family account's plan as one panel: the plan, its status, exactly when
 * it ends, and the one action. Everything comes from the server's record.
 * @param {{subscription: object|null, access: object|null, action?: import("react").ReactNode}} props - Backend subscription record, effective access, and the action to show beside it (Renew, Choose a plan).
 * @returns {import("react").ReactElement} Current-plan panel.
 * @sideEffects Reads current time for the remaining-time note.
 */
export function CurrentSubscriptionCard({ subscription, access, action }) {
  const headingId = useId();
  const isTrial = subscription?.status === "trialing";
  const status = access?.status || subscription?.status || "none";
  const expiryTime = access?.expiresAt || subscription?.currentPeriodEndsAt || null;
  const isExpired = expiryTime
    ? new Date(expiryTime).getTime() <= Date.now()
    : false;
  const hasPlan = status !== "none" && Boolean(expiryTime);
  const planName = !hasPlan
    ? "No Premium plan"
    : subscription?.planSnapshot?.name
      ? planTitle(subscription.planSnapshot.name)
      : isTrial || subscription?.trialEndsAt === expiryTime ? "Free trial" : "Premium";
  const remaining = formatRemainingTime(expiryTime);

  return (
    <section className="panel plan-current" aria-labelledby={headingId}>
      <span className="icon-tile" aria-hidden="true">
        <ShieldCheckIcon size={18} />
      </span>
      <div className="plan-current__main">
        <div className="plan-current__heading">
          <h2 className="plan-current__name" id={headingId}>{planName}</h2>
          <StatusTag status={status} domain="subscription" />
        </div>
        {hasPlan && (
          <p className="plan-current__when">
            {isExpired || status === "cancelled" ? "Ended " : "Ends "}
            <time dateTime={new Date(expiryTime).toISOString()}>{formatBillingDateTime(expiryTime)}</time>
            {remaining && status !== "cancelled" && (
              <span className="plan-current__left"> · {remaining}</span>
            )}
          </p>
        )}
        <p className="plan-current__note">
          {access?.isPremium
            ? "Premium stays on until then. Renew whenever you like: a new period is added after this one."
            : hasPlan
              ? "Booking a new caregiver, wellness trends, alerts and report summaries are paused. Existing bookings and care history remain available."
              : "Profiles, existing bookings, report history, care tasks, essentials and doctor visits are free. Premium adds booking caregivers, wellness trends, alerts and report summaries."}
        </p>
      </div>
      {action && <div className="plan-current__action">{action}</div>}
    </section>
  );
}
