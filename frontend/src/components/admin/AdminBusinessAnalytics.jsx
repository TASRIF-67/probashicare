import { BadgeCheckIcon, ClockIcon, FileCheckIcon, MoneyIcon } from "../Icons.jsx";
import { LoadState, SkeletonText } from "../ui/LoadState.jsx";
import { Money } from "../ui/Money.jsx";
import { StatCard } from "../ui/StatCard.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { formatCount, formatMoney, plural } from "../../lib/format.js";
import { adminService } from "../../services/adminService.js";

/**
 * Subscription figures for the Payments page: number cards for the totals and
 * one panel of revenue by plan. Every figure comes from the analytics endpoint.
 * @param {{children?: import("react").ReactNode}} props - The payments table, shown between the cards and the plan panel.
 * @returns {import("react").ReactElement} Payment totals, Premium access counts and plan revenue.
 * @sideEffects Loads the protected subscription analytics API.
 */
export function AdminBusinessAnalytics({ children }) {
  const request = useAsync(() => adminService.getSubscriptionAnalytics(), [], { isEmpty: () => false });

  return (
    <>
      <section className="admin-summary" aria-label="Payment summary">
        <LoadState
        status={request.status}
        error={request.error}
        onRetry={request.reload}
        errorTitle="The payment summary did not load"
        loadingLabel="Loading the payment summary"
        skeleton={<SkeletonText lines={2} />}
      >
        {() => {
          const analytics = request.data;
          const totals = analytics.totals || {};
          const failed = (totals.failed || 0) + (totals.cancelled || 0);

          return (
            <>
              <div className="stats">
                <StatCard
                  icon={MoneyIcon}
                  label="Paid in total"
                  value={formatMoney(totals.completedRevenue || 0)}
                  note={`From ${plural(totals.completed || 0, "paid payment")}`}
                />
                <StatCard
                  icon={ClockIcon}
                  label="Pending payments"
                  value={formatCount(totals.pending || 0)}
                  note={`${formatCount(failed)} failed or cancelled`}
                />
                <StatCard
                  icon={BadgeCheckIcon}
                  label="Families on the Family plan"
                  value={formatCount(analytics.activePremiumFamilies || 0)}
                  note="Paid plan still running"
                />
                <StatCard
                  icon={FileCheckIcon}
                  label="Families on a free trial"
                  value={formatCount(analytics.activeTrials || 0)}
                  note="Trial still running"
                />
              </div>

            </>
          );
        }}
        </LoadState>
      </section>

      {children}

      {request.status === "ready" && (request.data.planDistribution || []).length > 0 && (
        <section className="panel admin-plans" aria-labelledby="admin-plan-revenue-title">
          <h2 className="block__title" id="admin-plan-revenue-title">
            Revenue by plan
          </h2>
          <ul className="admin-rows">
            {request.data.planDistribution.map((plan) => (
              <li className="row" key={plan._id}>
                <span className="row__main">
                  <span className="row__title">{plan.name}</span>
                  <span className="row__sub">{plural(plan.transactions, "paid payment")}</span>
                </span>
                <span className="row__meta">
                  <Money amount={plan.revenue} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
