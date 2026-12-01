import { PREVIEW_ALLOWED_HOSTS } from "./config.js";

/**
 * Runtime host guard: defence in depth behind the build-time guards. The sample-data layer
 * starts only on a local or sandboxed page, so a demo bundle uploaded to a real domain by
 * hand shows a notice instead of presenting fictional data as a working site.
 */

const LOCAL_HOSTNAMES = ["localhost", "127.0.0.1", "[::1]", "::1"];

export const PREVIEW_REFUSAL_MESSAGE =
  "This is a sample-data preview build of ProbashiCare and cannot run on this host.";

/**
 * @param {{protocol?: string, hostname?: string, origin?: string}} [location] - Location to judge; defaults to the page's.
 * @param {string[]} [extraHosts] - Allow-list from `config.js`.
 * @returns {boolean} Whether the sample-data layer may start here.
 */
export function isPreviewHostAllowed(location = window.location, extraHosts = PREVIEW_ALLOWED_HOSTS) {
  let protocol = "";
  let origin = "";
  let hostname = "";
  try {
    protocol = String(location.protocol || "").toLowerCase();
    origin = String(location.origin ?? "");
    hostname = String(location.hostname || "").toLowerCase().replace(/\.$/, "");
  } catch {
    return false;
  }

  if (protocol === "file:") return true;
  if (origin === "null") return true;
  if (LOCAL_HOSTNAMES.includes(hostname)) return true;
  if (hostname.endsWith(".localhost")) return true;

  return extraHosts.some((entry) => {
    const allowed = String(entry || "").trim().toLowerCase();
    if (!allowed) return false;
    return allowed.startsWith(".") ? hostname.endsWith(allowed) : hostname === allowed;
  });
}

export class PreviewHostRefusedError extends Error {
  constructor(hostname) {
    super("[preview] " + PREVIEW_REFUSAL_MESSAGE + " (host: " + (hostname || "unknown") + ")");
    this.name = "PreviewHostRefusedError";
  }
}

/**
 * Replaces the page with a plain notice, logs one console error and returns the error the
 * caller must throw to stop the application from mounting. The browser's own "uncaught"
 * report for that error is suppressed so exactly one message reaches the console.
 */
export function refusePreviewHost() {
  let hostname = "";
  try {
    hostname = window.location.hostname;
  } catch {
    // Reported as unknown.
  }

  const silence = (event) => {
    const reason = event.reason || event.error;
    if (reason?.name === "PreviewHostRefusedError") event.preventDefault();
  };
  window.addEventListener("unhandledrejection", silence);
  window.addEventListener("error", silence);

  try {
    // Remove the mount point so nothing can paint the application over the notice.
    document.getElementById("root")?.remove();
    const notice = document.createElement("div");
    notice.id = "probashicare-preview-refused";
    notice.setAttribute("role", "alert");
    notice.style.cssText = [
      "position: fixed",
      "inset: 0",
      "z-index: 2147483647",
      "display: flex",
      "align-items: center",
      "justify-content: center",
      "padding: 24px",
      "background: #ffffff",
      "color: #1b1d20",
      "font: 500 16px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
      "text-align: center",
    ].join(";");
    const text = document.createElement("p");
    text.style.cssText = "max-width: 34rem; margin: 0;";
    text.textContent = PREVIEW_REFUSAL_MESSAGE;
    notice.appendChild(text);
    (document.body || document.documentElement).appendChild(notice);
    document.title = "ProbashiCare preview unavailable";
  } catch {
    // The console error below still explains what happened.
  }

  console.error(
    "[preview] " + PREVIEW_REFUSAL_MESSAGE + " Host \"" + (hostname || "unknown") + "\" is not local, sandboxed, or listed in " +
      "PREVIEW_ALLOWED_HOSTS (src/preview/config.js). The sample-data layer was not installed and the application was not started.",
  );
  return new PreviewHostRefusedError(hostname);
}
