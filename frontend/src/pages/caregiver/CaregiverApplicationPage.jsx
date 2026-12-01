import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import { CaregiverApplicationForm } from "../../components/caregiver/CaregiverApplicationForm.jsx";
import { LoadState, SkeletonText } from "../../components/ui/LoadState.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { normalizeApiError } from "../../services/api.js";
import { caregiverService } from "../../services/caregiverService.js";

/**
 * Loads and manages draft or rejected caregiver applications.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Editable caregiver application route.
 * @sideEffects Reads/saves/uploads/submits application data and refreshes authentication state.
 */
export function CaregiverApplicationPage() {
  const loaded = useAsync(() => caregiverService.getApplication().then((result) => result.application), []);
  const [errors, setErrors] = useState({});
  const [isBusy, setIsBusy] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const application = loaded.data;
  const setApplication = loaded.setData;

  /**
   * Uploads a selected document and returns the resulting application.
   * @param {File|null} file - Optional document selected in the form.
   * @param {object} fallbackApplication - Application to return when no upload is needed.
   * @returns {Promise<object>} Application with latest document state.
   * @sideEffects May upload a file to Cloudinary and update MongoDB.
   */
  async function uploadIfSelected(file, fallbackApplication) {
    if (!file) return fallbackApplication;
    const uploaded = await caregiverService.uploadDocument(file);
    setApplication(uploaded.application);
    return uploaded.application;
  }

  /**
   * Saves editable fields as a draft and optionally uploads a selected document.
   * @param {object} value - Application form values.
   * @param {File|null} file - Optional verification document.
   * @returns {Promise<void>}
   * @sideEffects Writes the draft, may upload to Cloudinary, and displays feedback.
   */
  async function handleSaveDraft(value, file) {
    setIsBusy(true);
    setErrors({});
    try {
      const saved = await caregiverService.saveDraft(value);
      const latest = await uploadIfSelected(file, saved.application);
      setApplication(latest);
      showToast(file ? "Draft and document saved" : "Draft saved", "success");
    } catch (error) {
      const normalized = normalizeApiError(error);
      setErrors({ ...(normalized.details || {}), form: normalized.message });
    } finally {
      setIsBusy(false);
    }
  }

  /**
   * Refreshes the signed-in account and opens the status page. Kept apart from
   * the submit request: when only this step fails, the application is already
   * with the reviewers and must not be reported as unsent.
   * @returns {Promise<void>}
   * @sideEffects Refreshes auth and navigates.
   */
  async function openStatusPage() {
    setIsBusy(true);
    try {
      await refreshUser();
      navigate("/caregiver/application-status", { replace: true });
    } catch {
      setIsSubmitted(true);
    } finally {
      setIsBusy(false);
    }
  }

  /**
   * Uploads any selected document and submits the complete application.
   * @param {object} value - Complete application form values.
   * @param {File|null} file - Optional newly selected verification document.
   * @returns {Promise<void>}
   * @sideEffects May upload, submits for review, refreshes auth, and navigates.
   */
  async function handleSubmitApplication(value, file) {
    setIsBusy(true);
    setErrors({});
    try {
      await uploadIfSelected(file, application);
      await caregiverService.submitApplication(value);
    } catch (error) {
      const normalized = normalizeApiError(error);
      setErrors({ ...(normalized.details || {}), form: normalized.message });
      setIsBusy(false);
      return;
    }

    showToast("Application submitted", "success");
    await openStatusPage();
  }

  const isRejected = application?.applicationStatus === "rejected";

  if (isSubmitted) {
    return (
      <>
        <PageHeader title="Application submitted" />
        <div className="apply-form shell-reading">
          <p>
            Your application is with the reviewers. This page could not refresh your account just now, so it
            has not moved on by itself.
          </p>
          <div className="cluster">
            <Button type="button" isLoading={isBusy} onClick={openStatusPage}>
              See application status
            </Button>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={isRejected ? "Update your application" : "Caregiver application"}
        meta={
          isRejected
            ? "Make the changes the reviewer asked for, then resubmit."
            : "Two short steps. You can save a draft and finish later."
        }
      />
      <LoadState
        status={loaded.status}
        error={loaded.error}
        onRetry={loaded.reload}
        errorTitle="Your application did not load"
        loadingLabel="Loading your application"
        skeleton={<div className="shell-reading"><SkeletonText lines={6} /></div>}
      >
        {() => (
          <>
            {isRejected && (
              <div className="alert alert--error apply-returned shell-reading" role="status">
                <div>
                  <strong className="alert__title">Returned by the reviewer</strong>
                  <span className="apply-returned__reason">
                    {application.rejectionReason || "The reviewer did not leave a reason."}
                  </span>
                </div>
              </div>
            )}
            <CaregiverApplicationForm
              application={application}
              errors={errors}
              isBusy={isBusy}
              onSaveDraft={handleSaveDraft}
              onSubmitApplication={handleSubmitApplication}
            />
          </>
        )}
      </LoadState>
    </>
  );
}
