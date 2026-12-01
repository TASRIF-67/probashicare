import { useEffect, useState } from "react";
import { Button } from "../Button.jsx";
import { Modal } from "../Modal.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { plural } from "../../lib/format.js";
import { EssentialsItems } from "./GroceryRequestCard.jsx";
import { NOTE_MAX_LENGTH, getCaregiverFirstName, getParentName } from "./essentialsModel.js";

const DECLINE_REASONS = [
  "Not needed right now",
  "Too much to spend this month",
  "Already bought elsewhere",
  "I will arrange these myself",
];

/**
 * The family declines a submitted request and says why. Approval happens on the
 * request card itself; this sheet is the other half of the review.
 *
 * The API requires a reason of at least 5 characters (reviewGroceryRequest);
 * each chip satisfies that, and "Other…" takes the family's own words. The
 * requested items stay in view so the decision is made with the facts.
 *
 * @param {{request: object|null, isSubmitting: boolean, error: string, onClose: () => void, onSubmit: (payload: object) => Promise<void>}} props - Request and review handlers.
 * @returns {import("react").ReactElement|null} Decline sheet.
 * @sideEffects Resets the reason when a different request is opened; calls `onSubmit`.
 */
export function GroceryReviewModal({ request, isSubmitting, error, onClose, onSubmit }) {
  const [note, setNote] = useState("");
  const requestId = request?._id;

  useEffect(() => {
    setNote("");
  }, [requestId]);

  const reason = note.trim();
  let missing = "";

  if (reason.length < 5) {
    missing = reason ? "Write at least 5 characters." : "Choose a reason to decline.";
  } else if (reason.length > NOTE_MAX_LENGTH) {
    missing = `Keep the reason under ${NOTE_MAX_LENGTH} characters.`;
  }

  /**
   * Sends the existing review contract with a reject decision.
   * @returns {Promise<void>}
   * @sideEffects Calls the supplied asynchronous submit handler.
   */
  async function handleDecline() {
    if (missing) {
      return;
    }

    await onSubmit({ decision: "reject", note: reason });
  }

  const caregiver = request ? getCaregiverFirstName(request) : "";

  return (
    <Modal
      isOpen={Boolean(request)}
      title="Decline this request?"
      variant="sheet"
      dirty={Boolean(reason) && !isSubmitting}
      onClose={onClose}
      footer={
        request && (
          <>
            <Button type="button" variant="secondary" disabled={isSubmitting} onClick={onClose}>
              Keep request
            </Button>
            <Button type="button" isLoading={isSubmitting} disabled={Boolean(missing)} onClick={handleDecline}>
              Decline and tell {caregiver}
            </Button>
          </>
        )
      }
    >
      {request && (
        <div className="essentials-sheet">
          <p className="essentials-sheet__context">
            {getParentName(request)} · {plural(request.items.length, "item")}
            {request.neededBy && (
              <>
                {" · needed by "}
                <VisitTime kind="date" value={request.neededBy} />
              </>
            )}
          </p>
          <EssentialsItems items={request.items} />
          <ChoiceChips
            legend="Why?"
            name="essentials-decline-reason"
            allowOther
            otherInputLabel="Your reason"
            value={note}
            onChange={setNote}
            options={DECLINE_REASONS}
            hint={`${caregiver} sees this reason. A declined request is closed; ${caregiver} can send a new one.`}
          />
          {error && <div className="alert alert--error" role="alert">{error}</div>}
          {missing && <p className="field__hint">{missing}</p>}
        </div>
      )}
    </Modal>
  );
}
