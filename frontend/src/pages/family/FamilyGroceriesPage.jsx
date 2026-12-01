import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { EssentialsDecision } from "../../components/grocery/EssentialsDecision.jsx";
import { GroceryPurchaseModal } from "../../components/grocery/GroceryPurchaseModal.jsx";
import { EssentialsReceiptButton, GroceryRequestCard } from "../../components/grocery/GroceryRequestCard.jsx";
import { GroceryReviewModal } from "../../components/grocery/GroceryReviewModal.jsx";
import {
  RECEIPT_STATUSES,
  canFamilyAct,
  checkReceiptFile,
  composeFamilyStatement,
  getApprovalDefaults,
  getCaregiverFirstName,
  getParentName,
  splitFamilyRequests,
} from "../../components/grocery/essentialsModel.js";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { useDeferredAction } from "../../hooks/useDeferredAction.js";
import { formatMoney, getErrorMessage } from "../../lib/format.js";
import { groceryRequestService } from "../../services/groceryRequestService.js";

const PAGE_SIZE = 10;
const UNDO_WINDOW_MS = 6000;
const FETCH_LIMIT = 100;
const MAX_FETCH_PAGES = 5;

const TABS = [
  { id: "review", label: "Needs your decision", short: "To decide" },
  { id: "progress", label: "In progress" },
  { id: "history", label: "History" },
];

const EMPTY_COPY = {
  review: {
    title: "Nothing is waiting for your decision",
    body: "When a caregiver asks for groceries, medicine or supplies, the request appears here for you to approve.",
  },
  progress: {
    title: "Nothing is in progress",
    body: "Approved requests stay here until the items are delivered.",
  },
  history: {
    title: "No finished requests yet",
    body: "Delivered, declined and cancelled requests are kept here.",
  },
};

/**
 * Loads every request the family can see. The API pages at 100, so further
 * pages are fetched until the list is complete (bounded).
 * @returns {Promise<object[]>} All family-visible requests.
 * @sideEffects Calls the family essentials list endpoint.
 */
async function loadFamilyRequests() {
  const first = await groceryRequestService.listFamilyRequests({ page: 1, limit: FETCH_LIMIT });
  const requests = [...first.requests];
  const pages = Math.min(first.pagination?.pages || 1, MAX_FETCH_PAGES);

  for (let page = 2; page <= pages; page += 1) {
    const next = await groceryRequestService.listFamilyRequests({ page, limit: FETCH_LIMIT });
    requests.push(...next.requests);
  }

  return requests;
}

/**
 * The family's essentials page: requests awaiting a decision first, then what
 * is in progress, then history. It spans every parent and names the parent on
 * each request.
 * @returns {import("react").ReactElement} Family essentials page.
 * @sideEffects Loads family-visible requests and performs the family's permitted updates.
 */
