import { useEffect, useRef, useState } from "react";
import { Button } from "../Button.jsx";
import { Input } from "../Input.jsx";
import { Modal } from "../Modal.jsx";
import { Textarea } from "../Textarea.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { plural } from "../../lib/format.js";
import { GroceryCart, GroceryCatalog, toCartItems } from "./GroceryCatalog.jsx";
import { formatQuantity, getCareDayKeys, getLastRequestFor, summarizeItems } from "./essentialsModel.js";
import { personName } from "../../lib/personName.js";

const DRAFT_KEY = "probashicare:essentials-request-draft";

const URGENCY_OPTIONS = [
  { value: "normal", label: "Normal" },
  { value: "urgent", label: "Urgent" },
];

/** Reads the unfinished request kept for this tab, if any. */
function readDraft() {
  try {
    const draft = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) || "null");
    return draft && Array.isArray(draft.items) ? draft : null;
  } catch {
    return null;
  }
}

function writeDraft(draft) {
  try {
    if (draft) {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } else {
      window.sessionStorage.removeItem(DRAFT_KEY);
    }
  } catch {
    // Storage can be unavailable (private mode); the form still works.
  }
}

/**
 * One choice per care recipient. A caregiver can hold several assignments for
 * the same person; any of them is valid for a request, so the first is used.
 * @param {object[]} assignments - Assignment-backed recipient choices.
 * @returns {object[]} Assignments, one per recipient.
 */
function uniqueRecipients(assignments) {
  const seen = new Set();
  const unique = [];

  for (const assignment of assignments) {
    const key = String(assignment.elderlyProfileId);

    if (!seen.has(key)) {
      seen.add(key);
      unique.push(assignment);
    }
  }

  return unique;
}

/**
 * Collects one assignment-backed grocery or essentials request.
 *
 * A repeat request needs nothing typed: the recipient is preselected, "Repeat
 * last request" fills the list from that recipient's previous request, and the
 * date and urgency are chips. On a page (`variant="page"`) the unfinished list
 * is kept for the tab, so leaving the page does not lose it.
 *
 * @param {{assignments: object[], previousRequests?: object[]|null, isSubmitting: boolean, error: string, resetKey?: string|boolean, variant?: "page"|"sheet", onCancel?: () => void, onSubmit: (payload: object) => Promise<boolean|void>}} props - Form data and handlers.
 * @returns {import("react").ReactElement} Caregiver request form.
 * @sideEffects Resets form state when resetKey changes and calls the supplied submit handler.
 */
