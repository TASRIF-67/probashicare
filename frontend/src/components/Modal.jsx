import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CloseIcon } from "./Icons.jsx";

const FOCUSABLE_ELEMENT_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

const FIELD_SELECTOR = [
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
].join(",");

const HISTORY_KEY = "__pcModal";

let openModalCount = 0;

/**
 * Lists the elements inside a container that can take keyboard focus and are visible.
 * @param {HTMLElement|null} container - Element to search.
 * @returns {HTMLElement[]} Focusable descendants in DOM order.
 */
function getFocusable(container) {
  if (!container) {
    return [];
  }

  return Array.from(container.querySelectorAll(FOCUSABLE_ELEMENT_SELECTOR)).filter(
    (element) => element.getClientRects().length > 0,
  );
}

/**
 * Displays focused content over the current view, in a portal on `document.body`.
 *
 * - `variant="dialog"` (default): a centred dialog at every width — confirmations
 *   and short content.
 * - `variant="sheet"`: a bottom sheet below 600 px and a centred dialog above —
 *   use it for forms.
 * - `dirty`: when true, the close button, a backdrop click, Escape and the
 *   browser Back button ask "Discard changes?" instead of closing. Pass
 *   `dirty={formHasUnsavedInput}`. A "Cancel" button of your own that calls
 *   `onClose` directly is not guarded — call the render-prop `requestClose`
 *   instead if it should be.
 * - Focus moves to the element marked `autoFocus` / `data-autofocus`, else to
 *   the first field, else to the first control in the body; Tab is trapped;
 *   focus returns to the opener on close. Body scroll is locked.
 * - Browser Back closes the modal instead of leaving the page.
 *
 * `children` may be a function: `({ requestClose }) => …`.
 *
 * @param {{isOpen: boolean, title: import("react").ReactNode, className?: string, children: import("react").ReactNode|((api: {requestClose: () => void}) => import("react").ReactNode), onClose: () => void, variant?: "dialog"|"sheet", dirty?: boolean, footer?: import("react").ReactNode, role?: "dialog"|"alertdialog", closeLabel?: string, hideClose?: boolean}} props - Modal state, title, optional class for the panel, content, close action, and the additions above. `footer` pins an action row below the scrolling body.
 * @returns {import("react").ReactElement|null} Dialog overlay when open.
 * @sideEffects Portals into document.body; locks body scroll; sets `data-modal-open` on `<html>` while open; listens for keydown and popstate; pushes one history entry while open.
 */
