import { useId, useState } from "react";
import { EyeIcon, EyeOffIcon } from "./Icons.jsx";

/**
 * Renders an accessible labeled input with validation feedback.
 * Emits the field class contract: label.field > span + input.input.
 * Give the control the right `type`, `inputMode` and `autoComplete`; show the
 * server's own field message in `error`.
 * @param {{label: import("react").ReactNode, error?: string, hint?: import("react").ReactNode, id?: string, showPasswordToggle?: boolean, wide?: boolean, fieldClassName?: string} & import("react").InputHTMLAttributes<HTMLInputElement>} props - Label, feedback, password toggle, and native attributes.
 * @returns {import("react").ReactElement} Labeled form control.
 * @sideEffects Manages password visibility and invokes supplied native input handlers.
 */
export function Input({
  label,
  error,
  hint,
  id,
  showPasswordToggle = false,
  wide = false,
  fieldClassName = "",
  type = "text",
  className = "",
  ...props
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const canTogglePassword = showPasswordToggle && type === "password";
  const inputClassName = ["input", error ? "input--error" : "", className].filter(Boolean).join(" ");
  const control = (
    <input
      id={inputId}
      type={canTogglePassword && isPasswordVisible ? "text" : type}
      className={inputClassName}
      aria-invalid={error ? true : undefined}
      aria-describedby={[hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined}
      {...props}
    />
  );

  return (
    <label className={["field", wide ? "field--wide" : "", fieldClassName].filter(Boolean).join(" ")} htmlFor={inputId}>
      <span>{label}</span>
      {canTogglePassword ? (
        <span className="input-with-action">
          {control}
          <button
            type="button"
            className="input-action"
            aria-label={isPasswordVisible ? "Hide password" : "Show password"}
            aria-pressed={isPasswordVisible}
            onClick={() => setIsPasswordVisible((current) => !current)}
          >
            {isPasswordVisible ? <EyeOffIcon size={20} aria-hidden="true" /> : <EyeIcon size={20} aria-hidden="true" />}
          </button>
        </span>
      ) : control}
      {hint && <small id={hintId} className="field__hint">{hint}</small>}
      {error && (
        <small id={errorId} className="field__error">
          {error}
        </small>
      )}
    </label>
  );
}
