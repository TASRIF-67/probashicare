// Every failure reaches the person as a clear message.
import assert from "node:assert/strict";
import test from "node:test";
import { getErrorMessage } from "../src/lib/format.js";

const answer = (status, message, details = null) => ({ response: { status, data: { success: false, error: { message, details } } } });

test("the server's own reason is shown", () => {
  assert.equal(getErrorMessage(answer(409, "This request was already decided.")), "This request was already decided.");
  assert.equal(getErrorMessage(answer(503, "Email delivery is not configured.")), "Email delivery is not configured.");
});

test("a generic server error gives way to the screen's own words", () => {
  const fallback = "The approval was not sent. Please try again.";
  assert.equal(getErrorMessage(answer(500, "An unexpected server error occurred."), fallback), fallback);
  assert.equal(getErrorMessage(answer(500, "Something went wrong on our side. Please try again in a moment."), fallback), fallback);
});

test("no answer at all is explained as a connection problem or a slow server", () => {
  assert.match(getErrorMessage({ code: "ERR_NETWORK", message: "Network Error" }), /reach the server/);
  assert.match(getErrorMessage({ code: "ECONNABORTED", message: "timeout of 60000ms exceeded" }), /taking too long/);
  assert.equal(getErrorMessage({ message: "Request failed with status code 500" }, "Fallback."), "Fallback.");
});
