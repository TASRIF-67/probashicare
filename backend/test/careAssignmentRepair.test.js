import assert from "node:assert/strict";
import test from "node:test";
import { synchronizeExistingCaregiverBookings } from "../services/careAssignmentService.js";

function storesFor(bookings, existing) {
  const reads = [], batches = [];
  const query = value => ({ select() { return this; }, lean: async () => value });
  return {
    reads, batches,
    Booking: { find(filter) { reads.push(filter); return query(bookings); } },
    CareAssignment: {
      find(filter) { reads.push(filter); return query(existing); },
      async bulkWrite(operations) { batches.push(operations); },
    },
  };
}

test("loading a caregiver with 100 existing booking assignments performs no writes", async () => {
  const bookings = Array.from({ length: 100 }, (_, id) => ({ _id: String(id) }));
  const stores = storesFor(bookings, bookings.map(booking => ({ sourceBookingId: booking._id })));
  await synchronizeExistingCaregiverBookings("caregiver-1", stores);
  assert.equal(stores.reads.length, 2);
  assert.equal(stores.reads[0].caregiverId, "caregiver-1");
  assert.deepEqual(stores.reads[0].status.$in, ["accepted", "confirmed", "completed"]);
  assert.equal(stores.batches.length, 0);
});

test("legacy gaps are repaired in one insert-only batch without modifying existing assignments", async () => {
  const booking = { elderlyProfileId: "parent", caregiverId: "caregiver", bookingType: "one-time", startDate: new Date(), endDate: new Date() };
  const stores = storesFor([
    { ...booking, _id: "existing", status: "completed" },
    { ...booking, _id: "missing-accepted", status: "accepted" },
    { ...booking, _id: "missing-completed", status: "completed" },
  ], [{ sourceBookingId: "existing" }]);
  await synchronizeExistingCaregiverBookings("caregiver", stores);
  assert.equal(stores.batches.length, 1);
  const operations = stores.batches[0].map(operation => operation.updateOne);
  assert.equal(operations.length, 2);
  assert.deepEqual(operations.map(operation => operation.update.$setOnInsert.status), ["scheduled", "completed"]);
  for (const operation of operations) {
    assert.deepEqual(Object.keys(operation.update), ["$setOnInsert"]);
    assert.equal(operation.update.$setOnInsert.elderlyProfileId, "parent");
    assert.equal(operation.upsert, true);
    assert.equal(operation.timestamps, false, "existing timestamps must not be changed by a concurrent repair");
    assert.ok(operation.update.$setOnInsert.createdAt instanceof Date);
  }
});

test("a caregiver without eligible bookings requires only one read", async () => {
  const stores = storesFor([], []);
  await synchronizeExistingCaregiverBookings("caregiver", stores);
  assert.equal(stores.reads.length, 1);
  assert.equal(stores.batches.length, 0);
});
