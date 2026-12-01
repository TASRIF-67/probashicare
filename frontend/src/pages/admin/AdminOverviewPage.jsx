import { useRef } from "react";
import { Link } from "react-router-dom";
import { AdminTimestamp } from "../../components/admin/AdminParts.jsx";
import { Button } from "../../components/Button.jsx";
import { BadgeCheckIcon, BriefcaseIcon, FlagIcon, UsersIcon } from "../../components/Icons.jsx";
import { LoadState, SkeletonRows } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatCard } from "../../components/ui/StatCard.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { formatLocalTime } from "../../lib/careTime.js";
import { formatCount, plural } from "../../lib/format.js";
import { adminService } from "../../services/adminService.js";

/**
 * One row in "Needs attention": a count, what it is, and a pill to the queue.
 * @param {{count: number, title: string, detail: string, to: string, action: string, primary?: boolean}} props - Row content and destination.
 * @returns {import("react").ReactElement} Row with one action.
 * @sideEffects None.
 */
function AttentionRow({ count, title, detail, to, action, primary = false }) {
  return (
    <li className="row">
      <span className="count admin-attention__count">{formatCount(count)}</span>
      <span className="row__main">
        <span className="row__title">{title}</span>
        <span className="row__sub">{detail}</span>
      </span>
      <span className="row__action">
        <Link className={primary ? "button button--primary" : "button button--secondary"} to={to}>
          {action}
        </Link>
      </span>
    </li>
  );
}

/**
 * Renders the admin overview: number cards built from the platform's real
 * counts, the work waiting for an administrator, and the newest registrations.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Number cards, "Needs attention" and recent registrations.
 * @sideEffects Loads overview aggregates and the open-complaint count from the protected admin API.
 */
