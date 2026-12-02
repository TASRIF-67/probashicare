import assert from "node:assert/strict";
import test from "node:test";
import { personName, shortPersonName } from "../src/lib/personName.js";

test("profiles are named by their full name, never the nickname", () => {
  const profile = { personalInformation: { fullName: "Abdul Karim Rahman", preferredName: "Abba" } };
  assert.equal(personName(profile), "Abdul Karim Rahman");
  assert.equal(personName({ personalInformation: { preferredName: "Amma" } }), "Unnamed");
});

test("populated references and plain strings are accepted", () => {
  assert.equal(personName({ fullName: "Rokeya Begum", preferredName: "Ma" }), "Rokeya Begum");
  assert.equal(personName({ name: "Rokeya Begum" }), "Rokeya Begum");
  assert.equal(personName("  Rokeya   Begum "), "Rokeya Begum");
  assert.equal(personName(null), "Unnamed");
  assert.equal(personName(undefined, "your parent"), "your parent");
});

test("the short form is the first two words after a leading title", () => {
  assert.equal(shortPersonName({ personalInformation: { fullName: "Abdul Karim Rahman" } }), "Abdul Karim");
  assert.equal(shortPersonName("Md. Abdul Karim"), "Abdul Karim");
  assert.equal(shortPersonName("Mst. Rokeya Begum Chowdhury"), "Rokeya Begum");
  assert.equal(shortPersonName("Rokeya Begum"), "Rokeya Begum");
  assert.equal(shortPersonName("Dr."), "Dr.");
  assert.equal(shortPersonName(null), "Unnamed");
});
