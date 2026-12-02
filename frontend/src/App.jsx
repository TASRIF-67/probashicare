import { Suspense, lazy, useEffect } from "react";
import { Spinner } from "./components/ui/Spinner.jsx";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { CaregiverApplicationRoute } from "./components/CaregiverApplicationRoute.jsx";
import { ProtectedRoute } from "./components/ProtectedRoute.jsx";
import { PageBoundary } from "./components/shell/PageBoundary.jsx";
import { AdminLayout } from "./layouts/AdminLayout.jsx";
import { BareLayout } from "./layouts/BareLayout.jsx";
import { CaregiverLayout } from "./layouts/CaregiverLayout.jsx";
import { FamilyLayout } from "./layouts/FamilyLayout.jsx";

/**
 * Wraps a named page export for `React.lazy`, so each page is its own chunk and a
 * visitor downloads only the role area they actually use.
 * @param {() => Promise<Record<string, unknown>>} load - Dynamic import of the page module.
 * @param {string} exportName - Named export that holds the page component.
 * @returns {import("react").LazyExoticComponent<import("react").ComponentType<object>>} Lazily loaded page.
 * @sideEffects Requests the page chunk on first render.
 */
function lazyPage(load, exportName) {
  return lazy(() => load().then((module) => ({ default: module[exportName] })));
}

// Public and authentication
const HomePage = lazyPage(() => import("./pages/HomePage.jsx"), "HomePage");
const LoginPage = lazyPage(() => import("./pages/auth/LoginPage.jsx"), "LoginPage");
const SignupPage = lazyPage(() => import("./pages/auth/SignupPage.jsx"), "SignupPage");
const VerifyEmailPage = lazyPage(() => import("./pages/auth/VerifyEmailPage.jsx"), "VerifyEmailPage");
const ForgotPasswordPage = lazyPage(() => import("./pages/auth/ForgotPasswordPage.jsx"), "ForgotPasswordPage");
const ResetPasswordPage = lazyPage(() => import("./pages/auth/ResetPasswordPage.jsx"), "ResetPasswordPage");
const UnauthorizedPage = lazyPage(() => import("./pages/UnauthorizedPage.jsx"), "UnauthorizedPage");

// Family
const OnboardingPage = lazyPage(() => import("./pages/OnboardingPage.jsx"), "OnboardingPage");
const DashboardPage = lazyPage(() => import("./pages/DashboardPage.jsx"), "DashboardPage");
const CaregiverBrowsePage = lazyPage(() => import("./pages/family/CaregiverBrowsePage.jsx"), "CaregiverBrowsePage");
const FamilyBookingsPage = lazyPage(() => import("./pages/family/FamilyBookingsPage.jsx"), "FamilyBookingsPage");
const FamilyGroceriesPage = lazyPage(() => import("./pages/family/FamilyGroceriesPage.jsx"), "FamilyGroceriesPage");
const FamilySubscriptionPage = lazyPage(() => import("./pages/family/FamilySubscriptionPage.jsx"), "FamilySubscriptionPage");
const FamilyAccountPage = lazyPage(() => import("./pages/family/FamilyAccountPage.jsx"), "FamilyAccountPage");
const FamilyWellnessHubPage = lazyPage(() => import("./pages/family/FamilyWellnessHubPage.jsx"), "FamilyWellnessHubPage");
const FamilyCareTasksHubPage = lazyPage(() => import("./pages/family/FamilyCareTasksHubPage.jsx"), "FamilyCareTasksHubPage");
const DoctorAppointmentPlanner = lazyPage(() => import("./components/doctor/DoctorAppointmentPlanner.jsx"), "DoctorAppointmentPlanner");
const CreateElderlyProfilePage = lazyPage(() => import("./pages/elderly/CreateElderlyProfilePage.jsx"), "CreateElderlyProfilePage");
const EditElderlyProfilePage = lazyPage(() => import("./pages/elderly/EditElderlyProfilePage.jsx"), "EditElderlyProfilePage");
const ElderlyProfileDetailPage = lazyPage(() => import("./pages/elderly/ElderlyProfileDetailPage.jsx"), "ElderlyProfileDetailPage");
const ElderlyProfileListPage = lazyPage(() => import("./pages/elderly/ElderlyProfileListPage.jsx"), "ElderlyProfileListPage");
const ElderlyCareTasksPage = lazyPage(() => import("./pages/elderly/ElderlyCareTasksPage.jsx"), "ElderlyCareTasksPage");
const ElderlyWellnessPage = lazyPage(() => import("./pages/elderly/ElderlyWellnessPage.jsx"), "ElderlyWellnessPage");

