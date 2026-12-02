import assert from "node:assert/strict";
import test from "node:test";
import { elderlyDisplayName } from "../utils/elderlyName.js";

test("the full name is shown, never the family nickname", () => {
  const profile = { personalInformation: { fullName: "Abdul Karim Rahman", preferredName: "Abba" } };
  assert.equal(elderlyDisplayName(profile), "Abdul Karim Rahman");
});

test("a nickname alone is not used as a name", () => {
  assert.equal(elderlyDisplayName({ personalInformation: { preferredName: "Amma" } }), "Care recipient");
});

test("missing profiles and blank names use the fallback; whitespace is tidied", () => {
  assert.equal(elderlyDisplayName(null), "Care recipient");
  assert.equal(elderlyDisplayName({ personalInformation: { fullName: "   " } }, ""), "");
  assert.equal(elderlyDisplayName({ personalInformation: { fullName: "  Rokeya   Begum " } }), "Rokeya Begum");
});
