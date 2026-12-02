import { useId, useState } from "react";
import { CheckIcon } from "../Icons.jsx";

const OTHER_VALUE = "__other__";

/**
 * Normalises an option given as a string or an object.
 * @param {string|{value: string, label?: import("react").ReactNode, disabled?: boolean}} option - Option.
 * @returns {{value: string, label: import("react").ReactNode, disabled: boolean}} Normalised option.
 */
function normalise(option) {
  if (typeof option === "string" || typeof option === "number") {
    return { value: String(option), label: String(option), disabled: false };
  }

  return { value: String(option.value), label: option.label ?? String(option.value), disabled: Boolean(option.disabled) };
}

/**
 * A set of choices as large chips — real radios (one answer) or checkboxes
 * (`multiple`) inside a fieldset, so keyboard and screen-reader behaviour is
 * native. Replaces selects with up to seven options and every "reason" box.
 *
 *   <ChoiceChips legend="Mood" name="mood" value={mood} onChange={setMood}
 *     options={[{ value: "good", label: "Good" }, { value: "okay", label: "Okay" }]} />
 *
 *   // A reason: chips first, "Other…" reveals a text field. `value` is the
 *   // chosen option's value, or the typed text.
 *   <ChoiceChips legend="Why are you declining?" name="reason" allowOther
 *     options={["Not available that day", "Too far to travel"]} value={reason} onChange={setReason} />
 *
 * Value shape: single → a string ("" for none); `multiple` → an array of
 * strings. With `allowOther`, text typed under "Other…" is the value (single)
 * or one extra entry in the array (multiple); a value that matches no option is
 * shown as that typed text. Never pre-select an answer the person has not given.
 *
 * `variant="segmented"` (two- or three-way switches, single only) looks exactly
 * like the chips: one selected look everywhere, with a check before the chosen
 * label. Add `block` to make the options share the full width.
 *
 * @param {{legend: import("react").ReactNode, name?: string, options: Array<string|{value: string, label?: import("react").ReactNode, disabled?: boolean}>, value: string|string[]|null|undefined, onChange: (value: any) => void, multiple?: boolean, allowOther?: boolean, variant?: "chips"|"segmented", hint?: import("react").ReactNode, error?: string, required?: boolean, disabled?: boolean, hideLegend?: boolean, block?: boolean, otherLabel?: string, otherInputLabel?: string, otherPlaceholder?: string, className?: string}} props - Legend, options, current value and change handler, plus the modes above.
 * @returns {import("react").ReactElement} Fieldset of chips.
 * @sideEffects Calls `onChange` with the new value.
 */
