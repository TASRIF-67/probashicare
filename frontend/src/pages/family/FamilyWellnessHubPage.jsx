import { Link, Navigate } from "react-router-dom";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { getRecipientName, useRecipient } from "../../context/RecipientContext.jsx";

/**
 * `/wellness` has no content of its own: it sends the family to the health
 * page of the parent the shell is currently about. Only a family with no
 * parent yet sees a page here.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} A redirect, or the waiting, error or empty state.
 * @sideEffects Replaces the route once the current parent is known.
 */
export function FamilyWellnessHubPage() {
  const { profiles, current, status, reload } = useRecipient();

  if (current) {
    return <Navigate to={`/wellness/${current._id}`} replace />;
  }

  const loadStatus = status === "error" ? "error" : status === "ready" ? "empty" : "loading";

  return (
    <>
      <PageHeader title="Health" />
      <LoadState
        status={profiles.length > 0 ? "ready" : loadStatus}
        error="We could not load the people you care for."
        onRetry={reload}
        loadingLabel="Opening the health record"
        empty={{
          title: "Add a parent to see their health record",
          body: "Visit reports, readings and alerts are kept for each person you care for.",
          action: <Link className="button button--primary" to="/elderly-profiles/new">Add a parent</Link>,
        }}
      >
        {() => (
          <nav className="card card--flush" aria-label="Choose a parent">
            {profiles.map((profile) => (
              <Link className="row" to={`/wellness/${profile._id}`} key={profile._id}>
                <span className="row__main">
                  <span className="row__title">{getRecipientName(profile)}</span>
                </span>
              </Link>
            ))}
          </nav>
        )}
      </LoadState>
    </>
  );
}
