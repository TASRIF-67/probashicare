import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AdminCell,
  AdminTableSkeleton,
  AdminTimestamp,
  AdminToolbar,
} from "../../components/admin/AdminParts.jsx";
import { Button } from "../../components/Button.jsx";
import { StarIcon } from "../../components/Icons.jsx";
import { Modal } from "../../components/Modal.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { Textarea } from "../../components/Textarea.jsx";
import { CareNote } from "../../components/ui/CareNote.jsx";
import { ChoiceChips } from "../../components/ui/ChoiceChips.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { formatCount, getErrorMessage, humanize, plural } from "../../lib/format.js";
import { adminService } from "../../services/adminService.js";

const RECORDS_PER_PAGE = 20;
const MIN_RESOLUTION_LENGTH = 10;

const VIEWS = [
  { id: "reviews", label: "Reviews" },
  { id: "complaints", label: "Complaints" },
];

const REVIEW_STATUS_OPTIONS = [
  { value: "all", label: "All", summaryKey: "all" },
  { value: "published", label: "Published", summaryKey: "published" },
  { value: "hidden", label: "Hidden", summaryKey: "hidden" },
];

const COMPLAINT_STATUS_OPTIONS = [
  { value: "open", label: "Open", summaryKey: "open" },
  { value: "under-review", label: "Under review", summaryKey: "underReview" },
  { value: "resolved", label: "Resolved", summaryKey: "resolved" },
  { value: "all", label: "All", summaryKey: "all" },
];

const COMPLAINT_STATUS_CHOICES = [
  { value: "open", label: "Open" },
  { value: "under-review", label: "Under review" },
  { value: "resolved", label: "Resolved" },
];

// Starting points for the response. The text is shown to the family, so it stays editable.
const RESPONSE_TEMPLATES = [
  {
    label: "Looking into it",
    value: "Thank you for telling us. We are looking into this and will update you here.",
  },
  {
    label: "Spoke with the caregiver",
    value: "We have spoken with the caregiver about this and reminded them of what is expected on every visit.",
  },
  {
    label: "Nothing further found",
    value: "We reviewed the visit records and found nothing further to act on. Please tell us if it happens again.",
  },
];

/**
 * Shortens long free text for a table cell; the full text is in the sheet.
 * @param {string} text - Stored text.
 * @param {number} [limit=160] - Maximum characters shown.
 * @returns {string} Text, cut at a word boundary with an ellipsis when long.
 * @sideEffects None.
 */
function excerpt(text, limit = 160) {
  const value = String(text || "").trim();

  if (value.length <= limit) {
    return value;
  }

  return value.slice(0, value.lastIndexOf(" ", limit) > 80 ? value.lastIndexOf(" ", limit) : limit).trimEnd() + "…";
}

/**
 * Provides caregiver review moderation and private complaint handling.
 * @returns {import("react").ReactElement} Tabbed, paginated administrator feedback workspace.
 * @sideEffects Loads feedback and may update review visibility or complaint status.
 */
