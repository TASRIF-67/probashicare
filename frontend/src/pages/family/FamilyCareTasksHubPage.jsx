import { Link, Navigate } from "react-router-dom";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { useRecipient } from "../../context/RecipientContext.jsx";

/**
 * `/care-tasks` has no content of its own: it opens the care tasks of the
 * parent the shell is currently about. Old bookmarks and the navigation link
 * keep working.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} A redirect, or the state that explains why there is none yet.
 * @sideEffects Replaces the current history entry once the parents are known.
 */
export function FamilyCareTasksHubPage() {
  const { current, status, reload } = useRecipient();

  if (current) {
    return <Navigate replace to={`/care-tasks/${current._id}`} />;
  }

  return (
    <>
      <PageHeader title="Care tasks" />
      <LoadState
        status={status === "error" ? "error" : status === "ready" ? "empty" : "loading"}
        onRetry={reload}
        loadingLabel="Loading care tasks"
        empty={{
          title: "Add a parent first",
          body: "Care tasks belong to a parent: once one is added, their tasks for each visit are set here.",
          action: <Link className="button button--primary" to="/elderly-profiles/new">Add a parent</Link>,
        }}
      />
    </>
  );
}
