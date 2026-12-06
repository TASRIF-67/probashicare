import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../Button.jsx";
import { Input } from "../Input.jsx";
import { Textarea } from "../Textarea.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import {
  CARE_ZONE_LABEL,
  calendarDateKey,
  careDateKey,
  careNowInputValue,
  formatCareDate,
  toCareInputValue,
  toDate,
  toCareInstant,
} from "../../lib/careTime.js";
import {
  MEAL_OPTIONS,
  MEDICINE_OPTIONS,
  MOOD_OPTIONS,
  SUGAR_CONTEXT_OPTIONS,
  UNIT_PRESSURE,
  UNIT_SUGAR,
  UNIT_WEIGHT,
  assignmentTypeLabel,
  formatBloodSugar,
  formatWeight,
  getElderlyName,
  getReportFacts,
} from "./reportLabels.js";

/*
 * Plain sentences a caregiver can add with one tap. Each is written into the
 * observation exactly as shown, so a routine report needs no typing and the
 * family reads the same words the caregiver tapped.
 */
const OBSERVATION_PHRASES = [
  "No concerns today.",
  "In good spirits.",
  "Seemed tired.",
  "Complained of pain.",
  "Slept poorly.",
  "Walked a little.",
];

const MORE_FIELDS = ["checkOutAt", "exerciseDurationMinutes", "caregiverNotes", "nextVisitDate"];

/**
 * Produces a complete form-safe report value from an optional API report.
 * Stored instants are shown as Bangladesh wall-clock times whatever zone the
 * browser is in; a new report starts with check-in set to now.
 * @param {object|null} report - Existing report draft when editing.
 * @returns {Record<string, unknown>} Controlled form value with scalar vitals inputs.
 * @sideEffects Reads the current time when creating a new value.
 */
function toFormValue(report) {
  const source = report || {};
  const sourceVitals = source.vitals || {};

  return {
    careAssignmentId: source.careAssignmentId || "",
    elderlyProfileId: source.elderlyProfileId || "",
    visitDate: source.visitDate ? calendarDateKey(source.visitDate) : careDateKey(),
    checkInAt: report ? toCareInputValue(source.checkInAt) : careNowInputValue(),
    checkOutAt: toCareInputValue(source.checkOutAt),
    mood: source.mood || "",
    mealStatus: source.mealStatus || "",
    mealNotes: source.mealNotes || "",
    medicineIntakeStatus: source.medicineIntakeStatus || "",
    medicineNotes: source.medicineNotes || "",
    vitals: {
      systolic: sourceVitals.systolic ?? "",
      diastolic: sourceVitals.diastolic ?? "",
      bloodSugar: sourceVitals.bloodSugar ?? "",
      bloodSugarContext:
        sourceVitals.bloodSugarContext && sourceVitals.bloodSugarContext !== "unknown"
          ? sourceVitals.bloodSugarContext
          : sourceVitals.bloodSugar != null && sourceVitals.bloodSugarContext === "unknown"
            ? "unknown"
            : "",
      weightKg: sourceVitals.weightKg ?? "",
      // Pre-filled with now so readings need no typing for the time; sent only with a reading.
      measuredAt: sourceVitals.measuredAt ? toCareInputValue(sourceVitals.measuredAt) : careNowInputValue(),
    },
    exerciseDurationMinutes: source.exerciseDurationMinutes ?? "",
    observations: source.observations || "",
    caregiverNotes: source.caregiverNotes || "",
    nextVisitDate: toCareInputValue(source.nextVisitDate),
  };
}

/** @param {unknown} value @returns {boolean} True when a reading field holds something. */
function isFilled(value) {
  return value !== "" && value !== null && value !== undefined;
}

/** @param {Record<string, unknown>} vitals @returns {boolean} True when any reading is entered. */
function hasAnyReading(vitals) {
  return isFilled(vitals.systolic) || isFilled(vitals.diastolic) || isFilled(vitals.bloodSugar) || isFilled(vitals.weightKg);
}

/** @param {Record<string, unknown>} value @returns {boolean} True when an "Add more" field holds something. */
function hasAnyExtra(value) {
  return Boolean(value.checkOutAt || value.caregiverNotes || value.nextVisitDate) || isFilled(value.exerciseDurationMinutes);
}