// Shared between family and caregiver
const NotificationsPage = lazyPage(() => import("./pages/NotificationsPage.jsx"), "NotificationsPage");
const WellnessReportDetailPage = lazyPage(() => import("./pages/wellness/WellnessReportDetailPage.jsx"), "WellnessReportDetailPage");

// Caregiver
const CaregiverApplicationPage = lazyPage(() => import("./pages/caregiver/CaregiverApplicationPage.jsx"), "CaregiverApplicationPage");
const CaregiverApplicationStatusPage = lazyPage(() => import("./pages/caregiver/CaregiverApplicationStatusPage.jsx"), "CaregiverApplicationStatusPage");
const CaregiverDashboardPage = lazyPage(() => import("./pages/caregiver/CaregiverDashboardPage.jsx"), "CaregiverDashboardPage");
const CaregiverTasksPage = lazyPage(() => import("./pages/caregiver/CaregiverTasksPage.jsx"), "CaregiverTasksPage");
const CaregiverProfilePage = lazyPage(() => import("./pages/caregiver/CaregiverProfilePage.jsx"), "CaregiverProfilePage");
const CaregiverBookingsPage = lazyPage(() => import("./pages/caregiver/CaregiverBookingsPage.jsx"), "CaregiverBookingsPage");
const CaregiverReviewsPage = lazyPage(() => import("./pages/caregiver/CaregiverReviewsPage.jsx"), "CaregiverReviewsPage");
const CaregiverGroceriesPage = lazyPage(() => import("./pages/caregiver/CaregiverGroceriesPage.jsx"), "CaregiverGroceriesPage");
const CreateGroceryRequestPage = lazyPage(() => import("./pages/caregiver/CreateGroceryRequestPage.jsx"), "CreateGroceryRequestPage");
const CaregiverDoctorVisits = lazyPage(() => import("./components/doctor/CaregiverDoctorVisits.jsx"), "CaregiverDoctorVisits");
const WellnessReportListPage = lazyPage(() => import("./pages/caregiver/WellnessReportListPage.jsx"), "WellnessReportListPage");
const WellnessReportEditorPage = lazyPage(() => import("./pages/caregiver/WellnessReportEditorPage.jsx"), "WellnessReportEditorPage");

// Admin
const AdminOverviewPage = lazyPage(() => import("./pages/admin/AdminOverviewPage.jsx"), "AdminOverviewPage");
const AdminAccountsPage = lazyPage(() => import("./pages/admin/AdminAccountsPage.jsx"), "AdminAccountsPage");
const AdminSubscriptionPaymentsPage = lazyPage(() => import("./pages/admin/AdminSubscriptionPaymentsPage.jsx"), "AdminSubscriptionPaymentsPage");
const AdminBookingsPage = lazyPage(() => import("./pages/admin/AdminBookingsPage.jsx"), "AdminBookingsPage");
const AdminFeedbackPage = lazyPage(() => import("./pages/admin/AdminFeedbackPage.jsx"), "AdminFeedbackPage");
const AdminCaregiverApplicationsPage = lazyPage(() => import("./pages/admin/AdminCaregiverApplicationsPage.jsx"), "AdminCaregiverApplicationsPage");
const AdminCaregiverReviewPage = lazyPage(() => import("./pages/admin/AdminCaregiverReviewPage.jsx"), "AdminCaregiverReviewPage");

/*
 * Development-only component gallery at /__ui. `import.meta.glob` resolves to an
 * empty object when the file is absent, and the whole branch is removed from a
 * production build because `import.meta.env.DEV` is a compile-time constant.
 */
let DevKitchenSink = null;

if (import.meta.env.DEV) {
  const kitchenSinkModules = import.meta.glob("./pages/DevKitchenSink.jsx");
  const loadKitchenSink = kitchenSinkModules["./pages/DevKitchenSink.jsx"];

  if (loadKitchenSink) {
    DevKitchenSink = lazy(() => loadKitchenSink().then((module) => ({
      default: module.default || module.DevKitchenSink,
    })));
  }
}

