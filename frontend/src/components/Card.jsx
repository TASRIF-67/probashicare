/**
 * A light grey rounded panel (radius 18, no border, no shadow): the container
 * for every section, decision or group of fields on the white page. The same
 * as `.panel`. `variant="flush"` removes the padding for a list of `.row`s.
 * Never nest a panel inside a panel; a table sits on the white page, not in one.
 * @param {{children: import("react").ReactNode, className?: string, variant?: "default"|"sunken"|"flush", as?: keyof JSX.IntrinsicElements} & import("react").HTMLAttributes<HTMLElement>} props - Panel content, optional class, variant ("sunken" is kept as a name and looks the same as the default) and element.
 * @returns {import("react").ReactElement} Panel element (a `section` by default).
 * @sideEffects None.
 */
export function Card({ children, className = "", variant = "default", as: Element = "section", ...props }) {
  const cardClassName = [
    "card",
    variant === "sunken" ? "card--sunken" : "",
    variant === "flush" ? "card--flush" : "",
    className,
  ].filter(Boolean).join(" ");

  return <Element className={cardClassName} {...props}>{children}</Element>;
}
