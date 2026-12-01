import { useCallback, useSyncExternalStore } from "react";

/**
 * Subscribes to a CSS media query.
 * Breakpoints in this app: 600 px, 900 px, 1200 px —
 *   const isDesktop = useMediaQuery("(min-width: 900px)");
 * Prefer CSS for layout; use this only when the markup itself must differ
 * (a sheet instead of a menu, a table instead of rows).
 * @param {string} query - Media query, e.g. "(min-width: 900px)".
 * @returns {boolean} Whether the query currently matches.
 * @sideEffects Listens to the MediaQueryList while mounted.
 */
export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );

  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
