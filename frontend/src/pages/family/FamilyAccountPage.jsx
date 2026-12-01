import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import { Input } from "../../components/Input.jsx";
import { ThemeToggle } from "../../components/ThemeToggle.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { normalizeApiError } from "../../services/api.js";
import { authService } from "../../services/authService.js";

/**
 * Lets a signed-in family owner update their name and verified email identity.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Family account settings: details edited in place, appearance and sign out.
 * @sideEffects Updates account data, may send a verification email, and may end the session.
 */
export function FamilyAccountPage() {
  const { user: sessionUser, clearSession, refreshUser, logout } = useAuth();
  // While signing out the session user disappears a moment before this page does.
  const user = sessionUser || { name: "", email: "" };
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: user.name,
    email: user.email,
    currentPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const [editing, setEditing] = useState("");
  const [isSigningOut, setIsSigningOut] = useState(false);

  const emailChanged = form.email.trim().toLowerCase() !== user.email;
  const nameChanged = form.name.trim() !== user.name;

  /**
   * Updates one controlled account form field.
   * @param {import("react").ChangeEvent<HTMLInputElement>} event - Changed input event.
   * @returns {void}
   * @sideEffects Updates local form state and clears that field's previous error.
   */
  function handleChange(event) {
    const fieldName = event.target.name;
    const fieldValue = event.target.value;

    setForm(function updateAccountForm(current) {
      return {
        ...current,
        [fieldName]: fieldValue,
      };
    });

    setErrors(function clearChangedField(current) {
      return {
        ...current,
        [fieldName]: "",
        form: "",
      };
    });
  }

  /**
   * Opens one detail for editing in place; anything half-edited elsewhere is put back.
   * @param {"name"|"email"} field - Detail to edit.
   * @returns {void}
   * @sideEffects Resets the form to the saved account and opens the row.
   */
  function startEditing(field) {
    setForm({
      name: user.name,
      email: user.email,
      currentPassword: "",
    });
    setErrors({});
    setEditing(field);
  }

  /**
   * Leaves editing without saving.
   * @returns {void}
   * @sideEffects Restores the saved values and closes the row.
   */
  function cancelEditing() {
    setForm({
      name: user.name,
      email: user.email,
      currentPassword: "",
    });
    setErrors({});
    setEditing("");
  }

  /**
   * Saves account changes and redirects to sign-in when email verification is required.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Account form submission.
   * @returns {Promise<void>}
   * @sideEffects Calls the account API, refreshes auth state, shows feedback, and may navigate.
   */
  async function handleSubmit(event) {
    event.preventDefault();
    setIsSaving(true);
    setErrors({});

    try {
      const result = await authService.updateFamilyAccount({
        name: form.name,
        email: form.email,
        currentPassword: form.currentPassword,
      });

      if (result.requiresEmailVerification) {
        clearSession();
        navigate("/login", {
          replace: true,
          state: {
            verificationNotice: result.message,
            verificationEmail: result.email,
          },
        });
        return;
      }

      await refreshUser();
      setForm(function clearPassword(current) {
        return {
          ...current,
          currentPassword: "",
        };
      });
      setEditing("");
      showToast(result.message, "success");
    } catch (error) {
      const normalized = normalizeApiError(error);
      const details = normalized.details || {};
      setErrors({
        ...details,
        // The general sentence is shown only when no field carries the reason.
        form: details.name || details.email || details.currentPassword ? "" : normalized.message,
      });
    } finally {
      setIsSaving(false);
    }
  }

  /**
   * Ends the session on this device.
   * @returns {Promise<void>}
   * @sideEffects Calls the sign-out API; the route guard then shows the sign-in page.
   */
  async function signOut() {
    setIsSigningOut(true);
    await logout();
  }

  const nameMissing = editing === "name" && !form.name.trim() ? "Enter your name." : "";
  let emailMissing = "";

  if (editing === "email") {
    if (!form.email.trim()) {
      emailMissing = "Enter the new email address.";
    } else if (!emailChanged) {
      emailMissing = "Enter an address different from the current one.";
    } else if (!form.currentPassword) {
      emailMissing = "Enter your current password to confirm the change.";
    }
  }

  return (
    <>
      <PageHeader title="Account" meta="Your own details for signing in to ProbashiCare." />

      <div className="account-page">
        <section className="panel account-section" aria-labelledby="account-details-title">
          <h2 id="account-details-title" className="block__title">Your details</h2>

          <div className="account-rows">
            <div className="account-row">
              {editing === "name" ? (
                <form className="account-edit" noValidate onSubmit={handleSubmit}>
                  {errors.form && (
                    <div className="alert alert--error" role="alert">{errors.form}</div>
                  )}
                  <Input
                    id="account-name"
                    name="name"
                    label="Name"
                    autoComplete="name"
                    value={form.name}
                    error={errors.name}
                    hint="Shown to caregivers as the family member who made a booking."
                    autoFocus
                    onChange={handleChange}
                    required
                  />
                  <div className="account-edit__actions">
                    <Button type="submit" isLoading={isSaving} disabled={Boolean(nameMissing) || !nameChanged}>
                      Save name
                    </Button>
                    <Button type="button" variant="ghost" disabled={isSaving} onClick={cancelEditing}>
                      Cancel
                    </Button>
                    {nameMissing && <span className="field__hint">{nameMissing}</span>}
                  </div>
                </form>
              ) : (
                <>
                  <div className="account-row__main">
                    <span className="account-row__label">Name</span>
                    <span className="account-row__value">{user.name}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    className="account-row__edit account-row__edit--quiet"
                    disabled={isSaving}
                    onClick={() => startEditing("name")}
                  >
                    Edit<span className="sr-only"> name</span>
                  </Button>
                </>
              )}
            </div>

            <div className="account-row">
              {editing === "email" ? (
                <form className="account-edit" noValidate onSubmit={handleSubmit}>
                  {errors.form && (
                    <div className="alert alert--error" role="alert">{errors.form}</div>
                  )}
                  <Input
                    id="account-email"
                    name="email"
                    type="email"
                    label="New sign-in email"
                    autoComplete="email"
                    inputMode="email"
                    value={form.email}
                    error={errors.email}
                    autoFocus
                    onChange={handleChange}
                    required
                  />
                  <Input
                    id="account-current-password"
                    name="currentPassword"
                    type="password"
                    label="Current password"
                    autoComplete="current-password"
                    value={form.currentPassword}
                    error={errors.currentPassword}
                    hint="Confirms that this account is yours."
                    showPasswordToggle
                    onChange={handleChange}
                    required
                  />
                  <div className="alert alert--info">
                    <div>
                      <strong className="alert__title">Saving signs you out</strong>
                      A one-time link is sent to the new address, and you can sign in again after
                      opening it. The link lasts 24 hours, and the old address cannot confirm the
                      change.
                    </div>
                  </div>
                  <div className="account-edit__actions">
                    <Button type="submit" isLoading={isSaving} disabled={Boolean(emailMissing)}>
                      Change email and sign out
                    </Button>
                    <Button type="button" variant="ghost" disabled={isSaving} onClick={cancelEditing}>
                      Cancel
                    </Button>
                    {emailMissing && <span className="field__hint">{emailMissing}</span>}
                  </div>
                </form>
              ) : (
                <>
                  <div className="account-row__main">
                    <span className="account-row__label">Sign-in email</span>
                    <span className="account-row__value account-row__value--break">{user.email}</span>
                    <span className="account-row__meta">
                      <StatusTag status={user.isVerified === false ? "unverified" : "verified"} domain="account" />
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    className="account-row__edit account-row__edit--quiet"
                    disabled={isSaving}
                    onClick={() => startEditing("email")}
                  >
                    Change<span className="sr-only"> sign-in email</span>
                  </Button>
                </>
              )}
            </div>

            <div className="account-row">
              <div className="account-row__main">
                <span className="account-row__label">Password</span>
                <span className="account-row__value account-row__value--plain">Reset it with a link sent to your email.</span>
              </div>
              <Link className="button button--ghost account-row__edit account-row__edit--quiet" to="/forgot-password">
                Reset<span className="sr-only"> password</span>
              </Link>
            </div>

          </div>
        </section>

        <section className="panel account-section" aria-labelledby="account-appearance-title">
          <h2 id="account-appearance-title" className="block__title">Appearance</h2>
          <div className="account-rows">
            <div className="account-row">
              <div className="account-row__main">
                <span className="account-row__label">Theme</span>
                <span className="account-row__value account-row__value--plain">Kept on this device.</span>
              </div>
              <ThemeToggle showLabel className="account-row__edit account-row__edit--quiet button--flush-start" />
            </div>
          </div>
        </section>

        <section className="panel account-section" aria-labelledby="account-session-title">
          <h2 id="account-session-title" className="block__title">This device</h2>
          <div className="account-rows">
            <div className="account-row">
              <div className="account-row__main">
                <span className="account-row__label">Signed in as</span>
                <span className="account-row__value account-row__value--break">{user.email}</span>
              </div>
              <Button
                type="button"
                variant="secondary"
                className="account-row__edit"
                isLoading={isSigningOut}
                onClick={signOut}
              >
                Sign out
              </Button>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
