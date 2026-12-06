import { Suspense, useCallback, useEffect, useState } from "react";
import { Outlet, matchPath, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { BottomTabs } from "./BottomTabs.jsx";
import { MoreSheet } from "./MoreSheet.jsx";
import { PageBoundary } from "./PageBoundary.jsx";
import { ShellLink } from "./ShellLink.jsx";
import { Sidebar } from "./Sidebar.jsx";
import { SkipLink } from "./SkipLink.jsx";
import { TopBar } from "./TopBar.jsx";
import { FamilyPlanBadge } from "./FamilyPlanBadge.jsx";
import { FULL_SCREEN_FORM_ROUTES, containsCurrentPage } from "./navigation.js";

/**
 * Placeholder shown inside `<main>` while a page's code is loading. The shell
 * around it stays mounted, so navigation never blanks the whole screen.
 * @returns {import("react").ReactElement} Skeleton page.
 * @sideEffects None.
 */
export function PageFallback() {
  return (
    <div className="shell-fallback" role="status" aria-busy="true">
      <span className="sr-only">Loading page</span>
      <span className="skeleton skeleton--text shell-fallback-title" aria-hidden="true" />
      <span className="skeleton skeleton--text shell-fallback-line" aria-hidden="true" />
      <span className="skeleton skeleton--block shell-fallback-block" aria-hidden="true" />
    </div>
  );
}

/**
 * The signed-in application frame shared by the family, caregiver and admin layouts.
 *
 * DOM order: skip link → sidebar (≥ 900 px) → top bar (< 900 px) → sub-tabs for the
 * current bottom tab (< 900 px, when the tab holds several destinations) →
 * `<main id="main" tabindex="-1">` holding `<Suspense>` around the routed page →
 * bottom tabs (< 900 px) → More sheet. Which of sidebar / top bar / tabs shows is
 * decided in CSS only, so there is no layout shift on load.
 *
 * It never redirects; the route guards outside it own access decisions. A page
 * that throws, or whose code cannot be loaded, is contained by PageBoundary so
 * the navigation stays usable.
 *
 * @param {{role: "family"|"caregiver"|"admin", roleLabel: string, homeTo: string, navigation: {groups: object[], tabs: object[], more: object[], sections?: object[], account: object|null}, switcher?: import("react").ReactNode, sidebarSwitcher?: import("react").ReactNode, notifications?: {sidebar: import("react").ReactNode, topBar: import("react").ReactNode}|null, density?: "touch"|"compact", width?: "page"|"full"}} props - Role, navigation model, optional parent switcher and bell slots, density and content width.
 * @returns {import("react").ReactElement} Application shell around the routed page.
 * @sideEffects Ends the session on sign-out; closes the More sheet on navigation.
 */
export function AppShell({
  role,
  roleLabel,
  homeTo,
  navigation,
  switcher = null,
  sidebarSwitcher = null,
  notifications = null,
  density = "touch",
  width = "page",
}) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const isFullScreenForm = FULL_SCREEN_FORM_ROUTES.some((pattern) => (
    matchPath({ path: pattern, end: true }, location.pathname)
  ));
  const moreItems = navigation.more;
  const isMoreCurrent = containsCurrentPage(location.pathname, moreItems);
  const section = (navigation.sections || []).find((candidate) => (
    containsCurrentPage(location.pathname, candidate.items)
  ));

  useEffect(() => {
    setIsMoreOpen(false);
  }, [location.pathname]);

  const closeMore = useCallback(() => setIsMoreOpen(false), []);
  const openMore = useCallback(() => setIsMoreOpen(true), []);

  /**
   * Ends the session. The route guard then sends the visitor to `/login`.
   * @returns {void}
   * @sideEffects Calls the sign-out API and clears local session state.
   */
  const signOut = useCallback(() => {
    logout();
  }, [logout]);

  return (
    <div
      className="shell"
      data-role={role}
      data-density={density}
      data-width={width}
      data-tabbar={isFullScreenForm ? "off" : "on"}
    >
      <SkipLink />
      <Sidebar
        roleLabel={roleLabel}
        homeTo={homeTo}
        groups={navigation.groups}
        switcher={sidebarSwitcher}
        notifications={notifications?.sidebar}
        user={user}
        account={navigation.account}
        onSignOut={signOut}
        accountBadge={role === "family" ? <FamilyPlanBadge /> : null}
      />
      <TopBar
        roleLabel={roleLabel}
        homeTo={homeTo}
        switcher={switcher}
        notifications={notifications?.topBar}
      />
      {section && (
        <nav className="shell-subnav" aria-label={`${section.label} sections`}>
          <div className="tabs">
            {section.items.map((item) => (
              <ShellLink className="tabs__tab" item={item} key={item.label}>
                {item.label}
              </ShellLink>
            ))}
          </div>
        </nav>
      )}
      <main className="shell-main" id="main" tabIndex={-1}>
        <div className="shell-page">
          <PageBoundary resetKey={location.pathname}>
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </PageBoundary>
        </div>
      </main>
      {!isFullScreenForm && (
        <BottomTabs
          items={navigation.tabs}
          onMore={openMore}
          moreExpanded={isMoreOpen}
          moreCurrent={isMoreCurrent}
        />
      )}
      <MoreSheet
        isOpen={isMoreOpen}
        onClose={closeMore}
        items={moreItems}
        user={user}
        accountLabel={`${roleLabel} account`}
        accountBadge={role === "family" ? <FamilyPlanBadge onNavigate={closeMore} replace /> : null}
        onSignOut={signOut}
      />
    </div>
  );
}
