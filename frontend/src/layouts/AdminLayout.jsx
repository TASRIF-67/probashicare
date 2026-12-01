import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { AppShell } from "../components/shell/AppShell.jsx";
import { getAdminNavigation } from "../components/shell/navigation.js";
import { adminService } from "../services/adminService.js";

/**
 * Layout route for the admin area: compact density, full-width content, and the
 * number of caregiver applications awaiting review beside that destination.
 * @param {void} _unused - This layout accepts no props.
 * @returns {import("react").ReactElement} Admin shell around the routed page.
 * @sideEffects Calls `GET /admin/overview` for the pending count on mount and after navigation; failures are ignored.
 */
export function AdminLayout() {
  const location = useLocation();
  const [pendingApplications, setPendingApplications] = useState(null);

  useEffect(() => {
    let isCurrent = true;

    adminService
      .getOverview()
      .then((overview) => {
        const count = overview?.metrics?.submittedCaregiverApplications
          ?? overview?.attention?.submittedCaregiverApplications;

        if (isCurrent) setPendingApplications(Number.isFinite(count) ? count : null);
      })
      .catch(() => {
        // The count is a convenience; the queue page itself reports load errors.
      });

    return () => {
      isCurrent = false;
    };
  }, [location.pathname]);

  const navigation = useMemo(() => getAdminNavigation(pendingApplications), [pendingApplications]);

  return (
    <AppShell
      role="admin"
      roleLabel="Admin"
      homeTo="/admin"
      navigation={navigation}
      density="compact"
      width="full"
    />
  );
}
