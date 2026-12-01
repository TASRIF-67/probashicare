import { useEffect, useId, useRef, useState } from "react";

const MENU_ITEM_SELECTOR = "[role^='menuitem']:not([disabled])";

/**
 * A small button-triggered menu used by the shell (parent switcher, account block).
 * Follows the menu-button pattern: Enter/Space/ArrowDown opens and focuses the first
 * item, arrow keys move, Home/End jump, Escape closes and returns focus, Tab closes.
 * Children are given `close` so an item can dismiss the menu after acting; every
 * item must carry `role="menuitem"`, `"menuitemradio"` or `"menuitemcheckbox"`.
 * @param {{label: string, trigger: import("react").ReactNode, triggerClassName?: string, placement?: "below-start"|"below-end"|"above-start", children: (close: () => void) => import("react").ReactNode}} props - Accessible name, trigger content, placement and item renderer.
 * @returns {import("react").ReactElement} Trigger button and, while open, the menu.
 * @sideEffects Registers pointer and keyboard listeners while open; moves focus.
 */
export function PopoverMenu({
  label,
  trigger,
  triggerClassName = "icon-button",
  placement = "below-start",
  children,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!isOpen) return undefined;

    const firstItem = menuRef.current?.querySelector("[aria-checked='true']")
      || menuRef.current?.querySelector(MENU_ITEM_SELECTOR);
    firstItem?.focus();

    /**
     * Closes the menu after a pointer action outside it.
     * @param {PointerEvent} event - Browser pointer event.
     * @returns {void}
     * @sideEffects Updates menu state.
     */
    function handleOutsidePointer(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", handleOutsidePointer);

    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointer);
    };
  }, [isOpen]);

  /**
   * Closes the menu and optionally returns focus to its trigger.
   * @param {boolean} [restoreFocus=true] - Whether the trigger regains focus.
   * @returns {void}
   * @sideEffects Updates menu state and may move focus.
   */
  function close(restoreFocus = true) {
    setIsOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }

  /**
   * Handles roving focus and dismissal keys inside the menu.
   * @param {import("react").KeyboardEvent<HTMLDivElement>} event - Keyboard event from the menu.
   * @returns {void}
   * @sideEffects May move focus or close the menu.
   */
  function handleMenuKeyDown(event) {
    const items = Array.from(menuRef.current?.querySelectorAll(MENU_ITEM_SELECTOR) || []);
    const index = items.indexOf(document.activeElement);

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") {
      setIsOpen(false);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  }

  /**
   * Opens the menu from the keyboard with the arrow keys.
   * @param {import("react").KeyboardEvent<HTMLButtonElement>} event - Keyboard event from the trigger.
   * @returns {void}
   * @sideEffects May open the menu.
   */
  function handleTriggerKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setIsOpen(true);
    }
  }

  return (
    <div className="shell-menu" ref={rootRef}>
      <button
        ref={triggerRef}
        className={triggerClassName}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        onClick={() => setIsOpen((current) => !current)}
        onKeyDown={handleTriggerKeyDown}
      >
        {trigger}
      </button>
      {isOpen && (
        <div
          ref={menuRef}
          id={menuId}
          className="shell-menu-panel"
          data-placement={placement}
          role="menu"
          aria-label={label}
          onKeyDown={handleMenuKeyDown}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
