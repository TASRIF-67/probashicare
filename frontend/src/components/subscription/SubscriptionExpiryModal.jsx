import { Link } from "react-router-dom";
import { Button } from "../Button.jsx";
import { Modal } from "../Modal.jsx";
import { formatViewerDate } from "../../lib/format.js";

/**
 * Displays one controlled renewal reminder.
 * @param {{reminder: object|null, onDismiss: Function, isDismissing?: boolean}} props - Reminder state and persisted dismissal action.
 * @returns {import("react").ReactElement} Renewal reminder modal.
 * @sideEffects Calls the dismissal handler or navigates to subscription plans.
 */
export function SubscriptionExpiryModal({
  reminder,
  onDismiss,
  isDismissing = false,
}) {
  const dismissalIsActive =
    reminder?.dismissedUntil &&
    new Date(reminder.dismissedUntil).getTime() > Date.now();
  const isOpen = Boolean(reminder) && !dismissalIsActive;
  // Wording: plan copy deck §7.
  const endsAt = reminder?.metadata?.periodEndsAt || null;
  const hasEnded = endsAt ? new Date(endsAt).getTime() <= Date.now() : reminder?.type === "subscription_expired";
  const date = endsAt ? formatViewerDate(endsAt) : "";
  let body = reminder?.message || "";

  if (date) {
    body = hasEnded
      ? `Your Family plan ended on ${date}. Visits already booked and their reports carry on.`
      : `Your Family plan ends on ${date}. After that, visits already booked and their reports carry on; new bookings, charts, alerts and summaries pause until you buy again.`;
  }

  return (
    <Modal
      isOpen={isOpen}
      title={reminder?.title || "Your Family plan"}
      onClose={onDismiss}
    >
      <div className="stack">
        <p>{body}</p>
      </div>
      <div className="modal-actions">
        <Button
          type="button"
          variant="secondary"
          isLoading={isDismissing}
          onClick={onDismiss}
        >
          Remind me later
        </Button>
        <Link className="button button--primary" to="/subscription" data-autofocus>
          See plans
        </Link>
      </div>
    </Modal>
  );
}
