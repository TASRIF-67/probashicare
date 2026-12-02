import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { GroceryPurchaseModal } from "../../components/grocery/GroceryPurchaseModal.jsx";
import { EssentialsReceiptButton, GroceryRequestCard } from "../../components/grocery/GroceryRequestCard.jsx";
import { EssentialsRow } from "../../components/grocery/EssentialsRow.jsx";
import {
  RECEIPT_STATUSES,
  checkReceiptFile,
  composeCaregiverStatement,
  getParentName,
  splitCaregiverRequests,
} from "../../components/grocery/essentialsModel.js";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { getErrorMessage } from "../../lib/format.js";
import { groceryRequestService } from "../../services/groceryRequestService.js";

const PAGE_SIZE = 10;
const FETCH_LIMIT = 100;
const MAX_FETCH_PAGES = 5;

const TABS = [
  { id: "todo", label: "To do" },
  { id: "waiting", label: "Waiting on family" },
  { id: "history", label: "History" },
];

const EMPTY_COPY = {
  todo: {
    title: "Nothing to buy or deliver",
    body: "Requests the family has approved for you to buy appear here.",
  },
  waiting: {
    title: "Nothing is waiting on the family",
    body: "Requests you have sent stay here until the family decides or places the order.",
  },
  history: {
    title: "No finished requests yet",
    body: "Delivered, declined and cancelled requests are kept here.",
  },
};

/**
 * Loads every request this caregiver has raised (the API pages at 100).
 * @returns {Promise<object[]>} The caregiver's requests.
 * @sideEffects Calls the caregiver essentials list endpoint.
 */
async function loadCaregiverRequests() {
  const first = await groceryRequestService.listCaregiverRequests({ page: 1, limit: FETCH_LIMIT });
  const requests = [...first.requests];
  const pages = Math.min(first.pagination?.pages || 1, MAX_FETCH_PAGES);

  for (let page = 2; page <= pages; page += 1) {
    const next = await groceryRequestService.listCaregiverRequests({ page, limit: FETCH_LIMIT });
    requests.push(...next.requests);
  }

  return requests;
}

/**
 * The caregiver's essentials page: what to buy or deliver now, what is waiting
 * on the family, and history, one row per request. A request opens on its own
 * page (`/caregiver/groceries/:requestId`) with the items, progress, money,
 * notes and the buttons its status allows; both are this one component, so the
 * actions and dialogs are shared and nothing reloads in between.
 * @returns {import("react").ReactElement} Caregiver essentials page.
 * @sideEffects Loads assignments and requests and performs the caregiver's permitted updates.
 */
