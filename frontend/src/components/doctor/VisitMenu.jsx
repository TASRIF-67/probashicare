import { useEffect, useId, useRef, useState } from "react";
import { MoreIcon } from "../Icons.jsx";

/**
 * A small overflow menu for the less common actions on a doctor visit.
 * Follows the menu-button pattern: Enter, Space or ArrowDown opens it, arrow
 * keys move, Escape closes and returns focus to the button.
 * @param {{label: string, items: Array<{id: string, label: string, onSelect: () => void, tone?: "danger", disabled?: boolean}>, disabled?: boolean}} props - Accessible name and the menu entries.
 * @returns {import("react").ReactElement|null} Menu button and its panel, or nothing without entries.
 * @sideEffects Listens for outside presses and Escape while open; calls the chosen entry's `onSelect`.
 */
export function VisitMenu({ label, items, disabled = false }) {
  const [isOpen, setIsOpen] = useState(false);
  const [placement, setPlacement] = useState({ block: "below", inline: "start" });
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    function handlePointerDown(event) {
      if (!rootRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.stopPropagation();
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    panelRef.current?.querySelector("[role='menuitem']:not([disabled])")?.focus();

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  if (!items || items.length === 0) {
    return null;
  }

  /**
   * Opens the panel on the side of the button that has room for it, so it is
   * never cut off by the bottom of the screen, the tab bar or the right edge.
   * @returns {void}
   * @sideEffects Measures the button and updates state.
   */
  function openMenu() {
    const rect = buttonRef.current?.getBoundingClientRect();

    if (rect) {
      const rootStyle = window.getComputedStyle(document.documentElement);
      const rem = Number.parseFloat(rootStyle.fontSize) || 16;
      const panelHeight = items.length * 3 * rem + rem;
      const panelWidth = 13 * rem;
      const spaceBelow = window.innerHeight - rect.bottom - 5 * rem;

      setPlacement({
        block: spaceBelow < panelHeight && rect.top > panelHeight ? "above" : "below",
        inline: rect.left + panelWidth > window.innerWidth - rem ? "end" : "start",
      });
    }

    setIsOpen(true);
  }

  function moveFocus(event) {
    if (event.key === "Tab") {
      // Tabbing away leaves the menu; it must not stay open behind the focus.
      setIsOpen(false);
      return;
    }

    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      return;
    }

    event.preventDefault();
    const entries = Array.from(panelRef.current?.querySelectorAll("[role='menuitem']:not([disabled])") || []);

    if (entries.length === 0) {
      return;
    }

    const index = entries.indexOf(document.activeElement);
    let next = 0;

    if (event.key === "ArrowDown") next = (index + 1) % entries.length;
    else if (event.key === "ArrowUp") next = (index - 1 + entries.length) % entries.length;
    else if (event.key === "End") next = entries.length - 1;

    entries[next].focus();
  }

  return (
    <div className="doctor-menu" ref={rootRef}>
      <button
        type="button"
        className="icon-button"
        ref={buttonRef}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        disabled={disabled}
        onClick={() => (isOpen ? setIsOpen(false) : openMenu())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !isOpen) {
            event.preventDefault();
            openMenu();
          }
        }}
      >
        <MoreIcon size={20} aria-hidden="true" />
      </button>
      {isOpen && (
        <div
          className="doctor-menu__panel"
          id={menuId}
          role="menu"
          aria-label={label}
          data-block={placement.block}
          data-inline={placement.inline}
          ref={panelRef}
          onKeyDown={moveFocus}
        >
          {items.map((item) => (
            <button
              type="button"
              role="menuitem"
              className="doctor-menu__item"
              data-tone={item.tone}
              disabled={item.disabled}
              key={item.id}
              onClick={() => {
                setIsOpen(false);
                buttonRef.current?.focus();
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
