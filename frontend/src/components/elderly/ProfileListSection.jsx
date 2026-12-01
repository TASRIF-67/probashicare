import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../Button.jsx";
import { Input } from "../Input.jsx";
import { Select } from "../Select.jsx";
import { Textarea } from "../Textarea.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { ConfirmDialog } from "../ui/ConfirmDialog.jsx";
import { StatusTag } from "../ui/StatusTag.jsx";
import { useToast } from "../../context/ToastContext.jsx";
import { formatCalendarDate } from "../../lib/careTime.js";
import { normalizeApiError } from "../../services/api.js";
import { elderlyProfileService } from "../../services/elderlyProfileService.js";
import {
  ALLERGY_TYPE_OPTIONS,
  CONTACT_RELATIONSHIP_OPTIONS,
  MEDICAL_STATUS_OPTIONS,
  MEDICINE_FORM_OPTIONS,
  PHONE_PATTERN,
  SEVERITY_OPTIONS,
  cleanDate,
  readProfileError,
} from "./profileOptions.js";

const DATE_OPTIONS = { weekday: false, year: true };

/**
 * A stored calendar date as "4 Nov 2019".
 * @param {string|Date|null} value - Date-only value.
 * @returns {string} Date text, or "".
 * @sideEffects None.
 */
function formatRecordDate(value) {
  return value ? formatCalendarDate(value, DATE_OPTIONS) : "";
}

/**
 * Joins the parts of a detail line that have a value.
 * @param {Array<string|false|null|undefined>} parts - Candidate parts.
 * @returns {string} Parts joined with a middle dot.
 * @sideEffects None.
 */
function joinParts(parts) {
  return parts.filter(Boolean).join(" · ");
}

/**
 * One entry form per list section: what is asked first (`short`), what waits
 * behind "More details" (`more`), and how a saved entry reads as a row.
 *
 * Required fields mirror the backend: medication name, allergen, condition /
 * disease name; an emergency contact needs name, relationship and a valid phone
 * (`backend/middleware/validateElderlyProfile.js`).
 */
