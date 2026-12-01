import { useEffect, useId, useState } from "react";
import { Button, IconButton } from "../Button.jsx";
import { CloseIcon, MinusIcon, PlusIcon } from "../Icons.jsx";
import { Input } from "../Input.jsx";
import { Textarea } from "../Textarea.jsx";
import { ChoiceChips } from "../ui/ChoiceChips.jsx";
import { formatMoney } from "../../lib/format.js";
import {
  BIO_LIMIT,
  COMMON_LANGUAGES,
  COMMON_SKILLS,
  SERVICE_CITIES,
  SERVICE_TYPES,
  WEEKDAYS,
  formatWeekday,
  joinServiceArea,
  parseServiceArea,
  partitionTags,
  splitTagText,
  suggestMonthlyRates,
} from "./caregiverProfileModel.js";

/**
 * A whole number set with minus and plus buttons; the number can also be typed.
 * @param {{label: string, value: string|number, onChange: (value: string) => void, min?: number, max?: number, unit?: string, hint?: import("react").ReactNode, error?: string}} props - Label, value, change handler, bounds, the unit named in the button labels, hint and error.
 * @returns {import("react").ReactElement} Labelled stepper.
 * @sideEffects Calls `onChange`.
 */
export function NumberStepper({ label, value, onChange, min = 0, max = 60, unit = "year", hint, error }) {
  const id = useId();
  const number = value === "" || value === null || value === undefined ? null : Number(value);

  /**
   * Moves the value one step, staying inside the bounds.
   * @param {number} delta - +1 or -1.
   * @returns {void}
   * @sideEffects Calls `onChange`.
   */
  function step(delta) {
    const start = number === null || !Number.isFinite(number) ? (delta > 0 ? min : min + 1) : number;
    onChange(String(Math.min(max, Math.max(min, Math.round(start) + delta))));
  }

  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>{label}</label>
      <div className="cg-stepper">
        <button
          type="button"
          className="button button--secondary cg-stepper__button"
          aria-label={`One ${unit} less`}
          disabled={number !== null && number <= min}
          onClick={() => step(-1)}
        >
          <MinusIcon size={20} aria-hidden="true" />
        </button>
        <input
          id={id}
          className="input cg-stepper__input"
          inputMode="numeric"
          autoComplete="off"
          value={value ?? ""}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined}
          onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, "").slice(0, 2))}
        />
        <button
          type="button"
          className="button button--secondary cg-stepper__button"
          aria-label={`One ${unit} more`}
          disabled={number !== null && number >= max}
          onClick={() => step(1)}
        >
          <PlusIcon size={20} aria-hidden="true" />
        </button>
      </div>
      {hint && <small id={`${id}-hint`} className="field__hint">{hint}</small>}
      {error && <small id={`${id}-error`} className="field__error">{error}</small>}
    </div>
  );
}

/**
 * Skills and languages as chips, with a disclosure for ones not listed. The
 * disclosure's `open` is controlled: it starts open when the caregiver already
 * has their own additions and opens when the server reports an error for
 * either list (`<details defaultOpen>` never opened).
 * @param {{skills: string[], languages: string[], onChange: (patch: {skills?: string[], languages?: string[]}) => void, errors?: Record<string, string>}} props - Chosen values, a patch handler and field errors.
 * @returns {import("react").ReactElement} Two chip groups and the disclosure.
 * @sideEffects Calls `onChange`.
 */
