import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronRightIcon } from "../../components/Icons.jsx";
import { Pagination } from "../../components/Pagination.jsx";
import { Avatar } from "../../components/ui/Avatar.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import {
  calculateAge,
  getDisplayName,
  getMissingDetails,
} from "../../components/elderly/profileOptions.js";
import { useAsync } from "../../hooks/useAsync.js";
import { formatViewerDate } from "../../lib/format.js";
import { elderlyProfileService } from "../../services/elderlyProfileService.js";

const PROFILES_PER_PAGE = 20;

/**
 * Builds the one-line description under a parent's name.
 * @param {object} profile - Authorized profile response.
 * @returns {string} Full name (when it differs from the display name), age and district.
 * @sideEffects None.
 */
function describeProfile(profile) {
  const information = profile.personalInformation || {};
  const parts = [];
  const age = calculateAge(information.dateOfBirth);

  if (information.fullName && information.fullName !== getDisplayName(profile)) {
    parts.push(information.fullName);
  }

  if (age !== null) {
    parts.push(`${age} years old`);
  }

  if (information.district) {
    parts.push(information.district);
  }

  return parts.join(" · ");
}

/**
 * Says what a profile still lacks, in one short line.
 * @param {object} profile - Authorized profile response.
 * @returns {string} For example "Still to add: emergency contact, medicines", or "" when nothing is missing.
 * @sideEffects None.
 */
function describeMissing(profile) {
  const missing = getMissingDetails(profile);

  if (missing.length === 0) {
    return "";
  }

  return `Still to add: ${missing.map((item) => item.label.toLowerCase()).join(", ")}`;
}

/**
 * Lists the parents linked to the current family: who they are and what their
 * profile still lacks.
 * @returns {import("react").ReactElement} Parents as rows, with an archived view when any exist.
 * @sideEffects Loads the family's profiles (active and archived) once.
 */
export function ElderlyProfileListPage() {
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const profiles = useAsync(
    async () => {
      const data = await elderlyProfileService.listProfiles("all");
      return data.profiles || [];
    },
    [],
    // An empty family is decided per view below, so the tabs stay reachable.
    { isEmpty: () => false },
  );

  const all = profiles.data || [];
  const active = all.filter((profile) => profile.status !== "archived");
  const archived = all.filter((profile) => profile.status === "archived");
  const view = searchParams.get("view") === "archived" && archived.length > 0 ? "archived" : "active";
  const shown = view === "archived" ? archived : active;
  const pages = Math.ceil(shown.length / PROFILES_PER_PAGE);
  const currentPage = Math.min(page, Math.max(1, pages));
  const visible = shown.slice((currentPage - 1) * PROFILES_PER_PAGE, currentPage * PROFILES_PER_PAGE);
  const isLoaded = profiles.status === "ready";
  let status = profiles.status;

  if (isLoaded && shown.length === 0) {
    status = "empty";
  }

  return (
    <>
      <PageHeader
        title="Parents"
        meta="Open a profile to keep medicines, conditions and contacts up to date."
        actions={isLoaded && active.length > 0 ? (
          <Link className="button button--primary" to="/elderly-profiles/new">Add a parent</Link>
        ) : null}
      >
        {isLoaded && archived.length > 0 && (
          <nav className="tabs" aria-label="Profiles by status">
            <Link
              className="tabs__tab"
              to="?"
              replace
              aria-current={view === "active" ? "page" : undefined}
              onClick={() => setPage(1)}
            >
              Active <span className="tabular">{active.length}</span>
            </Link>
            <Link
              className="tabs__tab"
              to="?view=archived"
              replace
              aria-current={view === "archived" ? "page" : undefined}
              onClick={() => setPage(1)}
            >
              Archived <span className="tabular">{archived.length}</span>
            </Link>
          </nav>
        )}
      </PageHeader>

      <LoadState
        status={status}
        error={profiles.error}
        onRetry={profiles.reload}
        errorTitle="Your parents did not load"
        loadingLabel="Loading parents"
        empty={{
          title: "No parents added yet",
          body: "Add the parent you care for. Their visits, care reports and essentials all hang from their profile.",
          action: <Link className="button button--primary" to="/elderly-profiles/new">Add a parent</Link>,
        }}
      >
        {() => (
          view === "archived" ? (
            <div className="stack">
              <p className="parent-list-note">
                Archived profiles are kept for your records. They cannot be opened or restored in the app yet.
              </p>
              <ul className="card card--flush" aria-label="Archived parents">
                {visible.map((profile) => (
                  <li className="row" key={profile._id}>
                    <Avatar name={getDisplayName(profile)} />
                    <div className="row__main">
                      <span className="row__title parent-row__name">{getDisplayName(profile)}</span>
                      <span className="row__sub">{describeProfile(profile)}</span>
                      {profile.archivedAt && (
                        <span className="row__sub">Archived {formatViewerDate(profile.archivedAt)}</span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <nav className="card card--flush" aria-label="Your parents">
              {visible.map((profile) => {
                const missing = describeMissing(profile);

                return (
                  <Link className="row" to={`/elderly-profiles/${profile._id}`} key={profile._id}>
                    <Avatar name={getDisplayName(profile)} />
                    <div className="row__main">
                      <span className="row__title parent-row__name">{getDisplayName(profile)}</span>
                      <span className="row__sub">{describeProfile(profile)}</span>
                      {missing && <span className="row__sub parent-row__missing">{missing}</span>}
                    </div>
                    <ChevronRightIcon className="parent-row__chevron" size={20} aria-hidden="true" />
                  </Link>
                );
              })}
            </nav>
          )
        )}
      </LoadState>

      <Pagination
        page={currentPage}
        pages={pages}
        total={shown.length}
        label="parents"
        onPageChange={setPage}
      />
    </>
  );
}
