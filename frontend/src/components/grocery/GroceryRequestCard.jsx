import { useId } from "react";
import { ShoppingBasketIcon } from "../Icons.jsx";
import { CareNote } from "../ui/CareNote.jsx";
import { Money } from "../ui/Money.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { VisitTime } from "../ui/VisitTime.jsx";
import { useMediaQuery } from "../../hooks/useMediaQuery.js";
import { plural } from "../../lib/format.js";
import {
  CLOSED_STATUSES,
  PAYMENT_ARRANGEMENT_LABELS,
  RECEIPT_ACCEPT,
  describeMethod,
  describeNextStep,
  describeSpend,
  formatQuantity,
  getCaregiverName,
  getHeadlineAmount,
  getParentName,
  getSteps,
  summarizeItems,
} from "./essentialsModel.js";

/*
 * ESSENTIALS STATE MACHINE (backend/controllers/groceryRequestController.js)
 * The buttons in FamilyGroceriesPage and CaregiverGroceriesPage mirror this
 * table exactly; each one is tied to the status condition in its row.
 *
 * "Family" below means a family member with owner or editor permission on the
 * parent's profile. A viewer can read every request and do nothing else.
 *
 * Status            Caregiver (the one who raised it) may      Family (owner/editor) may
 * ----------------  -----------------------------------------  ------------------------------------------
 * submitted         cancel            -> cancelled             approve -> approved  (needs who buys and a
 *                                                                budget greater than zero)
 *                                                              decline -> rejected  (needs a reason of at
 *                                                                least 5 characters)
 * approved          if caregiver buys:                         cancel -> cancelled  (terminal)
 *                     start buying    -> purchasing            if family orders:
 *                     record purchase -> purchased               record order -> ordered
 * purchasing        record purchase   -> purchased             nothing
 *                   (caregiver buys only)
 * purchased         mark delivered    -> delivered             confirm delivered -> delivered
 * ordered           nothing                                    mark out for delivery -> out-for-delivery
 * out-for-delivery  mark delivered    -> delivered             confirm delivered -> delivered
 * delivered         nothing (terminal)                         nothing (terminal)
 * rejected          nothing (terminal)                         nothing (terminal)
 * cancelled         nothing (terminal)                         nothing (terminal)
 *
 * Alongside the status:
 * - Recording a purchase or an order needs a total greater than zero and a
 *   payment arrangement; shop, reference and note are optional.
 * - A receipt (PDF, JPG or PNG, up to 5 MB, optional) may be added or replaced
 *   by either side once the status is purchased, ordered, out-for-delivery or
 *   delivered.
 * - "Payment settled" is a flag the family may switch on and off at any time
 *   after a total is recorded. It records an arrangement; money is paid or
 *   reimbursed outside ProbashiCare.
 * - There is no un-approve, and approval notifies the caregiver at once. The
 *   family page therefore delays sending an approval for a few seconds so it
 *   can be undone (useDeferredAction).
 */

/**
 * The requested items as a two-column list: name (with its note) and quantity.
 * @param {{items: object[]}} props - Requested items.
 * @returns {import("react").ReactElement} Item list.
 * @sideEffects None.
 */