// Most specific prefix first: the first entry whose path starts the pathname wins.
const PAGE_TITLES = [
  { path: "/caregiver/application-status", title: "Application status" },
  { path: "/caregiver/application", title: "Caregiver application" },
  { path: "/caregiver/groceries/new", title: "New essentials request" },
  { path: "/caregiver/wellness-reports/new", title: "New visit report" },
  { path: "/caregiver/doctor-visits", title: "Doctor visits" },
  { path: "/caregiver/groceries", title: "Essentials" },
  { path: "/caregiver/notifications", title: "Notifications" },
  { path: "/caregiver/wellness-reports", title: "Reports" },
  { path: "/caregiver/tasks", title: "Care tasks" },
  { path: "/caregiver/reviews", title: "Reviews" },
  { path: "/caregiver/profile", title: "Caregiver profile" },
  { path: "/caregiver/bookings", title: "Bookings" },
  { path: "/caregiver/dashboard", title: "Today" },
  { path: "/caregiver/signup", title: "Become a caregiver" },
  { path: "/doctor-appointments", title: "Doctor visits" },
  { path: "/wellness", title: "Health" },
  { path: "/care-tasks", title: "Care tasks" },
  { path: "/elderly-profiles/new", title: "Add a parent" },
  { path: "/elderly-profiles", title: "Parents" },
  { path: "/notifications", title: "Notifications" },
  { path: "/subscription", title: "Subscription" },
  { path: "/caregivers", title: "Caregivers" },
  { path: "/bookings", title: "Visits" },
  { path: "/groceries", title: "Essentials" },
  { path: "/dashboard", title: "Today" },
  { path: "/onboarding", title: "Welcome" },
  { path: "/account", title: "Account" },
  { path: "/signup", title: "Create a family account" },
  { path: "/login", title: "Sign in" },
  { path: "/forgot-password", title: "Forgot password" },
  { path: "/reset-password", title: "Reset password" },
  { path: "/verify-email", title: "Verify email" },
  { path: "/unauthorized", title: "Page not available" },
  { path: "/admin/caregivers", title: "Caregiver applications · Admin" },
  { path: "/admin/accounts", title: "Family accounts · Admin" },
  { path: "/admin/bookings", title: "Bookings · Admin" },
  { path: "/admin/payments", title: "Payments · Admin" },
  { path: "/admin/feedback", title: "Ratings & complaints · Admin" },
  { path: "/admin", title: "Overview · Admin" },
  { path: "/__ui", title: "Component gallery" },
];

/**
 * Finds the most specific readable title for the current route.
 * @param {string} pathname - Current React Router pathname.
 * @returns {string} Page title without the product suffix.
 * @sideEffects None.
 */
function getPageTitle(pathname) {
  if (pathname === "/") return "Care for a parent at home, from abroad";

  for (const page of PAGE_TITLES) {
    if (pathname === page.path || pathname.startsWith(page.path + "/")) {
      return page.title;
    }
  }

  return "ProbashiCare";
}

/**
 * Keeps route transitions understandable through titles and scroll position.
 * @returns {null} This behavior component renders no visible interface.
 * @sideEffects Updates the browser title and scrolls new pages to the top.
 */
function RouteExperience() {
  const location = useLocation();

  useEffect(() => {
    const pageTitle = getPageTitle(location.pathname);
    document.title = pageTitle === "ProbashiCare" ? pageTitle : `${pageTitle} | ProbashiCare`;
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: "auto",
    });
  }, [location.pathname]);

  return null;
}

/**
 * Shown while the code for a page outside the signed-in shell is loading
 * (public, authentication and bare-layout pages).
 * @returns {import("react").ReactElement} Quiet full-page placeholder.
 * @sideEffects None.
 */
function RouteFallback() {
  return (
    <div className="shell-route-fallback" role="status" aria-busy="true">
      <Spinner size="lg" />
      <span className="sr-only">Loading</span>
    </div>
  );
}

/**
 * Declares public and role-protected application routes.
 *
 * Guards (`ProtectedRoute`, `CaregiverApplicationRoute`) stay outside the layouts
 * and decide access; layouts only draw the frame and never redirect:
 *
 *   ProtectedRoute family
 *     BareLayout        /onboarding
 *     FamilyLayout      /elderly-profiles, /elderly-profiles/new, /account
 *       ProtectedRoute requireOnboarding   every other family route
 *   ProtectedRoute caregiver
 *     CaregiverApplicationRoute draft|rejected, submitted|suspended → BareLayout
 *     CaregiverApplicationRoute approved                            → CaregiverLayout
 *   ProtectedRoute admin → AdminLayout
 *
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Router route tree.
 * @sideEffects React Router may redirect based on route and session state.
 */
