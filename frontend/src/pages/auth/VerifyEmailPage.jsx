import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../../components/AuthLayout.jsx";
import { Button } from "../../components/Button.jsx";
import { Input } from "../../components/Input.jsx";
import { normalizeApiError } from "../../services/api.js";
import { authService } from "../../services/authService.js";
import { readPendingEmail } from "./authParts.jsx";

let currentVerificationToken = null;
let currentVerificationRequest = null;

/**
 * Reuses the same verification request when React Strict Mode runs an effect twice.
 * @param {string} token - One-time token read from the emailed verification link.
 * @returns {Promise<{message: string}>} Shared verification API result.
 * @sideEffects May call the verification endpoint once for a new token.
 */
function requestEmailVerification(token) {
  if (currentVerificationToken !== token || !currentVerificationRequest) {
    currentVerificationToken = token;
    currentVerificationRequest = authService.verifyEmail(token);
  }

  return currentVerificationRequest;
}

const TITLES = {
  loading: "Confirming your email",
  success: "Your email is confirmed",
  error: "This link did not work",
};

/**
 * Consumes the one-time verification token from an emailed link. On success the
 * sign-in form is opened with the address filled in; when the link is expired,
 * already used or incomplete, a new one can be requested here.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Verification progress and result.
 * @sideEffects Calls the verification API once when a token is present; may call the resend API.
 */
export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");
  const isCaregiverMode = searchParams.get("mode") === "caregiver";
  const loginPath = isCaregiverMode ? "/login?mode=caregiver" : "/login";
  const [state, setState] = useState({
    status: "loading",
    message: "Verifying your email address.",
    email: "",
  });
  const [resendEmail, setResendEmail] = useState(() => readPendingEmail());
  const [resend, setResend] = useState({ isSending: false, message: "", error: "" });

  useEffect(() => {
    let shouldUpdatePage = true;

    /**
     * Waits for the shared verification request and displays its final result.
     * @param {void} _unused - This function accepts no arguments.
     * @returns {Promise<void>}
     * @sideEffects Updates this page while it remains mounted.
     */
    async function verifyToken() {
      try {
        const data = await requestEmailVerification(token);

        if (shouldUpdatePage) {
          setState({
            status: "success",
            message: data.message,
            // The API answers with a message only; the address comes from this
            // browser's own sign-up when it has one.
            email: data.email || readPendingEmail(),
          });
        }
      } catch (error) {
        if (shouldUpdatePage) {
          setState({
            status: "error",
            message: normalizeApiError(error).message,
            email: "",
          });
        }
      }
    }

    if (!token) {
      setState({
        status: "error",
        message: "This verification link is incomplete.",
        email: "",
      });
    } else {
      void verifyToken();
    }

    return () => {
      shouldUpdatePage = false;
    };
  }, [token]);

  /**
   * Requests a replacement verification link for the entered address.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission event.
   * @returns {Promise<void>}
   * @sideEffects Calls the resend API and updates visible feedback.
   */
  async function handleResend(event) {
    event.preventDefault();
    const email = resendEmail.trim();

    if (!email) {
      setResend({ isSending: false, message: "", error: "Enter the email address you signed up with." });
      return;
    }

    setResend({ isSending: true, message: "", error: "" });

    try {
      const result = await authService.resendVerification(email);
      setResend({ isSending: false, message: result.message, error: "" });
    } catch (requestError) {
      setResend({ isSending: false, message: "", error: normalizeApiError(requestError).message });
    }
  }

  return (
    <AuthLayout
      layout="single"
      title={TITLES[state.status]}
      description={state.status === "loading" ? "" : state.message}
      variant={isCaregiverMode ? "caregiver" : "family"}
    >
      {state.status === "loading" && (
        <div className="auth-panel auth-wait" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>One moment.</span>
        </div>
      )}

      {state.status === "success" && (
        <div className="auth-panel">
          <p className="auth-muted">
            {state.email
              ? "Your email address is filled in on the next page. Sign in with the password you chose."
              : "Sign in with the email address and password you chose."}
          </p>
          <Link
            className="button button--primary button--block"
            to={loginPath}
            state={{ email: state.email, verified: true }}
          >
            Sign in
          </Link>
        </div>
      )}

      {state.status === "error" && (
        <div className="auth-panel">
          <p className="auth-muted">
            A link works once and for 24 hours. If you have already confirmed your
            address you can sign in; otherwise ask for a new link.
          </p>
          <form className="form-grid" noValidate onSubmit={handleResend}>
            <Input
              id="resend-email"
              name="email"
              type="email"
              label="Email address"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              value={resendEmail}
              onChange={(event) => {
                setResendEmail(event.target.value);
                setResend({ isSending: false, message: "", error: "" });
              }}
              error={resend.error}
              required
            />
            <Button type="submit" block isLoading={resend.isSending}>
              Send a new link
            </Button>
            {resend.message && (
              <p className="auth-feedback" role="status">
                {resend.message}
              </p>
            )}
          </form>
          <ul className="auth-links">
            <li>
              Already confirmed?{" "}
              <Link className="auth-link" to={loginPath} state={{ email: resendEmail.trim() }}>Sign in</Link>
            </li>
          </ul>
        </div>
      )}
    </AuthLayout>
  );
}
