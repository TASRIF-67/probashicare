// Every status label shown in the app has words and a valid tone.
import assert from "node:assert/strict";
import test from "node:test";
import { STATUS_MAP, STATUS_TONES, getStatus, getStatusLabel } from "../src/lib/statusMap.js";

test("every mapped status has a label and a known tone", () => {
  for (const [domain, statuses] of Object.entries(STATUS_MAP)) {
    for (const [status, entry] of Object.entries(statuses)) {
      assert.ok(typeof entry.label === "string" && entry.label.trim(), `${domain}.${status} label`);
      assert.ok(STATUS_TONES.includes(entry.tone), `${domain}.${status} tone ${entry.tone}`);
    }
  }
});

test("an unknown status still reads as words, never as a raw code", () => {
  assert.doesNotMatch(getStatusLabel("booking", "some-new_status"), /[-_]/);
  assert.ok(getStatus("no-such-domain", "pending"));
});
