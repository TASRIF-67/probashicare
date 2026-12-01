import { Ellipsis } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTheme } from "../../context/ThemeContext.jsx";
import { CheckIcon } from "../Icons.jsx";
import { PopoverMenu } from "./PopoverMenu.jsx";
import { ShellBrand } from "./ShellBrand.jsx";
import { ShellLink } from "./ShellLink.jsx";
import { matchesPath } from "./navigation.js";

/**
 * The desktop (≥ 900 px) navigation column, light grey with a hairline on the
 * right: the one-line wordmark and role, the parent switcher, every destination as
 * an icon + label link in sentence-case groups (the current one on the teal tint),
 * then notifications and the account block. Theme and sign-out live in the account
 * menu.
 * @param {{roleLabel: string, homeTo: string, groups: Array<{label: string, items: object[]}>, switcher?: import("react").ReactNode, notifications?: import("react").ReactNode, user: {name?: string, email?: string}|null, account?: {to: string, label: string, match?: Array}|null, onSignOut: () => void}} props - Role label, destinations, optional slots, signed-in user and sign-out action.
 * @returns {import("react").ReactElement} Sidebar navigation.
 * @sideEffects Toggles the theme or ends the session from the account menu; scrolls the current destination into view inside the list.
 */
export function Sidebar({
  roleLabel,
  homeTo,
  groups,
  switcher = null,
  notifications = null,
  user,
  account = null,
  onSignOut,
}) {
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navRef = useRef(null);
  const name = user?.name || roleLabel;
  const accountLabel = `${roleLabel} account`;

  useEffect(() => {
    // On short screens the list scrolls; keep the current destination in view, also
    // when the list's own height changes (the parent switcher arriving, a window resize).
    const nav = navRef.current;

    if (!nav) return undefined;

    /**
     * Scrolls the list just far enough to show the current destination.
     * @returns {void}
     * @sideEffects May scroll the sidebar list.
     */
    function revealCurrent() {
      nav.querySelector("[aria-current='page']")?.scrollIntoView({ block: "nearest" });
    }

    revealCurrent();

    if (typeof ResizeObserver === "undefined") return undefined;

    const observer = new ResizeObserver(revealCurrent);
    observer.observe(nav);

    return () => observer.disconnect();
  }, [location.pathname]);

  const identity = (
    <>
      <span className="sidebar-account-name">{name}</span>
      <span className="sidebar-account-detail">{accountLabel}</span>
    </>
  );

  return (
    <aside className="shell-sidebar" aria-label={`${roleLabel} workspace`}>
      <div className="sidebar-header">
        <ShellBrand to={homeTo} roleLabel={roleLabel} />
      </div>

      {switcher && <div className="sidebar-switcher">{switcher}</div>}

      <nav className="sidebar-nav" aria-label="Main" ref={navRef}>
        {groups.map((group, index) => {
          const headingId = `sidebar-group-${index}`;

          return (
            <section
              className="sidebar-group"
              key={group.label || index}
              aria-labelledby={group.label ? headingId : undefined}
            >
              {group.label && <h2 className="sidebar-group-label" id={headingId}>{group.label}</h2>}
              <ul className="sidebar-list">
                {group.items.map((item) => {
                  const ItemIcon = item.icon;

                  return (
                    <li key={item.label}>
                      <ShellLink className="sidebar-link" item={item}>
                        {ItemIcon && <ItemIcon className="sidebar-link-icon" size={20} aria-hidden="true" />}
                        <span className="sidebar-link-label">{item.label}</span>
                        {item.count && (
                          <span className="shell-count" title={item.count.label}>
                            <span aria-hidden="true">{item.count.value}</span>
                            <span className="sr-only">, {item.count.label}</span>
                          </span>
                        )}
                      </ShellLink>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        {notifications}
        <div className="sidebar-account">
          {account ? (
            <Link
              className="sidebar-account-identity"
              to={account.to}
              aria-current={matchesPath(location.pathname, account.match) ? "page" : undefined}
              aria-label={`${name} — ${account.label.toLowerCase()}`}
            >
              {identity}
            </Link>
          ) : (
            <div className="sidebar-account-identity">{identity}</div>
          )}
          <PopoverMenu
            label="Account menu"
            triggerClassName="sidebar-account-toggle"
            placement="above-end"
            trigger={<Ellipsis size={20} aria-hidden="true" />}
          >
            {(close) => (
              <>
                {account && (
                  <Link
                    className="shell-menu-item"
                    role="menuitem"
                    to={account.to}
                    onClick={() => close(false)}
                  >
                    {account.label}
                  </Link>
                )}
                <button
                  className="shell-menu-item"
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={theme === "dark"}
                  onClick={toggleTheme}
                >
                  <span className="shell-menu-item-text">Dark theme</span>
                  {theme === "dark" && <CheckIcon size={18} aria-hidden="true" />}
                </button>
                <button
                  className="shell-menu-item"
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    close(false);
                    onSignOut();
                  }}
                >
                  Sign out
                </button>
              </>
            )}
          </PopoverMenu>
        </div>
      </div>
    </aside>
  );
}
