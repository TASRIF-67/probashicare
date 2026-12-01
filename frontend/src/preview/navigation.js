import { PREVIEW_STORAGE_KEYS } from "./config.js";
import { tabStorage } from "./storage.js";

/**
 * Guarded page restarts for preview mode.
 *
 * Switching persona restarts the application so every provider starts clean. On the dev
 * server that is a normal navigation to the persona's home route. A demo bundle may
 * instead run from a single file, inside a sandboxed frame, or under an in-memory router,
 * where navigating to `/dashboard` would leave the bundle. There the page is reloaded in
 * place and the intended route is left for the shell to pick up.
 */

/** True when `location.assign("/some/route")` lands back inside this application. */
export function canNavigateByPath() {
  try {
    const { protocol, origin, pathname } = window.location;
    if (protocol !== "http:" && protocol !== "https:") return false;
    if (origin === "null") return false;
    if (import.meta.env.BASE_URL !== "/") return false;
    return !/\.html?$/i.test(pathname);
  } catch {
    return false;
  }
}

/**
 * The route the previous page asked to restart at, when it could not navigate there itself.
 * A shell that uses an in-memory router can call this once for its initial entry.
 * @returns {string|null}
 */
export function takePreviewStartPath() {
  const path = tabStorage.get(PREVIEW_STORAGE_KEYS.startPath);
  if (path) tabStorage.remove(PREVIEW_STORAGE_KEYS.startPath);
  return path || null;
}

/**
 * Restarts the application at `path`, keeping the persona that was just selected.
 * @param {string} path - Route to start at.
 * @param {{role: string, caregiverStatus?: string, scenario?: string}} persona - Selected persona.
 * @returns {boolean} False when this page cannot restart without losing the selection.
 */
export function restartApplication(path, persona) {
  try {
    if (tabStorage.survivesReload) {
      if (canNavigateByPath()) {
        window.location.assign(path);
      } else {
        tabStorage.set(PREVIEW_STORAGE_KEYS.startPath, path);
        window.location.reload();
      }
      return true;
    }

    // Nothing survives a reload here, so carry the persona in the URL when there is one.
    const { protocol } = window.location;
    if (!["http:", "https:", "file:"].includes(protocol)) return false;
    const url = new URL(window.location.href);
    if (canNavigateByPath()) url.pathname = path;
    url.search = "";
    url.searchParams.set("previewRole", persona.role);
    if (persona.role === "caregiver" && persona.caregiverStatus) url.searchParams.set("previewCaregiverStatus", persona.caregiverStatus);
    if (persona.role === "family" && persona.scenario) url.searchParams.set("previewScenario", persona.scenario);
    window.location.assign(url.toString());
    return true;
  } catch {
    return false;
  }
}

/** Same-document URL for flows that expect to be sent "back" to the app (Stripe stand-in). */
export function applicationUrl(pathAndQuery) {
  try {
    if (canNavigateByPath()) return window.location.origin + pathAndQuery;
    return window.location.href;
  } catch {
    return "#";
  }
}