export const PROFILE_SECTIONS = {
  medications: {
    title: "Medications",
    tabLabel: "Medications",
    noun: "medication",
    addLabel: "Add a medication",
    emptyTitle: "No medications listed yet",
    emptyBody: "List what they take and when, so everyone caring for them reads the same thing.",
    nameField: "name",
    blank: {
      name: "",
      dosage: "",
      isActive: true,
      strength: "",
      form: "",
      reason: "",
      prescribingDoctor: "",
      startDate: "",
      endDate: "",
      notes: "",
    },
    short: [
      { name: "name", label: "Medicine name", required: true, maxLength: 150, requiredMessage: "Enter the medicine's name." },
      { name: "dosage", label: "Dose and timing", hint: "For example: 1 tablet after breakfast.", maxLength: 150 },
      {
        name: "isActive",
        label: "Are they taking it now?",
        type: "boolean-choice",
        options: [{ value: "yes", label: "Taking it now" }, { value: "no", label: "Stopped" }],
      },
    ],
    more: [
      { name: "strength", label: "Strength", hint: "For example: 5 mg.", maxLength: 80 },
      { name: "form", label: "Form", type: "select", options: MEDICINE_FORM_OPTIONS },
      { name: "reason", label: "What it is for", maxLength: 300, wide: true },
      { name: "prescribingDoctor", label: "Prescribed by", maxLength: 200, wide: true },
      { name: "startDate", label: "Started on", type: "date" },
      { name: "endDate", label: "Ended on", type: "date" },
      { name: "notes", label: "Notes", type: "textarea", maxLength: 500, wide: true },
    ],
    sort: (left, right) => Number(right.isActive !== false) - Number(left.isActive !== false),
    describe: (item) => ({
      title: joinParts([item.name]) + (item.strength ? ` ${item.strength}` : ""),
      tag: item.isActive === false
        ? <StatusTag tone="neutral" label="Stopped" icon="x" />
        : <StatusTag tone="done" label="Taking now" />,
      muted: item.isActive === false,
      lines: [
        item.dosage,
        joinParts([
          item.reason && `For ${item.reason.charAt(0).toLowerCase()}${item.reason.slice(1)}`,
          item.prescribingDoctor && `Prescribed by ${item.prescribingDoctor}`,
        ]),
        joinParts([
          item.startDate && `Started ${formatRecordDate(item.startDate)}`,
          item.endDate && `Ended ${formatRecordDate(item.endDate)}`,
        ]),
      ],
      note: item.notes,
    }),
  },

  allergies: {
    title: "Allergies",
    tabLabel: "Allergies",
    noun: "allergy",
    addLabel: "Add an allergy",
    emptyTitle: "No allergies listed yet",
    emptyBody: "Medicine, food and other allergies appear here. A severe allergy is shown at the top of the profile.",
    nameField: "allergen",
    blank: { allergen: "", severity: "unknown", type: "other", reaction: "", notes: "" },
    short: [
      { name: "allergen", label: "Allergic to", required: true, wide: true, maxLength: 150, requiredMessage: "Enter what they are allergic to." },
      { name: "severity", label: "How severe is it?", type: "chips", options: SEVERITY_OPTIONS, wide: true },
    ],
    more: [
      { name: "type", label: "Kind of allergy", type: "chips", options: ALLERGY_TYPE_OPTIONS, wide: true },
      { name: "reaction", label: "What happens", hint: "For example: skin rash, swelling.", maxLength: 300, wide: true },
      { name: "notes", label: "Notes", type: "textarea", maxLength: 500, wide: true },
    ],
    sort: (left, right) => Number(right.severity === "severe") - Number(left.severity === "severe"),
    describe: (item) => ({
      title: item.allergen,
      tag: <StatusTag status={item.severity || "unknown"} domain="severity" />,
      lines: [
        joinParts([
          ALLERGY_TYPE_OPTIONS.find((option) => option.value === item.type)?.label,
          item.reaction,
        ]),
      ],
      note: item.notes,
    }),
  },

  chronicDiseases: {
    title: "Health conditions",
    tabLabel: "Conditions",
    noun: "condition",
    addLabel: "Add a condition",
    emptyTitle: "No health conditions listed yet",
    emptyBody: "Long-term conditions such as diabetes or high blood pressure appear here.",
    nameField: "name",
    blank: { name: "", status: "active", diagnosisDate: "", managingDoctor: "", notes: "" },
    short: [
      { name: "name", label: "Condition", required: true, wide: true, maxLength: 150, requiredMessage: "Enter the condition's name." },
      { name: "status", label: "How is it now?", type: "chips", options: MEDICAL_STATUS_OPTIONS, wide: true },
    ],
    more: [
      { name: "diagnosisDate", label: "Diagnosed on", type: "date" },
      { name: "managingDoctor", label: "Doctor who manages it", maxLength: 200 },
      { name: "notes", label: "Notes", type: "textarea", maxLength: 500, wide: true },
    ],
    describe: (item) => ({
      title: item.name,
      tag: <StatusTag status={item.status || "unknown"} domain="medical" />,
      lines: [
        joinParts([
          item.diagnosisDate && `Diagnosed ${formatRecordDate(item.diagnosisDate)}`,
          item.managingDoctor,
        ]),
      ],
      note: item.notes,
    }),
  },

  medicalHistory: {
    title: "Medical history",
    tabLabel: "Medical history",
    noun: "entry",
    addLabel: "Add to medical history",
    emptyTitle: "No medical history listed yet",
    emptyBody: "Past operations, hospital stays and significant illnesses appear here.",
    nameField: "condition",
    blank: { condition: "", status: "unknown", diagnosisDate: "", treatmentSummary: "", hospitalOrDoctor: "", notes: "" },
    short: [
      { name: "condition", label: "Condition or event", required: true, wide: true, maxLength: 150, requiredMessage: "Enter the condition or event." },
      { name: "status", label: "How is it now?", type: "chips", options: MEDICAL_STATUS_OPTIONS, wide: true },
    ],
    more: [
      { name: "diagnosisDate", label: "Date", type: "date" },
      { name: "hospitalOrDoctor", label: "Hospital or doctor", maxLength: 200 },
      { name: "treatmentSummary", label: "Treatment", type: "textarea", maxLength: 1000, wide: true },
      { name: "notes", label: "Notes", type: "textarea", maxLength: 1000, wide: true },
    ],
    describe: (item) => ({
      title: item.condition,
      tag: <StatusTag status={item.status || "unknown"} domain="medical" />,
      lines: [
        joinParts([formatRecordDate(item.diagnosisDate), item.hospitalOrDoctor]),
        item.treatmentSummary,
      ],
      note: item.notes,
    }),
  },

  emergencyContacts: {
    title: "Emergency contacts",
    tabLabel: "Contacts",
    noun: "contact",
    addLabel: "Add a contact",
    emptyTitle: "No emergency contact yet",
    emptyBody: "Add at least one person who can be reached quickly if something happens.",
    nameField: "name",
    blank: { name: "", relationship: "", phone: "", isPrimary: false, alternativePhone: "", address: "" },
    short: [
      { name: "name", label: "Name", required: true, maxLength: 100, requiredMessage: "Enter the contact's name." },
      {
        name: "relationship",
        label: "Who are they to your parent?",
        type: "chips",
        options: CONTACT_RELATIONSHIP_OPTIONS,
        allowOther: true,
        otherPlaceholder: "For example nephew, housekeeper, doctor",
        required: true,
        requiredMessage: "Choose who they are.",
        maxLength: 80,
        wide: true,
      },
      { name: "phone", label: "Phone", type: "tel", required: true, maxLength: 30, requiredMessage: "Enter a phone number.", hint: "Include the country code, such as +880." },
      { name: "isPrimary", label: "Primary contact", type: "boolean-check", checkLabel: "Call this person first", wide: true },
    ],
    more: [
      { name: "alternativePhone", label: "Second phone", type: "tel", maxLength: 30 },
      { name: "address", label: "Address", maxLength: 300 },
    ],
    sort: (left, right) =>
      Number(Boolean(right.isPrimary)) - Number(Boolean(left.isPrimary)) || (left.priority || 0) - (right.priority || 0),
    describe: (item) => ({
      title: item.name,
      tag: item.isPrimary ? <StatusTag tone="info" label="Call first" icon="dot" /> : null,
      lines: [item.relationship, item.address],
      phones: [item.phone, item.alternativePhone].filter(Boolean),
    }),
  },
};

