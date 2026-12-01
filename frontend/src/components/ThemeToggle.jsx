import { useTheme } from "../context/ThemeContext.jsx";
import { MoonIcon, SunIcon } from "./Icons.jsx";

/**
 * Renders the persisted color-theme switch. It lives in the account / More
 * area, not the top bar. With `showLabel` it is a ghost button with an icon and
 * text ("Use dark theme" / "Use light theme"); without, an icon button with an
 * accessible name.
 * @param {{showLabel?: boolean, className?: string}} props - Whether to show the text label, and an optional class.
 * @returns {import("react").ReactElement} Theme toggle button.
 * @sideEffects Changes and persists the active theme when clicked.
 */
export function ThemeToggle({ showLabel = false, className = "" }) {
  const { theme, toggleTheme } = useTheme();
  const next = theme === "light" ? "dark" : "light";
  const label = `Use ${next} theme`;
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
    >
      <Icon size={20} aria-hidden="true" />
    </button>
  );
}
