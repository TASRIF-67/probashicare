import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../Button.jsx";
import { PageHeader } from "../ui/PageHeader.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useRecipient } from "../../context/RecipientContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { normalizeApiError } from "../../services/api.js";
import { elderlyProfileService } from "../../services/elderlyProfileService.js";
import { ProfileForm } from "./ProfileForm.jsx";
import { getDisplayName } from "./profileOptions.js";

/**
 * The one screen that adds a parent: six inputs, then Today.
 * Used by `/onboarding` (a family's first parent) and `/elderly-profiles/new`.
 *
 * Creating the profile and refreshing the session are two separate steps. Once
 * the profile exists the form is never shown again, so a slow or failed refresh
 * cannot lead to the same parent being added twice (FAM-21).
 *
 * @param {{title: string, meta: import("react").ReactNode, back?: {to: string, label: string}}} props - Page heading and optional back link.
 * @returns {import("react").ReactElement} Page header and the create form.
 * @sideEffects Creates profile and link records, refreshes the signed-in user, and navigates to Today.
 */
export function CreateProfileScreen({ title, meta, back }) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});
  const [createdProfile, setCreatedProfile] = useState(null);
  const [refreshError, setRefreshError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const { refreshUser } = useAuth();
  const { setCurrent } = useRecipient();
  const { showToast } = useToast();
  const navigate = useNavigate();

  /**
   * Refreshes the session so the onboarding gate opens, then goes to Today.
   * @param {object} profile - The profile that was just created.
   * @returns {Promise<void>}
   * @sideEffects Calls the auth API, remembers the new parent as the current one, shows feedback, and changes route.
   */
  async function openToday(profile) {
    setIsRefreshing(true);
    setRefreshError(null);

    try {
      await refreshUser();
    } catch (error) {
      setRefreshError(error);
      setIsRefreshing(false);
      return;
    }

    setCurrent(profile._id);
    showToast(`${getDisplayName(profile)} has been added.`, "success");
    navigate("/dashboard", { replace: true });
  }

  /**
   * Submits a new profile.
   * @param {Record<string, unknown>} value - Profile form data.
   * @returns {Promise<void>}
   * @sideEffects Calls the create API and, once it has succeeded, hands over to `openToday`.
   */
  async function handleCreate(value) {
    setIsSubmitting(true);
    setErrors({});

    let profile;

    try {
      const data = await elderlyProfileService.createProfile(value);
      profile = data.profile;
    } catch (error) {
      const normalized = normalizeApiError(error);
      const fieldErrors = normalized.details || {};

      setErrors({
        ...fieldErrors,
        form: normalized.message,
      });
      setIsSubmitting(false);
      return;
    }

    setCreatedProfile(profile);
    setIsSubmitting(false);
    await openToday(profile);
  }

  if (createdProfile) {
    const name = getDisplayName(createdProfile);

    return (
      <div className="shell-reading">
        <PageHeader title={`${name} has been added`} />
        {refreshError ? (
          <div className="state state--error" role="alert">
            <p className="state__title">Saved, but the next page did not open</p>
            <p className="state__body">
              {name}&rsquo;s profile is saved. {normalizeApiError(refreshError).message} You do not need to enter anything again.
            </p>
            <div className="state__action">
              <Button type="button" isLoading={isRefreshing} onClick={() => openToday(createdProfile)}>
                Try again
              </Button>
            </div>
          </div>
        ) : (
          <p className="page-header__meta" role="status">Opening Today&hellip;</p>
        )}
      </div>
    );
  }

  return (
    <div className="shell-reading">
      <PageHeader title={title} meta={meta} back={back} />
      <ProfileForm
        onSubmit={handleCreate}
        isSubmitting={isSubmitting}
        errors={errors}
        submitLabel="Add parent"
      />
    </div>
  );
}