export function AdminOverviewPage() {
  const loadedAtRef = useRef(null);
  const overview = useAsync(
    async () => {
      const data = await adminService.getOverview();
      loadedAtRef.current = new Date();
      return data;
    },
    [],
    { isEmpty: () => false },
  );
  // Open complaints are not part of /admin/overview; the complaints list returns the count in its summary.
  const complaints = useAsync(() => adminService.listCaregiverComplaints({ status: "open", page: 1, limit: 1 }), [], {
    isEmpty: () => false,
  });

  function refresh() {
    overview.reload({ silent: true });
    complaints.reload({ silent: true });
  }

  const isRefreshing = overview.refreshing || complaints.refreshing;

  return (
    <>
      <PageHeader
        title="Overview"
        meta={
          overview.status === "ready" && loadedAtRef.current
            ? `The platform as of ${formatLocalTime(loadedAtRef.current, { withDay: false })}.`
            : "What is waiting for an administrator, and the newest family accounts."
        }
        actions={
          <Button variant="secondary" onClick={refresh} isLoading={isRefreshing} disabled={overview.status === "loading"}>
            Refresh
          </Button>
        }
      />
      <LoadState
        status={overview.status}
        error={overview.error}
        onRetry={() => {
          overview.reload();
          complaints.reload();
        }}
        errorTitle="The overview did not load"
        loadingLabel="Loading the overview"
        skeleton={<SkeletonRows count={5} />}
      >
        {() => {
          const { metrics, attention, recentRegistrations } = overview.data;
          const pendingApplications = attention.submittedCaregiverApplications || 0;
          const unverifiedAccounts = attention.unverifiedFamilyAccounts || 0;
          const complaintSummary = complaints.status === "ready" ? complaints.data.summary || {} : null;
          const openComplaints = complaintSummary ? complaintSummary.open || 0 : null;
          const waitingCount =
            (pendingApplications > 0 ? 1 : 0) + (openComplaints > 0 ? 1 : 0) + (unverifiedAccounts > 0 ? 1 : 0);

          return (
            <div className="admin-overview">
              <div className="stats">
                <StatCard
                  to="/admin/caregivers?status=submitted"
                  icon={BriefcaseIcon}
                  label="Applications waiting"
                  value={formatCount(pendingApplications)}
                  note={pendingApplications > 0 ? "Caregivers to review" : "Nothing to review"}
                />
                <StatCard
                  to="/admin/feedback?view=complaints&status=open"
                  icon={FlagIcon}
                  label="Open complaints"
                  value={openComplaints === null ? null : formatCount(openComplaints)}
                  note={
                    complaints.status === "error"
                      ? "Could not be counted"
                      : complaintSummary
                        ? `${formatCount(complaintSummary.underReview || 0)} under review`
                        : "Counting"
                  }
                />
                <StatCard
                  to="/admin/accounts"
                  icon={UsersIcon}
                  label="Family accounts"
                  value={formatCount(metrics.totalFamilies)}
                  note={`${plural(metrics.activeElderlyProfiles, "parent profile")} in care`}
                />
                <StatCard
                  to="/admin/caregivers?status=approved"
                  icon={BadgeCheckIcon}
                  label="Approved caregivers"
                  value={formatCount(metrics.approvedCaregivers)}
                  note="Can take bookings"
                />
              </div>

              <div className="admin-overview__panels">
                <section className="panel" aria-labelledby="admin-needs-title">
                  <h2 className="block__title" id="admin-needs-title">
                    Needs attention
                    {waitingCount > 0 && <span className="count">{waitingCount}</span>}
                  </h2>
                  <ul className="admin-rows">
                    {pendingApplications > 0 && (
                      <AttentionRow
                        count={pendingApplications}
                        title={pendingApplications === 1 ? "Caregiver application to review" : "Caregiver applications to review"}
                        detail="Check the details and the document, oldest first."
                        to="/admin/caregivers?status=submitted"
                        action="Review"
                        primary
                      />
                    )}
                    {openComplaints > 0 && (
                      <AttentionRow
                        count={openComplaints}
                        title={openComplaints === 1 ? "Open complaint" : "Open complaints"}
                        detail="A family reported a problem and nobody has answered yet."
                        to="/admin/feedback?view=complaints&status=open"
                        action="Answer"
                        primary={pendingApplications === 0}
                      />
                    )}
                    {complaints.status === "error" && (
                      <li className="row">
                        <span className="row__main">
                          <span className="row__title">Open complaints could not be counted</span>
                          <span className="row__sub">The complaints queue itself may still open.</span>
                        </span>
                        <span className="row__action">
                          <Button variant="secondary" onClick={() => complaints.reload()}>
                            Try again
                          </Button>
                        </span>
                      </li>
                    )}
                    {unverifiedAccounts > 0 && (
                      <AttentionRow
                        count={unverifiedAccounts}
                        title={unverifiedAccounts === 1 ? "Family account not verified" : "Family accounts not verified"}
                        detail="Waiting for the family to confirm their email. Nothing to do unless they ask."
                        to="/admin/accounts?verification=unverified"
                        action="View"
                      />
                    )}
                    {waitingCount === 0 && complaints.status === "ready" && (
                      <li className="row">
                        <span className="row__main">
                          <span className="row__title">Nothing is waiting</span>
                          <span className="row__sub">
                            No applications to review, no open complaints, and every family email is verified.
                          </span>
                        </span>
                      </li>
                    )}
                    {complaints.status === "loading" && waitingCount === 0 && <SkeletonRows count={1} />}
                  </ul>
                </section>

                <section className="panel" aria-labelledby="admin-recent-title">
                  <h2 className="block__title" id="admin-recent-title">
                    Recent registrations
                    <Link className="admin-panel__link" to="/admin/accounts">
                      All family accounts
                    </Link>
                  </h2>
                  {recentRegistrations.length === 0 ? (
                    <p className="admin-panel__note">
                      No family has registered yet. New accounts appear here as they sign up.
                    </p>
                  ) : (
                    <ul className="admin-rows">
                      {recentRegistrations.map((registration) => (
                        <li className="row" key={registration.id}>
                          <span className="row__main">
                            <span className="row__title">{registration.name || "Unnamed account"}</span>
                            <span className="row__sub">{registration.email}</span>
                          </span>
                          <span className="admin-recent__meta">
                            <StatusTag status={registration.isVerified ? "verified" : "unverified"} domain="account" />
                            <AdminTimestamp value={registration.createdAt} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          );
        }}
      </LoadState>
    </>
  );
}
