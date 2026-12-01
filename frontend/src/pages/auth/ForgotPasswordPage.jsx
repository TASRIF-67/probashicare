import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../../components/AuthLayout.jsx";
import { Button } from "../../components/Button.jsx";
import { Input } from "../../components/Input.jsx";
import { normalizeApiError } from "../../services/api.js";
import { authService } from "../../services/authService.js";

/**
 * Requests a one-time password-reset link for a Family, Caregiver, or Admin
 * password account without revealing whether the address is registered.
 * @returns {import("react").ReactElement} Forgot-password request page.
 * @sideEffects Calls the recovery API and may trigger an SMTP email.
 */
export function ForgotPasswordPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const isCaregiverMode = searchParams.get("mode") === "caregiver";
  const [email, setEmail] = useState(() => location.state?.email || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isFieldError, setIsFieldError] = useState(false);
  const loginPath = isCaregiverMode ? "/login?mode=caregiver" : "/login";

  /**
   * Stores the controlled email value and clears old request errors.
   * @param {import("react").ChangeEvent<HTMLInputElement>} event - Email input event.
   * @returns {void}
   * @sideEffects Updates local form state.
   */
  function handleEmailChange(event) {
    setEmail(event.target.value);
    setError("");
  }

  /**
   * Requests a password-reset email for the entered address.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission event.
   * @returns {Promise<void>} Resolves after the request completes.
   * @sideEffects Calls the authentication API and updates visible feedback.
   */
  async function handleSubmit(event) {
    event.preventDefault();
    setIsSubmitting(true);
    setError("");

    try {
      const result = await authService.forgotPassword(email.trim());
      setMessage(result.message);
    } catch (requestError) {
      const normalizedError = normalizeApiError(requestError);
      setError(normalizedError.message);
      // A 422 is about the address itself; anything else is about the request.
      setIsFieldError(normalizedError.status === 422);
    } finally {
      setIsSubmitting(false);
    }
  }

  /**
   * Returns from the confirmation to the form so another address can be tried.
   * @returns {void}
   * @sideEffects Clears the confirmation message.
   */
  function handleTryAnother() {
    setMessage("");
  }

  if (message) {
    return (
      <AuthLayout
        layout="single"
        title="Check your inbox"
        description={message}
        variant={isCaregiverMode ? "caregiver" : "family"}
      >
        <div className="auth-panel">
          <p className="auth-muted" role="status">
            The link can be used once and expires after one hour. For privacy, the
            confirmation is the same for every email address.
          </p>
          <div className="auth-actions">
            <Link className="button button--primary button--block" to={loginPath} state={{ email: email.trim() }}>
              Back to sign in
            </Link>
            <Button type="button" variant="ghost" block onClick={handleTryAnother}>
              Try a different email
            </Button>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      layout="single"
      title="Reset your password"
      description="Enter the email address of your account. We will send a link to choose a new password."
      variant={isCaregiverMode ? "caregiver" : "family"}
    >
      <div className="auth-panel">
        <form className="form-grid" noValidate onSubmit={handleSubmit}>
          {error && !isFieldError && (
            <div className="alert alert--error" role="alert">
              {error}
            </div>
          )}
          <Input
            id="recovery-email"
            name="email"
            type="email"
            label="Email address"
            hint="For privacy, the confirmation is the same for every email address."
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={handleEmailChange}
            error={isFieldError ? error : ""}
            required
          />
          <Button type="submit" block isLoading={isSubmitting}>
            Send reset link
          </Button>
        </form>

        <ul className="auth-links">
          <li>
            Remembered it?{" "}
            <Link className="auth-link" to={loginPath} state={{ email: email.trim() }}>Back to sign in</Link>
          </li>
        </ul>
      </div>
    </AuthLayout>
  );
}
