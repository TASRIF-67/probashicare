import { useId } from "react";

/**
 * Renders an accessible labeled native select (label.field > span + select.input).
 * Use it only for more than seven options or long lists (districts); for up
 * to seven options use <ChoiceChips>.
 * @param {{label: import("react").ReactNode, options?: Array<string|{value: string, label: string, disabled?: boolean}>, placeholder?: string, error?: string, hint?: import("react").ReactNode, id?: string, wide?: boolean, fieldClassName?: string, children?: import("react").ReactNode} & import("react").SelectHTMLAttributes<HTMLSelectElement>} props - Label, options (or `<option>` children), feedback and native attributes. `placeholder` adds an empty first option.
 * @returns {import("react").ReactElement} Labeled select.
 * @sideEffects Invokes supplied native handlers.
 */
export function Select({
  label,
  options,
  placeholder,
  error,
  hint,
  id,
  wide = false,
  fieldClassName = "",
  className = "",
  children,
  ...props
}) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const errorId = `${selectId}-error`;
  const hintId = `${selectId}-hint`;

  return (
    <label className={["field", wide ? "field--wide" : "", fieldClassName].filter(Boolean).join(" ")} htmlFor={selectId}>
      <span>{label}</span>
      <select
        id={selectId}
        className={["input", error ? "input--error" : "", className].filter(Boolean).join(" ")}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined}
        {...props}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options?.map((option) => {
          const item = typeof option === "string" ? { value: option, label: option } : option;
          return (
            <option key={item.value} value={item.value} disabled={item.disabled}>
              {item.label}
            </option>
          );
        })}
        {children}
      </select>
      {hint && <small id={hintId} className="field__hint">{hint}</small>}
      {error && <small id={errorId} className="field__error">{error}</small>}
    </label>
  );
}
