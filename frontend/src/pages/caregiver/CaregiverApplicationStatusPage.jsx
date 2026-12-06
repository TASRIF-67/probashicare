import { useEffect, useState } from "react";
import { Button } from "../../components/Button.jsx";
import { AlertIcon, ClockIcon } from "../../components/Icons.jsx";
import { SERVICE_TYPES, summariseAvailability } from "../../components/caregiver/caregiverProfileModel.js";
import { LoadState, SkeletonText } from "../../components/ui/LoadState.jsx";
import { Money } from "../../components/ui/Money.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { formatViewerDate, getErrorMessage, plural } from "../../lib/format.js";
import { caregiverService } from "../../services/caregiverService.js";

/**
 * Names a stored service type the way the application form does.
 * @param {string} value - Stored service type.
 * @returns {string} Label.
 * @sideEffects None.
 */
function serviceLabel(value) {
  return SERVICE_TYPES.find((option) => option.value === value)?.label || value;
}

/**
 * Says plainly where a submitted or suspended caregiver application stands,
 * what happens next and what the caregiver can do meanwhile. The application
 * is locked here: nothing on this page edits it.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Status page content.
 * @sideEffects Loads the application for its submitted date and summary; re-checks the account status on request and when the tab becomes visible again (the route guard then moves an approved or returned caregiver on).
 */
export function CaregiverApplicationStatusPage() {
  const { user, refreshUser } = useAuth();
  const isSuspended = user.caregiverApplicationStatus === "suspended";
  const loaded = useAsync(() => caregiverService.getApplication().then((result) => result.application), []);
  const [isChecking, setIsChecking] = useState(false);
  const [checkMessage, setCheckMessage] = useState("");
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);

  useEffect(() => {
    /**
     * Re-checks the decision when the caregiver comes back to the tab.
     * @returns {void}
     * @sideEffects Refreshes the signed-in account; failures are ignored.
     */
    function recheckWhenVisible() {
      if (document.visibilityState === "visible") {
        refreshUser().catch(() => {});
      }
    }

    document.addEventListener("visibilitychange", recheckWhenVisible);
    return () => document.removeEventListener("visibilitychange", recheckWhenVisible);
  }, [refreshUser]);

  /**
   * Asks the server for the current decision.
   * @returns {Promise<void>}
   * @sideEffects Refreshes the signed-in account and reports the outcome.
   */
  async function checkAgain() {
    setIsChecking(true);
    setCheckMessage("");

    try {
      const refreshed = await refreshUser();

      if (refreshed?.caregiverApplicationStatus === user.caregiverApplicationStatus) {
        setCheckMessage(isSuspended ? "Checked just now. The account is still suspended." : "Checked just now. No decision yet.");
      }
    } catch (error) {
      setCheckMessage(getErrorMessage(error, "We could not check just now. Try again in a moment."));
    } finally {
      setIsChecking(false);
    }
  }

  const application = loaded.data;
  const submittedOn = application?.submittedAt ? formatViewerDate(application.submittedAt) : "";

  return (
    <>
      <PageHeader title="Application status" />

      <div className="apply-status">
        <section className="panel apply-status__lead" aria-labelledby="apply-status-sentence">
          <span className={isSuspended ? "icon-tile apply-status__tile--urgent" : "icon-tile"} aria-hidden="true">
            {isSuspended ? <AlertIcon size={18} /> : <ClockIcon size={18} />}
          </span>
          <div className="apply-status__text">
            <h2 className="apply-status__sentence" id="apply-status-sentence">
              {isSuspended ? "Your caregiver account is suspended." : "Your application is with our reviewers."}
            </h2>
            <p className="apply-status__meta">
              {isSuspended
                ? "An admin has paused this account."
                : submittedOn
                  ? `Submitted ${submittedOn}. It is locked while it is being reviewed.`
                  : "It is locked while it is being reviewed."}
            </p>
          </div>
        </section>

        {isSuspended ? (
          <>
            <section className="panel" aria-labelledby="apply-status-now">
              <h2 className="block__title" id="apply-status-now">What this means</h2>
              <p className="apply-status__para">
                While the account is suspended you cannot accept bookings, write reports or request
                essentials, and families cannot find you when they look for a caregiver.
              </p>
            </section>
            <section className="panel" aria-labelledby="apply-status-next">
              <h2 className="block__title" id="apply-status-next">What happens next</h2>
              <p className="apply-status__para">
                Only an admin can lift a suspension. When that happens your workspace opens again the next
                time you sign in or check here.
              </p>
            </section>
          </>
        ) : (
          <section className="panel" aria-labelledby="apply-status-next">
            <h2 className="block__title" id="apply-status-next">What happens next</h2>
            <ol className="apply-sequence">
              <li className="apply-sequence__step">
                <span className="apply-sequence__title">
                  Application submitted <StatusTag tone="success" label="Done" icon="check" />
                </span>
                <span className="apply-sequence__body">{submittedOn ? `Received ${submittedOn}.` : "Received."}</span>
              </li>
              <li className="apply-sequence__step" aria-current="step">
                <span className="apply-sequence__title">
                  Admin review <StatusTag tone="info" label="Now" />
                </span>
                <span className="apply-sequence__body">
                  {application?.isVerificationDocumentRequired
                    ? "An admin reads your details and checks your identity document."
                    : "An admin reads your details."}
                </span>
              </li>
              <li className="apply-sequence__step">
                <span className="apply-sequence__title">
                  Decision <StatusTag tone="neutral" label="Next" />
                </span>
                <span className="apply-sequence__body">
                  Approved: your workspace opens and families can book you. Returned: the application
                  comes back to you with the reason, and you can change it and resubmit.
                </span>
              </li>
            </ol>
          </section>
        )}

        <section className="panel" aria-labelledby="apply-status-meanwhile">
          <h2 className="block__title" id="apply-status-meanwhile">{isSuspended ? "What you can do" : "Meanwhile"}</h2>
          <p className="apply-status__para">
            {isSuspended
              ? "You can sign out and come back later. This page shows the change as soon as an admin makes it."
              : "You do not need to keep this page open. Sign in again at any time, or check here: this page moves on by itself once there is a decision."}
          </p>
          <div className="cluster">
            <Button type="button" variant="secondary" isLoading={isChecking} onClick={checkAgain}>
              Check again
            </Button>
            <span className="field__hint" role="status" aria-live="polite">{checkMessage}</span>
          </div>
        </section>

        <section className="panel apply-status__summary">
          <details
            className="apply-summary__details"
            open={isSummaryOpen}
            onToggle={(event) => setIsSummaryOpen(event.currentTarget.open)}
          >
            <summary>What you sent</summary>
            <div className="apply-summary__body">
              <LoadState
                status={loaded.status}
                error={loaded.error}
                onRetry={loaded.reload}
                errorTitle="Your application did not load"
                loadingLabel="Loading your application"
                skeleton={<SkeletonText lines={4} />}
              >
                {() => <ApplicationSummary application={application} />}
              </LoadState>
            </div>
          </details>
        </section>
      </div>
    </>
  );
}

