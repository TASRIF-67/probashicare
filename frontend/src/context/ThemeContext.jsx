import { createContext, useCallback, useContext, useMemo, useState } from "react";

const ThemeContext = createContext(null);
const THEME_STORAGE_KEY = "probashicare-theme";

/**
 * Reads the theme already applied to the document by the inline script in `index.html`.
 * @returns {"light"|"dark"} Active theme.
 * @sideEffects None.
 */
function readInitialTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

/**
 * Applies a theme to the document and remembers it.
 * @param {"light"|"dark"} theme - Theme to apply.
 * @returns {void}
 * @sideEffects Mutates the root `data-theme` attribute and localStorage.
 */
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private browsing can refuse storage; the theme still applies for this visit.
  }
}

/**
 * Provides the persisted light/dark preference. There is no per-role accent:
 * every role uses the same action colour and the shell names the role in text.
 * @param {{children: import("react").ReactNode}} props - Descendant application tree.
 * @returns {import("react").ReactElement} Theme context provider.
 * @sideEffects Updates the root `data-theme` attribute and localStorage when the theme changes.
 */
export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readInitialTheme);

  /**
   * Selects a theme and persists the preference.
   * @param {"light"|"dark"} nextTheme - Requested theme.
   * @returns {void}
   * @sideEffects Mutates the root data attribute and localStorage.
   */
  const setTheme = useCallback((nextTheme) => {
    const safeTheme = nextTheme === "dark" ? "dark" : "light";
    applyTheme(safeTheme);
    setThemeState(safeTheme);
  }, []);

  /**
   * Switches between light and dark.
   * @param {void} _unused - This function accepts no arguments.
   * @returns {void}
   * @sideEffects Mutates the root data attribute and localStorage.
   */
  const toggleTheme = useCallback(() => {
    setTheme(readInitialTheme() === "light" ? "dark" : "light");
  }, [setTheme]);

  const value = useMemo(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Reads theme state from the nearest ThemeProvider.
 * @param {void} _unused - This hook accepts no arguments.
 * @returns {{theme: "light"|"dark", setTheme: (theme: "light"|"dark") => void, toggleTheme: () => void}} Theme state and controls.
 * @sideEffects None.
 */
export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used inside ThemeProvider.");
  return context;
}
