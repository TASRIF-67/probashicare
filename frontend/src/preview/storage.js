/**
 * Storage access for preview mode that never throws.
 *
 * A demo bundle may run where Web Storage is blocked (a sandboxed iframe without
 * `allow-same-origin`, a `file:` page in some browsers, strict privacy settings). Every
 * read and write in `src/preview/` goes through these two areas, which fall back in order:
 *
 *   1. the real `sessionStorage` / `localStorage`;
 *   2. a bag serialised into `window.name`, which survives reloads of the same browsing
 *      context without any storage permission — used only when `window.name` is empty or
 *      already ours, so an embedding page's iframe name is never overwritten;
 *   3. a plain in-memory map (lost on reload).
 */

const WINDOW_NAME_PREFIX = "probashicare-preview-state:";

function openArea(kind) {
  try {
    const area = window[kind];
    const probeKey = "probashicare-preview:probe";
    area.setItem(probeKey, "1");
    area.removeItem(probeKey);
    return area;
  } catch {
    return null;
  }
}

function readWindowBag() {
  try {
    const name = String(window.name || "");
    if (!name.startsWith(WINDOW_NAME_PREFIX)) return null;
    const parsed = JSON.parse(name.slice(WINDOW_NAME_PREFIX.length));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function canUseWindowName() {
  try {
    const name = String(window.name || "");
    return name === "" || name.startsWith(WINDOW_NAME_PREFIX);
  } catch {
    return false;
  }
}

const windowBagAvailable = typeof window !== "undefined" && canUseWindowName();
const windowBag = (typeof window !== "undefined" && readWindowBag()) || {};

function writeWindowBag() {
  if (!windowBagAvailable) return false;
  try {
    window.name = WINDOW_NAME_PREFIX + JSON.stringify(windowBag);
    return true;
  } catch {
    return false;
  }
}

function createArea(kind) {
  const real = typeof window === "undefined" ? null : openArea(kind);
  // Values the real area could not hold (blocked, or over quota) live here instead.
  // The `window.name` bag is only trusted when Web Storage itself is unavailable.
  const fallback = new Map(real ? [] : Object.entries(windowBag[kind] || {}));

  function syncFallback() {
    windowBag[kind] = Object.fromEntries(fallback);
    writeWindowBag();
  }

  return {
    /** True when a value written now is still readable after a page reload. */
    get survivesReload() {
      return Boolean(real) || windowBagAvailable;
    },
    /** True when the browser's own Web Storage is usable. */
    get native() {
      return Boolean(real);
    },
    get(key) {
      if (fallback.has(key)) return fallback.get(key);
      if (!real) return null;
      try {
        return real.getItem(key);
      } catch {
        return null;
      }
    },
    set(key, value) {
      const text = String(value);
      if (real) {
        try {
          real.setItem(key, text);
          if (fallback.delete(key)) syncFallback();
          return;
        } catch {
          // Fall through to the fallback (for example when the quota is exceeded).
        }
      }
      fallback.set(key, text);
      syncFallback();
    },
    remove(key) {
      if (fallback.delete(key)) syncFallback();
      if (!real) return;
      try {
        real.removeItem(key);
      } catch {
        // Nothing to remove.
      }
    },
  };
}

/** Per-tab state (`sessionStorage` semantics): sample database, session, failure settings. */
export const tabStorage = createArea("sessionStorage");

/** Per-device preferences (`localStorage` semantics): whether the control is collapsed. */
export const deviceStorage = createArea("localStorage");
