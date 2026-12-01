import { useState } from "react";
import { Button } from "../Button.jsx";
import { Textarea } from "../Textarea.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { formatMoney } from "../../lib/format.js";
import { EssentialsAmountField } from "./EssentialsAmountField.jsx";
import { NOTE_MAX_LENGTH, getCaregiverFirstName, getParentName } from "./essentialsModel.js";

const WHO_BUYS = [
  { value: "caregiver-purchase", label: "Caregiver buys" },
  { value: "family-remote-order", label: "I will order" },
];

/**
 * The family's decision on one submitted request: who buys, the amount, and one
 * button that says what it will do ("Approve ৳1,850 · caregiver buys").
 *
 * The amount and who-buys start from `defaults` (see getApprovalDefaults), so a
 * repeat request is approved in one tap; a parent's first request has no
 * amount to start from and it must be typed. The API requires both a method and
 * a budget greater than zero (groceryRequestController.js, reviewGroceryRequest).
 *
 * @param {{request: object, defaults: {amount: string, method: string, source: string}, pending: object|null, sending?: boolean, error?: string, disabled?: boolean, onApprove: (payload: object) => void, onUndo: () => void, onDecline: () => void}} props -
 *   `pending` is the approval waiting to be sent (its payload), or null; `sending` is true once it has left and can no longer be undone.
 * @returns {import("react").ReactElement} Decision panel.
 * @sideEffects Calls the supplied handlers; holds the unsent form values.
 */
export function EssentialsDecision({ request, defaults, pending, sending = false, error = "", disabled = false, onApprove, onUndo, onDecline }) {
  const [amount, setAmount] = useState(defaults.amount);
  const [method, setMethod] = useState(defaults.method);
  const [note, setNote] = useState("");
  const [isNoteOpen, setIsNoteOpen] = useState(false);
  const caregiver = getCaregiverFirstName(request);
  const parent = getParentName(request);
  const amountNumber = Number(amount);

  let missing = "";

  if (!amount) {
    missing = "Enter the amount to approve.";
  } else if (!(amountNumber > 0)) {
    missing = "The amount must be more than zero.";
  } else if (!method) {
    missing = "Choose who buys.";
  }

  const consequence = method === "family-remote-order" ? "I will order" : "caregiver buys";

  if (pending) {
    const pendingConsequence = pending.fulfillmentMethod === "family-remote-order" ? "you order" : "caregiver buys";

    return (
      <div className="essentials-decision essentials-decision--pending" role="status">
        <p className="essentials-decision__pending-title">
          {sending ? "Sending approval" : "Approving"} {formatMoney(pending.approvedBudget)} · {pendingConsequence}
        </p>
        {sending ? (
          <p className="essentials-decision__hint">Telling {caregiver} now.</p>
        ) : (
          <>
            <p className="essentials-decision__hint">
              {caregiver} will be told in a few seconds. Undo now if this was a mistake; an approval cannot be
              taken back once it is sent.
            </p>
            <Button type="button" variant="secondary" onClick={onUndo}>Undo approval</Button>
          </>
        )}
      </div>
    );
  }

  let amountHint = `First request for ${parent}: enter the most ${caregiver} may spend.`;

  if (defaults.source === "estimate") {
    amountHint = `${caregiver}'s estimate. Change it to set a different limit.`;
  } else if (defaults.source === "last") {
    amountHint = `The same as your last approval for ${parent}.`;
  }

  /**
   * Hands the existing review contract to the page, which sends it after the undo window.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission.
   * @returns {void}
   * @sideEffects Calls `onApprove`.
   */
  function handleSubmit(event) {
    event.preventDefault();

    if (missing || disabled) {
      return;
    }

    onApprove({
      decision: "approve",
      note: isNoteOpen ? note : "",
      fulfillmentMethod: method,
      approvedBudget: amountNumber,
    });
  }

  return (
    <form className="essentials-decision" noValidate onSubmit={handleSubmit}>
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      <ChoiceChips
        legend="Who buys?"
        name={`who-buys-${request._id}`}
        value={method}
        onChange={setMethod}
        options={WHO_BUYS}
        hint={
          method === "family-remote-order"
            ? "You place the order yourself and record it here."
            : `${caregiver} buys locally and records what was paid.`
        }
      />
      <EssentialsAmountField
        label="Amount to approve"
        value={amount}
        onChange={setAmount}
        hint={amountHint}
      />
      {isNoteOpen ? (
        <Textarea
          label={`Note for ${caregiver}`}
          hint="Optional."
          rows={2}
          maxLength={NOTE_MAX_LENGTH}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      ) : null}
      <p className="essentials-decision__hint">
        Money is paid or reimbursed outside ProbashiCare. Approving records the budget only.
      </p>
      <div className="essentials-decision__actions">
        <Button type="submit" block disabled={Boolean(missing) || disabled}>
          {missing ? "Approve" : `Approve ${formatMoney(amountNumber)} · ${consequence}`}
        </Button>
        {missing && <p className="field__hint essentials-decision__missing">{missing}</p>}
        <div className="essentials-decision__secondary">
          <Button type="button" variant="secondary" disabled={disabled} onClick={onDecline}>Decline</Button>
          {!isNoteOpen && (
            <Button type="button" variant="ghost" aria-expanded="false" onClick={() => setIsNoteOpen(true)}>
              Add a note
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
