import { useSyncExternalStore } from "react";
import { getSlowRequestCount, subscribeSlowRequests } from "../services/api.js";

/**
 * Whether any API request has been waiting more than a few seconds — usually the
 * hosted server waking from sleep. Use it to explain a wait, not to block input.
 * @returns {boolean} True while at least one request is slow.
 * @sideEffects Subscribes to the API client's slow-request signal.
 */
export function useSlowRequests() {
  return useSyncExternalStore(subscribeSlowRequests, getSlowRequestCount, () => 0) > 0;
}
