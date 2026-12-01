import { useId } from "react";

/**
 * Renders an accessible labeled textarea (label.field > span + textarea.input.textarea).
 * User-entered text gets the 1.6 line-height, so Bengali is not clipped.
 * @param {{label: import("react").ReactNode, error?: string, hint?: import("react").ReactNode, id?: string, wide?: boolean, fieldClassName?: string} & import("react").TextareaHTMLAttributes<HTMLTextAreaElement>} props - Label, feedback and native attributes.
 * @returns {import("react").ReactElement} Labeled textarea.
 * @sideEffects Invokes supplied native handlers.
 */
export function Textarea({
  label,
  error,
  hint,
  id,
  wide = false,
  fieldClassName = "",
  className = "",
  rows = 3,
  ...props
}) {
  const generatedId = useId();
  const textareaId = id || generatedId;
  const errorId = `${textareaId}-error`;
  const hintId = `${textareaId}-hint`;

  return (
    <label className={["field", wide ? "field--wide" : "", fieldClassName].filter(Boolean).join(" ")} htmlFor={textareaId}>
      <span>{label}</span>
      <textarea
        id={textareaId}
        rows={rows}
        className={["input", "textarea", error ? "input--error" : "", className].filter(Boolean).join(" ")}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined}
        {...props}
      />
      {hint && <small id={hintId} className="field__hint">{hint}</small>}
      {error && <small id={errorId} className="field__error">{error}</small>}
    </label>
  );
}
