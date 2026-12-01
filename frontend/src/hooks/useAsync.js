import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Default emptiness test: nothing, or an empty array.
 * @param {unknown} data - Resolved value.
 * @returns {boolean} True when there is nothing to show.
 */
function isEmptyByDefault(data) {
  return data === null || data === undefined || (Array.isArray(data) && data.length === 0);
}

/**
 * Runs an asynchronous load and reports it as one of four states, for
 * <LoadState>:
 *
 *   "loading" → "ready" | "empty" | "error"
 *
 * Guarantees (bug X-04, and the checklist bug where another parent's tasks
 * stayed on screen after a failed load):
 *   - "empty" is reported only after a successful response that is empty;
 *     never while loading and never after an error.
 *   - When `deps` change, the old data is dropped at once and the state returns
 *     to "loading"; a response that arrives late for the old deps is ignored.
 *   - After an error, `data` is null.
 *
 * @template T
 * @param {(context: {signal: AbortSignal}) => Promise<T>} fn - The load. Pass `signal` to axios to cancel stale requests (optional).
 * @param {unknown[]} [deps] - Reload whenever one of these changes (like useEffect).
 * @param {{isEmpty?: (data: T) => boolean, enabled?: boolean}} [options] - `isEmpty` overrides the emptiness test (e.g. `(d) => d.items.length === 0`); `enabled: false` waits (stays "loading") until its inputs exist.
 * @returns {{status: "loading"|"error"|"empty"|"ready", data: T|null, error: unknown, reload: (options?: {silent?: boolean}) => void, setData: (next: T|((current: T|null) => T)) => void, refreshing: boolean}}
 *   `reload()` shows the skeleton again; `reload({ silent: true })` keeps the current content on screen until the new result arrives. `setData` applies an optimistic or local update and re-derives ready/empty.
 * @sideEffects Calls `fn`; aborts its signal when superseded or unmounted.
 */
export function useAsync(fn, deps = [], options = {}) {
  const { isEmpty = isEmptyByDefault, enabled = true } = options;
  const [state, setState] = useState({ status: "loading", data: null, error: null, refreshing: false });
  const fnRef = useRef(fn);
  const isEmptyRef = useRef(isEmpty);
  const requestRef = useRef(0);
  const controllerRef = useRef(null);

  fnRef.current = fn;
  isEmptyRef.current = isEmpty;

  const run = useCallback((silent) => {
    requestRef.current += 1;
    const requestId = requestRef.current;

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setState((current) =>
      silent && (current.status === "ready" || current.status === "empty")
        ? { ...current, refreshing: true }
        : { status: "loading", data: null, error: null, refreshing: false },
    );

    Promise.resolve()
      .then(() => fnRef.current({ signal: controller.signal }))
      .then(
        (data) => {
          if (requestRef.current !== requestId) {
            return;
          }

          setState({
            status: isEmptyRef.current(data) ? "empty" : "ready",
            data: data ?? null,
            error: null,
            refreshing: false,
          });
        },
        (error) => {
          if (requestRef.current !== requestId) {
            return;
          }

          setState({ status: "error", data: null, error, refreshing: false });
        },
      );
  }, []);

  useEffect(() => {
    if (!enabled) {
      requestRef.current += 1;
      controllerRef.current?.abort();
      setState({ status: "loading", data: null, error: null, refreshing: false });
      return undefined;
    }

    run(false);

    return () => {
      // Supersede the in-flight request so its late answer is ignored.
      requestRef.current += 1;
      controllerRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, run, ...deps]);

  const reload = useCallback(
    ({ silent = false } = {}) => {
      if (enabled) {
        run(silent);
      }
    },
    [enabled, run],
  );

  const setData = useCallback((next) => {
    setState((current) => {
      const data = typeof next === "function" ? next(current.data) : next;

      if (current.status === "loading" || current.status === "error") {
        return current;
      }

      return { ...current, data: data ?? null, status: isEmptyRef.current(data) ? "empty" : "ready" };
    });
  }, []);

  return { status: state.status, data: state.data, error: state.error, refreshing: state.refreshing, reload, setData };
}
