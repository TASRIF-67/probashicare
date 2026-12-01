import { Link, useLocation } from "react-router-dom";
import { matchesPath } from "./navigation.js";

/**
 * A navigation link whose current state comes from the item's own `match` rules
 * (so `/caregivers` can light "Visits") and is exposed as `aria-current="page"`.
 * @param {{item: {to: string, match?: Array<string|RegExp|Function>}, className: string, children: import("react").ReactNode, onClick?: () => void, replace?: boolean}} props - Navigation item, class, content and whether the navigation replaces the current history entry.
 * @returns {import("react").ReactElement} Router link.
 * @sideEffects Navigates through React Router when activated.
 */
export function ShellLink({ item, className, children, onClick, replace = false }) {
  const location = useLocation();
  const isCurrent = matchesPath(location.pathname, item.match);

  return (
    <Link
      className={className}
      to={item.to}
      replace={replace}
      aria-current={isCurrent ? "page" : undefined}
      onClick={onClick}
    >
      {children}
    </Link>
  );
}
