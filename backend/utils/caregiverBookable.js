import { CAREGIVER_JOINING_FEE } from "../config/caregiverFee.js";

/**
 * Query filter for caregiver profiles that families can find and book: the
 * application is approved and the joining fee is not outstanding. Profiles
 * without a fee record (approved before the fee existed) match too, because
 * `$ne` also matches a missing field.
 */
export const BOOKABLE_CAREGIVER_FILTER = Object.freeze({
  applicationStatus: "approved",
  "joiningFee.status": { $ne: "unpaid" },
});

/**
 * Says whether families can find and book this caregiver.
 * @param {{applicationStatus?: string, joiningFee?: {status?: string}}|null|undefined} profile - Caregiver profile.
 * @returns {boolean} True when approved and the joining fee is paid or not required.
 * @sideEffects None.
 */
export function isCaregiverBookable(profile) {
  return profile?.applicationStatus === "approved" && profile?.joiningFee?.status !== "unpaid";
}

/**
 * The fee fields sent to the caregiver and to administrators.
 * @param {{joiningFee?: {status?: string, amount?: number|null, currency?: string, paidAt?: Date|null, reference?: string}}|null|undefined} profile - Caregiver profile.
 * @returns {{status: "not-required"|"unpaid"|"paid", amount: number, currency: string, paidAt: Date|null, reference: string}} Fee view.
 * @sideEffects None.
 */
export function joiningFeeView(profile) {
  const fee = profile?.joiningFee || {};

  return {
    status: fee.status || "not-required",
    amount: fee.amount ?? CAREGIVER_JOINING_FEE.amount,
    currency: fee.currency || CAREGIVER_JOINING_FEE.currency,
    paidAt: fee.paidAt || null,
    reference: fee.reference || "",
  };
}

/**
 * The fee record to store when an application is approved: unpaid at the
 * current price, unless the caregiver already paid on an earlier approval.
 * @param {{joiningFee?: {status?: string}}|null|undefined} profile - Caregiver profile being approved.
 * @returns {object|null} The fee record to set, or null to keep the existing paid record.
 * @sideEffects None.
 */
export function joiningFeeOnApproval(profile) {
  if (profile?.joiningFee?.status === "paid") {
    return null;
  }

  return {
    status: "unpaid",
    amount: CAREGIVER_JOINING_FEE.amount,
    currency: CAREGIVER_JOINING_FEE.currency,
    paidAt: null,
    reference: "",
  };
}