/**
 * A read-only list of what the caregiver submitted.
 * @param {{application: object}} props - The stored application.
 * @returns {import("react").ReactElement} Definition list.
 * @sideEffects None.
 */
function ApplicationSummary({ application }) {
  const availability = summariseAvailability(application.availability);
  const years = application.yearsOfExperience;

  return (
    <dl className="apply-facts">
      <div>
        <dt>Name</dt>
        <dd>{application.user?.name || "—"}</dd>
      </div>
      <div>
        <dt>Phone</dt>
        <dd className="tabular">{application.phone || "—"}</dd>
      </div>
      <div>
        <dt>Experience</dt>
        <dd>{years === null || years === undefined ? "—" : plural(years, "year")}</dd>
      </div>
      <div>
        <dt>Skills</dt>
        <dd>{(application.skills || []).join(", ") || "—"}</dd>
      </div>
      <div>
        <dt>Languages</dt>
        <dd>{(application.languages || []).join(", ") || "—"}</dd>
      </div>
      <div>
        <dt>Areas</dt>
        <dd>{application.serviceArea || "—"}</dd>
      </div>
      <div>
        <dt>Services</dt>
        <dd>{(application.supportedServiceTypes || []).map(serviceLabel).join(", ") || "—"}</dd>
      </div>
      <div>
        <dt>Rates</dt>
        <dd>
          <Money amount={application.hourlyRate} /> an hour, <Money amount={application.monthlyRate} /> a month
        </dd>
      </div>
      <div>
        <dt>Availability</dt>
        <dd>
          {availability.length
            ? availability.map((line) => (
                <span className="apply-facts__line" key={line.days + line.hours}>
                  {line.days}: {line.hours}
                </span>
              ))
            : "—"}
        </dd>
      </div>
      <div>
        <dt>Bio</dt>
        <dd>{application.bio || "—"}</dd>
      </div>
      {application.verificationDocument?.publicId && (
        <div>
          <dt>Identity document</dt>
          <dd>{application.verificationDocument.originalName || "On file"}</dd>
        </div>
      )}
    </dl>
  );
}