/**
 * Turns a stored entry (or nothing, for a new one) into editable form values.
 * @param {object} config - Section configuration.
 * @param {object|null} item - Stored entry, or null for a new one.
 * @param {object} [defaults] - Overrides for a new entry.
 * @returns {Record<string, unknown>} Draft keyed by field name.
 * @sideEffects None.
 */
function createDraft(config, item, defaults = {}) {
  const draft = {};

  for (const field of [...config.short, ...config.more]) {
    const stored = item ? item[field.name] : defaults[field.name];
    let value = stored ?? config.blank[field.name];

    if (field.type === "date") {
      value = cleanDate(value);
    }

    // A new entry starts with no chip chosen: an answer is never pre-selected.
    // Left untouched, it is stored as the schema's default ("Not known" / "Ongoing").
    if (!item && field.type === "chips" && stored === undefined) {
      value = "";
    }

    draft[field.name] = value;
  }

  return draft;
}

/**
 * True when one of the "More details" fields holds something.
 * @param {object} config - Section configuration.
 * @param {Record<string, unknown>} draft - Form values.
 * @returns {boolean} Whether the disclosure should start open.
 * @sideEffects None.
 */
function hasMoreValues(config, draft) {
  return config.more.some((field) => {
    const value = draft[field.name];
    return typeof value === "string" ? value.trim() !== "" && value !== config.blank[field.name] : false;
  });
}

/**
 * Checks one entry against the backend's rules before it is sent.
 * @param {string} sectionKey - Section name.
 * @param {object} config - Section configuration.
 * @param {Record<string, unknown>} draft - Form values.
 * @param {object[]} otherItems - The section's other stored entries.
 * @returns {Record<string, string>} Field name → message.
 * @sideEffects None.
 */
function findEntryProblems(sectionKey, config, draft, otherItems) {
  const problems = {};

  for (const field of [...config.short, ...config.more]) {
    if (field.required && !String(draft[field.name] ?? "").trim()) {
      problems[field.name] = field.requiredMessage || "This is needed.";
    }
  }

  if (sectionKey === "emergencyContacts") {
    const phone = String(draft.phone || "").trim();

    if (phone && !PHONE_PATTERN.test(phone)) {
      problems.phone = "Enter a valid phone number, for example +880 1712-345678.";
    } else if (phone) {
      const digits = phone.replace(/\D/g, "");
      const clash = otherItems.find((item) => String(item.phone || "").replace(/\D/g, "") === digits);

      if (clash) {
        problems.phone = `${clash.name || "Another contact"} already has this number. Each contact needs their own.`;
      }
    }
  }

  if (sectionKey === "medications" && draft.startDate && draft.endDate && draft.endDate < draft.startDate) {
    problems.endDate = "End date cannot be before the start date.";
  }

  return problems;
}