export function AdminFeedbackPage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [responseDrafts, setResponseDrafts] = useState({});
  const [complaintStatuses, setComplaintStatuses] = useState({});
  const [busyId, setBusyId] = useState("");
  const [openComplaintId, setOpenComplaintId] = useState("");
  const [sheetError, setSheetError] = useState("");

  const view = searchParams.get("view") === "complaints" ? "complaints" : "reviews";
  const statusOptions = view === "reviews" ? REVIEW_STATUS_OPTIONS : COMPLAINT_STATUS_OPTIONS;
  const requestedStatus = searchParams.get("status");
  // The complaints tab is a work queue, so it opens on what is still open.
  const defaultStatus = view === "reviews" ? "all" : "open";
  const status = statusOptions.some((option) => option.value === requestedStatus) ? requestedStatus : defaultStatus;

  /**
   * Loads the active review or complaint page using current filters. A change of
   * tab, filter or page drops the old records at once, so one kind of record is
   * never drawn with the other's layout.
   */
  const feedback = useAsync(
    async () => {
      const filters = { status, page, limit: RECORDS_PER_PAGE };
      const result =
        view === "reviews"
          ? await adminService.listCaregiverReviews(filters)
          : await adminService.listCaregiverComplaints(filters);

      return {
        view,
        records: (view === "reviews" ? result.reviews : result.complaints) || [],
        summary: result.summary || {},
        pagination: result.pagination,
      };
    },
    [view, status, page],
    { isEmpty: (data) => !data?.records?.length },
  );

  // The other tab's count, so both tabs can show how much is in them.
  const otherTab = useAsync(
    async () => {
      const filters = { status: "all", page: 1, limit: 1 };
      const result =
        view === "reviews"
          ? await adminService.listCaregiverComplaints(filters)
          : await adminService.listCaregiverReviews(filters);

      return result.summary || {};
    },
    [view],
    { isEmpty: () => false },
  );

  function setParams(nextView, nextStatus) {
    const next = new URLSearchParams();

    if (nextView !== "reviews") next.set("view", nextView);
    if (nextStatus && nextStatus !== (nextView === "reviews" ? "all" : "open")) next.set("status", nextStatus);

    setSearchParams(next, { replace: true });
    setPage(1);
  }

  /**
   * Applies one status filter and returns to the first result page.
   * @param {string} nextStatus - Chosen status.
   * @returns {void}
   * @sideEffects Updates the URL and pagination state.
   */
  function changeStatus(nextStatus) {
    if (!nextStatus) return;
    setParams(view, nextStatus);
  }

  /**
   * Shows or hides one caregiver review from non-admin views. The change can be
   * undone from the toast: the API reverses it.
   * @param {object} review - Review selected for moderation.
   * @param {{isUndo?: boolean}} [options] - Set when this call reverses the previous one.
   * @returns {Promise<void>}
   * @sideEffects Calls the moderation API, displays a toast, and reloads records.
   */
  async function moderateReview(review, { isUndo = false } = {}) {
    const nextStatus = review.moderationStatus === "published" ? "hidden" : "published";
    setBusyId(review.id);

    try {
      await adminService.moderateCaregiverReview(review.id, nextStatus);
      const caregiverName = review.caregiver?.name || "the caregiver";
      const message = isUndo
        ? nextStatus === "published"
          ? "Review published again."
          : "Review hidden again."
        : nextStatus === "hidden"
          ? `Review of ${caregiverName} hidden from families and the caregiver.`
          : `Review of ${caregiverName} published.`;

      showToast(
        message,
        "success",
        isUndo
          ? undefined
          : {
              action: {
                label: "Undo",
                onClick: () => moderateReview({ ...review, moderationStatus: nextStatus }, { isUndo: true }),
              },
            },
      );
      feedback.reload({ silent: true });
    } catch (requestError) {
      showToast(getErrorMessage(requestError), "error");
    } finally {
      setBusyId("");
    }
  }

  /**
   * Updates the drafted administrator response for one complaint.
   * @param {string} complaintId - Complaint being edited.
   * @param {string} value - Current response text.
   * @returns {void}
   * @sideEffects Updates local response draft state.
   */
  function changeResponse(complaintId, value) {
    setSheetError("");
    setResponseDrafts((current) => ({ ...current, [complaintId]: value }));
  }

  /**
   * Updates the selected workflow status for one complaint.
   * @param {string} complaintId - Complaint being edited.
   * @param {string} value - New selected workflow status.
   * @returns {void}
   * @sideEffects Updates local complaint status state.
   */
  function changeComplaintStatus(complaintId, value) {
    if (!value) return;
    setSheetError("");
    setComplaintStatuses((current) => ({ ...current, [complaintId]: value }));
  }

  /**
   * Saves one complaint investigation update.
   * @param {object} complaint - Complaint selected for update.
   * @returns {Promise<void>}
   * @sideEffects Calls the API, notifies the family, displays a toast, and reloads.
   */
  async function updateComplaint(complaint) {
    const nextStatus = complaintStatuses[complaint.id] || complaint.status;
    const adminResponse = responseDrafts[complaint.id] ?? complaint.adminResponse ?? "";
    setBusyId(complaint.id);
    setSheetError("");

    try {
      await adminService.updateCaregiverComplaint(complaint.id, {
        status: nextStatus,
        adminResponse,
      });
      // Only this complaint's draft is cleared; nothing typed elsewhere is touched.
      setResponseDrafts(({ [complaint.id]: _saved, ...rest }) => rest);
      setComplaintStatuses(({ [complaint.id]: _saved, ...rest }) => rest);
      setOpenComplaintId("");
      showToast(
        nextStatus === complaint.status
          ? "Response saved."
          : `Complaint marked ${humanize(nextStatus).toLowerCase()}. The family has been told.`,
        "success",
      );
      feedback.reload({ silent: true });
    } catch (requestError) {
      setSheetError(getErrorMessage(requestError));
    } finally {
      setBusyId("");
    }
  }

  const summary = feedback.data?.summary;
  const pagination = feedback.data?.pagination;
  const records = feedback.data?.view === view ? feedback.data.records : [];
  const tabCounts = {
    [view]: summary?.all,
    [view === "reviews" ? "complaints" : "reviews"]: otherTab.status === "ready" ? otherTab.data.all : undefined,
  };

  const openComplaint = view === "complaints" ? records.find((complaint) => complaint.id === openComplaintId) : null;
  const draftStatus = openComplaint ? complaintStatuses[openComplaint.id] || openComplaint.status : "";
  const draftResponse = openComplaint ? responseDrafts[openComplaint.id] ?? openComplaint.adminResponse ?? "" : "";
  const isSheetDirty = Boolean(
    openComplaint
      && (draftStatus !== openComplaint.status || draftResponse.trim() !== (openComplaint.adminResponse || "").trim()),
  );
  const missing =
    draftStatus === "resolved" && draftResponse.trim().length < MIN_RESOLUTION_LENGTH
      ? `Write a response of at least ${MIN_RESOLUTION_LENGTH} characters before resolving.`
      : !isSheetDirty
        ? "Change the status or the response to save."
        : "";

  function closeSheet() {
    if (busyId) return;
    if (openComplaint) {
      // A closed sheet discards its unsaved edits (the dirty guard has already asked).
      setResponseDrafts(({ [openComplaint.id]: _discarded, ...rest }) => rest);
      setComplaintStatuses(({ [openComplaint.id]: _discarded, ...rest }) => rest);
    }
    setOpenComplaintId("");
    setSheetError("");
  }

  const emptyCopy =
    view === "reviews"
      ? status === "all"
        ? { title: "No reviews yet", body: "A review appears here when a family rates a completed booking." }
        : {
            title: status === "hidden" ? "No hidden reviews" : "No published reviews",
            body: "Choose another filter to see the rest.",
          }
      : status === "open"
        ? { title: "No open complaints", body: "A private complaint from a family appears here until someone answers it." }
        : status === "all"
          ? { title: "No complaints yet", body: "Private complaints from families appear here." }
          : { title: `No complaints are ${humanize(status).toLowerCase()}`, body: "Choose another filter to see the rest." };

  return (
    <>
      <PageHeader
        title="Ratings & complaints"
        meta="Reviews are anonymous to caregivers. Complaints are private between the family and administrators."
      >
        <nav className="tabs" aria-label="Reviews and complaints">
          {VIEWS.map((tab) => (
            <Link
              key={tab.id}
              className="tabs__tab"
              to={tab.id === "reviews" ? "?" : "?view=complaints"}
              replace
              aria-current={view === tab.id ? "page" : undefined}
              onClick={() => setPage(1)}
            >
              {tab.label}
              {tabCounts[tab.id] !== undefined && (
                <span className="tabular">{formatCount(tabCounts[tab.id])}</span>
              )}
            </Link>
          ))}
        </nav>
      </PageHeader>

      <AdminToolbar
        label={view === "reviews" ? "Filter reviews" : "Filter complaints"}
        count={pagination ? plural(pagination.total, view === "reviews" ? "review" : "complaint") : null}
      >
        <ChoiceChips
          className="admin-toolbar__chips"
          legend={view === "reviews" ? "Show reviews" : "Show complaints"}
          hideLegend
          name="feedback-status"
          value={status}
          onChange={changeStatus}
          options={statusOptions.map((option) => ({
            value: option.value,
            label:
              summary && summary[option.summaryKey] !== undefined
                ? `${option.label} ${formatCount(summary[option.summaryKey])}`
                : option.label,
          }))}
        />
      </AdminToolbar>

      <LoadState
        status={feedback.status}
        error={feedback.error}
        onRetry={feedback.reload}
        errorTitle={view === "reviews" ? "The reviews did not load" : "The complaints did not load"}
        loadingLabel={view === "reviews" ? "Loading reviews" : "Loading complaints"}
        skeleton={<AdminTableSkeleton />}
        empty={emptyCopy}
      >
        {() => (
          <div className="admin-list">
            <div className="table-wrap">
              {view === "reviews" ? (
                <table className="table table--compact table--stack">
                  <thead>
                    <tr>
                      <th scope="col">Caregiver</th>
                      <th scope="col">Rating</th>
                      <th scope="col">Review</th>
                      <th scope="col">From</th>
                      <th scope="col">Posted</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="admin-th-action">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((review) => (
                      <tr key={review.id}>
                        <th scope="row" className="admin-td-nowrap">
                          <AdminCell
                            title={review.caregiver?.name || "Caregiver"}
                            sub={review.bookingService ? humanize(review.bookingService) : undefined}
                          />
                        </th>
                        <td data-label="Rating">
                          <span className="admin-rating">
                            <StarIcon className="admin-rating__star" size={16} aria-hidden="true" />
                            {review.rating} of 5
                          </span>
                        </td>
                        <td data-label="Review" className="admin-td-text">
                          {review.feedback || <span className="admin-muted">Rating only, no written review</span>}
                        </td>
                        <td data-label="From">
                          <span className="admin-cell">
                            <span>{review.family?.name || "Family account"}</span>
                            {review.family?.email && <span className="admin-cell__sub">{review.family.email}</span>}
                            {review.elderlyProfile?.name && (
                              <span className="admin-cell__sub">Parent: {review.elderlyProfile.name}</span>
                            )}
                          </span>
                        </td>
                        <td data-label="Posted">
                          <AdminTimestamp value={review.createdAt} />
                        </td>
                        <td data-label="Status">
                          <StatusTag status={review.moderationStatus} domain="review" />
                        </td>
                        <td className="admin-td-action">
                          <Button
                            variant="ghost"
                            isLoading={busyId === review.id}
                            disabled={Boolean(busyId)}
                            aria-label={
                              (review.moderationStatus === "published" ? "Hide" : "Publish")
                              + ` the review of ${review.caregiver?.name || "this caregiver"}`
                            }
                            onClick={() => moderateReview(review)}
                          >
                            {review.moderationStatus === "published" ? "Hide" : "Publish"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <table className="table table--compact table--stack">
                  <thead>
                    <tr>
                      <th scope="col">Caregiver</th>
                      <th scope="col">Complaint</th>
                      <th scope="col">From</th>
                      <th scope="col">Received</th>
                      <th scope="col">Status</th>
                      <th scope="col" className="admin-th-action">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((complaint) => (
                      <tr key={complaint.id}>
                        <th scope="row" className="admin-td-nowrap">
                          <AdminCell
                            title={complaint.caregiver?.name || "Caregiver"}
                            sub={`About ${humanize(complaint.category).toLowerCase()}`}
                          />
                        </th>
                        <td data-label="Complaint" className="admin-td-text">
                          {excerpt(complaint.description)}
                        </td>
                        <td data-label="From">
                          <span className="admin-cell">
                            <span>{complaint.family?.name || "Family account"}</span>
                            {complaint.family?.email && <span className="admin-cell__sub">{complaint.family.email}</span>}
                            {complaint.elderlyProfile?.name && (
                              <span className="admin-cell__sub">Parent: {complaint.elderlyProfile.name}</span>
                            )}
                          </span>
                        </td>
                        <td data-label="Received">
                          <AdminTimestamp value={complaint.createdAt} />
                        </td>
                        <td data-label="Status">
                          <StatusTag status={complaint.status} domain="complaint" />
                        </td>
                        <td className="admin-td-action">
                          <Button
                            variant="secondary"
                            aria-label={`${complaint.status === "resolved" ? "View" : "Respond to"} the complaint about ${complaint.caregiver?.name || "this caregiver"}`}
                            onClick={() => {
                              setSheetError("");
                              setOpenComplaintId(complaint.id);
                            }}
                          >
                            {complaint.status === "resolved" ? "View" : "Respond"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <Pagination
              page={pagination.page}
              pages={pagination.pages}
              total={pagination.total}
              label={view}
              disabled={Boolean(busyId)}
              onPageChange={setPage}
            />
          </div>
        )}
      </LoadState>

      <Modal
        isOpen={Boolean(openComplaint)}
        variant="sheet"
        className="admin-complaint__sheet"
        title={openComplaint ? `Complaint about ${openComplaint.caregiver?.name || "a caregiver"}` : "Complaint"}
        dirty={isSheetDirty}
        onClose={closeSheet}
        footer={
          openComplaint && (
            <>
              {missing && <span className="field__hint admin-complaint__missing">{missing}</span>}
              <Button variant="secondary" disabled={Boolean(busyId)} onClick={closeSheet}>
                {isSheetDirty ? "Discard changes" : "Close"}
              </Button>
              <Button
                isLoading={busyId === openComplaint.id}
                disabled={Boolean(missing)}
                onClick={() => updateComplaint(openComplaint)}
              >
                {draftStatus !== openComplaint.status ? "Save and tell the family" : "Save response"}
              </Button>
            </>
          )
        }
      >
        {openComplaint && (
          <div className="admin-complaint">
            <dl className="admin-dl">
              <dt>From</dt>
              <dd>
                {openComplaint.family?.name || "Family account"}
                {openComplaint.family?.email && <span className="admin-muted"> · {openComplaint.family.email}</span>}
              </dd>
              <dt>Parent</dt>
              <dd>{openComplaint.elderlyProfile?.name || <span className="admin-muted">Not recorded</span>}</dd>
              <dt>About</dt>
              <dd>
                {humanize(openComplaint.category)}
                {openComplaint.bookingService && (
                  <span className="admin-muted"> · {humanize(openComplaint.bookingService)} booking</span>
                )}
              </dd>
              <dt>Received</dt>
              <dd>
                <AdminTimestamp value={openComplaint.createdAt} />
              </dd>
              {openComplaint.resolvedAt && (
                <>
                  <dt>Resolved</dt>
                  <dd>
                    <AdminTimestamp value={openComplaint.resolvedAt} />
                  </dd>
                </>
              )}
            </dl>

            <CareNote text={openComplaint.description} author={openComplaint.family?.name || "Family account"} />

            <ChoiceChips
              legend="Status"
              name="complaint-status"
              variant="segmented"
              value={draftStatus}
              disabled={Boolean(busyId)}
              hint="The family is notified when the status changes."
              onChange={(value) => changeComplaintStatus(openComplaint.id, value)}
              options={COMPLAINT_STATUS_CHOICES}
            />

            <div className="stack">
              <ChoiceChips
                legend="Start the response from"
                name="complaint-template"
                value={draftResponse}
                disabled={Boolean(busyId)}
                onChange={(value) => changeResponse(openComplaint.id, value)}
                options={RESPONSE_TEMPLATES}
              />
              <Textarea
                label="Response to the family"
                hint="The family reads this exactly as written. Do not put internal notes here."
                rows={4}
                maxLength={2000}
                value={draftResponse}
                disabled={Boolean(busyId)}
                onChange={(event) => changeResponse(openComplaint.id, event.target.value)}
              />
            </div>

            {sheetError && (
              <div className="alert alert--error" role="alert">
                {sheetError}
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
