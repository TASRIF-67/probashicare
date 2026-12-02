// The caregiver joining fee rules: who can be booked, and what approval sets.
import assert from "node:assert/strict";
import test from "node:test";
import { isCaregiverBookable, joiningFeeOnApproval, joiningFeeView } from "../utils/caregiverBookable.js";

test("an approved caregiver can be booked once the fee is paid, or when none was ever required", () => {
  assert.equal(isCaregiverBookable({ applicationStatus: "approved", joiningFee: { status: "paid" } }), true);
  assert.equal(isCaregiverBookable({ applicationStatus: "approved", joiningFee: { status: "not-required" } }), true);
  assert.equal(isCaregiverBookable({ applicationStatus: "approved" }), true, "approved before the fee existed");
});

test("an unpaid fee, or any status but approved, keeps the caregiver out of bookings", () => {
  assert.equal(isCaregiverBookable({ applicationStatus: "approved", joiningFee: { status: "unpaid" } }), false);
  for (const status of ["draft", "submitted", "rejected", "suspended"]) {
    assert.equal(isCaregiverBookable({ applicationStatus: status, joiningFee: { status: "paid" } }), false, status);
  }
  assert.equal(isCaregiverBookable(null), false);
});

test("approval asks for ৳500 once; a caregiver who already paid is not charged again", () => {
  assert.deepEqual(joiningFeeOnApproval({ joiningFee: { status: "not-required" } }), {
    status: "unpaid", amount: 500, currency: "BDT", paidAt: null, reference: "",
  });
  assert.equal(joiningFeeOnApproval({ joiningFee: { status: "paid" } }), null);
});

test("the fee view fills in the price for records that never had one", () => {
  assert.deepEqual(joiningFeeView({}), { status: "not-required", amount: 500, currency: "BDT", paidAt: null, reference: "" });
  const paidAt = new Date("2026-12-02T03:00:00Z");
  assert.equal(joiningFeeView({ joiningFee: { status: "paid", amount: 500, paidAt, reference: "CGFEE-1" } }).paidAt, paidAt);
});
