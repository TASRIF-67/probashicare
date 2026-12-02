import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import { Button } from "../Button.jsx";
import { ShellBrand } from "./ShellBrand.jsx";
import { Spinner } from "../ui/Spinner.jsx";

const SLOW_RESTORE_MS = 4000;

/**
 * Picks the words for the current session state.
 * @param {"loading"|"unreachable"} status - Session status from AuthContext.
 * @param {{failure: string|null, isRetrying: boolean, willRetry: boolean}} connection - Connection detail from AuthContext.
 * @param {boolean} isSlow - Whether the first request has been pending for a while.
 * @returns {{title: string, body: string, busy: boolean}} Heading, explanation and whether work is in progress.
 * @sideEffects None.
 */
function describe(status, connection, isSlow) {
  if (status === "loading") {
    return isSlow
      ? { title: "Waking the server…", body: "This can take up to a minute after a quiet spell.", busy: true }
      : { title: "Restoring your session", body: "", busy: true };
  }

  if (connection.failure === "offline") {
    return {
      title: "You're offline",
      body: "We'll try again as soon as your connection is back. Nothing you entered has been lost.",
      busy: false,
    };
  }

  if (connection.willRetry || connection.isRetrying) {
    return {
      title: "Waking the server…",
      body: "This can take up to a minute after a quiet spell. You have not been signed out.",
      busy: true,
    };
  }

  return {
    title: "Can't reach the server",
    body: "You have not been signed out. Check your connection, then try again.",
    busy: false,
  };
}

/**
 * The calm full-page state shown by the route guard while the session is being
 * restored or the server cannot be reached. It never redirects: a slow or sleeping
 * backend must not look like "you are signed out".
 * @param {void} _unused - This component accepts no props.
 * @returns {import("react").ReactElement} Full-page session status with a retry action.
 * @sideEffects Starts a timer to soften the wording after a few seconds; Retry calls `/auth/me`.
 */
export function SessionStatusScreen() {
  const { status, connection, retry } = useAuth();
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (status !== "loading") return undefined;

    const timerId = window.setTimeout(() => setIsSlow(true), SLOW_RESTORE_MS);
    return () => window.clearTimeout(timerId);
  }, [status]);

  const { title, body, busy } = describe(status, connection, isSlow);
  const canRetry = status === "unreachable";

  return (
    <main className="shell-status" id="main" tabIndex={-1}>
      <div className={busy ? "shell-status-panel shell-status-panel--busy" : "shell-status-panel"}>
        <ShellBrand to="/" />
        <div className="shell-status-body" role="status" aria-live="polite">
          {busy && <Spinner size="lg" className="shell-status-spinner" />}
          <h1 className="shell-status-title">{title}</h1>
          {body && <p className="shell-status-text">{body}</p>}
        </div>
        {canRetry && (
          <Button
            type="button"
            variant={busy ? "secondary" : "primary"}
            isLoading={connection.isRetrying}
            onClick={retry}
          >
            {busy ? "Try now" : "Retry"}
          </Button>
        )}
      </div>
    </main>
  );
}