/**
 * Builds the entry to store from the form values, keeping fields the form does
 * not show (`_id`, a contact's `priority`).
 * @param {object} config - Section configuration.
 * @param {object|null} item - Stored entry being edited, or null.
 * @param {Record<string, unknown>} draft - Form values.
 * @returns {object} Entry for the section's `items` array.
 * @sideEffects None.
 */
function buildEntry(config, item, draft) {
  const entry = { ...(item || {}) };

  for (const field of [...config.short, ...config.more]) {
    const value = draft[field.name];

    if (field.type === "date") {
      entry[field.name] = value || null;
    } else if (field.type === "chips" && !String(value || "").trim()) {
      entry[field.name] = config.blank[field.name];
    } else if (typeof value === "string") {
      entry[field.name] = value.trim();
    } else {
      entry[field.name] = value;
    }
  }

  return entry;
}

/**
 * Renders one field of an entry form.
 * @param {{field: object, idBase: string, value: unknown, error?: string, autoFocus?: boolean, onChange: (value: unknown) => void}} props - Field definition and binding.
 * @returns {import("react").ReactElement} Labelled control.
 * @sideEffects Calls `onChange`.
 */
function EntryField({ field, idBase, value, error, autoFocus = false, onChange }) {
  const id = `${idBase}-${field.name}`;

  if (field.type === "chips") {
    return (
      <ChoiceChips
        className={field.wide ? "field--wide" : ""}
        legend={field.label}
        name={id}
        options={field.options}
        allowOther={field.allowOther}
        otherInputLabel={field.label}
        otherPlaceholder={field.otherPlaceholder}
        value={value}
        onChange={onChange}
        error={error}
      />
    );
  }

  if (field.type === "boolean-choice") {
    return (
      <ChoiceChips
        className={field.wide ? "field--wide" : ""}
        legend={field.label}
        name={id}
        variant="segmented"
        options={field.options}
        value={value === false ? "no" : "yes"}
        onChange={(next) => onChange(next === "yes")}
        error={error}
      />
    );
  }

  if (field.type === "boolean-check") {
    return (
      <ChoiceChips
        className={field.wide ? "field--wide" : ""}
        legend={field.label}
        name={id}
        multiple
        options={[{ value: "yes", label: field.checkLabel }]}
        value={value ? ["yes"] : []}
        onChange={(next) => onChange(next.includes("yes"))}
        hint={field.hint}
        error={error}
      />
    );
  }

  if (field.type === "select") {
    const known = field.options.some((option) => (typeof option === "string" ? option : option.value) === value);

    return (
      <Select
        id={id}
        label={field.label}
        wide={field.wide}
        options={field.options}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
        error={error}
      >
        {value && !known && <option value={value}>{value}</option>}
      </Select>
    );
  }

  if (field.type === "textarea") {
    return (
      <Textarea
        id={id}
        label={field.label}
        hint={field.hint}
        wide={field.wide}
        maxLength={field.maxLength}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
        error={error}
      />
    );
  }

  return (
    <Input
      id={id}
      type={field.type || "text"}
      label={field.label}
      hint={field.hint}
      wide={field.wide}
      maxLength={field.maxLength}
      autoComplete="off"
      autoFocus={autoFocus}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value)}
      error={error}
    />
  );
}

/**
 * The in-place form for one entry: the short fields first, the rest behind a
 * controlled "More details" disclosure that opens by itself when it holds a
 * value or an error.
 * @param {{sectionKey: string, config: object, item: object|null, defaults?: object, otherItems: object[], serverErrors: Record<string, string>, formError: string, busy: boolean, quickFill?: {label: string, values: object}|null, onSave: (entry: object) => void, onCancel: () => void, onRemove?: () => void}} props - Entry, section context and actions.
 * @returns {import("react").ReactElement} Entry form.
 * @sideEffects Calls `onSave` with the entry to store.
 */
