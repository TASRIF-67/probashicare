import { Link, useLocation } from "react-router-dom";
import { BellIcon } from "../Icons.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useNotifications } from "../../context/NotificationContext.jsx";

/**
 * Formats an unread count for a small badge.
 * @param {number} count - Unread notifications.
 * @returns {string} Count capped at "99+".
 * @sideEffects None.
 */
function formatCount(count) {
  return count > 99 ? "99+" : String(count);
}

/**
 * Links to the notification centre and shows the shared unread count as a teal
 * pill with white numerals.
 * One tap from anywhere: an icon button in the phone top bar (`variant="icon"`) or
 * an icon + label link in the desktop sidebar (`variant="row"`). The list itself lives on
 * the notifications page, where each item has its own address.
 * @param {{variant?: "icon"|"row"}} props - Presentation.
 * @returns {import("react").ReactElement} Notification link with unread count.
 * @sideEffects None; the count is polled by NotificationContext.
 */
export function NotificationBell({ variant = "icon" }) {
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const location = useLocation();
  const path = user?.role === "caregiver" ? "/caregiver/notifications" : "/notifications";
  const isCurrent = location.pathname === path;
  const hasUnread = unreadCount > 0;
  const accessibleName = hasUnread ? `Notifications, ${unreadCount} unread` : "Notifications";

  if (variant === "row") {
    return (
      <Link
        className="sidebar-link"
        to={path}
        aria-current={isCurrent ? "page" : undefined}
        aria-label={accessibleName}
      >
        <BellIcon className="sidebar-link-icon" size={20} aria-hidden="true" />
        <span className="sidebar-link-label">Notifications</span>
        {hasUnread && (
          <span className="shell-count" aria-hidden="true">{formatCount(unreadCount)}</span>
        )}
      </Link>
    );
  }

  return (
    <Link
      className="topbar-bell"
      to={path}
      aria-current={isCurrent ? "page" : undefined}
      aria-label={accessibleName}
    >
      <BellIcon size={22} aria-hidden="true" />
      {hasUnread && (
        <span className="shell-count topbar-bell-count" aria-hidden="true">{formatCount(unreadCount)}</span>
      )}
    </Link>
  );
}
