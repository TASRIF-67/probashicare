import { CreateProfileScreen } from "../components/elderly/CreateProfileScreen.jsx";
import { useAuth } from "../context/AuthContext.jsx";

/**
 * A new family's first screen: add the parent they care for, then Today.
 * There is no interstitial; the welcome is the heading of the form itself.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} The one-screen create form with a welcome heading.
 * @sideEffects See `CreateProfileScreen`.
 */
export function OnboardingPage() {
  const { user } = useAuth();
  const firstName = String(user?.name || "").trim().split(/\s+/)[0];

  return (
    <CreateProfileScreen
      title="Who are you caring for?"
      meta={`${firstName ? `Welcome, ${firstName}. ` : ""}Add your parent's basic details to begin. Medicines, health conditions and emergency contacts can be added later from their profile.`}
    />
  );
}
