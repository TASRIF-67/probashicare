/**
 * The loading indicator: a light teal ring with a teal arc that grows, shrinks
 * and turns. Decorative — the surrounding element says what is loading
 * (role="status" plus visible or visually hidden text).
 *
 *   <Spinner />                 40 px, for a page or panel
 *   <Spinner size="lg" />       56 px, for a full-screen wait
 *   <Spinner size="sm" />       20 px, inline beside text
 *
 * @param {{size?: "sm"|"md"|"lg", className?: string}} props - Size and an optional class.
 * @returns {import("react").ReactElement} The spinner.
 * @sideEffects None.
 */
export function Spinner({ size = "md", className = "" }) {
  return (
    <span className={["loader", `loader--${size}`, className].filter(Boolean).join(" ")} aria-hidden="true">
      <svg className="loader__ring" viewBox="0 0 50 50" focusable="false">
        <circle className="loader__track" cx="25" cy="25" r="20" />
        <circle className="loader__arc" cx="25" cy="25" r="20" />
      </svg>
    </span>
  );
}
