import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Delays a commit so it can be undone — the "delayed commit" undo class.
 * In this pass it is used for one thing: approving an essentials request.
 *
 *   const approve = useDeferredAction((id, payload) => approveRequest(id, payload), {
 *     delayMs: 6000,
 *     onError: (error) => showToast(getErrorMessage(error), "error"),
 *   });
 *   approve.run(request._id, payload);            // nothing is sent yet
 *   showToast("Approved ৳1,850", "success", {
 *     action: { label: "Undo", onClick: approve.undo }, durationMs: 6000,
 *   });
 *
 * The action is never lost: it is sent at once ("flushed") when the delay ends,
 * when the component unmounts (which includes a route change), when the tab is
 * hidden and on `pagehide`. Calling `run` again while one is pending sends the
 * first immediately.
 *
 * @template {unknown[]} A
 * @param {(...args: A) => unknown} fn - The commit (usually an API call). May return a promise.
 * @param {{delayMs?: number, onCommit?: (result: unknown, ...args: A) => void, onError?: (error: unknown, ...args: A) => void}} [options] - Delay (default 6000 ms) and outcome callbacks.
 * @returns {{run: (...args: A) => void, undo: () => boolean, flush: () => void, pending: boolean}}
 *   `undo()` cancels the pending action and returns whether there was one to cancel.
 * @sideEffects Schedules a timer; listens for visibilitychange and pagehide while an action is pending.
 */
export function useDeferredAction(fn, { delayMs = 6000, onCommit, onError } = {}) {
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(null);
  const latest = useRef({ fn, onCommit, onError });
  const mountedRef = useRef(true);

  latest.current = { fn, onCommit, onError };

  const flush = useCallback(() => {
    const job = pendingRef.current;

    if (!job) {
      return;
    }

    pendingRef.current = null;
    clearTimeout(job.timer);

    if (mountedRef.current) {
      setPending(false);
    }

    const { fn: commit, onCommit: handleCommit, onError: handleError } = latest.current;

    try {
      Promise.resolve(commit(...job.args)).then(
        (result) => handleCommit?.(result, ...job.args),
        (error) => handleError?.(error, ...job.args),
      );
    } catch (error) {
      handleError?.(error, ...job.args);
    }
  }, []);

  const run = useCallback(
    (...args) => {
      flush();
      pendingRef.current = { args, timer: setTimeout(flush, delayMs) };
      setPending(true);
    },
    [delayMs, flush],
  );

  const undo = useCallback(() => {
    const job = pendingRef.current;

    if (!job) {
      return false;
    }

    clearTimeout(job.timer);
    pendingRef.current = null;
    setPending(false);
    return true;
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    /** Sends the pending action before the page can be discarded. */
    function flushWhenHidden() {
      if (document.visibilityState === "hidden") {
        flush();
      }
    }

    document.addEventListener("visibilitychange", flushWhenHidden);
    window.addEventListener("pagehide", flush);

    return () => {
      document.removeEventListener("visibilitychange", flushWhenHidden);
      window.removeEventListener("pagehide", flush);
      mountedRef.current = false;
      flush();
    };
  }, [flush]);

  return { run, undo, flush, pending };
}
