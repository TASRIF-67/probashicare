import {
  CreditCard,
  HeartHandshake,
  House,
  LayoutDashboard,
  UserRoundPlus,
} from "lucide-react";
import {
  BriefcaseIcon,
  CalendarIcon,
  CareTasksIcon,
  ClipboardListIcon,
  FileTextIcon,
  HeartPulseIcon,
  MoneyIcon,
  ShoppingBasketIcon,
  StarIcon,
  StethoscopeIcon,
  UserIcon,
  UsersIcon,
} from "../Icons.jsx";

/*
 * One navigation model per role, shared by the desktop sidebar, the phone tab bar
 * and the More sheet. Every destination is an existing route path — nothing here
 * changes a URL. An item is `{ to, label, icon, match, count? }`; `match` decides
 * when the item carries `aria-current="page"`.
 *
 * A `match` entry is a path prefix (matched on a segment boundary), a RegExp, or a
 * predicate `(pathname) => boolean`.
 */

/**
 * Tests a pathname against an item's match rules.
 * @param {string} pathname - Current pathname.
 * @param {Array<string|RegExp|((pathname: string) => boolean)>} [rules] - Match rules.
 * @returns {boolean} True when any rule matches.
 * @sideEffects None.
 */
export function matchesPath(pathname, rules = []) {
  for (const rule of rules) {
    if (typeof rule === "string") {
      if (pathname === rule || pathname.startsWith(rule + "/")) return true;
    } else if (rule instanceof RegExp) {
      if (rule.test(pathname)) return true;
    } else if (typeof rule === "function" && rule(pathname)) {
      return true;
    }
  }

  return false;
}

/**
 * Tells whether any item in a list matches the current page.
 * @param {string} pathname - Current pathname.
 * @param {Array<{match?: Array<string|RegExp|Function>}>} items - Navigation items.
 * @returns {boolean} True when one of them is the current page.
 * @sideEffects None.
 */
export function containsCurrentPage(pathname, items) {
  return items.some((item) => matchesPath(pathname, item.match));
}

// Compatibility routes keep a parent's care tasks and wellness under /elderly-profiles/:id/…
const LEGACY_CARE_TASKS = /^\/elderly-profiles\/[^/]+\/care-tasks(?:\/|$)/;
const LEGACY_WELLNESS = /^\/elderly-profiles\/[^/]+\/wellness(?:-reports)?(?:\/|$)/;
const ADD_PARENT = "/elderly-profiles/new";

/**
 * Matches the parents list and a parent's own profile, but not the features that
 * merely live under the same path prefix.
 * @param {string} pathname - Current pathname.
 * @returns {boolean} True on the profile list, a profile, or its edit page.
 * @sideEffects None.
 */
function isParentsPage(pathname) {
  if (pathname !== "/elderly-profiles" && !pathname.startsWith("/elderly-profiles/")) return false;
  if (pathname === ADD_PARENT) return false;
  return !LEGACY_CARE_TASKS.test(pathname) && !LEGACY_WELLNESS.test(pathname);
}

/**
 * Builds the family navigation for the parent currently in focus.
 * Health and Care tasks open on that parent; with no parent they fall back to the hub.
 * @param {string} [profileId] - Current parent's id from RecipientContext.
 * @returns {{groups: Array<{label: string, items: object[]}>, tabs: object[], more: object[], sections: Array<{label: string, items: object[]}>, account: object}} Sidebar groups, phone tabs, More-sheet links, phone sub-tab sets and the account destination.
 * @sideEffects None.
 */
export function getFamilyNavigation(profileId) {
  const wellnessPath = profileId ? `/wellness/${profileId}` : "/wellness";
  const careTasksPath = profileId ? `/care-tasks/${profileId}` : "/care-tasks";

  const today = { to: "/dashboard", label: "Today", icon: House, match: ["/dashboard"] };
  const visits = { to: "/bookings", label: "Visits", icon: CalendarIcon, match: ["/bookings"] };
  const caregivers = { to: "/caregivers", label: "Caregivers", icon: UsersIcon, match: ["/caregivers"] };
  const careTasks = { to: careTasksPath, label: "Care tasks", icon: CareTasksIcon, match: ["/care-tasks", LEGACY_CARE_TASKS] };
  const wellness = { to: wellnessPath, label: "Wellness", icon: HeartPulseIcon, match: ["/wellness", LEGACY_WELLNESS] };
  const doctorVisits = { to: "/doctor-appointments", label: "Doctor visits", icon: StethoscopeIcon, match: ["/doctor-appointments"] };
  const essentials = { to: "/groceries", label: "Essentials", icon: ShoppingBasketIcon, match: ["/groceries"] };
  const parents = { to: "/elderly-profiles", label: "Parents", icon: HeartHandshake, match: [isParentsPage] };
  const addParent = { to: ADD_PARENT, label: "Add a parent", icon: UserRoundPlus, match: [(pathname) => pathname === ADD_PARENT] };
  const subscription = { to: "/subscription", label: "Subscription", icon: CreditCard, match: ["/subscription"] };
  const account = { to: "/account", label: "Account", icon: UserIcon, match: ["/account"] };

  return {
    groups: [
      { label: "Care", items: [today, visits, caregivers, careTasks] },
      { label: "Health", items: [wellness, doctorVisits, essentials] },
      { label: "Account", items: [{ ...parents, match: [isParentsPage, (pathname) => pathname === ADD_PARENT] }, subscription] },
    ],
    tabs: [
      today,
      { ...visits, match: [...visits.match, ...caregivers.match, ...careTasks.match] },
      { ...wellness, label: "Health", match: [...wellness.match, ...doctorVisits.match] },
      essentials,
    ],
    more: [parents, addParent, subscription, account],
    // Phone sub-tabs: the destinations that share one bottom tab. The layout shows
    // the matching set under the top bar; each sub-tab is an ordinary route.
    sections: [
      {
        label: "Visits",
        items: [{ ...visits, label: "Schedule" }, caregivers, careTasks],
      },
      {
        label: "Health",
        items: [{ ...wellness, label: "Reports" }, doctorVisits],
      },
    ],
    account,
  };
}

