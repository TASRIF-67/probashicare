import { useTheme } from "../../context/ThemeContext.jsx";

/**
 * A plain text control for switching theme where there is no account area
 * (public footer, authentication frame). In the signed-in shell the same choice
 * lives in the account menu and the More sheet.
 * @param {{className?: string}} props - Optional class for the surrounding frame's styling.
 * @returns {import("react").ReactElement} Theme switch button.
 * @sideEffects Changes and persists the active theme when clicked.
 */
export function ThemeTextButton({ className = "" }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      className={className}
      type="button"
      aria-pressed={isDark}
      onClick={toggleTheme}
    >
      Dark theme: {isDark ? "on" : "off"}
    </button>
  );
}