function EntryForm({
  sectionKey,
  config,
  item,
  defaults,
  otherItems,
  serverErrors,
  formError,
  busy,
  quickFill = null,
  onSave,
  onCancel,
  onRemove,
}) {
  const idBase = useId();
  const formRef = useRef(null);
  const [draft, setDraft] = useState(() => createDraft(config, item, defaults));
  const [hasTried, setHasTried] = useState(false);
  const [edited, setEdited] = useState({});
  const [isMoreOpen, setIsMoreOpen] = useState(() => hasMoreValues(config, createDraft(config, item, defaults)));
  const problems = findEntryProblems(sectionKey, config, draft, otherItems);
  const moreHasError = config.more.some(
    (field) => (hasTried && problems[field.name]) || (serverErrors[field.name] && !edited[field.name]),
  );

  useEffect(() => {
    // A new answer from the server applies to every field again.
    setEdited({});
  }, [serverErrors]);

  useEffect(() => {
    // An error inside "More details" must never stay hidden behind the closed disclosure.
    if (moreHasError) {
      setIsMoreOpen(true);
    }
  }, [moreHasError]);

  /**
   * Stores one field's value.
   * @param {string} name - Field name.
   * @param {unknown} value - New value.
   * @returns {void}
   * @sideEffects Updates local form state.
   */
  function setField(name, value) {
    setEdited((current) => (current[name] ? current : { ...current, [name]: true }));
    setDraft((current) => ({ ...current, [name]: value }));
  }

  /**
   * Returns the message for one field.
   * @param {string} name - Field name.
   * @returns {string|undefined} Client message after a save attempt, else the server's until the field changes.
   * @sideEffects None.
   */
  function errorFor(name) {
    if (hasTried && problems[name]) {
      return problems[name];
    }

    return edited[name] ? undefined : serverErrors[name];
  }

  /**
   * Saves the entry when it passes the checks.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission.
   * @returns {void}
   * @sideEffects Shows field messages, or calls `onSave`.
   */
  function handleSubmit(event) {
    event.preventDefault();

    if (Object.keys(problems).length > 0) {
      setHasTried(true);
      window.requestAnimationFrame(() => {
        const firstInvalid = formRef.current?.querySelector('[aria-invalid="true"]');
        const target = firstInvalid?.matches("fieldset") ? firstInvalid.querySelector("input") : firstInvalid;
        target?.focus();
      });
      return;
    }

    onSave(buildEntry(config, item, draft));
  }

  const nameValue = String(draft[config.nameField] || "").trim();
  let saveLabel = "Save changes";

  if (!item) {
    saveLabel = nameValue ? `Add ${nameValue}` : config.addLabel;
  }

  return (
    <form className="block block--boxed profile-entry-form" ref={formRef} noValidate onSubmit={handleSubmit} aria-label={item ? `Edit ${item[config.nameField] || config.noun}` : config.addLabel}>
      {formError && <div className="alert alert--error" role="alert">{formError}</div>}

      {quickFill && !nameValue && (
        <div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              for (const [name, value] of Object.entries(quickFill.values)) {
                setField(name, value);
              }
            }}
          >
            {quickFill.label}
          </Button>
        </div>
      )}

      <div className="form-grid form-grid--two">
        {config.short.map((field, index) => (
          <EntryField
            key={field.name}
            field={field}
            idBase={idBase}
            value={draft[field.name]}
            error={errorFor(field.name)}
            autoFocus={index === 0}
            onChange={(value) => setField(field.name, value)}
          />
        ))}
      </div>

      <details
        className="profile-entry-form__more"
        open={isMoreOpen}
        onToggle={(event) => setIsMoreOpen(event.currentTarget.open)}
      >
        <summary>More details</summary>
        <div className="form-grid form-grid--two profile-entry-form__more-fields">
          {config.more.map((field) => (
            <EntryField
              key={field.name}
              field={field}
              idBase={idBase}
              value={draft[field.name]}
              error={errorFor(field.name)}
              onChange={(value) => setField(field.name, value)}
            />
          ))}
        </div>
      </details>

      <div className="profile-entry-form__actions">
        <Button type="submit" isLoading={busy}>{saveLabel}</Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Cancel</Button>
        {onRemove && (
          <Button type="button" variant="ghost" className="profile-remove-button" disabled={busy} onClick={onRemove}>
            Remove
          </Button>
        )}
      </div>
    </form>
  );
}

