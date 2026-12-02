/**
 * How a person who receives care is named on screen.
 *
 * Owner ruling (2026-12-02): everyone is shown by their FULL name, for every
 * role and in every generated text. A family nickname (`preferredName`, e.g.
 * "Abba") is never used as a name; it appears only on the profile, labelled
 * "Known at home as". These helpers deliberately never read `preferredName`.
 *
 * Accepted shapes, as the API returns them:
 *   - an elderly profile:        { personalInformation: { fullName } }
 *   - a populated reference:     { fullName } or { name }  (bookings, essentials, reports)
 *   - a plain string
 */

const FALLBACK_NAME = "Unnamed";

/**
 * Honorifics that open many Bangladeshi names. They stay in the full name; the
 * short form skips them so "Md. Abdul Karim" shortens to "Abdul Karim", not "Md. Abdul".
 */
const LEADING_TITLES = new Set([
  "md", "md.", "mohd", "mohd.", "mst", "mst.", "mosammat", "mrs", "mrs.", "mr", "mr.", "ms", "ms.", "dr", "dr.", "late",
]);

/**
 * Collapses runs of whitespace and trims.
 * @param {unknown} value - Candidate name.
 * @returns {string} Clean text, or "" when there is none.
 * @sideEffects None.
 */
function clean(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/**
 * Returns the full name to show for a person who receives care.
 *   personName(profile)                       → "Abdul Karim Rahman"
 *   personName(booking.elderlyProfile)        → "Abdul Karim Rahman"
 *   personName(null)                          → "Unnamed"
 *   personName(null, "your parent")           → "your parent"
 * @param {object|string|null|undefined} person - Profile, populated reference or name.
 * @param {string} [fallback="Unnamed"] - Text when no name is known.
 * @returns {string} Full name, never a nickname.
 * @sideEffects None.
 */
export function personName(person, fallback = FALLBACK_NAME) {
  if (typeof person === "string") {
    return clean(person) || fallback;
  }

  if (!person || typeof person !== "object") {
    return fallback;
  }

  return (
    clean(person.personalInformation?.fullName)
    || clean(person.fullName)
    || clean(person.name)
    || fallback
  );
}

/**
 * Returns a shorter form derived from the full name, for places with little room
 * (the phone top bar). It is the first two words after any leading title:
 *   "Abdul Karim Rahman"     → "Abdul Karim"
 *   "Md. Abdul Karim"        → "Abdul Karim"
 *   "Rokeya Begum"           → "Rokeya Begum"
 * Always pair it with the full name in a tooltip or accessible label.
 * @param {object|string|null|undefined} person - Profile, populated reference or name.
 * @param {string} [fallback="Unnamed"] - Text when no name is known.
 * @returns {string} Short form of the full name.
 * @sideEffects None.
 */
export function shortPersonName(person, fallback = FALLBACK_NAME) {
  const full = personName(person, "");

  if (!full) {
    return fallback;
  }

  const words = full.split(" ");
  let start = 0;

  while (start < words.length - 1 && LEADING_TITLES.has(words[start].toLowerCase())) {
    start += 1;
  }

  return words.slice(start, start + 2).join(" ");
}