export function GroceryRequestForm({
  assignments,
  previousRequests = null,
  isSubmitting,
  error,
  resetKey = "grocery-request",
  variant = "page",
  onCancel,
  onSubmit,
}) {
  const [careAssignmentId, setCareAssignmentId] = useState("");
  const [items, setItems] = useState([]);
  const [itemError, setItemError] = useState("");
  const [urgency, setUrgency] = useState("normal");
  const [neededBy, setNeededBy] = useState("");
  const [neededMode, setNeededMode] = useState("none");
  const [caregiverNote, setCaregiverNote] = useState("");
  const [isNoteOpen, setIsNoteOpen] = useState(false);
  const [wasRestored, setWasRestored] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const wasSentRef = useRef(false);
  const keepsDraft = variant === "page";
  const recipients = uniqueRecipients(assignments);
  const dayKeys = getCareDayKeys();

  useEffect(() => {
    if (!resetKey) {
      return;
    }

    const draft = keepsDraft ? readDraft() : null;
    const draftAssignment = draft ? assignments.find((candidate) => candidate.id === draft.careAssignmentId) : null;
    // Preselected only when there is no choice to make; with several care
    // recipients the caregiver says who it is for.
    const onlyRecipients = uniqueRecipients(assignments);
    const firstAssignmentId = onlyRecipients.length === 1 ? onlyRecipients[0].id : "";

    if (draft && draftAssignment && draft.items.length > 0) {
      setCareAssignmentId(draftAssignment.id);
      setItems(draft.items);
      setCaregiverNote(draft.caregiverNote || "");
      setIsNoteOpen(Boolean(draft.caregiverNote));
      setWasRestored(true);
    } else {
      setCareAssignmentId(firstAssignmentId);
      setItems([]);
      setCaregiverNote("");
      setIsNoteOpen(false);
      setWasRestored(false);
    }

    setItemError("");
    setUrgency("normal");
    setNeededBy("");
    setNeededMode("none");
    setIsHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignments, resetKey]);

  // Keep the unfinished list for this tab (CG-57: Back used to discard it
  // silently). Nothing is written until the form has taken up any earlier draft.
  useEffect(() => {
    if (!keepsDraft || !isHydrated || wasSentRef.current) {
      return;
    }

    writeDraft(items.length > 0 ? { careAssignmentId, items, caregiverNote } : null);
  }, [keepsDraft, isHydrated, careAssignmentId, items, caregiverNote]);

  /**
   * Stores cart changes and clears an earlier empty-cart warning.
   * @param {object[]} nextItems - Complete next request cart.
   * @returns {void}
   * @sideEffects Updates item and validation state.
   */
  function handleItemsChange(nextItems) {
    setItems(nextItems);
    setItemError("");
  }

  let assignment = null;

  for (const candidate of assignments) {
    if (candidate.id === careAssignmentId) {
      assignment = candidate;
      break;
    }
  }

  const lastRequest = assignment ? getLastRequestFor(previousRequests, assignment.elderlyProfileId) : null;

  /**
   * Fills the list from the recipient's previous request.
   * @returns {void}
   * @sideEffects Replaces the cart.
   */
  function repeatLastRequest() {
    if (lastRequest) {
      handleItemsChange(toCartItems(lastRequest.items));
    }
  }

  function startAgain() {
    handleItemsChange([]);
    setCaregiverNote("");
    setIsNoteOpen(false);
    setWasRestored(false);
  }

  /**
   * Chooses when the items are needed. "Today" and "Tomorrow" are Bangladesh days.
   * @param {string} mode - none, today, tomorrow or date.
   * @returns {void}
   * @sideEffects Updates the needed-by date.
   */
  function chooseNeededBy(mode) {
    setNeededMode(mode);

    if (mode === "today") {
      setNeededBy(dayKeys.today);
    } else if (mode === "tomorrow") {
      setNeededBy(dayKeys.tomorrow);
    } else if (mode === "none") {
      setNeededBy("");
    }
  }

  /**
   * Builds the shared request contract and submits it.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission event.
   * @returns {Promise<void>}
   * @sideEffects Calls the supplied asynchronous submit handler.
   */
  async function handleSubmit(event) {
    event.preventDefault();

    if (items.length === 0) {
      setItemError("Add at least one item to the request.");
      return;
    }

    if (!assignment) {
      return;
    }

    if (neededMode === "date" && neededBy && neededBy < dayKeys.today) {
      return;
    }

    const normalizedItems = [];

    for (const item of items) {
      normalizedItems.push({
        name: item.name,
        category: item.category,
        quantity: Number(item.quantity),
        unit: item.unit,
        notes: item.notes,
      });
    }

    const payload = {
      careAssignmentId,
      elderlyProfileId: assignment.elderlyProfileId,
      items: normalizedItems,
      urgency,
      neededBy: neededBy || null,
      estimatedBudget: null,
      caregiverNote: isNoteOpen ? caregiverNote : "",
    };
    const wasSent = await onSubmit(payload);

    if (wasSent && keepsDraft) {
      wasSentRef.current = true;
      writeDraft(null);
    }
  }

  const recipientName = personName(assignment?.elderly, "");
  const isPastDate = neededMode === "date" && Boolean(neededBy) && neededBy < dayKeys.today;
  const lastMatchesCart =
    Boolean(lastRequest)
    && items.length === lastRequest.items.length
    && lastRequest.items.every((item, index) => items[index]?.name === item.name
      && Number(items[index]?.quantity) === Number(item.quantity));

  return (
    <form className="essentials-new" data-variant={variant} noValidate onSubmit={handleSubmit}>
      <div className="essentials-new__main">
        {wasRestored && (
          <div className="alert alert--info" role="status">
            <div>Your unfinished list was kept.</div>
            <Button type="button" variant="secondary" className="alert__action" onClick={startAgain}>
              Start again
            </Button>
          </div>
        )}
        <section className="panel essentials-panel essentials-new__group" aria-label="Who it is for">
          <ChoiceChips
            legend="Who is it for?"
            name="essentials-recipient"
            value={careAssignmentId}
            onChange={(next) => {
              setCareAssignmentId(next);
              setWasRestored(false);
            }}
            options={recipients.map((candidate) => ({ value: candidate.id, label: candidate.elderly.name }))}
            hint="The family approves a budget and decides who buys."
          />

          {lastRequest && (
            <div className="essentials-repeat">
              <div className="essentials-repeat__text">
                <p className="essentials-repeat__title">
                  Last request for {recipientName} · <VisitTime value={lastRequest.createdAt} part="date" />
                </p>
                <p className="essentials-repeat__items">
                  {lastRequest.items.map((item) => `${item.name} ${formatQuantity(item)}`).join(" · ")}
                </p>
              </div>
              {lastMatchesCart ? (
                <p className="essentials-repeat__done" role="status">Added to your request</p>
              ) : (
                <Button type="button" variant="secondary" onClick={repeatLastRequest}>
                  Repeat last request
                </Button>
              )}
            </div>
          )}
        </section>

        <GroceryCatalog items={items} onChange={handleItemsChange} />
      </div>

      <div className="essentials-new__side">
        <GroceryCart items={items} error={itemError} onChange={handleItemsChange} />

        <section className="panel essentials-panel essentials-new__group" aria-label="When it is needed">
          <ChoiceChips
            legend="Needed by"
            name="essentials-needed-by"
            value={neededMode}
            onChange={chooseNeededBy}
            options={[
              { value: "none", label: "No date" },
              { value: "today", label: "Today" },
              { value: "tomorrow", label: "Tomorrow" },
              { value: "date", label: "Other…" },
            ]}
          />
          {neededMode === "date" && (
            <Input
              label="Date needed"
              type="date"
              min={dayKeys.today}
              value={neededBy}
              error={isPastDate ? "Choose today or a later date." : undefined}
              hint="A day in Bangladesh."
              onChange={(event) => setNeededBy(event.target.value)}
            />
          )}
          <ChoiceChips
            legend="How urgent?"
            name="essentials-urgency"
            variant="segmented"
            value={urgency}
            onChange={setUrgency}
            options={URGENCY_OPTIONS}
            hint={urgency === "urgent" ? "The family is alerted at once. Use it only when the items cannot wait." : undefined}
          />
          {isNoteOpen ? (
            <div className="essentials-new__note">
              <Textarea
                label="Note for the family"
                rows={3}
                maxLength={1000}
                value={caregiverNote}
                placeholder="Anything the family should know before approving."
                onChange={(event) => setCaregiverNote(event.target.value)}
              />
              <div>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setCaregiverNote("");
                    setIsNoteOpen(false);
                  }}
                >
                  Remove note
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button type="button" variant="ghost" aria-expanded="false" onClick={() => setIsNoteOpen(true)}>
                Add a note
              </Button>
            </div>
          )}
        </section>
      </div>

      <div className={variant === "page" ? "shell-actionbar essentials-actionbar" : "modal-actions essentials-actionbar"}>
        {error && <div className="alert alert--error essentials-actionbar__error" role="alert">{error}</div>}
        <p className="essentials-actionbar__summary" aria-live="polite">
          {!assignment ? (
            <span className="essentials-actionbar__missing">Choose who it is for.</span>
          ) : items.length === 0 ? (
            <span className="essentials-actionbar__missing">{itemError || "Add at least one item."}</span>
          ) : (
            <>
              <a className="essentials-actionbar__count" href="#essentials-your-request">
                {plural(items.length, "item")}
              </a>
              <span className="essentials-actionbar__names">
                {recipientName ? `for ${recipientName} · ` : ""}
                {summarizeItems(items, 2)}
              </span>
            </>
          )}
        </p>
        {onCancel && variant !== "page" && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          isLoading={isSubmitting}
          disabled={!assignment || items.length === 0 || isPastDate}
        >
          Send request to family
        </Button>
      </div>
    </form>
  );
}

/**
 * Displays the grocery request form inside a dialog for legacy callers.
 * @param {{isOpen: boolean, assignments: object[], previousRequests?: object[]|null, isSubmitting: boolean, error: string, onClose: () => void, onSubmit: (payload: object) => Promise<void>}} props - Dialog data and handlers.
 * @returns {import("react").ReactElement|null} Caregiver request dialog.
 * @sideEffects Resets form state on open and calls the supplied submit handler.
 */
export function GroceryRequestModal({
  isOpen,
  assignments,
  previousRequests = null,
  isSubmitting,
  error,
  onClose,
  onSubmit,
}) {
  return (
    <Modal
      isOpen={isOpen}
      title="New essentials request"
      variant="sheet"
      className="modal--wide"
      onClose={onClose}
    >
      <GroceryRequestForm
        assignments={assignments}
        previousRequests={previousRequests}
        isSubmitting={isSubmitting}
        error={error}
        resetKey={isOpen}
        variant="sheet"
        onCancel={onClose}
        onSubmit={onSubmit}
      />
    </Modal>
  );
}
