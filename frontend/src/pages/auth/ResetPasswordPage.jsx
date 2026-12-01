import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../../components/AuthLayout.jsx";
import { Button } from "../../components/Button.jsx";
import { Input } from "../../components/Input.jsx";
import { normalizeApiError } from "../../services/api.js";
import { authService } from "../../services/authService.js";
import { PASSWORD_HINT } from "./authParts.jsx";

/**
 * Replaces an account password using the one-time token received by email.
 * The link is checked when the page opens: a link with no token, and a link the
 * server reports as expired or already used, both lead straight to "request a new
 * link" instead of a form that cannot succeed.
 * @returns {import("react").ReactElement} Password-reset completion page.
 * @sideEffects Calls the reset API and consumes a valid recovery token.
 */
export function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const isCaregiverMode = searchParams.get("mode") === "caregiver";
  const loginPath = isCaregiverMode ? "/login?mode=caregiver" : "/login";
  const forgotPath = isCaregiverMode ? "/forgot-password?mode=caregiver" : "/forgot-password";
  const [form, setForm] = useState({
    password: "",
  });
  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [linkProblem, setLinkProblem] = useState(
    token ? "" : "This reset link is incomplete. Request a new link.",
  );

  /**
   * Updates one controlled password field and clears its old validation error.
   * @param {import("react").ChangeEvent<HTMLInputElement>} event - Password input event.
   * @returns {void}
   * @sideEffects Updates local form and error state.
   */
  function handleChange(event) {
    const fieldName = event.target.name;
    const fieldValue = event.target.value;

    setForm(function updateResetForm(currentForm) {
      return {
        ...currentForm,
        [fieldName]: fieldValue,
      };
    });
    setErrors(function clearChangedField(currentErrors) {
      return {
        ...currentErrors,
        [fieldName]: "",
        confirmPassword: "",
        form: "",
      };
    });
  }

  /**
   * Validates the password and consumes the email reset token.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission event.
   * @returns {Promise<void>} Resolves after validation and the API request finish.
   * @sideEffects Calls the authentication API and updates visible page state.
   */
  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};

    if (form.password.length < 8) {
      nextErrors.password = "Use at least 8 characters.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    setErrors({});

    try {
      // The API requires a matching confirmation. The password is typed once,
      // with the show-password control to check it, and sent as both values.
      const result = await authService.resetPassword({
        token,
        password: form.password,
        confirmPassword: form.password,
      });
      setMessage(result.message);
    } catch (requestError) {
      const normalizedError = normalizeApiError(requestError);
      const details = normalizedError.details || {};

      if (details.token || (normalizedError.status === 400 && !details.password && !details.confirmPassword)) {
        // Expired, already used or malformed: the form cannot succeed with this link.
        setLinkProblem(details.token || normalizedError.message);
        return;
      }

      setErrors({
        ...details,
        form: details.password || details.confirmPassword ? "" : normalizedError.message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  if (message) {
    return (
      <AuthLayout
        layout="single"
        title="Password updated"
        description={message}
        variant={isCaregiverMode ? "caregiver" : "family"}
      >
        <div className="auth-panel" role="status">
          <Link className="button button--primary button--block" to={loginPath}>
            Sign in
          </Link>
        </div>
      </AuthLayout>
    );
  }

  if (linkProblem) {
    return (
      <AuthLayout
        layout="single"
        title="This link did not work"
        description={linkProblem}
        variant={isCaregiverMode ? "caregiver" : "family"}
      >
        <div className="auth-panel">
          <p className="auth-muted" role="status">
            A reset link works once and for one hour. Your password has not been changed.
          </p>
          <div className="auth-actions">
            <Link className="button button--primary button--block" to={forgotPath}>
              Request a new link
            </Link>
            <Link className="button button--ghost button--block" to={loginPath}>
              Back to sign in
            </Link>
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      layout="single"
      title="Choose a new password"
      description="It replaces the old one as soon as you save it."
      variant={isCaregiverMode ? "caregiver" : "family"}
    >
      <div className="auth-panel">
        <form className="form-grid" noValidate onSubmit={handleSubmit}>
          {errors.form && (
            <div className="alert alert--error" role="alert">
              {errors.form}
            </div>
          )}
          <Input
            id="new-password"
            name="password"
            type="password"
            label="New password"
            hint={PASSWORD_HINT}
            showPasswordToggle
            autoComplete="new-password"
            autoCapitalize="none"
            minLength="8"
            value={form.password}
            onChange={handleChange}
            error={errors.password || errors.confirmPassword}
            autoFocus
            required
          />
          <Button type="submit" block isLoading={isSubmitting}>
            Update password
          </Button>
        </form>
        <p className="auth-muted">
          The emailed link expires after one hour and cannot be reused.
        </p>
      </div>
    </AuthLayout>
  );
}
