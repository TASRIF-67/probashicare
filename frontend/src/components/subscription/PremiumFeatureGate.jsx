import { Link } from "react-router-dom";
import { Modal } from "../Modal.jsx";

// Owner ruling: the paid level is the "Family plan"; the word "Premium" is never shown.
// Wording: plan copy deck §5.

/**
 * Builds the link to the plans page, carrying the page to come back to.
 * @param {string|undefined} returnTo - Path of the page that needed the Family plan.
 * @returns {{to: string, state: object|undefined}} Link props.
 */
function plansLink(returnTo) {
  return { to: "/subscription", state: returnTo ? { returnTo } : undefined };
}

/**
 * One calm block (a soft info-tinted panel with one teal pill), placed at
 * the thing that is locked: what is locked, why, and the one action that
 * unlocks it. Start replacement `children` with
 * `<strong className="alert__title">…</strong>` for the bold line. Use it inline (inside a sheet, above a
 * list) wherever the server has answered `PREMIUM_REQUIRED`, or where the
 * family is known not to have Premium (`useSubscription().isPremium === false`
 * — never while access is still unknown).
 *
 * @param {{featureName?: string, returnTo?: string, actionLabel?: string, children?: import("react").ReactNode, className?: string}} props - What is locked ("Booking a caregiver"), the path to return to after choosing a plan, the link label, optional replacement text.
 * @returns {import("react").ReactElement} Inline notice with a link to the plans.
 * @sideEffects Navigates through React Router when the link is used.
 */
export function PremiumRequiredNotice({
  featureName = "This action",
  returnTo,
  actionLabel = "See plans",
  children,
  className = "",
}) {
  return (
    <div className={["alert", "alert--info", "premium-notice", className].filter(Boolean).join(" ")} role="status">
      <div className="premium-notice__text">
        {children || (
          <>
            <strong className="alert__title">{featureName} needs the Family plan</strong>
            Start the free 7-day trial or choose a plan, from ৳1,250 a month. Visits you have already
            booked, reports and care history stay open.
          </>
        )}
      </div>
      <Link className="button button--primary premium-notice__action" {...plansLink(returnTo)}>
        {actionLabel}
      </Link>
    </div>
  );
}

/**
 * Explains a locked Premium action without replacing backend authorization.
 * @param {{isOpen: boolean, onClose: Function, featureName?: string, returnTo?: string}} props - Modal state, the locked action in words, and the path to return to after choosing a plan.
 * @returns {import("react").ReactElement} Upgrade dialog.
 * @sideEffects Navigates through React Router when "See plans" is selected.
 */
export function PremiumFeatureGate({
  isOpen,
  onClose,
  featureName = "This action",
  returnTo,
}) {
  return (
    <Modal isOpen={isOpen} title="This needs the Family plan" onClose={onClose}>
      <p>
        {featureName} needs the Family plan: the free 7-day trial, or a paid month or year. Visits
        already booked, reports and care history stay open.
      </p>
      <div className="modal-actions">
        <button className="button button--secondary" type="button" onClick={onClose}>
          Not now
        </button>
        <Link className="button button--primary" data-autofocus {...plansLink(returnTo)}>
          See plans
        </Link>
      </div>
    </Modal>
  );
}
