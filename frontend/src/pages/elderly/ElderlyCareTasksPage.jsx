import { Link, useParams } from "react-router-dom";
import { FamilyTaskPlanner } from "../../components/FamilyTaskPlanner.jsx";
import { LoadState } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { getRecipientName, useRecipient } from "../../context/RecipientContext.jsx";

/**
 * The family's care-task page for one parent: what the caregiver should do at each visit.
 * @param {void} _unused - The route supplies the parent's profile id.
 * @returns {import("react").ReactElement} Page header and the task planner.
 * @sideEffects None of its own; the planner loads and changes tasks.
 */
export function ElderlyCareTasksPage() {
  const { profileId } = useParams();
  const { profiles, status, reload } = useRecipient();
  const profile = profiles.find((entry) => entry._id === profileId) || null;
  const name = profile ? getRecipientName(profile) : "";
  let loadStatus = "ready";

  if (!profile) {
    // Only an active parent of this family can have tasks; anything else is "not found".
    loadStatus = status === "error" ? "error" : status === "ready" ? "empty" : "loading";
  }

  return (
    <>
      <PageHeader
        title="Care tasks"
        meta={profile ? `Visit by visit, for ${name}.` : undefined}
      />
      <LoadState
        status={loadStatus}
        onRetry={reload}
        loadingLabel="Loading care tasks"
        empty={{
          title: "This parent's profile is not available",
          body: "It may have been archived, or the link is out of date.",
          action: <Link className="button button--secondary" to="/elderly-profiles">See your parents</Link>,
        }}
      >
        {() => <FamilyTaskPlanner key={profileId} elderlyProfileId={profileId} elderlyName={name} />}
      </LoadState>
    </>
  );
}
