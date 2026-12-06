import { LogOutIcon } from "../Icons.jsx";
import { Modal } from "../Modal.jsx";
import { ShellLink } from "./ShellLink.jsx";

/**
 * The phone "More" sheet: the destinations that do not have a tab (icon + label,
 * like the sidebar), then sign-out, then who is signed in. The theme switch is in
 * the top bar.
 * The current destination carries the same teal tint as the sidebar's current link. Rendered through the shared Modal as a bottom sheet,
 * which traps focus and closes on Escape or a backdrop tap.
 * @param {{isOpen: boolean, onClose: () => void, items: Array<{to: string, label: string, icon?: import("react").ComponentType<object>, match?: Array}>, user: {name?: string, email?: string}|null, accountLabel?: string, onSignOut: () => void}} props - Sheet state, links, signed-in user, the "Family account"-style line and the sign-out action.
 * @returns {import("react").ReactElement} Bottom sheet.
 * @sideEffects Ends the session from Sign out.
 */
export function MoreSheet({ isOpen, onClose, items, user, accountLabel = "", accountBadge = null, onSignOut }) {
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
            {accountBadge}
          </p>
        )}
      </div>
    </Modal>
  );
}