/**
 * Builds the caregiver navigation (approved caregivers only; the application pages use the bare layout).
 * @returns {{groups: Array<{label: string, items: object[]}>, tabs: object[], more: object[], account: object}} Sidebar groups, phone tabs, More-sheet links and the account destination.
 * @sideEffects None.
 */
export function getCaregiverNavigation() {
  const today = { to: "/caregiver/dashboard", label: "Today", icon: House, match: ["/caregiver/dashboard"] };
  const bookings = { to: "/caregiver/bookings", label: "Bookings", icon: CalendarIcon, match: ["/caregiver/bookings"] };
  const careTasks = { to: "/caregiver/tasks", label: "Care tasks", icon: CareTasksIcon, match: ["/caregiver/tasks"] };
  const reports = { to: "/caregiver/wellness-reports", label: "Reports", icon: FileTextIcon, match: ["/caregiver/wellness-reports"] };
  const doctorVisits = { to: "/caregiver/doctor-visits", label: "Doctor visits", icon: StethoscopeIcon, match: ["/caregiver/doctor-visits"] };
  const essentials = { to: "/caregiver/groceries", label: "Essentials", icon: ShoppingBasketIcon, match: ["/caregiver/groceries"] };
  const reviews = { to: "/caregiver/reviews", label: "Reviews", icon: StarIcon, match: ["/caregiver/reviews"] };
  const profile = { to: "/caregiver/profile", label: "Profile", icon: UserIcon, match: ["/caregiver/profile"] };

  return {
    groups: [
      { label: "Care", items: [today, bookings, careTasks, reports] },
      { label: "Requests", items: [doctorVisits, essentials] },
      { label: "Account", items: [reviews, profile] },
    ],
    // Tasks open from Today and from a booking, so the checklist page keeps Today lit.
    tabs: [
      { ...today, match: [...today.match, ...careTasks.match] },
      bookings,
      reports,
    ],
    more: [essentials, doctorVisits, reviews, profile],
    account: profile,
  };
}

/**
 * Builds the admin navigation.
 * @param {number|null} pendingApplications - Submitted caregiver applications awaiting review, or null when unknown.
 * @returns {{groups: Array<{label: string, items: object[]}>, tabs: object[], more: object[], account: null}} Sidebar groups, phone tabs and More-sheet links.
 * @sideEffects None.
 */
export function getAdminNavigation(pendingApplications) {
  const count = Number.isFinite(pendingApplications) && pendingApplications > 0
    ? { value: pendingApplications, label: `${pendingApplications} awaiting review` }
    : null;

  const overview = { to: "/admin", label: "Overview", icon: LayoutDashboard, match: [(pathname) => pathname === "/admin" || pathname === "/admin/"] };
  const applications = { to: "/admin/caregivers", label: "Caregiver applications", icon: BriefcaseIcon, match: ["/admin/caregivers"], count };
  const accounts = { to: "/admin/accounts", label: "Family accounts", icon: UsersIcon, match: ["/admin/accounts"] };
  const bookings = { to: "/admin/bookings", label: "Bookings", icon: ClipboardListIcon, match: ["/admin/bookings"] };
  const payments = { to: "/admin/payments", label: "Payments", icon: MoneyIcon, match: ["/admin/payments"] };
  const feedback = { to: "/admin/feedback", label: "Ratings & complaints", icon: StarIcon, match: ["/admin/feedback"] };

  return {
    groups: [
      { label: "", items: [overview, applications, accounts, bookings, payments, feedback] },
    ],
    tabs: [
      overview,
      { ...applications, label: "Applications" },
      { ...accounts, label: "Accounts" },
    ],
    more: [bookings, payments, feedback],
    account: null,
  };
}

/**
 * Phone routes that are full-screen forms: the tab bar is hidden there so the
 * form's own actions own the bottom edge. Patterns use React Router path syntax.
 * Never add Today or a checklist to this list.
 */
export const FULL_SCREEN_FORM_ROUTES = [
  "/caregiver/wellness-reports/new",
  "/caregiver/wellness-reports/:reportId/edit",
  "/caregiver/groceries/new",
  "/elderly-profiles/new",
];
