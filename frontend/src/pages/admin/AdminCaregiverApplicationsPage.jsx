import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  APPLICATION_STATUS_LABELS,
  AdminSearch,
  AdminTableSkeleton,
  AdminTimestamp,
  AdminToolbar,
} from "../../components/admin/AdminParts.jsx";
import { Button } from "../../components/Button.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { plural } from "../../lib/format.js";
import { adminService } from "../../services/adminService.js";

const STATUS_TABS = [
  { id: "submitted", label: "Awaiting review" },
  { id: "approved", label: "Approved" },
  { id: "rejected", label: "Returned" },
  { id: "draft", label: "Draft" },
  { id: "suspended", label: "Suspended", onlyWhenPresent: true },
  { id: "all", label: "All" },
];

const EMPTY_COPY = {
  submitted: {
    title: "No applications are waiting",
    body: "When a caregiver submits an application it appears here, oldest first.",
  },
  approved: { title: "No approved caregivers yet", body: "Caregivers you approve are listed here." },
  rejected: {
    title: "No applications have been returned",
    body: "Applications you return for changes stay here until the caregiver resubmits.",
  },
  draft: { title: "No drafts", body: "Applications a caregiver has started but not submitted appear here." },
  suspended: { title: "No suspended caregivers", body: "" },
  all: { title: "No caregiver applications yet", body: "Applications appear here once caregivers sign up." },
};

/**
 * Renders the caregiver application queue: status tabs with counts, live search
 * and a table whose rows open the review page.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Searchable application queue.
 * @sideEffects Loads every caregiver application once; the tab and search live in the URL.
 */
export function AdminCaregiverApplicationsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  // One request for every status: the tabs can then carry counts and switch without a reload.
  const applications = useAsync(
    async () => (await adminService.listCaregiverApplications("all")).applications || [],
    [],
    { isEmpty: () => false },
  );

  const requestedStatus = searchParams.get("status") || "submitted";
  const status = STATUS_TABS.some((tab) => tab.id === requestedStatus) ? requestedStatus : "submitted";
  const search = searchParams.get("q") || "";

  function updateParams(changes) {
    const next = new URLSearchParams(searchParams);

    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }

    setSearchParams(next, { replace: true });
  }

  const all = applications.data || [];
  const counts = { all: all.length };
  for (const application of all) {
    counts[application.applicationStatus] = (counts[application.applicationStatus] || 0) + 1;
  }

  const normalizedSearch = search.trim().toLowerCase();
  const inTab = all.filter((application) => status === "all" || application.applicationStatus === status);
  const visible = inTab.filter((application) => {
    if (!normalizedSearch) return true;
    return [application.user?.name, application.user?.email, application.phone, application.serviceArea]
      .filter(Boolean)
      .some((value) => String(value).toLowerCase().includes(normalizedSearch));
  });

  // A review queue is worked oldest first; the API returns newest first.
  if (status === "submitted") {
    visible.sort((left, right) => new Date(left.submittedAt || 0) - new Date(right.submittedAt || 0));
  }

  const tabs = STATUS_TABS.filter((tab) => !tab.onlyWhenPresent || counts[tab.id] > 0 || status === tab.id);
  const isReady = applications.status === "ready";

  function openApplication(event, application) {
    // The name is a real link (keyboard, new tab); a click anywhere else on the row follows it too.
    if (event.target.closest("a, button")) return;
    if (window.getSelection()?.toString()) return;
    navigate(`/admin/caregivers/${application._id}`);
  }

  return (
    <>
      <PageHeader
        title="Caregiver applications"
        meta="Check each caregiver's details and document before they can take bookings."
        actions={
          <Button
            variant="secondary"
            onClick={() => applications.reload({ silent: true })}
            isLoading={applications.refreshing}
            disabled={applications.status === "loading"}
          >
            Refresh
          </Button>
        }
      >
        <nav className="tabs" aria-label="Applications by status">
          {tabs.map((tab) => (
            <Link
              key={tab.id}
              className="tabs__tab"
              to={`?${new URLSearchParams({ status: tab.id, ...(search ? { q: search } : {}) })}`}
              replace
              aria-current={status === tab.id ? "page" : undefined}
            >
              {tab.label}
              {isReady && <span className="tabular">{counts[tab.id] || 0}</span>}
            </Link>
          ))}
        </nav>
      </PageHeader>

      <AdminToolbar
        label="Search applications"
        count={isReady ? (normalizedSearch ? `${visible.length} of ${plural(inTab.length, "application")}` : plural(visible.length, "application")) : null}
      >
        <AdminSearch
          label="Search by name, email, phone or area"
          value={search}
          onChange={(value) => updateParams({ q: value })}
        />
        {search && (
          <Button variant="ghost" onClick={() => updateParams({ q: "" })}>
            Clear search
          </Button>
        )}
      </AdminToolbar>

      <LoadState
        status={applications.status === "ready" && visible.length === 0 ? "empty" : applications.status}
        error={applications.error}
        onRetry={applications.reload}
        errorTitle="The applications did not load"
        loadingLabel="Loading applications"
        skeleton={<AdminTableSkeleton />}
        empty={
          normalizedSearch
            ? {
                title: `No application matches “${search.trim()}”`,
                body: "Search looks at the name, email, phone and service area within this tab.",
                action: (
                  <Button variant="secondary" onClick={() => updateParams({ q: "" })}>
                    Clear search
                  </Button>
                ),
              }
            : EMPTY_COPY[status]
        }
      >
        {() => (
          <div className="table-wrap">
            <table className="table table--compact table--stack">
              <thead>
                <tr>
                  <th scope="col">Caregiver</th>
                  <th scope="col">Email</th>
                  <th scope="col" className="table__num">
                    Experience
                  </th>
                  <th scope="col">Service area</th>
                  <th scope="col">Submitted</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="admin-th-action"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((application) => (
                  <tr
                    className="admin-row--link"
                    key={application._id}
                    onClick={(event) => openApplication(event, application)}
                  >
                    <th scope="row">
                      <Link className="admin-row-link" to={`/admin/caregivers/${application._id}`}>
                        {application.user?.name || "Caregiver account"}
                      </Link>
                    </th>
                    <td data-label="Email" className="admin-td-wrap">
                      <span className="admin-cell">
                        <span>{application.user?.email || "No email"}</span>
                        {application.phone && <span className="admin-cell__sub">{application.phone}</span>}
                      </span>
                    </td>
                    <td data-label="Experience" className="table__num">
                      {application.yearsOfExperience === null || application.yearsOfExperience === undefined ? (
                        <span className="admin-muted">Not given</span>
                      ) : (
                        plural(application.yearsOfExperience, "year")
                      )}
                    </td>
                    <td data-label="Service area" className="admin-td-wrap">
                      {application.serviceArea || <span className="admin-muted">Not given</span>}
                    </td>
                    <td data-label="Submitted">
                      <AdminTimestamp value={application.submittedAt} fallback="Not submitted" />
                    </td>
                    <td data-label="Status">
                      <span className="admin-cell">
                        <StatusTag
                          status={application.applicationStatus}
                          domain="application"
                          label={APPLICATION_STATUS_LABELS[application.applicationStatus]}
                        />
                        {application.applicationStatus === "approved" && application.joiningFee?.status === "unpaid" && (
                          <span className="admin-cell__sub">Joining fee not paid</span>
                        )}
                      </span>
                    </td>
                    {/* The row opens the application too; the button says so. */}
                    <td className="admin-td-action">
                      <Link
                        className={application.applicationStatus === "submitted" ? "button button--primary" : "button button--secondary"}
                        to={`/admin/caregivers/${application._id}`}
                        tabIndex={-1}
                        aria-hidden="true"
                      >
                        {application.applicationStatus === "submitted" ? "Review" : "Open"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </LoadState>
    </>
  );
}