/**
 * Turns the form value into the request body. The times the caregiver entered
 * are Bangladesh wall-clock times, so each is sent with an explicit +06:00
 * offset; the visit date is the day of the check-in.
 * @param {Record<string, any>} value - Current form value.
 * @returns {Record<string, unknown>} Body for `POST /wellness-reports` and `PUT /wellness-reports/:id`.
 * @sideEffects None.
 */
function toPayload(value) {
  const anyReading = hasAnyReading(value.vitals);

  return {
    ...value,
    visitDate: value.checkInAt ? value.checkInAt.slice(0, 10) : value.visitDate,
    checkInAt: toCareInstant(value.checkInAt),
    checkOutAt: toCareInstant(value.checkOutAt),
    nextVisitDate: toCareInstant(value.nextVisitDate),
    vitals: {
      ...value.vitals,
      bloodSugarContext: isFilled(value.vitals.bloodSugar) ? value.vitals.bloodSugarContext : "",
      measuredAt: anyReading ? toCareInstant(value.vitals.measuredAt) : "",
    },
  };
}

/**
 * Says what still stops the report from being sent, in the caregiver's words.
 * Mirrors the server's submission rules so the button never fails silently.
 * @param {Record<string, any>} value - Current form value.
 * @returns {string} One sentence, or "" when the report can be sent.
 * @sideEffects None.
 */
function getSendBlocker(value) {
  const needed = [];

  if (!value.careAssignmentId) needed.push("who the report is for");
  if (!value.checkInAt) needed.push("check-in time");
  if (!value.mood) needed.push("mood");
  if (!value.mealStatus) needed.push("meals");
  if (!value.medicineIntakeStatus) needed.push("medicine");
  if (!value.observations.trim()) needed.push("an observation");

  if (needed.length) {
    return `Still needed: ${needed.join(", ")}.`;
  }

  const { vitals } = value;

  if (isFilled(vitals.systolic) !== isFilled(vitals.diastolic)) {
    return "Enter both blood pressure numbers.";
  }

  if (isFilled(vitals.bloodSugar) && !vitals.bloodSugarContext) {
    return "Choose when the blood sugar was measured.";
  }

  if (hasAnyReading(vitals) && !vitals.measuredAt) {
    return "Add the time the readings were taken.";
  }

  if (value.checkOutAt && value.checkOutAt <= value.checkInAt) {
    return "Check-out must be after check-in.";
  }

  return "";
}

/**
 * Picks the assignment a report is most likely for: the one named in the link,
 * else one whose dates include today, else the first the server lists.
 * @param {object[]} assignments - Reportable assignments (for one person, or all of them).
 * @param {string} [preferredId] - Assignment named by the link that opened the editor.
 * @returns {object|null} The assignment to start on.
 * @sideEffects Reads the current time.
 */
function pickAssignment(assignments, preferredId = "") {
  if (!assignments.length) {
    return null;
  }

  const preferred = preferredId ? assignments.find((item) => String(item.id) === String(preferredId)) : null;

  if (preferred) {
    return preferred;
  }

  const now = Date.now();
  const current = assignments.find((item) => {
    const start = toDate(item.startsAt);
    const end = toDate(item.endsAt);
    return start && start.getTime() <= now && (!end || end.getTime() >= now);
  });

  return current || assignments[0];
}

/**
 * One chip per person, however many bookings they have with this caregiver.
 * Two different people who share a name are told apart by their booking.
 * @param {object[]} assignments - Reportable assignments from the API.
 * @returns {{value: string, label: string}[]} One option per person, keyed by profile id.
 * @sideEffects None.
 */
function toPeopleOptions(assignments) {
  const people = [];

  for (const assignment of assignments) {
    const id = String(assignment.elderlyProfileId);

    if (!people.some((person) => person.value === id)) {
      people.push({ value: id, name: getElderlyName(assignment.elderly), assignment });
    }
  }

  return people.map((person) => {
    const isRepeated = people.filter((entry) => entry.name === person.name).length > 1;
    const detail = [
      assignmentTypeLabel(person.assignment.assignmentType),
      formatCareDate(person.assignment.startsAt, { weekday: false }),
    ].filter(Boolean).join(", from ");

    return { value: person.value, label: isRepeated && detail ? `${person.name} · ${detail}` : person.name };
  });
}

