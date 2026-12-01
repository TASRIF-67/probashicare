import { useEffect, useRef, useState } from "react";
import { Button } from "../Button.jsx";
import { FileCheckIcon } from "../Icons.jsx";
import { Input } from "../Input.jsx";
import { ConfirmDialog } from "../ui/ConfirmDialog.jsx";
import {
  AvailabilityEditor,
  BioField,
  NumberStepper,
  RateFields,
  ServiceAreaField,
  ServiceTypesField,
  SkillsLanguagesFields,
} from "./CaregiverFields.jsx";
import {
  checkDocumentFile,
  suggestBio,
  toFormValue,
  validateCaregiverFields,
  withAvailabilityField,
  withAvailabilityPeriod,
  withWeekdaySchedule,
  withoutAvailability,
} from "./caregiverProfileModel.js";

const APPLICATION_STEPS = [
  {
    label: "About you",
    fields: ["phone", "yearsOfExperience", "skills", "languages", "serviceArea", "bio"],
  },
  {
    label: "Rates and availability",
    fields: ["hourlyRate", "monthlyRate", "supportedServiceTypes", "availability", "verificationDocument"],
  },
];

const LAST_STEP_INDEX = APPLICATION_STEPS.length - 1;

/**
 * Finds the application step containing the first server validation error.
 * @param {Record<string, string>} errors - Field errors returned by the API.
 * @returns {number} Matching step index, or -1 for no field-specific error.
 * @sideEffects None.
 */
function findErrorStep(errors) {
  for (let stepIndex = 0; stepIndex < APPLICATION_STEPS.length; stepIndex += 1) {
    for (const fieldName in errors) {
      const baseName = fieldName.split(".")[0];

      if (errors[fieldName] && APPLICATION_STEPS[stepIndex].fields.includes(baseName)) {
        return stepIndex;
      }
    }
  }

  return -1;
}

/**
 * Chooses the step a returned application should open on, from the reviewer's
 * own words: rates, hours, services and the document live on the second step.
 * When the reason names both steps, or neither, the caregiver starts at the first.
 * @param {object} application - Application as loaded.
 * @returns {number} Step index to open.
 * @sideEffects None.
 */
function findInitialStep(application) {
  if (application.applicationStatus !== "rejected") {
    return 0;
  }

  const reason = String(application.rejectionReason || "").toLowerCase();
  const namesFirstStep = /phone|experience|skill|language|area|neighbou?rhood|district|bio|about/.test(reason);
  const namesSecondStep = /rate|price|taka|availab|hour|schedule|service|document|nid|passport|photo|scan|identity|upload/.test(reason);

  return namesSecondStep && !namesFirstStep ? 1 : 0;
}

/**
 * Renders the caregiver application in two steps: "About you", then "Rates and
 * availability" (with the identity document when the server requires one).
 * @param {{application: object, errors?: object, isBusy?: boolean, onSaveDraft?: Function, onSubmitApplication?: Function}} props - Application data and actions.
 * @returns {import("react").ReactElement} Two-step caregiver application form.
 * @sideEffects Manages form/file/step state and invokes supplied async actions.
 */