export function ChoiceChips({
  legend,
  name,
  options,
  value,
  onChange,
  multiple = false,
  allowOther = false,
  variant = "chips",
  hint,
  error,
  required = false,
  disabled = false,
  hideLegend = false,
  block = false,
  otherLabel = "Other…",
  otherInputLabel = "Tell us more",
  otherPlaceholder,
  className = "",
}) {
  const generatedName = useId();
  const groupName = name || generatedName;
  const baseId = useId();
  const hintId = `${baseId}-hint`;
  const errorId = `${baseId}-error`;
  const items = options.map(normalise);
  const known = new Set(items.map((item) => item.value));
  const selected = multiple ? (Array.isArray(value) ? value.map(String) : []) : value == null ? "" : String(value);
  const customValue = multiple ? selected.find((entry) => !known.has(entry)) ?? "" : selected && !known.has(selected) ? selected : "";
  const [isOtherOpen, setIsOtherOpen] = useState(false);
  const [otherText, setOtherText] = useState("");
  const otherActive = allowOther && (isOtherOpen || customValue !== "");
  const otherInputValue = isOtherOpen ? otherText : customValue;
  const type = multiple ? "checkbox" : "radio";
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  /**
   * Applies a chip press.
   * @param {string} optionValue - Value of the pressed option.
   * @param {boolean} checked - New checked state of its input.
   * @returns {void}
   * @sideEffects Calls `onChange`; may close the "Other" field.
   */
  function handleOptionChange(optionValue, checked) {
    if (multiple) {
      const next = checked ? [...selected, optionValue] : selected.filter((entry) => entry !== optionValue);
      onChange(next);
      return;
    }

    setIsOtherOpen(false);
    onChange(optionValue);
  }

  /**
   * Opens or closes the "Other…" text field.
   * @param {boolean} checked - New checked state of the Other chip.
   * @returns {void}
   * @sideEffects Updates local state; clears a typed value when closing.
   */
  function handleOtherToggle(checked) {
    setIsOtherOpen(checked);
    setOtherText(checked ? customValue : "");

    if (multiple) {
      if (!checked) {
        onChange(selected.filter((entry) => known.has(entry)));
      }
      return;
    }

    if (checked) {
      onChange("");
    }
  }

  /**
   * Stores the text typed under "Other…".
   * @param {string} text - Typed text.
   * @returns {void}
   * @sideEffects Calls `onChange`.
   */
  function handleOtherText(text) {
    setIsOtherOpen(true);
    setOtherText(text);

    if (multiple) {
      const kept = selected.filter((entry) => known.has(entry));
      onChange(text ? [...kept, text] : kept);
      return;
    }

    onChange(text);
  }

  /**
   * Renders one chip.
   * @param {{key: string, label: import("react").ReactNode, checked: boolean, isDisabled: boolean, onToggle: (checked: boolean) => void, inputValue: string}} chip - Chip settings.
   * @returns {import("react").ReactElement} Label wrapping a native input and its face.
   */
  function renderChip({ key, label, checked, isDisabled, onToggle, inputValue }) {
    return (
      <label className="choice__option" key={key}>
        <input
          type={type}
          name={groupName}
          value={inputValue}
          checked={checked}
          disabled={disabled || isDisabled}
          required={required && !multiple}
          aria-describedby={describedBy}
          onChange={(event) => onToggle(event.target.checked)}
        />
        <span className="choice__face">
          {multiple ? (
            <span className="choice__mark" aria-hidden="true">
              <CheckIcon size={14} strokeWidth={3.5} />
            </span>
          ) : (
            <CheckIcon className="choice__check" size={18} strokeWidth={3} aria-hidden="true" />
          )}
          <span className="choice__text" data-label={typeof label === "string" ? label : undefined}>
            {label}
          </span>
        </span>
      </label>
    );
  }

  return (
    <fieldset
      className={[
        "choice",
        variant === "segmented" ? "choice--segmented" : "",
        multiple && variant !== "segmented" ? "choice--multiple" : "",
        block && variant === "segmented" ? "choice--block" : "",
        className,
      ].filter(Boolean).join(" ")}
      aria-invalid={error ? true : undefined}
    >
      <legend className={hideLegend ? "sr-only" : "choice__legend"}>{legend}</legend>
      <div className="choice__options">
        {items.map((item) =>
          renderChip({
            key: item.value,
            label: item.label,
            inputValue: item.value,
            isDisabled: item.disabled,
            checked: multiple ? selected.includes(item.value) : !otherActive && selected === item.value,
            onToggle: (checked) => handleOptionChange(item.value, checked),
          }),
        )}
        {allowOther &&
          renderChip({
            key: OTHER_VALUE,
            label: otherLabel,
            inputValue: OTHER_VALUE,
            isDisabled: false,
            checked: otherActive,
            onToggle: handleOtherToggle,
          })}
      </div>
      {otherActive && (
        <label className="choice__other field">
          <span className="sr-only">{otherInputLabel}</span>
          <input
            className="input"
            type="text"
            value={otherInputValue}
            placeholder={otherPlaceholder || otherInputLabel}
            disabled={disabled}
            autoFocus={isOtherOpen}
            onChange={(event) => handleOtherText(event.target.value)}
          />
        </label>
      )}
      {hint && <p id={hintId} className="field__hint">{hint}</p>}
      {error && <p id={errorId} className="field__error">{error}</p>}
    </fieldset>
  );
}
