import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertIcon, CheckCircleIcon, InfoIcon } from "../components/Icons.jsx";

const ToastContext = createContext(null);

const DEFAULT_DURATION_MS = 4000;
const ACTION_DURATION_MS = 6000;
const MAX_VISIBLE = 3;

const TONE_ICONS = {
  success: CheckCircleIcon,
  error: AlertIcon,
  info: InfoIcon,
};

let toastSequence = 0;

/**
 * Provides short-lived application notifications.
 * Toasts confirm that something happened; an error with a cause on the page
 * belongs inline, next to that cause.
 * @param {{children: import("react").ReactNode}} props - Descendant application tree.
 * @returns {import("react").ReactElement} Toast context and viewport.
 * @sideEffects Creates and clears timers when notifications are shown.
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  /**
   * Removes one toast and its timer.
   * @param {string} id - Toast identifier.
   * @returns {void}
   * @sideEffects Updates React state and clears a timer.
   */
  const dismissToast = useCallback((id) => {
    clearTimeout(timersRef.current.get(id));
    timersRef.current.delete(id);
    setToasts((items) => items.filter((item) => item.id !== id));
  }, []);

  /**
   * Displays a toast.
   *   showToast("Report sent", "success")
   *   showToast("Approved ৳1,850", "success", { action: { label: "Undo", onClick: undo }, durationMs: 6000 })
   * @param {import("react").ReactNode} message - Notification text.
   * @param {"success"|"error"|"info"} [tone="info"] - Visual and semantic tone.
   * @param {{action?: {label: string, onClick: () => void}, durationMs?: number}} [options] - Optional action button (the toast closes when it is used) and how long to stay (default 4 s, 6 s with an action).
   * @returns {() => void} Function that dismisses this toast early.
   * @sideEffects Updates React state and schedules a timer.
   */
  const showToast = useCallback(
    (message, tone = "info", options = {}) => {
      const { action, durationMs } = options || {};
      toastSequence += 1;
      const id = `toast-${toastSequence}`;
      const duration = Number.isFinite(durationMs) ? durationMs : action ? ACTION_DURATION_MS : DEFAULT_DURATION_MS;
      const safeTone = tone in TONE_ICONS ? tone : "info";

      setToasts((items) => {
        const next = [...items, { id, message, tone: safeTone, action }];

        for (const dropped of next.slice(0, Math.max(0, next.length - MAX_VISIBLE))) {
          clearTimeout(timersRef.current.get(dropped.id));
          timersRef.current.delete(dropped.id);
        }

        return next.slice(-MAX_VISIBLE);
      });
      timersRef.current.set(id, setTimeout(() => dismissToast(id), duration));

      return () => dismissToast(id);
    },
    [dismissToast],
  );

  useEffect(() => {
    const timers = timersRef.current;

    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const value = useMemo(() => ({ showToast, dismissToast }), [showToast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-viewport" aria-live="polite" aria-relevant="additions">
        {toasts.map((toast) => {
          const Icon = TONE_ICONS[toast.tone];

          return (
            <div
              className={`toast toast--${toast.tone}`}
              key={toast.id}
              role={toast.tone === "error" ? "alert" : "status"}
            >
              <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
              <span className="toast__message">{toast.message}</span>
              {toast.action && (
                <button
                  type="button"
                  className="toast__action"
                  onClick={() => {
                    dismissToast(toast.id);
                    toast.action.onClick();
                  }}
                >
                  {toast.action.label}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * Reads the notification action from ToastProvider.
 * @param {void} _unused - This hook accepts no arguments.
 * @returns {{showToast: (message: import("react").ReactNode, tone?: "success"|"error"|"info", options?: {action?: {label: string, onClick: () => void}, durationMs?: number}) => () => void, dismissToast: (id: string) => void}} Toast actions.
 * @sideEffects None.
 */
export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider.");
  return context;
}
