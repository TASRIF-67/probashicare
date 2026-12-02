import { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Button } from "../components/Button.jsx";
import { PageFallback } from "../components/shell/AppShell.jsx";
import { PageBoundary } from "../components/shell/PageBoundary.jsx";
import { ShellBrand } from "../components/shell/ShellBrand.jsx";
import { SkipLink } from "../components/shell/SkipLink.jsx";
import { ThemeToggle } from "../components/ThemeToggle.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { getHomePath } from "../hooks/useAuthRedirect.js";

const ROLE_LABELS = {
  family: "Family",
  caregiver: "Caregiver",
  admin: "Admin",
};

/**
 * The tab-less layout for pages that come before the workspace exists: family
 * onboarding, the caregiver application and its status page, and "access
 * unavailable". It shows only the product mark, the role, the theme switch and a
 * sign-out action.
 * @param {void} _unused - This layout accepts no props.
 * @returns {import("react").ReactElement} Minimal frame around the routed page.
 * @sideEffects Ends the session when Sign out is activated.
 */
export function BareLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();

  return (
    <div className="shell-bare">
      <SkipLink />
      <header className="shell-bare-header">
        <ShellBrand
          to={user ? getHomePath(user) : "/"}
          roleLabel={user ? ROLE_LABELS[user.role] || "" : ""}
        />
        <div className="shell-bare-actions">
          <ThemeToggle />
          {user && (
            <Button type="button" variant="ghost" className="button--flush-end" onClick={() => logout()}>
              Sign out
            </Button>
          )}
        </div>
      </header>
      <main className="shell-main shell-bare-main" id="main" tabIndex={-1}>
        <div className="shell-page">
          <PageBoundary resetKey={location.pathname}>
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </PageBoundary>
        </div>
      </main>
    </div>
  );
}
