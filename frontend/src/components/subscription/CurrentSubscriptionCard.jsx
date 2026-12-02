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
 * The name to show for a plan or plan snapshot (copy deck §1; "Premium" is
 * never shown): `monthly` → "Family plan · Monthly", `yearly` → "Family plan ·
 * Yearly", the retired `day_pass` → "Day Pass" (history only). A bare name is
 * accepted too and gets the same treatment.
 * @param {{code?: string, name?: string}|string|undefined} plan - Plan, plan snapshot or plan name.
 * @returns {string} Display name.
 * @sideEffects None.
 */
export function planTitle(plan) {
  const code = typeof plan === "object" && plan ? String(plan.code || "") : "";
  const text = String((typeof plan === "object" && plan ? plan.name : plan) || "").trim();

  if (code === "monthly") return "Family plan · Monthly";
  if (code === "yearly") return "Family plan · Yearly";
  if (code === "day_pass" || /day pass/i.test(text)) return "Day Pass";
  if (!text) return "Family plan";

  return /family plan/i.test(text) ? text : "Family plan · " + text.replace(/\s*premium\s*/i, " ").trim();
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
 * @param {{subscription: object|null, access: object|null, action?: import("react").ReactNode}} props - Backend subscription record, effective access, and the action to show beside it ("Buy another month", "See plans").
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
  const isTrialPeriod = isTrial || (Boolean(expiryTime) && subscription?.trialEndsAt === expiryTime);
  const hasEnded = hasPlan && !access?.isPremium && (isExpired || status === "expired" || status === "cancelled");
  let planName = "Free account";

  if (hasEnded) {
    planName = isTrialPeriod ? "Free trial ended" : "Family plan ended";
  } else if (hasPlan) {
    planName = isTrialPeriod ? "Free trial" : subscription?.planSnapshot ? planTitle(subscription.planSnapshot) : "Family plan";
  }

  const remaining = formatRemainingTime(expiryTime);
  let note = "The Family plan adds booking caregivers, charts, alerts and a summary of reports.";

  if (hasEnded) {
    note = "Visits already booked and their reports carry on. New bookings, charts, alerts and summaries are paused.";
  } else if (hasPlan && isTrialPeriod) {
    note = `Everything in the Family plan until ${formatBillingDateTime(expiryTime)}. Nothing is charged when it ends.`;
  } else if (hasPlan) {
    note = "The plan stays on until then. Buy again whenever you like: the new period starts when this one ends.";
  }

  return (
    <section className="panel plan-current" aria-labelledby={headingId}>
      <span className="icon-tile" aria-hidden="true">
        <ShieldCheckIcon size={18} />
      </span>
      <div className="plan-current__main">
        <div className="plan-current__heading">
          <h2 className="plan-current__name" id={headingId}>{planName}</h2>
          {hasEnded
            ? <StatusTag tone="attention" label="Ended" icon="alert" />
            : hasPlan && <StatusTag status={isTrialPeriod ? "active" : status} domain="subscription" />}
        </div>
        {hasPlan && (
          <p className="plan-current__when">
            {hasEnded ? "Ended " : "Ends "}
            <time dateTime={new Date(expiryTime).toISOString()}>{formatBillingDateTime(expiryTime)}</time>
            {remaining && !hasEnded && (
              <span className="plan-current__left"> · {remaining}</span>
            )}
          </p>
        )}
        <p className="plan-current__note">{note}</p>
      </div>
      {action && <div className="plan-current__action">{action}</div>}
    </section>
  );
}
