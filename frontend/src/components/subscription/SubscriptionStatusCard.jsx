import { Link } from "react-router-dom";
import { formatBillingDateTime, planTitle } from "./CurrentSubscriptionCard.jsx";

/**
 * Displays compact Family subscription access as one quiet row: what the
 * family has, until when, and a link to the plans.
 * @param {{state: object|null, loading?: boolean}} props - Loaded subscription state.
 * @returns {import("react").ReactElement} Subscription row.
 * @sideEffects None.
 */
export function SubscriptionStatusCard({ state, loading = false }) {
  const access = state?.access;
  const subscription = state?.subscription;
  let title = "Free account";
  let detail = "The Family plan adds booking caregivers, readings over time, early alerts and report summaries.";
  let linkLabel = "See plans";

  if (access?.isPremium) {
    title =
      subscription?.status === "trialing"
        ? "Free trial"
        : planTitle(subscription?.planSnapshot?.name);
    detail = "Ends " + formatBillingDateTime(access.expiresAt);
    linkLabel = "Manage plan";
  } else if (subscription?.status === "expired" || access?.status === "expired") {
    title = "The Family plan has ended";
    detail = "Existing bookings and care history remain available.";
    linkLabel = "Renew";
  }

  if (loading || !state) {
    title = loading ? "Checking your plan" : "Your plan";
    detail = loading ? "" : "Open Subscription to see your plan.";
    linkLabel = "Subscription";
  }

  return (
    <section className="panel plan-status" aria-label="Subscription">
      <div className="plan-status__text">
        <strong className="plan-status__title">{title}</strong>
        {detail && <span className="plan-status__detail">{detail}</span>}
      </div>
      <Link className="button button--secondary" to="/subscription">
        {linkLabel}
      </Link>
    </section>
  );
}
