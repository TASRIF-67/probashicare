/**
 * Renders a consistent action button.
 *
 * Pill-shaped. Variants: "primary" (filled teal; one per view), "secondary"
 * (white with a light outline), "ghost" (teal text), "danger" (solid red),
 * "danger-quiet" (white with red text and outline).
 * Labels state the consequence: "Approve ৳1,850", "Send report to Nusrat".
 * A disabled button must say, beside it, what is missing.
 * For a link that looks like a button use the classes directly:
 *   <Link className="button button--secondary" to="…">…</Link>
 *
 * @param {{children: import("react").ReactNode, variant?: "primary"|"secondary"|"ghost"|"danger"|"danger-quiet", isLoading?: boolean, block?: boolean, className?: string} & import("react").ButtonHTMLAttributes<HTMLButtonElement>} props - Button content and native attributes.
 * @returns {import("react").ReactElement} Styled button.
 * @sideEffects Invokes the supplied native event handlers.
 */
export function Button({
  children,
  variant = "primary",
  isLoading = false,
  block = false,
  className = "",
  disabled,
  ...props
}) {
  const buttonClassName = [
    "button",
    `button--${variant}`,
    isLoading ? "button--loading" : "",
    block ? "button--block" : "",
    className,
  ].filter(Boolean).join(" ");

  return (
    <button
      className={buttonClassName}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      {...props}
    >
      <span
        className="button__content"
        aria-hidden={isLoading || undefined}
      >
        {children}
      </span>
      {isLoading && (
        <span className="button__loading-indicator">
          <span className="spinner" aria-hidden="true" />
          <span className="sr-only">Loading, please wait</span>
        </span>
      )}
    </button>
  );
}

/**
 * Renders a square, icon-only button. The `label` is required: it becomes the
 * accessible name and the tooltip. Use only where there is no room for a text
 * label (close, back, show password).
 * @param {{label: string, children: import("react").ReactNode, className?: string} & import("react").ButtonHTMLAttributes<HTMLButtonElement>} props - Accessible name, icon and native attributes.
 * @returns {import("react").ReactElement} Icon button.
 * @sideEffects Invokes the supplied native event handlers.
 */
export function IconButton({ label, children, className = "", type = "button", ...props }) {
  return (
    <button
      type={type}
      className={["icon-button", className].filter(Boolean).join(" ")}
      aria-label={label}
      title={label}
      {...props}
    >
      {children}
    </button>
  );
}