export function CaregiverGroceriesPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { requestId = "" } = useParams();
  const assignments = useAsync(() => groceryRequestService.listAssignments(), [], {
    isEmpty: (data) => !data?.assignments?.length,
  });
  const requests = useAsync(loadCaregiverRequests, [], { isEmpty: (list) => list.length === 0 });
  const [fallbackView, setFallbackView] = useState(null);
  const [working, setWorking] = useState(null);
  const [cardErrors, setCardErrors] = useState({});
  const [purchaseTarget, setPurchaseTarget] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [modalError, setModalError] = useState("");
  const listRef = useRef(null);

  const buckets = splitCaregiverRequests(requests.data || []);
  const isLoaded = requests.status === "ready" || requests.status === "empty";

  // With no tab in the address, open on the caregiver's own work, or on what is
  // waiting when there is none. Decided once, so the tab does not jump later.
  useEffect(() => {
    if (isLoaded && fallbackView === null) {
      setFallbackView(buckets.todo.length === 0 && buckets.waiting.length > 0 ? "waiting" : "todo");
    }
  }, [isLoaded, fallbackView, buckets.todo.length, buckets.waiting.length]);

  const requestedView = searchParams.get("view");
  const hasExplicitView = TABS.some((tab) => tab.id === requestedView);
  const view = hasExplicitView ? requestedView : fallbackView || "todo";
  const visible = buckets[view];
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1), pages);
  const pageItems = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const selected = requestId ? (requests.data || []).find((entry) => entry._id === requestId) || null : null;
  const selectedView = selected ? TABS.find((tab) => buckets[tab.id].includes(selected))?.id || "todo" : view;

  function mergeRequest(updated) {
    requests.setData((current) =>
      (current || []).map((entry) => (entry._id === updated._id ? { ...entry, ...updated } : entry)),
    );
  }

  function setCardError(requestId, message) {
    setCardErrors((current) => {
      const next = { ...current };

      if (message) {
        next[requestId] = message;
      } else {
        delete next[requestId];
      }

      return next;
    });
  }

  /**
   * Uploads an optional PDF or image receipt for one request.
   * @param {object} request - Grocery request.
   * @param {File} file - Chosen receipt.
   * @returns {Promise<boolean>} Whether the receipt was saved.
   * @sideEffects Uploads the file, updates the list and shows feedback.
   */
  async function uploadReceipt(request, file) {
    const problem = checkReceiptFile(file);

    if (problem) {
      showToast(problem, "error");
      return false;
    }

    setWorking({ id: request._id, action: "receipt" });

    try {
      const data = await groceryRequestService.uploadReceipt("caregiver", request._id, file);
      mergeRequest(data.request);
      showToast(request.receipt ? "Receipt replaced" : "Receipt added", "success");
      return true;
    } catch (requestError) {
      showToast(
        getErrorMessage(requestError, "The receipt did not upload. Add it again from the request."),
        "error",
      );
      return false;
    } finally {
      setWorking(null);
    }
  }

  /**
   * Records a local caregiver purchase, then uploads the receipt if one was chosen.
   * @param {object} payload - Purchase contract from the sheet.
   * @param {File|null} receiptFile - Optional receipt chosen in the sheet.
   * @returns {Promise<void>}
   * @sideEffects Calls the purchase API (and the receipt upload), updates the list and shows feedback.
   */
  async function recordPurchase(payload, receiptFile) {
    if (!purchaseTarget) {
      return;
    }

    const requestId = purchaseTarget._id;
    setWorking({ id: requestId, action: "purchase" });
    setModalError("");

    try {
      const data = await groceryRequestService.recordPurchase("caregiver", requestId, payload);
      mergeRequest(data.request);
      setPurchaseTarget(null);
      showToast("Purchase recorded. The family has been told.", "success");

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
   * Performs one allowed caregiver status transition.
   * @param {object} request - Grocery request.
   * @param {string} status - Requested next status.
   * @param {string} doneMessage - Toast shown on success.
   * @returns {Promise<void>}
   * @sideEffects Calls the status API, updates the list and shows feedback.
   */
  async function changeStatus(request, status, doneMessage) {
    setWorking({ id: request._id, action: status });
    setCardError(request._id, "");

    try {
      const data = await groceryRequestService.updateStatus("caregiver", request._id, { status });
      mergeRequest(data.request);
      showToast(doneMessage, "success");
    } catch (requestError) {
      const message = getErrorMessage(requestError);
      setCardError(request._id, message);
      showToast(message, "error");
    } finally {
      setWorking(null);
    }
  }

  async function runConfirmation() {
    if (!confirmation) {
      return;
    }

    const { type, request } = confirmation;

    if (type === "cancel") {
      await changeStatus(request, "cancelled", "Request cancelled. The family has been told.");
    } else {
      await changeStatus(request, "delivered", "Marked as delivered. The family has been told.");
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
   * The buttons the state machine allows the caregiver on this request. Each is
   * tied to the status condition in the table in GroceryRequestCard.jsx.
   * @param {object} request - Grocery request.
   * @returns {import("react").ReactNode} Buttons, or null.
   */
  function renderActions(request) {
    const busy = working?.id === request._id ? working.action : "";
    const isBusy = Boolean(busy);
    const buysLocally = request.fulfillmentMethod === "caregiver-purchase";
    const buttons = [];

    if (["approved", "purchasing"].includes(request.status) && buysLocally) {
      buttons.push(
        <Button
          key="purchase"
          disabled={isBusy}
          onClick={() => {
            setModalError("");
            setPurchaseTarget(request);
          }}
        >
          Record purchase
        </Button>,
      );
    }

    if (request.status === "approved" && buysLocally) {
      buttons.push(
        <Button
          key="start"
          variant="secondary"
          isLoading={busy === "purchasing"}
          disabled={isBusy}
          onClick={() => changeStatus(request, "purchasing", "The family can see you are buying the items.")}
        >
          Tell family I am shopping
        </Button>,
      );
    }

    if (["purchased", "out-for-delivery"].includes(request.status)) {
      buttons.push(
        <Button key="delivered" disabled={isBusy} onClick={() => setConfirmation({ type: "delivered", request })}>
          Mark delivered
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

    if (request.status === "submitted") {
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

  // "No assignment" is said only when the assignments request succeeded with
  // none; a failed or unfinished load never claims the caregiver is not eligible.
  const hasNoAssignment = assignments.status === "empty";
  const listStatus = requests.status === "ready" && visible.length === 0 ? "empty" : requests.status;
  const newRequestLink = (
    <Link className="button button--primary" to="/caregiver/groceries/new">
      New request
    </Link>
  );
  const emptyCopy =
    requests.status === "empty"
      ? {
          title: "No essentials requests yet",
          body: "Ask the family for groceries, medicine or supplies a care recipient needs. They approve a budget and decide who buys.",
          action: hasNoAssignment ? undefined : newRequestLink,
        }
      : EMPTY_COPY[view];
  const confirmRequest = confirmation?.request;
  // Composed from the loaded counts only; a failed or unfinished load states nothing.
  const statement = isLoaded ? composeCaregiverStatement(buckets) : "";

  const dialogs = (
    <>
      <GroceryPurchaseModal
        request={purchaseTarget}
        role="caregiver"
        isSubmitting={Boolean(purchaseTarget) && working?.id === purchaseTarget._id}
        error={modalError}
        onClose={() => setPurchaseTarget(null)}
        onSubmit={recordPurchase}
      />
      <ConfirmDialog
        open={confirmation?.type === "cancel"}
        title="Cancel this request?"
        body={
          confirmRequest
            ? `The family will be told that the request for ${getParentName(confirmRequest)} is cancelled. It cannot be reopened; you would send a new one.`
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
        title="Mark these items as delivered?"
        body={
          confirmRequest
            ? `This tells the family the items for ${getParentName(confirmRequest)} are at home and closes the request. It cannot be changed afterwards.`
            : ""
        }
        confirmLabel="Mark delivered"
        cancelLabel="Not yet"
        busy={working?.action === "delivered"}
        onConfirm={runConfirmation}
        onCancel={() => setConfirmation(null)}
      />
    </>
  );

  if (requestId) {
    const isSettled = requests.status === "ready" || requests.status === "empty";
    const detailStatus = isSettled ? (selected ? "ready" : "empty") : requests.status;

    return (
      <>
        <PageHeader
          title="Essentials request"
          back={{ to: `/caregiver/groceries?view=${selectedView}`, label: "Essentials" }}
        />
        <LoadState
          status={detailStatus}
          error={requests.error}
          onRetry={requests.reload}
          empty={{
            title: "This request was not found",
            body: "It may have been cancelled and removed, or it belongs to another caregiver.",
            action: <Link className="button button--secondary" to="/caregiver/groceries">See all requests</Link>,
          }}
        >
          {() => (
            <GroceryRequestCard
              request={selected}
              role="caregiver"
              layout="panel"
              detail="full"
              notice={
                cardErrors[selected._id] ? (
                  <div className="alert alert--error" role="alert">{cardErrors[selected._id]}</div>
                ) : null
              }
              actions={renderActions(selected)}
            />
          )}
        </LoadState>
        {dialogs}
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Essentials"
        meta={statement || "Groceries, medicine and supplies you ask the families for."}
        actions={hasNoAssignment ? undefined : newRequestLink}
      >
        {hasNoAssignment && (
          <div className="alert alert--info">
            <div>
              You can ask for essentials once you have a care visit booked or completed.{" "}
              <Link to="/caregiver/bookings">See your bookings</Link>
            </div>
          </div>
        )}
        <nav className="tabs" aria-label="Essentials requests">
          {TABS.map((tab) => (
            <Link
              key={tab.id}
              className="tabs__tab"
              to={`?view=${tab.id}`}
              replace
              aria-current={isLoaded || hasExplicitView ? (view === tab.id ? "page" : undefined) : undefined}
            >
              {tab.label}
              {isLoaded && (
                <span
                  className={
                    tab.id === "todo" && buckets[tab.id].length > 0 ? "count" : "tabular"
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
              <ul className="panel essentials-panel essentials-rows">
                {pageItems.map((request) => (
                  <EssentialsRow
                    key={request._id}
                    request={request}
                    role="caregiver"
                    to={`/caregiver/groceries/${request._id}`}
                  />
                ))}
              </ul>
              <Pagination page={page} pages={pages} total={visible.length} label="requests" onPageChange={openPage} />
            </>
          )}
        </LoadState>
      </div>

      {dialogs}
    </>
  );
}
