import { ShellBrand } from "./ShellBrand.jsx";

/**
 * The phone and tablet (< 900 px) top bar: the wordmark on the left; on the right
 * the parent switcher (family) and the notification bell. Nothing else — search,
 * theme and sign-out live elsewhere (More sheet). Roles without a switcher show
 * their role label beside the wordmark; for families the parent's name takes that room.
 * @param {{roleLabel?: string, homeTo: string, switcher?: import("react").ReactNode, notifications?: import("react").ReactNode}} props - Optional role label, home path and optional slots.
 * @returns {import("react").ReactElement} Compact top bar.
 * @sideEffects None.
 */
export function TopBar({ roleLabel = "", homeTo, switcher = null, notifications = null }) {
  return (
    <header className="shell-topbar">
      <ShellBrand to={homeTo} roleLabel={switcher ? "" : roleLabel} />
      <div className="topbar-actions">
        {switcher}
        {notifications}
      </div>
    </header>
  );
}
