import { Logo } from "../Logo.jsx";

/**
 * The one-line wordmark as it appears inside the signed-in shell. It links to the
 * role's own first screen (not the public home) and can carry the role as a plain
 * text label — the role is named in words, never by colour.
 * @param {{to: string, roleLabel?: string}} props - Home path and optional role label.
 * @returns {import("react").ReactElement} Wordmark link and role label.
 * @sideEffects Navigates through React Router when activated.
 */
export function ShellBrand({ to, roleLabel = "" }) {
  return (
    <div className="shell-brand">
      <Logo to={to} className="shell-brand-logo" />
      {roleLabel && <span className="shell-role">{roleLabel}</span>}
    </div>
  );
}