export function Modal({
  isOpen,
  title,
  className = "",
  children,
  onClose,
  variant = "dialog",
  dirty = false,
  footer,
  role = "dialog",
  closeLabel = "Close",
  hideClose = false,
}) {
  const dialogRef = useRef(null);
  const bodyRef = useRef(null);
  const guardRef = useRef(null);
  const previouslyFocusedElementRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const dirtyRef = useRef(dirty);
  const guardOpenRef = useRef(false);
  const historyRef = useRef({ pushed: false, removeToken: null });
  const densityRef = useRef(undefined);
  const wasOpenRef = useRef(false);
  const [isGuardOpen, setIsGuardOpen] = useState(false);
  const titleId = useId();
  const guardTitleId = useId();
  const historyId = useId();

  onCloseRef.current = onClose;
  dirtyRef.current = dirty;
  guardOpenRef.current = isGuardOpen;

  /**
   * Closes the modal, or asks first when there are unsaved changes.
   * @returns {void}
   * @sideEffects Calls `onClose` or opens the discard prompt.
   */
  const requestClose = useCallback(() => {
    if (dirtyRef.current) {
      setIsGuardOpen(true);
      return;
    }

    onCloseRef.current();
  }, []);

  // Focus, scroll lock, keyboard handling.
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    previouslyFocusedElementRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Lets other fixed layers (toasts) keep clear of the open sheet's buttons.
    openModalCount += 1;
    document.documentElement.setAttribute("data-modal-open", "");

    const dialog = dialogRef.current;
    const body = bodyRef.current;

    // React has already focused an `autoFocus` element by now; keep it.
    if (dialog && !dialog.contains(document.activeElement)) {
      const target =
        dialog.querySelector("[data-autofocus]") ||
        Array.from(body?.querySelectorAll(FIELD_SELECTOR) || []).find((element) => element.getClientRects().length > 0) ||
        getFocusable(body)[0] ||
        dialog;

      target.focus({ preventScroll: true });
    }

    /**
     * Handles Escape and keeps Tab focus inside the dialog (or the discard prompt).
     * @param {KeyboardEvent} event - Browser keyboard event.
     * @returns {void}
     * @sideEffects May close the dialog, dismiss the prompt or move focus.
     */
    function handleKeyDown(event) {
      const scope = guardOpenRef.current ? guardRef.current : dialogRef.current;

      // Only the top-most modal reacts (a ConfirmDialog may sit above a sheet).
      const modals = document.querySelectorAll(".modal");
      if (modals[modals.length - 1] !== dialogRef.current) {
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();

        if (guardOpenRef.current) {
          setIsGuardOpen(false);
        } else {
          requestClose();
        }

        return;
      }

      if (event.key !== "Tab" || !scope) {
        return;
      }

      const focusable = getFocusable(scope);

      if (focusable.length === 0) {
        event.preventDefault();
        scope.focus();
        return;
      }

      const firstElement = focusable[0];
      const lastElement = focusable[focusable.length - 1];

      if (!scope.contains(document.activeElement)) {
        event.preventDefault();
        firstElement.focus();
      } else if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return function restorePageAfterDialog() {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.documentElement.removeAttribute("data-modal-open");
      }
      setIsGuardOpen(false);

      const previous = previouslyFocusedElementRef.current;
      if (previous && typeof previous.focus === "function" && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [isOpen, requestClose]);

  // Browser Back closes the modal (or asks first) instead of leaving the page.
  // One history entry is pushed while open and removed again on close.
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const record = historyRef.current;
    record.removeToken = null;

    /** @returns {boolean} Whether the current history entry is this modal's. */
    function isOwnEntry() {
      return window.history.state?.[HISTORY_KEY] === historyId;
    }

    /** @sideEffects Adds this modal's entry on top of the current one (same URL). */
    function pushEntry() {
      try {
        window.history.pushState({ ...(window.history.state || {}), [HISTORY_KEY]: historyId }, "");
        record.pushed = true;
      } catch {
        record.pushed = false;
      }
    }

    if (!isOwnEntry()) {
      pushEntry();
    }

    /**
     * Reacts to Back/Forward. If the entry now showing belongs to this modal or
     * to one opened above it, nothing was taken from us. Otherwise our entry
     * is gone: close — or, with unsaved changes, restore it and ask.
     * @returns {void}
     * @sideEffects May call `onClose`, or re-push the entry and open the prompt.
     */
    function handlePopState() {
      if (isOwnEntry()) {
        return;
      }

      const stateKey = window.history.state?.[HISTORY_KEY];
      const owner = stateKey ? document.querySelector(`[data-modal-id="${CSS.escape(stateKey)}"]`) : null;
      const self = dialogRef.current;

      if (owner && self && self.compareDocumentPosition(owner) & Node.DOCUMENT_POSITION_FOLLOWING) {
        return;
      }

      record.pushed = false;

      if (dirtyRef.current) {
        pushEntry();
        setIsGuardOpen(true);
        return;
      }

      onCloseRef.current();
    }

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);

      // Deferred by a microtask so React StrictMode's immediate re-mount (dev)
      // can keep the entry instead of popping and re-pushing it.
      const token = {};
      record.removeToken = token;
      queueMicrotask(() => {
        if (record.removeToken === token && record.pushed && isOwnEntry()) {
          record.pushed = false;
          window.history.back();
        }
      });
    };
  }, [isOpen, historyId]);

  // Move focus into the discard prompt when it opens, and back when it closes.
  useEffect(() => {
    if (!isOpen || !isGuardOpen) {
      return undefined;
    }

    const returnTo = document.activeElement;
    guardRef.current?.querySelector("[data-autofocus]")?.focus();

    return () => {
      if (returnTo && typeof returnTo.focus === "function" && document.contains(returnTo)) {
        returnTo.focus({ preventScroll: true });
      }
    };
  }, [isOpen, isGuardOpen]);

  // The portal leaves the page's density scope (admin is compact), so the
  // density around the opener — or around <main> — is captured once, on opening.
  if (isOpen && !wasOpenRef.current) {
    const opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    const scope = opener?.closest?.("[data-density]") || document.querySelector("main")?.closest("[data-density]");
    densityRef.current = scope?.getAttribute("data-density") || undefined;
  }
  wasOpenRef.current = isOpen;

  if (!isOpen) {
    return null;
  }

  /**
   * Closes the dialog only when the backdrop itself is pressed.
   * @param {import("react").MouseEvent<HTMLDivElement>} event - Backdrop mouse-down.
   * @returns {void}
   * @sideEffects Requests a close.
   */
  function handleBackdropMouseDown(event) {
    if (event.target === event.currentTarget) {
      requestClose();
    }
  }

  /**
   * Discards the unsaved changes and closes.
   * @returns {void}
   * @sideEffects Calls the supplied close handler.
   */
  function discardAndClose() {
    setIsGuardOpen(false);
    onCloseRef.current();
  }

  const isSheet = variant === "sheet";
  const density = densityRef.current;

  return createPortal(
    <div
      className={isSheet ? "modal-backdrop modal-backdrop--sheet" : "modal-backdrop"}
      role="presentation"
      data-density={density}
      onMouseDown={handleBackdropMouseDown}
    >
      <section
        ref={dialogRef}
        className={["modal", isSheet ? "modal--sheet" : "", className].filter(Boolean).join(" ")}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        data-modal-id={historyId}
        tabIndex={-1}
      >
        <div className="modal__header">
          <h2 id={titleId}>{title}</h2>
          {!hideClose && (
            <button
              className="icon-button"
              type="button"
              aria-label={closeLabel}
              title={closeLabel}
              onClick={requestClose}
            >
              <CloseIcon size={20} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="modal__body" ref={bodyRef}>
          {typeof children === "function" ? children({ requestClose }) : children}
        </div>
        {footer && <div className="modal__footer">{footer}</div>}
      </section>
      {isGuardOpen && (
        <div className="modal__guard" role="presentation">
          <div
            ref={guardRef}
            className="modal__guard-panel"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={guardTitleId}
            tabIndex={-1}
          >
            <h3 id={guardTitleId}>Discard changes?</h3>
            <p>What you entered here has not been saved.</p>
            <div className="modal-actions">
              <button type="button" className="button button--secondary" data-autofocus onClick={() => setIsGuardOpen(false)}>
                Keep editing
              </button>
              <button type="button" className="button button--danger" onClick={discardAndClose}>
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
