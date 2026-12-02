import assert from "node:assert/strict";
import test from "node:test";
import { caregiverVisitLocation, isAddressSharedWithCaregiver } from "../utils/bookingLocation.js";

const profile = { personalInformation: { district: " Dhaka ", address: "House 12, Road 5, Dhanmondi" } };

test("the district is always shown to the caregiver", () => {
  for (const status of ["pending", "accepted", "declined", "confirmed", "completed", "cancelled"]) {
    assert.equal(caregiverVisitLocation(profile, status).district, "Dhaka");
  }
});

test("the home address is shared only while the booking is accepted or confirmed", () => {
  assert.equal(caregiverVisitLocation(profile, "accepted").address, "House 12, Road 5, Dhanmondi");
  assert.equal(caregiverVisitLocation(profile, "confirmed").address, "House 12, Road 5, Dhanmondi");
  for (const status of ["pending", "declined", "cancelled", "completed", "", undefined]) {
    assert.equal(caregiverVisitLocation(profile, status).address, null, `status ${status}`);
    assert.equal(isAddressSharedWithCaregiver(status), false);
  }
});

test("missing location data gives empty district and no address", () => {
  assert.deepEqual(caregiverVisitLocation(null, "accepted"), { district: "", address: null });
  assert.deepEqual(caregiverVisitLocation({ personalInformation: { district: "Sylhet", address: "  " } }, "accepted"), { district: "Sylhet", address: null });
});