export function FamilyGroceriesPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const requests = useAsync(loadFamilyRequests, [], { isEmpty: (list) => list.length === 0 });
  const [fallbackView, setFallbackView] = useState(null);
  const [pendingApproval, setPendingApproval] = useState(null);
  const [sendingApprovals, setSendingApprovals] = useState({});
  const [cardErrors, setCardErrors] = useState({});
  const [working, setWorking] = useState(null);
  const [declineTarget, setDeclineTarget] = useState(null);
  const [purchaseTarget, setPurchaseTarget] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [modalError, setModalError] = useState("");
  const pendingRef = useRef(null);
  const dismissUndoToastRef = useRef(null);
  const listRef = useRef(null);

  const allRequests = requests.data || [];
  const buckets = splitFamilyRequests(allRequests);
  const isLoaded = requests.status === "ready" || requests.status === "empty";

  // With no tab in the address, open on what needs a decision, or on what is in
  // progress when nothing does. Decided once, so the tab does not jump later.
  useEffect(() => {
    if (isLoaded && fallbackView === null) {
      setFallbackView(buckets.review.length === 0 && buckets.progress.length > 0 ? "progress" : "review");
    }
  }, [isLoaded, fallbackView, buckets.review.length, buckets.progress.length]);

  const requestedView = searchParams.get("view");
  const hasExplicitView = TABS.some((tab) => tab.id === requestedView);
  const view = hasExplicitView ? requestedView : fallbackView || "review";
  const visible = buckets[view];
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1), pages);
  const pageItems = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  /**
   * Replaces one request with the server's copy. The list response carries the
   * family's permission; action responses do not, so it is kept.
   * @param {object} updated - Request returned by an action.
   * @returns {void}
   * @sideEffects Updates the loaded list.
   */
  function mergeRequest(updated) {
    requests.setData((current) =>
      (current || []).map((entry) => (entry._id === updated._id ? { ...entry, ...updated } : entry)),
    );
  }

  function clearCardError(requestId) {
    setCardErrors((current) => {
      if (!current[requestId]) {
        return current;
      }

      const next = { ...current };
      delete next[requestId];
      return next;
    });
  }

  /* ── Approval: the one delayed commit in the product ─────────────────────
     Nothing is sent for six seconds. Undo cancels it. It is sent at once when
     this page is left, when the tab is hidden and on pagehide. The request is
     shown as approved only when the server has confirmed. */
  function releaseApproval(requestId) {
    if (pendingRef.current?.id === requestId) {
      pendingRef.current = null;
      setPendingApproval(null);
    }

    setSendingApprovals((current) => {
      const next = { ...current };
      delete next[requestId];
      return next;
    });
  }

  const approval = useDeferredAction(
    (requestId, payload) => {
      // From here the approval is on its way and can no longer be undone, so
      // the Undo offer goes (it may still be showing when the tab was hidden).
      if (pendingRef.current?.id === requestId) {
        dismissUndoToastRef.current?.();
        dismissUndoToastRef.current = null;
      }

      setSendingApprovals((current) => ({ ...current, [requestId]: payload }));
      return groceryRequestService.reviewRequest(requestId, payload);
    },
    {
      delayMs: UNDO_WINDOW_MS,
      onCommit: (data, requestId) => {
        releaseApproval(requestId);
        mergeRequest(data.request);
        showToast(`Approval sent to ${getCaregiverFirstName(data.request)}`, "success");
      },
      onError: (error, requestId) => {
        const message = getErrorMessage(error, "The approval was not sent. Please try again.");

        releaseApproval(requestId);

        // Restore the card with the server's own words, and refresh in case the
        // request changed underneath (someone else decided, or it was cancelled).
        setCardErrors((current) => ({ ...current, [requestId]: message }));
        showToast(message, "error");
        requests.reload({ silent: true });
      },
    },
  );

  /**
   * Withdraws an approval that has not been sent yet.
   * @param {string} requestId - The request whose approval is waiting.
   * @returns {void}
   * @sideEffects Cancels the pending commit and restores the card.
   */
  function undoApproval(requestId) {
    if (pendingRef.current?.id !== requestId) {
      return;
    }

    dismissUndoToastRef.current?.();
    dismissUndoToastRef.current = null;

    if (approval.undo()) {
      pendingRef.current = null;
      setPendingApproval(null);
      showToast("Approval undone. Nothing was sent.", "info");
    }
  }

  /**
   * Starts the undo window for an approval.
   * @param {object} request - The submitted request.
   * @param {object} payload - Review contract: decision, note, fulfilment method and budget.
   * @returns {void}
   * @sideEffects Schedules the review call and shows the Undo toast.
   */
  function approveRequest(request, payload) {
    // A second approval sends the first at once; its Undo must go with it.
    dismissUndoToastRef.current?.();
    clearCardError(request._id);

    const pending = { id: request._id, payload };
    pendingRef.current = pending;
    setPendingApproval(pending);
    approval.run(request._id, payload);

    const who = payload.fulfillmentMethod === "family-remote-order" ? "you order" : "caregiver buys";
    dismissUndoToastRef.current = showToast(
      `Approved ${formatMoney(payload.approvedBudget)} · ${who}`,
      "success",
      {
        durationMs: UNDO_WINDOW_MS,
        action: { label: "Undo", onClick: () => undoApproval(request._id) },
      },
    );
  }

  /**
   * Declines the request open in the sheet.
   * @param {object} payload - Review contract with a reject decision and the reason.
   * @returns {Promise<void>}
   * @sideEffects Calls the review API, updates the list, closes the sheet and shows feedback.
   */
  async function submitDecline(payload) {
    if (!declineTarget) {
      return;
    }

    setWorking({ id: declineTarget._id, action: "decline" });
    setModalError("");

    try {
      const data = await groceryRequestService.reviewRequest(declineTarget._id, payload);
      mergeRequest(data.request);
      setDeclineTarget(null);
      showToast(`Declined. ${getCaregiverFirstName(data.request)} has been told why.`, "success");
    } catch (requestError) {
      setModalError(getErrorMessage(requestError));
    } finally {
      setWorking(null);
    }
  }

  /**
   * Records a family-arranged remote order, then uploads the receipt if one was chosen.
   * @param {object} payload - Order and payment record contract.
   * @param {File|null} receiptFile - Optional receipt chosen in the sheet.
   * @returns {Promise<void>}
   * @sideEffects Calls the family purchase API (and the receipt upload), updates the list and shows feedback.
   */
  async function recordRemoteOrder(payload, receiptFile) {
    if (!purchaseTarget) {
      return;
    }

    const requestId = purchaseTarget._id;
    setWorking({ id: requestId, action: "purchase" });
    setModalError("");

    try {
      const data = await groceryRequestService.recordPurchase("family", requestId, payload);
      mergeRequest(data.request);
      setPurchaseTarget(null);
      showToast(`Order recorded. ${getCaregiverFirstName(data.request)} has been told.`, "success");

      if (receiptFile) {
        await uploadReceipt(data.request, receiptFile);
      }
    } catch (requestError) {
      setModalError(getErrorMessage(requestError));
    } finally {
      setWorking(null);
    }
  }

  /**
   * Performs one permitted family status transition.
   * @param {object} request - Grocery request.
   * @param {string} status - Requested next status.
   * @param {string} doneMessage - Toast shown on success.
   * @returns {Promise<boolean>} Whether the transition was saved.
   * @sideEffects Calls the status API, updates the list and shows feedback.
   */
  async function changeStatus(request, status, doneMessage) {
    setWorking({ id: request._id, action: status });
    clearCardError(request._id);

    try {
      const data = await groceryRequestService.updateStatus("family", request._id, { status });
      mergeRequest(data.request);
      showToast(doneMessage, "success");
      return true;
    } catch (requestError) {
      const message = getErrorMessage(requestError);
      setCardErrors((current) => ({ ...current, [request._id]: message }));
      showToast(message, "error");
      return false;
    } finally {
      setWorking(null);
    }
  }

  /**
   * Sets the family's outside-app payment flag. Reversible, so the toast offers Undo.
   * @param {object} request - Grocery request.
   * @param {boolean} settled - New settlement state.
   * @param {boolean} [isUndo] - True when called from the Undo action.
   * @returns {Promise<void>}
   * @sideEffects Calls the settlement API, updates the list and shows feedback.
   */
  async function setSettlement(request, settled, isUndo = false) {
    setWorking({ id: request._id, action: "settle" });

    try {
      const data = await groceryRequestService.updateSettlement(request._id, settled);
      mergeRequest(data.request);
      showToast(
        settled ? "Payment marked as settled" : "Payment marked as not settled",
        "success",
        isUndo ? undefined : { action: { label: "Undo", onClick: () => setSettlement(request, !settled, true) } },
      );
    } catch (requestError) {
      showToast(getErrorMessage(requestError), "error");
    } finally {
      setWorking(null);
    }
  }

  /**
   * Uploads optional purchase evidence for one request.
   * @param {object} request - Grocery request.
   * @param {File} file - Chosen receipt.
   * @returns {Promise<void>}
   * @sideEffects Uploads the file, updates the list and shows feedback.
   */
  async function uploadReceipt(request, file) {
    const problem = checkReceiptFile(file);

    if (problem) {
      showToast(problem, "error");
      return;
    }

    setWorking({ id: request._id, action: "receipt" });

    try {
      const data = await groceryRequestService.uploadReceipt("family", request._id, file);
      mergeRequest(data.request);
      showToast(request.receipt ? "Receipt replaced" : "Receipt added", "success");
    } catch (requestError) {
      showToast(getErrorMessage(requestError, "The receipt did not upload. Please try again."), "error");
    } finally {
      setWorking(null);
    }
  }

  async function runConfirmation() {
    if (!confirmation) {
      return;
    }

    const { type, request } = confirmation;
    const caregiver = getCaregiverFirstName(request);

    if (type === "cancel") {
      await changeStatus(request, "cancelled", `Request cancelled. ${caregiver} has been told.`);
    } else {
      await changeStatus(request, "delivered", "Marked as delivered");
    }

    // On failure the server's message is shown on the request itself.
    setConfirmation(null);
  }

  function openPage(nextPage) {
    const next = new URLSearchParams(searchParams);
    next.set("view", view);

    if (nextPage > 1) {
      next.set("page", String(nextPage));
    } else {
      next.delete("page");
    }

    setSearchParams(next, { replace: true });
    listRef.current?.scrollIntoView({ block: "start" });
  }

  /**
   * The buttons the state machine allows this family member on this request.
   * Each is tied to the status condition in the table in GroceryRequestCard.jsx.
   * @param {object} request - Grocery request that is past the decision.
   * @returns {import("react").ReactNode} Buttons, or the view-only line.
   */
  function renderActions(request) {
    const canEdit = canFamilyAct(request);

    if (!canEdit) {
      return (
        <p className="field__hint">
          View only. An owner or editor of {getParentName(request)}'s profile acts on this request.
        </p>
      );
    }

    const busy = working?.id === request._id ? working.action : "";
    const isBusy = Boolean(busy);
    const hasTotal = request.actualTotal !== null && request.actualTotal !== undefined;
    const buttons = [];

    if (request.status === "approved" && request.fulfillmentMethod === "family-remote-order") {
      buttons.push(
        <Button
          key="order"
          disabled={isBusy}
          onClick={() => {
            setModalError("");
            setPurchaseTarget(request);
          }}
        >
          Record your order
        </Button>,
      );
    }

    if (request.status === "ordered") {
      buttons.push(
        <Button
          key="out"
          isLoading={busy === "out-for-delivery"}
          disabled={isBusy}
          onClick={() =>
            changeStatus(
              request,
              "out-for-delivery",
              `Marked out for delivery. ${getCaregiverFirstName(request)} has been told.`,
            )
          }
        >
          Mark out for delivery
        </Button>,
      );
    }

    if (["purchased", "out-for-delivery"].includes(request.status)) {
      buttons.push(
        <Button key="delivered" disabled={isBusy} onClick={() => setConfirmation({ type: "delivered", request })}>
          Confirm delivered
        </Button>,
      );
    }

    if (hasTotal) {
      buttons.push(
        <Button
          key="settle"
          variant="secondary"
          isLoading={busy === "settle"}
          disabled={isBusy}
          onClick={() => setSettlement(request, !request.paymentSettled)}
        >
          {request.paymentSettled ? "Mark payment not settled" : "Mark payment settled"}
        </Button>,
      );
    }

    if (RECEIPT_STATUSES.includes(request.status)) {
      buttons.push(
        <EssentialsReceiptButton
          key="receipt"
          hasReceipt={Boolean(request.receipt)}
          busy={busy === "receipt"}
          disabled={isBusy}
          onPick={(file) => uploadReceipt(request, file)}
        />,
      );
    }

    if (request.status === "approved") {
      buttons.push(
        <Button
          key="cancel"
          variant="danger-quiet"
          disabled={isBusy}
          onClick={() => setConfirmation({ type: "cancel", request })}
        >
          Cancel request
        </Button>,
      );
    }

    return buttons.length > 0 ? buttons : null;
  }

  const listStatus = requests.status === "ready" && visible.length === 0 ? "empty" : requests.status;
  const emptyCopy =
    requests.status === "empty"
      ? {
          title: "No essentials requests yet",
          body: "When a caregiver asks for groceries, medicine or supplies for your parent, the request appears here for you to approve.",
        }
      : {
          ...EMPTY_COPY[view],
          action:
            view === "review" && buckets.progress.length > 0 ? (
              <Link className="button button--secondary" to="?view=progress" replace>
                See what is in progress
              </Link>
            ) : undefined,
        };

  const confirmRequest = confirmation?.request;
  // Composed from the loaded counts only; a failed or unfinished load states nothing.
  const statement = isLoaded ? composeFamilyStatement(buckets) : "";

  return (
    <>
      <PageHeader title="Essentials" meta={statement || "Groceries, medicine and supplies the caregivers ask for."}>
        <nav className="tabs" aria-label="Essentials requests">
          {TABS.map((tab) => (
            <Link
              key={tab.id}
              className="tabs__tab"
              to={`?view=${tab.id}`}
              replace
              aria-current={isLoaded || hasExplicitView ? (view === tab.id ? "page" : undefined) : undefined}
            >
              {tab.short ? (
                <>
                  <span className="essentials-tab-long">{tab.label}</span>
                  <span className="essentials-tab-short">{tab.short}</span>
                </>
              ) : (
                tab.label
              )}
              {isLoaded && (
                <span
                  className={
                    tab.id === "review" && buckets.review.some(canFamilyAct) ? "count" : "tabular"
                  }
                >
                  {buckets[tab.id].length}
                </span>
              )}
            </Link>
          ))}
        </nav>
      </PageHeader>

      <div ref={listRef} className="essentials-anchor">
        <LoadState status={listStatus} error={requests.error} onRetry={requests.reload} empty={emptyCopy}>
          {() => (
            <>
              <h2 className="sr-only">{TABS.find((tab) => tab.id === view).label}</h2>
              <ul
                className={view === "review" ? "essentials-list" : "panel essentials-panel essentials-list"}
                data-kind={view === "review" ? "panels" : "rows"}
              >
                {pageItems.map((request) => {
                  const cardError = cardErrors[request._id];
                  const notice = cardError ? (
                    <div className="alert alert--error" role="alert">{cardError}</div>
                  ) : null;
                  const canEdit = canFamilyAct(request);

                  // Only a decision that is this person's to make gets the decision form.
                  if (request.status !== "submitted" || !canEdit) {
                    return (
                      <li className="essentials-list__item" key={request._id}>
                        <GroceryRequestCard
                          request={request}
                          role="family"
                          layout={request.status === "submitted" ? "panel" : "row"}
                          detail={request.status === "submitted" ? "full" : "summary"}
                          notice={notice}
                          actions={renderActions(request)}
                        />
                      </li>
                    );
                  }

                  const sendingPayload = sendingApprovals[request._id];
                  const waitingPayload = pendingApproval?.id === request._id ? pendingApproval.payload : null;

                  return (
                    <li className="essentials-list__item" key={request._id}>
                      <GroceryRequestCard request={request} role="family" layout="panel" detail="full">
                        <EssentialsDecision
                          request={request}
                          defaults={getApprovalDefaults(request, allRequests)}
                          pending={sendingPayload || waitingPayload}
                          sending={Boolean(sendingPayload)}
                          error={cardError}
                          disabled={working?.id === request._id}
                          onApprove={(payload) => approveRequest(request, payload)}
                          onUndo={() => undoApproval(request._id)}
                          onDecline={() => {
                            setModalError("");
                            setDeclineTarget(request);
                          }}
                        />
                      </GroceryRequestCard>
                    </li>
                  );
                })}
              </ul>
              <Pagination page={page} pages={pages} total={visible.length} label="requests" onPageChange={openPage} />
            </>
          )}
        </LoadState>
      </div>

      <GroceryReviewModal
        request={declineTarget}
        isSubmitting={Boolean(declineTarget) && working?.id === declineTarget._id}
        error={modalError}
        onClose={() => setDeclineTarget(null)}
        onSubmit={submitDecline}
      />
      <GroceryPurchaseModal
        request={purchaseTarget}
        role="family"
        isSubmitting={Boolean(purchaseTarget) && working?.id === purchaseTarget._id}
        error={modalError}
        onClose={() => setPurchaseTarget(null)}
        onSubmit={recordRemoteOrder}
      />
      <ConfirmDialog
        open={confirmation?.type === "cancel"}
        title="Cancel this approved request?"
        body={
          confirmRequest
            ? `${getCaregiverFirstName(confirmRequest)} will be told straight away and may already be out shopping. A cancelled request cannot be reopened; a new request would have to be sent.`
            : ""
        }
        confirmLabel="Cancel request"
        cancelLabel="Keep request"
        tone="danger"
        busy={working?.action === "cancelled"}
        onConfirm={runConfirmation}
        onCancel={() => setConfirmation(null)}
      />
      <ConfirmDialog
        open={confirmation?.type === "delivered"}
        title="Confirm the items were delivered?"
        body={
          confirmRequest
            ? `This closes the request for ${getParentName(confirmRequest)} and tells ${getCaregiverFirstName(confirmRequest)}. It cannot be changed afterwards.`
            : ""
        }
        confirmLabel="Confirm delivered"
        cancelLabel="Not yet"
        busy={working?.action === "delivered"}
        onConfirm={runConfirmation}
        onCancel={() => setConfirmation(null)}
      />
    </>
  );
}
