import { useTheme } from "../../context/ThemeContext.jsx";
import { LogOutIcon, MoonIcon } from "../Icons.jsx";
import { Modal } from "../Modal.jsx";
import { ShellLink } from "./ShellLink.jsx";

/**
 * The phone "More" sheet: the destinations that do not have a tab (icon + label,
 * like the sidebar), then the theme switch and sign-out, then who is signed in.
 * The current destination carries the same teal tint as the sidebar's current link. Rendered through the shared Modal as a bottom sheet,
 * which traps focus and closes on Escape or a backdrop tap.
 * @param {{isOpen: boolean, onClose: () => void, items: Array<{to: string, label: string, icon?: import("react").ComponentType<object>, match?: Array}>, user: {name?: string, email?: string}|null, accountLabel?: string, onSignOut: () => void}} props - Sheet state, links, signed-in user, the "Family account"-style line and the sign-out action.
 * @returns {import("react").ReactElement} Bottom sheet.
 * @sideEffects Toggles the theme or ends the session.
 */
export function MoreSheet({ isOpen, onClose, items, user, accountLabel = "", onSignOut }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <Modal isOpen={isOpen} title="More" variant="sheet" onClose={onClose}>
      <div className="shell-more">
        <nav aria-label="More destinations">
          <ul className="shell-more-list">
            {items.map((item) => {
              const ItemIcon = item.icon;

              return (
                <li key={item.label}>
                  {/* The open sheet owns the top history entry (Back closes it), so a
                      destination chosen here replaces that entry instead of stacking on it. */}
                  <ShellLink className="shell-more-item" item={item} onClick={onClose} replace>
                    {ItemIcon && <ItemIcon className="shell-more-icon" size={20} aria-hidden="true" />}
                    <span className="shell-more-label">{item.label}</span>
                  </ShellLink>
                </li>
              );
            })}
          </ul>
        </nav>
        <ul className="shell-more-list">
          <li>
            <button
              className="shell-more-item"
              type="button"
              aria-pressed={isDark}
              onClick={toggleTheme}
            >
              <MoonIcon className="shell-more-icon" size={20} aria-hidden="true" />
              <span className="shell-more-label">Dark theme</span>
              <span className="shell-more-value" aria-hidden="true">{isDark ? "On" : "Off"}</span>
            </button>
          </li>
          <li>
            <button
              className="shell-more-item"
              type="button"
              onClick={() => {
                onClose();
                onSignOut();
              }}
            >
              <LogOutIcon className="shell-more-icon" size={20} aria-hidden="true" />
              <span className="shell-more-label">Sign out</span>
            </button>
          </li>
        </ul>
        {user && (
          <p className="shell-more-identity">
            <span className="shell-more-identity-name">{user.name || user.email}</span>
            {accountLabel && <span>{accountLabel}</span>}
          </p>
        )}
      </div>
    </Modal>
  );
}
