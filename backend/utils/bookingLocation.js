/**
 * What a caregiver may know about where a booked visit takes place.
 *
 * - The district (area) is always shown, so a caregiver can judge the journey
 *   before accepting.
 * - The home address is shared only while the booking is agreed and still to be
 *   carried out (`accepted` or `confirmed`). Before acceptance the family has not
 *   shared it; after a decline, a cancellation or completion the caregiver no
 *   longer needs it.
 */
export const ADDRESS_SHARED_STATUSES = Object.freeze(["accepted", "confirmed"]);

/**
 * Tells whether a booking in this status shares the home address with its caregiver.
 * @param {string} status - Booking status.
 * @returns {boolean} True for accepted and confirmed bookings.
 * @sideEffects None.
 */
export function isAddressSharedWithCaregiver(status) {
  return ADDRESS_SHARED_STATUSES.includes(status);
}

/**
 * Builds the location part of a caregiver's view of a booked person.
 * @param {{personalInformation?: {district?: string, address?: string}}|null|undefined} profile - Populated elderly profile.
 * @param {string} status - Booking status.
 * @returns {{district: string, address: string|null}} District (or "" when unknown); the address, or null while it is not shared.
 * @sideEffects None.
 */
export function caregiverVisitLocation(profile, status) {
  const information = profile?.personalInformation || {};
  const district = typeof information.district === "string" ? information.district.trim() : "";
  const address = typeof information.address === "string" ? information.address.trim() : "";

  return {
    district,
    address: isAddressSharedWithCaregiver(status) && address ? address : null,
  };
}
