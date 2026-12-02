/**
 * The caregiver joining fee: paid once, after an administrator approves the
 * application, before the caregiver can be found and booked by families.
 * Caregivers approved before the fee existed carry no fee record and are not
 * asked to pay. Payment is simulated in this prototype, as for family plans.
 */
export const CAREGIVER_JOINING_FEE = Object.freeze({
  amount: 500,
  currency: "BDT",
});

/** Fee states: "not-required" (approved before the fee), "unpaid", "paid". */
export const JOINING_FEE_STATUSES = ["not-required", "unpaid", "paid"];
