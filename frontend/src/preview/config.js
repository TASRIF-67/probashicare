/**
 * Preview-mode constants.
 *
 * Everything under `src/preview/` is loaded only through the dynamic import in `main.jsx`
 * that sits behind the compile-time sample-data switch, so none of it reaches a normal
 * production build. Nothing in this folder looks at the Vite mode name.
 *
 * ─────────────────────────────── URL parameters ───────────────────────────────
 * Read once at startup, remembered for the browser tab, then removed from the address bar.
 * They combine freely, e.g. `/dashboard?previewRole=family&previewSlow=20000:/auth/me`.
 *
 * Persona
 *   previewRole=family|caregiver|admin|guest
 *   previewCaregiverStatus=approved|draft|submitted|rejected|suspended   (implies caregiver)
 *   previewScenario=default|empty|expired[,slowstart]                    (implies family)
 *       empty     brand-new family account: no profiles, no subscription
 *       expired   the main family account with Premium ended two days ago
 *       slowstart cold-start preset, see "Failures" below; may be given alone or after a
 *                 comma (`previewScenario=expired,slowstart`)
 *
 * Failures and latency (kept until "Reset data" or `previewReset=1`; giving a parameter
 * again replaces its earlier value, and `off` switches that one parameter off)
 *
 *   <target> is a substring of "METHOD /path" as the API sees it, without the base URL
 *   (a leading `/api` is ignored): `/auth/me`, `/bookings`, `POST /bookings`,
 *   `PATCH /grocery-requests`. `*` matches every request.
 *
 *   previewSlow=<ms>[:<target>][,<ms>[:<target>]…]
 *       Adds latency. Without a target it applies to every request.
 *       The adapter honours the request's Axios `timeout`: when the total delay reaches
 *       it, the request rejects exactly as Axios does — `code: "ECONNABORTED"`, message
 *       `timeout of 12000ms exceeded`, no `response` — and the handler never runs.
 *         previewSlow=2000                    every request takes 2 s longer
 *         previewSlow=20000:/auth/me          session restore never answers in time
 *         previewSlow=800,20000:/bookings     slow everywhere, bookings time out
 *
 *   previewFail=<target>[:<status>][,<target>[:<status>]…]
 *       Matching requests always fail. Without a status: a network error with no
 *       `response` (`code: "ERR_NETWORK"`, message `Network Error`), as when the server
 *       is unreachable. With a status (400–599): a response error in the API's standard
 *       `{ success: false, error: { message, details } }` envelope.
 *         previewFail=/bookings               bookings cannot be loaded (network)
 *         previewFail=/notifications:500      notifications answer 500
 *         previewFail=/auth/me:503,/caregivers
 *         previewFail=*                       the backend is unreachable
 *
 *   previewFailOnce=<target>[:<status>][,…]
 *       The first matching request fails (same shapes as previewFail), later ones succeed
 *       — for Retry buttons. Identical requests that start before that first failure has
 *       been delivered fail with it, so React StrictMode's doubled effects in development
 *       cannot let one copy through.
 *         previewFailOnce=/grocery-requests/family/mine
 *         previewFailOnce=/elderly-profiles:500
 *
 *   preview401=<n>
 *       After n successful requests the session counts as expired: every request that
 *       needs a session — `/auth/me` included — answers 401 "Your session is invalid or
 *       has expired." (the backend's own message). Public auth endpoints keep working and
 *       a successful sign-in ends the simulation. n counts every successful API response
 *       (in development StrictMode doubles the calls made on mount).
 *         preview401=0                        already expired when the page loads
 *         preview401=6                        expires shortly after the page has loaded
 *
 *   previewScenario=slowstart
 *       Cold start. The "backend" wakes 15 s after the first request of the tab; every
 *       request made before then is answered only at that moment. With the default 12 s
 *       client timeout the first `/auth/me` therefore times out and the next attempt
 *       succeeds (after the remaining ~3 s). One-shot: pass it again to re-arm.
 *
 * Chrome and housekeeping
 *   previewChrome=off|on   hide / show the dev control (dev server: removed entirely;
 *                          demo build: shrunk to a small corner label, never removed)
 *   previewPrompts=on      keep the dashboard's automatic "rate completed care" dialog
 *   previewReset=1         reseed the sample data and clear every failure setting
 */

export const PREVIEW_STORAGE_KEYS = {
  database: "probashicare-preview:db",
  session: "probashicare-preview:session",
  chrome: "probashicare-preview:chrome",
  faults: "probashicare-preview:faults",
  startPath: "probashicare-preview:start-path",
  collapsed: "probashicare-preview:control-collapsed",
};

/** Emails that pick a persona on the real login form. Any password is accepted. */
export const PERSONA_EMAILS = {
  family: "family@preview.example",
  caregiver: "caregiver@preview.example",
  admin: "admin@preview.example",
};

export const PREVIEW_ROLES = ["family", "caregiver", "admin", "guest"];
export const PREVIEW_CAREGIVER_STATUSES = ["approved", "draft", "submitted", "rejected", "suspended"];
export const PREVIEW_SCENARIOS = ["default", "empty", "expired"];

/** Value of `previewScenario` that arms the cold-start failure preset. */
export const PREVIEW_COLD_START_SCENARIO = "slowstart";

/** How long after the first request the cold-start "backend" takes to wake. */
export const PREVIEW_COLD_START_MS = 15000;

/** Query parameters consumed (and then removed from the address bar) at startup. */
export const PREVIEW_QUERY_PARAMETERS = [
  "previewRole",
  "previewCaregiverStatus",
  "previewScenario",
  "previewSlow",
  "previewFail",
  "previewFailOnce",
  "preview401",
  "previewChrome",
  "previewPrompts",
  "previewReset",
];

/**
 * Extra hostnames on which the sample-data layer may start.
 *
 * Preview mode always runs on `localhost`, `127.0.0.1`, `[::1]`, any `*.localhost` name,
 * `file:` pages and documents with an opaque origin (sandboxed frames). On every other
 * host `setupPreview()` refuses to start, so a demo bundle copied to a real domain by hand
 * cannot present sample data as a working site.
 *
 * This list exists for sandboxed demo hosts that are served from a real hostname. Add an
 * exact hostname (`demo-sandbox.example.net`) or a suffix starting with a dot
 * (`.sandbox.example.net`). Keep it empty unless such a host is deliberately set up.
 */
export const PREVIEW_ALLOWED_HOSTS = [];

/** Artificial latency window so loading states stay visible. */
export const PREVIEW_LATENCY_MS = { minimum: 150, maximum: 350 };

/** Bump when the seed shape changes so stale tab snapshots are discarded. */
export const PREVIEW_DATA_VERSION = 1;

/** A tab snapshot older than this is reseeded so relative dates stay fresh. */
export const PREVIEW_SNAPSHOT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
