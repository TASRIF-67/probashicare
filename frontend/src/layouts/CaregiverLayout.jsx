import { AppShell } from "../components/shell/AppShell.jsx";
import { NotificationBell } from "../components/shell/NotificationBell.jsx";
import { getCaregiverNavigation } from "../components/shell/navigation.js";

const NAVIGATION = getCaregiverNavigation();
const NOTIFICATIONS = {
  sidebar: <NotificationBell variant="row" />,
  topBar: <NotificationBell variant="icon" />,
};

/**
 * Layout route for approved caregivers. The application and application-status
 * pages use BareLayout instead.
 * @param {void} _unused - This layout accepts no props.
 * @returns {import("react").ReactElement} Caregiver shell around the routed page.
 * @sideEffects None beyond those of the shell.
 */
export function CaregiverLayout() {
  return (
    <AppShell
      role="caregiver"
      roleLabel="Caregiver"
      homeTo="/caregiver/dashboard"
      navigation={NAVIGATION}
      notifications={NOTIFICATIONS}
    />
  );
}
