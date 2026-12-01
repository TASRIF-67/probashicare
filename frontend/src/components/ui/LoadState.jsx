import { getErrorMessage } from "../../lib/format.js";
import { AlertIcon } from "../Icons.jsx";

/**
 * Placeholder rows shaped like a list: a title line and a shorter second line.
 * @param {{count?: number}} props - Number of rows (default 3).
 * @returns {import("react").ReactElement} Skeleton rows.
 * @sideEffects None.
 */
export function SkeletonRows({ count = 3 }) {
  return (
    <div>
      {Array.from({ length: count }, (_, index) => (
        <div className="skeleton-row" key={index}>
          <div className="skeleton-row__main">
            <span className="skeleton skeleton--text" style={{ "--skeleton-width": index % 2 ? "46%" : "58%" }} />
            <span className="skeleton skeleton--text" style={{ "--skeleton-width": index % 2 ? "30%" : "36%" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Placeholder for a paragraph of text.
 * @param {{lines?: number}} props - Number of lines (default 3).
 * @returns {import("react").ReactElement} Skeleton lines.
 * @sideEffects None.
 */
export function SkeletonText({ lines = 3 }) {
  return (
    <div className="skeleton-lines">
      {Array.from({ length: lines }, (_, index) => (
        <span
          className="skeleton skeleton--text"
          key={index}
          style={{ "--skeleton-width": index === lines - 1 ? "62%" : "100%" }}
        />
      ))}
    </div>
  );
}

/**
 * Renders the one asynchronous-state pattern: skeleton → error with Retry →
 * empty (only after a successful empty response) → content.
 *
 *   const visits = useAsync(() => listBookings(), []);
 *   <LoadState
 *     status={visits.status}
 *     error={visits.error}
 *     onRetry={visits.reload}
 *     empty={{ title: "No visits booked yet", body: "Visits you book appear here.", action: <Link className="button button--primary" to="/caregivers">Find a caregiver</Link> }}
 *   >
 *     {() => <VisitList items={visits.data} />}
 *   </LoadState>
 *
 * A failed or in-flight request never renders as "nothing here" or as zeros.
 * `children` may be a function, called only when the status is "ready", so it
 * can read data without null checks.
 *
 * @param {{status: "loading"|"error"|"empty"|"ready", error?: unknown, onRetry?: () => void, empty?: {title: import("react").ReactNode, body?: import("react").ReactNode, action?: import("react").ReactNode}, skeleton?: import("react").ReactNode, errorTitle?: string, loadingLabel?: string, className?: string, children?: import("react").ReactNode|(() => import("react").ReactNode)}} props - Current status, the error (string, Error or axios error — the server's message is shown), a retry handler, the empty-state copy, and a skeleton shaped like the content (default: three list rows).
 * @returns {import("react").ReactElement|null} The matching state, or the children.
 * @sideEffects Calls `onRetry` when Retry is pressed.
 */
export function LoadState({
  status,
  error,
  onRetry,
  empty,
  skeleton,
  errorTitle = "This did not load",
  loadingLabel = "Loading",
  className = "",
  children,
}) {
  if (status === "loading") {
    return (
      <div className={["state", "state--loading", className].filter(Boolean).join(" ")} role="status" aria-busy="true">
        <span className="sr-only">{loadingLabel}</span>
        <div aria-hidden="true">{skeleton || <SkeletonRows />}</div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className={["state", "state--error", className].filter(Boolean).join(" ")} role="alert">
        <p className="state__title">
          <AlertIcon size={20} aria-hidden="true" />
          {errorTitle}
        </p>
        <p className="state__body">
          {getErrorMessage(error, "We could not reach the server. Nothing has been lost.")}
        </p>
        {onRetry && (
          <div className="state__action">
            <button type="button" className="button button--secondary" onClick={() => onRetry()}>
              Try again
            </button>
          </div>
        )}
      </div>
    );
  }

  if (status === "empty") {
    return (
      <div className={["state", "state--empty", className].filter(Boolean).join(" ")}>
        <p className="state__title">{empty?.title || "Nothing here yet"}</p>
        {empty?.body && <p className="state__body">{empty.body}</p>}
        {empty?.action && <div className="state__action">{empty.action}</div>}
      </div>
    );
  }

  return typeof children === "function" ? children() : children ?? null;
}