export default function App() {
  const location = useLocation();

  return (
    <>
      <RouteExperience />
      {/* Layout routes contain their own page errors; this one covers the public
          and authentication pages, which have no layout around them. */}
      <PageBoundary resetKey={location.pathname} variant="page">
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/signup" element={<SignupPage initialMode="family" />} />
          <Route path="/caregiver/signup" element={<SignupPage initialMode="caregiver" />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route element={<BareLayout />}>
            <Route path="/unauthorized" element={<UnauthorizedPage />} />
          </Route>

          <Route element={<ProtectedRoute roles={["family"]} />}>
            <Route element={<BareLayout />}>
              <Route path="/onboarding" element={<OnboardingPage />} />
            </Route>
            <Route element={<FamilyLayout />}>
              <Route path="/elderly-profiles/new" element={<CreateElderlyProfilePage />} />
              <Route path="/elderly-profiles" element={<ElderlyProfileListPage />} />
              <Route path="/account" element={<FamilyAccountPage />} />
              <Route element={<ProtectedRoute roles={["family"]} requireOnboarding />}>
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/caregivers" element={<CaregiverBrowsePage />} />
                <Route path="/bookings" element={<FamilyBookingsPage />} />
                <Route path="/groceries/:requestId?" element={<FamilyGroceriesPage />} />
                <Route path="/doctor-appointments" element={<DoctorAppointmentPlanner />} />
                <Route path="/subscription" element={<FamilySubscriptionPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/wellness" element={<FamilyWellnessHubPage />} />
                <Route path="/wellness/:profileId" element={<ElderlyWellnessPage />} />
                <Route path="/wellness/:profileId/reports/:reportId" element={<WellnessReportDetailPage />} />
                <Route path="/care-tasks" element={<FamilyCareTasksHubPage />} />
                <Route path="/care-tasks/:profileId" element={<ElderlyCareTasksPage />} />
                <Route path="/elderly-profiles/:profileId" element={<ElderlyProfileDetailPage />} />
                {/* Compatibility routes preserve old bookmarks. */}
                <Route path="/elderly-profiles/:profileId/care-tasks" element={<ElderlyCareTasksPage />} />
                <Route path="/elderly-profiles/:profileId/edit" element={<EditElderlyProfilePage />} />
                <Route path="/elderly-profiles/:profileId/wellness" element={<ElderlyWellnessPage />} />
                <Route path="/elderly-profiles/:profileId/wellness-reports/:reportId" element={<WellnessReportDetailPage />} />
              </Route>
            </Route>
          </Route>

          <Route element={<ProtectedRoute roles={["admin"]} />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminOverviewPage />} />
              <Route path="accounts" element={<AdminAccountsPage />} />
              <Route path="payments" element={<AdminSubscriptionPaymentsPage />} />
              <Route path="bookings" element={<AdminBookingsPage />} />
              <Route path="feedback" element={<AdminFeedbackPage />} />
              <Route path="caregivers" element={<AdminCaregiverApplicationsPage />} />
              <Route path="caregivers/:profileId" element={<AdminCaregiverReviewPage />} />
            </Route>
          </Route>

          <Route element={<ProtectedRoute roles={["caregiver"]} />}>
            <Route element={<CaregiverApplicationRoute allowedStatuses={["draft", "rejected"]} />}>
              <Route element={<BareLayout />}>
                <Route path="/caregiver/application" element={<CaregiverApplicationPage />} />
              </Route>
            </Route>
            <Route element={<CaregiverApplicationRoute allowedStatuses={["submitted", "suspended"]} />}>
              <Route element={<BareLayout />}>
                <Route path="/caregiver/application-status" element={<CaregiverApplicationStatusPage />} />
              </Route>
            </Route>
            <Route element={<CaregiverApplicationRoute allowedStatuses={["approved"]} />}>
              <Route element={<CaregiverLayout />}>
                <Route path="/caregiver/dashboard" element={<CaregiverDashboardPage />} />
                <Route path="/caregiver/tasks" element={<CaregiverTasksPage />} />
                <Route path="/caregiver/profile" element={<CaregiverProfilePage />} />
                <Route path="/caregiver/bookings" element={<CaregiverBookingsPage />} />
                <Route path="/caregiver/reviews" element={<CaregiverReviewsPage />} />
                <Route path="/caregiver/groceries/:requestId?" element={<CaregiverGroceriesPage />} />
                <Route path="/caregiver/groceries/new" element={<CreateGroceryRequestPage />} />
                <Route path="/caregiver/doctor-visits" element={<CaregiverDoctorVisits />} />
                <Route path="/caregiver/notifications" element={<NotificationsPage />} />
                <Route path="/caregiver/wellness-reports" element={<WellnessReportListPage />} />
                <Route path="/caregiver/wellness-reports/new" element={<WellnessReportEditorPage />} />
                <Route path="/caregiver/wellness-reports/:reportId/edit" element={<WellnessReportEditorPage />} />
                <Route path="/caregiver/wellness-reports/:reportId" element={<WellnessReportDetailPage />} />
              </Route>
            </Route>
          </Route>

          {DevKitchenSink && <Route path="/__ui" element={<DevKitchenSink />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      </PageBoundary>
    </>
  );
}
