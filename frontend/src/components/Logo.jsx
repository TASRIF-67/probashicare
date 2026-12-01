import { Link } from "react-router-dom";

/**
 * Renders the ProbashiCare wordmark as a home link: one line, Manrope at 700. There is no symbol and no two-line form (`stacked` is accepted for
 * older callers and ignored).
 * @param {{to?: string, stacked?: boolean, className?: string}} props - Link target (default "/"), the ignored `stacked` flag, and an optional class.
 * @returns {import("react").ReactElement} Linked wordmark.
 * @sideEffects Navigates through React Router when activated.
 */
// eslint-disable-next-line no-unused-vars
export function Logo({ to = "/", stacked = false, className = "" }) {
  return (
    <Link className={["logo", className].filter(Boolean).join(" ")} to={to} aria-label="ProbashiCare home">
      <span className="logo__word">ProbashiCare</span>
    </Link>
  );
}
