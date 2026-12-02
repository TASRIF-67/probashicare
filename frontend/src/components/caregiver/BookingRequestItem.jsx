import { useState } from "react";
import { Button } from "../Button.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { ConfirmDialog } from "../ui/ConfirmDialog.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { getErrorMessage, humanize, plural } from "../../lib/format.js";
import { bookingService } from "../../services/bookingService.js";
import { personName } from "../../lib/personName.js";
import { describePerson } from "./visitTasksModel.js";

const DECLINE_REASONS = [
  "Not free at those times",
  "Too far to travel",
  "Already fully booked",
  "I do not offer this service",
];

const REASON_LIMIT = 500;

/**
 * One booking request waiting for the caregiver's answer: who it is for, who
 * asked, the service and the whole schedule, with Accept (confirmed first,
 * because the caregiver cannot reverse it) and Decline (reason chips appear
 * only after Decline is pressed).
 * @param {{booking: object, onChanged: () => void, kicker?: string}} props - The pending booking, a callback run after it is accepted or declined, and an optional small line above the name saying what this is (in a mixed list).
 * @returns {import("react").ReactElement} List item for the request.
 * @sideEffects Calls the caregiver booking status API and shows a toast.
 */
export function BookingRequestItem({ booking, onChanged, kicker = "" }) {
  const { showToast } = useToast();
  const [isConfirming, setIsConfirming] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);
  const [showAllVisits, setShowAllVisits] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");

  const recipient = personName(booking.elderlyProfile, "Care recipient");
  // The district only: the address is shared once the caregiver accepts.
  const area = describePerson(booking.elderlyProfile).area;
  const requester = booking.familyMember?.name || "the family";
  const occurrences = booking.occurrences || [];
  const visitCount = occurrences.length;
  const first = occurrences[0];
  const last = occurrences[visitCount - 1];
  const visitsLabel = visitCount > 1 ? plural(visitCount, "visit") : "visit";
  const listId = `request-visits-${booking._id}`;

  /**
   * Sends the caregiver's answer.
   * @param {"accepted"|"declined"} status - The answer.
   * @returns {Promise<void>}
   * @sideEffects Updates the booking, shows a toast and asks the parent to reload.
   */
  async function respond(status) {
    setPending(status);
    setError("");

    try {
      await bookingService.reviewBooking(
        booking._id,
        status,
        status === "declined" ? reason.trim().slice(0, REASON_LIMIT) : "",
      );
      setIsConfirming(false);
      showToast(
        status === "accepted"
          ? `Accepted. ${recipient} is now in your bookings.`
          : `Request declined. ${requester} has been told.`,
        "success",
      );
      onChanged();
    } catch (requestError) {
      setIsConfirming(false);
      setError(getErrorMessage(requestError, "We could not send your answer. Nothing has changed."));
    } finally {
      setPending("");
    }
  }

  return (
    <li className="cg-request">
      <div className="cg-request__main">
        {kicker && <p className="cg-request__kicker">{kicker}</p>}
        <h3 className="cg-request__title">{recipient}</h3>
        <p className="cg-request__when">
          {visitCount > 1 ? (
            <>
              {visitsLabel}, <VisitTime kind="date" value={first.date} /> to{" "}
              <VisitTime kind="date" value={last.date} />
            </>
          ) : first ? (
            <VisitTime date={first.date} slot={first.timeSlot} />
          ) : (
            <>
              <VisitTime kind="date" value={booking.startDate} /> to <VisitTime kind="date" value={booking.endDate} />
            </>
          )}
        </p>
        <p className="cg-request__sub">
          {humanize(booking.serviceType)}, requested by {requester}
          {area && <> · {area}</>}
        </p>
        {visitCount > 1 && (
          <>
            <button
              type="button"
              className="cg-text-button"
              aria-expanded={showAllVisits}
              aria-controls={listId}
              onClick={() => setShowAllVisits((current) => !current)}
            >
              {showAllVisits ? "Hide the dates" : `Show all ${visitCount} dates`}
            </button>
            {showAllVisits && <VisitDates id={listId} occurrences={occurrences} />}
          </>
        )}
      </div>

      {!isDeclining && (
        <div className="cg-request__actions">
          <Button type="button" disabled={Boolean(pending)} onClick={() => setIsConfirming(true)}>
            Accept
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={Boolean(pending)}
            onClick={() => {
              setIsDeclining(true);
              setError("");
            }}
          >
            Decline
          </Button>
        </div>
      )}

      {isDeclining && (
        <div className="cg-request__panel">
          <ChoiceChips
            legend="Why are you declining?"
            hint={`${requester} will see your reason.`}
            name={`decline-${booking._id}`}
            allowOther
            otherInputLabel="Your reason"
            options={DECLINE_REASONS}
            value={reason}
            onChange={setReason}
          />
          <div className="cluster">
            <Button
              type="button"
              variant="secondary"
              className="cg-quiet-danger"
              isLoading={pending === "declined"}
              disabled={!reason.trim() || Boolean(pending)}
              onClick={() => respond("declined")}
            >
              Decline request
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={Boolean(pending)}
              onClick={() => {
                setIsDeclining(false);
                setReason("");
              }}
            >
              Keep request
            </Button>
            {!reason.trim() && <span className="field__hint">Choose a reason to decline.</span>}
          </div>
        </div>
      )}

      {error && (
        <div className="alert alert--error" role="alert">
          {error}
        </div>
      )}

      <ConfirmDialog
        open={isConfirming}
        title={visitCount > 1 ? `Accept all ${visitCount} visits with ${recipient}?` : `Accept the visit with ${recipient}?`}
        body={`${requester} is told straight away. You cannot undo this yourself: after you accept, only the family can cancel.`}
        confirmLabel={visitCount > 1 ? `Accept ${visitCount} visits` : "Accept visit"}
        cancelLabel="Not yet"
        busy={pending === "accepted"}
        onConfirm={() => respond("accepted")}
        onCancel={() => setIsConfirming(false)}
      >
        {visitCount > 0 && <VisitDates occurrences={occurrences} />}
      </ConfirmDialog>
    </li>
  );
}

/**
 * Every visit of a schedule, one per line, so the caregiver sees exactly what
 * accepting covers.
 * @param {{occurrences: Array<{date: string, timeSlot: string}>, id?: string}} props - The schedule's visits and an optional element id.
 * @returns {import("react").ReactElement} List of dates and slots in Bangladesh time.
 * @sideEffects None.
 */
function VisitDates({ occurrences, id }) {
  return (
    <div className="cg-dates" id={id}>
      <ul className="cg-dates__list">
        {occurrences.map((occurrence) => (
          <li key={occurrence.date + occurrence.timeSlot}>
            <VisitTime date={occurrence.date} slot={occurrence.timeSlot} zoneLabel="none" />
          </li>
        ))}
      </ul>
      <p className="cg-dates__note">All times are Bangladesh time.</p>
    </div>
  );
}
