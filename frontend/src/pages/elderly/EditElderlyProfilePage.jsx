import { Navigate, useParams } from "react-router-dom";

/**
 * The old edit wizard's address. Editing now happens in place on the profile
 * page, section by section, so this route only forwards there.
 * @param {void} _unused - Route parameters provide the profile identifier.
 * @returns {import("react").ReactElement} Redirect to the profile page.
 * @sideEffects Replaces the current history entry.
 */
export function EditElderlyProfilePage() {
  const { profileId } = useParams();

  return <Navigate replace to={`/elderly-profiles/${profileId}`} />;
}