/**
 * One list section of a parent's profile (medications, allergies, conditions,
 * medical history or emergency contacts): entries as rows, each edited in place,
 * with an inline form to add another.
 *
 * Saving uses the section endpoint, `PUT /elderly-profiles/:id/:section`, which
 * replaces the whole list: every stored entry is sent back unchanged (with its
 * `_id`) together with the one that was added or edited.
 *
 * @param {{sectionKey: "medications"|"allergies"|"chronicDiseases"|"medicalHistory"|"emergencyContacts", profile: object, canEdit: boolean, addRequest?: number, accountName?: string, onSaved: (profile: object) => void}} props - Section, profile, permission and change callback. `addRequest` opens the add form each time it increases.
 * @returns {import("react").ReactElement} Section card.
 * @sideEffects Calls the section update API and shows feedback.
 */
export function ProfileListSection({ sectionKey, profile, canEdit, addRequest = 0, accountName = "", onSaved }) {
  const config = PROFILE_SECTIONS[sectionKey];
  const headingId = useId();
  const { showToast } = useToast();
  const [editorId, setEditorId] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [removeTarget, setRemoveTarget] = useState(null);
  const [removeError, setRemoveError] = useState("");
  const items = profile[sectionKey] || [];
  const sorted = config.sort ? [...items].sort(config.sort) : items;
  const parentName = profile.personalInformation?.preferredName || profile.personalInformation?.fullName || "this parent";

  useEffect(() => {
    if (addRequest > 0 && canEdit) {
      setServerErrors({});
      setFormError("");
      setEditorId("new");
    }
  }, [addRequest, canEdit]);

  /**
   * Opens the form for a new or existing entry.
   * @param {string} id - "new", or the entry's `_id`.
   * @returns {void}
   * @sideEffects Updates local editor state.
   */
  function openEditor(id) {
    setServerErrors({});
    setFormError("");
    setEditorId(id);
  }

  /**
   * Closes the open form without saving.
   * @returns {void}
   * @sideEffects Updates local editor state.
   */
  function closeEditor() {
    if (!isSaving) {
      setEditorId(null);
      setServerErrors({});
      setFormError("");
    }
  }

  /**
   * Sends the whole list with one entry added or replaced.
   * @param {object} entry - Entry built by the form.
   * @returns {Promise<void>}
   * @sideEffects Calls the section API, updates the page through `onSaved`, shows a toast.
   */
  async function saveEntry(entry) {
    const isNew = editorId === "new";
    let nextItems = isNew
      ? [...items, entry]
      : items.map((item) => (item._id === editorId ? entry : item));

    if (sectionKey === "emergencyContacts") {
      if (isNew && !entry.priority) {
        entry.priority = Math.min(20, items.length + 1);
      }

      // Only one contact can be the one to call first.
      if (entry.isPrimary) {
        nextItems = nextItems.map((item) => (item === entry ? item : { ...item, isPrimary: false }));
      }
    }

    const entryIndex = nextItems.indexOf(entry);

    setIsSaving(true);
    setServerErrors({});
    setFormError("");

    try {
      const data = await elderlyProfileService.updateSection(profile._id, sectionKey, nextItems);
      onSaved(data.profile);
      setEditorId(null);
      showToast(isNew ? `${entry[config.nameField]} added` : "Changes saved", "success");
    } catch (error) {
      const { message, details } = readProfileError(normalizeApiError(error));
      const fieldErrors = {};
      const prefix = `${sectionKey}.${entryIndex}.`;
      let general = "";

      for (const [key, text] of Object.entries(details)) {
        if (key.startsWith(prefix)) {
          fieldErrors[key.slice(prefix.length)] = text;
        } else if (!general) {
          // A message about the section as a whole, or about another entry.
          general = text;
        }
      }

      setServerErrors(fieldErrors);
      setFormError(general || (Object.keys(fieldErrors).length > 0 ? "" : message));
    } finally {
      setIsSaving(false);
    }
  }

  /**
   * Removes the confirmed entry by sending the list without it.
   * @returns {Promise<void>}
   * @sideEffects Calls the section API, updates the page, shows a toast.
   */
  async function removeEntry() {
    const target = removeTarget;
    const nextItems = items.filter((item) => item._id !== target._id);

    setIsSaving(true);
    setRemoveError("");

    try {
      const data = await elderlyProfileService.updateSection(profile._id, sectionKey, nextItems);
      onSaved(data.profile);
      setRemoveTarget(null);
      setEditorId(null);
      showToast(`${target[config.nameField]} removed`, "success");
    } catch (error) {
      const { message, details } = readProfileError(normalizeApiError(error));
      setRemoveError(Object.values(details)[0] || message);
    } finally {
      setIsSaving(false);
    }
  }

  const isAdding = editorId === "new";
  const firstContactDefaults = sectionKey === "emergencyContacts" && items.length === 0 ? { isPrimary: true } : {};
  const canQuickFill = sectionKey === "emergencyContacts"
    && accountName
    && !items.some((item) => String(item.name || "").trim().toLowerCase() === accountName.trim().toLowerCase());

  return (
    <section className="block profile-section" aria-labelledby={headingId}>
      <header className="profile-block__head">
        <h2 className="block__label profile-block__label" id={headingId}>{config.title}</h2>
        {canEdit && !editorId && (
          <Button type="button" variant="secondary" onClick={() => openEditor("new")}>
            {/* The heading beside it names the section; the full label is for assistive technology. */}
            <span>Add<span className="sr-only">{config.addLabel.slice(3)}</span></span>
          </Button>
        )}
      </header>

      {items.length === 0 && !isAdding && (
        <div className="profile-section__empty">
          <p className="state__title">{config.emptyTitle}</p>
          <p className="state__body">{config.emptyBody}</p>
        </div>
      )}

      {(items.length > 0 || isAdding) && (
        <ul className="profile-section__list">
          {isAdding && (
            <li className="profile-entry profile-entry--form" key="new">
              <EntryForm
                sectionKey={sectionKey}
                config={config}
                item={null}
                defaults={firstContactDefaults}
                otherItems={items}
                serverErrors={serverErrors}
                formError={formError}
                busy={isSaving}
                quickFill={canQuickFill ? { label: `Use my name (${accountName})`, values: { name: accountName } } : null}
                onSave={saveEntry}
                onCancel={closeEditor}
              />
            </li>
          )}
          {sorted.map((item) => {
            if (editorId === item._id) {
              return (
                <li className="profile-entry profile-entry--form" key={item._id}>
                  <EntryForm
                    sectionKey={sectionKey}
                    config={config}
                    item={item}
                    otherItems={items.filter((other) => other._id !== item._id)}
                    serverErrors={serverErrors}
                    formError={formError}
                    busy={isSaving}
                    onSave={saveEntry}
                    onCancel={closeEditor}
                    onRemove={() => {
                      setRemoveError("");
                      setRemoveTarget(item);
                    }}
                  />
                </li>
              );
            }

            const view = config.describe(item);

            return (
              <li className="row profile-entry" key={item._id} data-muted={view.muted ? "true" : undefined}>
                <div className="row__main profile-entry__main">
                  <span className="profile-entry__head">
                    <span className="row__title profile-entry__title">{view.title}</span>
                    {view.tag}
                  </span>
                  {view.lines.filter(Boolean).map((line) => (
                    <span className="row__sub profile-entry__line" key={line}>{line}</span>
                  ))}
                  {view.phones?.length > 0 && (
                    <span className="profile-entry__phones">
                      {view.phones.map((phone) => (
                        <a className="profile-phone tabular" href={`tel:${phone.replace(/[^+\d]/g, "")}`} key={phone}>
                          {phone}
                        </a>
                      ))}
                    </span>
                  )}
                  {view.note && <span className="profile-entry__note">{view.note}</span>}
                </div>
                {canEdit && (
                  <div className="row__action">
                    <Button
                      type="button"
                      variant="ghost"
                      className="profile-edge-button"
                      aria-label={`Edit ${view.title}`}
                      onClick={() => openEditor(item._id)}
                    >
                      Edit
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={`Remove ${removeTarget?.[config.nameField] || `this ${config.noun}`}?`}
        body={`It will be taken off ${parentName}'s profile for everyone who can see it. This cannot be undone.`}
        confirmLabel={`Remove ${config.noun}`}
        cancelLabel="Keep it"
        tone="danger"
        busy={isSaving}
        onConfirm={removeEntry}
        onCancel={() => setRemoveTarget(null)}
      >
        {removeError && <div className="alert alert--error" role="alert">{removeError}</div>}
      </ConfirmDialog>
    </section>
  );
}
