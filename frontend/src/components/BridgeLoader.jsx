import { Spinner } from "./ui/Spinner.jsx";

/**
 * Displays a plain "working" status line: a spinner and a message. Kept for
 * whole-page waits (session check, route change). For a list or page section
 * that is loading data use <LoadState>, which shows a skeleton and handles
 * error and empty.
 * @param {object} props - Component settings.
 * @param {string} [props.label="Loading"] - Loading message (also announced to screen readers).
 * @param {boolean} [props.compact=false] - Whether to use the smaller inline layout.
 * @returns {import("react").ReactElement} The loader.
 * @sideEffects Announces the current loading message to screen readers.
 */
export function BridgeLoader({
  label = "Loading",
  compact = false,
}) {
  return (
    <div
      className={compact ? "bridge-loader bridge-loader--compact" : "bridge-loader"}
      role="status"
      aria-live="polite"
    >
      <Spinner size={compact ? "sm" : "lg"} />
      <span className="bridge-loader__label">{label}</span>
    </div>
  );
}
