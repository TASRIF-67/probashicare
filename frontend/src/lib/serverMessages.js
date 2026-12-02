/**
 * Messages a server sends for an unexpected failure (the API's error handler and
 * the sample-data preview). They name no cause, so a screen's own words ("The
 * approval was not sent. Please try again.") are shown instead.
 */
export const GENERIC_SERVER_MESSAGES = new Set([
  "An unexpected server error occurred.",
  "Something went wrong on our side. Please try again in a moment.",
]);
