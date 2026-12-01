import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { SessionStatusScreen } from "./shell/SessionStatusScreen.jsx";

/**
 * Gates nested routes by session, onboarding state, and optional roles.
 * While the session is being restored, or the server cannot be reached, it shows a
 * calm full-page status instead of redirecting: only a real "not signed in" answer
 * sends anyone to `/login`.
 * @param {{roles?: string[], requireOnboarding?: boolean}} props - Allowed roles and whether linked elderly profiles are required.
 * @returns {import("react").ReactElement} Nested route, status view, or redirect.
 * @sideEffects Redirects through React Router when access requirements are unmet.
 */
export function ProtectedRoute({ roles = [], requireOnboarding = false }) {
  const { user, status, sessionEnd } = useAuth();
  const location = useLocation();

  if (status === "loading" || status === "unreachable") {
    return <SessionStatusScreen />;
  }

  if (!user) {
    // After an explicit sign-out the next person should not be dropped onto the
    // previous person's page, so the return address is kept only otherwise.
    const state = sessionEnd === "signed-out"
      ? null
      : { from: location, reason: sessionEnd === "expired" ? "expired" : undefined };

    return <Navigate to="/login" state={state} replace />;
  }

  if (roles.length && !roles.includes(user.role)) return <Navigate to="/unauthorized" replace />;
  if (requireOnboarding && user.role === "family" && !user.hasLinkedElderlyProfiles) {
    return <Navigate to="/onboarding" replace />;
  }
  return <Outlet />;
}
