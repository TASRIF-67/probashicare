// Who acts next on an essentials request, and what the one-tap approval starts with.
import assert from "node:assert/strict";
import test from "node:test";
import {
  canFamilyAct,
  getApprovalDefaults,
  isCaregiverTurn,
  isFamilyTurn,
  splitCaregiverRequests,
} from "../src/components/grocery/essentialsModel.js";

test("only owners and editors of the profile may decide", () => {
  assert.equal(canFamilyAct({ familyPermission: "owner" }), true);
  assert.equal(canFamilyAct({ familyPermission: "editor" }), true);
  assert.equal(canFamilyAct({ familyPermission: "viewer" }), false);
  assert.equal(canFamilyAct({}), false);
});

test("the next step belongs to exactly one side while a request is open", () => {
  const cases = [
    [{ status: "approved", fulfillmentMethod: "caregiver-purchase" }, "caregiver"],
    [{ status: "purchasing", fulfillmentMethod: "caregiver-purchase" }, "caregiver"],
    [{ status: "purchased" }, "caregiver"],
    [{ status: "out-for-delivery" }, "caregiver"],
    [{ status: "approved", fulfillmentMethod: "family-remote-order" }, "family"],
    [{ status: "ordered", fulfillmentMethod: "family-remote-order" }, "family"],
  ];

  for (const [request, side] of cases) {
    assert.equal(isCaregiverTurn(request), side === "caregiver", JSON.stringify(request));
    assert.equal(isFamilyTurn(request), side === "family", JSON.stringify(request));
  }
});

test("the caregiver's lists put closed requests in history only", () => {
  const buckets = splitCaregiverRequests([
    { _id: "a", status: "delivered", updatedAt: "2026-12-01T00:00:00Z" },
    { _id: "b", status: "submitted", createdAt: "2026-12-01T00:00:00Z" },
    { _id: "c", status: "approved", fulfillmentMethod: "caregiver-purchase", createdAt: "2026-12-01T00:00:00Z" },
    { _id: "d", status: "rejected", updatedAt: "2026-12-01T00:00:00Z" },
  ]);
  assert.deepEqual(buckets.history.map((request) => request._id).sort(), ["a", "d"]);
  assert.deepEqual(buckets.todo.map((request) => request._id), ["c"]);
  assert.deepEqual(buckets.waiting.map((request) => request._id), ["b"]);
});

test("a repeat request starts from the last amount approved for the same parent", () => {
  const all = [
    { _id: "old", elderlyProfileId: "p1", approvedBudget: 900, fulfillmentMethod: "caregiver-purchase", reviewedAt: "2026-11-01T00:00:00Z" },
    { _id: "last", elderlyProfileId: "p1", approvedBudget: 1850, fulfillmentMethod: "family-remote-order", reviewedAt: "2026-11-20T00:00:00Z" },
    { _id: "other", elderlyProfileId: "p2", approvedBudget: 5000, fulfillmentMethod: "caregiver-purchase", reviewedAt: "2026-11-25T00:00:00Z" },
  ];
  const defaults = getApprovalDefaults({ _id: "new", elderlyProfileId: "p1" }, all);
  assert.deepEqual([defaults.amount, defaults.method, defaults.source], ["1850", "family-remote-order", "last"]);
});

test("a caregiver's estimate wins; a parent's first request must be typed", () => {
  assert.equal(getApprovalDefaults({ _id: "n", elderlyProfileId: "p1", estimatedBudget: 640 }, []).source, "estimate");
  const first = getApprovalDefaults({ _id: "n", elderlyProfileId: "p9" }, []);
  assert.deepEqual([first.amount, first.method, first.source], ["", "caregiver-purchase", "none"]);
});
