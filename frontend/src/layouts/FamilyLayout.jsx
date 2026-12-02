import { useMemo } from "react";
import { AppShell } from "../components/shell/AppShell.jsx";
import { NotificationBell } from "../components/shell/NotificationBell.jsx";
import { RecipientSwitcher } from "../components/shell/RecipientSwitcher.jsx";
import { getFamilyNavigation } from "../components/shell/navigation.js";
import { useRecipient } from "../context/RecipientContext.jsx";

const NOTIFICATIONS = {
  sidebar: <NotificationBell variant="row" />,
  topBar: <NotificationBell variant="icon" />,
};

/**
 * Layout route for every family page except onboarding. One instance spans both
 * family guard groups, so the shell does not remount between pages.
 * Health and Care tasks point at the parent currently in focus (RecipientContext).
 * @param {void} _unused - This layout accepts no props.
 * @returns {import("react").ReactElement} Family shell around the routed page.
 * @sideEffects None beyond those of the shell.
 */
export function FamilyLayout() {
  const { current } = useRecipient();
  const currentId = current?._id || "";
  const navigation = useMemo(() => getFamilyNavigation(currentId), [currentId]);

  return (
    <AppShell
      role="family"
      roleLabel="Family"
      homeTo="/dashboard"
      navigation={navigation}
      switcher={<RecipientSwitcher placement="below-end" compact />}
      sidebarSwitcher={<RecipientSwitcher placement="below-start" />}
      notifications={NOTIFICATIONS}
    />
  );
}
