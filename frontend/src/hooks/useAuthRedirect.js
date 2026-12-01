import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";

const CAREGIVER_DESTINATIONS = {
  draft: "/caregiver/application",
  rejected: "/caregiver/application",
  submitted: "/caregiver/application-status",
  approved: "/caregiver/dashboard",
  suspended: "/caregiver/application-status",
};

const PUBLIC_ONLY_PATHS = ["/login", "/signup", "/forgot-password", "/reset-password", "/verify-email", "/unauthorized"];

/**
 * Returns the first screen for a role when no return address applies.
 * @param {{role: string, hasLinkedElderlyProfiles: boolean, caregiverApplicationStatus?: string}} user - Public authenticated user.
 * @returns {string} Role-appropriate path.
 * @sideEffects None.
 */
export function getHomePath(user) {
  if (user.role === "admin") return "/admin";

  if (user.role === "caregiver") {
    return CAREGIVER_DESTINATIONS[user.caregiverApplicationStatus] || "/caregiver/application";
  }

  return user.hasLinkedElderlyProfiles ? "/dashboard" : "/onboarding";
}

/**
 * Decides whether a remembered page belongs to the signed-in user's role area.
 * The route guards remain the authority; this only avoids a pointless trip through
 * `/unauthorized` when a different kind of account signs in.
 * @param {string} pathname - Path the visitor was sent to `/login` from.
 * @param {{role: string, hasLinkedElderlyProfiles: boolean, caregiverApplicationStatus?: string}} user - Public authenticated user.
 * @returns {boolean} True when the path may be restored.
 * @sideEffects None.
 */
function canReturnTo(pathname, user) {
  if (!pathname || pathname === "/" || !pathname.startsWith("/") || pathname.startsWith("//")) return false;
  if (PUBLIC_ONLY_PATHS.includes(pathname) || pathname === "/caregiver/signup") return false;

  const isAdminPath = pathname === "/admin" || pathname.startsWith("/admin/");
  const isCaregiverPath = pathname.startsWith("/caregiver/");

  if (user.role === "admin") return isAdminPath;

  if (user.role === "caregiver") {
    return isCaregiverPath && user.caregiverApplicationStatus === "approved";
  }

  return !isAdminPath && !isCaregiverPath && Boolean(user.hasLinkedElderlyProfiles);
}

/**
 * Returns the correct post-login navigator for role and onboarding status.
 * When the route guard sent the visitor to `/login` with `state.from`, that page is
 * restored after sign-in as long as it belongs to the account's role.
 * @param {void} _unused - This hook accepts no arguments.
 * @returns {(user: {role: string, hasLinkedElderlyProfiles: boolean, caregiverApplicationStatus?: string}) => void} Redirect action.
 * @sideEffects Navigates to the remembered page or the role-appropriate admin, family, or caregiver route.
 */
export function useAuthRedirect() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from;

  /**
   * Routes an authenticated user to the page they asked for, else their first screen.
   * @param {{role: string, hasLinkedElderlyProfiles: boolean, caregiverApplicationStatus?: string}} user - Public authenticated user.
   * @returns {void}
   * @sideEffects Changes the current client route.
   */
  return useCallback(function redirectAfterLogin(user) {
    const fromPath = typeof from === "string" ? from : from?.pathname;

    if (canReturnTo(fromPath, user)) {
      const search = typeof from === "string" ? "" : from.search || "";
      const hash = typeof from === "string" ? "" : from.hash || "";
      navigate(fromPath + search + hash, { replace: true });
      return;
    }

    navigate(getHomePath(user), { replace: true });
  }, [from, navigate]);
}
