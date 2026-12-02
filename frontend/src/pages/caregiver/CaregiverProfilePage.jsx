import { useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/Button.jsx";
import {
  AvailabilityEditor,
  BioField,
  NumberStepper,
  RateFields,
  ServiceAreaField,
  ServiceTypesField,
  SkillsLanguagesFields,
} from "../../components/caregiver/CaregiverFields.jsx";
import {
  SERVICE_TYPES,
  suggestBio,
  summariseAvailability,
  toFormValue,
  validateCaregiverFields,
  withAvailabilityField,
  withAvailabilityPeriod,
  withWeekdaySchedule,
  withoutAvailability,
} from "../../components/caregiver/caregiverProfileModel.js";
import { Input } from "../../components/Input.jsx";
import { LoadState, SkeletonRows } from "../../components/ui/LoadState.jsx";
import { Money } from "../../components/ui/Money.jsx";
import { PageHeader } from "../../components/ui/PageHeader.jsx";
import { StatusTag } from "../../components/ui/StatusTag.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { useAsync } from "../../hooks/useAsync.js";
import { formatMoney, plural } from "../../lib/format.js";
import { VisitTime } from "../../components/ui/VisitTime.jsx";
import { normalizeApiError } from "../../services/api.js";
import { caregiverService } from "../../services/caregiverService.js";

/**
 * Names a stored service type the way the application form does.
 * @param {string} value - Stored service type.
 * @returns {string} Label.
 * @sideEffects None.
 */
function serviceLabel(value) {
  return SERVICE_TYPES.find((option) => option.value === value)?.label || value;
}

/**
 * Lets approved caregivers update ordinary profile and availability fields,
 * one section at a time, in place.
 * @param {void} _unused - This page accepts no props.
 * @returns {import("react").ReactElement} Approved profile page.
 * @sideEffects Loads and updates caregiver profile data without re-review.
 */
export function CaregiverProfilePage() {
  const { user } = useAuth();
  const loaded = useAsync(() => caregiverService.getApplication().then((result) => result.application), []);
  const application = loaded.data;
  const section = { application, onSaved: loaded.setData };

  return (
    <>
      <PageHeader
        title={user?.name || "Profile"}
        meta="What families see when they choose a caregiver. Changes are saved straight away, without another review."
      />
      <LoadState
        status={loaded.status}
        error={loaded.error}
        onRetry={loaded.reload}
        errorTitle="Your profile did not load"
        loadingLabel="Loading your profile"
        skeleton={<SkeletonRows count={5} />}
      >
        {() => {
          const availability = summariseAvailability(application.availability);
          const years = application.yearsOfExperience;

          return (
            <div className="cg-profile">
              <ProfileSection
                {...section}
                title="Rates"
                fields={["hourlyRate", "monthlyRate"]}
                summary={
                  <p className="cg-profile__figures">
                    <span className="figure">
                      <Money amount={application.hourlyRate} />
                      <span className="figure__unit">an hour</span>
                    </span>
                    <span className="figure">
                      <Money amount={application.monthlyRate} />
                      <span className="figure__unit">a month</span>
                    </span>
                  </p>
                }
              >
                {({ draft, patch, errors }) => (
                  <RateFields
                    hourlyRate={draft.hourlyRate}
                    monthlyRate={draft.monthlyRate}
                    onChange={patch}
                    errors={errors}
                  />
                )}
              </ProfileSection>

              <ProfileSection
                {...section}
                title="Services"
                fields={["supportedServiceTypes"]}
                summary={<p>{(application.supportedServiceTypes || []).map(serviceLabel).join(", ") || "None chosen"}</p>}
              >
                {({ draft, patch, errors }) => (
                  <ServiceTypesField
                    value={draft.supportedServiceTypes}
                    onChange={(supportedServiceTypes) => patch({ supportedServiceTypes })}
                    error={errors.supportedServiceTypes}
                  />
                )}
              </ProfileSection>

              <ProfileSection
                {...section}
                title="Areas"
                fields={["serviceArea"]}
                summary={<p className="cg-profile__text">{application.serviceArea || "Not set"}</p>}
              >
                {({ draft, patch, errors }) => (
                  <ServiceAreaField
                    value={draft.serviceArea}
                    onChange={(serviceArea) => patch({ serviceArea })}
                    error={errors.serviceArea}
                  />
                )}
              </ProfileSection>

              <ProfileSection
                {...section}
                title="Availability"
                fields={["availability"]}
                summary={
                  availability.length ? (
                    <ul className="cg-profile__lines">
                      {availability.map((line) => (
                        <li key={line.days + line.hours}>
                          {line.days}: <span className="tabular">{line.hours}</span>
                        </li>
                      ))}
                      <li className="cg-profile__note">Bangladesh time</li>
                    </ul>
                  ) : (
                    <p>No hours set</p>
                  )
                }
              >
                {({ draft, patch, errors }) => (
                  <AvailabilityEditor
                    availability={draft.availability}
                    errors={errors}
                    hideLegend
                    onUpdate={(index, field, next) =>
                      patch({ availability: withAvailabilityField(draft.availability, index, field, next) })
                    }
                    onAdd={() => patch({ availability: withAvailabilityPeriod(draft.availability) })}
                    onAddWeekdays={() => patch({ availability: withWeekdaySchedule(draft.availability) })}
                    onRemove={(index) => patch({ availability: withoutAvailability(draft.availability, index) })}
                  />
                )}
              </ProfileSection>

              <ProfileSection
                {...section}
                title="Bio"
                wide
                fields={["bio"]}
                summary={<p className="cg-profile__text">{application.bio || "Not written yet"}</p>}
              >
                {({ draft, patch, errors }) => (
                  <BioField
                    value={draft.bio}
                    onChange={(bio) => patch({ bio })}
                    error={errors.bio}
                    suggestion={suggestBio({ ...toFormValue(application), ...draft })}
                  />
                )}
              </ProfileSection>

              <ProfileSection
                {...section}
                title="Experience and skills"
                saveLabel="Save experience and skills"
                fields={["yearsOfExperience", "skills", "languages"]}
                summary={
                  <ul className="cg-profile__lines">
                    <li>{years === null || years === undefined ? "Experience not set" : `${plural(years, "year")} of experience`}</li>
                    <li>{(application.skills || []).join(", ") || "No skills chosen"}</li>
                    <li>Speaks {(application.languages || []).join(", ") || "—"}</li>
                  </ul>
                }
              >
                {({ draft, patch, errors }) => (
                  <>
                    <NumberStepper
                      label="Years of experience as a caregiver"
                      value={draft.yearsOfExperience}
                      onChange={(yearsOfExperience) => patch({ yearsOfExperience })}
                      error={errors.yearsOfExperience}
                    />
                    <SkillsLanguagesFields
                      skills={draft.skills}
                      languages={draft.languages}
                      onChange={patch}
                      errors={errors}
                    />
                  </>
                )}
              </ProfileSection>

              <ProfileSection
                {...section}
                title="Phone"
                fields={["phone"]}
                summary={<p className="tabular">{application.phone || "Not set"}</p>}
              >
                {({ draft, patch, errors }) => (
                  <Input
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    label="Phone number"
                    value={draft.phone}
                    onChange={(event) => patch({ phone: event.target.value })}
                    error={errors.phone}
                    required
                  />
                )}
              </ProfileSection>

              <section className="panel cg-profile__section cg-profile__section--wide" aria-labelledby="cg-profile-account">
                <div className="cg-profile__head">
                  <h2 className="block__title cg-profile__label" id="cg-profile-account">Account</h2>
                </div>
                <div className="cg-profile__value">
                  <ul className="cg-profile__lines">
                    <li>{application.user?.email || user?.email}</li>
                    <li>
                      <StatusTag status={application.applicationStatus} domain="application" />
                    </li>
                    {application.verificationDocument?.publicId && (
                      <li>Identity document on file: {application.verificationDocument.originalName || "uploaded"}</li>
                    )}
                    {application.joiningFee?.status === "paid" && (
                      <li>
                        Joining fee of {formatMoney(application.joiningFee.amount)} paid on{" "}
                        <VisitTime value={application.joiningFee.paidAt} part="date" />
                        {application.joiningFee.reference ? ` (${application.joiningFee.reference})` : ""}
                      </li>
                    )}
                    {application.joiningFee?.status === "unpaid" && (
                      <li>
                        Joining fee of {formatMoney(application.joiningFee.amount)} not paid yet.{" "}
                        <Link to="/caregiver/dashboard">Pay it on Today</Link>
                      </li>
                    )}
                    <li>
                      <Link to="/caregiver/reviews">Read your reviews</Link>
                    </li>
                  </ul>
                </div>
              </section>
            </div>
          );
        }}
      </LoadState>
    </>
  );
}

/**
 * One profile section as a row: its name, what is stored, and "Edit", which
 * opens that section's fields in place. Saving sends the complete profile (the
 * endpoint validates every field) with only this section's fields changed.
 * @param {{title: string, saveLabel?: string, wide?: boolean, fields: string[], application: object, onSaved: (application: object) => void, summary: import("react").ReactNode, children: (editor: {draft: object, patch: (changes: object) => void, errors: Record<string, string>}) => import("react").ReactNode}} props - Section name, the fields it owns, the stored application, a callback with the saved application, the read view and the editor.
 * @returns {import("react").ReactElement} Profile section.
 * @sideEffects Calls the approved-profile update API and shows a toast.
 */
function ProfileSection({ title, saveLabel, wide = false, fields, application, onSaved, summary, children }) {
  const { showToast } = useToast();
  const headingId = useId();
  const formRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);
  const name = title.toLowerCase();

  /**
   * Opens the editor on a copy of this section's stored fields.
   * @returns {void}
   * @sideEffects Updates section state.
   */
  function startEditing() {
    const stored = toFormValue(application);
    const copy = {};

    for (const field of fields) {
      copy[field] = Array.isArray(stored[field]) ? [...stored[field]] : stored[field];
    }

    setDraft(copy);
    setErrors({});
  }

  /**
   * Applies edits to the draft and clears the messages of the changed fields.
   * @param {Record<string, unknown>} changes - Changed fields.
   * @returns {void}
   * @sideEffects Updates section state.
   */
  function patch(changes) {
    setDraft((current) => ({ ...current, ...changes }));
    setErrors((current) => {
      const next = {};

      for (const key of Object.keys(current)) {
        if (!Object.keys(changes).includes(key.split(".")[0])) {
          next[key] = current[key];
        }
      }

      return next;
    });
  }

  /**
   * Validates this section, then saves the whole profile with its changes.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Submit event.
   * @returns {Promise<void>}
   * @sideEffects Calls the profile update API, shows a toast and closes the editor.
   */
  async function save(event) {
    event.preventDefault();
    const value = { ...toFormValue(application), ...draft };
    const problems = validateCaregiverFields(value, fields);

    if (Object.keys(problems).length) {
      setErrors(problems);
      window.setTimeout(() => {
        const marked = formRef.current?.querySelector('[aria-invalid="true"]');
        const control = marked?.matches("input, select, textarea") ? marked : marked?.querySelector("input, select, textarea, button");
        control?.focus();
      }, 0);
      return;
    }

    setIsSaving(true);
    setErrors({});

    try {
      const data = await caregiverService.updateApprovedProfile(value);
      onSaved(data.application);
      showToast(`${title} saved`, "success");
      setDraft(null);
    } catch (error) {
      const normalized = normalizeApiError(error);
      setErrors({ ...(normalized.details || {}), form: normalized.message });
    } finally {
      setIsSaving(false);
    }
  }

  const otherErrors = Object.keys(errors).filter(
    (key) => key !== "form" && errors[key] && !fields.includes(key.split(".")[0]),
  );

  return (
    <section
      className={wide ? "panel cg-profile__section cg-profile__section--wide" : "panel cg-profile__section"}
      aria-labelledby={headingId}
      data-editing={draft ? "true" : undefined}
    >
      <div className="cg-profile__head">
        <h2 className="block__title cg-profile__label" id={headingId}>{title}</h2>
        {draft === null && (
          <button type="button" className="cg-text-button" onClick={startEditing}>
            Edit<span className="sr-only"> {name}</span>
          </button>
        )}
      </div>
      {draft === null ? (
        <div className="cg-profile__value">{summary}</div>
      ) : (
        <form ref={formRef} className="cg-profile__editor" noValidate onSubmit={save}>
          {errors.form && (
            <div className="alert alert--error" role="alert">
              <div>
                {errors.form}
                {otherErrors.map((key) => (
                  <span className="apply-form__extra-error" key={key}>{errors[key]}</span>
                ))}
              </div>
            </div>
          )}
          {children({ draft, patch, errors })}
          <div className="cluster">
            <Button type="submit" isLoading={isSaving}>
              {saveLabel || `Save ${name}`}
            </Button>
            <Button type="button" variant="ghost" disabled={isSaving} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
