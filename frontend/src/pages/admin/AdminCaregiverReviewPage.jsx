import { Fragment, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { APPLICATION_STATUS_LABELS, AdminTimestamp } from "../../components/admin/AdminParts.jsx";
import { Button } from "../../components/Button.jsx";
import { FileCheckIcon } from "../../components/Icons.jsx";
import { ChoiceChips } from "../../components/ui/ChoiceChips.jsx";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog.jsx";
import { LoadState, SkeletonText } from "../../components/ui/LoadState.jsx";
import { Money } from "../../components/ui/Money.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { formatSlot } from "../../lib/careTime.js";
import { formatMoney, getErrorMessage, humanize, plural } from "../../lib/format.js";
import { adminService } from "../../services/adminService.js";
import { normalizeApiError } from "../../services/api.js";

// Signed document links last ten minutes; refresh the application when the tab is used again after this long.
const DOCUMENT_LINK_MAX_AGE_MS = 8 * 60 * 1000;

// The chip is short for the administrator; its value is the full sentence the caregiver reads.
const RETURN_REASONS = [
  {
    label: "Document missing or unreadable",
    value: "The verification document is missing or cannot be read. Please upload a clear photo or scan.",
  },
  {
    label: "Name does not match",
    value: "The name on the document does not match the name on your account. Please correct one of them.",
  },
  {
    label: "More detail on experience",
    value: "Please add more detail about your care experience and skills.",
  },
  {
    label: "Rates or availability incomplete",
    value: "Your rates or weekly availability are incomplete. Please fill them in.",
  },
];

const NOT_REVIEWABLE_COPY = {
  approved: "This caregiver is approved and can take bookings.",
  rejected: "This application was returned for changes. It comes back to the queue when the caregiver resubmits.",
  draft: "The caregiver has not submitted this application yet, so there is nothing to decide.",
  suspended: "This caregiver is suspended.",
};

/**
 * Shows a value, or a quiet "Not provided" when the caregiver left it empty.
 * @param {{children: import("react").ReactNode, isEmpty: boolean}} props - Value and emptiness flag.
 * @returns {import("react").ReactNode} The value or the placeholder.
 * @sideEffects None.
 */
function Provided({ children, isEmpty }) {
  return isEmpty ? <span className="admin-muted">Not provided</span> : children;
}

/**
 * Renders a complete administrator review for one caregiver application.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Application evidence and review controls.
 * @sideEffects Loads the application and may approve it or return it for changes.
 */
export function AdminCaregiverReviewPage() {
  const { profileId } = useParams();
  const [isBusy, setIsBusy] = useState(false);
  const [reviewAction, setReviewAction] = useState(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [error, setError] = useState("");
  const loadedAtRef = useRef(0);
  const { showToast } = useToast();
  const navigate = useNavigate();

  const request = useAsync(
    async () => {
      const { application: result } = await adminService.getCaregiverApplication(profileId);
      loadedAtRef.current = Date.now();
      return result;
    },
    [profileId],
  );
  const application = request.data;
  const reloadApplication = request.reload;

  // The signed document link expires: fetch a fresh one when the admin returns to an old tab.
  useEffect(() => {
    function refreshStaleLink() {
      if (document.visibilityState !== "visible" || !loadedAtRef.current) return;
      if (Date.now() - loadedAtRef.current > DOCUMENT_LINK_MAX_AGE_MS) reloadApplication({ silent: true });
    }

    document.addEventListener("visibilitychange", refreshStaleLink);
    window.addEventListener("focus", refreshStaleLink);

    return () => {
      document.removeEventListener("visibilitychange", refreshStaleLink);
      window.removeEventListener("focus", refreshStaleLink);
    };
  }, [reloadApplication]);

  function closeDialog() {
    if (isBusy) return;
    setReviewAction(null);
    setError("");
    setReasonError("");
  }

  /**
   * Approves the loaded submitted application after confirmation.
   * @param {void} _unused - Uses the current route profile ID.
   * @returns {Promise<void>}
   * @sideEffects Writes approval state, displays feedback, and returns to the queue.
   */
  async function handleApprove() {
    setIsBusy(true);
    setError("");
    try {
      const result = await adminService.approveCaregiverApplication(profileId);
      showToast(result?.message || "Caregiver application approved.", "success");
      navigate("/admin/caregivers", { replace: true });
    } catch (requestError) {
      // The dialog stays open so the reason is read where the action was taken.
      setError(getErrorMessage(requestError, normalizeApiError(requestError).message));
    } finally {
      setIsBusy(false);
    }
  }

  /**
   * Returns the loaded submitted application with a reason the caregiver can act on.
   * @param {import("react").SyntheticEvent} [event] - Confirm click or form submission.
   * @returns {Promise<void>}
   * @sideEffects Writes rejection state, displays feedback, and returns to the queue.
   */
  async function handleReject(event) {
    event?.preventDefault?.();
    if (!rejectionReason.trim()) {
      setReasonError("Choose or write a reason the caregiver can act on.");
      return;
    }
    setIsBusy(true);
    setReasonError("");
    try {
      await adminService.rejectCaregiverApplication(profileId, rejectionReason);
      showToast("Application returned for changes.", "success");
      navigate("/admin/caregivers", { replace: true });
    } catch (requestError) {
      const normalized = normalizeApiError(requestError);
      setReasonError(normalized.details?.reason || normalized.message);
    } finally {
      setIsBusy(false);
    }
  }

  const back = { to: "/admin/caregivers", label: "Caregiver applications" };

  if (request.status !== "ready") {
    return (
      <>
        <PageHeader title="Caregiver application" back={back} />
        <LoadState
          status={request.status}
          error={request.error}
          onRetry={request.reload}
          errorTitle="This application did not load"
          loadingLabel="Loading the application"
          skeleton={<SkeletonText lines={6} />}
          empty={{ title: "This application could not be found", body: "It may have been removed. Go back to the queue." }}
        />
      </>
    );
  }

  const name = application.user?.name || "Caregiver account";
  const status = application.applicationStatus;
  const isReviewable = status === "submitted";
  const reviewDocument = application.verificationDocument;
  const availability = application.availability || [];
  const serviceTypes = application.supportedServiceTypes || [];

  return (
    <>
      <PageHeader
        title={name}
        back={back}
        meta={
          <>
            <StatusTag status={status} domain="application" label={APPLICATION_STATUS_LABELS[status]} />{" "}
            {application.submittedAt ? (
              <>
                Submitted <AdminTimestamp value={application.submittedAt} />
              </>
            ) : (
              "Not submitted yet"
            )}
            {application.reviewedAt && status !== "submitted" && (
              <>
                {" · "}Reviewed <AdminTimestamp value={application.reviewedAt} />
              </>
            )}
            {status === "approved" && application.joiningFee?.status === "unpaid" && (
              <>{" · "}Joining fee of {formatMoney(application.joiningFee.amount)} not paid yet, so families cannot book them</>
            )}
            {status === "approved" && application.joiningFee?.status === "paid" && (
              <>
                {" · "}Joining fee paid <AdminTimestamp value={application.joiningFee.paidAt} />
              </>
            )}
          </>
        }
      />

      <div className="admin-review">
        <div className="stack">
          {application.rejectionReason && (
            <section className="alert alert--warning" aria-labelledby="admin-review-previous">
              <div>
                <h2 className="alert__title" id="admin-review-previous">
                  Returned earlier for this reason
                </h2>
                <p className="admin-previous__text">{application.rejectionReason}</p>
              </div>
            </section>
          )}

          <div className="admin-evidence">
            <section className="panel" aria-labelledby="admin-review-contact">
              <h2 className="block__title" id="admin-review-contact">
                Account and contact
              </h2>
              <dl className="admin-dl">
                <dt>Email</dt>
                <dd>
                  {application.user?.email || <span className="admin-muted">Not provided</span>}
                  {application.user?.isVerified !== undefined && (
                    <>
                      {" "}
                      <StatusTag status={application.user.isVerified ? "verified" : "unverified"} domain="account" />
                    </>
                  )}
                </dd>
                <dt>Phone</dt>
                <dd>
                  <Provided isEmpty={!application.phone}>
                    <a href={`tel:${String(application.phone).replace(/[^\d+]/g, "")}`}>{application.phone}</a>
                  </Provided>
                </dd>
                <dt>Service area</dt>
                <dd>
                  <Provided isEmpty={!application.serviceArea}>{application.serviceArea}</Provided>
                </dd>
              </dl>
            </section>

            <section className="panel" aria-labelledby="admin-review-background">
              <h2 className="block__title" id="admin-review-background">
                Professional background
              </h2>
              <p className="admin-prose">
                <Provided isEmpty={!application.bio}>{application.bio}</Provided>
              </p>
              <dl className="admin-dl">
                <dt>Experience</dt>
                <dd>
                  <Provided isEmpty={application.yearsOfExperience === null || application.yearsOfExperience === undefined}>
                    {plural(application.yearsOfExperience, "year")}
                  </Provided>
                </dd>
                <dt>Skills</dt>
                <dd>
                  <Provided isEmpty={!application.skills?.length}>{application.skills?.join(", ")}</Provided>
                </dd>
                <dt>Languages</dt>
                <dd>
                  <Provided isEmpty={!application.languages?.length}>{application.languages?.join(", ")}</Provided>
                </dd>
                {serviceTypes.length > 0 && (
                  <>
                    <dt>Services offered</dt>
                    <dd>{serviceTypes.map((type) => humanize(type)).join(", ")}</dd>
                  </>
                )}
              </dl>
            </section>

            <section className="panel" aria-labelledby="admin-review-rates">
              <h2 className="block__title" id="admin-review-rates">
                Rates
              </h2>
              <dl className="admin-dl">
                <dt>Hourly rate</dt>
                <dd>
                  <Provided isEmpty={application.hourlyRate === null || application.hourlyRate === undefined}>
                    <Money amount={application.hourlyRate} />
                  </Provided>
                </dd>
                <dt>Monthly rate</dt>
                <dd>
                  <Provided isEmpty={application.monthlyRate === null || application.monthlyRate === undefined}>
                    <Money amount={application.monthlyRate} />
                  </Provided>
                </dd>
              </dl>
            </section>

            <section className="panel" aria-labelledby="admin-review-availability">
              <h2 className="block__title" id="admin-review-availability">
                Weekly availability
              </h2>
              {availability.length === 0 ? (
                <p className="admin-prose admin-muted">Not provided</p>
              ) : (
                <dl className="admin-dl">
                  {availability.map((entry, index) => (
                    <Fragment key={entry._id || index}>
                      <dt>{humanize(entry.day)}</dt>
                      <dd className="tabular">{formatSlot(`${entry.startTime}-${entry.endTime}`)}</dd>
                    </Fragment>
                  ))}
                </dl>
              )}
            </section>
          </div>
        </div>

        <aside className="admin-review__rail" aria-label="Document and decision">
          <section className="panel" aria-labelledby="admin-review-document">
            <h2 className="block__title" id="admin-review-document">
              Verification document
            </h2>
            {reviewDocument?.originalName || reviewDocument?.accessUrl ? (
              <>
                <p className="admin-rail__file">
                  <span className="icon-tile icon-tile--sm" aria-hidden="true">
                    <FileCheckIcon size={16} />
                  </span>
                  {reviewDocument.originalName || "Uploaded document"}
                </p>
                {reviewDocument.accessUrl ? (
                  <a
                    className="button button--secondary"
                    href={reviewDocument.accessUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open document in a new tab
                  </a>
                ) : (
                  <p className="admin-panel__text">
                    The file cannot be opened from here right now. Reload the page to try again.
                  </p>
                )}
              </>
            ) : (
              <p className="admin-panel__text">The caregiver has not uploaded a document.</p>
            )}
          </section>

          <section className="panel" aria-labelledby="admin-review-decision">
            <h2 className="block__title" id="admin-review-decision">
              Decision
            </h2>
            {isReviewable ? (
              <>
                <p className="admin-panel__text">
                  Approve only when the document and the details match the person applying.
                </p>
                <div className="admin-rail__actions">
                  <Button block onClick={() => setReviewAction("approve")}>
                    Approve for bookings
                  </Button>
                  <Button
                    block
                    variant="secondary"
                    onClick={() => {
                      setRejectionReason("");
                      setReasonError("");
                      setReviewAction("reject");
                    }}
                  >
                    Return for changes
                  </Button>
                </div>
              </>
            ) : (
              <p className="admin-panel__text">
                {NOT_REVIEWABLE_COPY[status] || "This application is not waiting for a decision."}
              </p>
            )}
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={reviewAction === "approve"}
        title={`Approve ${name}?`}
        body="They get the caregiver workspace straight away, and families can find and book them."
        confirmLabel="Approve caregiver"
        cancelLabel="Not yet"
        busy={isBusy}
        onConfirm={handleApprove}
        onCancel={closeDialog}
      >
        {error && (
          <div className="alert alert--error admin-dialog-field" role="alert">
            {error}
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={reviewAction === "reject"}
        title={`Return ${name}'s application?`}
        body="The caregiver sees the reason you give, and can correct the application and submit it again."
        confirmLabel="Return application"
        cancelLabel="Keep reviewing"
        busy={isBusy}
        onConfirm={handleReject}
        onCancel={closeDialog}
      >
        <ChoiceChips
          className="admin-dialog-field"
          legend="What needs to change?"
          name="return-reason"
          allowOther
          otherInputLabel="Reason shown to the caregiver"
          otherPlaceholder="Say what to correct before resubmitting"
          value={rejectionReason}
          error={reasonError}
          onChange={(value) => {
            setRejectionReason(String(value).slice(0, 1000));
            setReasonError("");
          }}
          options={RETURN_REASONS}
        />
        {rejectionReason.trim() && RETURN_REASONS.some((reason) => reason.value === rejectionReason) && (
          <p className="field__hint admin-dialog-hint">The caregiver will read: “{rejectionReason}”</p>
        )}
      </ConfirmDialog>
    </>
  );
}
