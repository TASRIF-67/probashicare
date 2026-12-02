import { Link } from "react-router-dom";
import { ChevronRightIcon, ShoppingBasketIcon } from "../Icons.jsx";
import { Money } from "../ui/Money.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { plural } from "../../lib/format.js";
import {
  CLOSED_STATUSES,
  describeNextStep,
  getHeadlineAmount,
  getParentName,
  summarizeItems,
} from "./essentialsModel.js";

/**
 * One essentials request in a list: who it is for and its state, what is in it
 * in a few words, when it is needed and what happens next, and the amount. The
 * whole row opens the request's own page, where everything else is (items,
 * progress, money, notes and the buttons).
 *
 *   <ul className="panel essentials-panel essentials-rows">
 *     <EssentialsRow request={request} role="caregiver" to={`/caregiver/groceries/${request._id}`} />
 *   </ul>
 *
 * @param {{request: object, role: "family"|"caregiver", to: string}} props - The request, who is reading, and the page it opens.
 * @returns {import("react").ReactElement} List item.
 * @sideEffects Navigates through React Router when activated.
 */
export function EssentialsRow({ request, role, to }) {
  const isClosed = CLOSED_STATUSES.includes(request.status);
  const headline = getHeadlineAmount(request);
  const nextStep = isClosed ? "" : describeNextStep(request, role);
  const items = request.items || [];

  return (
    <li className="essentials-rows__item">
      <Link className="essentials-row" to={to}>
        <span className="icon-tile essentials-row__icon" aria-hidden="true">
          <ShoppingBasketIcon size={18} />
        </span>
        <span className="essentials-row__text">
          <span className="essentials-row__title">
            <span className="essentials-row__name">{getParentName(request)}</span>
            {request.urgency === "urgent" && !isClosed && <StatusTag status="urgent" domain="urgency" />}
            <StatusTag status={request.status} domain="grocery" />
          </span>
          <span className="essentials-row__items">
            {plural(items.length, "item")}: {summarizeItems(items, 2)}
          </span>
          <span className="essentials-row__when">
            {request.neededBy && !isClosed ? (
              <>
                Needed by <VisitTime kind="date" value={request.neededBy} />
              </>
            ) : (
              <>
                {role === "family" ? "Asked" : "You asked"} <VisitTime value={request.createdAt} part="date" />
              </>
            )}
            {nextStep && <span className="essentials-row__next">{nextStep}</span>}
          </span>
        </span>
        {headline && (
          <span className="essentials-row__amount">
            <Money amount={headline.amount} />
            <span className="essentials-row__amount-label">{headline.label}</span>
          </span>
        )}
        <ChevronRightIcon size={18} aria-hidden="true" className="essentials-row__chevron" />
      </Link>
    </li>
  );
}
