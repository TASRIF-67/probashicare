import { CreateProfileScreen } from "../../components/elderly/CreateProfileScreen.jsx";
import { useAuth } from "../../context/AuthContext.jsx";

/**
 * Adds another parent (or the first, when opened directly) on one screen.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} The one-screen create form.
 * @sideEffects See `CreateProfileScreen`.
 */
export function CreateElderlyProfilePage() {
  const { user } = useAuth();

  return (
    <CreateProfileScreen
      title="Add a parent"
      meta="Six details are enough to begin. Medicines, health conditions and emergency contacts can be added later from their profile."
      back={user?.hasLinkedElderlyProfiles ? { to: "/elderly-profiles", label: "Parents" } : undefined}
    />
  );
}
