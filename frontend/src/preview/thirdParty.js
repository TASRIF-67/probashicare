/**
 * Preview stand-ins for browser-side third-party scripts.
 *
 * Google Identity Services: `@react-oauth/google` injects
 * `https://accounts.google.com/gsi/client` and then calls `google.accounts.id`. Without a
 * real client ID the genuine button renders an error. In preview mode the script request
 * is intercepted (nothing is fetched from Google) and a local stub draws a look-alike
 * button that signs in as the sample family account through the mocked `/auth/google`.
 */

const GSI_SCRIPT_MARKER = "accounts.google.com/gsi/client";

const BUTTON_LABELS = {
  signin_with: "Sign in with Google",
  signup_with: "Sign up with Google",
  continue_with: "Continue with Google",
  signin: "Sign in",
};

function createGoogleIdentityStub() {
  let credentialCallback = null;

  function renderButton(container, options = {}) {
    if (!container) return;
    container.textContent = "";

    const button = document.createElement("button");
    button.type = "button";
    button.dataset.previewGoogleButton = "true";
    button.title = "Preview mode: signs in as the sample family account. Google is not contacted.";
    button.setAttribute("aria-label", (BUTTON_LABELS[options.text] || BUTTON_LABELS.signin_with) + " (preview sample account)");
    button.style.cssText = [
      "all: initial",
      "box-sizing: border-box",
      "display: inline-flex",
      "align-items: center",
      "justify-content: center",
      "gap: 10px",
      "height: " + (options.size === "large" ? "44px" : "40px"),
      "min-width: 220px",
      "width: " + (options.width ? Number(options.width) + "px" : "auto"),
      "max-width: 100%",
      "padding: 0 14px",
      "border: 1px solid #dadce0",
      "border-radius: " + (options.shape === "pill" ? "999px" : "4px"),
      "background: #ffffff",
      "color: #3c4043",
      "font: 500 14px/1 system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif",
      "letter-spacing: 0.25px",
      "cursor: pointer",
    ].join(";");

    const glyph = document.createElement("span");
    glyph.textContent = "G";
    glyph.setAttribute("aria-hidden", "true");
    glyph.style.cssText = "font: 700 16px/1 system-ui, sans-serif; color: #4285f4;";

    const label = document.createElement("span");
    label.textContent = BUTTON_LABELS[options.text] || BUTTON_LABELS.signin_with;

    button.append(glyph, label);
    button.addEventListener("click", () => {
      if (typeof options.click_listener === "function") options.click_listener();
      if (credentialCallback) {
        credentialCallback({ credential: "preview-google-credential", select_by: "btn", clientId: "preview" });
      }
    });
    container.appendChild(button);
  }

  return {
    accounts: {
      id: {
        initialize(options = {}) {
          credentialCallback = options.callback || null;
        },
        renderButton,
        prompt() {},
        cancel() {},
        disableAutoSelect() {},
        revoke(_hint, done) {
          if (typeof done === "function") done({ successful: true });
        },
      },
    },
  };
}

export function installGoogleIdentityStub() {
  if (typeof document === "undefined" || !document.body || document.body.dataset.previewGoogleStub) return;
  document.body.dataset.previewGoogleStub = "true";
  window.google = createGoogleIdentityStub();

  const appendChild = document.body.appendChild.bind(document.body);
  document.body.appendChild = function appendWithoutGoogleScript(node) {
    const isGoogleScript = node?.tagName === "SCRIPT" && String(node.src || "").includes(GSI_SCRIPT_MARKER);
    if (!isGoogleScript) return appendChild(node);

    // Keep the element (the library removes it on cleanup) but make it inert so nothing is fetched.
    node.removeAttribute("src");
    node.type = "application/x-preview-stub";
    const result = appendChild(node);
    window.setTimeout(() => {
      if (typeof node.onload === "function") node.onload(new Event("load"));
    }, 0);
    return result;
  };
}
