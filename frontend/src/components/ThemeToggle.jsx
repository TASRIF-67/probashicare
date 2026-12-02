import { useTheme } from "../context/ThemeContext.jsx";
import { MoonIcon, SunIcon } from "./Icons.jsx";

/**
 * The persisted light/dark switch. Its icon form sits at the top of every
 * screen: the sidebar header, the phone top bar, the bare-layout header, the
 * public header and the authentication header. The icon shows the theme it
 * switches to (a moon on light, a sun on dark) and the accessible name says what
 * pressing it will do. The name changes with the state, so `aria-pressed` is
 * deliberately not used: a toggle that also announced "pressed" would contradict
 * its own name.
 *
 * With `showLabel` it is a ghost button with an icon and text (kept for the
 * component gallery).
 * @param {{showLabel?: boolean, className?: string}} props - Whether to show the text label, and an optional class.
 * @returns {import("react").ReactElement} Theme toggle button.
 * @sideEffects Changes and persists the active theme when clicked.
 */
export function ThemeToggle({ showLabel = false, className = "" }) {
  const { theme, toggleTheme } = useTheme();
  const next = theme === "light" ? "dark" : "light";
  const label = `Switch to ${next} theme`;
  const Icon = theme === "light" ? MoonIcon : SunIcon;

  if (showLabel) {
    return (
      <button
        type="button"
        className={["theme-toggle", "theme-toggle--labelled", "button", "button--ghost", className].filter(Boolean).join(" ")}
        onClick={toggleTheme}
      >
        <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      className={["theme-toggle", "icon-button", className].filter(Boolean).join(" ")}
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      data-theme-next={next}
    >
      <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}
