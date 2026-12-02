import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../Button.jsx";
import { Input } from "../Input.jsx";
import { Select } from "../Select.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import {
  BANGLADESH_DISTRICTS,
  BANGLADESH_DIVISIONS,
  BLOOD_GROUP_OPTIONS,
  DISTRICT_TO_DIVISION,
  GENDER_OPTIONS,
  LANGUAGE_OPTIONS,
  PHONE_PATTERN,
  RELATIONSHIP_OPTIONS,
  cleanDate,
  todayInputValue,
} from "./profileOptions.js";

const EMPTY_PROFILE = {
  personalInformation: {
    fullName: "",
    preferredName: "",
    dateOfBirth: "",
    gender: "",
    bloodGroup: "unknown",
    phone: "",
    address: "",
    district: "",
    division: "",
    preferredLanguage: "Bangla",
    familyRelationship: "",
    careNotes: "",
  },
  medicalHistory: [],
  allergies: [],
  medications: [],
  chronicDiseases: [],
  emergencyContacts: [],
};

const NO_ERRORS = Object.freeze({});

const SECTION_NAMES = [
  "medicalHistory",
  "allergies",
  "medications",
  "chronicDiseases",
  "emergencyContacts",
];

/**
 * The fields the backend requires, in the order they appear on screen, with the
 * words used beside the submit button when one is missing.
 * (`backend/middleware/validateElderlyProfile.js`, validatePersonalInformation.)
 */
const REQUIRED_FIELDS = [
  ["fullName", "Enter their full name.", "full name"],
  ["dateOfBirth", "Choose their date of birth.", "date of birth"],
  ["gender", "Choose a gender.", "gender"],
  ["familyRelationship", "Choose your relationship to them.", "your relationship"],
  ["district", "Choose the district they live in.", "district"],
  ["division", "Choose the division.", "division"],
  ["address", "Enter their home address.", "home address"],
];

/**
 * Creates a clean form value from an API profile or the empty template.
 * @param {Record<string, unknown>|null} profile - Existing profile for edit mode.
 * @returns {Record<string, unknown>} Form-safe profile without Mongoose metadata.
 * @sideEffects None.
 */
function createInitialValue(profile) {
  if (!profile) {
    // structuredClone makes an independent copy so form edits cannot alter the template.
    return structuredClone(EMPTY_PROFILE);
  }

  const initialValue = {
    personalInformation: {
      ...EMPTY_PROFILE.personalInformation,
      ...profile.personalInformation,
      dateOfBirth: cleanDate(profile.personalInformation.dateOfBirth),
    },
  };

  for (const sectionName of SECTION_NAMES) {
    const sourceItems = profile[sectionName] || [];
    const cleanItems = [];

    for (const item of sourceItems) {
      cleanItems.push({
        ...item,
        diagnosisDate: cleanDate(item.diagnosisDate),
        startDate: cleanDate(item.startDate),
        endDate: cleanDate(item.endDate),
      });
    }

    initialValue[sectionName] = cleanItems;
  }

  return initialValue;
}

/**
 * Checks the personal details against what the backend requires, before sending.
 * @param {Record<string, string>} personal - Personal-information form values.
 * @returns {Record<string, string>} Field name → message, for each field that would be refused.
 * @sideEffects None.
 */
function findProblems(personal) {
  const problems = {};

  for (const [name, message] of REQUIRED_FIELDS) {
    if (!String(personal[name] || "").trim()) {
      problems[name] = message;
    }
  }

  if (personal.dateOfBirth && personal.dateOfBirth > todayInputValue()) {
    problems.dateOfBirth = "Date of birth cannot be in the future.";
  }

  if (String(personal.phone || "").trim() && !PHONE_PATTERN.test(String(personal.phone).trim())) {
    problems.phone = "Enter a valid phone number, for example +880 1712-345678.";
  }

  return problems;
}

/**
 * Joins the names of the missing fields into one sentence for the hint beside the button.
 * @param {Record<string, string>} problems - Result of `findProblems`.
 * @returns {string} For example "Still needed: date of birth and district." or "".
 * @sideEffects None.
 */
function describeMissing(problems) {
  const names = [];

  for (const [name, , word] of REQUIRED_FIELDS) {
    // Division is filled from the district, so it is only named when the district is known but unmapped.
    if (problems[name] && !(name === "division" && problems.district)) {
      names.push(word);
    }
  }

  if (names.length === 0) {
    return problems.phone || problems.dateOfBirth ? "Check the highlighted field." : "";
  }

  if (names.length === 1) {
    return `Still needed: ${names[0]}.`;
  }

  return `Still needed: ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}.`;
}

/**
 * Groups related fields of the create screen in a grey panel with a title.
 * The in-place editor on the profile page is already inside a panel, so there
 * (`plain`) the fields are rendered as they are.
 * @param {{title: string, plain: boolean, children: import("react").ReactNode}} props - Panel title, whether to skip the panel, and the fields.
 * @returns {import("react").ReactElement} The fields, in a panel unless `plain`.
 * @sideEffects None.
 */
