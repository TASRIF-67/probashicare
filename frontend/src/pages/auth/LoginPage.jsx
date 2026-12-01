import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../../components/AuthLayout.jsx";
import { Button } from "../../components/Button.jsx";
import { Input } from "../../components/Input.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAuthRedirect } from "../../hooks/useAuthRedirect.js";
import { normalizeApiError } from "../../services/api.js";
import { authService } from "../../services/authService.js";
import { GoogleFirst, forgetPendingEmail } from "./authParts.jsx";

/**
 * Renders family, caregiver, and administrator email login with Family Google login.
 * One page serves every role: the account decides where sign-in lands, and the page
 * the visitor was sent here from (`location.state.from`) is restored afterwards.
 * @returns {import("react").ReactElement} Login route content.
 * @sideEffects Submits authentication requests and redirects after successful login.
 */
export function LoginPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const isCaregiverMode = searchParams.get("mode") === "caregiver";
  const verificationNotice = location.state?.verificationNotice || "";
  const verificationEmail = location.state?.verificationEmail || location.state?.email || "";
  const justVerified = location.state?.verified === true;
  const sessionExpired = location.state?.reason === "expired";
  const [form, setForm] = useState({
    email: verificationEmail,
    password: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [error, setError] = useState("");
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [resendFeedback, setResendFeedback] = useState("");
  const { user, login, loginWithGoogle } = useAuth();
  const { showToast } = useToast();
  const redirectAfterLogin = useAuthRedirect();
  const hasRedirectedRef = useRef(false);

  useEffect(() => {
    // Someone who is already signed in has no use for this form: send them on.
    if (user && !hasRedirectedRef.current) {
      hasRedirectedRef.current = true;
      redirectAfterLogin(user);
    }
  }, [user, redirectAfterLogin]);

  /**
   * Updates one controlled login field.
   * @param {import("react").ChangeEvent<HTMLInputElement>} event - Changed input event.
   * @returns {void}
   * @sideEffects Updates the login form state.
   */
  function handleChange(event) {
    const fieldName = event.target.name;
    const fieldValue = event.target.value;

    setForm(function updateLoginForm(current) {
      return {
        ...current,
        [fieldName]: fieldValue,
      };
    });

    if (fieldName === "email") {
      setVerificationRequired(false);
      setResendFeedback("");
    }
  }

  /**
   * Submits email and password credentials.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission event.
   * @returns {Promise<void>} Resolves after the login request finishes.
   * @sideEffects Calls the login API, updates UI state, shows a toast, and may navigate.
   */
  async function handleSubmit(event) {
    event.preventDefault();
    setIsSubmitting(true);
    setError("");
    setVerificationRequired(false);
    setResendFeedback("");

    try {
      hasRedirectedRef.current = true;
      const signedInUser = await login(form);
      forgetPendingEmail();
      showToast("Signed in.", "success");
      redirectAfterLogin(signedInUser);
    } catch (requestError) {
      hasRedirectedRef.current = false;
      const normalizedError = normalizeApiError(requestError);
      setError(normalizedError.message);
      setVerificationRequired(
        normalizedError.details?.code
          === "EMAIL_VERIFICATION_REQUIRED",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  /**
   * Requests another verification email for the entered account address.
   * @returns {Promise<void>}
   * @sideEffects Calls the resend API and updates visible feedback.
   */
  async function handleResendVerification() {
    const email = form.email.trim();

    if (!email) {
      setResendFeedback(
        "Enter your account email before requesting another link.",
      );
      return;
    }

    setIsResending(true);
    setResendFeedback("");

    try {
      const result = await authService.resendVerification(email);
      setResendFeedback(result.message);
    } catch (requestError) {
      const normalizedError = normalizeApiError(requestError);
      setResendFeedback(normalizedError.message);
    } finally {
      setIsResending(false);
    }
  }

  /**
   * Exchanges a successful Google browser credential for a server session.
   * @param {{credential?: string}} result - Google Identity Services response.
   * @returns {Promise<void>} Resolves after the Google login request finishes.
   * @sideEffects Calls Google login, shows feedback, and may navigate.
   */
  async function handleGoogleSuccess(result) {
    if (!result.credential) {
      return;
    }

    try {
      hasRedirectedRef.current = true;
      const signedInUser = await loginWithGoogle(result.credential);
      forgetPendingEmail();
      showToast("Signed in with Google.", "success");
      redirectAfterLogin(signedInUser);
    } catch (requestError) {
      hasRedirectedRef.current = false;
      const normalizedError = normalizeApiError(requestError);
      setError(normalizedError.message);
    }
  }

  /**
   * Shows a stable error when the Google account dialog cannot finish.
   * @returns {void}
   * @sideEffects Updates the visible login error message.
   */
  function handleGoogleError() {
    setError("Google sign-in was not completed.");
  }

  return (
    <AuthLayout
      layout="single"
      title="Sign in"
      description={isCaregiverMode
        ? "Caregivers sign in with the email and password they registered with."
        : "Families can use Google. Caregivers and administrators sign in with email."}
      variant={isCaregiverMode ? "caregiver" : "family"}
    >
      <div className="auth-panel">
        {sessionExpired && !error && (
          <div className="alert alert--info" role="status">
            <div>
              <strong className="alert__title">You were signed out</strong>
              Your session ended. Sign in again and you will go back to the page you were on.
            </div>
          </div>
        )}

        {justVerified && !error && (
          <div className="alert alert--success" role="status">
            <div>
              <strong className="alert__title">Your email is confirmed</strong>
              Sign in with the password you chose.
            </div>
          </div>
        )}

        {verificationNotice && (
          <div className="alert alert--info" role="status">
            <div>
              <strong className="alert__title">Confirm your new email address</strong>
              {verificationNotice}
            </div>
          </div>
        )}

        {!isCaregiverMode && (
          <GoogleFirst
            text="signin_with"
            onSuccess={handleGoogleSuccess}
            onError={handleGoogleError}
          />
        )}

        <form className="form-grid" noValidate onSubmit={handleSubmit}>
          {error && (
            <div className="alert alert--error" role="alert">
              {error}
            </div>
          )}

          {verificationRequired && (
            <div className="panel auth-resend">
              <p>
                <strong>No email from us?</strong>{" "}
                We can send a new confirmation link to {form.email.trim() || "your address"}.
              </p>
              <Button
                type="button"
                variant="secondary"
                isLoading={isResending}
                onClick={handleResendVerification}
              >
                Send a new link
              </Button>
              {resendFeedback && (
                <p className="auth-feedback" role="status">
                  {resendFeedback}
                </p>
              )}
            </div>
          )}

          <Input
            id="email"
            name="email"
            type="email"
            label="Email address"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            value={form.email}
            onChange={handleChange}
            required
          />
          <div className="auth-field-group">
            <Input
              id="password"
              name="password"
              type="password"
              label="Password"
              showPasswordToggle
              autoComplete="current-password"
              autoCapitalize="none"
              autoFocus={Boolean(verificationEmail)}
              value={form.password}
              onChange={handleChange}
              required
            />
            <Link
              className="auth-link"
              to={isCaregiverMode
                ? "/forgot-password?mode=caregiver"
                : "/forgot-password"}
              state={{ email: form.email.trim() }}
            >
              Forgot password?
            </Link>
          </div>
          <Button type="submit" block isLoading={isSubmitting}>
            Sign in
          </Button>
        </form>

        <ul className="auth-links">
          {!isCaregiverMode && (
            <li>
              New to ProbashiCare?{" "}
              <Link className="auth-link" to="/signup">Create a family account</Link>
            </li>
          )}
          <li>
            {isCaregiverMode ? "Not registered yet?" : "Want to work as a caregiver?"}{" "}
            <Link className="auth-link" to="/caregiver/signup">Apply as a caregiver</Link>
          </li>
        </ul>
      </div>
    </AuthLayout>
  );
}
