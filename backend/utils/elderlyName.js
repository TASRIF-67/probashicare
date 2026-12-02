/**
 * The name shown for a person who receives care, in every API response and
 * generated text: always the full name. The family's nickname
 * (`personalInformation.preferredName`, e.g. "Abba") stays stored on the profile
 * but is never used as a name (owner ruling, 2026-12-02).
 * @param {{personalInformation?: {fullName?: string}}|null|undefined} profile - Elderly profile document or populated subset.
 * @param {string} [fallback="Care recipient"] - Text when the profile or its name is missing.
 * @returns {string} Full name with whitespace collapsed, or the fallback.
 * @sideEffects None.
 */
export function elderlyDisplayName(profile, fallback = "Care recipient") {
  const fullName = profile?.personalInformation?.fullName;

  if (typeof fullName !== "string") {
    return fallback;
  }

  return fullName.replace(/\s+/g, " ").trim() || fallback;
}
