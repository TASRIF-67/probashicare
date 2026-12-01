import { useId } from "react";

/**
 * Keeps only what a taka amount can contain.
 * @param {string} text - What was typed or pasted.
 * @param {boolean} allowDecimal - Whether poisha (two decimals) may be entered.
 * @returns {string} Digits, with at most one decimal point when allowed.
 */
function cleanAmount(text, allowDecimal) {
  const digits = String(text).replace(allowDecimal ? /[^\d.]/g : /\D/g, "");

  if (!allowDecimal) {
    return digits.slice(0, 8);
  }

  const [whole, ...rest] = digits.split(".");
  return rest.length ? `${whole.slice(0, 8)}.${rest.join("").slice(0, 2)}` : whole.slice(0, 8);
}

/**
 * A taka amount: numeric keypad on phones, the ৳ sign fixed inside the field.
 * @param {{label: string, value: string, onChange: (value: string) => void, hint?: import("react").ReactNode, error?: string, allowDecimal?: boolean, autoFocus?: boolean, large?: boolean, className?: string}} props - Field state.
 * @returns {import("react").ReactElement} Labelled amount input.
 * @sideEffects None.
 */
export function EssentialsAmountField({
  label,
  value,
  onChange,
  hint,
  error,
  allowDecimal = false,
  autoFocus = false,
  large = false,
  className = "",
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  return (
    <div
      className={["field", "essentials-amount", large ? "essentials-amount--large" : "", className]
        .filter(Boolean)
        .join(" ")}
    >
      <label className="field__label" htmlFor={id}>
        {label} <span className="sr-only">in taka</span>
      </label>
      <span className="essentials-amount__control">
        <span className="essentials-amount__symbol" aria-hidden="true">৳</span>
        <input
          id={id}
          className="input essentials-amount__input"
          type="text"
          inputMode={allowDecimal ? "decimal" : "numeric"}
          autoComplete="off"
          enterKeyHint="done"
          value={value}
          data-autofocus={autoFocus ? "" : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined}
          onChange={(event) => onChange(cleanAmount(event.target.value, allowDecimal))}
        />
      </span>
      {hint && <p id={hintId} className="field__hint">{hint}</p>}
      {error && <p id={errorId} className="field__error">{error}</p>}
    </div>
  );
}