export function EssentialsItems({ items }) {
  return (
    <ul className="essentials-items">
      {items.map((item, index) => (
        <li className="essentials-items__row" key={item._id || `${item.name}-${index}`}>
          <span className="essentials-items__name">
            {item.name}
            {item.notes && <span className="essentials-items__note">{item.notes}</span>}
          </span>
          <span className="essentials-items__quantity">{formatQuantity(item)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Where an approved request has got to, as a plain line of text: the stages in
 * order, each with the date it was reached ("Approved 30 Nov → Bought 1 Dec →
 * Delivered"). Reached stages are bold; the rest are yet to come.
 * @param {{request: object}} props - Grocery request.
 * @returns {import("react").ReactElement} Ordered list of stages.
 * @sideEffects None.
 */
function EssentialsSteps({ request }) {
  const steps = getSteps(request);

  return (
    <ol className="essentials-steps" aria-label="Progress">
      {steps.map((step) => (
        <li className="essentials-steps__step" key={step.key} data-state={step.state === "done" ? "done" : "upcoming"}>
          <span className="essentials-steps__label">{step.label}</span>
          {step.at && (
            <span className="essentials-steps__date">
              {" "}
              <VisitTime value={step.at} part="date" weekday={false} />
            </span>
          )}
          <span className="sr-only">{step.state === "done" ? " (done)" : " (not yet)"}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * A button that picks a receipt file. The parent uploads it.
 * @param {{hasReceipt: boolean, busy: boolean, disabled?: boolean, onPick: (file: File) => void}} props - Upload state and handler.
 * @returns {import("react").ReactElement} File-picker button.
 * @sideEffects Calls `onPick` with the chosen file and clears the input.
 */
export function EssentialsReceiptButton({ hasReceipt, busy, disabled = false, onPick }) {
  return (
    <label
      className="button button--secondary essentials-upload"
      aria-busy={busy || undefined}
      aria-disabled={disabled || busy || undefined}
    >
      {busy && <span className="spinner" aria-hidden="true" />}
      {busy ? "Uploading receipt" : hasReceipt ? "Replace receipt" : "Add receipt"}
      <input
        className="sr-only"
        type="file"
        accept={RECEIPT_ACCEPT}
        disabled={disabled || busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";

          if (file) {
            onPick(file);
          }
        }}
      />
    </label>
  );
}

/** Who wrote a note, in the reader's terms. */
function signature(writerRole, request, readerRole) {
  if (writerRole === readerRole) {
    return "You";
  }

  return writerRole === "caregiver" ? getCaregiverName(request) : "The family";
}

/**
 * The newest note left with a status change that is not already shown as the
 * decision note or the purchase note (for example why a request was cancelled).
 * @param {object} request - Grocery request.
 * @returns {object|null} History entry, or null.
 */
function getLatestStatusNote(request) {
  const history = request.statusHistory || [];

  for (let index = history.length - 1; index > 0; index -= 1) {
    const entry = history[index];
    const note = entry.note?.trim();

    if (note && note !== request.familyDecisionNote?.trim() && note !== request.purchaseNote?.trim()) {
      return entry;
    }
  }

  return null;
}

/**
 * One essentials request with everything needed to act on it: who it is for,
 * who asked, when it is needed, the items, both sides' notes, the budget and who
 * buys, the recorded purchase, the receipt, and where it has got to.
 *
 * `layout="panel"` is a grey rounded panel of its own: a request waiting on the
 * person reading (the family's decision, the caregiver's shopping). With
 * `children` (the decision form) the form sits beside the facts on wide screens.
 * `layout="row"` is one row inside a panel of requests.
 *
 * `detail="full"` lays the items and notes out in the open (a request awaiting a
 * decision, a caregiver's shopping list). `detail="summary"` folds them behind
 * one line so a list of requests stays scannable. `detail="auto"` is open where
 * there is a second column for it (from 900 px) and folded on phones.
 *
 * @param {{request: object, role: "family"|"caregiver", layout?: "panel"|"row", detail?: "full"|"summary"|"auto", actions?: import("react").ReactNode, notice?: import("react").ReactNode, children?: import("react").ReactNode}} props -
 *   `children` is the decision form; `actions` are the buttons this status allows.
 * @returns {import("react").ReactElement} Request panel or row.
 * @sideEffects None.
 */
export function GroceryRequestCard({
  request,
  role,
  layout = "row",
  detail = "summary",
  actions = null,
  notice = null,
  children = null,
}) {
  const titleId = useId();
  const isWide = useMediaQuery("(min-width: 900px)");
  const showsDetail = detail === "full" || (detail === "auto" && isWide);
  const isPanel = layout === "panel";
  const parentName = getParentName(request);
  const caregiverName = getCaregiverName(request);
  const isClosed = CLOSED_STATUSES.includes(request.status);
  const wasApproved = Number(request.approvedBudget) > 0;
  const showSteps = wasApproved && request.status !== "cancelled";
  const nextStep = describeNextStep(request, role);
  const spend = describeSpend(request);
  const hasTotal = request.actualTotal !== null && request.actualTotal !== undefined;
  const purchaseEntry = (request.statusHistory || []).find(
    (entry) => entry.status === "purchased" || entry.status === "ordered",
  );
  const statusNote = getLatestStatusNote(request);
  const itemCount = plural(request.items.length, "item");
  const headline = getHeadlineAmount(request);

  // Why a request was declined or cancelled is the first thing to read about
  // it, so that note is shown in the open and not repeated among the others.
  let closingNote = null;

  if (request.status === "rejected" && request.familyDecisionNote?.trim()) {
    closingNote = { text: request.familyDecisionNote, by: "family", at: request.reviewedAt };
  } else if (request.status === "cancelled" && statusNote) {
    closingNote = { text: statusNote.note, by: statusNote.changedByRole, at: statusNote.changedAt };
  }

  const otherNotes = [
    { key: "request", text: request.caregiverNote, by: "caregiver", at: request.createdAt },
    request.status === "rejected"
      ? null
      : { key: "decision", text: request.familyDecisionNote, by: "family", at: request.reviewedAt },
    {
      key: "purchase",
      text: request.purchaseNote,
      by: purchaseEntry?.changedByRole || "caregiver",
      at: request.purchasedAt,
    },
    statusNote && request.status !== "cancelled"
      ? { key: "status", text: statusNote.note, by: statusNote.changedByRole, at: statusNote.changedAt }
      : null,
  ].filter((note) => note && note.text?.trim());

  const notes = otherNotes.map((note) => (
    <CareNote key={note.key} text={note.text} author={signature(note.by, request, role)} at={note.at} />
  ));

  const facts = [];

  if (wasApproved) {
    facts.push(
      <div className="essentials-facts__row" key="approved">
        <dt>Approved</dt>
        <dd>
          <Money amount={request.approvedBudget} />
          {request.fulfillmentMethod && ` · ${describeMethod(request.fulfillmentMethod, role)}`}
        </dd>
      </div>,
    );
  }

  if (hasTotal) {
    facts.push(
      <div className="essentials-facts__row" key="total">
        <dt>{request.fulfillmentMethod === "family-remote-order" ? "Order total" : "Paid"}</dt>
        <dd>
          <Money amount={request.actualTotal} />
          {spend && (
            <span className="essentials-facts__aside">
              {spend.over ? <StatusTag tone="attention" label={spend.text} /> : spend.text}
            </span>
          )}
        </dd>
      </div>,
      <div className="essentials-facts__row" key="payment">
        <dt>Payment</dt>
        <dd>
          {PAYMENT_ARRANGEMENT_LABELS[request.paymentArrangement] || "Arrangement not recorded"}
          <span className="essentials-facts__aside">
            {request.paymentSettled ? (
              <StatusTag tone="done" label="Settled" />
            ) : (
              <StatusTag tone="neutral" label="Not settled yet" />
            )}
          </span>
        </dd>
      </div>,
    );
  }

  if (request.selectedStore?.name) {
    facts.push(
      <div className="essentials-facts__row" key="shop">
        <dt>Shop</dt>
        <dd>
          {request.selectedStore.name}
          {request.selectedStore.address && (
            <span className="essentials-facts__more">{request.selectedStore.address}</span>
          )}
        </dd>
      </div>,
    );
  }

  if (request.externalOrderReference) {
    facts.push(
      <div className="essentials-facts__row" key="reference">
        <dt>Reference</dt>
        <dd className="essentials-facts__reference">{request.externalOrderReference}</dd>
      </div>,
    );
  }

  if (request.receipt) {
    facts.push(
      <div className="essentials-facts__row" key="receipt">
        <dt>Receipt</dt>
        <dd>
          {request.receiptUrl ? (
            <a className="essentials-receipt" href={request.receiptUrl} target="_blank" rel="noreferrer">
              {request.receipt.originalName || "Open the receipt"}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            request.receipt.originalName || "Uploaded"
          )}
          {request.receipt.uploadedAt && (
            <span className="essentials-facts__more">
              Added <VisitTime value={request.receipt.uploadedAt} part="date" />
            </span>
          )}
        </dd>
      </div>,
    );
  }

  const hasStatusColumn = showSteps || Boolean(nextStep) || facts.length > 0 || Boolean(closingNote);

  const head = (
    <header className="essentials-request__head">
      {isPanel && (
        <span className="icon-tile essentials-request__icon" aria-hidden="true">
          <ShoppingBasketIcon size={18} />
        </span>
      )}
      <div className="essentials-request__heading">
        <div className="essentials-request__title-row">
          <h3 className="essentials-request__title" id={titleId}>{parentName}</h3>
          {request.urgency === "urgent" && !isClosed && <StatusTag status="urgent" domain="urgency" />}
          <StatusTag status={request.status} domain="grocery" />
        </div>
        <p className="essentials-request__sub">
          {role === "family" ? `Asked by ${caregiverName}` : "You asked"}
          {" · "}
          <VisitTime value={request.createdAt} part="date" />
        </p>
        {request.neededBy && (
          <p className="essentials-request__needed">
            Needed by <VisitTime kind="date" value={request.neededBy} />
          </p>
        )}
      </div>
      {headline && (
        <p className="essentials-request__amount">
          <span className="essentials-request__figure"><Money amount={headline.amount} /></span>
          <span className="essentials-request__figure-label">{headline.label}</span>
        </p>
      )}
    </header>
  );

  const status = hasStatusColumn ? (
    <div className="essentials-request__status">
      {nextStep && <p className="essentials-request__next">{nextStep}</p>}
      {showSteps && <EssentialsSteps request={request} />}
      {closingNote && (
        <CareNote text={closingNote.text} author={signature(closingNote.by, request, role)} at={closingNote.at} />
      )}
      {facts.length > 0 && <dl className="essentials-facts">{facts}</dl>}
    </div>
  ) : null;

  const contents = showsDetail ? (
    <div className="essentials-request__detail">
      <h4 className="essentials-request__label">{itemCount}</h4>
      <EssentialsItems items={request.items} />
      {notes}
    </div>
  ) : (
    <details className="essentials-request__fold">
      <summary>
        <span className="essentials-request__fold-text">
          <span className="essentials-request__fold-count">
            {itemCount}
            {notes.length > 0 ? ` and ${plural(notes.length, "note")}` : ""}
          </span>
          <span className="essentials-request__fold-names">{summarizeItems(request.items)}</span>
        </span>
      </summary>
      <div className="essentials-request__detail">
        <EssentialsItems items={request.items} />
        {notes}
      </div>
    </details>
  );

  const actionRow = actions ? <div className="essentials-request__actions">{actions}</div> : null;
  const layoutName = children ? "decision" : layout;

  return (
    <article
      className={["essentials-request", isPanel ? "panel essentials-panel" : ""].filter(Boolean).join(" ")}
      aria-labelledby={titleId}
      data-layout={layoutName}
    >
      <div className="essentials-request__main">
        {head}
        {/* A request that is the reader's to move: the buttons sit right under its name. */}
        {isPanel && !children && actionRow}
        <div className="essentials-request__body" data-columns={hasStatusColumn ? "2" : "1"}>
          {status}
          {contents}
        </div>
        {notice}
        {!(isPanel && !children) && actionRow}
      </div>
      {children && <div className="essentials-request__side">{children}</div>}
    </article>
  );
}
