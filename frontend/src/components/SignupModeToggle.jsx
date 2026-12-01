import { ChoiceChips } from "./ui/ChoiceChips.jsx";

const MODES = [
  { value: "family", label: "Family" },
  { value: "caregiver", label: "Caregiver" },
];

const MODE_PURPOSE = {
  family: "For a relative abroad arranging care for a parent at home in Bangladesh.",
  caregiver: "For people in Bangladesh who visit and care for older adults at home.",
};

/**
 * Switches the signup surface between Family and Caregiver without leaving the page.
 * A two-way segmented control (native radios in a fieldset) with one line saying
 * what the selected kind of account is for.
 * @param {{value: "family"|"caregiver", onChange: (mode: "family"|"caregiver") => void}} props - Active mode and selection callback.
 * @returns {import("react").ReactElement} Segmented signup-mode control.
 * @sideEffects Calls `onChange` when a segment is selected.
 */
export function SignupModeToggle({ value, onChange }) {
  return (
    <ChoiceChips
      className="auth-mode"
      legend="Type of account"
      name="signup-mode"
      variant="segmented"
      options={MODES}
      value={value}
      onChange={onChange}
      hint={MODE_PURPOSE[value] || MODE_PURPOSE.family}
    />
  );
}