/**
 * A number with its unit shown inside the field.
 * @param {{label: string, unit: string, value: unknown, error?: string, hint?: string, inputMode?: string, disabled?: boolean, onChange: (value: string) => void}} props - Field settings.
 * @returns {import("react").ReactElement} Labelled input with a unit suffix.
 * @sideEffects Calls `onChange` with the typed text.
 */
function UnitField({ label, unit, value, error, hint, inputMode = "decimal", disabled = false, onChange }) {
  const id = useId();
  const describedBy = [`${id}-unit`, hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>{label}</label>
      <span className="report-unit">
        <input
          id={id}
          className="input report-unit__input"
          type="text"
          inputMode={inputMode}
          autoComplete="off"
          value={value}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value.replace(",", ".").replace(/[^\d.]/g, ""))}
        />
        <span className="report-unit__unit" id={`${id}-unit`}>{unit}</span>
      </span>
      {hint && !error && <small className="field__hint" id={`${id}-hint`}>{hint}</small>}
      {error && <small className="field__error" id={`${id}-error`}>{error}</small>}
    </div>
  );
}

/**
 * Renders the caregiver's visit report as one screen.
 *
 * Routine report: three chips (mood, meals, medicine — never pre-selected),
 * the readings (always open, optional), one observation phrase, then "Send
 * report" and a confirmation. Check-out and the hand-off note open on the same screen.
 *
 * @param {{report?: object|null, assignments: object[], errors?: object, isBusy?: boolean, initialAssignmentId?: string, onSaveDraft: (payload: object) => void, onRequestSubmit: (payload: object, context: {recipientName: string, familyName: string}) => void, onEdit?: () => void}} props - Existing draft, available assignments, server field messages, busy state, an optional assignment to start on, and the save / send callbacks. Both callbacks receive the request body with Bangladesh-zoned times. `onEdit` is called whenever the caregiver changes something, so the page can warn before unsaved work is lost.
 * @returns {import("react").ReactElement} One-screen controlled report form.
 * @sideEffects Manages local form state and invokes draft or submission callbacks.
 */