export function SkillsLanguagesFields({ skills, languages, onChange, errors = {} }) {
  const chosenSkills = partitionTags(skills, COMMON_SKILLS);
  const chosenLanguages = partitionTags(languages, COMMON_LANGUAGES);
  const [otherText, setOtherText] = useState(() => ({
    skills: chosenSkills.added.join(", "),
    languages: chosenLanguages.added.join(", "),
  }));
  const [isOtherOpen, setIsOtherOpen] = useState(
    () => chosenSkills.added.length > 0 || chosenLanguages.added.length > 0,
  );
  const hasListError = Boolean(errors.skills || errors.languages);

  useEffect(() => {
    if (hasListError && (otherText.skills.trim() || otherText.languages.trim())) {
      setIsOtherOpen(true);
    }
    // Only a new error should reopen the panel, not every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasListError]);

  /**
   * Stores typed additions for one list and merges them with its chips.
   * @param {"skills"|"languages"} field - List to update.
   * @param {string} text - Comma-separated additions.
   * @returns {void}
   * @sideEffects Updates local text and calls `onChange`.
   */
  function handleOtherText(field, text) {
    const listed = field === "skills" ? chosenSkills.listed : chosenLanguages.listed;

    setOtherText((current) => ({ ...current, [field]: text }));
    onChange({ [field]: [...listed, ...splitTagText(text).filter((entry) => !listed.includes(entry))] });
  }

  return (
    <>
      <ChoiceChips
        legend="Care skills"
        name="caregiver-skills"
        multiple
        options={COMMON_SKILLS}
        value={chosenSkills.listed}
        onChange={(listed) => onChange({ skills: [...listed, ...splitTagText(otherText.skills)] })}
        error={errors.skills}
      />
      <ChoiceChips
        legend="Languages you speak"
        name="caregiver-languages"
        multiple
        options={COMMON_LANGUAGES}
        value={chosenLanguages.listed}
        onChange={(listed) => onChange({ languages: [...listed, ...splitTagText(otherText.languages)] })}
        error={errors.languages}
      />
      <details
        className="cg-more"
        open={isOtherOpen}
        onToggle={(event) => setIsOtherOpen(event.currentTarget.open)}
      >
        <summary>Add a skill or language not listed</summary>
        <div className="form-grid cg-more__body">
          <Input
            label="Other skills"
            value={otherText.skills}
            onChange={(event) => handleOtherText("skills", event.target.value)}
            hint="Separate each one with a comma."
            autoComplete="off"
          />
          <Input
            label="Other languages"
            value={otherText.languages}
            onChange={(event) => handleOtherText("languages", event.target.value)}
            hint="Separate each one with a comma."
            autoComplete="off"
          />
        </div>
      </details>
    </>
  );
}

/**
 * Where the caregiver can work: one-tap cities, plus a typed entry for
 * neighbourhoods or anywhere else. Writes the single text field the API stores.
 * @param {{value: string, onChange: (text: string) => void, error?: string}} props - Stored text, change handler and error.
 * @returns {import("react").ReactElement} Chip group.
 * @sideEffects Calls `onChange`.
 */
export function ServiceAreaField({ value, onChange, error }) {
  return (
    <ChoiceChips
      legend="Where can you work?"
      name="caregiver-service-area"
      multiple
      allowOther
      otherLabel="Another area…"
      otherInputLabel="Neighbourhoods or another area"
      otherPlaceholder="For example, Dhanmondi, Lalmatia"
      hint="Families search by area. Add neighbourhoods if you cover only part of a city."
      options={SERVICE_CITIES}
      value={parseServiceArea(value)}
      onChange={(entries) => onChange(joinServiceArea(entries))}
      error={error}
    />
  );
}

/**
 * The short bio families read, with a one-tap starter composed from the
 * caregiver's other answers while the box is empty.
 * @param {{value: string, onChange: (text: string) => void, error?: string, suggestion?: string}} props - Bio text, change handler, error and the suggested starter.
 * @returns {import("react").ReactElement} Textarea and optional starter button.
 * @sideEffects Calls `onChange`.
 */
export function BioField({ value, onChange, error, suggestion = "" }) {
  const length = String(value || "").length;

  return (
    <div className="cg-bio">
      <Textarea
        label="Short bio"
        name="bio"
        rows={4}
        maxLength={BIO_LIMIT}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        hint={
          length > BIO_LIMIT - 200
            ? `${length} of ${BIO_LIMIT} characters.`
            : "A few sentences families read before they book you."
        }
        error={error}
      />
      {!String(value || "").trim() && suggestion && (
        <Button type="button" variant="secondary" onClick={() => onChange(suggestion)}>
          Start from my answers above
        </Button>
      )}
    </div>
  );
}

/**
 * One taka amount: a ৳ adornment and the numeric keypad.
 * @param {{label: string, name: string, value: string|number, onChange: (text: string) => void, hint?: import("react").ReactNode, error?: string}} props - Label, field name, value, change handler, hint and error.
 * @returns {import("react").ReactElement} Labelled money input.
 * @sideEffects Calls `onChange` with digits (and at most one decimal point).
 */
function TakaField({ label, name, value, onChange, hint, error }) {
  const id = useId();

  /**
   * Keeps digits and a single decimal point.
   * @param {string} text - Typed text.
   * @returns {string} Clean amount text.
   */
  function clean(text) {
    const [whole, ...decimals] = text.replace(/[^\d.]/g, "").split(".");
    return decimals.length ? `${whole}.${decimals.join("").slice(0, 2)}` : whole;
  }

  return (
    <label className="field" htmlFor={id}>
      <span>{label}</span>
      <span className="cg-money">
        <span className="cg-money__sign" aria-hidden="true">৳</span>
        <input
          id={id}
          name={name}
          className="input cg-money__input"
          inputMode="decimal"
          autoComplete="off"
          value={value ?? ""}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined}
          onChange={(event) => onChange(clean(event.target.value))}
        />
      </span>
      {hint && <small id={`${id}-hint`} className="field__hint">{hint}</small>}
      {error && <small id={`${id}-error`} className="field__error">{error}</small>}
    </label>
  );
}

/**
 * Hourly and monthly rates in taka. While the monthly rate is empty, two
 * figures worked out from the hourly rate are offered with their sums.
 * @param {{hourlyRate: string|number, monthlyRate: string|number, onChange: (patch: {hourlyRate?: string, monthlyRate?: string}) => void, errors?: Record<string, string>}} props - Rates, a patch handler and field errors.
 * @returns {import("react").ReactElement} Two money fields and the suggestions.
 * @sideEffects Calls `onChange`.
 */
export function RateFields({ hourlyRate, monthlyRate, onChange, errors = {} }) {
  const suggestions = monthlyRate === "" || monthlyRate === null || monthlyRate === undefined
    ? suggestMonthlyRates(hourlyRate)
    : [];

  return (
    <div className="form-grid form-grid--two">
      <TakaField
        label="Hourly rate"
        name="hourlyRate"
        value={hourlyRate}
        onChange={(text) => onChange({ hourlyRate: text })}
        hint="Families see this when they choose a caregiver."
        error={errors.hourlyRate}
      />
      <TakaField
        label="Monthly rate"
        name="monthlyRate"
        value={monthlyRate}
        onChange={(text) => onChange({ monthlyRate: text })}
        hint="For long-term care."
        error={errors.monthlyRate}
      />
      {suggestions.length > 0 && (
        <div className="cg-suggest field--wide">
          <span className="field__hint">Work it out from your hourly rate:</span>
          <div className="cluster">
            {suggestions.map((suggestion) => (
              <Button
                key={suggestion.basis}
                type="button"
                variant="secondary"
                onClick={() => onChange({ monthlyRate: String(suggestion.amount) })}
              >
                {formatMoney(suggestion.amount)} <span className="cg-suggest__basis">({suggestion.basis})</span>
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The services families may book this caregiver for. The backend requires at
 * least one; values the list does not know are kept as their own chips.
 * @param {{value: string[], onChange: (services: string[]) => void, error?: string}} props - Chosen service types, change handler and error.
 * @returns {import("react").ReactElement} Chip group.
 * @sideEffects Calls `onChange`.
 */
export function ServiceTypesField({ value, onChange, error }) {
  const chosen = value || [];
  const known = SERVICE_TYPES.map((option) => option.value);
  const extra = chosen.filter((entry) => !known.includes(entry)).map((entry) => ({ value: entry, label: entry }));

  return (
    <ChoiceChips
      legend="Services you offer"
      name="caregiver-service-types"
      multiple
      hint="Families can book you only for the services you choose."
      options={[...SERVICE_TYPES, ...extra]}
      value={chosen}
      onChange={onChange}
      error={error}
    />
  );
}

/**
 * Weekly availability as rows of day, start and end, with the weekday shortcut.
 * @param {{availability: object[], errors?: Record<string, string>, hideLegend?: boolean, onUpdate: (index: number, field: string, value: string) => void, onAdd: () => void, onAddWeekdays: () => void, onRemove: (index: number) => void}} props - Periods, field errors (keyed `availability.N.field`), whether a heading above already names the group, and the four edits.
 * @returns {import("react").ReactElement} Fieldset of periods.
 * @sideEffects Calls the supplied handlers.
 */
export function AvailabilityEditor({ availability, errors = {}, hideLegend = false, onUpdate, onAdd, onAddWeekdays, onRemove }) {
  const hasEveryWeekday = WEEKDAYS.slice(0, 5).every((weekday) => availability.some((entry) => entry.day === weekday));

  return (
    <fieldset className="cg-avail" aria-invalid={errors.availability ? true : undefined}>
      <legend className={hideLegend ? "sr-only" : "cg-avail__legend"}>Weekly availability</legend>
      <p className="field__hint cg-avail__hint">The days and hours families can book you, in Bangladesh time.</p>

      {availability.length > 0 && (
        <ul className="cg-avail__list">
          {availability.map((entry, index) => {
            const dayName = formatWeekday(entry.day || "monday");
            const rowError =
              errors[`availability.${index}.day`]
              || errors[`availability.${index}.startTime`]
              || errors[`availability.${index}.endTime`];

            return (
              <li className="cg-avail__row" key={entry._id || index}>
                <label className="field cg-avail__day">
                  <span className="sr-only">Day, period {index + 1}</span>
                  <select
                    className="input"
                    value={entry.day}
                    aria-invalid={errors[`availability.${index}.day`] ? true : undefined}
                    onChange={(event) => onUpdate(index, "day", event.target.value)}
                  >
                    {WEEKDAYS.map((day) => (
                      <option value={day} key={day}>
                        {formatWeekday(day)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="cg-avail__times">
                  <label className="field">
                    <span className="sr-only">{dayName} start time</span>
                    <input
                      type="time"
                      className="input"
                      value={entry.startTime}
                      aria-invalid={errors[`availability.${index}.startTime`] ? true : undefined}
                      onChange={(event) => onUpdate(index, "startTime", event.target.value)}
                    />
                  </label>
                  <span className="cg-avail__to" aria-hidden="true">to</span>
                  <label className="field">
                    <span className="sr-only">{dayName} end time</span>
                    <input
                      type="time"
                      className="input"
                      value={entry.endTime}
                      aria-invalid={errors[`availability.${index}.endTime`] ? true : undefined}
                      onChange={(event) => onUpdate(index, "endTime", event.target.value)}
                    />
                  </label>
                </div>
                <IconButton
                  label={`Remove ${dayName} ${entry.startTime} to ${entry.endTime}`}
                  className="cg-avail__remove"
                  onClick={() => onRemove(index)}
                >
                  <CloseIcon size={20} aria-hidden="true" />
                </IconButton>
                {rowError && <p className="field__error cg-avail__error" role="alert">{rowError}</p>}
              </li>
            );
          })}
        </ul>
      )}

      {availability.length === 0 && <p className="cg-avail__empty">No hours added yet.</p>}

      <div className="cluster">
        {!hasEveryWeekday && (
          <Button type="button" variant="secondary" onClick={onAddWeekdays}>
            Add weekdays 9–5
          </Button>
        )}
        <Button type="button" variant={hasEveryWeekday ? "secondary" : "ghost"} onClick={onAdd}>
          Add a period
        </Button>
      </div>
      {errors.availability && <p className="field__error" role="alert">{errors.availability}</p>}
    </fieldset>
  );
}
