import { GoogleLogin } from "@react-oauth/google";
import { useEffect, useRef, useState } from "react";

const PENDING_EMAIL_KEY = "probashicare-pending-email";
const GOOGLE_BUTTON_MAX_WIDTH = 400;

/** The password rule, shown under every new-password field before any error. */
export const PASSWORD_HINT = "At least 8 characters.";

/**
 * Remembers the address a visitor just signed up with, so the page opened from the
 * verification email (usually a new tab) can hand it to the sign-in form. The API's
 * verification answer carries only a message, not the address.
 * @param {string} email - Address the account was created with.
 * @returns {void}
 * @sideEffects Writes one localStorage entry; storage failures are ignored.
 */
export function rememberPendingEmail(email) {
  try {
    const value = String(email || "").trim();
    if (value) window.localStorage.setItem(PENDING_EMAIL_KEY, value);
  } catch {
    // Private windows may refuse storage; the sign-in form is simply left empty.
  }
}

/**
 * Reads the address remembered by `rememberPendingEmail`.
 * @param {void} _unused - This function accepts no arguments.
 * @returns {string} The remembered address, or an empty string.
 * @sideEffects Reads localStorage.
 */
export function readPendingEmail() {
  try {
    return window.localStorage.getItem(PENDING_EMAIL_KEY) || "";
  } catch {
    return "";
  }
}

/**
 * Forgets the remembered address once somebody has signed in.
 * @param {void} _unused - This function accepts no arguments.
 * @returns {void}
 * @sideEffects Removes one localStorage entry.
 */
export function forgetPendingEmail() {
  try {
    window.localStorage.removeItem(PENDING_EMAIL_KEY);
  } catch {
    // Nothing to forget.
  }
}

/**
 * Moves focus to the first field the server or the page marked invalid, after React
 * has painted the messages.
 * @param {HTMLFormElement|null} form - The form that was just submitted.
 * @returns {void}
 * @sideEffects Moves keyboard focus on the next frame.
 */
export function focusFirstInvalid(form) {
  window.requestAnimationFrame(() => {
    form?.querySelector('[aria-invalid="true"]')?.focus();
  });
}

/**
 * Google sign-in for family accounts, offered before the email form, followed by
 * the "or use email" rule. Google is never offered to caregivers or administrators.
 * The button is asked to fill the form's width (Google caps it at 400 px).
 * @param {{text: "signin_with"|"signup_with"|"continue_with", onSuccess: (result: {credential?: string}) => void, onError: () => void}} props - Button wording and the page's existing handlers.
 * @returns {import("react").ReactElement} Google button and divider.
 * @sideEffects Renders Google Identity Services; observes its own width.
 */
export function GoogleFirst({ text, onSuccess, onError }) {
  const holderRef = useRef(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return undefined;

    /**
     * Stores the holder's width, limited to what Google's button accepts.
     * @returns {void}
     * @sideEffects Updates local state.
     */
    function measure() {
      setWidth(Math.min(GOOGLE_BUTTON_MAX_WIDTH, Math.floor(holder.clientWidth)));
    }

    measure();

    if (typeof ResizeObserver === "undefined") return undefined;

    const observer = new ResizeObserver(measure);
    observer.observe(holder);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="auth-google">
      <div className="auth-google-button" ref={holderRef}>
        {width > 0 && (
          <GoogleLogin
            key={width}
            text={text}
            size="large"
            shape="pill"
            logo_alignment="center"
            width={width}
            onSuccess={onSuccess}
            onError={onError}
          />
        )}
      </div>
      <p className="auth-divider">or use email</p>
    </div>
  );
}