export function WellnessReportForm({
  report = null,
  assignments,
  errors = {},
  isBusy = false,
  initialAssignmentId = "",
  onSaveDraft,
  onRequestSubmit,
  onEdit,
}) {
  const [value, setValue] = useState(() => toFormValue(report));
  const [isMoreOpen, setIsMoreOpen] = useState(() => hasAnyExtra(toFormValue(report)));
  const [errorFocusRequest, setErrorFocusRequest] = useState(0);
  const formReference = useRef(null);
  const diastolicReference = useRef(null);
  // True once the caregiver sets "Measured at" themselves; until then the first reading restamps it with now.
  const measuredAtEditedRef = useRef(Boolean(report?.vitals?.measuredAt));
  const loadedReportId = useRef(report?._id || null);
  const bloodPressureId = useId();
  const checkOutId = useId();

  // Re-read the server copy only when a different draft is opened. A save of
  // the same draft must not overwrite what the caregiver has typed since.
  useEffect(() => {
    const nextId = report?._id || null;
    const previousId = loadedReportId.current;
    loadedReportId.current = nextId;

    if (previousId && nextId && previousId !== nextId) {
      const nextValue = toFormValue(report);
      setValue(nextValue);
      measuredAtEditedRef.current = Boolean(report?.vitals?.measuredAt);
      setIsMoreOpen(hasAnyExtra(nextValue));
    }
  }, [report]);

  // Server field messages: open the section that owns the field, then (once
  // that section has rendered open) bring the first one into view, so an error
  // is never hidden inside a closed section.
  useEffect(() => {
    const fields = Object.keys(errors).filter((field) => field !== "form");

    if (!fields.length) {
      return;
    }

    if (fields.some((field) => MORE_FIELDS.includes(field))) {
      setIsMoreOpen(true);
    }

    setErrorFocusRequest((request) => request + 1);
  }, [errors]);

  useEffect(() => {
    if (!errorFocusRequest) {
      return;
    }

    const invalid = formReference.current?.querySelector('[aria-invalid="true"]');

    if (!invalid) {
      return;
    }

    const target = invalid.matches("input, textarea, select") ? invalid : invalid.querySelector("input, textarea, select");
    invalid.scrollIntoView({ block: "center" });
    target?.focus({ preventScroll: true });
  }, [errorFocusRequest]);

  // A new report starts on the assignment named in the link, else today's, else the first.
  useEffect(() => {
    if (report || !assignments.length) {
      return;
    }

    setValue((current) => {
      if (current.careAssignmentId) {
        return current;
      }

      const assignment = pickAssignment(assignments, initialAssignmentId);

      return {
        ...current,
        careAssignmentId: assignment.id,
        elderlyProfileId: assignment.elderlyProfileId,
      };
    });
  }, [assignments, initialAssignmentId, report]);

  /**
   * Applies a change the caregiver made and tells the page there is unsaved work.
   * @param {(current: Record<string, any>) => Record<string, any>} updater - State updater.
   * @returns {void}
   * @sideEffects Updates local form state; calls `onEdit`.
   */
  function edit(updater) {
    onEdit?.();
    setValue(updater);
  }

  /**
   * Updates one top-level controlled report field.
   * @param {import("react").ChangeEvent<HTMLInputElement|HTMLTextAreaElement>} event - Changed form event.
   * @returns {void}
   * @sideEffects Updates local report form state.
   */
  function handleChange(event) {
    const fieldName = event.target.name;
    const fieldValue = event.target.value;

    edit((current) => ({ ...current, [fieldName]: fieldValue }));
  }

  /**
   * Sets one top-level field from a chip group.
   * @param {string} fieldName - Report field.
   * @returns {(fieldValue: string) => void} Change handler.
   * @sideEffects Updates local report form state.
   */
  function setField(fieldName) {
    return (fieldValue) => edit((current) => ({ ...current, [fieldName]: fieldValue }));
  }

  /**
   * Updates one nested vitals field. Until the caregiver sets "Measured at"
   * themselves, entering a reading stamps it with the current Bangladesh time.
   * @param {string} field - Vitals property name.
   * @param {string} nextValue - New controlled input value.
   * @returns {void}
   * @sideEffects Updates local report form state.
   */
  function handleVitalChange(field, nextValue) {
    edit((current) => {
      const vitals = { ...current.vitals, [field]: nextValue };

      if (field === "measuredAt") {
        measuredAtEditedRef.current = true;
      } else if (field !== "bloodSugarContext" && nextValue !== "" && !measuredAtEditedRef.current) {
        vitals.measuredAt = careNowInputValue();
      }

      return { ...current, vitals };
    });
  }

  /**
   * Selects the person the report is for and synchronizes their assignment
   * and elderly profile into the payload.
   * @param {string} selectedProfileId - Chosen person's profile id.
   * @returns {void}
   * @sideEffects Updates assignment and elderly profile form state.
   */
  function handleRecipientChange(selectedProfileId) {
    const assignment = pickAssignment(
      assignments.filter((item) => String(item.elderlyProfileId) === String(selectedProfileId)),
    );

    edit((current) => ({
      ...current,
      careAssignmentId: assignment ? assignment.id : "",
      elderlyProfileId: assignment ? assignment.elderlyProfileId : "",
    }));
  }

  /**
   * Adds or removes ready-made sentences in the observation text.
   * @param {string[]} nextPhrases - Phrases that should now be present.
   * @returns {void}
   * @sideEffects Updates the observation text.
   */
  function handlePhraseChange(nextPhrases) {
    edit((current) => {
      let text = current.observations;

      for (const phrase of OBSERVATION_PHRASES) {
        const isPresent = text.includes(phrase);
        const isWanted = nextPhrases.includes(phrase);

        if (isWanted && !isPresent) {
          text = [text.trim(), phrase].filter(Boolean).join(" ");
        } else if (!isWanted && isPresent) {
          text = text.replace(phrase, "").replace(/\s{2,}/g, " ").trim();
        }
      }

      return { ...current, observations: text };
    });
  }

  /**
   * Saves the currently displayed fields as a draft.
   * @returns {void}
   * @sideEffects Invokes the parent draft-saving callback.
   */
  function handleSaveDraft() {
    onSaveDraft(toPayload(value));
  }

  const selectedAssignment = assignments.find((item) => String(item.id) === String(value.careAssignmentId)) || null;
  const recipientName = selectedAssignment
    ? getElderlyName(selectedAssignment.elderly)
    : report?.elderly
      ? getElderlyName(report.elderly)
      : "";
  const familyName = selectedAssignment?.family?.name || "";
  const sendLabel = familyName ? `Send report to ${familyName}` : "Send report";
  const blocker = getSendBlocker(value);
  const facts = getReportFacts(value);
  const extraFacts = [formatBloodSugar(value.vitals), formatWeight(value.vitals)].filter(Boolean);
  const summary = [...facts, ...extraFacts].join(" · ");
  const selectedPhrases = OBSERVATION_PHRASES.filter((phrase) => value.observations.includes(phrase));
  const bloodPressureError = [...new Set([errors["vitals.systolic"], errors["vitals.diastolic"]].filter(Boolean))].join(" ");
  const peopleOptions = toPeopleOptions(assignments);
  const showRecipientChoice = peopleOptions.length > 1 && !report;

  /**
   * Prevents native navigation and forwards the current value for final confirmation.
   * @param {import("react").FormEvent<HTMLFormElement>} event - Form submission event.
   * @returns {void}
   * @sideEffects Invokes the parent submission-confirmation callback.
   */
  function handleSubmit(event) {
    event.preventDefault();

    if (blocker || isBusy) {
      return;
    }

    onRequestSubmit(toPayload(value), { recipientName, familyName });
  }

  return (
    <form className="report-editor-width report-form" ref={formReference} noValidate onSubmit={handleSubmit}>
      <div className="report-form__body">
        <div className="panel report-group report-form__visit">
        <div>
          {showRecipientChoice ? (
            <ChoiceChips
              legend={<span className="report-group__title">Who is this report for?</span>}
              name="report-recipient"
              value={String(value.elderlyProfileId || "")}
              onChange={handleRecipientChange}
              options={peopleOptions}
              error={errors.careAssignmentId || errors.elderlyProfileId}
              disabled={isBusy}
            />
          ) : (
            <div className="report-recipient">
              <h2 className="report-recipient__name">Report for {recipientName || "the care recipient"}</h2>
              {(errors.careAssignmentId || errors.elderlyProfileId) && (
                <p className="field__error" role="alert">
                  {errors.careAssignmentId || errors.elderlyProfileId}
                </p>
              )}
            </div>
          )}
        </div>

        <div>
          <Input
            name="checkInAt"
            type="datetime-local"
            label={<span className="report-group__title">Checked in</span>}
            hint={`${CARE_ZONE_LABEL}. Change it if you arrived earlier.`}
            value={value.checkInAt}
            error={errors.checkInAt || errors.visitDate}
            disabled={isBusy}
            onChange={handleChange}
            fieldClassName="report-form__time"
          />
        </div>
        </div>

        <div className="report-form__column">
        <div className="panel report-group">
          <ChoiceChips
            legend={<span className="report-group__title">Mood</span>}
            name="report-mood"
            value={value.mood}
            onChange={setField("mood")}
            options={MOOD_OPTIONS}
            error={errors.mood}
            disabled={isBusy}
          />
        </div>

        <div className="panel report-group">
          <ChoiceChips
            legend={<span className="report-group__title">Meals</span>}
            name="report-meals"
            value={value.mealStatus}
            onChange={setField("mealStatus")}
            options={MEAL_OPTIONS}
            error={errors.mealStatus}
            disabled={isBusy}
          />
          {(value.mealStatus === "partial" || value.mealStatus === "missed" || value.mealNotes || errors.mealNotes) && (
            <Textarea
              name="mealNotes"
              label="What happened with the meal?"
              hint="Optional."
              rows={2}
              maxLength={500}
              value={value.mealNotes}
              error={errors.mealNotes}
              disabled={isBusy}
              onChange={handleChange}
            />
          )}
        </div>

        <div className="panel report-group">
          <ChoiceChips
            legend={<span className="report-group__title">Medicine</span>}
            name="report-medicine"
            value={value.medicineIntakeStatus}
            onChange={setField("medicineIntakeStatus")}
            options={MEDICINE_OPTIONS}
            error={errors.medicineIntakeStatus}
            disabled={isBusy}
          />
          {(value.medicineIntakeStatus === "partially-taken"
            || value.medicineIntakeStatus === "missed"
            || value.medicineNotes
            || errors.medicineNotes) && (
            <Textarea
              name="medicineNotes"
              label="What happened with the medicine?"
              hint="Optional."
              rows={2}
              maxLength={500}
              value={value.medicineNotes}
              error={errors.medicineNotes}
              disabled={isBusy}
              onChange={handleChange}
            />
          )}
        </div>

        <div className="panel report-group">
          <ChoiceChips
            legend={<span className="report-group__title">What did you notice?</span>}
            hint="Tap any that apply, or write your own below. The family reads these words."
            name="report-phrases"
            multiple
            value={selectedPhrases}
            onChange={handlePhraseChange}
            options={OBSERVATION_PHRASES}
            disabled={isBusy}
          />
          <Textarea
            name="observations"
            label="Observation"
            rows={3}
            maxLength={2000}
            value={value.observations}
            error={errors.observations}
            disabled={isBusy}
            onChange={handleChange}
          />
        </div>

        </div>

        <div className="report-form__column">
        <section className="panel report-group report-readings" aria-labelledby={`${bloodPressureId}-title`}>
          <div className="report-readings__head">
            <h2 className="report-group__title" id={`${bloodPressureId}-title`}>Readings</h2>
            <p className="report-readings__note">Optional — fill in what you measured.</p>
          </div>

          <fieldset
            className="report-pressure"
            aria-invalid={bloodPressureError ? true : undefined}
            aria-describedby={`${bloodPressureId}-hint`}
          >
            <legend className="report-pressure__legend">Blood pressure</legend>
            <div className="report-pressure__pair">
              <label className="report-pressure__part">
                <span className="report-pressure__label">Upper</span>
                <input
                  className="input report-pressure__input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={3}
                  aria-label="Blood pressure, upper number (systolic)"
                  aria-invalid={errors["vitals.systolic"] ? true : undefined}
                  value={value.vitals.systolic}
                  disabled={isBusy}
                  onChange={(event) => handleVitalChange("systolic", event.target.value.replace(/\D/g, ""))}
                  onKeyDown={(event) => {
                    if (event.key === "/" || event.key === " ") {
                      event.preventDefault();
                      diastolicReference.current?.focus();
                    }
                  }}
                />
              </label>
              <span className="report-pressure__slash" aria-hidden="true">/</span>
              <label className="report-pressure__part">
                <span className="report-pressure__label">Lower</span>
                <input
                  ref={diastolicReference}
                  className="input report-pressure__input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={3}
                  aria-label="Blood pressure, lower number (diastolic)"
                  aria-invalid={errors["vitals.diastolic"] ? true : undefined}
                  value={value.vitals.diastolic}
                  disabled={isBusy}
                  onChange={(event) => handleVitalChange("diastolic", event.target.value.replace(/\D/g, ""))}
                />
              </label>
              <span className="report-pressure__unit">{UNIT_PRESSURE}</span>
            </div>
            {bloodPressureError ? (
              <p className="field__error" id={`${bloodPressureId}-hint`}>{bloodPressureError}</p>
            ) : (
              <p className="field__hint" id={`${bloodPressureId}-hint`}>For example 128 / 82.</p>
            )}
          </fieldset>

          <div className="report-readings__sugar">
            <UnitField
              label="Blood sugar"
              unit={UNIT_SUGAR}
              value={value.vitals.bloodSugar}
              error={errors["vitals.bloodSugar"]}
              disabled={isBusy}
              onChange={(next) => handleVitalChange("bloodSugar", next)}
            />
            <ChoiceChips
              legend="When was it measured?"
              name="report-sugar-context"
              value={value.vitals.bloodSugarContext}
              onChange={(next) => handleVitalChange("bloodSugarContext", next)}
              options={SUGAR_CONTEXT_OPTIONS}
              error={errors["vitals.bloodSugarContext"]}
              disabled={isBusy || !isFilled(value.vitals.bloodSugar)}
              hint={isFilled(value.vitals.bloodSugar) ? undefined : "Enter the blood sugar first."}
            />
          </div>

          <UnitField
            label="Weight"
            unit={UNIT_WEIGHT}
            value={value.vitals.weightKg}
            error={errors["vitals.weightKg"]}
            disabled={isBusy}
            onChange={(next) => handleVitalChange("weightKg", next)}
          />

          <Input
            type="datetime-local"
            label="Measured at"
            hint={`${CARE_ZONE_LABEL}. Set to now; change it if you measured earlier.`}
            value={value.vitals.measuredAt}
            error={errors["vitals.measuredAt"]}
            disabled={isBusy}
            onChange={(event) => handleVitalChange("measuredAt", event.target.value)}
            fieldClassName="report-form__time"
          />
        </section>

        </div>

        <details
          className="panel report-more"
          open={isMoreOpen}
          onToggle={(event) => setIsMoreOpen(event.currentTarget.open)}
        >
          <summary className="report-more__summary">
            <span className="report-more__label">
              Add more
              <span className="report-more__hint">Check-out, exercise, hand-off note</span>
            </span>
          </summary>
          <div className="report-more__content">
            <div className="field">
              <label className="field__label" htmlFor={`${checkOutId}-input`}>Checked out</label>
              <div className="report-checkout">
                <input
                  id={`${checkOutId}-input`}
                  className="input report-checkout__input"
                  name="checkOutAt"
                  type="datetime-local"
                  value={value.checkOutAt}
                  disabled={isBusy}
                  aria-invalid={errors.checkOutAt ? true : undefined}
                  aria-describedby={`${checkOutId}-hint`}
                  onChange={handleChange}
                />
                <Button
                  type="button"
                  variant="secondary"
                  aria-label="Set check-out to now"
                  disabled={isBusy}
                  onClick={() => edit((current) => ({ ...current, checkOutAt: careNowInputValue() }))}
                >
                  Now
                </Button>
              </div>
              {errors.checkOutAt ? (
                <small className="field__error" id={`${checkOutId}-hint`}>{errors.checkOutAt}</small>
              ) : (
                <small className="field__hint" id={`${checkOutId}-hint`}>{CARE_ZONE_LABEL}</small>
              )}
            </div>
            <UnitField
              label="Exercise"
              unit="minutes"
              inputMode="numeric"
              value={value.exerciseDurationMinutes}
              error={errors.exerciseDurationMinutes}
              disabled={isBusy}
              onChange={(next) => setField("exerciseDurationMinutes")(next.replace(/\D/g, ""))}
            />
            <Textarea
              name="caregiverNotes"
              label="Hand-off note"
              hint="Optional. Anything the family or the next caregiver should follow up."
              rows={3}
              maxLength={1500}
              value={value.caregiverNotes}
              error={errors.caregiverNotes}
              disabled={isBusy}
              onChange={handleChange}
            />
            <Input
              name="nextVisitDate"
              type="datetime-local"
              label="Next visit"
              hint={`Optional. ${CARE_ZONE_LABEL}.`}
              value={value.nextVisitDate}
              error={errors.nextVisitDate}
              disabled={isBusy}
              onChange={handleChange}
              fieldClassName="report-form__time"
            />
          </div>
        </details>
      </div>

      <div className="shell-actionbar report-actionbar">
        {errors.form && (
          <div className="alert alert--error report-actionbar__alert" role="alert">{errors.form}</div>
        )}
        <p className="report-actionbar__summary" id="report-send-status">
          {blocker ? (
            <span className="report-actionbar__missing">{blocker}</span>
          ) : (
            <>
              <span className="sr-only">Ready to send. </span>
              {recipientName && <span className="report-actionbar__for">For {recipientName} · </span>}
              {summary}
            </>
          )}
        </p>
        <div className="report-actionbar__buttons">
          <Button
            type="button"
            variant="secondary"
            disabled={isBusy || !value.careAssignmentId}
            onClick={handleSaveDraft}
          >
            Save draft
          </Button>
          <Button
            type="submit"
            className="report-actionbar__send"
            disabled={Boolean(blocker) || isBusy}
            aria-describedby="report-send-status"
          >
            {sendLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
