import { Ellipsis } from "lucide-react";
import { ShellLink } from "./ShellLink.jsx";

/**
 * The phone tab bar: white, a hairline above, up to four destinations plus "More",
 * each an icon with its label always visible. The current tab is teal and bold and
 * carries `aria-current="page"`; the others are muted.
 * Used only by layouts.
 * @param {{items: Array<{to: string, label: string, icon: import("react").ComponentType<object>, match?: Array, count?: {value: number, label: string}|null}>, onMore?: () => void, moreExpanded?: boolean, moreCurrent?: boolean}} props - Tabs, the More action, and whether More is open or holds the current page.
 * @returns {import("react").ReactElement} Fixed bottom navigation.
 * @sideEffects Calls `onMore` when the More tab is activated.
 */
export function BottomTabs({ items, onMore, moreExpanded = false, moreCurrent = false }) {
  return (
    <nav className="shell-tabbar" aria-label="Primary">
      <ul className="tabbar-list">
        {items.map((item) => {
          const ItemIcon = item.icon;

          return (
            <li className="tabbar-item" key={item.label}>
              <ShellLink className="tabbar-tab" item={item}>
                <span className="tabbar-icon">
                  <ItemIcon size={22} aria-hidden="true" />
                  {item.count && (
                    <span className="shell-count tabbar-count">
                      <span aria-hidden="true">{item.count.value}</span>
                      <span className="sr-only">{item.count.label}, </span>
                    </span>
                  )}
                </span>
                <span className="tabbar-label">{item.label}</span>
              </ShellLink>
            </li>
          );
        })}
        {onMore && (
          <li className="tabbar-item">
            <button
              className="tabbar-tab"
              type="button"
              aria-haspopup="dialog"
              aria-expanded={moreExpanded}
              aria-current={moreCurrent ? "true" : undefined}
              onClick={onMore}
            >
              <span className="tabbar-icon"><Ellipsis size={22} aria-hidden="true" /></span>
              <span className="tabbar-label">More</span>
            </button>
          </li>
        )}
      </ul>
    </nav>
  );
}