export function CaregiverApplicationForm({
  application,
  errors = {},
  isBusy = false,
  onSaveDraft,
  onSubmitApplication,
}) {
  const formRef = useRef(null);
  const [value, setValue] = useState(() => toFormValue(application));
  const [documentFile, setDocumentFile] = useState(null);
  const [documentError, setDocumentError] = useState("");
  const [fileInputKey, setFileInputKey] = useState(0);
  const [currentStep, setCurrentStep] = useState(() => findInitialStep(application));
  const [localErrors, setLocalErrors] = useState({});
  const [isEditingPhone, setIsEditingPhone] = useState(() => !application.phone);
  const [isConfirmingSubmit, setIsConfirmingSubmit] = useState(false);
  const [pendingAction, setPendingAction] = useState("");

  const isRejected = application.applicationStatus === "rejected";
  const requiresDocument = Boolean(application.isVerificationDocumentRequired);
  const storedDocument = application.verificationDocument?.publicId ? application.verificationDocument : null;
  const submitLabel = isRejected ? "Resubmit application" : "Submit application";
  const applicationId = application._id;
  const storedDocumentId = storedDocument?.publicId || "";
  const shownErrors = { ...localErrors, ...errors };

  // The form resets only for a different application. A saved draft or an
  // uploaded document comes back as the same application, and must not throw
  // away the step or anything typed since.
  useEffect(() => {
    setValue(toFormValue(application));
    setDocumentFile(null);
    setDocumentError("");
    setLocalErrors({});
    setCurrentStep(findInitialStep(application));
    setIsEditingPhone(!application.phone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationId]);

  // Once a chosen file is stored on the server it is no longer pending here.
  useEffect(() => {
    setDocumentFile(null);
    setFileInputKey((current) => current + 1);
  }, [storedDocumentId]);

  useEffect(() => {
    const errorStep = findErrorStep(errors);

    if (errorStep >= 0) {
      setCurrentStep(errorStep);
    }

    if (errors.phone) {
      setIsEditingPhone(true);
    }
  }, [errors]);

  useEffect(() => {
    if (!isBusy) {
      setPendingAction("");
    }
  }, [isBusy]);

  /**
   * Merges changed fields into the form value and clears their local messages.
   * @param {Record<string, unknown>} patch - Changed fields.
   * @returns {void}
   * @sideEffects Updates component form state.
   */
  function patchValue(patch) {
    setValue(function updateApplication(current) {
      return {
        ...current,
        ...patch,
      };
    });
    setLocalErrors(function clearChangedFields(current) {
      const next = { ...current };

      for (const fieldName of Object.keys(patch)) {
        delete next[fieldName];
      }

      return next;
    });
  }

  /**
   * Updates a scalar application field.
   * @param {import("react").ChangeEvent<HTMLInputElement|HTMLTextAreaElement>} event - Changed field event.
   * @returns {void}
   * @sideEffects Updates component form state.
   */
  function handleChange(event) {
    patchValue({ [event.target.name]: event.target.value });
  }

  /**
   * Replaces the availability rows and clears their local messages.
   * @param {(rows: object[]) => object[]} change - Pure edit of the rows.
   * @returns {void}
   * @sideEffects Updates component form state.
   */
  function changeAvailability(change) {
    setValue(function updateAvailabilityRows(current) {
      return {
        ...current,
        availability: change(current.availability),
      };
    });
    setLocalErrors(function clearAvailabilityErrors(current) {
      const next = {};

      for (const fieldName of Object.keys(current)) {
        if (!fieldName.startsWith("availability")) {
          next[fieldName] = current[fieldName];
        }
      }

      return next;
    });
  }

  /**
   * Updates one availability field without mutating existing rows.
   * @param {number} index - Availability entry position.
   * @param {string} field - Entry field name.
   * @param {string} nextValue - New field value.
   * @returns {void}
   * @sideEffects Updates component form state.
   */
  function updateAvailability(index, field, nextValue) {
    changeAvailability((rows) => withAvailabilityField(rows, index, field, nextValue));
  }

  /**
   * Adds one standard availability period on the first weekday without one.
   * @returns {void}
   * @sideEffects Adds a 09:00–17:00 row to form state.
   */
  function addAvailabilityPeriod() {
    changeAvailability(withAvailabilityPeriod);
  }

  /**
   * Adds missing Monday-to-Friday rows with standard daytime hours.
   * @returns {void}
   * @sideEffects Updates availability form state.
   */
  function addWeekdaySchedule() {
    changeAvailability(withWeekdaySchedule);
  }

  /**
   * Removes one availability row while preserving all other rows.
   * @param {number} index - Availability entry position.
   * @returns {void}
   * @sideEffects Updates component form state.
   */
  function removeAvailability(index) {
    changeAvailability((rows) => withoutAvailability(rows, index));
  }

  /**
   * Accepts a chosen identity document after checking its type and size.
   * @param {import("react").ChangeEvent<HTMLInputElement>} event - File input event.
   * @returns {void}
   * @sideEffects Updates file state; clears the input when the file cannot be used.
   */
  function handleDocumentChange(event) {
    const file = event.target.files?.[0] || null;
    const problem = checkDocumentFile(file);

    setDocumentError(problem);
    setDocumentFile(problem ? null : file);
    setLocalErrors(function clearDocumentError(current) {
      const { verificationDocument: _removed, ...rest } = current;
      return rest;
    });

    if (problem) {
      setFileInputKey((current) => current + 1);
    }
  }

  /**
   * Checks one step against the submission rules and shows any messages next
   * to their fields.
   * @param {number} stepIndex - Step that should be validated.
   * @returns {boolean} True when every field in the step is valid.
   * @sideEffects May change the active step and move focus to the first problem.
   */
  function validateStep(stepIndex) {
    const stepErrors = validateCaregiverFields(value, APPLICATION_STEPS[stepIndex].fields, {
      requireDocument: requiresDocument,
      hasDocument: Boolean(storedDocument || documentFile),
    });

    if (Object.keys(stepErrors).length === 0) {
      return true;
    }

    setLocalErrors(stepErrors);
    setCurrentStep(stepIndex);

    if (stepErrors.phone) {
      setIsEditingPhone(true);
    }

    /**
     * Brings the first marked field into view after React shows its step.
     * @returns {void}
     * @sideEffects Scrolls and moves focus.
     */
    function showFirstProblem() {
      const marked = formRef.current?.querySelector('[aria-invalid="true"]');

      if (!marked) {
        return;
      }

      const control = marked.matches("input, select, textarea") ? marked : marked.querySelector("input, select, textarea, button");
      marked.scrollIntoView({ block: "center" });
      control?.focus({ preventScroll: true });
    }

    window.setTimeout(showFirstProblem, 0);
    return false;
  }

  /**
   * Opens a selected application step.
   * @param {number} stepIndex - Step position selected by the user.
   * @returns {void}
   * @sideEffects Updates current step state and returns to the top of the form.
   */
  function openStep(stepIndex) {
    setCurrentStep(stepIndex);
    window.scrollTo({ top: 0 });
  }

  /**
   * Validates the current step and advances when it is complete.
   * @returns {void}
   * @sideEffects May display validation or update current step state.
   */
  function openNextStep() {
    if (validateStep(currentStep)) {
      openStep(currentStep + 1);
    }
  }

  /**
   * Returns to the previous application step.
   * @returns {void}
   * @sideEffects Updates current step state.
   */
  function openPreviousStep() {
    if (currentStep > 0) {
      openStep(currentStep - 1);
    }
  }

  /**
   * Saves the current application as a draft without requiring all steps.
   * The step stays where it is.
   * @returns {Promise<void>}
   * @sideEffects Calls the supplied draft action.
   */
  async function saveDraft() {
    if (onSaveDraft) {
      setPendingAction("draft");
      await onSaveDraft(value, documentFile);
    }
  }

  /**
   * Validates all steps, then asks for confirmation before submitting.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission event.
   * @returns {void}
   * @sideEffects May show validation messages or open the confirmation.
   */
  function handleSubmit(event) {
    event.preventDefault();

    if (currentStep < LAST_STEP_INDEX) {
      openNextStep();
      return;
    }

    for (let stepIndex = 0; stepIndex <= LAST_STEP_INDEX; stepIndex += 1) {
      if (!validateStep(stepIndex)) {
        return;
      }
    }

    setIsConfirmingSubmit(true);
  }

  /**
   * Sends the confirmed application for review.
   * @returns {Promise<void>}
   * @sideEffects Calls the supplied submit action.
   */
  async function submitConfirmed() {
    setIsConfirmingSubmit(false);

    if (onSubmitApplication) {
      setPendingAction("submit");
      await onSubmitApplication(value, documentFile);
    }
  }

  const unplacedErrors = Object.keys(errors).filter(
    (fieldName) => fieldName !== "form" && fieldName !== "load" && errors[fieldName] && findErrorStep({ [fieldName]: errors[fieldName] }) < 0,
  );
  const applicantName = application.user?.name || "";

  return (
    <form ref={formRef} className="apply-form shell-reading" noValidate onSubmit={handleSubmit}>
      {errors.form && (
        <div className="alert alert--error" role="alert">
          <div>
            {errors.form}
            {unplacedErrors.map((fieldName) => (
              <span className="apply-form__extra-error" key={fieldName}>{errors[fieldName]}</span>
            ))}
          </div>
        </div>
      )}

      <section className="apply-step" aria-labelledby="apply-step-about" hidden={currentStep !== 0}>
        <StepHeading id="apply-step-about" step={1} title="About you" />

        <div className="panel apply-group">
          {isEditingPhone ? (
            <Input
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              label="Phone number"
              hint="Families and the ProbashiCare team reach you on this number."
              value={value.phone}
              onChange={handleChange}
              error={shownErrors.phone}
              required
            />
          ) : (
            <p className="apply-identity">
              <span>
                Applying as <strong>{applicantName || "you"}</strong>, phone{" "}
                <span className="tabular apply-identity__phone">{value.phone}</span>
              </span>
              <button type="button" className="cg-text-button" onClick={() => setIsEditingPhone(true)}>
                Change phone
              </button>
            </p>
          )}

          <NumberStepper
            label="Years of experience as a caregiver"
            value={value.yearsOfExperience}
            onChange={(years) => patchValue({ yearsOfExperience: years })}
            min={0}
            max={60}
            hint="Use 0 if you are starting out."
            error={shownErrors.yearsOfExperience}
          />
        </div>

        <div className="panel apply-group">
          <SkillsLanguagesFields
            key={applicationId}
            skills={value.skills}
            languages={value.languages}
            onChange={patchValue}
            errors={shownErrors}
          />
        </div>

        <div className="panel apply-group">
          <ServiceAreaField
            value={value.serviceArea}
            onChange={(serviceArea) => patchValue({ serviceArea })}
            error={shownErrors.serviceArea}
          />

          <BioField
            value={value.bio}
            onChange={(bio) => patchValue({ bio })}
            error={shownErrors.bio}
            suggestion={suggestBio(value)}
          />
        </div>
      </section>

      <section className="apply-step" aria-labelledby="apply-step-rates" hidden={currentStep !== 1}>
        <StepHeading id="apply-step-rates" step={2} title="Rates and availability">
          <button type="button" className="cg-text-button" onClick={openPreviousStep}>
            Back to About you
          </button>
        </StepHeading>

        <div className="panel apply-group">
          <RateFields
            hourlyRate={value.hourlyRate}
            monthlyRate={value.monthlyRate}
            onChange={patchValue}
            errors={shownErrors}
          />

          <ServiceTypesField
            value={value.supportedServiceTypes}
            onChange={(supportedServiceTypes) => patchValue({ supportedServiceTypes })}
            error={shownErrors.supportedServiceTypes}
          />
        </div>

        <div className="panel apply-group">
          <AvailabilityEditor
            availability={value.availability}
            errors={shownErrors}
            onUpdate={updateAvailability}
            onAdd={addAvailabilityPeriod}
            onAddWeekdays={addWeekdaySchedule}
            onRemove={removeAvailability}
          />
        </div>

        {requiresDocument && (
          <div className="panel apply-group">
            <div className="field apply-document">
              <label className="field__label" htmlFor="caregiver-document">Identity document</label>
              <p className="field__hint" id="caregiver-document-hint">
                A clear photo or scan of your NID or passport. PDF, JPG or PNG, up to 5 MB. Only the admin who
                reviews your application sees it.
              </p>
              {storedDocument && !documentFile && (
                <p className="apply-document__status">
                  <FileCheckIcon size={18} aria-hidden="true" />
                  <span>
                    On file: {storedDocument.originalName || "your document"}. Choose a file only to replace it.
                  </span>
                </p>
              )}
              <input
                key={fileInputKey}
                id="caregiver-document"
                className="input"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                aria-describedby="caregiver-document-hint"
                aria-invalid={documentError || shownErrors.verificationDocument ? true : undefined}
                onChange={handleDocumentChange}
              />
              {documentFile && (
                <p className="field__hint">
                  {documentFile.name} is uploaded when you save the draft or submit.
                </p>
              )}
              {(documentError || shownErrors.verificationDocument) && (
                <p className="field__error" role="alert">
                  {documentError || shownErrors.verificationDocument}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      <div className="shell-actionbar apply-actions">
        <Button
          type="button"
          variant="secondary"
          isLoading={isBusy && pendingAction === "draft"}
          disabled={isBusy}
          onClick={saveDraft}
        >
          Save draft
        </Button>
        {/* Distinct keys: were React to reuse one element, the click on
            "Continue" would finish on a submit button and submit the form. */}
        {currentStep < LAST_STEP_INDEX ? (
          <Button key="continue" type="button" disabled={isBusy} onClick={openNextStep}>
            Continue
          </Button>
        ) : (
          <Button key="submit" type="submit" isLoading={isBusy && pendingAction === "submit"} disabled={isBusy}>
            {submitLabel}
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={isConfirmingSubmit}
        title={isRejected ? "Resubmit your application?" : "Submit your application?"}
        body={`An admin checks your details${requiresDocument ? " and your identity document" : ""}, then approves the application or returns it to you with the reason. You cannot change it while it is being reviewed.`}
        confirmLabel={submitLabel}
        cancelLabel="Keep editing"
        onConfirm={submitConfirmed}
        onCancel={() => setIsConfirmingSubmit(false)}
      />
    </form>
  );
}

/**
 * The heading of one application step with its simple "Step 1 of 2" indicator.
 * @param {{id: string, step: number, title: string, children?: import("react").ReactNode}} props - Heading id, the step number (from 1), its title and an optional action shown beside it.
 * @returns {import("react").ReactElement} Step heading.
 * @sideEffects None.
 */
function StepHeading({ id, step, title, children }) {
  return (
    <div className="apply-step__head">
      <p className="apply-step__count">
        <span className="apply-step__bars" aria-hidden="true">
          {APPLICATION_STEPS.map((entry, index) => (
            <span className="apply-step__bar" data-reached={index < step ? "true" : undefined} key={entry.label} />
          ))}
        </span>
        Step {step} of {APPLICATION_STEPS.length}
      </p>
      <div className="apply-step__row">
        <h2 className="apply-step__title" id={id}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
