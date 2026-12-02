import { ThemeToggle } from "../ThemeToggle.jsx";
import { ShellBrand } from "./ShellBrand.jsx";

/**
 * The phone and tablet (< 900 px) top bar: the wordmark on the left; on the right
 * the parent switcher (family), the notification bell and the theme switch.
 * Sign-out lives in the More sheet. Roles without a switcher show
 * their role label beside the wordmark; for families the parent's name takes that room,
 * and below 560 px the logo drops to its symbol so the name is not cut short.
 * @param {{roleLabel?: string, homeTo: string, switcher?: import("react").ReactNode, notifications?: import("react").ReactNode}} props - Optional role label, home path and optional slots.
 * @returns {import("react").ReactElement} Compact top bar.
 * @sideEffects None.
 */
export function TopBar({ roleLabel = "", homeTo, switcher = null, notifications = null }) {
  return (
    <header className={switcher ? "shell-topbar shell-topbar--switcher" : "shell-topbar"}>
      <ShellBrand to={homeTo} roleLabel={switcher ? "" : roleLabel} />
      <div className="topbar-actions">
        {switcher}
        {notifications}
        <ThemeToggle />
      </div>
    </header>
  );
}
