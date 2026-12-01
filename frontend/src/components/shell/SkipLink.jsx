/**
 * Moves keyboard focus straight to the page content, past all navigation.
 * It is the first focusable element of every layout and is visible only while focused.
 * @param {{targetId?: string}} props - Id of the main region (defaults to `main`).
 * @returns {import("react").ReactElement} Focus-only accessibility link.
 * @sideEffects Focuses and scrolls to the main region on activation.
 */
export function SkipLink({ targetId = "main" }) {
  /**
   * Focuses the main region without adding a hash to the address.
   * @param {import("react").MouseEvent<HTMLAnchorElement>} event - Skip-link activation.
   * @returns {void}
   * @sideEffects Prevents anchor navigation and moves keyboard focus.
   */
  function focusMainContent(event) {
    const target = document.getElementById(targetId) || document.querySelector("main");

    if (!target) return;

    event.preventDefault();

    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");

    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }

  return (
    <a className="shell-skip" href={`#${targetId}`} onClick={focusMainContent}>
      Skip to content
    </a>
  );
}
