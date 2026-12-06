import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useSubscription } from "../../context/SubscriptionContext.jsx";
import { familyPlanLabel } from "./familyPlanLabel.js";

/** Account-wide plan indicator; reuses shared subscription data without another request. */
export function FamilyPlanBadge({ onNavigate, replace = false }) {
  const subscription = useSubscription();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const { label, tone } = familyPlanLabel(subscription, now);
  return (
    <Link
      to="/subscription"
      className="shell-plan-badge"
      data-tone={tone}
      aria-label={`${label} — Plan & billing`}
      onClick={onNavigate}
      replace={replace}
    >
      {label}
    </Link>
  );
}
