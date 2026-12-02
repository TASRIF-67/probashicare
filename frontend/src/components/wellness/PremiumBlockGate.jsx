import { Link } from "react-router-dom";

/**
 * One calm notice in place of a block the current plan does not include. Used
 * at the block that needs the Family plan (trends, alerts, the automated summary) —
 * never across a whole page; visit reports stay readable on every plan.
 *
 *   <PremiumBlockGate>Alerts … are part of the Family plan.</PremiumBlockGate>
 *
 * One sentence (plan copy deck §5; never "Premium") and "See plans".
 *
 * @param {{children: import("react").ReactNode}} props - One sentence saying what is part of the Family plan.
 * @returns {import("react").ReactElement} Soft notice with a link to the plans.
 * @sideEffects The link navigates through React Router.
 */
export function PremiumBlockGate({ children }) {
  return (
    <div className="alert alert--info health-gate">
      <p className="health-gate__text">{children}</p>
      <Link className="button button--primary alert__action" to="/subscription">See plans</Link>
    </div>
  );
}