function FormGroup({ title, plain, children }) {
  if (plain) {
    return <>{children}</>;
  }

  return (
    <section className="panel profile-form__group" aria-label={title}>
      <h2 className="block__title profile-form__group-title">{title}</h2>
      <div className="form-grid profile-form__fields">{children}</div>
    </section>
  );
}

/**
 * The parent's personal details as one screen.
 *
 * `variant="create"` (default) asks only for the six things the backend needs to
 * create a profile: name, date of birth, gender, your relationship, district and
 * home address. The division is filled from the district and still sent.
 * Everything else is added later on the profile page, section by section.
 *
 * `variant="personal"` is the same form used in place on the profile page: the
 * same six plus the optional personal details (known-as name, phone, blood group,
 * language), with a Cancel button.
 *
 * @param {{initialProfile?: object|null, onSubmit: (value: object) => Promise<void>, isSubmitting?: boolean, errors?: object, submitLabel?: string, variant?: "create"|"personal", onCancel?: () => void, idPrefix?: string}} props - Initial data and submission state.
 * @returns {import("react").ReactElement} One-screen profile form.
 * @sideEffects Manages form state and calls `onSubmit` with the complete profile value.
 */
export function ProfileForm({
  initialProfile = null,
  onSubmit,
  isSubmitting = false,
  errors = NO_ERRORS,
  submitLabel = "Add parent",
  variant = "create",
  onCancel,
  idPrefix = "profile",
}) {
  const [value, setValue] = useState(() => createInitialValue(initialProfile));
  const [hasTriedSubmit, setHasTriedSubmit] = useState(false);
  const [editedSinceServer, setEditedSinceServer] = useState({});
  const formRef = useRef(null);
  const personal = value.personalInformation;
  const isPersonalEdit = variant === "personal";

  useEffect(() => {
    const initialValue = createInitialValue(initialProfile);
    setValue(initialValue);
  }, [initialProfile]);

  useEffect(() => {
    // A new server answer makes every field's server message current again.
    setEditedSinceServer({});
  }, [errors]);

  const problems = useMemo(() => findProblems(personal), [personal]);
  const missingHint = hasTriedSubmit ? describeMissing(problems) : "";
  const districtIsMapped = Boolean(DISTRICT_TO_DIVISION[personal.district]);

  /**
   * Returns the message to show under one field: the client check after a submit
   * attempt, else the server's message until the field is edited again.
   * @param {string} name - Personal-information field name.
   * @returns {string|undefined} Message, or undefined when the field is fine.
   * @sideEffects None.
   */
  function fieldError(name) {
    if (hasTriedSubmit && problems[name]) {
      return problems[name];
    }

    if (!editedSinceServer[name]) {
      return errors[`personalInformation.${name}`];
    }

    return undefined;
  }

  /**
   * Stores one personal-information value.
   * @param {string} name - Field name.
   * @param {string} fieldValue - New value.
   * @returns {void}
   * @sideEffects Updates local form state.
   */
  function setPersonalField(name, fieldValue) {
    setEditedSinceServer((current) => (current[name] ? current : { ...current, [name]: true }));
    setValue((current) => {
      return {
        ...current,
        personalInformation: {
          ...current.personalInformation,
          [name]: fieldValue,
        },
      };
    });
  }

  /**
   * Updates one personal-information field.
   * @param {import("react").ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>} event - Changed form field.
   * @returns {void}
   * @sideEffects Updates local form state.
   */
  function updatePersonal(event) {
    const { name, value: fieldValue } = event.target;
    setPersonalField(name, fieldValue);
  }

  /**
   * Stores a selected Bangladesh district and fills its division automatically.
   * @param {import("react").ChangeEvent<HTMLSelectElement>} event - District selection event.
   * @returns {void}
   * @sideEffects Updates the district and division in local profile state.
   */
  function updateDistrict(event) {
    const district = event.target.value;
    const division = DISTRICT_TO_DIVISION[district] || value.personalInformation.division;

    setEditedSinceServer((current) => ({ ...current, district: true, division: true }));
    setValue((current) => {
      return {
        ...current,
        personalInformation: {
          ...current.personalInformation,
          district,
          division,
        },
      };
    });
  }

  /**
   * Sends the profile once every required detail is present.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission.
   * @returns {Promise<void>}
   * @sideEffects Shows what is missing, or invokes the supplied API submission.
   */
  async function handleSubmit(event) {
    event.preventDefault();

    if (Object.keys(problems).length > 0) {
      setHasTriedSubmit(true);
      // Move to the first field that needs attention once its message has rendered.
      window.requestAnimationFrame(() => {
        const firstInvalid = formRef.current?.querySelector('[aria-invalid="true"]');
        const target = firstInvalid?.matches("fieldset")
          ? firstInvalid.querySelector("input")
          : firstInvalid;
        target?.focus();
      });
      return;
    }

    await onSubmit(value);
  }

  return (
    <form
      className={isPersonalEdit ? "profile-form form-grid" : "profile-form profile-form--panels"}
      ref={formRef}
      noValidate
      onSubmit={handleSubmit}
    >
      {errors.form && (
        <div className="alert alert--error" role="alert">{errors.form}</div>
      )}

      <FormGroup title="About your parent" plain={isPersonalEdit}>
      <Input
        id={`${idPrefix}-fullName`}
        name="fullName"
        label="Full name"
        autoComplete="off"
        maxLength={100}
        value={personal.fullName}
        onChange={updatePersonal}
        error={fieldError("fullName")}
        required
      />

      {isPersonalEdit && (
        <Input
          id={`${idPrefix}-preferredName`}
          name="preferredName"
          label="Known at home as"
          hint="Optional. Shown only here on the profile; everywhere else uses the full name."
          autoComplete="off"
          maxLength={100}
          value={personal.preferredName}
          onChange={updatePersonal}
          error={fieldError("preferredName")}
        />
      )}

      <Input
        id={`${idPrefix}-dateOfBirth`}
        name="dateOfBirth"
        type="date"
        label="Date of birth"
        fieldClassName="profile-form__short"
        max={todayInputValue()}
        value={personal.dateOfBirth}
        onChange={updatePersonal}
        error={fieldError("dateOfBirth")}
        required
      />

      <ChoiceChips
        legend="Gender"
        name={`${idPrefix}-gender`}
        options={GENDER_OPTIONS}
        value={personal.gender}
        onChange={(gender) => setPersonalField("gender", gender)}
        error={fieldError("gender")}
      />

      <ChoiceChips
        legend="Your relationship to them"
        name={`${idPrefix}-familyRelationship`}
        options={RELATIONSHIP_OPTIONS}
        allowOther
        otherInputLabel="Your relationship to them"
        otherPlaceholder="For example niece, brother, family friend"
        value={personal.familyRelationship}
        onChange={(relationship) => setPersonalField("familyRelationship", relationship)}
        error={fieldError("familyRelationship")}
      />
      </FormGroup>

      <FormGroup title="Where they live" plain={isPersonalEdit}>
      <Select
        id={`${idPrefix}-district`}
        name="district"
        label="District"
        placeholder="Choose a district"
        fieldClassName="profile-form__short"
        options={BANGLADESH_DISTRICTS}
        value={personal.district}
        onChange={updateDistrict}
        error={fieldError("district")}
        hint={districtIsMapped ? `${personal.division} division` : undefined}
        required
      >
        {personal.district && !BANGLADESH_DISTRICTS.includes(personal.district) && (
          <option value={personal.district}>{personal.district}</option>
        )}
      </Select>

      {personal.district && !districtIsMapped && (
        <Select
          id={`${idPrefix}-division`}
          name="division"
          label="Division"
          placeholder="Choose a division"
          fieldClassName="profile-form__short"
          options={BANGLADESH_DIVISIONS}
          value={personal.division}
          onChange={updatePersonal}
          error={fieldError("division")}
          required
        >
          {personal.division && !BANGLADESH_DIVISIONS.includes(personal.division) && (
            <option value={personal.division}>{personal.division}</option>
          )}
        </Select>
      )}

      <Input
        id={`${idPrefix}-address`}
        name="address"
        label="Home address"
        hint="House, road and area."
        autoComplete="off"
        maxLength={300}
        value={personal.address}
        onChange={updatePersonal}
        error={fieldError("address")}
        required
      />

      {isPersonalEdit && (
        <>
          <Input
            id={`${idPrefix}-phone`}
            name="phone"
            type="tel"
            label="Phone"
            hint="Optional. Their own number."
            fieldClassName="profile-form__short"
            autoComplete="off"
            maxLength={30}
            value={personal.phone}
            onChange={updatePersonal}
            error={fieldError("phone")}
          />
          <Select
            id={`${idPrefix}-bloodGroup`}
            name="bloodGroup"
            label="Blood group"
            fieldClassName="profile-form__short"
            options={BLOOD_GROUP_OPTIONS}
            value={personal.bloodGroup || "unknown"}
            onChange={updatePersonal}
            error={fieldError("bloodGroup")}
          />
          <ChoiceChips
            legend="Language they prefer"
            name={`${idPrefix}-preferredLanguage`}
            options={LANGUAGE_OPTIONS}
            allowOther
            otherInputLabel="Language they prefer"
            otherPlaceholder="For example Sylheti or Chittagonian"
            value={personal.preferredLanguage}
            onChange={(language) => setPersonalField("preferredLanguage", language)}
            error={fieldError("preferredLanguage")}
          />
        </>
      )}
      </FormGroup>

      <div className="profile-form__actions">
        <Button type="submit" isLoading={isSubmitting}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" disabled={isSubmitting} onClick={onCancel}>
            Cancel
          </Button>
        )}
        {missingHint && (
          <p className="field__hint profile-form__missing" role="status">{missingHint}</p>
        )}
      </div>
    </form>
  );
}
